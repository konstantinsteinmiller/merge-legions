// Single entry point for ad placements. Picks a provider at module load
// time based on build flags and re-exports a stable surface
// (`isAdsReady`, `showRewardedAd`, `showMidgameAd`, `initAds`) that the
// four in-game ad placements bind to without caring which backend is
// live.
//
// Provider selection:
//   • `isCrazyWeb` build        → CrazyGames SDK (gate also requires
//                                  `isCrazyGamesFullRelease` inside the
//                                  provider)
//   • `isGameDistribution` build → GameDistribution.com SDK
//   • `showMediatorAds && isNative` → Unity LevelPlay (Tauri plugin)
//   • everything else           → Noop (ads UI hidden, calls inert)
//
// The CrazyGames SDK is still initialised directly from `main.ts` — it
// has to run before the SaveManager hydrates. LevelPlay and GameDistribution
// init happen after mount via `initAds()` — LevelPlay because the native
// side needs the Android Activity / iOS ViewController to be alive,
// GameDistribution because the SDK script is dynamically injected and we
// don't want to pay that latency on the boot critical path.
import { computed, ref } from 'vue'
import { isCrazyWeb, isWaveDash, isItch, isGlitch, isGameDistribution, isPlaygama, isGamepix, isGameMonetize, isYandex, isPoki, isNative, showMediatorAds } from '@/use/useUser'
import type { AdProvider } from './ads/types'
import { resolveAdProvider } from '@/platforms/resolveAdProvider'
import { isRewardedThrottled, recordRewardedGranted } from '@/use/useRewardedThrottle'
import { isAdShowing, isGamePaused, isAudioPaused, getActivePauseReasons, acquireAppPause } from '@/use/useGamePause'
import { installGamePauseAudio } from '@/use/useGamePauseAudio'
import { __audioDebugSnapshot, killOneShotSfx } from '@/use/useAssets'
import { isDebug } from '@/use/useMatch'
import { forceStopMusic, resumeMusicAfterAd } from '@/use/useSound'

const provider: AdProvider = resolveAdProvider({
  flags: { isCrazyWeb, isWaveDash, isItch, isGlitch, isGameDistribution, isPlaygama, isGamepix, isGameMonetize, isYandex, isPoki },
  showMediatorAds,
  isNative
})

// Wire the universal pause gate → audio-suspend orchestrator at module
// load. `useAds` is imported by `main.ts` on every build, so this guarantees
// the audio mute is armed before any ad can show — even if `main.ts`'s
// explicit install is ever reordered. Idempotent: the orchestrator installs
// a single subscriber no matter how many callers invoke it.
installGamePauseAudio()

const TAG = '[ads]'

/** Debug-gated info log for the ad lifecycle (START/END). Fires on every ad,
 *  so gate it behind `isDebug` (set via the `cmarc` cheat or
 *  `localStorage.setItem('debug','true')`). The ERROR `console.warn`s on the
 *  cut-off path stay unconditional. */
const dlog = (...args: unknown[]): void => {
  if (isDebug.value) console.info(...args)
}

export const adProviderName = provider.name
// `isAdsReady` is the coarse "SDK initialised" gate. Most placements
// should NOT bind directly to it — they want a per-format readiness
// flag that flips false when no ad is currently loaded, so the UI
// disappears instead of offering a button that does nothing on tap.
export const isAdsReady = computed(() => provider.isReady.value)
// Throttle ride-along: when the player has already watched
// `MAX_REWARDED` rewarded videos in the trailing `AD_WINDOW_MS`, we
// flip `isRewardedReady` false so every reward placement
// (RouletteWheel respin, AdRewardButton, 2x speed boost) hides — the
// same UX as a no-fill SDK state. Anti-abuse for kids audience: caps
// the watch-only reward farming pattern.
export const isRewardedReady = computed(() =>
  provider.isRewardedReady.value && !isRewardedThrottled.value
)
export const isInterstitialReady = computed(() => provider.isInterstitialReady.value)
/** True once the active ad provider has detected a browser-extension
 *  ad-blocker (uBlock, AdGuard, Brave Shields, etc.). Drives the
 *  shared `AdsBlockedModal`. Always false on native builds. */
export const isAdsBlocked = computed(() => provider.isAdsBlocked.value)

