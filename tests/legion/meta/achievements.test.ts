import { beforeEach, describe, expect, it, vi } from 'vitest'
import { crownRun, playRound, seedBlob } from './helpers'

/**
 * Achievements re-pointed at Merge Legions: metrics come from core's counters
 * (`legion_stats`), the meta tallies (`legion_meta`) and the profile; the FIRST
 * completion reveals the achievements button (a first-time player never sees
 * it before); claims pay war-chest gold exactly once.
 */

vi.mock('@/game/legion/tuning', () => ({ tunePower: () => 1 }))
vi.mock('@/use/useLeaderboard', () => ({ leaderboardEnabled: false, reportRun: vi.fn() }))
vi.mock('@/platforms/leaderboard', () => ({ submitBestScore: vi.fn() }))

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
})

describe('metrics', () => {
  it('read the three blobs', async () => {
    seedBlob({
      legion_stats: { wins: 30, merges: 120, bestWinStreak: 7, winStreak: 2 },
      legion_meta: { bossesBeaten: ['orc'], trait4Wins: 2, soulPacts: 1, garrisonWins: 4 },
      legion_profile: { crowns: 3, runsFinished: 11, bestTrophies: 95, trophies: 90, discovered: [1, 10, 11, 1] }
    })
    const a = await import('@/use/useAchievements')
    expect(a.metricValue('wins')).toBe(30)
    expect(a.metricValue('merges')).toBe(120)
    expect(a.metricValue('bestStreak')).toBe(7)
    expect(a.metricValue('crowns')).toBe(3)
    expect(a.metricValue('runsFinished')).toBe(11)
    expect(a.metricValue('discovered')).toBe(3) // unique tiers
    expect(a.metricValue('league')).toBe(2) // 95 → Gold
    expect(a.metricValue('boss:orc')).toBe(1)
    expect(a.metricValue('boss:troll')).toBe(0)
    expect(a.metricValue('trait4Wins')).toBe(2)
    expect(a.metricValue('garrisonWins')).toBe(4)
  })

  it('every achievement id has English copy', async () => {
    const { ACHIEVEMENTS } = await import('@/use/useAchievements')
    const { default: en } = await import('@/i18n/locales/en')
    const items = (en as unknown as { legionMeta: { achievements: Record<string, { name: string; desc: string }> } }).legionMeta.achievements
    for (const a of ACHIEVEMENTS) {
      expect(items[a.id]?.name, a.id).toBeTruthy()
      expect(items[a.id]?.desc, a.id).toBeTruthy()
    }
  })
})

describe('progressive reveal + claims', () => {
  it('a first-time player has no achievements button until the first completion', async () => {
    const reveal = await import('@/use/useFeatureReveal')
    const a = await import('@/use/useAchievements')
    const run = await import('@/use/useLegionRun')
    const meta = await import('@/use/useLegionMeta')
    const api = run.default()
    meta.installLegionMeta()
    expect(reveal.featureVisible('achievements')).toBe(false)
    await playRound(api, 'win') // "First Blood"
    await Promise.resolve()
    expect(reveal.featureVisible('achievements')).toBe(true)
    expect(a.achievementToast.value?.id).toBe('firstWin')
  })

  it('a returning player with a completed achievement gets the button at boot', async () => {
    seedBlob({ legion_stats: { wins: 1 } })
    const reveal = await import('@/use/useFeatureReveal')
    await import('@/use/useAchievements')
    expect(reveal.featureVisible('achievements')).toBe(true)
  })

  it('claims pay once, and only when complete', async () => {
    const run = await import('@/use/useLegionRun')
    const meta = await import('@/use/useLegionMeta')
    const { default: useAchievements, ACHIEVEMENTS } = await import('@/use/useAchievements')
    const { default: useEpicConfig } = await import('@/use/useEpicConfig')
    const api = run.default()
    meta.installLegionMeta()
    const ach = useAchievements()
    expect(ach.claim('firstCrown')).toBe(0)
    await crownRun(api)
    const reward = ACHIEVEMENTS.find((x) => x.id === 'firstCrown')!.reward
    expect(ach.list.value.find((x) => x.id === 'firstCrown')!.claimable).toBe(true)
    const before = useEpicConfig().coins.value
    expect(ach.claim('firstCrown')).toBe(reward)
    expect(useEpicConfig().coins.value).toBe(before + reward)
    expect(ach.claim('firstCrown')).toBe(0)
    // The first boss of run 1 was beaten on the way.
    expect(ach.list.value.find((x) => x.id === 'bossSlimeTower')!.complete).toBe(true)
  })
})
