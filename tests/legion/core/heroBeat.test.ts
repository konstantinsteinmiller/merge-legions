import { describe, expect, it } from 'vitest'
import { buy, moveUnit, openShop, sanitizeRun } from '@/game/legion/run'
import { heroSlot } from '@/use/evolutionPath'
import { STARTER_CTX, freshRun, u, unitCard, withBoard } from './helpers'

describe('#18 mergedThisShop bookkeeping', () => {
  it('a buy-merge and a board merge record the new uid; a shop opening clears them; save/load keeps them', () => {
    const base = withBoard(freshRun({ runIndex: 1 }), {
      line: [u('ember', 1)], bench: [u('frost', 1), u('frost', 1)], gold: 10, offers: [unitCard(1, 'ember', 1)]
    })
    const b = buy(base, 0, { zone: 'line', index: 0 })
    expect(b.ok && b.merged).toBeTruthy()
    if (!b.ok || !b.merged) return
    expect(b.state.mergedThisShop).toEqual([b.merged.result.uid])
    const m = moveUnit(b.state, { zone: 'bench', index: 0 }, { zone: 'bench', index: 1 })
    expect(m.ok && m.kind).toBe('merged')
    if (!m.ok || !m.merged) return
    expect(m.state.mergedThisShop).toEqual([b.merged.result.uid, m.merged.result.uid])
    expect(sanitizeRun(JSON.parse(JSON.stringify(m.state)))?.mergedThisShop).toEqual(m.state.mergedThisShop)
    expect(openShop(m.state, STARTER_CTX).mergedThisShop).toBeUndefined()
  })

  it('a plain move or swap records nothing', () => {
    const base = withBoard(freshRun({ runIndex: 1 }), { line: [u('ember', 1)], bench: [u('frost', 1)] })
    const m = moveUnit(base, { zone: 'bench', index: 0 }, { zone: 'line', index: 1 })
    expect(m.ok && m.state.mergedThisShop).toBeFalsy()
  })
})

describe('#18 hero slot', () => {
  const line = [{ uid: 1, rank: 2 }, { uid: 2, rank: 3 }, null, { uid: 3, rank: 2 }]
  const run = (over: object = {}) => ({ runIndex: 1, round: 2, line, mergedThisShop: [1, 3], ...over })
  it('picks the highest-ranked line unit merged in this shop (ties: the leftmost)', () => {
    expect(heroSlot(run())).toBe(0)
    expect(heroSlot(run({ mergedThisShop: [1, 2, 3] }))).toBe(1)
  })
  it('none outside run 1 rounds 1–3, in the prologue, without a merge, or for a merge still on the bench', () => {
    expect(heroSlot(run({ round: 4 }))).toBeNull()
    expect(heroSlot(run({ runIndex: 2 }))).toBeNull()
    expect(heroSlot(run({ showOff: true }))).toBeNull()
    expect(heroSlot(run({ mergedThisShop: [] }))).toBeNull()
    expect(heroSlot(run({ mergedThisShop: [99] }))).toBeNull()
  })
})
