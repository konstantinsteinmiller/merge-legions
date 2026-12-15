/**
 * Roadmap #intro — the story intro, behind `VITE_APP_INTRO_ENABLED=true`.
 *
 * Onboarding report §3 (2026-12-14): the ~11 s intro used to stand in front of
 * a first-timer's first shop, and 38 % of them left before their first battle.
 * The first run now opens on a show-off fight (`SHOW_OFF_LINE` in run.ts), and the
 * story arrives as a reward: when round 3's shop opens — after two wins, just
 * before the corrupted Stone legion — the `story` cut plays the LORE and THREAT
 * beats (~5 s; the merge and line beats were already learned by playing).
 *
 *   boot ................... never an intro: the splash's end only waits (capped)
 *                            for the cloud read, so a returning player's save can
 *                            land before anything runs
 *   first run, round 3 ..... the `story` cut, once (a veteran never sees it)
 *   Options → Watch intro .. the whole intro (`full`), any time
 *
 * While it is up (`isIntroActive`) it holds an app pause (the sim, the lessons
 * and the reveals wait), the portal gameplay bracket stays closed
 * (`usePortalGameplay`) and the first-load interstitial waits for its end
 * (`useFirstLoadInterstitial`). No ad of any kind runs inside it.
 *
 * Analytics (`introStart` / `introSkip` / `introEnd` on the legion bus): when it
 * starts, how a skip was asked for (the painted button or Space / Esc), and
 * whether it was watched to the end or skipped.
 *
 * Persistence: `legion_intro` = true in `merge-legions_state` once it has
 * played to the end or been skipped.
 */
import { computed, ref, watch } from 'vue'
import { getState, setState } from '@/use/useEpicState'
import { hydrateState } from '@/use/useSaveStatus'
import { acquireAppPause } from '@/use/useGamePause'
import { emitLegionEvent, onLegionEvent } from '@/game/legion/events'
import { LEGION_INTRO_KEY, LEGION_PROFILE_KEY } from '@/keys'

export const INTRO_ENABLED = import.meta.env.VITE_APP_INTRO_ENABLED === 'true'

/** Longest the boot waits for the cloud read before letting the game run. */
export const INTRO_HYDRATE_WAIT_MS = 2500
/** The first run's round whose shop the story plays in front of (after two wins). */
export const STORY_ROUND = 3

export type IntroPhase = 'idle' | 'deciding' | 'await-start' | 'playing' | 'done'
/** `story` = lore + threat (the run's own, before round 3) · `full` = every beat (Options). */
export type IntroMode = 'story' | 'full'

export const introPhase = ref<IntroPhase>(INTRO_ENABLED ? 'idle' : 'done')
export const introMode = ref<IntroMode>('full')

/** True from the splash's end until the boot decision, and while the intro is up. */
export const isIntroActive = computed(() => introPhase.value !== 'idle' && introPhase.value !== 'done')
/** The overlay is on screen (Start button or the story itself). */
export const isIntroShown = computed(() => introPhase.value === 'await-start' || introPhase.value === 'playing')

let releasePause: (() => void) | null = null
const hold = (): void => { if (!releasePause) releasePause = acquireAppPause() }
const release = (): void => { releasePause?.(); releasePause = null }

/** Still owed the story: never saw the intro, in the first run (never finished one). */
export const isIntroCandidate = (): boolean => {
  if (getState<boolean>(LEGION_INTRO_KEY, false) === true) return false
  const profile = getState<{ runsFinished?: number; runsStarted?: number } | null>(LEGION_PROFILE_KEY, null)
  return (profile?.runsFinished ?? 0) === 0 && (profile?.runsStarted ?? 0) <= 1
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
 * The splash is gone: hold the game until the cloud read has settled (capped),
 * then let it run. The intro itself never plays here any more (see the header).
 */
export const startIntroFlow = async (): Promise<void> => {
  if (introPhase.value !== 'idle') return
  introPhase.value = 'deciding'
  hold()
  await waitForHydrate()
  if (introPhase.value === 'deciding') introPhase.value = 'done'
  if (introPhase.value === 'done') release()
}

const play = (mode: IntroMode): void => {
  hold()
  introMode.value = mode
  introPhase.value = 'playing'
  emitLegionEvent({ type: 'introStart', mode: mode === 'story' ? 'story' : 'replay' })
}

/** The first run reached round 3's shop: the story, once, for a player still owed it. */
export const maybePlayStory = (round: number): boolean => {
  if (!INTRO_ENABLED || round !== STORY_ROUND || introPhase.value !== 'done' || !isIntroCandidate()) return false
  play('story')
  return true
}

/** Plays the story when its moment comes (installed once by the scene). */
export const installIntroTriggers = (): (() => void) =>
  onLegionEvent((e) => { if (e.type === 'shopOpen') maybePlayStory(e.round) })

/** The Start button (or any press on the waiting overlay). */
export const beginIntro = (): void => {
  if (introPhase.value === 'await-start') introPhase.value = 'playing'
}

/** A skip was asked for (the overlay then fades and calls `finishIntro('skipped')`). */
export const noteIntroSkip = (via: 'button' | 'key'): void => {
  if (isIntroShown.value) emitLegionEvent({ type: 'introSkip', via })
}

/** Played to the end or skipped: remembered, and the game takes over. */
export const finishIntro = (how: 'done' | 'skipped' = 'done'): void => {
  if (introPhase.value === 'done') return
  const shown = isIntroShown.value
  setState(LEGION_INTRO_KEY, true)
  introPhase.value = 'done'
  release()
  if (shown) emitLegionEvent({ type: 'introEnd', how })
}

/** Options → "Watch intro": plays all of it again over the current screen. */
export const replayIntro = (): void => {
  if (!INTRO_ENABLED || isIntroShown.value) return
  play('full')
}

/** Test-only reset. */
export const __resetIntro = (): void => {
  release()
  introMode.value = 'full'
  introPhase.value = INTRO_ENABLED ? 'idle' : 'done'
}
