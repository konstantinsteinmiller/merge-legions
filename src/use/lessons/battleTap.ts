/**
 * A read-only tap on the live battle's event stream, for the lesson layer.
 *
 * The battle view already drains the sim's events every frame to draw them;
 * it hands each batch here too (one call, nothing if nobody listens), so the
 * trait lessons can see "the Ember trait just burned that enemy" without the
 * arena importing the lesson system or the lesson system importing the arena.
 * A leaf module: types only.
 */
import type { BattleEntity, BattleEvent } from '@/game/legion/types'

type BattleTapFn = (events: readonly BattleEvent[], entities: readonly BattleEntity[]) => void

const subs = new Set<BattleTapFn>()

/** Listen to every drained batch of the live battle; returns the unsubscribe. */
export const onBattleEvents = (fn: BattleTapFn): (() => void) => {
  subs.add(fn)
  return () => { subs.delete(fn) }
}

/** The battle view publishes each drained batch (a no-op without listeners). */
export const publishBattleEvents = (events: readonly BattleEvent[], entities: readonly BattleEntity[]): void => {
  if (!subs.size || !events.length) return
  for (const fn of [...subs]) {
    try {
      fn(events, entities)
    } catch (err) {
      console.warn('[battle-tap] listener failed', err)
    }
  }
}
