import { describe, expect, it } from 'vitest'
import { chestPhase, chestRemaining, chestReward, formatChestTime, CHEST_BIG, CHEST_SMALL, CHEST_SMALL_AT_MS, CHEST_BIG_AT_MS } from '@/use/useTreasureChest'
import { armoryGuideDue, ARMORY_GUIDE_PLAY_MS } from '@/use/useGuides'

describe('timed treasure chest', () => {
  it('cools down 3 min, then pays small, then big at 10 min (4×)', () => {
    expect(chestPhase(0)).toBe('cooldown')
    expect(chestReward(chestPhase(CHEST_SMALL_AT_MS - 1))).toBe(0)
    expect(chestPhase(CHEST_SMALL_AT_MS)).toBe('small')
    expect(chestReward('small')).toBe(CHEST_SMALL)
    expect(chestPhase(CHEST_BIG_AT_MS)).toBe('big')
    expect(chestReward('big')).toBe(CHEST_BIG)
    expect(CHEST_BIG).toBe(CHEST_SMALL * 4)
  })
  it('counts down to the next threshold', () => {
    expect(formatChestTime(chestRemaining(0))).toBe('03:00')
    expect(formatChestTime(chestRemaining(CHEST_SMALL_AT_MS))).toBe('07:00')
    expect(chestRemaining(CHEST_BIG_AT_MS + 5)).toBe(0)
  })
})

describe('Armory guide trigger', () => {
  const base = { playMs: 0, bestLeague: 0, crowns: 0, wins: 0 }
  it('waits for an invested player', () => {
    expect(armoryGuideDue(base)).toBe(false)
    expect(armoryGuideDue({ ...base, playMs: ARMORY_GUIDE_PLAY_MS - 1, wins: 9 })).toBe(false)
  })
  it('8 minutes of play, a league up, a crown or 10 wins', () => {
    expect(armoryGuideDue({ ...base, playMs: ARMORY_GUIDE_PLAY_MS })).toBe(true)
    expect(armoryGuideDue({ ...base, bestLeague: 1 })).toBe(true)
    expect(armoryGuideDue({ ...base, crowns: 1 })).toBe(true)
    expect(armoryGuideDue({ ...base, wins: 10 })).toBe(true)
  })
})
