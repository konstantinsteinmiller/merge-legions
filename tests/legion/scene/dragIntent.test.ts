import { describe, it, expect } from 'vitest'
import {
  parseDropKey, keyLoc, locKey, canMerge, sourceFromKey, resolveDropIntent,
  validTargets, resolveTap, firstFreeLoc, refusalReason, fuseBlock, intentWeight, type IntentBoard
} from '@/use/legionDragIntent'
import type { ShopOffer, UnitRef } from '@/game/legion/types'
import { BENCH_SIZE, LINE_SIZE, RELIC_SLOTS } from '@/game/legion/constants'
import { maxRank } from '@/game/legion/families'

const U = (family: UnitRef['family'], rank = 1): UnitRef => ({ family, rank })
const unitOffer = (id: number, unit: UnitRef, over: Partial<ShopOffer> = {}): ShopOffer =>
  ({ id, kind: 'unit', unit, cost: 3, frozen: false, sold: false, ...over })
const relicOffer = (id: number, relic: ShopOffer['relic'], over: Partial<ShopOffer> = {}): ShopOffer =>
  ({ id, kind: 'relic', relic, cost: 5, frozen: false, sold: false, ...over })

const board = (over: Partial<IntentBoard> = {}): IntentBoard => ({
  phase: 'shop',
  gold: 10,
  bench: Array.from({ length: BENCH_SIZE }, () => null),
  line: Array.from({ length: LINE_SIZE }, () => null),
  offers: [],
  sellEnabled: false,
  relics: [],
  relicSlots: RELIC_SLOTS,
  ...over
})

const withUnits = (bench: (UnitRef | null)[], line: (UnitRef | null)[] = [], over: Partial<IntentBoard> = {}): IntentBoard => {
  const b = board(over)
  return {
    ...b,
    bench: b.bench.map((_, i) => bench[i] ?? null),
    line: b.line.map((_, i) => line[i] ?? null)
  }
}

describe('drop keys', () => {
  it('parses every key the DOM carries', () => {
    expect(parseDropKey('bench-3')).toEqual({ zone: 'bench', index: 3 })
    expect(parseDropKey('line-0')).toEqual({ zone: 'line', index: 0 })
    expect(parseDropKey('shop-4')).toEqual({ zone: 'shop', index: 4 })
    expect(parseDropKey('sell')).toEqual({ zone: 'sell', index: -1 })
    expect(parseDropKey('relics')).toEqual({ zone: 'relics', index: -1 })
    expect(parseDropKey('bench-x')).toBeNull()
    expect(parseDropKey('')).toBeNull()
    expect(parseDropKey(null)).toBeNull()
  })
  it('round-trips unit locations', () => {
    expect(keyLoc('line-2')).toEqual({ zone: 'line', index: 2 })
    expect(keyLoc('shop-1')).toBeNull()
    expect(locKey({ zone: 'bench', index: 7 })).toBe('bench-7')
  })
})

describe('canMerge', () => {
  it('needs the same family and rank', () => {
    expect(canMerge(U('ember'), U('ember'))).toBe(true)
    expect(canMerge(U('ember'), U('frost'))).toBe(false)
    expect(canMerge(U('ember', 1), U('ember', 2))).toBe(false)
    expect(canMerge(null, U('ember'))).toBe(false)
  })
  it('never merges capstones', () => {
    const top = maxRank('ember')
    expect(canMerge(U('ember', top), U('ember', top))).toBe(false)
    expect(canMerge(U('ember', top - 1), U('ember', top - 1))).toBe(true)
  })
})

