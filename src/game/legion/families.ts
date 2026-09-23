/**
 * The eight elemental families of Merge Legions (GDD.md §3).
 *
 * The 50 shipped fighter portraits (`public/images/units/fighter-<tier>.webp`)
 * regroup, with no new art, into eight families. A merge of two identical units
 * (same family, same rank) climbs to the family's NEXT FORM. `forms[rank - 1]`
 * is the MIW portrait tier drawn for that rank. Every portrait is used exactly
 * once across the eight families.
 *
 * PURE ON PURPOSE — no Vue, no DOM, no `import.meta.env`. The battle sim, the
 * run model, the Cloudflare ghost Worker and the Node balance scripts all
 * import this file.
 */
import type { ElementKind } from '@/game/ingredients'

export type FamilyId = 'ember' | 'frost' | 'stone' | 'tide' | 'sky' | 'wild' | 'curio' | 'void'

/** Combat role — decides melee/ranged, base stat shape and where it wants to stand. */
export type FamilyRole =
  | 'bruiser'    // melee, high damage, medium HP
  | 'tank'       // melee, huge HP, low damage — wants slot 0
  | 'skirmisher' // melee, regenerates, fast
  | 'controller' // ranged, slows / freezes
  | 'striker'    // ranged, crits
  | 'healer'     // ranged, heals allies
  | 'caster'     // ranged, chain lightning
  | 'artillery'  // ranged, splash / black hole

export interface FamilyDef {
  id: FamilyId
  /** MIW portrait tier per rank: `forms[0]` is rank 1. Length = max rank. */
  forms: readonly number[]
  role: FamilyRole
  /** True when the family attacks with projectiles. */
  ranged: boolean
  /** Projectile / impact art element (see `useArtOverrides` `proj-*` / `impact-*`). */
  element: ElementKind
  /** Family colour: unit ring, trait chip, twin-pulse glow, projectile fallback dot. */
  color: string
  /** A darker partner colour for rims / text shadows on the family colour. */
  colorDeep: string
}

export const FAMILIES: Readonly<Record<FamilyId, FamilyDef>> = {
  ember: { id: 'ember', forms: [1, 10, 11, 40, 46], role: 'bruiser', ranged: false, element: 'fire', color: '#ff6a1f', colorDeep: '#8a2a05' },
  frost: { id: 'frost', forms: [2, 4, 41, 44, 42], role: 'controller', ranged: true, element: 'ice', color: '#8fd3ff', colorDeep: '#1f5a8a' },
  stone: { id: 'stone', forms: [3, 6, 21, 23, 31, 17, 32], role: 'tank', ranged: false, element: 'stone', color: '#c8a97e', colorDeep: '#5c4a38' },
  tide: { id: 'tide', forms: [5, 35, 22, 15, 26, 28], role: 'healer', ranged: true, element: 'water', color: '#2fa8f0', colorDeep: '#0c3f6a' },
  sky: { id: 'sky', forms: [9, 12, 16, 14, 20], role: 'striker', ranged: true, element: 'wind', color: '#ffcf2e', colorDeep: '#8a5a05' },
  wild: { id: 'wild', forms: [13, 18, 27, 29, 24, 45], role: 'skirmisher', ranged: false, element: 'stone', color: '#7fd66a', colorDeep: '#1f5a1a' },
  curio: { id: 'curio', forms: [34, 37, 38, 39, 33, 36, 25, 30], role: 'caster', ranged: true, element: 'cosmic', color: '#3fd8c0', colorDeep: '#0c5a50' },
  void: { id: 'void', forms: [7, 8, 19, 43, 47, 48, 49, 50], role: 'artillery', ranged: true, element: 'shadow', color: '#a66cff', colorDeep: '#3a1a6a' }
}

/** Display / codex order. */
export const FAMILY_ORDER: readonly FamilyId[] = ['ember', 'frost', 'stone', 'sky', 'void', 'curio', 'tide', 'wild']

/** Families in the shop pool of a brand-new profile (they all ship VFX art). */
export const STARTER_FAMILIES: readonly FamilyId[] = ['ember', 'frost', 'stone', 'sky']

/** The order the other four join the pool (see `profile.ts` for the thresholds). */
export const FAMILY_UNLOCK_ORDER: readonly FamilyId[] = ['void', 'curio', 'tide', 'wild']

export const isFamilyId = (v: unknown): v is FamilyId =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(FAMILIES, v)

/** Highest rank (= number of forms) of a family. */
export const maxRank = (family: FamilyId): number => FAMILIES[family].forms.length

/** The MIW portrait tier drawn for `family` at `rank` (clamped into range). */
export const portraitTier = (family: FamilyId, rank: number): number => {
  const forms = FAMILIES[family].forms
  return forms[Math.max(0, Math.min(forms.length - 1, Math.floor(rank) - 1))]!
}

const TIER_INDEX: ReadonlyMap<number, { family: FamilyId; rank: number }> = (() => {
  const m = new Map<number, { family: FamilyId; rank: number }>()
  for (const id of FAMILY_ORDER) {
    FAMILIES[id].forms.forEach((tier, i) => m.set(tier, { family: id, rank: i + 1 }))
  }
  return m
})()

/** Reverse lookup: which family / rank a MIW portrait tier belongs to. */
export const familyOfTier = (tier: number): { family: FamilyId; rank: number } | null =>
  TIER_INDEX.get(tier) ?? null

/** Every portrait tier in family order — the codex's full roster (50 entries). */
export const ALL_FORM_TIERS: readonly number[] = FAMILY_ORDER.flatMap((id) => FAMILIES[id].forms)
