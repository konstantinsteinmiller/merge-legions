/**
 * Bot armies of Merge Legions (GDD.md §2, §8): every opponent that is not a
 * real player's ghost.
 *
 *  - `botSide` — a VIRTUAL PLAYER. It shops rounds 1..round with exactly the
 *    player's shop rules (`rollShop`, same gold, same prices, same rank
 *    ladder) and a policy whose `skill` (0..1) decides how well it plays:
 *    it always merges twins (greedy); the sharper it is, the more often it
 *    buys the card that adds the most power (a sloppy bot grabs whatever
 *    catches its eye), spends its spare gold on a reroll when a shop holds
 *    nothing to build on, times its relics (units first, relics once the line
 *    is full), leans into one family for line traits, and fields its strongest
 *    five with melee in front. It also carries the free relics of the boss
 *    rounds it has passed, like a real ghost would. So a bot army at round 8
 *    looks like something a person could have built at round 8 — the evil
 *    twin of a ghost, which keeps "vs a bot" and "vs a ghost" feeling alike.
 *    Skill also nudges the side's power ±8 % (`skillPower`).
 *  - `scriptedSide` — the FIRST RUN's rounds 1–4 (GDD §8): two slimes; a slime,
 *    a caterpillar and a goblin; a corrupted Stone line with its trait (the
 *    near-miss loss); a gentle bot.
 *  - `bossSide` — boss rounds 5 / 10 / 15 …: a MIW boss + a light walker escort.
 *  - `tuneSide` — the deterministic sim searches the enemy's `power` knob so the
 *    fight against the player's ACTUAL line lands in a wanted band (a clear
 *    win, a near miss). `BANDS` holds every band in one table.
 *  - `botName` — short, seeded, untranslated names ("Kestrel 4821").
 *
 * The opponent POLICY (which of these a round gets, rubber band, ghosts) lives
 * in `opponents.ts`; this module only builds sides. PURE and deterministic:
 * every choice comes from `rng.ts` seeded by the arguments.
 */
import { FAMILIES, STARTER_FAMILIES, maxRank, portraitTier, type FamilyId } from '@/game/legion/families'
import {
  BENCH_SIZE, LINE_BASE, MIN_UNIT_COST, RELIC_COST, RELIC_SLOTS, REROLL_COST, goldForRound,
  isBossRound, maxOfferRank, sellValue
} from '@/game/legion/constants'
import { createRng, hashSeed, type Rng } from '@/game/legion/rng'
import { ENEMY_FUSION_FROM_ROUND, canMergePair, crossMergeResult, rollShop } from '@/game/legion/shop'
import { lineTraits, unitPower } from '@/game/legion/stats'
import { ALL_BOSSES, WALKER_DEFS, bossLevelForRound, bossNameKey } from '@/game/legion/enemies'
import { tunePower } from '@/game/legion/tuning'
import { simulateBattle, type BattleInit } from '@/game/legion/battle'
import type { BattleSideSpec, BattleUnitSpec, BossId, OpponentInfo, RelicId, ShopOffer, UnitRef, WalkerId } from '@/game/legion/types'

// ─── Outcome bands ──────────────────────────────────────────────────────────

export interface TuneTarget { want: 'win' | 'loss'; hpBand: [number, number] }

/**
 * Every tuned fight in one table. `hpBand` is the WINNER's remaining HP
 * fraction (player's on a win, the enemy's on a loss).
 */