describe('resolveDropIntent — owned units', () => {
  const b = withUnits([U('ember'), U('ember'), U('curio')], [U('stone')], { sellEnabled: true })
  const src = (key: string) => sourceFromKey(key, b)

  it('merges onto a twin', () => {
    expect(resolveDropIntent(src('bench-0'), 'bench-1', b)).toBe('merge')
  })
  it('places bench → empty line slot, moves otherwise', () => {
    expect(resolveDropIntent(src('bench-0'), 'line-1', b)).toBe('place')
    expect(resolveDropIntent(src('bench-0'), 'bench-5', b)).toBe('move')
    expect(resolveDropIntent(src('line-0'), 'line-3', b)).toBe('move')
    expect(resolveDropIntent(src('line-0'), 'bench-6', b)).toBe('move')
  })
  it('fuses with a partner family in every round (owner, 2026-12-29)', () => {
    for (const round of [1, 4, 5]) {
      const fb = withUnits([U('ember')], [U('sky'), U('sky', 2)], { round })
      expect(resolveDropIntent(sourceFromKey('bench-0', fb), 'line-0', fb), `round ${round}`).toBe('merge')
      expect(resolveDropIntent(sourceFromKey('bench-0', fb), 'line-1', fb), `round ${round}`).toBe('swap')
    }
  })
  it('swaps onto a different unit', () => {
    expect(resolveDropIntent(src('bench-0'), 'bench-2', b)).toBe('swap')
    expect(resolveDropIntent(src('bench-2'), 'line-0', b)).toBe('swap')
  })
  it('refuses two identical capstones (run.moveUnit blocks them: maxRank)', () => {
    const top = maxRank('frost')
    const cb = withUnits([U('frost', top), U('frost', top), U('ember')])
    expect(resolveDropIntent(sourceFromKey('bench-0', cb), 'bench-1', cb)).toBe('invalid')
    // …but a capstone still swaps with anything else.
    expect(resolveDropIntent(sourceFromKey('bench-0', cb), 'bench-2', cb)).toBe('swap')
  })
  it('sells only once the sell zone is revealed', () => {
    expect(resolveDropIntent(src('bench-0'), 'sell', b)).toBe('sell')
    const locked = { ...b, sellEnabled: false }
    expect(resolveDropIntent(sourceFromKey('bench-0', locked), 'sell', locked)).toBe('invalid')
  })
  it('is a silent no-op back on its own slot or over nothing', () => {
    expect(resolveDropIntent(src('bench-0'), 'bench-0', b)).toBeNull()
    expect(resolveDropIntent(src('bench-0'), null, b)).toBeNull()
    expect(resolveDropIntent(src('bench-0'), 'shop-1', b)).toBeNull()
  })
  it('refuses everything outside the shop phase', () => {
    const battle = { ...b, phase: 'battle' as const }
    expect(resolveDropIntent(sourceFromKey('bench-0', battle), 'bench-1', battle)).toBe('invalid')
    expect(validTargets(sourceFromKey('bench-0', battle), battle).size).toBe(0)
  })
})

describe('resolveDropIntent — shop offers', () => {
  const offers = [unitOffer(1, U('ember')), unitOffer(2, U('curio')), relicOffer(3, 'warcry'), relicOffer(4, 'soulPact'), unitOffer(5, U('frost'), { sold: true })]
  const b = withUnits([U('ember'), U('stone')], [U('frost')], { offers })
  const src = (key: string, bb: IntentBoard = b) => sourceFromKey(key, bb)

  it('buys into an empty slot', () => {
    expect(resolveDropIntent(src('shop-0'), 'bench-4', b)).toBe('buy')
    expect(resolveDropIntent(src('shop-1'), 'line-2', b)).toBe('buy')
  })
  it('buys straight into a twin as a merge — even on a full board', () => {
    expect(resolveDropIntent(src('shop-0'), 'bench-0', b)).toBe('merge')
    const full = withUnits(Array(BENCH_SIZE).fill(U('ember')), Array(LINE_SIZE).fill(U('stone')), { offers })
    expect(firstFreeLoc(full)).toBeNull()
    expect(resolveDropIntent(src('shop-0', full), 'bench-0', full)).toBe('merge')
    expect(resolveDropIntent(src('shop-1', full), 'bench-0', full)).toBe('invalid')
  })
  it('refuses a unit offer onto its capstone twin', () => {
    const top = maxRank('sky')
    const cb = withUnits([U('sky', top)], [], { offers: [unitOffer(9, U('sky', top))] })
    expect(resolveDropIntent(sourceFromKey('shop-0', cb), 'bench-0', cb)).toBe('invalid')
  })
  it('refuses a unit offer onto a different unit', () => {
    expect(resolveDropIntent(src('shop-1'), 'bench-0', b)).toBe('invalid')
  })
  it('refuses what the purse cannot pay and what is sold', () => {
    const poor = { ...b, gold: 2 }
    expect(resolveDropIntent(src('shop-0', poor), 'bench-4', poor)).toBe('invalid')
    expect(resolveDropIntent(src('shop-4'), 'bench-4', b)).toBe('invalid')
  })
  it('Soul Pact needs a unit target and a donor (weakest other non-twin, never a downgrade)', () => {
    expect(resolveDropIntent(src('shop-3'), 'bench-1', b)).toBe('pact')
    expect(resolveDropIntent(src('shop-3'), 'bench-5', b)).toBe('invalid')
    const lonely = withUnits([U('ember')], [], { offers })
    expect(resolveDropIntent(src('shop-3', lonely), 'bench-0', lonely)).toBe('invalid')
    // Only twins around: nothing to convert.
    const twins = withUnits([U('ember'), U('ember')], [], { offers })
    expect(resolveDropIntent(src('shop-3', twins), 'bench-0', twins)).toBe('invalid')
    // The only donor outranks the target: refused.
    const up = withUnits([U('ember', 1), U('stone', 2)], [], { offers })
    expect(resolveDropIntent(src('shop-3', up), 'bench-0', up)).toBe('invalid')
    expect(resolveDropIntent(src('shop-3', up), 'bench-1', up)).toBe('pact')
  })
  it('a relic only lands on the relic strip, with a free socket and not twice', () => {
    expect(resolveDropIntent(src('shop-2'), 'relics', b)).toBe('buy')
    expect(resolveDropIntent(src('shop-2'), 'bench-4', b)).toBe('invalid')
    const full = { ...b, relics: ['heal', 'meteor', 'reviveGuard'] as const }
    expect(resolveDropIntent(src('shop-2', full), 'relics', full)).toBe('invalid')
    const owned = { ...b, relics: ['warcry'] as const }
    expect(resolveDropIntent(src('shop-2', owned), 'relics', owned)).toBe('invalid')
  })
})

