/**
 * A seeded "reasonable, slightly random" PLAYER for whole-run simulations —
 * not a good player, a plausible one: buys what it can afford (twins first
 * most of the time), merges whatever it sees, sometimes buys the relic,
 * fields its strongest units and usually (not always) puts melee in front.
 * No rerolls, no freezing, no Soul Pact — a first-run player.
 *
 * Drives ONLY the pure API (run.ts / profile.ts / opponents.ts / battle.ts),
 * exactly the calls `useLegionRun` makes, so a run here is a run in the game.
 */
import {
  applyBattleResult,
  battleInitFor,
  beginBattle,
  buy,
  buyRelic,
  closeRecap,
  moveUnit,
  newRun,
  ownedWithLoc,
  reroll,
  sell,
  type ShopContext
} from '@/game/legion/run'
import { applyRunEnd, awardRoundWin, noteRunStarted } from '@/game/legion/profile'
import { resolveBotOpponent } from '@/game/legion/opponents'
import { simulateBattle } from '@/game/legion/battle'
import { canMergePair } from '@/game/legion/shop'
import { FAMILIES } from '@/game/legion/families'
import { createRng, hashSeed, type Rng } from '@/game/legion/rng'
import { unitPower } from '@/game/legion/stats'
import { isBossRound, MIN_UNIT_COST, RELIC_COST, RELIC_SLOTS, REROLL_COST } from '@/game/legion/constants'
import type { BattleOutcome, LegionProfile, OpponentSource, RunState, UnitLoc } from '@/game/legion/types'

export interface RoundLog {
  round: number
  source: OpponentSource
  outcome: BattleOutcome
  boss: boolean
  lifeLost: boolean
  forgiven: boolean
  /** The winner's remaining HP fraction (player's on a win, enemy's on a loss). */
  winnerHp: number
  enemyPower: number
  /** Fight length in sim seconds (a 45 s fight ended on the time-up count). */
  duration: number
  /** What the difficulty director did to this fight (roadmap #19), when it acted. */
  director?: string
}

export interface RunLog {
  run: RunState
  profile: LegionProfile
  rounds: RoundLog[]
  /** The first run's show-off prologue (not a round), when there was one. */
  showOff?: RoundLog
}

const ctxOf = (p: LegionProfile): ShopContext => ({ families: p.unlockedFamilies, relicPool: p.unlockedRelics })

/** Merge every visible pair; merge INTO the line when one twin stands there. */
const mergeEverything = (s: RunState): RunState => {
  for (let guard = 0; guard < 40; guard++) {
    const all = ownedWithLoc(s)
    let pair: [UnitLoc, UnitLoc] | null = null
    for (let i = 0; i < all.length && !pair; i++) {
      for (let j = i + 1; j < all.length; j++) {
        if (!canMergePair(all[i]!.unit, all[j]!.unit)) continue
        const a = all[i]!.loc
        const b = all[j]!.loc
        pair = b.zone === 'line' ? [a, b] : [b, a]
        break
      }
    }
    if (!pair) return s
    const r = moveUnit(s, pair[0], pair[1])
    if (!r.ok) return s
    s = r.state
  }
  return s
}

const power = (s: RunState, loc: UnitLoc): number => {
  const u = (loc.zone === 'bench' ? s.bench : s.line)[loc.index]
  return u ? unitPower(u) : 0
}

