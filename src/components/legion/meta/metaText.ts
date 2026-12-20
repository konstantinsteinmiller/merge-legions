/**
 * Display-name helpers shared by the meta components. Family / relic copy is
 * owned by the battle workstream (`legionData.*`); these helpers read it when
 * it exists and fall back to the meta namespace, so a screen never shows a raw
 * key while the workstreams land in any order.
 */
import type { Composer } from 'vue-i18n'
import type { FamilyId } from '@/game/legion/families'
import type { FeatureId, RelicId } from '@/game/legion/types'
import { familyOfTier } from '@/game/legion/families'

type T = Pick<Composer, 't' | 'te'>

const first = (i: T, keys: string[], fallback: string): string => {
  for (const k of keys) {
    // `te` checks the current locale; English is the fallback bundle, so also
    // accept a key that only exists there (vue-i18n falls back at `t` time).
    if (i.te(k) || i.te(k, 'en')) {
      const v = i.t(k)
      if (typeof v === 'string' && v && v !== k) return v
    }
  }
  return fallback
}

export const familyName = (i: T, id: FamilyId): string =>
  first(i, [`legionData.families.${id}.name`, `legionData.families.${id}`, `legionMeta.families.${id}`], id)

export const relicName = (i: T, id: RelicId): string =>
  first(i, [`legionData.relics.${id}.name`, `legionMeta.relics.${id}`], id)

export const relicDesc = (i: T, id: RelicId): string =>
  first(i, [`legionData.relics.${id}.desc`], '')

export const featureName = (i: T, id: FeatureId): string =>
  first(i, [`legionMeta.features.${id}`], id)

/** Name of a portrait tier (`battle.codex.names.t<n>`). */
export const formName = (i: T, tier: number): string =>
  first(i, [`battle.codex.names.t${tier}`], `#${tier}`)

export const traitLine = (i: T, family: FamilyId, level: 2 | 4 | 5): string =>
  first(i, [`legionData.traits.${family}.l${level}`], '')

/** Family of a tier, for colours. */
export const tierFamily = (tier: number): FamilyId | null => familyOfTier(tier)?.family ?? null
