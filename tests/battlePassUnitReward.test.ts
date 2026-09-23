import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The War Campaign pays WAR-CHEST GOLD only (Merge Legions).
 *
 * In the predecessor wave game every 5th tier dropped a free unit onto the
 * grid. A legion unit only exists inside a run — and async PvP must stay fair,
 * so the pass may never hand out power. The unit slots became war chests: a
 * bigger pile of the persistent wallet's gold on every 5th tier. These tests
 * pin that shape (and the file keeps its old name for history's sake).
 */

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
})

describe('battle-pass rewards', () => {
  it('pays gold on every tier and never a unit', async () => {
    const { bpReward, BP_TOTAL_STAGES } = await import('@/use/useBattlePass')
    for (let stage = 1; stage <= BP_TOTAL_STAGES; stage++) {
      const reward = bpReward(stage) as unknown as Record<string, unknown>
      expect(reward.coins as number, `stage ${stage}`).toBeGreaterThan(0)
      expect(reward.unitTier, `stage ${stage}`).toBeUndefined()
    }
  })

  it('marks every 5th tier as a war chest', async () => {
    const { bpReward, BP_TOTAL_STAGES } = await import('@/use/useBattlePass')
    for (let stage = 1; stage <= BP_TOTAL_STAGES; stage++) {
      expect(bpReward(stage).chest, `stage ${stage}`).toBe(stage % 5 === 0)
    }
  })

  it('a claim pays the tier gold into the war chest (epic_coins), once', async () => {
    const { default: useBattlePass, bpReward, BP_XP_PER_STAGE } = await import('@/use/useBattlePass')
    const { default: useEpicConfig } = await import('@/use/useEpicConfig')
    const bp = useBattlePass()
    bp.awardXp(BP_XP_PER_STAGE * 5)
    expect(bp.unlockedStages.value).toBe(5)
    const res = bp.claimStage(5)!
    expect(res).toEqual(expect.objectContaining({ stage: 5, chest: true, coins: bpReward(5).coins }))
    expect(useEpicConfig().coins.value).toBe(bpReward(5).coins)
    expect(bp.claimStage(5)).toBeNull()
  })

  it('announces every tier crossed, even several in one XP grant', async () => {
    const { default: useBattlePass, onBattlePassTier, BP_XP_PER_STAGE } = await import('@/use/useBattlePass')
    const seen: number[] = []
    onBattlePassTier((s) => seen.push(s))
    useBattlePass().awardXp(BP_XP_PER_STAGE * 3 + 10)
    expect(seen).toEqual([1, 2, 3])
  })

  it('ignores junk XP', async () => {
    const { default: useBattlePass } = await import('@/use/useBattlePass')
    const bp = useBattlePass()
    bp.awardXp(Number.NaN)
    bp.awardXp(-50)
    expect(bp.currentXp.value).toBe(0)
    expect(bp.unlockedStages.value).toBe(0)
  })
})
