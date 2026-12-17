import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { computed } from 'vue'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en'
import { crownRun, ensureLine, playRound, result } from './helpers'

/**
 * Mounted meta components over the REAL run composable:
 *   • MetaButtons / LeagueBadge render NOTHING for a first-time player and
 *     appear (fresh-glowing) only once revealed;
 *   • SecondChanceOffer / AdRerollButton render only when eligible AND a
 *     reward can be redeemed, and grant through the run model;
 *   • RunEndModal takes the modal hold on the `ended` edge, keeps the screen
 *     hidden while the between-runs interstitial plays, then reveals, pays
 *     and starts the next run.
 */

vi.mock('@/game/legion/tuning', () => ({ tunePower: () => 1 }))
vi.mock('@/use/useLeaderboard', () => ({
  leaderboardEnabled: false,
  reportRun: vi.fn(),
  ensureBoard: vi.fn(async () => {}),
  leaderboard: computed(() => null),
  playerTotal: computed(() => 0),
  leaderboardFailed: computed(() => false),
  leaderboardPending: computed(() => false),
  rankFor: () => 0
}))
vi.mock('@/platforms/leaderboard', () => ({ submitBestScore: vi.fn() }))

const reward = vi.hoisted(() => ({ available: true, granted: true, redeem: null as unknown as (c: number) => Promise<boolean> }))
vi.mock('@/use/useReward', async () => {
  const { computed: c } = await import('vue')
  reward.redeem = vi.fn(async () => reward.granted)
  return {
    formatCost: (n: number) => String(n),
    useReward: () => ({ buffsCostCoins: false, rewardAvailable: c(() => reward.available), canRedeem: () => true, redeem: reward.redeem }),
    default: () => ({ buffsCostCoins: false, rewardAvailable: c(() => reward.available), canRedeem: () => true, redeem: reward.redeem })
  }
})

const ad = vi.hoisted(() => ({ resolve: null as null | (() => void), calls: 0, due: true }))
vi.mock('@/use/useAds', () => ({
  adProviderName: 'noop',
  showRewardedAd: async () => false,
  showMidgameAd: () => new Promise<void>((resolve) => { ad.calls++; ad.resolve = resolve })
}))
vi.mock('@/use/useBreakInterstitial', () => ({
  isBreakAdDue: () => ad.due,
  noteExternalInterstitial: vi.fn(),
  tickBreakInterstitial: vi.fn()
}))
// Sounds and the coin-fly VFX want a live audio graph / layout.
vi.mock('@/use/useSound', () => ({ default: () => ({ playSound: vi.fn(), playLoop: vi.fn(), playRandomVariant: vi.fn() }) }))
vi.mock('@/use/useCoinExplosion', () => ({ spawnCoinExplosion: vi.fn() }))

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })
const opts = { global: { plugins: [i18n] }, attachTo: document.body }

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
  document.body.innerHTML = ''
  reward.available = true
  reward.granted = true
  ad.resolve = null
  ad.calls = 0
  ad.due = true
  if (!window.requestAnimationFrame) {
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 16)) as never
    window.cancelAnimationFrame = ((id: number) => clearTimeout(id)) as never
  }
})
afterEach(() => { vi.useRealTimers() })

const core = async () => {
  const run = await import('@/use/useLegionRun')
  const reveal = await import('@/use/useFeatureReveal')
  const api = run.default()
  await Promise.resolve()
  return { api, reveal }
}

