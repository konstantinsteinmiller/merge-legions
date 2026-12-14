import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * #intro — who sees the story, when, and what it holds while it is up.
 *
 *   flag off → never shown. Boot never plays it (battle-first, onboarding
 *   report §3): the splash's end only waits, capped, for the cloud read. A
 *   first-timer gets the `story` cut when the first run's round-3 shop opens
 *   (after two wins); it holds an app pause (sim, lessons) until skipped or
 *   finished, then remembers it was seen. Options replays the `full` intro.
 *   Every start, skip and end goes out on the legion bus for the analytics.
 */

const seen: { type: string }[] = []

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
  const events = await import('@/game/legion/events')
  seen.length = 0
  events.onLegionEvent((e) => { seen.push(e) })
  intro.__resetIntro()
  return { state, keys, pause, intro, events }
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
  it('boot never plays it: the splash end holds only for the cloud read, then the game runs', async () => {
    const { intro, pause } = await load(true, true)
    expect(intro.isIntroActive.value).toBe(false) // the splash is still up
    const p = intro.startIntroFlow()
    expect(intro.isIntroActive.value).toBe(true) // held while the save may still land
    expect(pause.isGamePaused.value).toBe(true)
    await vi.advanceTimersByTimeAsync(intro.INTRO_HYDRATE_WAIT_MS + 10)
    await p
    expect(intro.introPhase.value).toBe('done')
    expect(pause.isGamePaused.value).toBe(false)
  })

  it('the story plays when round 3\'s shop opens — once, holding the game — and reports start + end', async () => {
    const { intro, pause, state, keys, events } = await load(true, true)
    const off = intro.installIntroTriggers()
    await decide(intro)
    events.emitLegionEvent({ type: 'shopOpen', round: 2 })
    expect(intro.introPhase.value).toBe('done')
    events.emitLegionEvent({ type: 'shopOpen', round: 3 })
    expect(intro.introPhase.value).toBe('playing')
    expect(intro.introMode.value).toBe('story')
    expect(pause.isGamePaused.value).toBe(true)
    intro.finishIntro('done')
    expect(intro.introPhase.value).toBe('done')
    expect(pause.isGamePaused.value).toBe(false)
    expect(state.getState(keys.LEGION_INTRO_KEY)).toBe(true)
    // Seen: a later round 3 (a reload, the next run) never plays it again.
    events.emitLegionEvent({ type: 'shopOpen', round: 3 })
    expect(intro.introPhase.value).toBe('done')
    off()
    expect(seen.filter((e) => e.type.startsWith('intro'))).toEqual([
      { type: 'introStart', mode: 'story' },
      { type: 'introEnd', how: 'done' }
    ])
  })

  it('a skip reports how it was asked for, and ends as skipped', async () => {
    const { intro, events } = await load(true, true)
    await decide(intro)
    expect(intro.maybePlayStory(3)).toBe(true)
    intro.noteIntroSkip('key')
    intro.finishIntro('skipped')
    intro.noteIntroSkip('button') // after the end: nothing more
    expect(seen.filter((e) => e.type.startsWith('intro'))).toEqual([
      { type: 'introStart', mode: 'story' },
      { type: 'introSkip', via: 'key' },
      { type: 'introEnd', how: 'skipped' }
    ])
    void events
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

  it('a veteran never gets the story at round 3', async () => {
    const { intro, state, keys } = await load(true)
    state.setState(keys.LEGION_PROFILE_KEY, { runsFinished: 1, runsStarted: 2 })
    await decide(intro)
    expect(intro.maybePlayStory(3)).toBe(false)
    expect(intro.introPhase.value).toBe('done')
  })

  it('Options can replay it, and it holds the game again', async () => {
    const { intro, state, keys, pause } = await load(true)
    state.setState(keys.LEGION_INTRO_KEY, true)
    await decide(intro)
    intro.replayIntro()
    expect(intro.introPhase.value).toBe('playing')
    expect(intro.introMode.value).toBe('full')
    expect(seen.at(-1)).toEqual({ type: 'introStart', mode: 'replay' })
    expect(pause.isGamePaused.value).toBe(true)
    intro.finishIntro()
    expect(pause.isGamePaused.value).toBe(false)
  })
})
