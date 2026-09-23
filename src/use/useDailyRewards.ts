/**
 * Daily-rewards streak state, shared by `DailyRewards.vue` (the modal) and the
 * Merge Legions `MetaButtons` stack (the button's "collect today" dot), so the
 * dot is live without mounting the modal. Persisted in the `merge-legions_state`
 * blob under the historical `spinner_daily_rewards` field.
 */
import { computed, ref, watch, type Ref } from 'vue'
import { getState, setState, prismState } from '@/use/useEpicState'
import { saveDataVersion } from '@/use/useSaveStatus'

/** War-chest gold per streak day (1..7). Sized against the run economy
 *  (`useLegionMeta`: ~12 gold a round win, +100 a crown): day 1 is a round's
 *  worth, day 7 a crowned run's. */
export const DAILY_REWARDS: readonly number[] = [25, 35, 50, 70, 90, 120, 180]
const STORAGE_KEY = 'spinner_daily_rewards'

export interface DailyState {
  /** Index of the next reward to collect (0..6). Wraps to 0 after day 7. */
  currentDay: number
  /** ISO date (YYYY-MM-DD) of the last collection. */
  lastCollected: string | null
}

const load = (): DailyState => {
  const v = getState<Partial<DailyState> | null>(STORAGE_KEY, null)
  const day = Number(v?.currentDay)
  return {
    currentDay: Number.isFinite(day) ? Math.max(0, Math.min(DAILY_REWARDS.length - 1, Math.floor(day))) : 0,
    lastCollected: typeof v?.lastCollected === 'string' ? v.lastCollected : null
  }
}

export const dailyState: Ref<DailyState> = ref(load())
const refresh = (): void => { dailyState.value = load() }
watch(saveDataVersion, refresh)
watch(prismState, refresh, { deep: false })

const isoDay = (d: Date): string => d.toISOString().slice(0, 10)
// Re-evaluated once a minute so the dot appears at midnight without a reload.
const dayTick = ref(0)
if (typeof window !== 'undefined') window.setInterval(() => { dayTick.value++ }, 60_000)
const today = computed(() => { void dayTick.value; return isoDay(new Date()) })
const yesterday = computed(() => {
  void dayTick.value
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return isoDay(d)
})

export const isDailyCollectable = computed(() => dailyState.value.lastCollected !== today.value)
export const isDailyStreakBroken = computed(() =>
  dailyState.value.lastCollected !== null
  && dailyState.value.lastCollected !== today.value
  && dailyState.value.lastCollected !== yesterday.value)

export const saveDailyState = (s: DailyState): void => {
  dailyState.value = { ...s }
  setState(STORAGE_KEY, dailyState.value)
}
