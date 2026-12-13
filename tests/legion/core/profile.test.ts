import { describe, expect, it } from 'vitest'
import {
  ALL_RELIC_IDS,
  FAMILY_UNLOCK_RULES,
  RELIC_UNLOCK_RULES,
  STARTER_RELICS,
  applyRunEnd,
  applyUnlocks,
  awardRoundWin,
  defaultProfile,
  lockedFamilies,
  markDiscovered,
  nextUnlocks,
  sanitizeProfile,
  unlockFamily,
  unlockRelic
} from '@/game/legion/profile'
import { FAMILY_UNLOCK_ORDER, STARTER_FAMILIES } from '@/game/legion/families'
import type { LegionProfile } from '@/game/legion/types'
import { deepFreeze } from './helpers'

const P = (over: Partial<LegionProfile> = {}): LegionProfile => deepFreeze({ ...defaultProfile(), ...over })

describe('defaults', () => {
  it('a new profile has the starter families + the four starter relics', () => {
    const p = defaultProfile()
    expect(p.unlockedFamilies).toEqual([...STARTER_FAMILIES])
    expect(p.unlockedRelics).toEqual(['meteor', 'heal', 'shieldCrest', 'warcry'])
    expect(STARTER_RELICS).toEqual(['meteor', 'heal', 'shieldCrest', 'warcry'])
    expect(p).toMatchObject({ runsStarted: 0, runsFinished: 0, crowns: 0, trophies: 0, bestTrophies: 0, bestWins: 0, discovered: [] })
  })

  it('every relic has exactly one source (starter or an unlock rule)', () => {
    const fromRules = RELIC_UNLOCK_RULES.map((r) => r.id)
    expect([...STARTER_RELICS, ...fromRules].sort()).toEqual([...ALL_RELIC_IDS].sort())
    expect(FAMILY_UNLOCK_RULES.map((r) => r.id)).toEqual([...FAMILY_UNLOCK_ORDER])
  })
})

describe('trophies', () => {
  it('+1 per round win, tracked in bestTrophies', () => {
    const p = awardRoundWin(awardRoundWin(P()))
    expect(p.trophies).toBe(2)
    expect(p.bestTrophies).toBe(2)
  })

  it('+5 for the crown', () => {
    const r = applyRunEnd(P({ trophies: 10, bestTrophies: 10 }), { wins: 10 })
    expect(r.crowned).toBe(true)
    expect(r.trophyDelta).toBe(5)
    expect(r.profile.trophies).toBe(15)
    expect(r.profile.crowns).toBe(1)
    expect(r.profile.bestWins).toBe(10)
  })

  it('−2 for a run with fewer than 3 wins, never below the league floor', () => {
    expect(applyRunEnd(P({ trophies: 20, bestTrophies: 20 }), { wins: 2 }).profile.trophies).toBe(18)
    // Silver starts at 30: 31 → 30, not 29.
    expect(applyRunEnd(P({ trophies: 31, bestTrophies: 31 }), { wins: 0 }).profile.trophies).toBe(30)
    expect(applyRunEnd(P({ trophies: 30, bestTrophies: 30 }), { wins: 1 }).profile.trophies).toBe(30)
    expect(applyRunEnd(P({ trophies: 1, bestTrophies: 1 }), { wins: 0 }).profile.trophies).toBe(0)
    // 3+ wins: no penalty, no bonus at run end (wins were paid live).
    expect(applyRunEnd(P({ trophies: 20, bestTrophies: 20 }), { wins: 3 }).trophyDelta).toBe(0)
  })

  it('bestTrophies never goes down', () => {
    const r = applyRunEnd(P({ trophies: 20, bestTrophies: 25 }), { wins: 0 })
    expect(r.profile.trophies).toBe(18)
    expect(r.profile.bestTrophies).toBe(25)
  })

  it('counts finished runs and reports league changes', () => {
    const r = applyRunEnd(P({ trophies: 27, bestTrophies: 27, runsStarted: 3, runsFinished: 2 }), { wins: 10 })
    expect(r.profile.runsFinished).toBe(3)
    expect(r.leagueBefore).toBe(0)
    expect(r.leagueAfter).toBe(1) // 32 → Silver
  })
})