/**
 * Toggled true by `showRewardedAd()` when the rewarded show resolved
 * `false` AND the active provider has detected an ad-blocker. The
 * `AdsBlockedModal` v-if's on this flag and exposes a dismiss action
 * via `dismissAdsBlockedModal()`.
 *
 * Only the REWARDED path triggers the modal — interstitial / midgame
 * ads aren't user-initiated, so a missed one shouldn't surface a
 * blocking explainer mid-game. The blocker flag itself still flips
 * true via that path so the modal will fire on the player's next
 * watch-ad tap.
 */
export const isAdsBlockedModalShown = ref(false)

// While the modal is up the game must STAY paused — the rewarded show
// already dropped its own `isAdShowing` gate by the time we surface this, so
// without an explicit hold the game would resume the instant the modal
// appeared (QA: "it resumes behind the modal; it should only resume on
// close"). We take a refcounted app-pause and release it on dismiss, so the
// `isGamePaused` gate carries the freeze across the `isAdShowing` drop with
// no transient resume in between.
let adsBlockedPauseRelease: (() => void) | null = null

/** Surface the shared AdsBlockedModal AND freeze the game until it's
 *  dismissed. Idempotent — a second call while already shown is a no-op (no
 *  double-acquire of the pause). */
const showAdsBlockedModal = (): void => {
  if (adsBlockedPauseRelease) return
  isAdsBlockedModalShown.value = true
  adsBlockedPauseRelease = acquireAppPause()
}

export const dismissAdsBlockedModal = (): void => {
  isAdsBlockedModalShown.value = false
  adsBlockedPauseRelease?.()
  adsBlockedPauseRelease = null
}

export const initAds = (): Promise<void> => provider.init()

/**
 * Hard ceilings on every ad await. Each provider resolves from SDK callbacks
 * (`adFinished` / `adError`, `commercialBreak`, …); a callback that never fires
 * is a promise that never SETTLES — `try/catch` cannot catch it — and the game
 * would stay paused and muted under the pause gate for the rest of the session.
 * Edge's default Tracking Prevention, ad blockers and a dead CDN all produce
 * exactly that (release playbook, Phase 6 rule 2). No honest ad runs this long,
 * so the ceiling only ever fires for a dead SDK: the placement is treated as a
 * no-fill (rewarded ⇒ no grant) and the gate + music come back.
 *
 * These are the OUTER bound. Placements that must reveal a screen promptly
 * (the run-end result, `useLegionMeta`) keep their own tighter never-opened /
 * never-finished caps on top.
 */
export const REWARDED_CEILING_MS = 90_000
export const INTERSTITIAL_CEILING_MS = 75_000

const AD_TIMED_OUT = Symbol('ad-timed-out')
const withCeiling = <T>(p: Promise<T>, ms: number): Promise<T | typeof AD_TIMED_OUT> => {
  let timer: ReturnType<typeof setTimeout> | null = null
  const ceiling = new Promise<typeof AD_TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(AD_TIMED_OUT), ms)
  })
  return Promise.race([p, ceiling]).finally(() => { if (timer !== null) clearTimeout(timer) })
}

/** The last granted reward came with no video (a playtest build's free grant) — a
 *  caller may size a free reward smaller than a watched one (`useBattleSpeed`). */
export const lastRewardWasFree = ref(false)

