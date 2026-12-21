import { describe, expect, it } from 'vitest'
import { BENCH_SIZE, LINE_BASE, LINE_SIZE } from '@/game/legion/constants'
import { PLAYER_SLOT_POS } from '@/game/legion/layout'
import type { RunState, LegionProfile } from '@/game/legion/types'
import {
  bestBenchUnit, isVeteranWorld, rangedBeforeMelee, twinBuyable, twinPair, weakestOwned, worldFromRun, lineTraitFamilies
} from '@/use/lessons/world'
import { arenaFrameFromSlots, buildArc, cubicAt, portalPoint, tAtFraction, lengthTable } from '@/use/lessons/geometry'
import { slots, u, unitOffer, world } from './helpers'

describe('world helpers', () => {
  it('twinPair drops a bench twin onto the line twin, never pairs capstones', () => {
    const w = world({ bench: slots(BENCH_SIZE, { 2: u('frost'), 5: u('frost') }), line: slots(LINE_SIZE, { 1: u('frost') }) })
    const p = twinPair(w)!
    expect(p.to.loc).toEqual({ zone: 'line', index: 1 })
    expect(p.from.loc.zone).toBe('bench')
    expect(twinPair(world({ bench: slots(BENCH_SIZE, { 0: u('sky', 10), 1: u('sky', 10) }) }))).toBeNull()
  })

  it('rangedBeforeMelee finds a ranged unit standing in front of a melee one', () => {
    // two straight rows: front slots 0–2, back slots 3–5
    expect(rangedBeforeMelee(world({ line: slots(LINE_SIZE, { 0: u('sky'), 3: u('stone') }) }))).toEqual({ ranged: 0, melee: 3 })
    expect(rangedBeforeMelee(world({ line: slots(LINE_SIZE, { 0: u('sky'), 2: u('stone') }) }))).toBeNull() // same row
    expect(rangedBeforeMelee(world({ line: slots(LINE_SIZE, { 0: u('stone'), 1: u('sky') }) }))).toBeNull()
  })

  it('bestBenchUnit / weakestOwned / twinBuyable / lineTraitFamilies', () => {
    const w = world({
      gold: 3,
      bench: slots(BENCH_SIZE, { 0: u('ember'), 3: u('stone', 3) }),
      line: slots(LINE_SIZE, { 0: u('frost'), 1: u('frost', 2), 2: u('frost') }),
      offers: [unitOffer(1, 'stone', 3)]
    })
    expect(bestBenchUnit(w)?.loc).toEqual({ zone: 'bench', index: 3 })
    expect(weakestOwned(w)?.loc).toEqual({ zone: 'bench', index: 0 })
    expect(twinBuyable(w)).toBe(true)
    expect(lineTraitFamilies(w)).toEqual([{ family: 'frost', slots: [0, 1, 2] }])
  })

  it('worldFromRun adapts the core run + profile, tolerating junk', () => {
    const run = {
      v: 1, runId: 'r', runIndex: 2, seed: 1, round: 4, wins: 2, lives: 4, maxLives: 5, gold: 7, phase: 'shop',
      bench: [{ uid: 1, family: 'ember', rank: 2 }, null], line: [null, { uid: 2, family: 'sky', rank: 1 }],
      relics: ['warcry'], shop: { offers: [], rerolls: 0, adRerollUsed: false }, opponent: null, battleInputs: [],
      history: [], nextUid: 3, forgivenLoss: false, secondChanceUsed: false, end: null
    } as unknown as RunState
    const profile = { v: 1, runsStarted: 2, runsFinished: 1, crowns: 0, trophies: 12, bestTrophies: 12, bestWins: 5, unlockedFamilies: [], unlockedRelics: [], discovered: [1, 10] } as LegionProfile
    const w = worldFromRun(run, profile, 2)!
    expect(w.bench).toHaveLength(BENCH_SIZE)
    expect(w.line).toHaveLength(LINE_BASE) // a 5-slot run (6 once a run was won)
    expect(w.bench[0]).toEqual({ family: 'ember', rank: 2 })
    expect(w.line[1]).toEqual({ family: 'sky', rank: 1 })
    expect(w.speed).toBe(2)
    expect(isVeteranWorld(w)).toBe(true)
    expect(worldFromRun(null, profile)).toBeNull()
  })

  it('a first run is not a veteran', () => {
    expect(isVeteranWorld(world())).toBe(false)
  })
})

describe('geometry', () => {
  const view = { w: 390, h: 844 }

  it('a horizontal arc bows UP (screen y smaller than the chord)', () => {
    const a = buildArc({ x: 60, y: 600 }, { x: 300, y: 600 }, { view })
    expect(cubicAt(a.full, 0.5).y).toBeLessThan(560)
    const down = buildArc({ x: 60, y: 600 }, { x: 300, y: 600 }, { view, bow: -1 })
    expect(cubicAt(down.full, 0.5).y).toBeGreaterThan(640)
  })

  it('a near-vertical arc bulges toward the middle of the screen', () => {
    const a = buildArc({ x: 80, y: 760 }, { x: 90, y: 300 }, { view })
    expect(cubicAt(a.full, 0.5).x).toBeGreaterThan(110)
  })

  it('keeps the control points on screen and trims the drawn stroke at both ends', () => {
    const a = buildArc({ x: 10, y: 30 }, { x: 380, y: 20 }, { view, trimStart: 30, trimEnd: 30 })
    for (const p of [a.full.p1, a.full.p2]) {
      expect(p.x).toBeGreaterThanOrEqual(10)
      expect(p.y).toBeGreaterThanOrEqual(10)
    }
    expect(a.drawnLength).toBeLessThan(a.length - 50)
    expect(a.d.startsWith('M')).toBe(true)
  })

  it('arc-length sampling is even', () => {
    const a = buildArc({ x: 50, y: 500 }, { x: 330, y: 200 }, { view })
    const table = lengthTable(a.full)
    const total = table[table.length - 1]!
    const p1 = cubicAt(a.full, tAtFraction(table, 0.5))
    const p0 = cubicAt(a.full, 0)
    // Half the arc length from the start (straight-line distance is a lower bound).
    expect(Math.hypot(p1.x - p0.x, p1.y - p0.y)).toBeLessThanOrEqual(total / 2 + 1)
    expect(tAtFraction(table, 0)).toBe(0)
    expect(tAtFraction(table, 1)).toBeCloseTo(1, 5)
  })

  it('recovers the arena frame from the line slots on screen, and the portal inside it', () => {
    const frame = { x: 20, y: 100, w: 350, h: 300 }
    const slotsOnScreen = PLAYER_SLOT_POS.map((p, index) => ({ index, center: { x: frame.x + (p.x / 100) * frame.w, y: frame.y + (p.y / 100) * frame.h } }))
    const got = arenaFrameFromSlots(slotsOnScreen)!
    expect(got.x).toBeCloseTo(frame.x, 5)
    expect(got.y).toBeCloseTo(frame.y, 5)
    expect(got.w).toBeCloseTo(frame.w, 5)
    expect(got.h).toBeCloseTo(frame.h, 5)
    const portal = portalPoint(got)
    expect(portal.x).toBeGreaterThan(frame.x + frame.w / 2)
    expect(arenaFrameFromSlots(slotsOnScreen.slice(0, 1))).toBeNull()
  })
})
