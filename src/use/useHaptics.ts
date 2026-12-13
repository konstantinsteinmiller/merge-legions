/**
 * Short haptic ticks for the Merge Legions scene (GDD §11: "short haptic ticks
 * on buy / merge / place where `navigator.vibrate` exists").
 *
 * Deliberately tiny durations — a tick, never a buzz — and fully guarded:
 * desktop browsers, iOS Safari (no Vibration API) and hosts that throw on it
 * all fall through silently. Chrome also refuses `vibrate()` without a recent
 * user gesture; every call here sits inside a pointer handler's call stack, so
 * that is the case where it works and elsewhere it is a harmless no-op.
 *
 * Muted along with the audio: a player who silenced the game on mobile (the
 * hard mute, `useMobileAudioMute`) or whose game is paused (ad / hidden tab)
 * gets no buzz either.
 */
import { isGamePaused } from '@/use/useGamePause'
import { isMobileAudioMuted } from '@/use/useMobileAudioMute'

export type HapticKind = 'buy' | 'merge' | 'place' | 'blocked' | 'sell' | 'tick' | 'heavy'

const PATTERNS: Record<HapticKind, number | number[]> = {
  tick: 6,
  buy: 10,
  place: 12,
  sell: [8, 30, 8],
  merge: [14, 36, 22],
  blocked: [18, 45, 18],
  heavy: [24, 40, 30]
}

/** Ignore a second buzz inside this window (a merge that also emits a move). */
const MIN_GAP_MS = 45
let lastAt = 0

export const haptic = (kind: HapticKind): void => {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
  if (isGamePaused.value || isMobileAudioMuted.value) return
  // Chrome blocks (and logs an [Intervention] for) vibrate() before the first
  // tap on the frame. Some ticks come from events, not a pointer handler (a
  // merge or a lesson firing on load), so ask first instead of being refused.
  // Sticky activation is the browser's own rule for vibrate; it gates nothing
  // else here (the Poki gameplayStart gate must not use it, and does not).
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation
  if (ua && !ua.hasBeenActive) return
  const now = Date.now()
  if (now - lastAt < MIN_GAP_MS) return
  lastAt = now
  try {
    navigator.vibrate(PATTERNS[kind])
  } catch {
    /* host refused — silently skip */
  }
}

export const useHaptics = () => ({ haptic })

export default useHaptics
