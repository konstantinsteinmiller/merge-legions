/**
 * Wordless lessons (GDD §9) — the app-wide singleton.
 *
 * Teaches one mechanic at a time, the first time it matters, with no text, no
 * dimming, no hand and no modal: the target breathes, a halo glows, an arc of
 * light draws itself from where a thing is to where it wants to go. The engine
 * (`lessons/engine.ts`) decides what shows; `LessonLayer.vue` draws it.
 *
 * Wiring: `LessonLayer.vue` calls `installLessons()` from its setup — the scene
 * only mounts the layer. Other code may READ `activeLessonId` / `isLessonLearned`
 * (e.g. to hold back a hint of its own while a lesson is up).
 *
 * Quiet rules, all enforced here:
 *   - hides the same frame a drag starts, a discovery reveal / modal / ad / pause
 *     comes up, or the hand touches the scene; comes back after ~0.9 s of idle;
 *   - the basics wait for the first-timer answer: the save layer's cloud read
 *     (`hydrateState`) must have settled — capped at FIRST_TIMER_WAIT_MS so a
 *     dead endpoint can't hold a new player's lesson hostage. The cap fails
 *     OPEN on purpose (unlike difficulty relief): a veteran who sees a card
 *     breathe for a second loses nothing, a stranger who sees nothing loses the
 *     game. If a late cloud answer then shows a veteran, the basics retire.
 *
 * Persistence: `legion_lessons` = LessonId[] in `merge-legions_state` (keys.ts;
 * an object `{ learned }` is read too). Forward-only: hydration unions, and a
 * blob that knows less gets the union written back.
 */
import { computed, shallowRef, watch } from 'vue'
import type { FeatureId, LessonId } from '@/game/legion/types'
import { emitLegionEvent, onLegionEvent } from '@/game/legion/events'
import { LEGION_LESSONS_KEY } from '@/keys'
import { getState, setState, prismState } from '@/use/useEpicState'
import { saveDataVersion, hydrateState } from '@/use/useSaveStatus'
import { dragActive, lastInteractionAt } from '@/use/useLegionDragState'
import { activeReveal } from '@/use/useTierReveal'
import { isAnyModalOpen } from '@/use/useModalState'
import { isAdShowing, isGamePaused } from '@/use/useGamePause'
import { isIntroActive } from '@/use/useIntro'
import { featureVisible } from '@/use/useFeatureReveal'
import { createLessonEngine, type ActiveLesson, type LessonEngine } from '@/use/lessons/engine'
import { hasAnchor } from '@/use/lessons/anchors'
import type { LessonWorld } from '@/use/lessons/world'
import { onBattleEvents } from '@/use/lessons/battleTap'
import { createTraitEffectScanner } from '@/use/lessons/traitEffects'

export type { ActiveLesson } from '@/use/lessons/engine'

/** Longest the basics wait for the cloud read before assuming a stranger. */
export const FIRST_TIMER_WAIT_MS = 2500
const TICK_MS = 250

const readLearned = (): LessonId[] => {
  const raw = getState<unknown>(LEGION_LESSONS_KEY, null)
  const list = Array.isArray(raw) ? raw : (raw && typeof raw === 'object' ? (raw as { learned?: unknown }).learned : null)
  return Array.isArray(list) ? list.filter((x): x is LessonId => typeof x === 'string') : []
}

const writeLearned = (ids: LessonId[]): void => setState(LEGION_LESSONS_KEY, [...ids])

let worldSource: () => LessonWorld | null = () => null
let visibleSource: (f: FeatureId) => boolean = featureVisible
let revealPendingSource: () => boolean = () => false
let installedAt = 0

export const lessonsBlocked = (): boolean =>
  dragActive.value || activeReveal.value !== null || isAnyModalOpen.value || isAdShowing.value || isGamePaused.value || isIntroActive.value

const engine: LessonEngine = createLessonEngine({
  now: () => Date.now(),
  world: () => {
    try { return worldSource() } catch { return null }
  },
  has: (a) => (typeof document === 'undefined' ? false : hasAnchor(a)),
  blocked: lessonsBlocked,
  paused: () => isGamePaused.value,
  lastInteractionAt: () => lastInteractionAt.value,
  featureVisible: (f) => visibleSource(f),
  firstTimerKnown: () =>
    hydrateState.value !== 'pending' || (installedAt > 0 && Date.now() - installedAt >= FIRST_TIMER_WAIT_MS),
  load: readLearned,
  save: writeLearned,
  emit: emitLegionEvent,
  revealPending: () => revealPendingSource()
})

