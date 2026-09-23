/**
 * Shared, read-mostly drag state for the Merge Legions scene.
 *
 * WRITTEN only by the scene's drag pipeline (`useLegionDrag.ts`, scene-ui);
 * READ by the arena (to light up line slots), the lesson layer (to stay quiet
 * while the player's finger is busy) and the shop bar (to morph into the sell
 * zone). A leaf module: no imports beyond Vue and types.
 *
 * Drop keys are the same strings the DOM carries in `data-drop` / `data-drag-src`:
 *   `bench-<i>` · `line-<i>` · `shop-<i>` (a shop offer card) · `sell` (the shop area)
 */
import { ref } from 'vue'
import type { UnitRef, RelicId } from '@/game/legion/types'

export type DropIntent = 'merge' | 'place' | 'swap' | 'move' | 'sell' | 'buy' | 'pact' | 'invalid'

/** A drag is in progress. */
export const dragActive = ref(false)
/** What is being dragged: an owned/offered unit, or a shop relic (Soul Pact). */
export const dragUnit = ref<UnitRef | null>(null)
export const dragRelic = ref<RelicId | null>(null)
/** Drop key the drag started from (`bench-2`, `line-0`, `shop-1`). */
export const dragFrom = ref<string | null>(null)
/** Drop key currently under the pointer, and what releasing there would do. */
export const hoverDrop = ref<string | null>(null)
export const hoverIntent = ref<DropIntent | null>(null)
/** Epoch ms of the last pointer interaction anywhere in the scene — lessons
 *  wait for a short idle before they beckon, so they never talk over a hand. */
export const lastInteractionAt = ref(0)

export const noteInteraction = (): void => { lastInteractionAt.value = Date.now() }

export const resetDragState = (): void => {
  dragActive.value = false
  dragUnit.value = null
  dragRelic.value = null
  dragFrom.value = null
  hoverDrop.value = null
  hoverIntent.value = null
}