describe('MetaButtons + LeagueBadge: earned, never shown up front', () => {
  it('a first-time player sees no meta button and no league badge', async () => {
    await core()
    const { default: MetaButtons } = await import('@/components/legion/meta/MetaButtons.vue')
    const { default: LeagueBadge } = await import('@/components/legion/meta/LeagueBadge.vue')
    const a = mount(MetaButtons, opts)
    const b = mount(LeagueBadge, opts)
    expect(a.findAll('.meta-btn')).toHaveLength(0)
    expect(b.find('[data-lesson="league-badge"]').exists()).toBe(false)
    a.unmount(); b.unmount()
  // The first test pays the cold import of the whole meta component graph
  // (MetaButtons → codex, battle pass, daily rewards, leaderboard): seconds on
  // a loaded machine inside a full parallel run, so it gets headroom the
  // file's other tests don't need.
  }, 60_000)

  it('a revealed feature pops in glowing, and stops glowing on first tap', async () => {
    const { reveal } = await core()
    const { default: MetaButtons } = await import('@/components/legion/meta/MetaButtons.vue')
    // The popups are the late UI bundle: they mount once the loading screen is gone.
    const { markLoaderGone } = await import('@/use/useLoaderGone')
    markLoaderGone()
    const w = mount(MetaButtons, opts)
    reveal.revealFeature('codex')
    await flushPromises()
    const btn = w.find('[data-lesson="codex-btn"]')
    expect(btn.exists()).toBe(true)
    expect(btn.classes()).toContain('reveal-fresh')
    await btn.trigger('click')
    expect(reveal.featureFresh('codex')).toBe(false)
    expect(w.find('[data-lesson="codex-btn"]').classes()).not.toContain('reveal-fresh')
    // The codex opened (FModal teleports to <body>).
    // (an async component: its chunk resolves first)
    await vi.waitFor(async () => { await flushPromises(); expect(document.body.querySelector('.codex')).not.toBeNull() }, { timeout: 20_000 })
    w.unmount()
  }, 30_000)

  it('the league badge shows the trophy count once revealed', async () => {
    const { api, reveal } = await core()
    const { default: LeagueBadge } = await import('@/components/legion/meta/LeagueBadge.vue')
    await playRound(api, 'win')
    reveal.revealFeature('league')
    const w = mount(LeagueBadge, opts)
    await flushPromises()
    expect(w.find('[data-lesson="league-badge"]').exists()).toBe(true)
    expect(w.find('.league-badge__count').text()).toBe(String(api.profile.value.trophies))
    w.unmount()
  })
})

describe('SecondChanceOffer', () => {
  const toLastRecap = async (api: Awaited<ReturnType<typeof core>>['api']) => {
    // Run 1: the first loss is forgiven, boss rounds cost nothing — lose until
    // the recap that leaves 0 hearts, and STAY on that recap.
    let guard = 0
    while (guard++ < 30) {
      ensureLine(api)
      await api.fight()
      api.finishBattle(result('loss'))
      if (api.lives.value === 0) return
      api.closeRecap()
    }
    throw new Error('never reached 0 hearts')
  }

  it('offers +1 heart on the recap that would end the run, and grants it', async () => {
    const { api } = await core()
    const { default: SecondChanceOffer } = await import('@/components/legion/meta/SecondChanceOffer.vue')
    const w = mount(SecondChanceOffer, opts)
    expect(w.find('.second-chance').exists()).toBe(false)
    await toLastRecap(api)
    await flushPromises()
    expect(w.find('.second-chance').exists()).toBe(true)
    await w.find('button').trigger('click')
    await flushPromises()
    expect(reward.redeem).toHaveBeenCalled()
    expect(api.lives.value).toBe(1)
    expect(api.run.value.secondChanceUsed).toBe(true)
    expect(w.emitted('granted')).toBeTruthy()
    w.unmount()
  })

  it('is hidden when no reward can be redeemed (no fill / throttled)', async () => {
    reward.available = false
    const { api } = await core()
    const { default: SecondChanceOffer } = await import('@/components/legion/meta/SecondChanceOffer.vue')
    await toLastRecap(api)
    const w = mount(SecondChanceOffer, opts)
    await flushPromises()
    expect(w.find('.second-chance').exists()).toBe(false)
    w.unmount()
  })

  it('a declined / failed ad grants nothing', async () => {
    reward.granted = false
    const { api } = await core()
    const { default: SecondChanceOffer } = await import('@/components/legion/meta/SecondChanceOffer.vue')
    await toLastRecap(api)
    const w = mount(SecondChanceOffer, opts)
    await flushPromises()
    await w.find('button').trigger('click')
    await flushPromises()
    expect(api.lives.value).toBe(0)
    w.unmount()
  })
})

describe('AdRerollButton', () => {
  it('appears only when reroll is revealed and the shop gold is gone; rerolls for free once', async () => {
    const { api, reveal } = await core()
    const { default: AdRerollButton } = await import('@/components/legion/meta/AdRerollButton.vue')
    const w = mount(AdRerollButton, opts)
    // Spend the round's gold.
    for (let i = 0; i < api.offers.value.length && api.gold.value >= 3; i++) api.buy(i)
    while (api.gold.value > 0 && api.reroll()) { /* spend the rest on rerolls */ }
    expect(api.gold.value).toBe(0)
    await flushPromises()
    expect(w.find('.ad-reroll').exists()).toBe(false) // not revealed yet
    reveal.revealFeature('reroll')
    await flushPromises()
    expect(w.find('.ad-reroll').exists()).toBe(true)
    const rolls = api.run.value.shop.rerolls
    await w.find('button').trigger('click')
    await flushPromises()
    expect(api.run.value.shop.rerolls).toBe(rolls + 1)
    expect(api.run.value.shop.adRerollUsed).toBe(true)
    expect(w.find('.ad-reroll').exists()).toBe(false) // once per shop
    w.unmount()
  })
})

