import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Spy on the tuner: these tests pin WHICH rounds are tuned and to WHAT band.
// Whether the real tuner then lands the band is `fullRun.test.ts`'s job.
const h = vi.hoisted(() => ({ calls: [] as { want: string; hpBand: [number, number]; enemyUnits: number }[] }))
vi.mock('@/game/legion/tuning', () => ({
  tunePower: (o: { init: { enemy: { units: unknown[] } }; want: string; hpBand: [number, number] }) => {
    h.calls.push({ want: o.want, hpBand: o.hpBand, enemyUnits: o.init.enemy.units.filter(Boolean).length })
    return 1.25
  }
}))

import {
  GHOST_TIMEOUT_MS,
  botPower,
  botSkill,
  fetchGhost,
  opponentPlan,
  resolveBotOpponent,
  resolveOpponent,
  sanitizeGhost,
  setGhostProvider
} from '@/game/legion/opponents'
import { BANDS, r3Variant, skillPower } from '@/game/legion/bots'
import { PLANNED_BAND } from '@/game/legion/director'
import { defaultProfile } from '@/game/legion/profile'
import { newRun } from '@/game/legion/run'
import type { LegionProfile, OpponentInfo, RoundRecord, RunState } from '@/game/legion/types'
import { STARTER_CTX, u, withBoard } from './helpers'

const PROFILE: LegionProfile = { ...defaultProfile(), runsStarted: 1, trophies: 6, bestTrophies: 6 }

const runAt = (runIndex: number, round: number, history: RoundRecord['outcome'][] = []): RunState => {
  const base = newRun({ runIndex, seed: 4242, runId: 'o', ctx: STARTER_CTX })
  return withBoard({
    ...base,
    showOff: false,
    round,
    history: history.map((outcome, i) => ({ round: i + 1, outcome, opponent: { source: 'bot', name: '', trophies: 0 }, lifeLost: false, bossRound: false }))
  }, { line: [u('stone', 2), u('ember', 2), u('frost', 1)] })
}

const GHOST: OpponentInfo = {
  source: 'ghost', name: 'Someone', trophies: 11, ghostId: 'g1',
  side: { units: [{ kind: 'fighter', family: 'sky', rank: 2 }, null, { kind: 'fighter', family: 'frost', rank: 1 }], relics: ['warcry'] },
  banner: { kind: 'fighter', tier: 12 }
}

beforeEach(() => { h.calls.length = 0 })
afterEach(() => { setGhostProvider(null); vi.useRealTimers() })

describe('opponentPlan', () => {
  it('boss every 5th round; scripted rounds 1–4 of run 1; warm-up rounds 1–4 later; then ghost-or-bot', () => {
    expect([1, 2, 3, 4, 5, 6, 9, 10, 11, 15].map((round) => opponentPlan({ round, runIndex: 1 })))
      .toEqual(['scripted', 'scripted', 'scripted', 'scripted', 'boss', 'ghostOrBot', 'ghostOrBot', 'boss', 'ghostOrBot', 'boss'])
    expect([1, 4, 5, 6].map((round) => opponentPlan({ round, runIndex: 3 }))).toEqual(['warmup', 'warmup', 'boss', 'ghostOrBot'])
  })
})

