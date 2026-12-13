import { beforeEach, describe, expect, it, vi } from 'vitest'
import { playRound, seedBlob } from './helpers'

/**
 * The Garrison (GDD §7): today's best line defends while the player is away.
 * Pins the arithmetic (one defence per 20 min, capped at 24), the determinism
 * of the local defences (real `simulateBattle` against seeded bots), the live
 * tally taking precedence, the pending report surviving until claimed, the 2×
 * claim, and the "beats today's" rule for setting the line.
 */

vi.mock('@/game/legion/tuning', () => ({ tunePower: () => 1 }))
const ghost = vi.hoisted(() => ({ tally: null as null | { defended: number; won: number } }))
vi.mock('@/use/useGhosts', () => ({
  installGhostService: () => {},
  fetchGarrisonTally: async () => ghost.tally
}))

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
  ghost.tally = null
})

const MIN = 60_000
const HOUR = 60 * MIN

const strongLine = [
  { family: 'stone', rank: 5 }, { family: 'ember', rank: 4 }, { family: 'frost', rank: 4 },
  { family: 'sky', rank: 4 }, { family: 'frost', rank: 4 }
] as const
const weakLine = [{ family: 'sky', rank: 1 }, null, null, null, null] as const

const garrisonRecord = (line: readonly unknown[], over: Record<string, unknown> = {}) => ({
  v: 1, line, relics: [], trophies: 20, power: 100, round: 8, day: '2026-09-22',
  setAt: 1_700_000_000_000, lastSeenAt: 1_700_000_000_000, lastReportAt: 0, pending: null, ...over
})

describe('arithmetic', () => {
  it('one defence per 20 min away, none under 20 min, capped at 24 (8 h)', async () => {
    const g = await import('@/use/useGarrison')
    expect(g.defencesFor(19 * MIN)).toBe(0)
    expect(g.defencesFor(20 * MIN)).toBe(1)
    expect(g.defencesFor(3 * HOUR)).toBe(9)
    expect(g.defencesFor(8 * HOUR)).toBe(24)
    expect(g.defencesFor(30 * HOUR)).toBe(24)
  })

  it('pays per defence won and a little per defence lost', async () => {
    const g = await import('@/use/useGarrison')
    expect(g.garrisonGold(23, 16)).toBe(16 * g.GARRISON_GOLD_PER_WIN + 7 * g.GARRISON_GOLD_PER_LOSS)
    expect(g.garrisonGold(0, 0)).toBe(0)
  })

  it('a stronger line replaces today\'s; any line replaces yesterday\'s', async () => {
    const g = await import('@/use/useGarrison')
    const now = new Date(2026, 8, 23, 12).getTime()
    const today = g.sanitizeGarrison(garrisonRecord(strongLine, { power: 500, day: g.localDay(now) }))!
    expect(g.beatsGarrison(today, 400, now)).toBe(false)
    expect(g.beatsGarrison(today, 600, now)).toBe(true)
    const yesterday = { ...today, day: g.localDay(now - 24 * HOUR) }
    expect(g.beatsGarrison(yesterday, 10, now)).toBe(true)
    expect(g.beatsGarrison(null, 10, now)).toBe(true)
    expect(g.beatsGarrison(null, 0, now)).toBe(false)
  })

  it('sanitizes a hostile blob', async () => {
    const g = await import('@/use/useGarrison')
    const r = g.sanitizeGarrison({ line: [{ family: 'nope', rank: 2 }, { family: 'ember', rank: 99 }], pending: { defended: 99, won: 120, gold: -5 } })!
    expect(r.line[0]).toBeNull()
    expect(r.line[1]).toEqual({ family: 'ember', rank: 10 })
    expect(r.pending).toEqual(expect.objectContaining({ defended: 24, gold: 0 }))
    expect(r.pending!.won).toBeLessThanOrEqual(99)
    expect(g.sanitizeGarrison(null)).toBeNull()
  })
})