export const showRewardedAd = async (): Promise<boolean> => {
  lastRewardWasFree.value = false
  // Throttle gate: refuse the SDK call once the player has burned
  // their 10-min budget. Returning `false` here matches the
  // contract callers already handle (no grant). The reward UI is
  // already hidden via `isRewardedReady`, so this branch only fires
  // if a placement somehow bypassed that check.
  if (isRewardedThrottled.value) return false
  // Ad-free grant (Poki playtest builds only — `VITE_APP_POKI_FREE_REWARDS`).
  // Consulted BEFORE the audio kill on purpose: no video plays, so nothing may
  // stop the music, kill the SFX or raise the pause gate. Still recorded
  // against the rewarded throttle — a free grant is still a reward redeemed,
  // and the cap is what stops reward farming. Providers that don't opt in
  // leave `tryInstantGrant` undefined and this is a dead branch.
  if (provider.tryInstantGrant?.()) {
    lastRewardWasFree.value = true
    recordRewardedGranted()
    dlog(`${TAG} ✔ rewarded GRANTED with no ad (provider=${provider.name})`)
    return true
  }
  // Flip `isAdShowing` BEFORE the await. It OR's into `isGamePaused`,
  // which the audio orchestrator (`useGamePauseAudio`) watches with
  // `flush: 'sync'` — so the renderer pause AND the audio suspend both
  // fire inside THIS call stack, before the SDK call yields. GamePix's
  // rewarded ad opens its overlay synchronously and never fires the
  // platform pause callback for rewarded placements, so this flip is the
  // only signal that mutes audio + physics underneath the ad.
  // Kill any in-flight one-shot SFX before requesting the ad so nothing tails
  // into it (the ctx-suspend below only freezes Web Audio; an early gate-drop
  // would otherwise let a stray one-shot resume under the ad).
  forceStopMusic()
  killOneShotSfx()
  dlog(`${TAG} ▶ rewarded START (provider=${provider.name})`)
  isAdShowing.value = true
  try {
    const outcome = await withCeiling(provider.showRewardedAd(), REWARDED_CEILING_MS)
    if (outcome === AD_TIMED_OUT) {
      console.warn(`${TAG} ✖ rewarded TIMED OUT after ${REWARDED_CEILING_MS / 1000}s (provider=${provider.name}) — no grant, resuming`)
      return false
    }
    const granted = outcome
    if (granted) {
      recordRewardedGranted()
    } else if (provider.isAdsBlocked.value && !provider.ownsAdBlockUi) {
      // Skip the shared modal when the SDK shows its own ad-blocker notice
      // (CrazyGames) — stacking two popups was flagged by CG QA.
      showAdsBlockedModal()
    }
    dlog(`${TAG} ⏹ rewarded END (provider=${provider.name}, granted=${granted})`)
    return granted
  } catch (e) {
    // Defensive: provider contract is not to reject, but if a backend
    // throws (SDK error, network) we still drop the pause gate so audio +
    // gameplay resume — the "cut off due to error" case QA called out.
    console.warn(`${TAG} ✖ rewarded ERROR (provider=${provider.name}) — resuming`, e)
    return false
  } finally {
    // Dropping `isAdShowing` clears the gate (assuming no other reason is
    // active) → orchestrator resumes audio synchronously, render loop
    // restarts. Runs on success, no-fill, AND the throw path above.
    isAdShowing.value = false
    // Now the ad is truly gone and the gate has dropped: bring the bg music
    // back if it was playing before (forceStopMusic hard-killed it above, so
    // nothing else restarts it mid-session). No-op when it wasn't playing.
    resumeMusicAfterAd()
  }
}

/**
 * Small wait after the audio kill so the audio thread has time to drain
 * the in-flight buffer before the SDK opens the ad overlay. `pause()` on
 * HTMLAudio and `suspend()` on the Web Audio context both apply
 * synchronously on the main thread, but the actual audio output can lag
 * by a buffer or two on some browsers / devices. GamePix QA explicitly
 * called this out: "wait for the music to be stopped before showing the
 * interstitial ad." 200ms is below human-perceptible delay yet covers the
 * largest audio buffer Chrome/Edge will hold.
 */
const AUDIO_DRAIN_MS = 200

