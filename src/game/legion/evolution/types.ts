/**
 * Types of the evolution lines (docs/evolution-bible.md). PURE.
 */
import type { FamilyId } from '@/game/legion/families'

/** One stage of a family's line. */
export interface Design {
  /** English display name (localised later — see the bible's migration plan). */
  name: string
  /** The painter's description; becomes the art prompt's subject clause. */
  blurb: string
  /** `(uid) => inner markup of <svg viewBox="0 0 100 100">`, ids prefixed with uid. */
  draw: (uid: string) => string
}

/** Exactly five stages: hatchling → juvenile → warrior → champion → legend. */
export type Stages = readonly [Design, Design, Design, Design, Design]

/** The family's colour invariants (bible §2). */
export interface FamilyPalette {
  /** Local colour of the body. */
  base: string
  /** Lit plane. */
  light: string
  /** Shadow band. */
  shade: string
  /** Darkest rim / family deep colour. */
  deep: string
  /** Eyes / emissive core. */
  glow: string
  /** The one contrasting accent (rock, sapphire, brass, pearl…). */
  accent: string
}

export interface Lineage {
  family: FamilyId
  /** One-line concept. */
  concept: string
  /** Body core shape (invariant across all five stages). */
  core: string
  /** Eye style (invariant). */
  eyes: string
  /** Signature feature and how it escalates 1 → 5. */
  signature: string
  palette: FamilyPalette
  /** `reference` = final code drawings; `placeholder` = to be redrawn by a family agent. */
  quality: 'reference' | 'placeholder'
  stages: Stages
}

export const STAGE_NAMES = ['Hatchling', 'Juvenile', 'Warrior', 'Champion', 'Legend'] as const
