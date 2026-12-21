// @vitest-environment node
/**
 * tunePower — the FTUE's scripted beats (clear win, near-miss loss) land on the
 * player's ACTUAL line; plus the army-strength helpers bots use.
 */
import { describe, expect, it } from 'vitest'
import type { BattleUnitSpec } from '@/game/legion/types'
import { simulateBattle, type BattleInit } from '@/game/legion/battle'
import { sidePower, specPower, tunePower, TUNE_MAX_POWER, TUNE_MIN_POWER } from '@/game/legion/tuning'
import { arrange, fighter, side } from './harness'

const corrupt = (units: (BattleUnitSpec | null)[]): (BattleUnitSpec | null)[] =>
  units.map((u) => (u?.kind === 'fighter' ? { ...u, corrupted: true } : u))

const PLAYER = arrange([fighter('ember', 2), fighter('frost', 1), fighter('frost', 1), fighter('sky', 1)])
const STONE_BOT = corrupt(arrange([fighter('stone', 2), fighter('stone', 1), fighter('sky', 1), fighter('ember', 1)]))
const init: BattleInit = { seed: 4242, round: 3, player: side(PLAYER, ['meteor']), enemy: side(STONE_BOT) }

const withPower = (p: number): BattleInit => ({ ...init, enemy: { ...init.enemy, power: p } })

describe('tunePower', () => {
  it('lands a near-miss LOSS (enemy barely standing)', () => {
    const p = tunePower({ init, want: 'loss', hpBand: [0.04, 0.25] })
    const r = simulateBattle(withPower(p))
    expect(r.outcome).toBe('loss')
    expect(r.hpFrac.enemy).toBeGreaterThanOrEqual(0.04)
    expect(r.hpFrac.enemy).toBeLessThanOrEqual(0.25)
  })

  it('lands a clear WIN (player keeps 40–70 %)', () => {
    const p = tunePower({ init, want: 'win', hpBand: [0.4, 0.7] })
    const r = simulateBattle(withPower(p))
    expect(r.outcome).toBe('win')
    expect(r.hpFrac.player).toBeGreaterThanOrEqual(0.4)
    expect(r.hpFrac.player).toBeLessThanOrEqual(0.7)
  })

  it('is deterministic and bounded', () => {
    const a = tunePower({ init, want: 'win', hpBand: [0.2, 0.5] })
    const b = tunePower({ init, want: 'win', hpBand: [0.5, 0.2] }) // band order doesn't matter
    expect(a).toBe(b)
    expect(a).toBeGreaterThanOrEqual(TUNE_MIN_POWER)
    expect(a).toBeLessThanOrEqual(TUNE_MAX_POWER)
  })

  it('best effort when the band is out of reach', () => {
    // A rank-5 line can never lose to one slime, whatever its power: returns the strongest try.
    const hopeless: BattleInit = {
      seed: 1, round: 1,
      player: side(arrange([fighter('ember', 5), fighter('stone', 5)])),
      enemy: side([{ kind: 'walker', walker: 'slime', level: 1 }])
    }
    const p = tunePower({ init: hopeless, want: 'loss', hpBand: [0.1, 0.3] })
    expect(p).toBeGreaterThan(3)
    expect(p).toBeLessThanOrEqual(TUNE_MAX_POWER)
    expect(simulateBattle({ ...hopeless, enemy: { ...hopeless.enemy, power: p } }).outcome).toBe('win')
  })

  it('FTUE round 1: the Phoenix beats two slimes', () => {
    const r = simulateBattle({
      seed: 1, round: 1,
      player: side([fighter('ember', 2)]),
      enemy: side([{ kind: 'walker', walker: 'slime', level: 2 }, { kind: 'walker', walker: 'slime', level: 2 }])
    })
    expect(r.outcome).toBe('win')
    expect(r.duration).toBeGreaterThan(5)
    expect(r.duration).toBeLessThan(12)
  })
})

describe('army strength', () => {
  it('specPower / sidePower grow with rank, level and the power knob', () => {
    expect(specPower(fighter('ember', 3))).toBeGreaterThan(specPower(fighter('ember', 2)))
    expect(specPower({ kind: 'walker', walker: 'ogre', level: 2 })).toBeGreaterThan(specPower({ kind: 'walker', walker: 'ogre', level: 1 }))
    expect(specPower({ kind: 'boss', boss: 'orc', level: 1 })).toBeGreaterThan(specPower({ kind: 'walker', walker: 'ogre', level: 1 }))
    const s = side(PLAYER)
    expect(sidePower({ ...s, power: 2 })).toBeCloseTo(sidePower(s) * 2, 0)
    expect(sidePower({ units: [null, fighter('sky', 1)], relics: [] })).toBe(specPower(fighter('sky', 1)))
  })
})