export const BANDS = {
  /** Run 1's show-off prologue: one Mote against two T1 walkers. WITHOUT the meteor tap it is a
   *  knife-edge win (owner, 2026-12-16: 1–5 % HP left, guaranteed); the tapped meteor aims the win
   *  at ~35 % instead (`SHOW_OFF_METEOR_HP`, `BattleSideSpec.meteorAim`). */
  showOff: { want: 'win', hpBand: [0.015, 0.05] },
  /** Run 1, round 1: two slimes — a clear, happy first win; tuned against the line round 1
   *  built on the prologue's gift Mote, and capped so even the full line meets a real fight. */
  // Owner 2026-12-21: every fight ends close (1–15 % HP for the winner) — round 1 a touch looser, the first real fight.
  ftue1: { want: 'win', hpBand: [0.06, 0.18] },
  /** Run 1, round 2: three walkers — a win by a whisker. */
  ftue2: { want: 'win', hpBand: [0.03, 0.15] },
  /** Run 1, round 3: the corrupted Stone line — a planned NEAR-MISS loss (forgiven in run 1). */
  ftue3: { want: 'loss', hpBand: [0.03, 0.12] },
  /** (Retired 2026-12-21: the A/B `r3` variant `win`; round 3 is always lost now.) */
  ftue3win: { want: 'win', hpBand: [0.03, 0.15] },
  /** Run 1, round 4: the bounce-back after round 3 — a narrow win. */
  ftue4: { want: 'win', hpBand: [0.03, 0.15] },
  /** Round 5 of every run, the first boss: a planned near-miss loss (a boss loss costs no heart) — owner 2026-12-21. */
  firstBoss: { want: 'loss', hpBand: [0.03, 0.12] },
  /** Runs ≥ 2, rounds 1–4: a warm-up that is still a close fight. */
  warmup: { want: 'win', hpBand: [0.03, 0.15] },
  /** The round after a loss: a narrow win. */
  mercy: { want: 'win', hpBand: [0.03, 0.15] }
} as const satisfies Record<string, TuneTarget>

/**
 * Tune `side`'s power so the battle `init` (player vs this side) lands in
 * `target`. Returns a new side; the input is untouched.
 */
export const tuneSide = (init: Omit<BattleInit, 'enemy'>, side: BattleSideSpec, target: TuneTarget, strict = false): BattleSideSpec => {
  const base: BattleSideSpec = { ...side, units: side.units.slice(), relics: side.relics.slice(), power: 1 }
  if (strict || target.want !== 'loss') return tuneAt(init, base, target, strict)
  // A planned loss hits harder rather than lasting longer: a knock-out near miss, not a time-up one. How much
  // harder depends on the line's shape, so try the biases and keep the first that lands the band (else the closest).
  let best: { spec: BattleSideSpec; miss: number } | null = null
  for (const atkBias of LOSS_ATK_BIASES) {
    const spec = tuneAt(init, { ...base, atkBias }, target, false)
    const r = simulateBattle({ ...init, enemy: spec })
    const hp = r.outcome === 'loss' ? r.hpFrac.enemy : Infinity
    const miss = hp < target.hpBand[0] ? target.hpBand[0] - hp : hp > target.hpBand[1] ? hp - target.hpBand[1] : 0
    if (!best || miss < best.miss) best = { spec, miss }
    if (miss === 0) break
  }
  return best!.spec
}

const tuneAt = (init: Omit<BattleInit, 'enemy'>, base: BattleSideSpec, target: TuneTarget, strict: boolean): BattleSideSpec => {
  // Strict (the prologue's knife edge) keeps the 6× ceiling its 10-second timing was measured on.
  let power = tunePower({ init: { ...init, enemy: base }, want: target.want, hpBand: [target.hpBand[0], target.hpBand[1]], ...(strict ? { maxPower: 6 } : {}) })
  if (!(Number.isFinite(power) && power > 0)) power = 1
  if (strict) power = scanIntoBand({ ...init, enemy: base }, power, target)
  else power = refineIntoBand({ ...init, enemy: base }, ensureOutcome({ ...init, enemy: base }, power, target.want), target)
  return { ...base, power }
}

/** `BattleSideSpec.atkBias` tried, in order, for an enemy tuned to beat the player (a knock-out, not a time-up). */
export const LOSS_ATK_BIASES: readonly number[] = [3, 2, 1.5, 1]

/**
 * A fight with few, big units (a boss: two units) jumps in coarse steps, and the tuner's best power can keep a
 * planned loss's enemy at 30 % HP. Bisect between the two outcomes on the real sim until the winner's margin is
 * in the band — never giving up the wanted outcome (the bracket's wanted side is what is returned).
 */
