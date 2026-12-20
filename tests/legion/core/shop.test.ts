import { describe, expect, it } from 'vitest'
import {
  RANK_WEIGHTS,
  canMergePair,
  isTwin,
  relicOfferPool,
  rollShop,
  type ShopRollArgs
} from '@/game/legion/shop'
import { RELIC_OFFER_FROM_ROUND, RELIC_SLOTS, maxOfferRank, unitCost, unitOffersForRound } from '@/game/legion/constants'
import { FAMILIES, STARTER_FAMILIES, maxRank } from '@/game/legion/families'
import { STARTER_RELICS } from '@/game/legion/profile'
import type { ShopOffer, UnitRef } from '@/game/legion/types'
import { deepFreeze } from './helpers'

const args = (over: Partial<ShopRollArgs> = {}): ShopRollArgs => ({
  seed: 777,
  round: 4,
  rerollIndex: 0,
  runIndex: 2,
  families: STARTER_FAMILIES,
  relicPool: STARTER_RELICS,
  ownedRelics: [],
  owned: [],
  carry: [],
  ...over
})

const unitCards = (offers: ShopOffer[]) => offers.filter((o) => o.kind === 'unit')

describe('rollShop — determinism', () => {
  it('the same (seed, round, rerollIndex) always rolls the same shop', () => {
    const a = rollShop(args())
    const b = rollShop(args())
    expect(a).toEqual(b)
  })

  it('a different reroll index, round or seed rolls a different shop', () => {
    const base = JSON.stringify(rollShop(args()))
    const variants = [
      rollShop(args({ rerollIndex: 1 })),
      rollShop(args({ round: 3 })),
      rollShop(args({ seed: 778 }))
    ].map((o) => JSON.stringify(o.map((x) => x.unit ?? x.relic)))
    for (const v of variants) expect(v).not.toBe(base)
  })

  it('never mutates its inputs', () => {
    const carry = deepFreeze([{ id: 1, kind: 'unit', unit: { family: 'ember', rank: 1 }, cost: 3, frozen: true, sold: false }] as ShopOffer[])
    const owned = deepFreeze([{ family: 'frost', rank: 1 }] as UnitRef[])
    expect(() => rollShop(args({ carry, owned }))).not.toThrow()
  })

  it('offer ids are unique within a roll and across rerolls of a round', () => {
    const ids = new Set<number>()
    for (let r = 0; r < 20; r++) for (const o of rollShop(args({ rerollIndex: r }))) {
      expect(ids.has(o.id)).toBe(false)
      ids.add(o.id)
    }
  })
})

