/**
 * The arena's 1× / 2× switch (`useBattleSpeed`, owner decision 2026-12-13):
 * 2× is free on a build without rewarded ads, and bought with one rewarded
 * video (3 minutes of 2× battle time) on a build with them.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'

const ads = {
  name: 'crazygames',
  ready: ref(true),
  grant: true,
  free: false,
  shown: 0
}
vi.mock('@/use/useAds', () => ({
  get adProviderName() { return ads.name },
  isRewardedReady: ads.ready,
  showRewardedAd: async () => { ads.shown++; return ads.grant },
  lastRewardWasFree: { get value () { return ads.free } }
}))
vi.mock('@/use/useUser', () => ({ buffsCostCoins: false }))
const store = new Map<string, unknown>()
vi.mock('@/use/useEpicState', () => ({
  getState: (k: string, d: unknown) => (store.has(k) ? store.get(k) : d),
  setState: (k: string, v: unknown) => { store.set(k, v) }
}))

const load = async (graceOver = true) => {
  vi.resetModules()
  const m = await import('@/use/useBattleSpeed')
  if (graceOver) m.__setAdGraceOver(true)
  return m
}

beforeEach(() => {
  store.clear()
  ads.name = 'crazygames'
  ads.ready.value = true
  ads.grant = true
  ads.free = false
  ads.shown = 0
})

describe('battle speed', () => {
  it('is free on a build without an ad provider', async () => {
    ads.name = 'noop'
    const s = await load()
    expect(s.speedAdGated).toBe(false)
    expect(s.twoXNeedsAd.value).toBe(false)
    expect(await s.selectBattleSpeed(2)).toBe(2)
    expect(ads.shown).toBe(0)
    expect(store.get('legion_speed')).toBe(2)
  })

  it('buys 3 minutes of 2× with one rewarded video on an ad build', async () => {
    const s = await load()
    expect(s.twoXNeedsAd.value).toBe(true)
    expect(await s.selectBattleSpeed(2)).toBe(2)
    expect(ads.shown).toBe(1)
    expect(s.speedBoostMs.value).toBe(s.SPEED_BOOST_MS)
    expect(s.twoXNeedsAd.value).toBe(false)
    // back to 1× and up again: the bank pays, no second video
    await s.selectBattleSpeed(1)
    expect(await s.selectBattleSpeed(2)).toBe(2)
    expect(ads.shown).toBe(1)
  })

  it('changes nothing when the video is skipped or cannot fill', async () => {
    ads.grant = false
    let s = await load()
    expect(await s.selectBattleSpeed(2)).toBe(1)
    expect(s.speedBoostMs.value).toBe(0)
    ads.ready.value = false
    s = await load()
    expect(s.canPick2x.value).toBe(false)
    expect(await s.selectBattleSpeed(2)).toBe(1)
    expect(ads.shown).toBe(1)
  })

  it('drains only at 2× and drops to 1× when the bank runs out', async () => {
    const s = await load()
    await s.selectBattleSpeed(2)
    s.tickSpeedBoost(60_000)
    expect(s.speedBoostMs.value).toBe(s.SPEED_BOOST_MS - 60_000)
    await s.selectBattleSpeed(1)
    s.tickSpeedBoost(60_000)
    expect(s.speedBoostMs.value).toBe(s.SPEED_BOOST_MS - 60_000)
    await s.selectBattleSpeed(2)
    s.tickSpeedBoost(s.SPEED_BOOST_MS)
    expect(s.speedBoostMs.value).toBe(0)
    expect(s.speedPref.value).toBe(1)
    expect(store.get('legion_speed_boost')).toBe(0)
  })

  it('a free (no-video) grant banks one minute, not three', async () => {
    ads.free = true
    const s = await load()
    expect(await s.selectBattleSpeed(2)).toBe(2)
    expect(s.speedBoostMs.value).toBe(s.FREE_BOOST_MS)
    expect(s.FREE_BOOST_MS).toBe(60_000)
  })

  it('every 4th round battled banks a free minute of 2× that waits for the switch', async () => {
    const s = await load()
    for (let i = 0; i < 3; i++) s.noteRoundBattled()
    expect(s.speedBoostMs.value).toBe(0)
    expect(s.speedGiftPending.value).toBe(false)
    s.noteRoundBattled()
    expect(s.speedBoostMs.value).toBe(60_000)
    expect(s.speedGiftPending.value).toBe(true)
    expect(s.twoXNeedsAd.value).toBe(false)
    // waits at 1× (nothing drains), and the switch spends it with no video
    s.tickSpeedBoost(30_000)
    expect(s.speedBoostMs.value).toBe(60_000)
    expect(await s.selectBattleSpeed(2)).toBe(2)
    expect(ads.shown).toBe(0)
    expect(s.speedGiftPending.value).toBe(false)
    // the counter survives a reload: 4 more rounds, one more minute
    expect(store.get('legion_speed_rounds')).toBe(0)
    for (let i = 0; i < 4; i++) s.noteRoundBattled()
    expect(s.speedBoostMs.value).toBe(120_000)
    // the bank never exceeds one video's worth
    for (let i = 0; i < 12; i++) s.noteRoundBattled()
    expect(s.speedBoostMs.value).toBe(s.SPEED_BOOST_MS)
  })

  it('gives no gifts where 2× is free anyway', async () => {
    ads.name = 'noop'
    const s = await load()
    for (let i = 0; i < 8; i++) s.noteRoundBattled()
    expect(s.speedBoostMs.value).toBe(0)
  })

  it('offers no rewarded 2× during the first-touch ad grace', async () => {
    const s = await load(false)
    expect(s.adGraceOver.value).toBe(false)
    expect(s.canPick2x.value).toBe(false)
    expect(await s.selectBattleSpeed(2)).toBe(1)
    expect(ads.shown).toBe(0)
    s.__setAdGraceOver(true)
    expect(s.canPick2x.value).toBe(true)
  })

  it('has no grace on a build without ads (2× was never an ad there)', async () => {
    ads.name = 'noop'
    const s = await load(false)
    expect(s.adGraceOver.value).toBe(true)
    expect(await s.selectBattleSpeed(2)).toBe(2)
  })

  it('keeps bought time across a reload, and a remembered 2× with nothing banked starts at 1×', async () => {
    store.set('legion_speed', 2)
    store.set('legion_speed_boost', 90_000)
    let s = await load()
    expect(s.speedPref.value).toBe(2)
    expect(s.speedBoostMs.value).toBe(90_000)
    store.set('legion_speed_boost', 0)
    s = await load()
    expect(s.speedPref.value).toBe(1)
  })
})