const refineIntoBand = (init: BattleInit, power: number, target: TuneTarget): number => {
  const [lo, hi] = target.hpBand
  const loss = target.want === 'loss'
  // Signed score, falling as the enemy gets stronger: + player HP on a win, − enemy HP on a loss.
  const score = (p: number): number => {
    const r = simulateBattle({ ...init, enemy: { ...init.enemy, power: p } })
    return r.outcome === 'win' ? r.hpFrac.player : r.outcome === 'loss' ? -r.hpFrac.enemy : 0
  }
  const [bandLo, bandHi] = loss ? [-hi, -lo] : [lo, hi]
  const inBand = (v: number): boolean => v >= bandLo && v <= bandHi && (loss ? v < 0 : v > 0)
  const s0 = score(power)
  if (inBand(s0)) return power
  // `keep` holds the wanted outcome on the far side of the band; `other` is past the band's near edge.
  let keep = power
  let other = power
  const tooEasy = s0 > bandHi // the player's side is too far ahead → a stronger enemy
  const step = tooEasy ? 1.15 : 1 / 1.15
  let found = false
  for (let i = 0; i < 24; i++) {
    other *= step
    const v = score(other)
    if (inBand(v)) return other
    if (tooEasy ? v < bandLo : v > bandHi) { found = true; break }
    keep = other
  }
  if (!found) return power
  for (let i = 0; i < 14; i++) {
    const m = Math.sqrt(keep * other)
    const v = score(m)
    if (inBand(v)) return m
    if (tooEasy ? v > bandHi : v < bandLo) keep = m
    else other = m
  }
  // No power lands inside: keep the one that holds the wanted outcome.
  const kv = score(keep)
  return (loss ? kv < 0 : kv > 0) ? keep : power
}

/**
 * The close bands (owner 2026-12-21: 1–15 % HP for the winner) are narrow enough that the tuner's best power
 * can land a hair on the wrong side: a "trimmed win" lost, a planned loss won. The OUTCOME is the promise, the
 * margin is the aim — so nudge the power until the wanted side wins (the margin stays as close as it can).
 * Deterministic; gives up after a few dozen steps and keeps the last power (an untunable fight).
 */
const ensureOutcome = (init: BattleInit, power: number, want: 'win' | 'loss'): number => {
  let p = power
  for (let i = 0; i < 40; i++) {
    const r = simulateBattle({ ...init, enemy: { ...init.enemy, power: p } })
    if (r.outcome === want) return p
    p = want === 'win' ? p * 0.97 : p * 1.03
  }
  return power
}

/**
 * The show-off prologue's knife-edge (1.5–5 % HP): one enemy blow is a big step of a lone
 * T1's HP, so the band often lies between two powers, and its side has an HP floor in the
 * sim (`SHOW_OFF_FLOOR`) that makes every stronger enemy "in band" — by grazing a nearly
 * dead Mote for many seconds. So take the WEAKEST enemy that reaches the band: bisect
 * between a power whose fight ends above the band and one that ends in it. The floor then
 * only softens the last blow or two, and the fight is as short as the knife-edge allows.
 * Deterministic.
 */
const scanIntoBand = (init: BattleInit, power: number, target: TuneTarget): number => {
  const hi = target.hpBand[1]
  const hp = (p: number): number => {
    const r = simulateBattle({ ...init, enemy: { ...init.enemy, power: p } })
    return r.outcome === 'win' ? r.hpFrac.player : -1
  }
  let weak = power
  let strong = power
  if (hp(power) > hi) {
    // stronger until the band is reached
    for (let i = 0; i < 24 && hp(strong) > hi; i++) strong *= 1.15
  } else {
    // weaker until the fight ends above the band
    for (let i = 0; i < 24 && hp(weak) <= hi; i++) weak /= 1.15
  }
  for (let i = 0; i < 16; i++) {
    const m = Math.sqrt(weak * strong)
    if (hp(m) > hi) weak = m
    else strong = m
  }
  // No rounding: the edge is a hair wide, and a rounded power can fall back out of the band.
  return strong
}

// ─── Names ──────────────────────────────────────────────────────────────────

/** Name stems for generated commanders. Names, not words — never translated. */
export const BOT_NAME_STEMS: readonly string[] = [
  'Kestrel', 'Varn', 'Oriel', 'Brisa', 'Talon', 'Mira', 'Corvin', 'Sable', 'Dax', 'Ilya',
  'Rook', 'Nyx', 'Thorne', 'Vesper', 'Juno', 'Kael', 'Lyra', 'Orrin', 'Pax', 'Quill',
  'Riven', 'Sorrel', 'Tamsin', 'Wren', 'Ysolde', 'Zephyr', 'Halden', 'Isko', 'Marek', 'Nadia',
  'Osric', 'Petra', 'Ronan', 'Selka', 'Tobin', 'Ulla', 'Vail', 'Aster', 'Bryn', 'Cato',
  'Dunya', 'Eskil', 'Fenna', 'Gorm', 'Hesper', 'Idris', 'Jory', 'Kiri', 'Lune', 'Mabry'
]