describe('resolveBotOpponent', () => {
  it('run 1 rounds 1–4: scripted sides, each tuned to its band against the player', () => {
    // Round 3 is the planned near-miss loss (the A/B r3 ended 2026-12-21).
    expect(r3Variant(4242)).toBe('loss')
    const want = [BANDS.ftue1, BANDS.ftue2, BANDS.ftue3, BANDS.ftue4]
    for (let round = 1; round <= 4; round++) {
      h.calls.length = 0
      const o = resolveBotOpponent(runAt(1, round), PROFILE)
      expect(o.source).toBe('scripted')
      expect(o.director).toBe(round === 3 ? 'planned' : undefined)
      // tuned (the outcome guard may nudge the tuner's 1.25 until the wanted side wins)
      expect(o.side.power).not.toBe(1)
      expect(h.calls).toEqual([{ want: want[round - 1]!.want, hpBand: want[round - 1]!.hpBand, enemyUnits: o.side.units.filter(Boolean).length }])
      expect(o.name).toMatch(/^[A-Z][a-z]+ \d{2,4}$/)
    }
  })

  it('round 5 of every run: the first boss, a planned near-miss loss (owner 2026-12-21)', () => {
    const o = resolveBotOpponent(runAt(1, 5), PROFILE)
    expect(o).toMatchObject({ source: 'boss', name: 'legionData.bosses.slime-tower', nameIsKey: true, director: 'planned' })
    // one tuning per damage bias tried (LOSS_ATK_BIASES) until the band is landed — always the same band
    expect(h.calls.length).toBeGreaterThan(0)
    for (const c of h.calls) expect(c).toEqual({ want: 'loss', hpBand: BANDS.firstBoss.hpBand, enemyUnits: 2 })
    h.calls.length = 0
    const later = resolveBotOpponent(runAt(2, 5), PROFILE)
    expect(later).toMatchObject({ source: 'boss', director: 'planned' })
    expect(h.calls.length).toBeGreaterThan(0)
    for (const c of h.calls) expect(c).toMatchObject({ want: 'loss', hpBand: BANDS.firstBoss.hpBand })
  })

  it('later bosses go through the director: tuned only to trim a win or soften a loss', () => {
    const o = resolveBotOpponent(runAt(1, 10), PROFILE)
    expect(o.name).toBe('legionData.bosses.orc')
    if (o.director) expect(['trim', 'soften', 'mercy']).toContain(o.director)
    else expect(h.calls).toHaveLength(0)
  })

  it('runs ≥ 2, rounds 1–4: a warm-up bot tuned to a close win — and round 3 the planned near-miss loss', () => {
    const o = resolveBotOpponent(runAt(2, 2), PROFILE)
    expect(o.source).toBe('bot')
    expect(h.calls).toEqual([expect.objectContaining({ want: 'win', hpBand: BANDS.warmup.hpBand })])
    expect(o.side.units.every((x) => !x || (x.kind === 'fighter' && x.corrupted))).toBe(true)
    h.calls.length = 0
    const r3 = resolveBotOpponent(runAt(2, 3), PROFILE)
    expect(r3).toMatchObject({ source: 'bot', director: 'planned' })
    expect(h.calls.length).toBeGreaterThan(0)
    for (const c of h.calls) expect(c).toMatchObject({ want: 'loss', hpBand: [...PLANNED_BAND] })
  })

  it('round ≥ 6: a bot a notch above its build unless the director trims / softens it — any loss calls the mercy band', () => {
    const run = runAt(2, 7, ['win', 'loss', 'win'])
    const plain = resolveBotOpponent(run, PROFILE)
    if (plain.director) {
      expect(['trim', 'soften']).toContain(plain.director)
      expect(h.calls.length).toBeGreaterThan(0) // a soften may try several damage biases
    } else {
      expect(plain.side.power).toBeCloseTo(skillPower(botSkill(run, PROFILE.trophies)) * botPower(0), 6)
      expect(h.calls).toHaveLength(0)
    }
    h.calls.length = 0
    // One loss is enough (2026-12-20). The tuner may run again on a thinner side
    // when even its floor beats the line (`mercySide`) — always for a narrow win.
    const mercy = resolveBotOpponent(runAt(2, 7, ['win', 'win', 'loss']), PROFILE)
    expect(mercy.director).toBe('mercy')
    expect(mercy.side.power).not.toBe(1)
    expect(h.calls.length).toBeGreaterThan(0)
    for (const c of h.calls) expect(c).toMatchObject({ want: 'win', hpBand: BANDS.mercy.hpBand })
  })

  it('3 wins in a row make the next bot sharper', () => {
    const calm = botSkill(runAt(2, 8, ['win', 'loss', 'win', 'win']), 6)
    const hot = botSkill(runAt(2, 8, ['loss', 'win', 'win', 'win']), 6)
    expect(hot).toBeGreaterThan(calm)
    expect(botSkill(runAt(2, 12), 6)).toBeGreaterThan(botSkill(runAt(2, 6), 6))
    expect(botSkill(runAt(2, 8), 200)).toBeGreaterThan(botSkill(runAt(2, 8), 0))
  })

  it('is deterministic: the same run rolls the same opponent (a reload changes nothing)', () => {
    const r = runAt(2, 8, ['win', 'win'])
    expect(resolveBotOpponent(r, PROFILE)).toEqual(resolveBotOpponent(r, PROFILE))
    expect(resolveBotOpponent({ ...r, round: 9 }, PROFILE)).not.toEqual(resolveBotOpponent(r, PROFILE))
  })
})

