/**
 * Display names for the Merge Legions scene, resolved through i18n with the
 * other workstreams' namespaces (scene-ui adds no duplicates):
 *
 *   units      `battle.codex.names.t<tier>`                (existing)
 *   families   `legionData.families.<id>.name` | `legionData.families.<id>`
 *   relics     `legionData.relics.<id>.name`   | `legionData.relics.<id>`
 *              effect: `legionData.relics.<id>.desc` | `.effect`
 *   traits     `legionData.traits.<family>.l2` / `.l4`    (plan §3.1)
 *   opponents  the literal name, or `t(name)` when `nameIsKey`
 *
 * The first key that resolves to a string wins; a missing key yields '' (a
 * tip then simply shows less) — never a raw key on screen.
 */
import { useI18n } from 'vue-i18n'
import { portraitTier } from '@/game/legion/families'
import type { FamilyId, RelicId, UnitRef } from '@/game/legion/types'

export const useLegionText = () => {
  const { t, te } = useI18n({ useScope: 'global' })

  const first = (keys: string[]): string => {
    for (const k of keys) {
      if (!te(k)) continue
      const v = t(k)
      if (typeof v === 'string' && v && v !== k) return v
    }
    return ''
  }

  const unitName = (u: UnitRef): string => first([`battle.codex.names.t${portraitTier(u.family, u.rank)}`])
  const familyName = (f: FamilyId | string): string =>
    first([`legionData.families.${f}.name`, `legionData.families.${f}`])
  const relicName = (r: RelicId): string => first([`legionData.relics.${r}.name`, `legionData.relics.${r}`])
  const relicDesc = (r: RelicId): string =>
    first([`legionData.relics.${r}.desc`, `legionData.relics.${r}.effect`, `legionData.relics.${r}.description`])
  const traitDesc = (f: FamilyId | string, level: 2 | 4 | 5): string =>
    first([`legionData.traits.${f}.l${level}`, `legionData.traits.${f}.l${level}.desc`])
  const opponentName = (o: { name: string; nameIsKey?: boolean } | null | undefined): string => {
    if (!o) return ''
    if (o.nameIsKey) return first([o.name]) || ''
    return o.name
  }

  return { t, te, first, unitName, familyName, relicName, relicDesc, traitDesc, opponentName }
}

export default useLegionText
