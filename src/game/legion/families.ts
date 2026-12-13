/**
 * The eight elemental families of Merge Legions (GDD.md §3).
 *
 * Every family is ONE Rune Forge evolution line of ten forms (roadmap #6,
 * 2026-12-13): the same creature growing up, rank 1 a baby, rank 10 a titan.
 * A merge of two identical units (same family, same rank) climbs to the
 * family's NEXT FORM. `forms[rank - 1]` is the portrait id drawn for that rank
 * (`public/images/units/fighter-<id>.webp`): family k of FAMILY_LINE_ORDER owns
 * ids 101 + 10k … 110 + 10k. The 50 Merge Idle War portraits the families wore
 * before (ids 1–50) are archived in `src/assets/old-units/`; LEGACY_FORMS maps
 * an old id to its family and rank so saved codex discoveries carry over.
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
  /** Portrait id per rank: `forms[0]` is rank 1. Length = max rank. */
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

/** Ranks per family line. */
export const LINE_LENGTH = 10

/** The order the families' portrait id blocks are numbered in (ember 101–110 …). */
export const FAMILY_LINE_ORDER: readonly FamilyId[] = ['ember', 'frost', 'stone', 'tide', 'sky', 'wild', 'curio', 'void']

/** The Merge Idle War portrait ids each family wore before the Rune Forge lines
 *  (rank order). Only for migrating saved codex discoveries. */
export const LEGACY_FORMS: Readonly<Record<FamilyId, readonly number[]>> = {
  ember: [1, 10, 11, 40, 46],
  frost: [2, 4, 41, 44, 42],
  stone: [3, 6, 21, 23, 31, 17, 32],
  tide: [5, 35, 22, 15, 26, 28],
  sky: [9, 12, 16, 14, 20],
  wild: [13, 18, 27, 29, 24, 45],
  curio: [34, 37, 38, 39, 33, 36, 25, 30],
  void: [7, 8, 19, 43, 47, 48, 49, 50]
}

export const FAMILIES: Readonly<Record<FamilyId, FamilyDef>> = {
  ember: { id: 'ember', forms: [101, 102, 103, 104, 105, 106, 107, 108, 109, 110], role: 'bruiser', ranged: false, element: 'fire', color: '#ff6a1f', colorDeep: '#8a2a05' },
  frost: { id: 'frost', forms: [111, 112, 113, 114, 115, 116, 117, 118, 119, 120], role: 'controller', ranged: true, element: 'ice', color: '#8fd3ff', colorDeep: '#1f5a8a' },
  stone: { id: 'stone', forms: [121, 122, 123, 124, 125, 126, 127, 128, 129, 130], role: 'tank', ranged: false, element: 'stone', color: '#c8a97e', colorDeep: '#5c4a38' },
  tide: { id: 'tide', forms: [131, 132, 133, 134, 135, 136, 137, 138, 139, 140], role: 'healer', ranged: true, element: 'water', color: '#2fa8f0', colorDeep: '#0c3f6a' },
  sky: { id: 'sky', forms: [141, 142, 143, 144, 145, 146, 147, 148, 149, 150], role: 'striker', ranged: true, element: 'wind', color: '#ffcf2e', colorDeep: '#8a5a05' },
  wild: { id: 'wild', forms: [151, 152, 153, 154, 155, 156, 157, 158, 159, 160], role: 'skirmisher', ranged: false, element: 'stone', color: '#7fd66a', colorDeep: '#1f5a1a' },
  curio: { id: 'curio', forms: [161, 162, 163, 164, 165, 166, 167, 168, 169, 170], role: 'caster', ranged: true, element: 'cosmic', color: '#3fd8c0', colorDeep: '#0c5a50' },
  void: { id: 'void', forms: [171, 172, 173, 174, 175, 176, 177, 178, 179, 180], role: 'artillery', ranged: true, element: 'shadow', color: '#a66cff', colorDeep: '#3a1a6a' }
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

/** The portrait id drawn for `family` at `rank` (clamped into range). */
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

/** Reverse lookup: which family / rank a portrait id belongs to. */
export const familyOfTier = (tier: number): { family: FamilyId; rank: number } | null =>
  TIER_INDEX.get(tier) ?? null

/** Every portrait id in family order — the codex's full roster (80 entries). */
export const ALL_FORM_TIERS: readonly number[] = FAMILY_ORDER.flatMap((id) => FAMILIES[id].forms)

/** A saved portrait id in today's numbering: an old Merge Idle War id (1–50)
 *  becomes the new line's form at the same family and rank; a current id is
 *  returned as is; anything else is null. */
export const migrateTier = (tier: number): number | null => {
  if (TIER_INDEX.has(tier)) return tier
  for (const id of FAMILY_LINE_ORDER) {
    const rank = LEGACY_FORMS[id].indexOf(tier)
    if (rank >= 0) return FAMILIES[id].forms[rank]!
  }
  return null
}
