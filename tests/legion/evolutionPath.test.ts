import { beforeEach, describe, expect, it } from 'vitest'
import { evolutionWindow, twinBadge, takeEvolutionPathShow, EVO_FIRST_SHOWS, EVO_WINDOW, hasNextForm } from '@/use/evolutionPath'
import { FAMILIES, portraitTier } from '@/game/legion/families'
import type { ShopOffer, UnitRef } from '@/game/legion/types'

const offer = (family: UnitRef['family'], rank: number, extra: Partial<ShopOffer> = {}): ShopOffer =>
  ({ id: 1, kind: 'unit', unit: { family, rank }, cost: 3, frozen: false, sold: false, ...extra })

describe('#17 evolution window', () => {
  it('rank 2 (the first merge): the Mote reached, the Golem new, the next a "?", then locked', () => {
    const w = evolutionWindow('ember', 2)
    expect(w.map((s) => s.state)).toEqual(['reached', 'new', 'next', 'locked', 'locked'])
    expect(w.map((s) => s.tier)).toEqual([1, 2, 3, 4, 5].map((r) => portraitTier('ember', r)))
  })

  it('keeps at most two reached forms before the new one, and never runs past the last form', () => {
    expect(evolutionWindow('ember', 6).map((s) => s.rank)).toEqual([4, 5, 6, 7, 8])
    const top = FAMILIES.ember.forms.length
    const last = evolutionWindow('ember', top)
    expect(last).toHaveLength(EVO_WINDOW)
    expect(last.at(-1)).toMatchObject({ rank: top, state: 'new' })
    expect(last.some((s) => s.state === 'next')).toBe(false)
    expect(hasNextForm('ember', top)).toBe(false)
  })
})

describe('#17 shop twin badge', () => {
  const owned: (UnitRef | null)[] = [{ family: 'ember', rank: 1 }, null]
  it('run 1, rounds 1–3: a card that twins an owned unit shows the form the pair makes', () => {
    expect(twinBadge(offer('ember', 1), owned, 1, 1)).toEqual({ nextTier: portraitTier('ember', 2) })
    expect(twinBadge(offer('ember', 1), owned, 1, 3)).not.toBeNull()
  })
  it('not later, not in other runs, not for strangers, sold cards or capstones', () => {
    expect(twinBadge(offer('ember', 1), owned, 1, 4)).toBeNull()
    expect(twinBadge(offer('ember', 1), owned, 2, 1)).toBeNull()
    expect(twinBadge(offer('frost', 1), owned, 1, 1)).toBeNull()
    expect(twinBadge(offer('ember', 2), owned, 1, 1)).toBeNull()
    expect(twinBadge(offer('ember', 1, { sold: true }), owned, 1, 1)).toBeNull()
    const top = FAMILIES.ember.forms.length
    expect(twinBadge(offer('ember', top), [{ family: 'ember', rank: top }], 1, 1)).toBeNull()
  })
})

describe('#17 budget — never slows a veteran', () => {
  beforeEach(() => localStorage.clear())
  it('the first discoveries always show, then only a family’s first', () => {
    for (let i = 0; i < EVO_FIRST_SHOWS; i++) expect(takeEvolutionPathShow('ember')).toBe(true)
    expect(takeEvolutionPathShow('ember')).toBe(false)
    expect(takeEvolutionPathShow('frost')).toBe(true)
    expect(takeEvolutionPathShow('frost')).toBe(false)
  })
})
