import { describe, expect, it } from 'vitest'
import { armoryAffordable, armoryItems, cheapestLockedPrice, FAMILY_UNLOCK_PRICE, RELIC_UNLOCK_PRICE } from '@/game/legion/armory'
import { defaultProfile } from '@/game/legion/profile'
import * as meta from '@/use/useLegionMeta'

/**
 * The Armory lists every locked family and relic with BOTH ways in: the
 * war-chest price and the free route (`profile.ts` thresholds).
 */
describe('armory items', () => {
  it('a new profile: the four locked families, then the four locked relics, each with price and free route', () => {
    const items = armoryItems(defaultProfile())
    expect(items.map((i) => `${i.kind}:${i.id}`)).toEqual([
      'family:void', 'family:curio', 'family:tide', 'family:wild',
      'relic:reviveGuard', 'relic:legionCall', 'relic:executionersMark', 'relic:soulPact'
    ])
    expect(items[0]).toMatchObject({ price: 150, runs: 1, trophies: 10, role: 'artillery', progress: 0 })
    expect(items[1]).toMatchObject({ price: 300, runs: null, trophies: 30, role: 'caster' })
    expect(items[4]).toMatchObject({ price: 150, runs: 2, trophies: 20 })
    for (const it of items) expect(it.price).toBeGreaterThan(0)
  })

  it('progress follows the closer free route', () => {
    const p = { ...defaultProfile(), runsFinished: 1, bestTrophies: 15 }
    const byId = Object.fromEntries(armoryItems(p).map((i) => [i.id, i]))
    expect(byId.curio!.progress).toBeCloseTo(0.5)        // 15 / 30 trophies
    expect(byId.reviveGuard!.progress).toBeCloseTo(0.75) // max(1/2 runs, 15/20 trophies)
  })

  it('unlocked items drop out; the cheapest price decides affordability', () => {
    const p = { ...defaultProfile(), unlockedFamilies: [...defaultProfile().unlockedFamilies, 'void' as const] }
    expect(armoryItems(p).some((i) => i.id === 'void')).toBe(false)
    expect(cheapestLockedPrice(p)).toBe(150) // reviveGuard
    expect(armoryAffordable(p, 149)).toBe(false)
    expect(armoryAffordable(p, 150)).toBe(true)
  })

  it('everything unlocked: nothing to buy', () => {
    const p = { ...defaultProfile(), unlockedFamilies: Object.keys(FAMILY_UNLOCK_PRICE) as never, unlockedRelics: Object.keys(RELIC_UNLOCK_PRICE) as never }
    expect(armoryItems(p)).toEqual([])
    expect(cheapestLockedPrice(p)).toBe(Number.POSITIVE_INFINITY)
    expect(armoryAffordable(p, 1e9)).toBe(false)
  })

  it('useLegionMeta keeps exporting the very same price tables', () => {
    expect(meta.FAMILY_UNLOCK_PRICE).toBe(FAMILY_UNLOCK_PRICE)
    expect(meta.RELIC_UNLOCK_PRICE).toBe(RELIC_UNLOCK_PRICE)
  })
})
