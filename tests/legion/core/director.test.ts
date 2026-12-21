/**
 * The difficulty director (roadmap #19): the fate rhythm and its guards, heat, and — with the REAL battle sim and
 * tuner — what it does to an actual fight.
 */
import { describe, expect, it } from 'vitest'
import {
  FATE_BAND,
  FATE_FROM_ROUND,
  FATE_MIN_LIVES,
  HEAT_MAX,
  SOFTEN_BAND,
  fateBudget,
  fateGap,
  heatAfterRun,
  heatOf,
  isFateEligible,
  slackLine,
  trimCap
} from '@/game/legion/director'
import { resolveBotOpponent } from '@/game/legion/opponents'
import { applyRunEnd, defaultProfile, sanitizeProfile } from '@/game/legion/profile'
import { battleInitFor, beginBattle, newRun } from '@/game/legion/run'
import { simulateBattle } from '@/game/legion/battle'
import type { DirectorTag, LegionProfile, RoundRecord, RunState } from '@/game/legion/types'
import { STARTER_CTX, u, withBoard } from './helpers'

const PROFILE: LegionProfile = { ...defaultProfile(), runsStarted: 1, trophies: 6, bestTrophies: 6 }
const rec = (outcome: RoundRecord['outcome'], round: number, director?: DirectorTag): RoundRecord =>
  ({ round, outcome, opponent: { source: 'bot', name: '', trophies: 0 }, lifeLost: outcome === 'loss', bossRound: false, ...(director ? { director } : {}) })

const runAt = (o: { seed?: number; runIndex?: number; round: number; history?: RoundRecord[]; lives?: number; line?: RunState['line']; bench?: RunState['bench'] }): RunState => {
  const base = newRun({ runIndex: o.runIndex ?? 2, seed: o.seed ?? 4242, runId: 'd', ctx: STARTER_CTX })
  return withBoard({ ...base, showOff: false, round: o.round, lives: o.lives ?? 5, history: o.history ?? [] },
    { line: o.line ?? [u('stone', 2), u('ember', 2), u('frost', 1)], bench: o.bench ?? [] })
}
const wins = (n: number): RoundRecord[] => Array.from({ length: n }, (_, i) => rec('win', i + 1))

describe('heat', () => {
  it('+1 per crown, −1 per failed run, clamped to 0..HEAT_MAX; stored only when > 0', () => {
    expect(heatAfterRun(0, false)).toBe(0)
    expect(heatAfterRun(0, true)).toBe(1)
    expect(heatAfterRun(HEAT_MAX, true)).toBe(HEAT_MAX)
    expect(heatAfterRun(3, false)).toBe(2)
    const crowned = applyRunEnd(defaultProfile(), { wins: 10 }).profile
    expect(crowned.heat).toBe(1)
    expect(applyRunEnd(crowned, { wins: 3 }).profile.heat).toBeUndefined()
    expect(sanitizeProfile({ ...defaultProfile(), heat: 99 }).heat).toBe(HEAT_MAX)
    expect(sanitizeProfile({ ...defaultProfile(), heat: -2 })).not.toHaveProperty('heat')
    expect(heatOf(defaultProfile())).toBe(0)
  })

  it('a hotter player gets tighter wins, the 3-round gap more often and one more fate loss', () => {
    // 2026-12-21: every win ends close (≤ 15 % HP left) and fate tops up the two planned defeats (round 3, boss 5)
    expect(trimCap(0)).toBe(0.15)
    expect(trimCap(HEAT_MAX)).toBeLessThan(trimCap(0))
    expect(fateBudget(0)).toBe(1)
    expect(fateBudget(2)).toBe(2)
    const threes = (heat: number) => Array.from({ length: 400 }, (_, i) => fateGap(i * 7919 + 1, heat)).filter((g) => g === 3).length
    expect(threes(HEAT_MAX)).toBeGreaterThan(threes(0) + 80)
    expect(fateGap(4242, 0)).toBe(fateGap(4242, 0))
  })
})

