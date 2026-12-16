/**
 * The trained bot's only EAGER module (/trained-bot): its on/off flag, the
 * "this save was botted" mark, and the two secret triggers. Everything else
 * (policy, director, hands) is a lazy chunk a session that never turns the bot
 * on never loads.
 *
 * Triggers (the same again turns it off):
 *   - type `cmbot` (keyboard; listened for in useDebugUnlock beside cmarc),
 *   - 30 taps on the HUD hearts within 30 s (touch; LegionHud).
 */
import { ref } from 'vue'

export const botActive = ref(false)

const BOTTED_KEY = 'merge-legions_botted'

/** A botted save never posts a leaderboard score (checked in useLeaderboard). */
export const isBotted = (): boolean => {
  try { return localStorage.getItem(BOTTED_KEY) === '1' } catch { return false }
}
export const markBotted = (): void => {
  try { localStorage.setItem(BOTTED_KEY, '1') } catch { /* storage blocked: the in-memory flag below still holds */ }
  bottedThisSession = true
}
let bottedThisSession = false
export const botUsed = (): boolean => bottedThisSession || isBotted()

export const loadBot = () => import('./index')
export const toggleBot = (): void => { void loadBot().then((m) => m.toggleBot()) }

// ── Touch trigger: 30 taps on the hearts within 30 s ──
const TAPS = 30
const WINDOW_MS = 30_000
let taps: number[] = []
export const registerBotTap = (): void => {
  const now = Date.now()
  taps = taps.filter((t) => now - t < WINDOW_MS)
  taps.push(now)
  if (taps.length >= TAPS) {
    taps = []
    toggleBot()
  }
}