describe('rollShop — shape', () => {
  it('offers unitOffersForRound cards, ranks within the ladder, families from the pool', () => {
    for (let round = 1; round <= 16; round++) {
      for (let seed = 0; seed < 40; seed++) {
        const offers = rollShop(args({ seed, round }))
        const units = unitCards(offers)
        expect(units).toHaveLength(unitOffersForRound(round))
        for (const o of units) {
          expect(STARTER_FAMILIES).toContain(o.unit!.family)
          expect(o.unit!.rank).toBeGreaterThanOrEqual(1)
          expect(o.unit!.rank).toBeLessThanOrEqual(Math.min(maxOfferRank(round), maxRank(o.unit!.family)))
          expect(o.cost).toBe(unitCost(o.unit!.rank))
          expect(o.frozen).toBe(false)
          expect(o.sold).toBe(false)
        }
        // Unit cards first, relic card (if any) last.
        const relicIdx = offers.findIndex((o) => o.kind === 'relic')
        if (relicIdx >= 0) expect(relicIdx).toBe(offers.length - 1)
      }
    }
  })

  it('has exactly one relic card from RELIC_OFFER_FROM_ROUND, none before', () => {
    for (let round = 1; round <= 8; round++) {
      const relics = rollShop(args({ round })).filter((o) => o.kind === 'relic')
      expect(relics.length).toBe(round >= RELIC_OFFER_FROM_ROUND ? 1 : 0)
      if (relics[0]) expect(relics[0].cost).toBe(5)
    }
  })

  it('draws only unlocked families (e.g. a Void-unlocked pool includes Void)', () => {
    const fams = new Set<string>()
    for (let seed = 0; seed < 200; seed++) {
      for (const o of unitCards(rollShop(args({ seed, families: [...STARTER_FAMILIES, 'void'] })))) fams.add(o.unit!.family)
    }
    expect([...fams].sort()).toEqual([...STARTER_FAMILIES, 'void'].sort())
  })

  it('rank weights: every row sums to 1, the lowest rank leads, the top rank stays visible', () => {
    for (const [top, row] of Object.entries(RANK_WEIGHTS)) {
      expect(row.length).toBe(Number(top))
      expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6)
      expect(row[0]).toBe(Math.max(...row))
      expect(row[row.length - 1]!).toBeGreaterThanOrEqual(Number(top) === 1 ? 1 : 0.07)
    }
    // Empirically: at round 12 (max rank 5) the top rank shows up on a real share of shops.
    let shopsWithTop = 0
    const N = 2000
    for (let seed = 0; seed < N; seed++) {
      if (unitCards(rollShop(args({ seed, round: 12 }))).some((o) => o.unit!.rank === 5)) shopsWithTop++
    }
    expect(shopsWithTop / N).toBeGreaterThan(0.2)
    expect(shopsWithTop / N).toBeLessThan(0.45)
  })
})

describe('rollShop — twins (merging is the natural play)', () => {
  const twinRate = (owned: UnitRef[], round: number, families = STARTER_FAMILIES): number => {
    const N = 2000
    let hits = 0
    for (let seed = 0; seed < N; seed++) {
      const units = unitCards(rollShop(args({ seed, round, owned, families })))
      if (units.some((o) => owned.some((x) => canMergePair(x, o.unit!)))) hits++
    }
    return hits / N
  }

  it('an early board sees a twin in most shops', () => {
    // Round 3, owns an ember r2 + frost r1 + stone r1.
    const rate = twinRate([{ family: 'ember', rank: 2 }, { family: 'frost', rank: 1 }, { family: 'stone', rank: 1 }], 3)
    expect(rate).toBeGreaterThan(0.75)
  })

  it('a thin mid-game board still sees twins often (twin assist)', () => {
    // Round 9, all 8 families, a single rank-3 and a rank-2 unit.
    const all = Object.keys(FAMILIES) as (keyof typeof FAMILIES)[]
    const rate = twinRate([{ family: 'void', rank: 3 }, { family: 'tide', rank: 2 }], 9, all)
    expect(rate).toBeGreaterThan(0.45)
  })

  it('never assists with a twin above the round\'s rank ladder or a capstone', () => {
    const owned: UnitRef[] = [{ family: 'ember', rank: 5 }, { family: 'stone', rank: 4 }]
    for (let seed = 0; seed < 300; seed++) {
      for (const o of unitCards(rollShop(args({ seed, round: 4, owned })))) {
        expect(o.unit!.rank).toBeLessThanOrEqual(maxOfferRank(4))
      }
    }
  })
})