describe('fate eligibility', () => {
  const gapOf = (seed: number) => fateGap(seed, 0)
  const seed3 = Array.from({ length: 50 }, (_, i) => i + 1).find((s) => gapOf(s) === 3)!
  const seed4 = Array.from({ length: 50 }, (_, i) => i + 1).find((s) => gapOf(s) === 4)!

  // (rounds 1–5 follow the planned rhythm — loss 3, win 4, boss loss 5 — so fate starts at FATE_FROM_ROUND)
  it('after gap − 1 wins in a row: a loss resets the count', () => {
    const lossThenWins = (n: number): RoundRecord[] => [rec('loss', 5), ...Array.from({ length: n }, (_, i) => rec('win', 6 + i))]
    expect(isFateEligible(runAt({ seed: seed3, round: 8, history: lossThenWins(2) }), 0)).toBe(true)
    expect(isFateEligible(runAt({ seed: seed3, round: 7, history: lossThenWins(1) }), 0)).toBe(false)
    expect(isFateEligible(runAt({ seed: seed4, round: 8, history: lossThenWins(2) }), 0)).toBe(false)
    expect(isFateEligible(runAt({ seed: seed4, round: 9, history: lossThenWins(3) }), 0)).toBe(true)
    expect(isFateEligible(runAt({ seed: seed3, round: 9, history: [...lossThenWins(2), rec('loss', 8)] }), 0)).toBe(false)
  })

  it('never on a boss round, before FATE_FROM_ROUND, below FATE_MIN_LIVES hearts or past the budget', () => {
    expect(isFateEligible(runAt({ seed: seed3, round: 10, history: wins(9) }), 0)).toBe(false)
    expect(isFateEligible(runAt({ seed: seed3, round: FATE_FROM_ROUND - 1, history: wins(4) }), 0)).toBe(false)
    expect(isFateEligible(runAt({ seed: seed3, runIndex: 1, round: 4, history: wins(3) }), 0)).toBe(false)
    expect(isFateEligible(runAt({ seed: seed3, round: 8, history: wins(7), lives: FATE_MIN_LIVES - 1 }), 0)).toBe(false)
    expect(isFateEligible(runAt({ seed: seed3, round: 8, history: wins(7), lives: FATE_MIN_LIVES }), 0)).toBe(true)
    const oneFate = [rec('loss', 1, 'fate'), ...wins(6).map((r, i) => ({ ...r, round: i + 2 }))]
    expect(isFateEligible(runAt({ seed: seed3, round: 8, history: oneFate }), 0)).toBe(false)
    expect(isFateEligible(runAt({ seed: seed3, round: 8, history: oneFate }), 2)).toBe(true)
  })

  it('slack: empty pads while units wait on the bench', () => {
    expect(slackLine(runAt({ round: 6 }))).toBe(false)
    expect(slackLine(runAt({ round: 6, bench: [u('sky', 1)] }))).toBe(true)
    expect(slackLine(runAt({ round: 6, line: [u('stone', 1), u('stone', 1), u('stone', 1), u('stone', 1), u('stone', 1)], bench: [u('sky', 1)] }))).toBe(false)
  })
})

describe('on a real fight (battle sim + tuner)', () => {
  const STRONG: RunState['line'] = [u('stone', 5), u('ember', 5), u('ember', 5), u('frost', 5), u('frost', 5)]
  const fight = (run: RunState) => {
    const o = resolveBotOpponent(run, PROFILE)
    const b = beginBattle(run, o)
    if (!b.ok) throw new Error(b.reason)
    return { o, r: simulateBattle(battleInitFor(b.state)!) }
  }

  it('a dominant line on a fate-eligible round loses narrowly (the enemy keeps 3–15 % HP)', () => {
    const seed = Array.from({ length: 50 }, (_, i) => i + 1).find((s) => fateGap(s, 0) === 3)!
    const { o, r } = fight(runAt({ seed, round: 7, history: wins(6), line: STRONG }))
    expect(o.director).toBe('fate')
    expect(r.outcome).toBe('loss')
    expect(r.hpFrac.enemy).toBeGreaterThanOrEqual(FATE_BAND[0] - 0.05)
    expect(r.hpFrac.enemy).toBeLessThanOrEqual(FATE_BAND[1] + 0.05)
  })

  it('…and outside the rhythm wins, but trimmed below the cap — never a walkover', () => {
    // (one win since the last loss: off the fate rhythm, and not the mercy round right after a loss)
    // over several seeds: wins everywhere, never above the cap, and the trim does engage
    // (a seed whose natural win already sits under the cap is left alone)
    const tags: (string | undefined)[] = []
    for (let seed = 4242; seed < 4250; seed++) {
      const { o, r } = fight(runAt({ seed, round: 7, history: [...wins(4), rec('loss', 5), rec('win', 6)], line: STRONG }))
      tags.push(o.director)
      expect(r.outcome).toBe('win')
      expect(r.hpFrac.player).toBeLessThanOrEqual(trimCap(0) + 0.05)
    }
    expect(tags).toContain('trim')
  })

  it('an outclassed line is beaten closely — unless it left pads empty with units on the bench', () => {
    const weak: RunState['line'] = [u('stone', 4), u('ember', 4), u('ember', 4), u('frost', 4), u('frost', 4)]
    const hist = [...wins(3), rec('loss', 4), rec('win', 5), rec('win', 6), rec('win', 7), rec('loss', 8), rec('win', 9), rec('loss', 10), rec('win', 11)]
    const { o, r } = fight(runAt({ round: 13, history: hist, line: weak }))
    expect(o.director).toBe('soften')
    expect(r.outcome).toBe('loss')
    expect(r.hpFrac.enemy).toBeLessThanOrEqual(SOFTEN_BAND[1] + 0.05)
    const slack = fight(runAt({ round: 13, history: hist, line: [u('stone', 4), null, null, null, null], bench: [u('ember', 4), u('frost', 4)] }))
    expect(slack.o.director).toBeUndefined()
    expect(slack.r.outcome).toBe('loss')
  })
})
