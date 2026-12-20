/**
 * The stat lines a unit shows when tapped and in the codex (owner 2026-12-20):
 * life, attack (damage per hit), defense (share of each hit shrugged off),
 * attack speed (hits per second) and melee / ranged. Base numbers of the form
 * (`unitStats`, the battle sim's source), before rows, traits and relics.
 */
import type { UnitRef } from '@/game/legion/types'
import { unitStats } from '@/game/legion/stats'
import type { TipStat } from '@/use/useLegionFx'

export const unitStatLines = (u: UnitRef, locale: string, t: (key: string) => string): TipStat[] => {
  const s = unitStats(u)
  const fmt = (v: number, digits: number, style: 'decimal' | 'percent' = 'decimal'): string => {
    try {
      return new Intl.NumberFormat(locale, { style, maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v)
    } catch {
      return style === 'percent' ? `${Math.round(v * 100)}%` : v.toFixed(digits)
    }
  }
  return [
    { key: 'hp', value: fmt(Math.round(s.hp), 0) },
    { key: 'atk', value: fmt(s.atk, s.atk >= 100 ? 0 : 1) },
    { key: 'def', value: fmt(s.def ?? 0, 0, 'percent') },
    { key: 'spd', value: `${fmt(1 / s.attackInterval, 2)}/s` },
    { key: 'range', value: t(s.ranged ? 'legion.stats.ranged' : 'legion.stats.melee') }
  ]
}
