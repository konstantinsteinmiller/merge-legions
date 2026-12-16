/**
 * The trained bot's TRAINING GROUND: whole runs through the pure run reducers
 * and the real battle sim — exactly the calls `useLegionRun` makes — with the
 * bot's `nextMove` deciding every shop move and its meteor reflex tapping in
 * battle. No DOM, no Vue, seeded: a run here replays bit for bit.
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
  reroll,
  sell,
  type ShopContext
} from '@/game/legion/run'
import { applyRunEnd, awardRoundWin, defaultProfile, noteRunStarted } from '@/game/legion/profile'
import { resolveBotOpponent } from '@/game/legion/opponents'
import { createBattle, DT } from '@/game/legion/battle'
import { createRng, hashSeed } from '@/game/legion/rng'
import { isBossRound, WINS_TO_CROWN } from '@/game/legion/constants'
import { RELIC_NUMBERS } from '@/game/legion/relics'
import { ALL_GATES, moveKey, nextMove, POLICY, type BotMove, type Policy, type PolicyGates } from '@/game/bot/policy'
import type { BattleOutcome, BattleResult, LegionProfile, RunState } from '@/game/legion/types'
import type { BattleInit } from '@/game/legion/battle'

const ctxOf = (p: LegionProfile): ShopContext => ({ families: p.unlockedFamilies, relicPool: p.unlockedRelics })

/** Apply one bot move through the reducer the UI action calls. */
export const applyMove = (s: RunState, m: BotMove, ctx: ShopContext): RunState | null => {
  const r = m.kind === 'buy' ? buy(s, m.offer, m.to)
    : m.kind === 'relic' ? buyRelic(s, m.offer)
      : m.kind === 'move' ? moveUnit(s, m.from, m.to)
        : m.kind === 'sell' ? sell(s, m.from)
          : m.kind === 'reroll' ? reroll(s, ctx)
            : null
  return r && r.ok ? r.state : null
}

/** One shop phase: moves until FIGHT. Throws on a stuck shop (a policy bug). */
export const playBotShop = (s: RunState, ctx: ShopContext, o: { policy?: Policy; gates?: PolicyGates; seed: number }): { state: RunState; moves: string[] } => {
  const rng = createRng(hashSeed(o.seed, s.round, 'bot-slip'))
  const failed = new Set<string>()
  const moves: string[] = []
  for (let guard = 0; guard < 80; guard++) {
    const m = nextMove(s, { policy: o.policy, gates: o.gates, rand: () => rng.next(), avoid: (x) => failed.has(moveKey(x)) })
    if (!m) throw new Error(`round ${s.round}: no move and no fight`)
    if (m.kind === 'fight') return { state: s, moves }
    const next = applyMove(s, m, ctx)
    if (!next) { failed.add(moveKey(m)); continue }
    moves.push(moveKey(m))
    s = next
  }
  throw new Error(`round ${s.round}: shop did not converge: ${moves.slice(-12).join(' ')}`)
}

/** The battle, stepped like the arena, with the meteor tapped `meteorDelay` s after it is ready. */
export const fightWithReflex = (init: BattleInit, meteorDelay: number | null): BattleResult => {
  const b = createBattle(init)
  const readyAt = RELIC_NUMBERS.meteor.readyAt
  for (let guard = 0; guard < 1e6 && !b.over; guard++) {
    if (meteorDelay !== null && b.meteor.ready && !b.meteor.cast && b.t >= readyAt + meteorDelay) b.castMeteor()
    b.step(DT)
  }
  return b.result!
}

export interface BotRoundLog { round: number; outcome: BattleOutcome; boss: boolean; lifeLost: boolean; moves: number; log: string[] }
export interface BotRunLog { run: RunState; profile: LegionProfile; rounds: BotRoundLog[] }

export const playBotRun = (a: {
  seed: number
  profile: LegionProfile
  policy?: Policy
  gates?: PolicyGates
  /** Seconds after "ready" the reflex taps the meteor; null = never (auto-cast). */
  meteorDelay?: number | null
  maxRounds?: number
}): BotRunLog => {
  let profile = noteRunStarted(a.profile)
  let s = newRun({ runIndex: profile.runsStarted, seed: a.seed, runId: `bot-${a.seed}`, ctx: ctxOf(profile) })
  const rounds: BotRoundLog[] = []
  const maxRounds = a.maxRounds ?? 40
  while (s.phase !== 'ended' && s.round <= maxRounds) {
    const prologue = !!s.showOff
    const shop = playBotShop(s, ctxOf(profile), { policy: a.policy, gates: a.gates, seed: hashSeed(a.seed, 'bot') })
    s = shop.state
    const b = beginBattle(s, resolveBotOpponent(s, profile))
    if (!b.ok) throw new Error(`round ${s.round}: cannot fight (${b.reason})`)
    s = b.state
    const result = fightWithReflex(battleInitFor(s)!, a.meteorDelay === undefined ? 0.6 : a.meteorDelay)
    const applied = applyBattleResult(s, result, ctxOf(profile))
    if (!applied.ok) throw new Error(applied.reason)
    s = applied.state
    if (result.outcome === 'win' && !prologue) profile = awardRoundWin(profile)
    if (!prologue) rounds.push({ round: s.round, outcome: result.outcome, boss: isBossRound(s.round), lifeLost: applied.lifeLost, moves: shop.moves.length, log: shop.moves })
    const c = closeRecap(s, ctxOf(profile))
    if (!c.ok) throw new Error(c.reason)
    s = c.state
  }
  if (s.phase === 'ended') profile = applyRunEnd(profile, s).profile
  return { run: s, profile, rounds }
}

/** A career: `runs` runs back to back on one profile (what "endless" plays). */
export const playCareer = (a: { seed: number; runs: number; policy?: Policy; meteorDelay?: number | null; gates?: PolicyGates }): BotRunLog[] => {
  let profile = defaultProfile()
  const out: BotRunLog[] = []
  for (let i = 0; i < a.runs; i++) {
    const log = playBotRun({ seed: hashSeed(a.seed, 'run', i), profile, policy: a.policy, meteorDelay: a.meteorDelay, gates: a.gates ?? ALL_GATES })
    out.push(log)
    profile = log.profile
  }
  return out
}

/** The training score: wins per run (a crown counts double). */
export const careerScore = (logs: readonly BotRunLog[]): number =>
  logs.reduce((n, l) => n + l.run.wins + (l.run.wins >= WINS_TO_CROWN ? WINS_TO_CROWN : 0), 0) / Math.max(1, logs.length)

export { POLICY }