describe('validTargets', () => {
  it('lights twins, empties and the sell zone for an owned unit', () => {
    const b = withUnits([U('ember'), U('ember')], [U('stone')], { sellEnabled: true })
    const t = validTargets(sourceFromKey('bench-0', b), b)
    expect(t.get('bench-1')).toBe('merge')
    expect(t.get('line-1')).toBe('place')
    expect(t.get('line-0')).toBe('swap')
    expect(t.get('sell')).toBe('sell')
    expect(t.has('bench-0')).toBe(false)
    expect(t.has('relics')).toBe(false)
  })
})

describe('resolveTap', () => {
  const offers = [unitOffer(1, U('ember')), relicOffer(2, 'heal'), relicOffer(3, 'soulPact'), unitOffer(4, U('sky'), { sold: true })]
  const b = withUnits([U('ember'), U('ember'), U('curio')], [U('stone')], { offers, sellEnabled: true })

  it('selects an owned unit, deselects on a second tap or on empty space', () => {
    expect(resolveTap(null, 'bench-0', b)).toEqual({ kind: 'select', key: 'bench-0' })
    expect(resolveTap('bench-0', 'bench-0', b)).toEqual({ kind: 'deselect' })
    expect(resolveTap('bench-0', null, b)).toEqual({ kind: 'deselect' })
    expect(resolveTap(null, null, b)).toEqual({ kind: 'none' })
    expect(resolveTap(null, 'bench-6', b)).toEqual({ kind: 'none' })
  })
  it('acts on a destination like a drop would', () => {
    expect(resolveTap('bench-0', 'bench-1', b)).toEqual({ kind: 'drop', from: 'bench-0', to: 'bench-1', intent: 'merge' })
    expect(resolveTap('bench-0', 'line-2', b)).toEqual({ kind: 'drop', from: 'bench-0', to: 'line-2', intent: 'place' })
    expect(resolveTap('bench-2', 'line-0', b)).toEqual({ kind: 'drop', from: 'bench-2', to: 'line-0', intent: 'swap' })
    expect(resolveTap('bench-0', 'sell', b)).toEqual({ kind: 'drop', from: 'bench-0', to: 'sell', intent: 'sell' })
  })
  it('re-selects instead of swapping two different bench units', () => {
    expect(resolveTap('bench-0', 'bench-2', b)).toEqual({ kind: 'select', key: 'bench-2' })
  })
  it('re-selects when two identical capstones meet', () => {
    const top = maxRank('ember')
    const cb = withUnits([U('ember', top)], [U('ember', top)], { offers })
    expect(resolveTap('bench-0', 'line-0', cb)).toEqual({ kind: 'select', key: 'line-0' })
  })
  it('buys a unit card and a relic card on tap, ignores sold cards', () => {
    expect(resolveTap(null, 'shop-0', b)).toEqual({ kind: 'buy', index: 0 })
    expect(resolveTap(null, 'shop-1', b)).toEqual({ kind: 'buyRelic', index: 1 })
    expect(resolveTap(null, 'shop-3', b)).toEqual({ kind: 'none' })
    // A card tapped while a unit is lifted is still a buy (the lift is dropped).
    expect(resolveTap('bench-0', 'shop-0', b)).toEqual({ kind: 'buy', index: 0 })
  })
  it('Soul Pact selects first, then lands on a unit', () => {
    expect(resolveTap(null, 'shop-2', b)).toEqual({ kind: 'select', key: 'shop-2' })
    expect(resolveTap('shop-2', 'bench-2', b)).toEqual({ kind: 'drop', from: 'shop-2', to: 'bench-2', intent: 'pact' })
    expect(resolveTap('shop-2', 'bench-6', b)).toEqual({ kind: 'deny', key: 'shop-2', keep: true })
    const poor = { ...b, gold: 1 }
    expect(resolveTap(null, 'shop-2', poor)).toEqual({ kind: 'deny', key: 'shop-2', keep: false })
    const noDonor = withUnits([U('ember')], [], { offers })
    expect(resolveTap(null, 'shop-2', noDonor)).toEqual({ kind: 'deny', key: 'shop-2', keep: false })
  })
  it('drops any selection when the battle starts', () => {
    const battle = { ...b, phase: 'battle' as const }
    expect(resolveTap('bench-0', 'bench-1', battle)).toEqual({ kind: 'deselect' })
    expect(resolveTap(null, 'shop-0', battle)).toEqual({ kind: 'none' })
  })
})