export const showMidgameAd = async (): Promise<void> => {
  // Nothing may run in front of this: `isAdShowing` has to flip SYNCHRONOUSLY
  // (even a bare `await` on an immediately-returning callee yields a microtask),
  // because that flip is the one property keeping music from sounding under an
  // ad overlay that opens in the same call stack.
  //
  // The audio kill: hard-stop the music, cut every in-flight one-shot SFX so
  // nothing tails into the ad, and flip the pause gate (`isAdShowing` →
  // `isGamePaused`, which `useGamePauseAudio` watches with `flush: 'sync'` to
  // suspend Web Audio + pause every tracked HTMLAudio in this same call
  // stack). Hard-stopping the music means it's never queued for auto-resume,
  // so it can't restart UNDER the ad; the next round's `startBattleMusic()`
  // brings it back.
  const killAudioForAd = (): void => {
    forceStopMusic()
    killOneShotSfx()
    isAdShowing.value = true
  }
  try {
    if (provider.managesMidgameAudio) {
      // Provider mutes audio only when the ad ACTUALLY opens — it invokes
      // `killAudioForAd` from its impression callback. A no-fill (Yandex
      // flashes the container open + closed, or it never opens) therefore
      // leaves the win/lose result stinger + music untouched, instead of
      // cutting them for an ad the player never saw. The reward-screen
      // interstitial is already delayed by REWARD_AD_DELAY_MS in MawScene so
      // the sound gets its window before we even request the ad.
      killAudioForAd()
      await new Promise<void>((resolve) => setTimeout(resolve, AUDIO_DRAIN_MS))
      dlog(`${TAG} ▶ interstitial START (provider=${provider.name}, mute-on-open)`)
      if (await withCeiling(provider.showMidgameAd(killAudioForAd), INTERSTITIAL_CEILING_MS) === AD_TIMED_OUT) {
        console.warn(`${TAG} ✖ interstitial TIMED OUT after ${INTERSTITIAL_CEILING_MS / 1000}s (provider=${provider.name}) — resuming`)
      }
    } else {
      // Default: kill audio BEFORE the SDK shows. GamePix-style SDKs resolve
      // `interstitialAd()` before the ad visually closes, so up front is the
      // only safe moment to mute; then yield AUDIO_DRAIN_MS so the audio
      // thread flushes its buffer before the ad layer paints (GamePix
      // submission is rejected if any background audio is still audible).
      killAudioForAd()
      await new Promise<void>((resolve) => setTimeout(resolve, AUDIO_DRAIN_MS))
      dlog(`${TAG} ▶ interstitial START (provider=${provider.name})`)
      if (await withCeiling(provider.showMidgameAd(), INTERSTITIAL_CEILING_MS) === AD_TIMED_OUT) {
        console.warn(`${TAG} ✖ interstitial TIMED OUT after ${INTERSTITIAL_CEILING_MS / 1000}s (provider=${provider.name}) — resuming`)
      }
    }
    dlog(`${TAG} ⏹ interstitial END (provider=${provider.name})`)
  } catch (e) {
    // Same "cut off due to error" safety net as the rewarded path: never
    // leave the game muted/paused if the interstitial backend throws.
    console.warn(`${TAG} ✖ interstitial ERROR (provider=${provider.name}) — resuming`, e)
  } finally {
    isAdShowing.value = false
    // Restart the bg music once the interstitial has fully closed and the gate
    // dropped — forceStopMusic hard-stopped it, so nothing else brings it back.
    // No-op if music wasn't playing.
    resumeMusicAfterAd()
  }
}

// ⚠️ TEMP TEST HARNESS (remove before commit) ──────────────────────────────
// Deterministic verification of the universal pause+mute gate WITHOUT a live
// ad SDK. From the browser console / Chrome DevTools MCP, with a battle
// running and music playing:
//     window.__audioDebug()             // snapshot before  → audioCtxState:'running'
//     await window.__testInterstitial() // holds the gate for 5s
//     window.__audioDebug()             // snapshot during  → suspended + paused
// During the hold: `isGamePaused` is true (render loop early-returns in
// MawScene) and the AudioContext is suspended + every tracked HTMLAudio is
// paused (no music, no SFX). This mirrors EXACTLY what `showMidgameAd` does
// around a real interstitial — only the provider/SDK call is replaced by a
// timer, so it isolates the gate from SDK promise-timing quirks.
// Gated on `import.meta.env.DEV`, so it is dead-code-eliminated from every
// production/platform build.
if (import.meta.env.DEV && typeof window !== 'undefined') {
  const w = window as unknown as Record<string, unknown>
  w.__testInterstitial = async (ms = 5000): Promise<void> => {
    console.info(`${TAG} [TEST] ▶ fake interstitial START — holding gate ${ms}ms`)
    isAdShowing.value = true
    try {
      await new Promise((resolve) => setTimeout(resolve, ms))
    } finally {
      isAdShowing.value = false
      console.info(`${TAG} [TEST] ⏹ fake interstitial END — gate released`)
    }
  }
  w.__audioDebug = () => {
    const snap = {
      // Two gates on purpose: `isGamePaused` freezes the sim (ad / tab-hidden /
      // platform / MODAL), `isAudioPaused` silences it (ad / tab-hidden /
      // platform — no modal). Opening a menu should show
      // isGamePaused:true + isAudioPaused:false + audioCtxState:'running'.
      isGamePaused: isGamePaused.value,
      isAudioPaused: isAudioPaused.value,
      isAdShowing: isAdShowing.value,
      pauseReasons: getActivePauseReasons(),
      ...__audioDebugSnapshot()
    }
    console.info(`${TAG} [TEST] audio snapshot`, snap)
    return snap
  }
}

const useAds = () => ({
  adProviderName,
  isAdsReady,
  isRewardedReady,
  isInterstitialReady,
  initAds,
  showRewardedAd,
  showMidgameAd
})

export default useAds
