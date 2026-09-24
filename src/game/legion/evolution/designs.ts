/**
 * ─── The evolution registry ─────────────────────────────────────────────────
 *
 * Eight families × five stages — the coherent lines designed in
 * `docs/evolution-bible.md`, each drawn in code with the shared kit
 * (`./kit.ts`) until the painted versions land.
 *
 * NOT WIRED INTO GAMEPLAY YET. The game still draws `FAMILIES[f].forms`
 * (the predecessor's 50 portraits). Only the DEV `/units` panel reads this
 * file; the switch is the bible's migration plan.
 *
 * PURE: no Vue, no DOM.
 */
import { FAMILY_ORDER, type FamilyId } from '@/game/legion/families'
import type { Lineage, Stages } from './types'
import { EMBER } from './families/ember'
import { FROST } from './families/frost'
import { STONE_LINE as STONE } from './families/stone'
import { SKY } from './families/sky'
import { VOID } from './families/void'
import { CURIO } from './families/curio'
import { TIDE } from './families/tide'
import { WILD } from './families/wild'

export type { Design, Lineage, Stages } from './types'

/** Every family's line with its invariants (concept, core, eyes, signature, palette). */
export const LINEAGES: Readonly<Record<FamilyId, Lineage>> = {
  ember: EMBER,
  frost: FROST,
  stone: STONE,
  sky: SKY,
  void: VOID,
  curio: CURIO,
  tide: TIDE,
  wild: WILD
}

/** The five designs of each family, stage 1 (hatchling) → 5 (legend). */
export const EVOLUTION: Readonly<Record<FamilyId, Stages>> = Object.fromEntries(
  FAMILY_ORDER.map((id) => [id, LINEAGES[id].stages])
) as Record<FamilyId, Stages>

/** Number of stages every line has (the future max rank). */
export const EVOLUTION_STAGES = 5

/** The drawing of `family` at `stage` (1-based, clamped) for instance `uid`. */
export const drawEvolution = (family: FamilyId, stage: number, uid: string): string => {
  const s = Math.max(1, Math.min(EVOLUTION_STAGES, Math.floor(stage)))
  return EVOLUTION[family][s - 1]!.draw(uid)
}