/** A short commander name + number, deterministic from the seed. */
export const botName = (seed: number): string => {
  const rng = createRng(hashSeed(seed, 'name'))
  const stem = BOT_NAME_STEMS[rng.int(BOT_NAME_STEMS.length)]!
  // 2–4 digits, weighted toward short numbers ("Varn 12", "Oriel 407", "Kestrel 4821").
  const digits = 2 + rng.weighted([0.3, 0.4, 0.3])
  const lo = digits === 2 ? 10 : digits === 3 ? 100 : 1000
  return `${stem} ${lo + rng.int(lo * 9)}`
}

// ─── Virtual player (the bot policy) ────────────────────────────────────────

export interface BotArgs {
  seed: number
  /** The round being fought: the bot has shopped rounds 1..round. */
  round: number
  /** 0 = sloppy, 1 = sharp. */
  skill: number
  /** Family pool it shops from (the player's unlocked families). */
  families: readonly FamilyId[]
  /** Relics it may buy (the player's unlocked relics); Soul Pact is skipped. */
  relicPool?: readonly RelicId[]
}

export interface BotArmy {
  line: (UnitRef | null)[]
  bench: UnitRef[]
  relics: RelicId[]
}

const BOARD_SIZE = BENCH_SIZE + LINE_BASE

/** A bot's fusion: the player's rule, but only from `ENEMY_FUSION_FROM_ROUND` on. */
const enemyFusion = (a: UnitRef, b: UnitRef, round: number): UnitRef | null =>
  round >= ENEMY_FUSION_FROM_ROUND ? crossMergeResult(a, b) : null

/** From this round a sharp bot spends on relics even with room in its line. */
const SHARP_RELIC_FROM_ROUND = 5

/** Does a shop hold something worth building on: a twin of an owned unit, or
 *  a card at the top of this round's rank ladder? */
const shopHasValue = (offers: readonly ShopOffer[], owned: readonly UnitRef[], round: number): boolean => {
  const top = maxOfferRank(round)
  return offers.some((o) => o.kind === 'unit' && !!o.unit &&
    ((top > 1 && o.unit.rank >= top) || owned.some((u) => canMergePair(u, o.unit!) || !!enemyFusion(u, o.unit!, round))))
}

/**
 * Merge every mergeable pair (first found first, cascading) until none is left. Twins first; from round 5 a fusion
 * pair left over merges too (owner, 2026-12-20: bots and ghosts cross-merge like the player).
 */
const mergeAll = (units: UnitRef[], round = 0): UnitRef[] => {
  let out = units.slice()
  for (;;) {
    let pair: [number, number] | null = null
    let made: UnitRef | null = null
    for (let i = 0; i < out.length && !pair; i++) {
      for (let j = i + 1; j < out.length; j++) {
        if (canMergePair(out[i]!, out[j]!)) { pair = [i, j]; made = { family: out[i]!.family, rank: out[i]!.rank + 1 }; break }
      }
    }
    for (let i = 0; i < out.length && !pair; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const f = enemyFusion(out[i]!, out[j]!, round)
        if (f) { pair = [i, j]; made = f; break }
      }
    }
    if (!pair || !made) return out
    out = out.filter((_, k) => k !== pair![0] && k !== pair![1])
    out.push(made)
  }
}

/** The family the bot is building around: most total power. */
const leanFamily = (units: readonly UnitRef[]): FamilyId | null => {
  const sum = new Map<FamilyId, number>()
  for (const u of units) sum.set(u.family, (sum.get(u.family) ?? 0) + unitPower(u))
  let best: FamilyId | null = null
  for (const [f, v] of sum) if (best === null || v > sum.get(best)!) best = f
  return best
}

/** How much buying `unit` would raise the army (its power, or the merge gain). */
const offerValue = (unit: UnitRef, owned: readonly UnitRef[], round = 0): number => {
  const twin = owned.find((o) => canMergePair(o, unit))
  if (!twin) {
    // a fusion partner: the two bodies become the fusion one rank up
    for (const o of owned) {
      const f = enemyFusion(o, unit, round)
      if (f) return unitPower(f) - unitPower(o) + unitPower(unit) * 0.35
    }
    return unitPower(unit)
  }
  // Buying a twin turns two bodies into the next form (and may cascade).
  const merged = unitPower({ family: unit.family, rank: unit.rank + 1 })
  return merged - unitPower(twin) + unitPower(unit) * 0.35
}