describe('rollShop — FIRST RUN script', () => {
  it('round 1 = two Magma Motes + a Frost (balanced around the prologue\'s gift Mote), on every seed', () => {
    for (let seed = 0; seed < 50; seed++) {
      const offers = rollShop(args({ seed, round: 1, runIndex: 1 }))
      expect(offers.map((o) => o.unit)).toEqual([
        { family: 'ember', rank: 1 }, { family: 'ember', rank: 1 }, { family: 'frost', rank: 1 }
      ])
    }
  })

  it('round 2 = two Frost + one Mote (second family + an ember twin)', () => {
    for (let seed = 0; seed < 50; seed++) {
      const offers = rollShop(args({ seed, round: 2, runIndex: 1, owned: [{ family: 'ember', rank: 2 }, { family: 'ember', rank: 1 }] }))
      expect(offers.map((o) => o.unit)).toEqual([
        { family: 'frost', rank: 1 }, { family: 'frost', rank: 1 }, { family: 'ember', rank: 1 }
      ])
    }
  })

  it('round 3 offers the first relic: Meteor or Shield Crest', () => {
    const seen = new Set<string>()
    for (let seed = 0; seed < 60; seed++) {
      const offers = rollShop(args({ seed, round: 3, runIndex: 1, owned: [{ family: 'ember', rank: 3 }] }))
      const relic = offers.find((o) => o.kind === 'relic')
      expect(relic).toBeTruthy()
      expect(['meteor', 'shieldCrest']).toContain(relic!.relic)
      seen.add(relic!.relic!)
      expect(unitCards(offers)).toHaveLength(unitOffersForRound(3))
    }
    expect(seen.size).toBe(2)
  })

  it('later runs are not scripted', () => {
    const r1 = rollShop(args({ round: 1, runIndex: 2, seed: 3 })).map((o) => `${o.unit!.family}`)
    const all = new Set<string>()
    for (let seed = 0; seed < 30; seed++) for (const f of rollShop(args({ round: 1, runIndex: 2, seed })).map((o) => o.unit!.family)) all.add(f)
    expect(r1).toHaveLength(3)
    expect(all.size).toBeGreaterThan(1)
  })

  it('a reroll inside a scripted shop rolls normally', () => {
    const rolls = new Set<string>()
    for (let seed = 0; seed < 30; seed++) {
      rolls.add(JSON.stringify(rollShop(args({ seed, round: 1, runIndex: 1, rerollIndex: 1 })).map((o) => o.unit)))
    }
    expect(rolls.size).toBeGreaterThan(1)
  })
})

describe('rollShop — freeze carry-over (SAP-style)', () => {
  it('frozen unsold cards keep their position, id and frozen flag; others are replaced', () => {
    const first = rollShop(args({ round: 4 }))
    const carry = first.map((o, i) => (i === 1 ? { ...o, frozen: true } : o))
    const next = rollShop(args({ round: 5, carry }))
    expect(next[1]).toEqual(carry[1])
    expect(next[1]!.frozen).toBe(true)
    expect(next[0]!.id).not.toBe(first[0]!.id)
  })

  it('a frozen card that was bought is not carried', () => {
    const first = rollShop(args({ round: 4 }))
    const carry = first.map((o, i) => (i === 0 ? { ...o, frozen: true, sold: true } : o))
    const next = rollShop(args({ round: 5, carry }))
    expect(next[0]!.id).not.toBe(first[0]!.id)
  })

  it('a frozen relic card moves to the relic position when the unit row grows', () => {
    const first = rollShop(args({ round: 6 })) // 4 units + relic at index 4
    expect(first[4]!.kind).toBe('relic')
    const carry = first.map((o, i) => (i === 4 ? { ...o, frozen: true } : o))
    const next = rollShop(args({ round: 7, carry })) // 5 units + relic at 5
    expect(next).toHaveLength(6)
    expect(next[5]).toEqual(carry[4])
    expect(unitCards(next)).toHaveLength(5)
  })

  it('frozen cards survive a reroll too', () => {
    const first = rollShop(args({ round: 4 }))
    const carry = first.map((o, i) => (i === 2 ? { ...o, frozen: true } : o))
    const rerolled = rollShop(args({ round: 4, rerollIndex: 1, carry }))
    expect(rerolled[2]).toEqual(carry[2])
  })
})

