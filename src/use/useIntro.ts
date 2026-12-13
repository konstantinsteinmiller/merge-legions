/**
 * Roadmap #intro — the ~11 s story intro in front of a first-time player's
 * first shop (lore → merge → line strategy → the threat), behind
 * `VITE_APP_INTRO_ENABLED=true`.
 *
 *   flag off ............... the game starts straight into the shop + lessons
 *   flag on, veteran ....... same (the intro is for first-timers; Options can replay it)
 *   flag on, first-timer ... the window has focus → the intro plays at once;
 *                            no focus → a Rune Forge "Start" button, the intro on press
 *
 * While it is up (`isIntroActive`) it holds an app pause (the sim, the lessons
 * and the reveals wait), the portal gameplay bracket stays closed
 * (`usePortalGameplay`) and the first-load interstitial waits for its end
 * (`useFirstLoadInterstitial`). No ad of any kind runs inside it.
 *
 * Persistence: `legion_intro` = true in `merge-legions_state` once it has
 * played to the end or been skipped.
 */
import { computed, ref, watch } from 'vue'
import { getState, setState } from '@/use/useEpicState'
import { hydrateState } from '@/use/useSaveStatus'
import { acquireAppPause } from '@/use/useGamePause'
import { LEGION_INTRO_KEY, LEGION_PROFILE_KEY, LEGION_RUN_KEY } from '@/keys'

export const INTRO_ENABLED = import.meta.env.VITE_APP_INTRO_ENABLED === 'true'

/** Longest the decision waits for the cloud read before assuming a stranger. */
export const INTRO_HYDRATE_WAIT_MS = 2500

export type IntroPhase = 'idle' | 'deciding' | 'await-start' | 'playing' | 'done'

export const introPhase = ref<IntroPhase>(INTRO_ENABLED ? 'idle' : 'done')

/** True from the splash's end until the intro is decided against, skipped or finished
 *  (not while the splash is still up: nothing runs behind it anyway). */
export const isIntroActive = computed(() => introPhase.value !== 'idle' && introPhase.value !== 'done')
/** The overlay is on screen (Start button or the story itself). */
export const isIntroShown = computed(() => introPhase.value === 'await-start' || introPhase.value === 'playing')

let releasePause: (() => void) | null = null
const hold = (): void => { if (!releasePause) releasePause = acquireAppPause() }
const release = (): void => { releasePause?.(); releasePause = null }

/** A first-timer: never saw the intro, never finished a run, still in round 1 of the first. */
export const isIntroCandidate = (): boolean => {
  if (getState<boolean>(LEGION_INTRO_KEY, false) === true) return false
  const profile = getState<{ runsFinished?: number; runsStarted?: number } | null>(LEGION_PROFILE_KEY, null)
  if ((profile?.runsFinished ?? 0) > 0 || (profile?.runsStarted ?? 0) > 1) return false
  const run = getState<{ round?: number; history?: unknown[] } | null>(LEGION_RUN_KEY, null)
  if (run && ((run.round ?? 1) > 1 || (run.history?.length ?? 0) > 0)) return false
  return true
}

const hasFocus = (): boolean => {
  try { return typeof document !== 'undefined' && document.hasFocus() } catch { return false }
}

const waitForHydrate = (): Promise<void> => new Promise((done) => {
  if (hydrateState.value !== 'pending') return done()
  const timer = setTimeout(() => { stop(); done() }, INTRO_HYDRATE_WAIT_MS)
  const stop = watch(hydrateState, (s) => {
    if (s === 'pending') return
    clearTimeout(timer); stop(); done()
  })
})

/**
 * Decide once the splash is gone: play, offer Start, or step aside. The hold
 * goes up at once so nothing runs behind the decision.
 */
export const startIntroFlow = async (): Promise<void> => {
  if (introPhase.value !== 'idle') return
  introPhase.value = 'deciding'
  hold()
  await waitForHydrate()
  if (!isIntroCandidate()) {
    introPhase.value = 'done'
    release()
    return
  }
  introPhase.value = hasFocus() ? 'playing' : 'await-start'
}

/** The Start button (or any press on the waiting overlay). */
export const beginIntro = (): void => {
  if (introPhase.value === 'await-start') introPhase.value = 'playing'
}

/** Played to the end or skipped: remembered, and the game takes over. */
export const finishIntro = (): void => {
  if (introPhase.value === 'done') return
  setState(LEGION_INTRO_KEY, true)
  introPhase.value = 'done'
  release()
}

/** Options → "Watch intro": plays it again over the current screen. */
export const replayIntro = (): void => {
  if (!INTRO_ENABLED || isIntroShown.value) return
  hold()
  introPhase.value = 'playing'
}

/** Test-only reset. */
export const __resetIntro = (): void => {
  release()
  introPhase.value = INTRO_ENABLED ? 'idle' : 'done'
}