/** Fill the bot's 5-slot line: strongest units, trait-aware with skill, melee in front. */
export const pickLine = (units: readonly UnitRef[], skill: number, rng: Rng): { line: (UnitRef | null)[]; bench: UnitRef[] } => {
  const byPower = units.slice().sort((a, b) => unitPower(b) - unitPower(a))
  let chosen = byPower.slice(0, LINE_BASE)
  let rest = byPower.slice(LINE_BASE)
  // Trait-aware swap (skill ≥ 0.45): a bench unit whose family sits at 1 or 3
  // in the line would lift it to a trait (2 / 4). Swap it in for the weakest
  // line unit whose family loses nothing by it (count 1, 3 or 5) when the raw
  // power given up is small.
  if (skill >= 0.45 && rest.length && chosen.length === LINE_BASE) {
    for (let pass = 0; pass < 2; pass++) {
      const counts = lineTraits(chosen)
      const countOf = (f: FamilyId): number => counts.find((t) => t.family === f)?.count ?? 0
      const cand = rest.find((u) => countOf(u.family) === 1 || countOf(u.family) === 3)
      if (!cand) break
      let dropIdx = -1
      for (let i = chosen.length - 1; i >= 0; i--) {
        const f = chosen[i]!.family
        if (f !== cand.family && countOf(f) % 2 === 1) { dropIdx = i; break }
      }
      if (dropIdx < 0) break
      const drop = chosen[dropIdx]!
      if (unitPower(cand) < unitPower(drop) * (0.55 + 0.1 * (1 - skill))) break
      chosen = chosen.map((u, i) => (i === dropIdx ? cand : u))
      rest = rest.filter((u) => u !== cand).concat([drop])
    }
  }
  // Arrangement: melee in front (tank before bruiser before skirmisher),
  // strongest first; ranged behind. A sloppy bot sometimes misorders.
  const meleeRank = (u: UnitRef): number => {
    const role = FAMILIES[u.family].role
    return FAMILIES[u.family].ranged ? 3 : role === 'tank' ? 0 : role === 'bruiser' ? 1 : 2
  }
  const ordered = chosen.slice().sort((a, b) => meleeRank(a) - meleeRank(b) || unitPower(b) - unitPower(a))
  if (rng.next() > 0.35 + skill && ordered.length > 1) {
    const i = rng.int(ordered.length - 1)
    const tmp = ordered[i]!
    ordered[i] = ordered[i + 1]!
    ordered[i + 1] = tmp
  }
  const line: (UnitRef | null)[] = Array.from({ length: LINE_BASE }, (_, i) => ordered[i] ?? null)
  return { line, bench: rest }
}

/**
 * Simulate a virtual player's shops for rounds 1..round and return its army.
 * Deterministic in (seed, round, skill, families, relicPool).
 */
