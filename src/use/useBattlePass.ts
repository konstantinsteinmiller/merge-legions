import { ref, computed, watch, type Ref } from 'vue'
import useEpicConfig from '@/use/useEpicConfig'
import { saveDataVersion, flushSaveNow } from '@/use/useSaveStatus'
import { getState, setState } from '@/use/useEpicState'

/**
 * "War Campaign" — the free-track battle pass, re-pointed at Merge Legions.
 *
 * 30 reward tiers, 100 XP per tier. XP comes off the legion event bus
 * (`useLegionMeta` subscribes and calls `awardXp` with the values in
 * `LEGION_XP_SOURCES`): round wins, merges, crowns, discoveries, boss wins and
 * finished runs. Every tier pays war-chest gold (the persistent `epic_coins`
 * wallet); every 5th tier is a war chest worth a noticeably bigger pile. There
 * are no unit rewards any more — a legion unit only exists inside a run, and
 * async PvP must stay fair, so the pass never hands out power.
 *
 * The 30-day season starts on its first XP tick (no server needed). State
 * persists inside the consolidated `merge-legions_state` blob under the
 * historical `spinner_battle_pass` field (renaming it would strand progress).
 */

export const BP_TOTAL_STAGES = 30
export const BP_XP_PER_STAGE = 100
export const BP_SEASON_DAYS = 30

/**
 * Campaign XP per legion event — the single source of truth. `useLegionMeta`
 * applies these from the event bus and the pass's "how to earn" row displays
 * them. A 15-minute run with ~7 wins, ~12 merges and a couple of discoveries is
 * worth ~110 XP → roughly one tier per run, two for a crowned one.
 */
export const LEGION_XP_SOURCES = {
  win: 8,
  merge: 1,
  discover: 4,
  boss: 12,
  crown: 40,
  run: 6
} as const

/** @deprecated Merge Idle War's per-event XP. Only the dormant wave battler
 *  (`useBattle.bumpStat`) still reads it; nothing routes to that module. */
export const CAMPAIGN_XP_SOURCES = {
  kill: 1, merge: 1, fieldMerge: 2, wave: 7, boss: 15
} as const

// Legacy scene XP grants (still referenced by the dormant useEpicGame/useMissions).
export const BP_XP_CAMPAIGN_WIN = 50
export const BP_XP_ATTEMPT = 12

const STORAGE_KEY = 'spinner_battle_pass'

interface BattlePassState {
  xp: number
  unlockedStages: number
  claimedStages: number[]
  seasonStartedAt: string | null
}

const defaultState = (): BattlePassState => ({
  xp: 0,
  unlockedStages: 0,
  claimedStages: [],
  seasonStartedAt: null
})

const daysUntilSeasonReset = (startedAt: string | null): number | null => {
  if (!startedAt) return null
  const start = new Date(startedAt).getTime()
  const now = Date.now()
  const elapsed = Math.floor((now - start) / (1000 * 60 * 60 * 24))
  return Math.max(0, BP_SEASON_DAYS - elapsed)
}

const isSeasonExpired = (startedAt: string | null): boolean => {
  if (!startedAt) return false
  return daysUntilSeasonReset(startedAt) === 0
}

const loadState = (): BattlePassState => {
  const parsed = getState<Partial<BattlePassState> | null>(STORAGE_KEY, null)
  if (
    parsed
    && typeof parsed.xp === 'number'
    && typeof parsed.unlockedStages === 'number'
    && Array.isArray(parsed.claimedStages)
  ) {
    const loaded: BattlePassState = {
      xp: Math.max(0, parsed.xp),
      unlockedStages: Math.max(0, Math.min(BP_TOTAL_STAGES, parsed.unlockedStages)),
      claimedStages: parsed.claimedStages.filter(
        (n): n is number => typeof n === 'number' && n >= 1 && n <= BP_TOTAL_STAGES
      ),
      seasonStartedAt: parsed.seasonStartedAt ?? null
    }
    if (isSeasonExpired(loaded.seasonStartedAt)) return defaultState()
    return loaded
  }
  return defaultState()
}

const state: Ref<BattlePassState> = ref(loadState())

watch(saveDataVersion, () => {
  state.value = loadState()
})

const saveState = () => {
  setState(STORAGE_KEY, state.value)
}

export interface CampaignReward {
  coins: number
  /** Every 5th tier is a war chest (bigger pile, chest glyph in the grid). */
  chest: boolean
}

