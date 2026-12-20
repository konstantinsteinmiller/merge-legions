// #hot-1 — what loads before the first shop frame, and what waits for the scene.
import { describe, expect, it } from 'vitest'
import { isFirstWaveKey } from '@/use/useArtOverrides'
import { ART_KEYS, ART_CATALOGUE } from '@/game/artCatalogue'
import { FIRST_SCREEN_KIT, RUNE_KIT_PARTS } from '@/use/useRuneKit'
import { FAMILIES, portraitTier } from '@/game/legion/families'
import type { FamilyId } from '@/game/legion/types'

describe('the first art wave', () => {
  it('carries the first two ranks of every family line (a fresh shop), not the higher ones', () => {
    for (const id of Object.keys(FAMILIES) as FamilyId[]) {
      // the fusion lines (cross-family merges) only exist from round 5: none of them loads first
      if (FAMILIES[id].parents) {
        for (const tier of FAMILIES[id].forms) expect(isFirstWaveKey(`fighter-${tier}`), `${id} ${tier}`).toBe(false)
        continue
      }
      expect(isFirstWaveKey(`fighter-${portraitTier(id, 1)}`), `${id} rank 1`).toBe(true)
      expect(isFirstWaveKey(`fighter-${portraitTier(id, 2)}`), `${id} rank 2`).toBe(true)
      expect(isFirstWaveKey(`fighter-${portraitTier(id, 3)}`), `${id} rank 3`).toBe(false)
    }
  })

  it('defers bosses, projectiles, impacts, spells, status overlays and decals', () => {
    for (const group of ['bosses', 'projectiles', 'vfx', 'spells', 'status', 'decals'] as const) {
      for (const k of ART_CATALOGUE[group] ?? []) expect(isFirstWaveKey(k), k).toBe(false)
    }
  })

  it('keeps the portal walkers (the arena previews them in the shop) and the scene chrome', () => {
    for (const k of ART_CATALOGUE.enemies ?? []) expect(isFirstWaveKey(k), k).toBe(true)
    for (const k of ['arena-bg', 'gate', 'arena-portal']) if ((ART_KEYS as string[]).includes(k)) expect(isFirstWaveKey(k), k).toBe(true)
  })

  it('is a real split: well under half of the slots load before the scene', () => {
    const first = ART_KEYS.filter(isFirstWaveKey).length
    expect(first).toBeGreaterThan(10)
    expect(first).toBeLessThan(ART_KEYS.length / 2)
  })
})

describe('the first-screen kit', () => {
  it('names only real kit parts, without duplicates', () => {
    expect(new Set(FIRST_SCREEN_KIT).size).toBe(FIRST_SCREEN_KIT.length)
    for (const p of FIRST_SCREEN_KIT) expect(RUNE_KIT_PARTS).toContain(p)
  })
})