export const botArmy = (a: BotArgs): BotArmy => {
  const skill = Math.max(0, Math.min(1, a.skill))
  const families = a.families.length ? a.families : STARTER_FAMILIES
  const relicPool = (a.relicPool ?? []).filter((r) => r !== 'soulPact')
  const botSeed = hashSeed(a.seed, 'bot')
  let units: UnitRef[] = []
  const relics: RelicId[] = []
  const rounds = Math.max(1, Math.floor(a.round))
  // Unspent gold carries over like a player's (2026-12-20): a bot whose board is
  // full and whose shop holds nothing worth a sale banks it for a bigger card.
  let bank = 0
  for (let r = 1; r <= rounds; r++) {
    const rng = createRng(hashSeed(botSeed, 'policy', r))
    let gold = bank + goldForRound(r)
    // A player who reached this round has fought the boss rounds before it and
    // — mostly — won their free relic. A ghost carries those relics, so a
    // faithful virtual player must too.
    if (isBossRound(r - 1) && relics.length < RELIC_SLOTS && rng.chance(0.55 + 0.4 * skill)) {
      const pool = relicPool.filter((x) => !relics.includes(x))
      const pick = rng.pick(pool)
      if (pick) relics.push(pick)
    }
    const roll = (rerollIndex: number) => rollShop({
      seed: botSeed, round: r, rerollIndex, runIndex: 0,
      families, relicPool, ownedRelics: relics, owned: units, carry: []
    })
    let offers = roll(0)
    // Sharp reroll: a spare gold buys a second look when the first holds
    // nothing to build on (no twin, no top-rank card).
    if (units.length && rng.chance(skill) && gold - REROLL_COST >= 3 * MIN_UNIT_COST && !shopHasValue(offers, units, r)) {
      gold -= REROLL_COST
      offers = roll(1)
    }
    // Relics: a sharp bot buys them once units stop being the bottleneck (the
    // line is full, or mid-run) — early, a relic costs ~2 units and loses
    // fights. A sloppy one flips a coin.
    const relicOffer = offers.find((o) => o.kind === 'relic' && o.relic && o.relic !== 'soulPact')
    const wantRelic = rng.chance(0.3 + 0.7 * skill)
      ? r >= SHARP_RELIC_FROM_ROUND || units.length >= LINE_BASE
      : rng.chance(0.5)
    if (relicOffer?.relic && wantRelic && relics.length < RELIC_SLOTS && gold >= RELIC_COST) {
      relics.push(relicOffer.relic)
      gold -= RELIC_COST
    }
    const bought = new Set<number>()
    const lean = leanFamily(units)
    for (;;) {
      let best = -1
      let bestScore = -Infinity
      const cards = offers.map((o, i) => ({ o, i })).filter(({ o, i }) => o.kind === 'unit' && !!o.unit && !bought.has(i) && o.cost <= gold)
      if (!cards.length) break
      if (rng.chance((1 - skill) * 0.5)) {
        // A sloppy pick: whatever affordable card catches the eye.
        best = cards[rng.int(cards.length)]!.i
      } else {
        // Value per gold (cards cost what they are made of, 2026-12-20): a
        // cheap twin that completes a merge beats a pricey stranger; a sharp
        // bot also weighs what the leftover gold can still buy.
        for (const { o, i } of cards) {
          let score = offerValue(o.unit!, units, r) / Math.max(1, o.cost)
          if (lean && o.unit!.family === lean) score *= 1 + 0.2 * skill
          score *= 1 + (rng.next() - 0.5) * 0.3 * (1 - skill)
          if (score > bestScore) { bestScore = score; best = i }
        }
      }
      if (best < 0) break
      const unit = offers[best]!.unit!
      const mergesNow = units.some((o) => canMergePair(o, unit) || !!enemyFusion(o, unit, r))
      if (units.length >= BOARD_SIZE && !mergesNow) {
        // Board full: sell the weakest if the card is clearly better.
        const weakest = units.reduce((w, u) => (unitPower(u) < unitPower(w) ? u : w), units[0]!)
        if (unitPower(weakest) * 1.2 >= unitPower(unit)) break
        units = units.filter((u) => u !== weakest)
        gold += sellValue(weakest.rank)
      }
      bought.add(best)
      gold -= offers[best]!.cost
      units = mergeAll([...units, { ...unit }], r)
    }
    bank = gold
  }
  const lineRng = createRng(hashSeed(botSeed, 'line', rounds))
  const { line, bench } = pickLine(units, skill, lineRng)
  return { line, bench, relics }
}

/**
 * Skill is also a small STAT dial: `power = 0.92 + 0.16 × skill` (±8 % around
 * 1). Shop luck dominates what any player — bot or human — can build, so a
 * sharper policy alone moves the win rate only a few points; the stat edge is
 * what gives "3 wins in a row → a sharper bot" real teeth. Measured in
 * `tests/legion/core/bots.test.ts`.
 */
export const skillPower = (skill: number): number =>
  Math.round((0.92 + 0.16 * Math.max(0, Math.min(1, skill))) * 1000) / 1000

/** A bot's battle side: its line as corrupted fighters + its relics. */
export const botSide = (a: BotArgs): BattleSideSpec => {
  const army = botArmy(a)
  return {
    units: army.line.map((u): BattleUnitSpec | null => (u ? { kind: 'fighter', family: u.family, rank: u.rank, corrupted: true } : null)),
    relics: army.relics,
    power: skillPower(a.skill)
  }
}

// ─── First-run script ───────────────────────────────────────────────────────

const walker = (w: WalkerId, level = 1): BattleUnitSpec => ({ kind: 'walker', walker: w, level })

/**
 * Seat a small hand-made side on the two straight rows (2026-12-21): melee in the front row
 * (slots 0–2), ranged walkers / fighters in the back row (3–4). With the old zig-zag the index
 * order alone put a second or third unit a step behind; in straight rows slots 1–2 stand level
 * with slot 0, so a healer or archer listed second would march out beside the brute.
 */
