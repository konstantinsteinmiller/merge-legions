import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * #intro — who sees the story, and what it holds while it is up.
 *
 *   flag off → never shown; flag on → first-timers only; with focus it plays at
 *   once, without focus it waits behind Start; it holds an app pause (sim,
 *   lessons) until skipped or finished, then remembers it was seen.
 */

const load = async (enabled: boolean, focus = true) => {
  vi.resetModules()
  vi.stubEnv('VITE_APP_INTRO_ENABLED', enabled ? 'true' : 'false')
  window.localStorage.clear()
  vi.spyOn(document, 'hasFocus').mockReturnValue(focus)
  const state = await import('@/use/useEpicState')
  state.__resetEpicState()
  const keys = await import('@/keys')
  const pause = await import('@/use/useGamePause')
  const intro = await import('@/use/useIntro')
  intro.__resetIntro()
  return { state, keys, pause, intro }
}

/** Runs the flow past the capped cloud-read wait. */
const decide = async (intro: typeof import('@/use/useIntro')): Promise<void> => {
  const p = intro.startIntroFlow()
  await vi.advanceTimersByTimeAsync(intro.INTRO_HYDRATE_WAIT_MS + 10)
  await p
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('intro flag', () => {
  it('off: the game starts straight in — nothing active, nothing held', async () => {
    const { intro, pause } = await load(false)
    expect(intro.isIntroActive.value).toBe(false)
    await intro.startIntroFlow()
    expect(intro.introPhase.value).toBe('done')
    expect(pause.isGamePaused.value).toBe(false)
  })
})

describe('first-timer with the flag on', () => {
  it('window has focus: the story plays at once and holds the game', async () => {
    const { intro, pause } = await load(true, true)
    expect(intro.isIntroActive.value).toBe(false) // the splash is still up
    const p = intro.startIntroFlow()
    expect(intro.isIntroActive.value).toBe(true) // held from the first moment of the decision
    await vi.advanceTimersByTimeAsync(intro.INTRO_HYDRATE_WAIT_MS + 10)
    await p
    expect(intro.introPhase.value).toBe('playing')
    expect(pause.isGamePaused.value).toBe(true)
  })

  it('no focus: waits behind Start, and Start plays it', async () => {
    const { intro } = await load(true, false)
    await decide(intro)
    expect(intro.introPhase.value).toBe('await-start')
    expect(intro.isIntroShown.value).toBe(true)
    intro.beginIntro()
    expect(intro.introPhase.value).toBe('playing')
  })

  it('finishing (or skipping) releases the hold and is remembered', async () => {
    const { intro, pause, state, keys } = await load(true, true)
    await decide(intro)
    intro.finishIntro()
    expect(intro.introPhase.value).toBe('done')
    expect(pause.isGamePaused.value).toBe(false)
    expect(state.getState(keys.LEGION_INTRO_KEY)).toBe(true)
  })
})

describe('veterans skip it', () => {
  it('already seen', async () => {
    const { intro, state, keys, pause } = await load(true)
    state.setState(keys.LEGION_INTRO_KEY, true)
    await decide(intro)
    expect(intro.introPhase.value).toBe('done')
    expect(pause.isGamePaused.value).toBe(false)
  })

  it('a finished run', async () => {
    const { intro, state, keys } = await load(true)
    state.setState(keys.LEGION_PROFILE_KEY, { runsFinished: 1, runsStarted: 1 })
    await decide(intro)
    expect(intro.introPhase.value).toBe('done')
  })

  it('a run already past round 1', async () => {
    const { intro, state, keys } = await load(true)
    state.setState(keys.LEGION_RUN_KEY, { round: 3, history: [{}, {}] })
    await decide(intro)
    expect(intro.introPhase.value).toBe('done')
  })

  it('Options can replay it, and it holds the game again', async () => {
    const { intro, state, keys, pause } = await load(true)
    state.setState(keys.LEGION_INTRO_KEY, true)
    await decide(intro)
    intro.replayIntro()
    expect(intro.introPhase.value).toBe('playing')
    expect(pause.isGamePaused.value).toBe(true)
    intro.finishIntro()
    expect(pause.isGamePaused.value).toBe(false)
  })
})
