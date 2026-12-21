/**
 * The Merge Legions gameplay event bus — a leaf module (imports types only).
 *
 * The run model (`useLegionRun`) and the scene EMIT what the player did or what
 * happened; the lesson layer, the progressive-reveal gate, achievements, the
 * battle pass, stats and SFX hooks SUBSCRIBE. Nobody has to import anybody
 * else's composable to react to "a merge happened", which keeps the dependency
 * graph a tree and every system independently testable.
 *
 * Synchronous, in-order delivery. A throwing listener is isolated (logged, the
 * others still run) — a broken achievement must never break a merge.
 */
import type { UnitRef, UnitLoc, RelicId, BattleOutcome, OpponentSource, FeatureId, LessonId, FamilyId } from '@/game/legion/types'

export type LegionEvent =
  | { type: 'runStart'; runIndex: number; resumed: boolean }
  | { type: 'shopOpen'; round: number }
  /** `via`: the card's Buy button, a tap on the card, or a drag out of the shop (unset: a scripted caller). */
  | { type: 'buy'; unit: UnitRef; to: UnitLoc; offerIndex: number; via?: 'button' | 'tap' | 'drag' }
  | { type: 'buyBlocked'; reason: 'gold' | 'full' }
  | { type: 'merge'; result: UnitRef; at: UnitLoc; discovered: boolean }
  | { type: 'move'; from: UnitLoc; to: UnitLoc; swapped: boolean }
  | { type: 'place'; unit: UnitRef; to: UnitLoc } // bench → line
  | { type: 'sell'; unit: UnitRef; gold: number }
  | { type: 'reroll'; paidWith: 'gold' | 'ad' | 'free' }
  | { type: 'freeze'; offerIndex: number; frozen: boolean }
  | { type: 'relicBuy'; relic: RelicId }
  | { type: 'soulPact'; copied: UnitRef; replaced: UnitRef }
  | { type: 'traitActive'; family: string; level: 2 | 4 | 5 }
  | { type: 'fight'; round: number; opponent: OpponentSource }
  | { type: 'battleSpeed'; speed: 1 | 2 }
  | { type: 'meteorCast' }
  /** `showOff`: the first run's prologue fight — not a round, it earns nothing. */
  | { type: 'battleEnd'; round: number; outcome: BattleOutcome; boss: boolean; showOff?: true }
  | { type: 'lifeLost'; lives: number }
  | { type: 'lossForgiven' }
  | { type: 'relicReward'; relic: RelicId }
  | { type: 'recapClosed'; round: number }
  | { type: 'runEnd'; crowned: boolean; wins: number; rounds: number }
  | { type: 'discover'; tier: number }
  | { type: 'featureRevealed'; feature: FeatureId }
  | { type: 'lessonDone'; lesson: LessonId }
  /** Idea 6 (0.6.1 analysis): a round-1–4 victory screen went on — by its 5 s fill (`auto`) or a tap. */
  | { type: 'recapAuto'; round: number; how: 'auto' | 'tap' }
  /** Idea 7: the boss stepped forward in the rift (first run, round 3), or its countdown showed. */
  | { type: 'bossTease'; round: number; kind: 'step' | 'countdown' }
  /** Idea 8: a fusion silhouette medallion slid out for a parent pair on the line. */
  | { type: 'fusionTease'; fusion: FamilyId; round: number }
  /** A PLAYER-side line trait visibly did its thing in battle (the first burn of
   *  an Ember trait, the Frost slow, the Stone shield, …) — `entity` is the sim
   *  id of the unit it happened to (`[data-entity-id]`). Emitted by the lesson
   *  layer's battle tap (`use/lessons/traitEffects.ts`), at most once per family
   *  per battle. */
  | { type: 'traitEffect'; family: FamilyId; level: 2 | 4 | 5; entity: number }
  /** The story intro started: `story` = the run's own (lore + threat, before round 3), `replay` = Options. */
  | { type: 'introStart'; mode: 'story' | 'replay' }
  /** …and ended: watched to the end, or skipped. */
  | { type: 'introEnd'; how: 'done' | 'skipped' }
  /** How a skip was asked for: the painted Skip button, or Space / Esc. */
  | { type: 'introSkip'; via: 'button' | 'key' }
  /** A meta panel was opened from the corner stack (MetaButtons). */
  | { type: 'metaOpen'; panel: 'codex' | 'achievements' | 'battlePass' | 'dailyRewards' | 'armory' }

type Listener = (e: LegionEvent) => void
const listeners = new Set<Listener>()

/** Subscribe; returns the unsubscribe function. */
export const onLegionEvent = (fn: Listener): (() => void) => {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

export const emitLegionEvent = (e: LegionEvent): void => {
  for (const fn of [...listeners]) {
    try {
      fn(e)
    } catch (err) {
      console.error('[legion-events] listener failed for', e.type, err)
    }
  }
}

/** Test-only. */
export const __clearLegionListeners = (): void => { listeners.clear() }