export const seatRows = (units: readonly BattleUnitSpec[]): (BattleUnitSpec | null)[] => {
  const ranged = (u: BattleUnitSpec): boolean =>
    u.kind === 'walker' ? !!WALKER_DEFS[u.walker].ranged : u.kind === 'fighter' ? !!FAMILIES[u.family].ranged : false
  const line: (BattleUnitSpec | null)[] = []
  const front = units.filter((u) => !ranged(u))
  const back = units.filter(ranged)
  front.forEach((u, i) => { line[i < 3 ? i : 3 + (i - 3)] = u })
  back.forEach((u) => {
    let i = 3
    while (line[i]) i++
    line[i] = u
  })
  return Array.from({ length: line.length }, (_, i) => line[i] ?? null)
}
const corrupted = (family: FamilyId, rank: number): BattleUnitSpec => ({ kind: 'fighter', family, rank, corrupted: true })

/** The show-off prologue's enemy: TWO T1 walkers (owner, 2026-12-16), a goblin in front and a slime —
 *  enough of a crowd that the meteor salvo has something to hit, still a short fight after tuning. */
export const showOffSide = (): BattleSideSpec => ({
  // Idea 2 (0.6.1): a horde out of the rift — six walkers (was two) against the lent legion.
  units: seatRows([walker('goblin'), walker('slime'), walker('goblin'), walker('caterpillar'), walker('slime'), walker('slime')]),
  relics: [],
  power: 1
})

/**
 * The untuned side of a scripted first-run round (1–4); null for others.
 * Round 4 is a real (sloppy) bot so the player meets "an army like mine".
 */
export const scriptedSide = (round: number, seed: number, families: readonly FamilyId[]): BattleSideSpec | null => {
  switch (round) {
    case 1: return { units: [walker('slime'), walker('slime')], relics: [], power: 1 }
    case 2: return { units: seatRows([walker('slime'), walker('caterpillar'), walker('goblin')]), relics: [], power: 1 }
    // Stone r2 in front + a Stone r1 → the Stone trait (front unit starts
    // shielded) — what the recap points at when it explains the near miss.
    case 3: return { units: [corrupted('stone', 2), corrupted('stone', 1), corrupted('sky', 1)], relics: [], power: 1 }
    case 4: return botSide({ seed, round: 4, skill: 0.25, families })
    default: return null
  }
}

/**
 * A/B `r3` (onboarding report §3): round 3's scripted near-miss LOSS lost 22 % of
 * the players who reached it (12–15 % in other rounds). Half the first runs fight
 * it as a narrow WIN instead, picked from the run's own seed so a reload, a cloud
 * restore and the re-sim all agree. The analytics tag the funnel by variant.
 */
export type R3Variant = 'loss' | 'win'
// Owner 2026-12-21: the A/B is over — round 3 is always the planned near-miss loss.
export const r3Variant = (_runSeed: number): R3Variant => 'loss'

/** The tuning band of a scripted first-run round (`r3`: the run's round-3 variant). */
export const scriptedBand = (round: number, r3: R3Variant = 'loss'): TuneTarget | null =>
  round === 1 ? BANDS.ftue1 : round === 2 ? BANDS.ftue2 : round === 3 ? (r3 === 'win' ? BANDS.ftue3win : BANDS.ftue3) : round === 4 ? BANDS.ftue4 : null

// ─── Boss rounds ────────────────────────────────────────────────────────────

/**
 * Which boss a boss round brings. Run 1 meets MIW's order (slime-tower at 5,
 * orc at 10, fire-dragon at 15); every later run continues the rotation
 * through all six, three new faces per run.
 */
export const bossFor = (runIndex: number, round: number): BossId => {
  const nth = Math.max(0, Math.floor(round / 5) - 1)
  const idx = (Math.max(0, runIndex - 1) * 3 + nth) % ALL_BOSSES.length
  return ALL_BOSSES[idx]!
}

/** Walker escort per boss round: light, and a little bigger every boss. */
const ESCORTS: readonly WalkerId[][] = [
  ['slime'],
  ['goblin', 'centaur'],
  ['ogre', 'dryad'],
  ['caterpillar', 'centaur']
]

/**
 * Levels a boss round adds on top of `enemies.bossLevelForRound` (the battle
 * workstream's "beatable by any sane line" floor), per boss of the run
 * (5, 10, 15, 20+). Measured with the policy player of the full-run suite:
 * win rate against a boss is a CLIFF (≈ 100 % → < 10 % within one level, ×2.1
 * stats), and these offsets sit on its shoulder — a boss round is a real,
 * rewarded fight (≈ 75–95 % for a plausible line at Bronze, a little less
 * per league) that never costs a heart.
 * The first run's round-5 boss ignores this: it is tuned (`BANDS.firstBoss`).
 */
