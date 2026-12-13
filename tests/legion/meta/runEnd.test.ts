import { beforeEach, describe, expect, it, vi } from 'vitest'
import { crownRun, loseRun, playRound } from './helpers'

/**
 * The run-end economy over the REAL run composable: the ledger that remembers
 * what a run started with, the view the run-end screen renders, the claim that
 * pays exactly once (reload-proof), the 2×, early unlocks bought with
 * war-chest gold, battle-pass XP from legion events and the best-trophies
 * leaderboard report.
 */

// Battle numbers are not under test here (they have their own suites).
vi.mock('@/game/legion/tuning', () => ({ tunePower: () => 1 }))

const lb = vi.hoisted(() => ({ reportRun: vi.fn(async () => {}), submitBestScore: vi.fn() }))
vi.mock('@/use/useLeaderboard', () => ({ leaderboardEnabled: true, reportRun: lb.reportRun }))
vi.mock('@/platforms/leaderboard', () => ({ submitBestScore: lb.submitBestScore }))
vi.mock('@/use/usePlayerIdentity', () => ({ setSdkNameSource: vi.fn() }))

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
  lb.reportRun.mockClear()
  lb.submitBestScore.mockClear()
})

const load = async () => {
  const run = await import('@/use/useLegionRun')
  const metaMod = await import('@/use/useLegionMeta')
  const bp = await import('@/use/useBattlePass')
  const cfg = await import('@/use/useEpicConfig')
  const stats = await import('@/use/useLegionStats')
  const api = run.default()
  await Promise.resolve() // boot announcements are queued in a microtask
  const meta = metaMod.default()
  return { api, meta, metaMod, bp: bp.default(), wallet: cfg.default(), stats }
}

describe('pure economy', () => {
  it('pays per win plus the crown bonus, never zero', async () => {
    const { runRewardGold, GOLD_PER_WIN, CROWN_BONUS, MIN_RUN_GOLD } = await import('@/use/useLegionMeta')
    expect(runRewardGold({ crowned: true, wins: 10 })).toBe(10 * GOLD_PER_WIN + CROWN_BONUS)
    expect(runRewardGold({ crowned: false, wins: 6 })).toBe(6 * GOLD_PER_WIN)
    expect(runRewardGold({ crowned: false, wins: 0 })).toBe(MIN_RUN_GOLD)
  })

  it('estimates the starting trophies with profile.ts rules', async () => {
    const { estimateTrophiesAtStart } = await import('@/use/useLegionMeta')
    expect(estimateTrophiesAtStart(40, 10, true)).toBe(40 - 10 - 5) // crown +5
    expect(estimateTrophiesAtStart(30, 2, true)).toBe(30 - 2 + 2) // −2 penalty
    expect(estimateTrophiesAtStart(30, 6, true)).toBe(24)
    expect(estimateTrophiesAtStart(3, 6, false)).toBe(0) // clamped
  })

  it('offers the next locked family and relic, in unlock order', async () => {
    const { earlyUnlockOffers, FAMILY_UNLOCK_PRICE, RELIC_UNLOCK_PRICE } = await import('@/use/useLegionMeta')
    const { defaultProfile } = await import('@/game/legion/profile')
    const p = defaultProfile()
    expect(earlyUnlockOffers(p)).toEqual([
      { kind: 'family', id: 'void', price: FAMILY_UNLOCK_PRICE.void },
      { kind: 'relic', id: 'reviveGuard', price: RELIC_UNLOCK_PRICE.reviveGuard }
    ])
    const later = { ...p, unlockedFamilies: [...p.unlockedFamilies, 'void' as const, 'curio' as const] }
    expect(earlyUnlockOffers(later)[0]).toEqual({ kind: 'family', id: 'tide', price: FAMILY_UNLOCK_PRICE.tide })
  })

  it('teases the next form of the most-used family, then falls through', async () => {
    const { codexTeaseTier } = await import('@/use/useLegionMeta')
    const { FAMILIES } = await import('@/game/legion/families')
    const base = { unlockedFamilies: ['ember', 'frost', 'stone', 'sky'] as const }
    expect(codexTeaseTier({ ...base, unlockedFamilies: [...base.unlockedFamilies], discovered: [FAMILIES.frost.forms[0]] }, { frost: 9, ember: 1 })).toBe(FAMILIES.frost.forms[1])
    // Frost complete → the next most-used family.
    const allFrost = [...FAMILIES.frost.forms]
    expect(codexTeaseTier({ unlockedFamilies: [...base.unlockedFamilies], discovered: allFrost }, { frost: 9, sky: 3 })).toBe(FAMILIES.sky.forms[0])
    // Everything unlocked discovered → nothing to tease.
    const all = base.unlockedFamilies.flatMap((f) => [...FAMILIES[f].forms])
    expect(codexTeaseTier({ unlockedFamilies: [...base.unlockedFamilies], discovered: all }, {})).toBeNull()
  })

  it('never owes an interstitial at the end of the first run', async () => {
    const { runEndAdEligible } = await import('@/use/useLegionMeta')
    expect(runEndAdEligible({ runIndex: 1, due: true })).toBe(false)
    expect(runEndAdEligible({ runIndex: 2, due: true })).toBe(true)
    expect(runEndAdEligible({ runIndex: 5, due: false })).toBe(false)
  })
})