/**
 * War-chest gold for a tier: a gentle ramp across the season (20 → ~190), and
 * every 5th tier a chest worth 2.5× its slot. Sized against the run economy in
 * `useLegionMeta` (~12 gold per round win, +100 for a crown), so a tier is
 * "about a round's worth" early and "about a run's worth" late.
 */
export const bpCoinReward = (stage: number): number => {
  const clamped = Math.max(1, Math.min(BP_TOTAL_STAGES, Math.floor(stage) || 1))
  const base = 20 + (clamped - 1) * 6
  const raw = clamped % 5 === 0 ? base * 2.5 : base
  return Math.round(raw / 5) * 5
}

/** Full reward descriptor for a tier. */
export const bpReward = (stage: number): CampaignReward => ({
  coins: bpCoinReward(stage),
  chest: stage % 5 === 0
})

const { addCoins } = useEpicConfig()

/** Listeners for tier-unlock edges (the meta layer shows a pop on the button). */
const tierListeners = new Set<(stage: number) => void>()
export const onBattlePassTier = (fn: (stage: number) => void): (() => void) => {
  tierListeners.add(fn)
  return () => { tierListeners.delete(fn) }
}

const addXp = (amount: number) => {
  if (!(amount > 0)) return
  if (isSeasonExpired(state.value.seasonStartedAt)) {
    state.value = defaultState()
    saveState()
  }
  if (state.value.unlockedStages >= BP_TOTAL_STAGES) return
  if (!state.value.seasonStartedAt) {
    state.value.seasonStartedAt = new Date().toISOString().slice(0, 10)
  }
  state.value.xp += amount
  const before = state.value.unlockedStages
  while (
    state.value.xp >= BP_XP_PER_STAGE
    && state.value.unlockedStages < BP_TOTAL_STAGES
  ) {
    state.value.xp -= BP_XP_PER_STAGE
    state.value.unlockedStages += 1
  }
  if (state.value.unlockedStages >= BP_TOTAL_STAGES) state.value.xp = 0
  saveState()
  for (let s = before + 1; s <= state.value.unlockedStages; s++) {
    for (const fn of [...tierListeners]) {
      try { fn(s) } catch (e) { console.warn('[battle-pass] tier listener failed', e) }
    }
  }
}

const awardCampaignWin = () => addXp(BP_XP_CAMPAIGN_WIN)
const awardAttempt = () => addXp(BP_XP_ATTEMPT)
/** Grant an arbitrary XP amount (legion events, a daily-mission claim). Guards NaN. */
const awardXp = (amount: number) => addXp(Number(amount) || 0)

export interface ClaimResult extends CampaignReward {
  stage: number
}

const claimStage = (stage: number): ClaimResult | null => {
  if (stage < 1 || stage > BP_TOTAL_STAGES) return null
  if (stage > state.value.unlockedStages) return null
  if (state.value.claimedStages.includes(stage)) return null
  const reward = bpReward(stage)
  addCoins(reward.coins)
  state.value.claimedStages = [...state.value.claimedStages, stage]
  saveState()
  // Discrete reward claim — flush immediately so the claim (and its coins)
  // survive an instant reload instead of riding the coin throttle.
  void flushSaveNow()
  return { ...reward, stage }
}

const currentXp = computed(() => state.value.xp)
const unlockedStages = computed(() => state.value.unlockedStages)
const claimedStages = computed(() => state.value.claimedStages)
const isMaxed = computed(() => state.value.unlockedStages >= BP_TOTAL_STAGES)

const pendingClaimCount = computed(() => {
  let n = 0
  for (let i = 1; i <= state.value.unlockedStages; i++) {
    if (!state.value.claimedStages.includes(i)) n++
  }
  return n
})

const hasUnclaimedReward = computed(() => pendingClaimCount.value > 0)

const daysUntilReset = computed(() => daysUntilSeasonReset(state.value.seasonStartedAt))

const isStageClaimed = (stage: number): boolean => state.value.claimedStages.includes(stage)
const isStageUnlocked = (stage: number): boolean => stage <= state.value.unlockedStages

export default function useBattlePass() {
  return {
    state,
    currentXp,
    unlockedStages,
    claimedStages,
    isMaxed,
    hasUnclaimedReward,
    pendingClaimCount,
    daysUntilReset,
    isStageClaimed,
    isStageUnlocked,
    bpCoinReward,
    awardCampaignWin,
    awardAttempt,
    awardXp,
    claimStage
  }
}
