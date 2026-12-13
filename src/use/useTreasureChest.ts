/**
 * The timed treasure chest (owner, 2026-12-14: "exactly like in chaos-arena",
 * with this game's chest). One chest, two thresholds on the time since the
 * last collection:
 *
 *   0 – 3 min    cooldown   — not collectable, a 3-minute countdown;
 *   3 – 10 min   small      — collectable now (+SMALL), counting to the big one;
 *   10 min +     big        — +BIG (4× the small one).
 *
 * Any collection starts it over. Per minute the small one pays 3.3 gems and
 * the big one 4: patience pays a little better, impatience is never punished.
 * Rewards are war-chest gems (the Armory's currency).
 *
 * Wall-clock time on purpose (a reason to come back), stored as the epoch ms
 * of the last collection in the one state blob (`legion_chest_at`); 0 = never
 * collected, so the first chest a player meets is the big one, ready.
 */
import { computed, ref, watch } from 'vue'
import { getState, setState } from '@/use/useEpicState'
import { saveDataVersion } from '@/use/useSaveStatus'
import useEpicConfig from '@/use/useEpicConfig'
import { LEGION_CHEST_KEY } from '@/keys'

export const CHEST_SMALL_AT_MS = 3 * 60 * 1000
export const CHEST_BIG_AT_MS = 10 * 60 * 1000
export const CHEST_SMALL = 10
export const CHEST_BIG = 40

export type ChestPhase = 'cooldown' | 'small' | 'big'

/** Pure: the chest's state `elapsed` ms after the last collection. */
export const chestPhase = (elapsed: number): ChestPhase =>
  elapsed < CHEST_SMALL_AT_MS ? 'cooldown' : elapsed < CHEST_BIG_AT_MS ? 'small' : 'big'
export const chestReward = (phase: ChestPhase): number =>
  phase === 'big' ? CHEST_BIG : phase === 'small' ? CHEST_SMALL : 0
/** ms on the label: to the small one (cooldown), to the big one (small), 0 (big). */
export const chestRemaining = (elapsed: number): number => {
  const p = chestPhase(elapsed)
  if (p === 'cooldown') return CHEST_SMALL_AT_MS - elapsed
  if (p === 'small') return CHEST_BIG_AT_MS - elapsed
  return 0
}
export const formatChestTime = (ms: number): string => {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

const read = (): number => {
  const n = Number(getState<unknown>(LEGION_CHEST_KEY, 0))
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

const lastAt = ref(read())
const now = ref(Date.now())
watch(saveDataVersion, () => { lastAt.value = read() })

let users = 0
let timer: ReturnType<typeof setInterval> | null = null

export default function useTreasureChest() {
  const { addCoins } = useEpicConfig()
  const elapsed = computed(() => Math.max(0, now.value - lastAt.value))
  const phase = computed(() => chestPhase(elapsed.value))
  const reward = computed(() => chestReward(phase.value))
  const remaining = computed(() => chestRemaining(elapsed.value))
  /** 1 → 0 over the cooldown (the dark sweep over the chest). */
  const cooldownLeft = computed(() => (phase.value === 'cooldown' ? remaining.value / CHEST_SMALL_AT_MS : 0))

  /** Start ticking while a chest is on screen (refcounted). */
  const mount = (): (() => void) => {
    users++
    if (!timer) {
      now.value = Date.now()
      timer = setInterval(() => { now.value = Date.now() }, 1000)
    }
    return () => {
      users = Math.max(0, users - 1)
      if (!users && timer) { clearInterval(timer); timer = null }
    }
  }

  /** Collect: the amount granted (0 while cooling down). The timer flips
   *  BEFORE the gems are added, so a throw can never leave it re-collectable. */
  const collect = (): number => {
    const t = Date.now()
    const amount = chestReward(chestPhase(Math.max(0, t - lastAt.value)))
    if (amount <= 0) return 0
    lastAt.value = t
    now.value = t
    setState(LEGION_CHEST_KEY, t)
    addCoins(amount)
    return amount
  }

  return { phase, reward, remaining, cooldownLeft, mount, collect }
}