/** The lesson on screen right now (null while hidden). Reactive. */
export const activeLesson = computed<ActiveLesson | null>(() => {
  const a = engine.active.value
  // Belt and braces: hide the same frame a blocker appears, even between ticks.
  if (!a || (!a.forced && lessonsBlocked()) || (a.forced && dragActive.value)) return null
  return a
})
export const activeLessonId = computed<LessonId | null>(() => activeLesson.value?.id ?? null)
export const learnedLessons = computed<ReadonlySet<LessonId>>(() => engine.learned.value)
export const isLessonLearned = (id: LessonId): boolean => engine.learned.value.has(id)

/** Point the engine at the game (the layer passes a `useLegionRun` adapter; the lab a fake). */
export const setLessonWorldSource = (fn: () => LessonWorld | null): void => {
  worldSource = fn
}

// Hydration: union in whatever the save layer brought; write the union back if
// the arriving blob knew less (a completion must never un-happen).
const rehydrate = (): void => {
  const stored = readLearned()
  engine.merge(stored)
  const mine = [...engine.learned.value]
  if (mine.some((id) => !stored.includes(id))) writeLearned(mine)
}
watch(saveDataVersion, rehydrate)
watch(prismState, rehydrate, { deep: false })

const installed = shallowRef(false)
let stopFns: Array<() => void> = []

/**
 * Start the engine (idempotent). Returns an uninstall function — the layer
 * calls it on unmount so a hot-reloaded or re-mounted scene never double-ticks.
 */
export const installLessons = (opts?: {
  world?: () => LessonWorld | null
  /** Which features count as revealed (default: the real reveal store; the lab fakes it). */
  visible?: (f: FeatureId) => boolean
  /** A feature reveal is about to pop (the reveal rules' queue) — lessons wait for it. */
  revealPending?: () => boolean
}): (() => void) => {
  if (opts?.world) worldSource = opts.world
  visibleSource = opts?.visible ?? featureVisible
  revealPendingSource = opts?.revealPending ?? (() => false)
  if (installed.value) return uninstallLessons
  installed.value = true
  installedAt = Date.now()
  const offBus = onLegionEvent((e) => engine.onEvent(e))
  // The trait payoff: the live battle's events → "the Ember trait just burned
  // that enemy" on the bus (once per family per battle), which arms `traitFx-*`.
  const scanner = createTraitEffectScanner()
  const offTap = onBattleEvents((events, entities) => {
    for (const hit of scanner.scan(events, entities)) emitLegionEvent({ type: 'traitEffect', ...hit })
  })
  const timer = setInterval(() => engine.tick(), TICK_MS)
  // A touch hides the lesson at once; the idle timer brings it back.
  const stopTouch = watch(lastInteractionAt, () => engine.interrupt(), { flush: 'sync' })
  const stopBlock = watch([dragActive, activeReveal, isAnyModalOpen, isAdShowing, isGamePaused], () => engine.tick(), { flush: 'sync' })
  stopFns = [offBus, offTap, () => clearInterval(timer), stopTouch, stopBlock]
  engine.tick()
  return uninstallLessons
}

export const uninstallLessons = (): void => {
  for (const f of stopFns) f()
  stopFns = []
  installed.value = false
}

/** Dev lab: show a lesson now regardless of its trigger (null = normal service). */
export const forceLesson = (id: LessonId | null, pending?: { variant?: string; lives?: number }): void => engine.force(id, pending)

/** Run a tick now (the lab after it changes its fake world). */
export const tickLessons = (): void => engine.tick()

/** Dev / QA: forget every learned lesson (persists). */
export const resetLessons = (ids: LessonId[] = []): void => {
  engine.reset(ids)
  writeLearned(ids)
}

/** Test-only handle on the singleton engine. */
export const __lessonEngine = engine

// DEV / QA (dead-code-eliminated from production builds): drive the lessons on
// the real scene — `__lessons.force('traitHint')`, `__lessons.active()`.
if (import.meta.env.DEV && typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__lessons = {
    force: forceLesson,
    reset: resetLessons,
    tick: tickLessons,
    active: () => activeLessonId.value,
    learned: () => [...engine.learned.value],
    pending: (id: LessonId) => engine.pendingOf(id)
  }
}