describe('relic offers', () => {
  it('only unowned relics, none once the slots are full (Soul Pact excepted)', () => {
    expect(relicOfferPool(STARTER_RELICS, ['meteor'], 0)).toEqual(['heal', 'shieldCrest', 'warcry'])
    const full = STARTER_RELICS.slice(0, RELIC_SLOTS)
    expect(relicOfferPool(STARTER_RELICS, full, 5)).toEqual([])
    expect(relicOfferPool([...STARTER_RELICS, 'soulPact'], full, 5)).toEqual(['soulPact'])
  })

  it('Soul Pact needs at least two owned units', () => {
    expect(relicOfferPool(['soulPact'], [], 1)).toEqual([])
    expect(relicOfferPool(['soulPact'], [], 2)).toEqual(['soulPact'])
    // In a roll: with full slots and one unit there is no relic card at all.
    const offers = rollShop(args({ round: 5, relicPool: [...STARTER_RELICS, 'soulPact'], ownedRelics: ['meteor', 'heal', 'warcry'], owned: [{ family: 'ember', rank: 1 }] }))
    expect(offers.some((o) => o.kind === 'relic')).toBe(false)
  })

  it('never offers an owned relic in a roll', () => {
    for (let seed = 0; seed < 100; seed++) {
      const offers = rollShop(args({ seed, round: 5, ownedRelics: ['meteor', 'heal'] }))
      const r = offers.find((o) => o.kind === 'relic')
      expect(r && ['meteor', 'heal'].includes(r.relic!)).toBeFalsy()
    }
  })
})

describe('twin helpers', () => {
  it('capstones never merge', () => {
    expect(isTwin({ family: 'ember', rank: 10 }, { family: 'ember', rank: 10 })).toBe(true)
    expect(canMergePair({ family: 'ember', rank: 10 }, { family: 'ember', rank: 10 })).toBe(false)
    expect(canMergePair({ family: 'ember', rank: 9 }, { family: 'ember', rank: 9 })).toBe(true)
    expect(canMergePair({ family: 'ember', rank: 1 }, { family: 'frost', rank: 1 })).toBe(false)
  })
})

// 2026-12-17: Soul Pact is only ever a shop card, so an unlock that never met the player read as "not implemented".
describe('a freshly unlocked Soul Pact is the first relic card of a run', () => {
  const owned = [{ family: STARTER_FAMILIES[0]!, rank: 1 }, { family: STARTER_FAMILIES[1]!, rank: 1 }]
  const pool = [...STARTER_RELICS, 'soulPact' as const]
  const relicOf = (o: ShopOffer[]) => o.find((x) => x.kind === 'relic')?.relic

  it('shows it on the opening roll of the first relic round, for every seed', () => {
    for (let seed = 1; seed < 40; seed++) {
      expect(relicOf(rollShop(args({ seed, round: RELIC_OFFER_FROM_ROUND, relicPool: pool, owned, featureRelic: 'soulPact' })))).toBe('soulPact')
    }
  })

  it('leaves later rounds, rerolls and the scripted first run to the normal draw', () => {
    const later = new Set<string | undefined>()
    for (let seed = 1; seed < 40; seed++) later.add(relicOf(rollShop(args({ seed, round: RELIC_OFFER_FROM_ROUND + 1, relicPool: pool, owned, featureRelic: 'soulPact' }))))
    expect(later.size).toBeGreaterThan(1)
    const rerolled = new Set<string | undefined>()
    for (let seed = 1; seed < 40; seed++) rerolled.add(relicOf(rollShop(args({ seed, round: RELIC_OFFER_FROM_ROUND, rerollIndex: 1, relicPool: pool, owned, featureRelic: 'soulPact' }))))
    expect(rerolled.size).toBeGreaterThan(1)
    expect(relicOf(rollShop(args({ seed: 3, round: RELIC_OFFER_FROM_ROUND, runIndex: 1, relicPool: pool, owned, featureRelic: 'soulPact' })))).not.toBe('soulPact')
  })

  it('cannot show it without two units to pair (the pact needs a donor)', () => {
    expect(relicOf(rollShop(args({ seed: 5, round: RELIC_OFFER_FROM_ROUND, relicPool: pool, owned: [owned[0]!], featureRelic: 'soulPact' })))).not.toBe('soulPact')
  })
})
