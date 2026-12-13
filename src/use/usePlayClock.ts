/**
 * Active play time across sessions (`legion_play_ms`): counts only while the
 * game runs (no ad, no menu, no platform pause, tab in front — the SIM gate
 * `isGamePaused`). Later guides wait on it (the Armory guide after 8 minutes
 * of play). Saved every 15 s of play; a cloud hydrate re-reads it.
 */
import { ref, watch } from 'vue'
import { getState, setState } from '@/use/useEpicState'
import { saveDataVersion } from '@/use/useSaveStatus'
import { isGamePaused } from '@/use/useGamePause'
import { LEGION_PLAY_KEY } from '@/keys'

const read = (): number => {
  const n = Number(getState<unknown>(LEGION_PLAY_KEY, 0))
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

/** Milliseconds of active play so far. */
export const playMs = ref(read())
watch(saveDataVersion, () => { playMs.value = Math.max(playMs.value, read()) })

let timer: ReturnType<typeof setInterval> | null = null
let unsaved = 0

/** One tick: `dt` ms passed (clamped: a throttled tab never adds a lump). */
export const tickPlayClock = (dt: number): void => {
  if (isGamePaused.value) return
  const d = Math.max(0, Math.min(5000, dt))
  playMs.value += d
  unsaved += d
  if (unsaved >= 15000) {
    unsaved = 0
    setState(LEGION_PLAY_KEY, Math.round(playMs.value))
  }
}

/** Start the clock once (the scene mounts it). */
export const startPlayClock = (): void => {
  if (timer || typeof window === 'undefined') return
  let last = performance.now()
  timer = setInterval(() => {
    const now = performance.now()
    tickPlayClock(now - last)
    last = now
  }, 1000)
}
