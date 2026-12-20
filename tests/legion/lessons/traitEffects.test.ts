import { describe, expect, it } from 'vitest'
import type { BattleEntity, BattleEvent, FamilyId, Side } from '@/game/legion/types'
import { createTraitEffectScanner } from '@/use/lessons/traitEffects'
import { createBattle } from '@/game/legion/battle'

/**
 * The trait payoff reads the live battle: which event shows each PLAYER trait
 * at work, the unit it happened to, once per family per battle.
 */

const ent = (id: number, side: Side, x: number, y = 50, family: FamilyId | null = null): BattleEntity => ({
  id, side, slot: 0, look: { kind: 'fighter', tier: 1, corrupted: false }, family, rank: 1, x, y,
  hp: 10, maxHp: 10, shield: 0, alive: true, summoned: false, ranged: false, element: 'fire', scale: 1,
  status: { burn: 0, poison: 0, slow: 0, frozen: 0, stunned: 0, marked: false, taunt: false, revivePending: false },
  lunge: 0, facing: side === 'player' ? 1 : -1
})

const ents = [ent(1, 'player', 20), ent(2, 'player', 30), ent(10, 'enemy', 70), ent(11, 'enemy', 80)]
const traits = (...fams: [FamilyId, 2 | 4 | 5][]): BattleEvent[] => [{ type: 'start' }, ...fams.map(([family, level]): BattleEvent => ({ type: 'trait', side: 'player', family, level }))]

describe('trait effect scanner', () => {
  it('maps each trait to the event that shows it, on the unit it happened to', () => {
    const s = createTraitEffectScanner()
    s.scan(traits(['ember', 2], ['frost', 2], ['stone', 2], ['sky', 2], ['void', 2], ['curio', 2], ['tide', 2], ['wild', 4]), ents)
    const hits = s.scan([
      { type: 'status', target: 10, status: 'burn' },
      { type: 'status', target: 11, status: 'slow' },
      { type: 'shield', target: 2, amount: 5 },
      { type: 'shield', target: 1, amount: 40 },
      { type: 'hit', target: 11, source: 2, amount: 9, crit: true, blocked: 0, element: 'wind', x: 80, y: 50, kind: 'attack' },
      { type: 'blackHole', x: 79, y: 50, radius: 15, side: 'player' },
      { type: 'chain', points: [{ x: 70, y: 50 }, { x: 80, y: 50 }] },
      { type: 'heal', target: 2, amount: 3, x: 30, y: 50 },
      { type: 'heal', target: 1, amount: 2, x: 20, y: 50 }
    ], ents)
    expect(hits).toEqual([
      { family: 'ember', level: 2, entity: 10 },
      { family: 'frost', level: 2, entity: 11 },
      { family: 'sky', level: 2, entity: 11 },
      { family: 'void', level: 2, entity: 11 },
      { family: 'curio', level: 2, entity: 10 },
      { family: 'tide', level: 2, entity: 2 },
      { family: 'wild', level: 4, entity: 1 },
      // Stone: the biggest shield raised in the batch — the front unit's line share.
      { family: 'stone', level: 2, entity: 1 }
    ])
  })

  it('ignores traits the player does not have, the ENEMY side\'s effects, and repeats', () => {
    const s = createTraitEffectScanner()
    s.scan(traits(['ember', 2]), ents)
    expect(s.scan([
      { type: 'status', target: 1, status: 'burn' },               // our own unit burning: the enemy's trait
      { type: 'status', target: 10, status: 'slow' },              // no Frost trait
      { type: 'blackHole', x: 25, y: 50, radius: 15, side: 'enemy' }
    ], ents)).toEqual([])
    expect(s.scan([{ type: 'status', target: 10, status: 'burn' }], ents)).toHaveLength(1)
    expect(s.scan([{ type: 'status', target: 11, status: 'burn' }], ents)).toEqual([])
  })

  it('a new battle (start) resets it', () => {
    const s = createTraitEffectScanner()
    s.scan(traits(['ember', 2]), ents)
    s.scan([{ type: 'status', target: 10, status: 'burn' }], ents)
    s.scan(traits(['ember', 2]), ents)
    expect(s.scan([{ type: 'status', target: 10, status: 'burn' }], ents)).toHaveLength(1)
  })

  it('the fusion lines show through the same events; a base family sharing one reports first', () => {
    const s = createTraitEffectScanner()
    s.scan(traits(['ember', 2], ['phoenix', 2], ['frostfire', 4], ['starfold', 2], ['grove', 2]), ents)
    const hits = s.scan([
      { type: 'status', target: 10, status: 'burn' },   // ember first
      { type: 'status', target: 11, status: 'burn' },   // then phoenix
      { type: 'status', target: 10, status: 'burn' },   // then frostfire
      { type: 'blackHole', x: 71, y: 50, radius: 15, side: 'player' },
      { type: 'knockback', target: 11 }
    ], ents)
    expect(hits).toEqual([
      { family: 'ember', level: 2, entity: 10 },
      { family: 'phoenix', level: 2, entity: 11 },
      { family: 'frostfire', level: 4, entity: 10 },
      { family: 'starfold', level: 2, entity: 10 },
      { family: 'grove', level: 2, entity: 11 }
    ])
  })

  it('a shield fusion takes the biggest shield when Stone is not there', () => {
    const s = createTraitEffectScanner()
    s.scan(traits(['glacier', 2]), ents)
    expect(s.scan([{ type: 'shield', target: 2, amount: 3 }, { type: 'shield', target: 1, amount: 9 }], ents))
      .toEqual([{ family: 'glacier', level: 2, entity: 1 }])
  })

  it('finds a fusion payoff in a real simulated battle (a Phoenix pair)', () => {
    const b = createBattle({
      seed: 11,
      round: 6,
      player: { units: [{ kind: 'fighter', family: 'phoenix', rank: 3 }, { kind: 'fighter', family: 'phoenix', rank: 2 }], relics: [] },
      enemy: { units: [{ kind: 'walker', walker: 'slime', level: 2 }, { kind: 'walker', walker: 'slime', level: 2 }, { kind: 'walker', walker: 'slime', level: 2 }], relics: [], power: 1 }
    })
    const s = createTraitEffectScanner()
    const found: string[] = []
    for (let i = 0; i < 600 && !b.over; i++) {
      b.step(1 / 30)
      for (const h of s.scan(b.drainEvents(), b.entities)) found.push(h.family)
    }
    expect(found).toEqual(['phoenix'])
  })

  it('finds the payoff in a real simulated battle (Frost + Stone pairs)', () => {
    const b = createBattle({
      seed: 7,
      round: 2,
      player: { units: [{ kind: 'fighter', family: 'stone', rank: 2 }, { kind: 'fighter', family: 'stone', rank: 1 }, { kind: 'fighter', family: 'frost', rank: 1 }, { kind: 'fighter', family: 'frost', rank: 1 }], relics: [] },
      enemy: { units: [{ kind: 'walker', walker: 'slime', level: 1 }, { kind: 'walker', walker: 'slime', level: 1 }], relics: [], power: 1 }
    })
    const s = createTraitEffectScanner()
    const found: string[] = []
    for (let i = 0; i < 90 && !b.over; i++) {
      b.step(1 / 30)
      for (const h of s.scan(b.drainEvents(), b.entities)) {
        found.push(h.family)
        const e = b.entities.find((x) => x.id === h.entity)!
        expect(e.side).toBe(h.family === 'stone' ? 'player' : 'enemy')
      }
    }
    expect(found.sort()).toEqual(['frost', 'stone'])
  })
})