describe('local defences (real battles)', () => {
  const args = (line: readonly unknown[]) => ({
    garrison: { line: line as never, relics: [], trophies: 20, round: 8, setAt: 1_700_000_000_000 },
    awayFrom: 1_700_000_500_000,
    families: ['ember', 'frost', 'stone', 'sky'] as const,
    relicPool: ['meteor', 'heal', 'shieldCrest', 'warcry'] as const
  })

  it('are deterministic: the same absence replays the same fights', async () => {
    const g = await import('@/use/useGarrison')
    const a = args(strongLine) as never
    const one = Array.from({ length: 6 }, (_, i) => g.simulateDefence(a, i))
    const two = Array.from({ length: 6 }, (_, i) => g.simulateDefence(a, i))
    expect(one).toEqual(two)
    expect(g.attackerFor(a, 3)).toEqual(g.attackerFor(a, 3))
  })

  it('a strong line holds more often than a lone rank-1 unit', async () => {
    const g = await import('@/use/useGarrison')
    const strong = await g.simulateDefences(args(strongLine) as never, 8, 0)
    const weak = await g.simulateDefences(args(weakLine) as never, 8, 0)
    expect(strong.defended).toBe(8)
    expect(strong.won).toBeGreaterThan(weak.won)
  })
})

describe('returns, reports and claims', () => {
  it('boot after 3 h away simulates 9 defences into a pending report', async () => {
    const now = Date.now()
    seedBlob({ legion_garrison: garrisonRecord(strongLine, { lastSeenAt: now - 3 * HOUR, day: '2026-01-01' }) })
    const g = await import('@/use/useGarrison')
    const report = await g.evaluateReturn(now - 3 * HOUR, now)
    expect(report).toEqual(expect.objectContaining({ defended: 9, source: 'sim' }))
    expect(report!.gold).toBe(g.garrisonGold(9, report!.won))
    expect(g.garrisonReport.value).toEqual(report)
  })

  it('prefers the ghost service\'s live tally (clamped to what the absence owes)', async () => {
    ghost.tally = { defended: 40, won: 31 }
    const now = Date.now()
    seedBlob({ legion_garrison: garrisonRecord(strongLine, { lastSeenAt: now - 2 * HOUR }) })
    const g = await import('@/use/useGarrison')
    const report = await g.evaluateReturn(now - 2 * HOUR, now)
    expect(report).toEqual(expect.objectContaining({ defended: 6, won: 6, source: 'live' }))
  })

  it('tops up an unclaimed report on the next return, never past 24', async () => {
    const now = Date.now()
    seedBlob({
      legion_garrison: garrisonRecord(strongLine, {
        lastSeenAt: now - 8 * HOUR,
        pending: { defended: 20, won: 10, gold: 50, source: 'sim', awayMs: 7 * HOUR, at: now - 9 * HOUR }
      })
    })
    const g = await import('@/use/useGarrison')
    const report = await g.evaluateReturn(now - 8 * HOUR, now)
    expect(report!.defended).toBe(24)
    expect(report!.won).toBeGreaterThanOrEqual(10)
  })

  it('no garrison, no report; under 20 min away, no report', async () => {
    const g = await import('@/use/useGarrison')
    expect(await g.evaluateReturn(Date.now() - 5 * HOUR)).toBeNull()
    seedBlob({ legion_garrison: garrisonRecord(strongLine) })
    vi.resetModules()
    const g2 = await import('@/use/useGarrison')
    const now = Date.now()
    expect(await g2.evaluateReturn(now - 10 * MIN, now)).toBeNull()
  })

  it('claims pay (2× on a granted reward), clear the report and count the wins', async () => {
    const now = Date.now()
    seedBlob({
      legion_garrison: garrisonRecord(strongLine, {
        pending: { defended: 12, won: 9, gold: 39, source: 'sim', awayMs: 4 * HOUR, at: now }
      })
    })
    const g = await import('@/use/useGarrison')
    const { default: useEpicConfig } = await import('@/use/useEpicConfig')
    const { legionMetaStats } = await import('@/use/useLegionStats')
    expect(g.claimGarrison(true)).toBe(78)
    expect(useEpicConfig().coins.value).toBe(78)
    expect(g.garrisonReport.value).toBeNull()
    expect(legionMetaStats.value.garrisonWins).toBe(9)
    expect(g.claimGarrison(false)).toBe(0)
  })
})

describe('wiring over the real run', () => {
  it('a round win stores the line as today\'s garrison', async () => {
    const run = await import('@/use/useLegionRun')
    const g = await import('@/use/useGarrison')
    const api = run.default()
    g.installGarrison()
    expect(g.garrison.value?.line.some(Boolean) ?? false).toBe(false)
    await playRound(api, 'win')
    const stored = g.garrison.value!
    expect(stored.line.filter(Boolean).length).toBeGreaterThan(0)
    expect(stored.power).toBeGreaterThan(0)
    expect(stored.day).toBe(g.localDay(Date.now()))
  })
})
