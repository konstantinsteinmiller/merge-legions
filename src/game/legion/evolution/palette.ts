/**
 * Family palettes of the evolution lines (bible §2). `base` is (or sits next
 * to) the family colour in `families.ts`; `deep` is its `colorDeep`. Family
 * files build their cel `Tone`s from these so a line cannot drift in hue.
 * PURE.
 */
import type { BaseFamilyId, FamilyId } from '@/game/legion/families'
import type { FamilyPalette } from './types'

export const PALETTE: Readonly<Record<BaseFamilyId, FamilyPalette>> = {
  ember: { base: '#ff6a1f', light: '#ffb23a', shade: '#e0400f', deep: '#8a2a05', glow: '#fff1a8', accent: '#7a3b2e' },
  frost: { base: '#8fd3ff', light: '#d6f2ff', shade: '#4f9ae0', deep: '#1f5a8a', glow: '#f2fdff', accent: '#3a62d8' },
  stone: { base: '#c8a97e', light: '#e6d2ae', shade: '#977a55', deep: '#5c4a38', glow: '#ffb13b', accent: '#7d8792' },
  sky: { base: '#ffcf2e', light: '#fff0a0', shade: '#e8950f', deep: '#8a5a05', glow: '#ffffff', accent: '#ff8a1f' },
  void: { base: '#7446d0', light: '#a66cff', shade: '#4a2596', deep: '#3a1a6a', glow: '#f2e6ff', accent: '#ff5ad2' },
  curio: { base: '#3fd8c0', light: '#9ff5e6', shade: '#20a892', deep: '#0c5a50', glow: '#fff7a0', accent: '#ffd23a' },
  tide: { base: '#2fa8f0', light: '#8fdcff', shade: '#1a74c4', deep: '#0c3f6a', glow: '#e8fbff', accent: '#ffe4ec' },
  wild: { base: '#7fd66a', light: '#c6f59a', shade: '#4ea843', deep: '#1f5a1a', glow: '#ffe66b', accent: '#8a5a2e' }
}
