import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { computed } from 'vue'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en'
import { playRound } from './helpers'

/**
 * The global rank lives in the HUD, not behind a button:
 *   • the rank chip sits in the HUD's right cluster, BEFORE the league badge,
 *     once the `leaderboard` feature is revealed — and not a moment earlier;
 *   • it arrives with the reveal pop and stops glowing once a placing has been
 *     on screen (there is nothing to tap);
 *   • the meta corner stack has no leaderboard button and mounts no board modal.
 */

vi.mock('@/game/legion/tuning', () => ({ tunePower: () => 1 }))
vi.mock('@/use/useLeaderboard', () => ({
  leaderboardEnabled: true,
  reportRun: vi.fn(async () => {}),
  ensureBoard: vi.fn(async () => {}),
  setSdkNameSource: vi.fn(),
  leaderboard: computed(() => null),
  playerTotal: computed(() => 2345),
  leaderboardFailed: computed(() => false),
  leaderboardPending: computed(() => false),
  rankFor: (score: number) => (score > 0 ? 1130 : 0),
  leaderboardListEnabled: false,
  openLeaderboard: vi.fn()
}))
vi.mock('@/platforms/leaderboard', () => ({ submitBestScore: vi.fn() }))
vi.mock('@/use/useReward', async () => {
  const { computed: c } = await import('vue')
  const api = { buffsCostCoins: false, rewardAvailable: c(() => true), canRedeem: () => true, redeem: vi.fn(async () => true) }
  return { formatCost: (n: number) => String(n), useReward: () => api, default: () => api }
})
vi.mock('@/use/useAds', () => ({ adProviderName: 'noop', showRewardedAd: vi.fn(async () => false), showMidgameAd: vi.fn(async () => {}) }))
vi.mock('@/use/useBreakInterstitial', () => ({
  isBreakAdDue: () => false,
  noteExternalInterstitial: vi.fn(),
  tickBreakInterstitial: vi.fn()
}))
vi.mock('@/use/useSound', () => ({ default: () => ({ playSound: vi.fn(), playLoop: vi.fn(), playRandomVariant: vi.fn() }) }))
vi.mock('@/use/useCoinExplosion', () => ({ spawnCoinExplosion: vi.fn() }))

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })
const opts = { global: { plugins: [i18n] }, attachTo: document.body }

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
  document.body.innerHTML = ''
  if (!window.requestAnimationFrame) {
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 16)) as never
    window.cancelAnimationFrame = ((id: number) => clearTimeout(id)) as never
  }
})
afterEach(() => { vi.useRealTimers() })

/** The real run + reveal state, with one round won (so there is a best to rank). */
const wonOnce = async () => {
  const run = await import('@/use/useLegionRun')
  const reveal = await import('@/use/useFeatureReveal')
  const api = run.default()
  await Promise.resolve()
  await playRound(api, 'win')
  const { rankedTrophies } = await import('@/use/useLegionMeta')
  expect(rankedTrophies.value).toBeGreaterThan(0)
  return { api, reveal }
}

describe('the HUD rank chip', () => {
  it('is not in the HUD until the leaderboard feature is revealed', async () => {
    await wonOnce()
    const { default: LegionHud } = await import('@/components/legion/LegionHud.vue')
    const w = mount(LegionHud, { ...opts, props: { stacked: true } })
    await flushPromises()
    expect(w.find('.hud-rank').exists()).toBe(false)
    expect(w.find('.rank-badge').exists()).toBe(false)
    w.unmount()
  // Cold import of the HUD + meta graph: headroom inside a loaded parallel run.
  }, 60_000)

  it('shows the placing beside the league badge once revealed, then stops glowing', async () => {
    const { reveal } = await wonOnce()
    reveal.revealFeature('league')
    reveal.revealFeature('leaderboard')
    vi.useFakeTimers()
    const { default: LegionHud } = await import('@/components/legion/LegionHud.vue')
    const w = mount(LegionHud, { ...opts, props: { stacked: true } })
    await flushPromises()

    const slot = w.find('.hud-rank')
    expect(slot.exists()).toBe(true)
    expect(slot.find('.rank-badge--chip .rank-badge__rank').text()).toBe('#1,130')
    expect(slot.find('.rank-badge__of').text()).toBe('of 2,345')
    // Right cluster order: rank · league · gold …
    const right = w.find('.hud-right').element
    const kids = [...right.children]
    expect(kids.indexOf(slot.element)).toBeLessThan(kids.findIndex((el) => el.classList.contains('hud-league')))

    // Fresh: the reveal pop, until a placing has been on screen for a moment.
    expect(slot.classes()).toContain('reveal-pop')
    await vi.advanceTimersByTimeAsync(4000)
    expect(reveal.featureFresh('leaderboard')).toBe(false)
    expect(w.find('.hud-rank').classes()).not.toContain('reveal-pop')
    w.unmount()
  })
})

describe('the meta corner stack', () => {
  it('has no leaderboard button, even with the feature revealed', async () => {
    const { reveal } = await wonOnce()
    for (const f of ['codex', 'achievements', 'battlePass', 'dailyRewards', 'leaderboard'] as const) reveal.revealFeature(f)
    const { default: MetaButtons } = await import('@/components/legion/meta/MetaButtons.vue')
    const w = mount(MetaButtons, opts)
    await flushPromises()
    expect(w.findAll('.meta-btn').length).toBeGreaterThan(0)
    expect(w.find('.meta-btn--leaderboard').exists()).toBe(false)
    expect(w.findAll('.meta-btn').map((b) => b.attributes('aria-label'))).not.toContain('Leaderboard')
    w.unmount()
  })
})