/** Fill empty line slots with the strongest bench units, swap up, order melee first (usually). */
const arrange = (s: RunState, rng: Rng, alwaysOrder = false): RunState => {
  for (let guard = 0; guard < 20; guard++) {
    const bench = s.bench.map((u, index) => ({ u, index })).filter((x) => x.u).sort((a, b) => unitPower(b.u!) - unitPower(a.u!))
    const best = bench[0]
    if (!best) break
    const empty = s.line.findIndex((u) => !u)
    if (empty >= 0) {
      s = moveUnit(s, { zone: 'bench', index: best.index }, { zone: 'line', index: empty }).state
      continue
    }
    let weakest = 0
    for (let i = 1; i < s.line.length; i++) if (power(s, { zone: 'line', index: i }) < power(s, { zone: 'line', index: weakest })) weakest = i
    if (unitPower(best.u!) <= power(s, { zone: 'line', index: weakest })) break
    s = moveUnit(s, { zone: 'bench', index: best.index }, { zone: 'line', index: weakest }).state
  }
  if (alwaysOrder || rng.chance(0.75)) {
    // Melee to the front, tanks first — a bubble sort of swaps (real moves).
    const key = (i: number): number => {
      const u = s.line[i]
      if (!u) return 9
      return FAMILIES[u.family].ranged ? 3 : FAMILIES[u.family].role === 'tank' ? 0 : 1
    }
    for (let pass = 0; pass < s.line.length; pass++) {
      for (let i = 0; i + 1 < s.line.length; i++) {
        if (key(i) > key(i + 1)) {
          const r = moveUnit(s, { zone: 'line', index: i }, { zone: 'line', index: i + 1 })
          if (r.ok) s = r.state
        }
      }
    }
  }
  return s
}

/** One shop phase of the policy. */
export const playShop = (s: RunState, rngSeed: number): RunState => {
  const rng = createRng(hashSeed(rngSeed, s.round, 'shop'))
  // Relic (not Soul Pact) half of the time when affordable and a slot is free.
  const ri = s.shop.offers.findIndex((o) => o.kind === 'relic' && !o.sold && o.relic !== 'soulPact')
  if (ri >= 0 && s.relics.length < RELIC_SLOTS && rng.chance(0.5)) {
    const r = buyRelic(s, ri)
    if (r.ok) s = r.state
  }
  for (let guard = 0; guard < 8; guard++) {
    const cards = s.shop.offers.map((o, i) => ({ o, i })).filter(({ o }) => o.kind === 'unit' && !o.sold && o.unit && o.cost <= s.gold)
    if (!cards.length) break
    const owned = ownedWithLoc(s).map((x) => x.unit)
    const twins = cards.filter(({ o }) => owned.some((u) => canMergePair(u, o.unit!)))
    const pickFrom = twins.length && rng.chance(0.8) ? twins : cards
    const pick = pickFrom[rng.weighted(pickFrom.map(({ o }) => o.unit!.rank))]!
    let r = buy(s, pick.i)
    if (!r.ok && r.reason === 'full') {
      // Board full: sell the weakest bench unit if the card is at least as good.
      const benchUnits = s.bench.map((u, index) => ({ u, index })).filter((x) => x.u)
      const weakest = benchUnits.sort((a, b) => unitPower(a.u!) - unitPower(b.u!))[0]
      if (!weakest || weakest.u!.rank > pick.o.unit!.rank) break
      s = sell(s, { zone: 'bench', index: weakest.index }).state
      r = buy(s, pick.i)
    }
    if (!r.ok) break
    s = mergeEverything(r.state)
  }
  return arrange(mergeEverything(s), rng)
}

/**
 * A STRONG player (roadmap #19: "how the campaign plays out for an optimal player"): always takes a relic it can
 * afford, buys every twin first (the highest rank), fills the board with the best cards, rerolls its spare gold
 * hunting twins, merges everything and always orders tanks / melee in front.
 */