describe('unlocks', () => {
  it('Void joins after the first finished run (or at 10 trophies)', () => {
    const r = applyRunEnd(P({ runsStarted: 1 }), { wins: 4 })
    expect(r.newFamilies).toEqual(['void'])
    expect(r.profile.unlockedFamilies).toContain('void')
    expect(applyUnlocks(P({ bestTrophies: 10, trophies: 10 })).families).toEqual(['void'])
  })

  it('Curio at 30, Tide at 80, Wild at 150 trophies', () => {
    expect(applyUnlocks(P({ bestTrophies: 30, trophies: 30 })).families).toEqual(['void', 'curio'])
    expect(applyUnlocks(P({ bestTrophies: 80, trophies: 80 })).families).toEqual(['void', 'curio', 'tide'])
    expect(applyUnlocks(P({ bestTrophies: 150, trophies: 150 })).families).toEqual(['void', 'curio', 'tide', 'wild'])
  })

  it('relics unlock progressively over runs / trophies', () => {
    const byRuns = (n: number) => applyUnlocks(P({ runsFinished: n })).relics
    expect(byRuns(1)).toEqual([])
    expect(byRuns(2)).toEqual(['reviveGuard'])
    expect(byRuns(4)).toEqual(['reviveGuard', 'legionCall'])
    expect(byRuns(8)).toEqual(['reviveGuard', 'legionCall', 'executionersMark', 'soulPact'])
  })

  it('unlocks are sticky and never re-lock on a trophy dip', () => {
    const p = applyUnlocks(P({ trophies: 35, bestTrophies: 35 })).profile
    const after = applyRunEnd(p, { wins: 0 }).profile
    expect(after.unlockedFamilies).toContain('curio')
  })

  it('early (war-chest) unlocks are idempotent and keep codex order', () => {
    const p = unlockFamily(P(), 'tide')
    expect(p.unlockedFamilies).toEqual(['ember', 'frost', 'stone', 'sky', 'tide'])
    expect(unlockFamily(p, 'tide')).toBe(p)
    const q = unlockRelic(P(), 'soulPact')
    expect(q.unlockedRelics).toContain('soulPact')
    expect(unlockRelic(q, 'soulPact')).toBe(q)
    expect(lockedFamilies(p)).toEqual(['void', 'curio', 'wild'])
  })

  it('nextUnlocks lists locked items in order with progress', () => {
    const list = nextUnlocks(P({ runsFinished: 0, bestTrophies: 5, trophies: 5 }))
    expect(list[0]).toMatchObject({ kind: 'family', id: 'void', progress: 0.5 })
    expect(list.map((x) => x.id)).toEqual(['void', 'curio', 'tide', 'wild', 'reviveGuard', 'legionCall', 'executionersMark', 'soulPact'])
    expect(nextUnlocks(applyUnlocks(P({ bestTrophies: 999, runsFinished: 99 })).profile)).toEqual([])
  })
})

describe('discovery', () => {
  it('reports only new tiers and keeps the codex sorted', () => {
    const a = markDiscovered(P(), [10, 1])
    expect(a.added).toEqual([10, 1])
    expect(a.profile.discovered).toEqual([1, 10])
    const b = markDiscovered(a.profile, [1, 11])
    expect(b.added).toEqual([11])
    const c = markDiscovered(b.profile, [11])
    expect(c.added).toEqual([])
    expect(c.profile).toBe(b.profile)
  })
})

describe('sanitizeProfile', () => {
  it('repairs garbage and always keeps the starter pools', () => {
    expect(sanitizeProfile(null)).toEqual(defaultProfile())
    const p = sanitizeProfile({ trophies: '12', bestTrophies: 3, unlockedFamilies: ['void', 'bogus'], unlockedRelics: [], discovered: [3, 3, 'x', 1] })
    expect(p.trophies).toBe(12)
    expect(p.bestTrophies).toBe(12)
    expect(p.unlockedFamilies).toEqual(['ember', 'frost', 'stone', 'sky', 'void'])
    expect(p.unlockedRelics).toEqual([...STARTER_RELICS])
    // Old Merge Idle War ids carry over to the same family + rank of the new lines.
    expect(p.discovered).toEqual([101, 121])
  })

  it('round-trips a real profile', () => {
    const p = applyRunEnd(awardRoundWin(P({ runsStarted: 1 })), { wins: 1 }).profile
    expect(sanitizeProfile(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })
})