export const BOSS_LEVEL_BONUS: readonly number[] = [1.5, 1.9, 1.6, 1.25]
/** Extra boss levels per league above Bronze (capped). Leagues sort players by
 *  results, not by what the shop can give them, and the cliff is steep (+0.3
 *  levels ≈ −35 points of win rate), so this stays tiny. */
export const BOSS_LEAGUE_BONUS = 0.05
export const BOSS_LEAGUE_BONUS_MAX = 0.25

/** Boss level for a boss round at a league. */
export const bossLevel = (round: number, leagueIndex: number): number => {
  const nth = Math.max(0, Math.floor(round / 5) - 1)
  const bonus = BOSS_LEVEL_BONUS[Math.min(nth, BOSS_LEVEL_BONUS.length - 1)]!
  const league = Math.min(BOSS_LEAGUE_BONUS_MAX, BOSS_LEAGUE_BONUS * Math.max(0, leagueIndex))
  return Math.round((bossLevelForRound(round) + bonus + league) * 100) / 100
}

export const bossSide = (a: { runIndex: number; round: number; leagueIndex: number }): BattleSideSpec => {
  const boss = bossFor(a.runIndex, a.round)
  const level = bossLevel(a.round, a.leagueIndex)
  const nth = Math.max(0, Math.floor(a.round / 5) - 1)
  const escort = ESCORTS[Math.min(nth, ESCORTS.length - 1)]!
  // Escorts trail the boss by a level (never below 1) — support, not the fight.
  const escortLevel = Math.max(1, Math.round((level - 1) * 100) / 100)
  // The sim stands a boss at BOSS_POS whatever its index; the escort takes the
  // front slots (0, 1) so it walks out AHEAD of the boss instead of standing
  // inside its sprite.
  return {
    // (a ranged escort — the dryad — stands in the back row: `seatRows`)
    units: [...seatRows(escort.map((w) => walker(w, escortLevel))), { kind: 'boss', boss, level }],
    relics: [],
    power: 1
  }
}

// ─── Opponent cards ─────────────────────────────────────────────────────────

/** The "vs" banner for a side: the boss, else the strongest fighter, else the first walker. */
export const bannerFor = (side: BattleSideSpec): OpponentInfo['banner'] => {
  let bestFighter: { tier: number; power: number } | null = null
  let firstWalker: WalkerId | null = null
  for (const u of side.units) {
    if (!u) continue
    if (u.kind === 'boss') return { kind: 'boss', boss: u.boss }
    if (u.kind === 'walker') { firstWalker ??= u.walker; continue }
    const p = unitPower({ family: u.family, rank: u.rank })
    if (!bestFighter || p > bestFighter.power) bestFighter = { tier: portraitTier(u.family, u.rank), power: p }
  }
  if (bestFighter) return { kind: 'fighter', tier: bestFighter.tier }
  return { kind: 'walker', walker: firstWalker ?? 'slime' }
}

/** Trophies shown for a bot: the player's own ± a few (never negative). */
export const botTrophies = (seed: number, playerTrophies: number): number =>
  Math.max(0, Math.floor(playerTrophies) + createRng(hashSeed(seed, 'trophies')).int(11) - 5)

/** Wrap a side as a bot / scripted opponent. */
export const botOpponent = (source: 'bot' | 'scripted', seed: number, side: BattleSideSpec, playerTrophies: number): OpponentInfo => ({
  source,
  name: botName(seed),
  trophies: botTrophies(seed, playerTrophies),
  side,
  banner: bannerFor(side)
})

/** Wrap a boss side (its name is an i18n key). */
export const bossOpponent = (side: BattleSideSpec): OpponentInfo => {
  const boss = side.units.find((u): u is Extract<BattleUnitSpec, { kind: 'boss' }> => u?.kind === 'boss')
  const id: BossId = boss?.boss ?? 'slime-tower'
  return { source: 'boss', name: bossNameKey(id), nameIsKey: true, trophies: 0, side, banner: { kind: 'boss', boss: id } }
}

/** Max rank a bot unit may reach (sanity for callers that build armies by hand). */
export const clampFighterRank = (family: FamilyId, rank: number): number => Math.max(1, Math.min(maxRank(family), Math.floor(rank)))