export const playShopExpert = (s: RunState, rngSeed: number, ctx: ShopContext): RunState => {
  const rng = createRng(hashSeed(rngSeed, s.round, 'expert'))
  const ri = s.shop.offers.findIndex((o) => o.kind === 'relic' && !o.sold && o.relic !== 'soulPact')
  if (ri >= 0 && s.relics.length < RELIC_SLOTS && s.gold >= RELIC_COST) {
    const r = buyRelic(s, ri)
    if (r.ok) s = r.state
  }
  for (let guard = 0; guard < 30; guard++) {
    const cards = s.shop.offers.map((o, i) => ({ o, i })).filter(({ o }) => o.kind === 'unit' && !o.sold && o.unit && o.cost <= s.gold)
    const owned = ownedWithLoc(s).map((x) => x.unit)
    const twins = cards.filter(({ o }) => owned.some((u) => canMergePair(u, o.unit!))).sort((a, b) => b.o.unit!.rank - a.o.unit!.rank)
    const free = s.bench.some((u) => !u) || s.line.some((u) => !u)
    const pick = twins[0] ?? (free ? cards.sort((a, b) => b.o.unit!.rank - a.o.unit!.rank)[0] : undefined)
    if (pick) {
      let r = buy(s, pick.i)
      if (!r.ok && r.reason === 'full') {
        const benchUnits = s.bench.map((u, index) => ({ u, index })).filter((x) => x.u)
        const weakest = benchUnits.sort((a, b) => unitPower(a.u!) - unitPower(b.u!))[0]
        if (weakest && weakest.u!.rank <= pick.o.unit!.rank) {
          s = sell(s, { zone: 'bench', index: weakest.index }).state
          r = buy(s, pick.i)
        }
      }
      if (r.ok) { s = mergeEverything(r.state); continue }
    }
    if (s.gold >= REROLL_COST + 2 * MIN_UNIT_COST) {
      const r = reroll(s, ctx)
      if (r.ok) { s = r.state; continue }
    }
    break
  }
  return arrange(mergeEverything(s), rng, true)
}

/**
 * Play a whole run (no ghost service → bots / bosses / script only). The
 * run's index is the profile's next run (`defaultProfile()` → the first run).
 * Returns the final run, the profile after the run end, and a per-round log.
 */
export const playRun = (a: { seed: number; profile: LegionProfile; maxRounds?: number; expert?: boolean; bonusGold?: number }): RunLog => {
  // Exactly like useLegionRun: count the run, then its index is runsStarted.
  let profile = noteRunStarted(a.profile)
  let s = newRun({ runIndex: profile.runsStarted, seed: a.seed, runId: `sim-${a.seed}`, ctx: ctxOf(profile) })
  const rounds: RoundLog[] = []
  let showOff: RoundLog | undefined
  const maxRounds = a.maxRounds ?? 40
  while (s.phase !== 'ended' && s.round <= maxRounds) {
    const prologue = !!s.showOff
    // `bonusGold`: a stand-in for a DOMINANT player (perfect rerolls, Soul Pact, timed skills): extra gold every shop.
    if (!prologue && a.bonusGold) s = { ...s, gold: s.gold + a.bonusGold }
    if (!prologue) s = a.expert ? playShopExpert(s, hashSeed(a.seed, 'player'), ctxOf(profile)) : playShop(s, hashSeed(a.seed, 'player'))
    const opponent = resolveBotOpponent(s, profile)
    const b = beginBattle(s, opponent)
    if (!b.ok) throw new Error(`round ${s.round}: cannot fight (${b.reason})`)
    s = b.state
    const result = simulateBattle(battleInitFor(s)!)
    const applied = applyBattleResult(s, result, ctxOf(profile))
    if (!applied.ok) throw new Error(applied.reason)
    s = applied.state
    if (result.outcome === 'win' && !prologue) profile = awardRoundWin(profile)
    const log: RoundLog = {
      round: s.round,
      source: opponent.source,
      outcome: result.outcome,
      boss: isBossRound(s.round),
      lifeLost: applied.lifeLost,
      forgiven: applied.forgiven,
      winnerHp: result.outcome === 'win' ? result.hpFrac.player : result.hpFrac.enemy,
      enemyPower: opponent.side.power ?? 1,
      duration: result.duration,
      ...(opponent.director ? { director: opponent.director } : {})
    }
    if (prologue) showOff = log
    else rounds.push(log)
    const c = closeRecap(s, ctxOf(profile))
    if (!c.ok) throw new Error(c.reason)
    s = c.state
  }
  if (s.phase === 'ended') profile = applyRunEnd(profile, s).profile
  return { run: s, profile, rounds, ...(showOff ? { showOff } : {}) }
}
