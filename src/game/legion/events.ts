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
import type { UnitRef, UnitLoc, RelicId, BattleOutcome, OpponentSource, FeatureId, LessonId } from '@/game/legion/types'

export type LegionEvent =
  | { type: 'runStart'; runIndex: number; resumed: boolean }
  | { type: 'shopOpen'; round: number }
  | { type: 'buy'; unit: UnitRef; to: UnitLoc; offerIndex: number }
  | { type: 'buyBlocked'; reason: 'gold' | 'full' }
  | { type: 'merge'; result: UnitRef; at: UnitLoc; discovered: boolean }
  | { type: 'move'; from: UnitLoc; to: UnitLoc; swapped: boolean }
  | { type: 'place'; unit: UnitRef; to: UnitLoc } // bench → line
  | { type: 'sell'; unit: UnitRef; gold: number }
  | { type: 'reroll'; paidWith: 'gold' | 'ad' }
  | { type: 'freeze'; offerIndex: number; frozen: boolean }
  | { type: 'relicBuy'; relic: RelicId }
  | { type: 'soulPact'; copied: UnitRef; replaced: UnitRef }
  | { type: 'traitActive'; family: string; level: 2 | 4 }
  | { type: 'fight'; round: number; opponent: OpponentSource }
  | { type: 'battleSpeed'; speed: 1 | 2 }
  | { type: 'meteorCast' }
  | { type: 'battleEnd'; round: number; outcome: BattleOutcome; boss: boolean }
  | { type: 'lifeLost'; lives: number }
  | { type: 'lossForgiven' }
  | { type: 'relicReward'; relic: RelicId }
  | { type: 'recapClosed'; round: number }
  | { type: 'runEnd'; crowned: boolean; wins: number; rounds: number }
  | { type: 'discover'; tier: number }
  | { type: 'featureRevealed'; feature: FeatureId }
  | { type: 'lessonDone'; lesson: LessonId }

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
