// @vitest-environment node
/**
 * Front and back rows (constants `ROWS`): slots 0–2 front (+health), 3–4 back
 * (+damage, takes more damage), flanks hit the enemy's front centre harder,
 * and an empty front row hands the front to the back row.
 */
import { describe, expect, it } from 'vitest'
import type { BattleUnitSpec } from '@/game/legion/types'
import { createBattle, type BattleInit } from '@/game/legion/battle'
import { ROWS, isFrontSlot } from '@/game/legion/constants'
import { unitStats } from '@/game/legion/stats'
import { fighter, side } from './harness'

const init = (player: (BattleUnitSpec | null)[], enemy: BattleUnitSpec[] = [fighter('stone', 1)]): BattleInit =>
  ({ seed: 7, round: 4, player: side(player as BattleUnitSpec[]), enemy: side(enemy) })

const playerUnits = (b: ReturnType<typeof createBattle>) => b.entities.filter((e) => e.side === 'player' && e.slot >= 0)

describe('rows', () => {
  it('slots 0–2 are the front row, 3–4 the back row', () => {
    expect([0, 1, 2, 3, 4].map(isFrontSlot)).toEqual([true, true, true, false, false])
  })

  it('front-row units start with +20 % health, back-row units with their base health', () => {
    const b = createBattle(init([fighter('ember', 1), fighter('frost', 1), fighter('sky', 1), fighter('tide', 1), fighter('void', 1)]))
    const base = (f: Parameters<typeof unitStats>[0]['family']) => unitStats({ family: f, rank: 1 }).hp
    const units = playerUnits(b)
    const bySlot = (s: number) => units.find((u) => u.slot === s)!
    expect(bySlot(0).maxHp).toBeCloseTo(base('ember') * ROWS.frontHpMul, 5)
    expect(bySlot(2).maxHp).toBeCloseTo(base('sky') * ROWS.frontHpMul, 5)
    expect(bySlot(3).maxHp).toBeCloseTo(base('tide'), 5)
    expect(bySlot(4).maxHp).toBeCloseTo(base('void'), 5)
  })

  it('an empty front row makes the back row the front row', () => {
    const b = createBattle(init([null, null, null, fighter('tide', 1), fighter('void', 1)]))
    const units = playerUnits(b)
    expect(units).toHaveLength(2)
    expect(units[0]!.maxHp).toBeCloseTo(unitStats({ family: 'tide', rank: 1 }).hp * ROWS.frontHpMul, 5)
  })
})
