// A provider whose SDK never answers (Edge Tracking Prevention, an ad blocker,
// a dead CDN) must not leave the game paused and muted forever: `useAds` puts a
// hard ceiling on every ad await (release playbook, Phase 6 rule 2).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

const never = <T>(): Promise<T> => new Promise<T>(() => {})

const mockProvider = {
  name: 'mock-dead-sdk',
  isReady: ref(true),
  isRewardedReady: ref(true),
  isInterstitialReady: ref(true),
  isAdsBlocked: ref(false),
  init: vi.fn(async () => {}),
  showRewardedAd: vi.fn(() => never<boolean>()),
  showMidgameAd: vi.fn(() => never<void>())
}

vi.mock('@/platforms/resolveAdProvider', () => ({
  resolveAdProvider: () => mockProvider
}))

const importAll = async () => {
  vi.resetModules()
  const ads = await import('@/use/useAds')
  const gate = await import('@/use/useGamePause')
  return { ads, gate }
}

describe('useAds — hard ceiling on a provider that never settles', () => {
  afterEach(() => { vi.useRealTimers() })

  it('rewarded: gives up at the ceiling with NO grant and drops the pause gate', async () => {
    vi.useFakeTimers()
    const { ads, gate } = await importAll()
    const p = ads.showRewardedAd()
    expect(gate.isAdShowing.value).toBe(true)
    await vi.advanceTimersByTimeAsync(ads.REWARDED_CEILING_MS - 1)
    expect(gate.isAdShowing.value).toBe(true) // a long honest ad is left alone
    await vi.advanceTimersByTimeAsync(2)
    await expect(p).resolves.toBe(false)
    expect(gate.isAdShowing.value).toBe(false)
    expect(gate.isGamePaused.value).toBe(false)
  })

  it('interstitial: resolves at the ceiling and drops the pause gate', async () => {
    vi.useFakeTimers()
    const { ads, gate } = await importAll()
    let done = false
    void ads.showMidgameAd().then(() => { done = true })
    await vi.advanceTimersByTimeAsync(ads.INTERSTITIAL_CEILING_MS + 500)
    expect(done).toBe(true)
    expect(gate.isAdShowing.value).toBe(false)
  })
})