// Playtest 2026-12-19: a refused drop only shook its card, and testers read it as
// "dragging from the shop does nothing". Every refusal now says why.
describe('refusalReason — a refused drop says why', () => {
  const src = (key: string, b: IntentBoard) => sourceFromKey(key, b)

  it('a card onto a different unit that is no fusion partner: refused', () => {
    const b = withUnits([], [U('stone')], { offers: [unitOffer(1, U('ember'))] })
    expect(resolveDropIntent(src('shop-0', b), 'line-0', b)).toBe('invalid')
    expect(refusalReason(src('shop-0', b), 'line-0', b)).toBe('mismatch')
  })
  it('a card the player cannot afford: gold', () => {
    const b = withUnits([], [], { gold: 2, offers: [unitOffer(1, U('ember'))] })
    expect(refusalReason(src('shop-0', b), 'line-1', b)).toBe('gold')
  })
  it('identical capstones: max rank', () => {
    const top = maxRank('ember')
    const b = withUnits([U('ember', top)], [U('ember', top)])
    expect(refusalReason(src('bench-0', b), 'line-0', b)).toBe('maxRank')
  })
  it('a relic onto a unit slot points at the relic slots; owned / full are named', () => {
    const b = withUnits([], [], { offers: [relicOffer(1, 'meteor')] })
    expect(refusalReason(src('shop-0', b), 'line-0', b)).toBe('skillSlot')
    const owned = withUnits([], [], { relics: ['meteor'], offers: [relicOffer(1, 'meteor')] })
    expect(refusalReason(src('shop-0', owned), 'relics', owned)).toBe('skillOwned')
    const full = withUnits([], [], { relics: ['heal', 'warcry', 'shieldCrest'], offers: [relicOffer(1, 'meteor')] })
    expect(refusalReason(src('shop-0', full), 'relics', full)).toBe('skillsFull')
  })
  it('nothing to say when the drop works or lands on nothing', () => {
    const b = withUnits([], [U('ember')], { offers: [unitOffer(1, U('ember'))] })
    expect(refusalReason(src('shop-0', b), 'line-0', b)).toBeNull() // a field merge
    expect(refusalReason(src('shop-0', b), 'line-1', b)).toBeNull() // an empty pad
    expect(refusalReason(src('shop-0', b), null, b)).toBeNull()
  })
})

describe('field merge — a shop card dropped on its twin in the arena', () => {
  it('merges there in one gesture', () => {
    const b = withUnits([], [U('ember', 2), U('ember')], { offers: [unitOffer(1, U('ember'))] })
    expect(resolveDropIntent(sourceFromKey('shop-0', b), 'line-1', b)).toBe('merge')
    expect(resolveDropIntent(sourceFromKey('shop-0', b), 'line-0', b)).toBe('invalid')
  })
})

describe('fuseBlock — two families that did not fuse say why', () => {
  it('nothing to say when the pair fuses', () => {
    expect(fuseBlock(U('ember'), U('sky'))).toBeNull()
  })
  it('different ranks, and ranks past the end of the fusion line', () => {
    expect(fuseBlock(U('ember', 1), U('sky', 2))).toEqual({ reason: 'fuseRank' })
    expect(fuseBlock(U('ember', 5), U('sky', 5))).toBeNull()
    expect(fuseBlock(U('ember', 6), U('sky', 6))).toEqual({ reason: 'fuseMax', n: 5 })
  })
  it('families that are no pair; a fusion itself has no partner to name', () => {
    expect(fuseBlock(U('ember'), U('stone'))).toEqual({ reason: 'fuseNoPair' })
    expect(fuseBlock(U('phoenix', 2), U('ember', 2))).toBeNull()
  })
  it('stays quiet for one family', () => {
    expect(fuseBlock(U('ember', 1), U('ember', 2))).toBeNull()
  })
})

describe('intentWeight — a close call goes to the drop that works', () => {
  it('merge < empty pad < swap < refused', () => {
    expect(intentWeight('merge')).toBeLessThan(intentWeight('buy'))
    expect(intentWeight('buy')).toBe(intentWeight('place'))
    expect(intentWeight('place')).toBeLessThan(intentWeight('swap'))
    expect(intentWeight('swap')).toBeLessThan(intentWeight('invalid'))
  })
})
