import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The between-runs interstitial (playbook Phase 6, rules 2 + 3):
 *
 *   • never at the end of the FIRST run (the FTUE is ad-free);
 *   • only when the shared pacing clock says one is due, and the ad is
 *     charged to that clock BEFORE the request;
 *   • it waits for an ad some OTHER placement still has in flight;
 *   • every await is capped — ≈6 s when the ad never opened, ≈60 s when it
 *     opened and never finished — so the run-end screen ALWAYS appears.
 */

vi.mock('@/game/legion/tuning', () => ({ tunePower: () => 1 }))

const ads = vi.hoisted(() => ({
  showMidgameAd: vi.fn(async () => {}),
  due: true,
  order: [] as string[]
}))
vi.mock('@/use/useAds', () => ({ adProviderName: 'noop', showRewardedAd: async () => false, showMidgameAd: ads.showMidgameAd }))
vi.mock('@/use/useBreakInterstitial', () => ({
  isBreakAdDue: () => ads.due,
  noteExternalInterstitial: vi.fn(() => { ads.order.push('clock') }),
  tickBreakInterstitial: vi.fn()
}))
vi.mock('@/use/useLeaderboard', () => ({ leaderboardEnabled: false, reportRun: vi.fn() }))
vi.mock('@/platforms/leaderboard', () => ({ submitBestScore: vi.fn() }))

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
  ads.showMidgameAd.mockReset()
  ads.showMidgameAd.mockImplementation(async () => { ads.order.push('ad') })
  ads.due = true
  ads.order = []
})
afterEach(() => { vi.useRealTimers() })

const load = async () => {
  const meta = await import('@/use/useLegionMeta')
  const pause = await import('@/use/useGamePause')
  return { meta, pause }
}

describe('eligibility + pacing', () => {
  it('skips the first run entirely — no request at all', async () => {
    const { meta } = await load()
    expect(await meta.playRunEndInterstitial(1)).toBe('skipped')
    expect(ads.showMidgameAd).not.toHaveBeenCalled()
  })

  it('plays between later runs and charges the shared clock first', async () => {
    const { meta } = await load()
    expect(await meta.playRunEndInterstitial(2)).toBe('played')
    expect(ads.showMidgameAd).toHaveBeenCalledTimes(1)
    expect(ads.order).toEqual(['clock', 'ad'])
  })

  it('respects the pacing gap (nothing when the clock is not due)', async () => {
    ads.due = false
    const { meta } = await load()
    expect(await meta.playRunEndInterstitial(4)).toBe('skipped')
    expect(ads.showMidgameAd).not.toHaveBeenCalled()
  })
})

describe('capped awaits', () => {
  it('an ad that never opens and never answers is abandoned at ~6 s', async () => {
    vi.useFakeTimers()
    ads.showMidgameAd.mockImplementation(() => new Promise<void>(() => {}))
    const { meta } = await load()
    let settled: string | null = null
    void meta.playRunEndInterstitial(3).then((r) => { settled = r })
    await vi.advanceTimersByTimeAsync(5_900)
    expect(settled).toBeNull()
    await vi.advanceTimersByTimeAsync(200)
    expect(settled).toBe('capped')
  })

  it('an ad that OPENED gets the long cap, not the short one', async () => {
    vi.useFakeTimers()
    const { meta, pause } = await load()
    ads.showMidgameAd.mockImplementation(() => {
      // The portal's pause callback is the open edge.
      setTimeout(() => { pause.pauseGame() }, 1_500)
      return new Promise<void>(() => {})
    })
    let settled: string | null = null
    void meta.playRunEndInterstitial(3).then((r) => { settled = r })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(settled).toBeNull()
    await vi.advanceTimersByTimeAsync(50_100)
    expect(settled).toBe('capped')
    pause.resumeGame()
  })

  it('a real ad that finishes resolves as played, however long it runs', async () => {
    vi.useFakeTimers()
    const { meta, pause } = await load()
    ads.showMidgameAd.mockImplementation(() => new Promise<void>((resolve) => {
      setTimeout(() => pause.pauseGame(), 800)
      setTimeout(() => { pause.resumeGame(); resolve() }, 31_000)
    }))
    let settled: string | null = null
    void meta.playRunEndInterstitial(2).then((r) => { settled = r })
    await vi.advanceTimersByTimeAsync(31_100)
    expect(settled).toBe('played')
  })

  it('waits for an ad ANOTHER placement has in flight before its own request', async () => {
    vi.useFakeTimers()
    const { meta, pause } = await load()
    pause.isAdShowing.value = true
    setTimeout(() => { pause.isAdShowing.value = false }, 2_000)
    let settled: string | null = null
    void meta.playRunEndInterstitial(2).then((r) => { settled = r })
    await vi.advanceTimersByTimeAsync(1_000)
    expect(ads.showMidgameAd).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1_500)
    expect(ads.showMidgameAd).toHaveBeenCalledTimes(1)
    expect(settled).toBe('played')
  })

  it('a stuck ad gate from another placement cannot strand the screen', async () => {
    vi.useFakeTimers()
    ads.due = false
    const { meta, pause } = await load()
    pause.isAdShowing.value = true // never drops
    let settled: string | null = null
    void meta.playRunEndInterstitial(2).then((r) => { settled = r })
    await vi.advanceTimersByTimeAsync(6_100)
    expect(settled).toBe('skipped')
    pause.isAdShowing.value = false
  })

  it('awaitAdCapped resolves done as soon as the ad settles', async () => {
    const { meta } = await load()
    await expect(meta.awaitAdCapped(Promise.resolve())).resolves.toBe('done')
    await expect(meta.awaitAdCapped(Promise.reject(new Error('sdk')))).resolves.toBe('done')
  })
})