describe('ghosts', () => {
  it('from round 6 the provider\'s ghost is used — its units untouched, its power only by the director — with the query it needs', async () => {
    const seen: unknown[] = []
    setGhostProvider(async (q) => { seen.push(q); return GHOST })
    const o = await resolveOpponent(runAt(2, 6, ['win']), PROFILE, 123)
    expect(o).toMatchObject({ source: 'ghost', name: 'Someone', ghostId: 'g1', trophies: 11 })
    expect(o.side.units).toEqual(GHOST.side.units)
    if (o.director) expect(['trim', 'soften']).toContain(o.director)
    else expect(o.side.power).toBe(1)
    expect(h.calls).toHaveLength(o.director ? 1 : 0)
    expect(seen).toEqual([{ round: 6, trophies: 6, wins: 0, lives: 5, runIndex: 2, now: 123 }])
  })

  it('a fate-eligible round (won the last gap − 1 rounds) never asks for a ghost: the shop could not preview it', async () => {
    const provider = vi.fn(async () => GHOST)
    setGhostProvider(provider)
    const o = await resolveOpponent(runAt(2, 7, ['win', 'win', 'win', 'win']), PROFILE)
    expect(o.source).toBe('bot')
    expect(provider).not.toHaveBeenCalled()
  })

  it('never on boss rounds or before GHOST_FROM_ROUND', async () => {
    const provider = vi.fn(async () => GHOST)
    setGhostProvider(provider)
    expect((await resolveOpponent(runAt(2, 10), PROFILE)).source).toBe('boss')
    expect((await resolveOpponent(runAt(2, 4), PROFILE)).source).toBe('bot')
    expect((await resolveOpponent(runAt(1, 3), PROFILE)).source).toBe('scripted')
    expect(provider).not.toHaveBeenCalled()
  })

  it('falls back to a bot when the provider throws, returns null or returns junk', async () => {
    setGhostProvider(async () => { throw new Error('offline') })
    expect((await resolveOpponent(runAt(2, 7), PROFILE)).source).toBe('bot')
    setGhostProvider(async () => null)
    expect((await resolveOpponent(runAt(2, 7), PROFILE)).source).toBe('bot')
    setGhostProvider(async () => ({ nope: true }) as unknown as OpponentInfo)
    expect((await resolveOpponent(runAt(2, 7), PROFILE)).source).toBe('bot')
  })

  it('falls back to a bot after GHOST_TIMEOUT_MS', async () => {
    vi.useFakeTimers()
    setGhostProvider(() => new Promise(() => { /* never answers */ }))
    const p = resolveOpponent(runAt(2, 7), PROFILE)
    await vi.advanceTimersByTimeAsync(GHOST_TIMEOUT_MS - 1)
    let settled = false
    void p.then(() => { settled = true })
    await Promise.resolve()
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(2)
    expect((await p).source).toBe('bot')
    expect(GHOST_TIMEOUT_MS).toBe(1500)
  })

  it('fetchGhost resolves null without a provider', async () => {
    expect(await fetchGhost({ round: 6, trophies: 0, wins: 0, lives: 5, runIndex: 2 })).toBeNull()
  })

  it('sanitizeGhost keeps only a real, legal line', () => {
    const g = sanitizeGhost({
      source: 'bot', name: '  Mallory  ', trophies: -3,
      side: {
        units: [
          { kind: 'fighter', family: 'sky', rank: 2, corrupted: true },
          { kind: 'walker', walker: 'ogre', level: 9 },
          { kind: 'fighter', family: 'ember', rank: 99 },
          { kind: 'boss', boss: 'orc', level: 9 },
          { kind: 'fighter', family: 'void', rank: 3 },
          { kind: 'fighter', family: 'frost', rank: 1 }
        ],
        relics: ['meteor', 'soulPact', 'meteor', 'bogus', 'heal', 'warcry', 'reviveGuard'],
        power: 9
      },
      banner: { kind: 'boss', boss: 'orc' }
    })!
    expect(g.source).toBe('ghost')
    expect(g.name).toBe('Mallory')
    expect(g.trophies).toBe(0)
    // six slots since 2026-12-21 (a crowned player's line): the 6th unit stays
    expect(g.side.units).toEqual([{ kind: 'fighter', family: 'sky', rank: 2 }, null, null, null, { kind: 'fighter', family: 'void', rank: 3 }, { kind: 'fighter', family: 'frost', rank: 1 }])
    expect(g.side.relics).toEqual(['meteor', 'heal', 'warcry'])
    expect(g.side.power).toBe(1)
    expect(g.banner).toEqual({ kind: 'fighter', tier: 173 })
    expect(sanitizeGhost({ side: { units: [null, { kind: 'walker', walker: 'slime', level: 1 }], relics: [] } })).toBeNull()
    // Nameless ghosts get a generated (untranslated) commander name.
    const anon = sanitizeGhost({ ghostId: 'row-9', side: { units: [{ kind: 'fighter', family: 'ember', rank: 1 }], relics: [] } })!
    expect(anon.name).toMatch(/^[A-Z][a-z]+ \d{2,4}$/)
    expect(sanitizeGhost(null)).toBeNull()
  })
})