describe('run-end view over the real run', () => {
  it('a crowned first run: +15 trophies, 10 × win gold + crown, Void unlocked', async () => {
    const { api, meta, metaMod } = await load()
    expect(meta.runEndView.value).toBeNull()
    await crownRun(api)
    const v = meta.runEndView.value!
    expect(v.crowned).toBe(true)
    expect(v.wins).toBe(10)
    expect(v.trophiesBefore).toBe(0)
    expect(v.trophiesAfter).toBe(15)
    expect(v.gold).toBe(metaMod.runRewardGold({ crowned: true, wins: 10 }))
    expect(v.claimed).toBeNull()
    expect(v.unlocks).toContainEqual({ kind: 'family', id: 'void' })
  })

  it('a lost run shows its trophy loss and no crown', async () => {
    const { api, meta } = await load()
    await playRound(api, 'win')
    await playRound(api, 'win')
    await loseRun(api)
    const v = meta.runEndView.value!
    expect(v.crowned).toBe(false)
    expect(v.wins).toBe(2)
    // +2 live, −2 under-3-wins penalty — but never below the league floor (0).
    expect(v.trophiesAfter - v.trophiesBefore).toBe(api.profile.value.trophies - 0)
  })

  it('pays exactly once — and a reload cannot pay again', async () => {
    const { api, meta, wallet } = await load()
    await crownRun(api)
    const gold = meta.runEndView.value!.gold
    expect(meta.claimRunRewards(false)).toBe(gold)
    expect(wallet.coins.value).toBe(gold)
    expect(meta.claimRunRewards(true)).toBe(0)
    expect(wallet.coins.value).toBe(gold)
    expect(meta.runEndView.value!.claimed).toEqual({ gold, doubled: false })

    // Reload: the persisted ledger still knows it was claimed.
    const { flushPersist } = await import('@/use/useEpicState')
    flushPersist()
    vi.resetModules()
    const again = await load()
    expect(again.api.phase.value).toBe('ended')
    expect(again.meta.runEndView.value!.claimed).toEqual({ gold, doubled: false })
    expect(again.meta.claimRunRewards(false)).toBe(0)
  })

  it('the rewarded 2× pays double', async () => {
    const { api, meta, wallet } = await load()
    await crownRun(api)
    const gold = meta.runEndView.value!.gold
    expect(meta.claimRunRewards(true)).toBe(gold * 2)
    expect(wallet.coins.value).toBe(gold * 2)
  })

  it('buys an early unlock with war-chest gold (and refuses when poor)', async () => {
    const { api, meta, wallet, metaMod } = await load()
    await crownRun(api)
    meta.claimRunRewards(false)
    // Void came free with the first finished run → the family offer is Curio.
    const offer = meta.unlockOffers.value.find((o) => o.kind === 'family')!
    expect(offer.id).toBe('curio')
    wallet.addCoins(1000)
    const before = wallet.coins.value
    expect(meta.buyEarlyUnlock('family', 'curio')).toBe(true)
    expect(wallet.coins.value).toBe(before - metaMod.FAMILY_UNLOCK_PRICE.curio)
    expect(api.profile.value.unlockedFamilies).toContain('curio')
    // A purchase is not this run's reward card.
    expect(meta.runEndView.value!.unlocks).not.toContainEqual({ kind: 'family', id: 'curio' })
    // Poor: refused, nothing spent.
    wallet.spendCoins(wallet.coins.value)
    expect(meta.buyEarlyUnlock('family', 'tide')).toBe(false)
    expect(api.profile.value.unlockedFamilies).not.toContain('tide')
  })

  it('opens a fresh ledger for the next run at the new trophy count', async () => {
    const { api, meta, stats } = await load()
    await crownRun(api)
    meta.claimRunRewards(false)
    api.startNextRun()
    expect(api.phase.value).toBe('shop')
    const ledger = stats.legionMetaStats.value.run
    expect(ledger.runId).toBe(api.run.value.runId)
    expect(ledger.trophiesAtStart).toBe(15)
    expect(ledger.claimed).toBeNull()
  })
})

describe('meta counters, battle-pass XP and the board', () => {
  it('awards campaign XP from legion events (wins, bosses, run, crown)', async () => {
    const { api, bp } = await load()
    const { LEGION_XP_SOURCES: X } = await import('@/use/useBattlePass')
    await crownRun(api)
    // 10 wins, two of them boss rounds (5, 10), a finished + crowned run.
    const expected = 10 * X.win + 2 * X.boss + X.run + X.crown
    expect(bp.unlockedStages.value * 100 + bp.currentXp.value).toBe(expected)
  })

  it('records every boss beaten by id', async () => {
    const { api, stats } = await load()
    const { bossFor } = await import('@/game/legion/bots')
    await crownRun(api)
    expect(stats.legionMetaStats.value.bossesBeaten).toEqual(expect.arrayContaining([bossFor(1, 5), bossFor(1, 10)]))
  })

  it('reports best trophies to the board (forced at run end) and the platform boards', async () => {
    const { api } = await load()
    await crownRun(api)
    expect(lb.reportRun).toHaveBeenCalledWith(15, expect.any(Number), { force: true })
    expect(lb.submitBestScore).toHaveBeenLastCalledWith(15)
  })
})