describe('RunEndModal', () => {
  it('first run: no interstitial; holds gameplay from the ended edge, pays, starts the next run', async () => {
    const { api } = await core()
    const modal = await import('@/use/useModalState')
    const { default: RunEndModal } = await import('@/components/legion/meta/RunEndModal.vue')
    const { default: useEpicConfig } = await import('@/use/useEpicConfig')
    const w = mount(RunEndModal, opts)
    expect(document.body.querySelector('.run-end')).toBeNull()
    await crownRun(api)
    await flushPromises()
    expect(modal.isAnyModalOpen.value).toBe(true) // sim frozen + gameplayStop
    expect(ad.calls).toBe(0) // FTUE is ad-free
    await new Promise((r) => setTimeout(r, 1500))
    await flushPromises()
    expect(document.body.querySelector('.run-end')).not.toBeNull()
    const claim = document.body.querySelector('.re-btn--claim') as HTMLButtonElement
    expect(claim).not.toBeNull()
    claim.click()
    await flushPromises()
    expect(useEpicConfig().coins.value).toBeGreaterThan(0)
    const next = document.body.querySelector('.re-btn--next') as HTMLButtonElement
    expect(next).not.toBeNull()
    next.click()
    await flushPromises()
    expect(api.phase.value).toBe('shop')
    expect(api.run.value.runIndex).toBe(2)
    expect(modal.isAnyModalOpen.value).toBe(false) // gameplay resumes once
    w.unmount()
  })

  it('no dead end: "Next run" and the unlock cards stand there before any claim; Next pays the plain chest', async () => {
    const { api } = await core()
    const { default: RunEndModal } = await import('@/components/legion/meta/RunEndModal.vue')
    const { default: useEpicConfig } = await import('@/use/useEpicConfig')
    const w = mount(RunEndModal, opts)
    await crownRun(api)
    await new Promise((r) => setTimeout(r, 1500))
    await flushPromises()
    expect(document.body.querySelector('.re-btn--claim')).not.toBeNull() // unclaimed
    // a crowned first run unlocks something: its cards are already there
    expect(document.body.querySelectorAll('.re-card').length + document.body.querySelectorAll('.re-teaser').length).toBeGreaterThan(0)
    const next = document.body.querySelector('.re-btn--next') as HTMLButtonElement
    expect(next).not.toBeNull()
    const before = useEpicConfig().coins.value
    next.click()
    await flushPromises()
    expect(useEpicConfig().coins.value).toBeGreaterThan(before)
    expect(api.run.value.runIndex).toBe(2)
    expect(api.phase.value).toBe('shop')
    w.unmount()
  })

  it('later runs: the interstitial plays BEFORE the screen appears', async () => {
    const { api } = await core()
    const { default: RunEndModal } = await import('@/components/legion/meta/RunEndModal.vue')
    const w = mount(RunEndModal, opts)
    // Run 1 → next run → run 2 ends.
    await crownRun(api)
    await new Promise((r) => setTimeout(r, 1300))
    ;(document.body.querySelector('.re-btn--claim') as HTMLButtonElement).click()
    await flushPromises()
    ;(document.body.querySelector('.re-btn--next') as HTMLButtonElement).click()
    await flushPromises()
    expect(api.run.value.runIndex).toBe(2)
    await crownRun(api)
    await flushPromises()
    expect(ad.calls).toBe(1)
    // The ad is still open: only the invisible blocker, never the screen.
    await new Promise((r) => setTimeout(r, 1500))
    expect(document.body.querySelector('.run-end')).toBeNull()
    expect(document.body.querySelector('.run-end-blocker')).not.toBeNull()
    ad.resolve!()
    await flushPromises()
    await new Promise((r) => setTimeout(r, 1300))
    await flushPromises()
    expect(document.body.querySelector('.run-end')).not.toBeNull()
    w.unmount()
  })
})

