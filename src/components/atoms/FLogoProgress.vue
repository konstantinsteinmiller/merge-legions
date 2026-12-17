<template lang="pug">
  //- ⚠️ NO `<Transition>` IN THIS COMPONENT — the fades are plain CSS classes
  //- and `setTimeout` owns every unmount. Vue's transition system schedules the
  //- `-leave-to` class inside a `requestAnimationFrame` and only unmounts on the
  //- resulting `transitionend`. A page that receives no animation frames during
  //- the ~0.5 s splash fade never gets that frame, so the element stays in
  //- `-leave-from -leave-active` at opacity 1 — and this backdrop is opaque,
  //- fixed, inset-0, z-150. The result is a featureless dark rectangle covering
  //- a perfectly healthy, running game, forever: the "black screen" reported
  //- from screenshot tools and playtest recordings. Frames stop exactly there
  //- for a background/occluded tab, a hidden or offscreen iframe, and any
  //- headless capture or session-recording harness that doesn't drive the
  //- compositor — and the logo (z-200) usually unmounts a frame earlier, which
  //- is why the stuck frame has no logo on it either.
  //-
  //- Timers fire in all of those cases (throttled to ~1 Hz when hidden, but they
  //- fire), so the splash now always clears — worst case it pops instead of
  //- fading. Anything added here that hides the game MUST stay timer-driven.
  div.splash-backdrop.no-os-ui(
    v-if="!backdropGone"
    :class="{ 'splash-backdrop--out': backdropHidden }"
    :style="backdropStyle"
  )

  //- The logo, the loading bar and its percentage are the STATIC splash in
  //- index.html (public/js/loader-bar.js, owner 2026-12-16): it is on screen from
  //- the first paint and runs on a clock, so nothing swaps or jumps when Vue
  //- mounts. This component only decides WHEN loading is done (`finish`).
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'

/** The static loader's hand-off (public/js/loader-bar.js). */
type StaticLoader = { finish: (cb: () => void) => void; setHint: (s: string) => void }
const staticLoader = (): StaticLoader | undefined => (window as unknown as { __mlLoader?: StaticLoader }).__mlLoader
import { useI18n } from 'vue-i18n'
import useAssets, { SPLASH_CAP_MS } from '@/use/useAssets'
import { prependBaseUrl } from '@/utils/function'
import { stopLoading, startGameplay } from '@/use/useCrazyGames'
import { armFirstLoadInterstitial, notifySplashGone } from '@/use/useFirstLoadInterstitial'
import { startIntroFlow } from '@/use/useIntro'
import { markLoaderGone } from '@/use/useLoaderGone'

const { t } = useI18n()

// Full-screen arena backdrop behind the loading logo. Bound inline (not a CSS
// url) so it goes through `prependBaseUrl` and resolves on base-path builds
// (e.g. GitHub Pages `/merge-legions/`). The `.splash-backdrop` colour stays
// as the fallback and shows through until the bitmap decodes.
const backdropStyle = {
  backgroundImage: `url(${prependBaseUrl('images/legion/splash-bg.webp')})`
}

const { loadingProgress, preloadAssets } = useAssets()
const progress = computed(() => loadingProgress.value)

void preloadAssets()

// First-load interstitial — kept ON for GamePix only. GameDistribution and
// GameMonetize were intentionally removed: the post-splash ad placement on
// those networks was producing borderline-incidental-click impressions (the
// player taps "play" expecting the game and lands on an ad). Their required
// placement is the first-play one in `useFirstStartInterstitial`.
// GamePix portal QA requires the post-load ad, so its arm stays.
// Every env read is a static literal so Rollup DCEs the entire branch (helper
// module included) on other platform builds — same pattern as the Playgama /
// GamePix loading signals further down.
if (import.meta.env.VITE_APP_GAMEPIX === 'true') {
  armFirstLoadInterstitial()
}

const done = ref(false)
const backdropHidden = ref(false)
// `backdropGone` = removed from the DOM. `backdropHidden` only STARTS the fade
// (a CSS class); a timer one fade-length later does the unmount. See the
// template header for why this is not a `<Transition>`.
const backdropGone = ref(false)
// Keep in sync with the `transition-duration` in the <style> block.
const BACKDROP_FADE_MS = 400
let backdropGoneId: number | null = null

// Start the fade → unmount one fade-length later. `+ 80 ms` of slack so a
// frame-starved page still gets the element out even if the CSS transition
// never visibly ran (it pops instead of fading — always better than a splash
// that outlives the game).
watch(backdropHidden, (hidden) => {
  if (!hidden || backdropGoneId !== null) return
  backdropGoneId = window.setTimeout(() => { backdropGone.value = true }, BACKDROP_FADE_MS + 80)
})

let settleFallbackId: number | null = null

onMounted(() => {
  // "Taking long?" — the static bar shows it after 8 s held at 95 %.
  staticLoader()?.setHint(t('loading.tooLong'))

  // Hard fallback so the splash always clears, even if the asset loader
  // never reports 100% (offline / blocked images / dropped requests). It sits
  // AFTER the loader's own cap: at 4 s it used to fire first on exactly the
  // slow links the loader waits for, and faded the splash over a scene that
  // had not rendered yet (roadmap #14).
  settleFallbackId = window.setTimeout(() => {
    if (!done.value) done.value = true
  }, SPLASH_CAP_MS + 3000)
})
onUnmounted(() => {
  if (settleFallbackId !== null) clearTimeout(settleFallbackId)
  if (backdropGoneId !== null) clearTimeout(backdropGoneId)
})

// `immediate: true` fires the handler with the current value the moment
// the watcher is set up. Without it, an asset loader that already reports
// 100% (instant boots, especially on localhost) never trips the watcher
// and the splash sits around for the full 4s `settleFallbackId` window.
watch(progress, (val) => {
  if (val >= 100 && !done.value) {
    setTimeout(() => { done.value = true }, 100)
  }
}, { immediate: true })

let cgLoadSignaled = false
const signalGameReadyToCG = () => {
  if (cgLoadSignaled) return
  cgLoadSignaled = true
  try {
    // Hot-loading is done and we boot straight into the arena → close the CG
    // loading phase AND flag gameplay as started. We deliberately do NOT pair a
    // gameplayStop() with the basic launch; only the CG full release stops it
    // on menus (see useModalGameplayGate). Both wrappers no-op off CrazyGames.
    stopLoading()
    startGameplay()
  } catch (e) { console.warn('[FLogoProgress] CG ready-to-play failed', e) }
}

// Playgama's `game_ready` is certification-mandatory — fire it on the same
// splash-resolved edge as CG's loadingStop. The plugin guards the message
// internally so it fires once even if the watcher re-triggers.
//
// Gate uses the inline `import.meta.env.VITE_APP_*` literal (NOT the
// `isPlaygama` re-export from `useUser`) so Rollup can statically
// eliminate the dynamic-import branch on non-Playgama builds. The
// cross-module constant propagation isn't reliable enough for the
// re-exported `const` to be recognised as a build-time literal, and
// without DCE every build picks up a ~5 KB lazy `playgamaPlugin` chunk
// it never loads. Same pattern in `main.ts`.
let playgamaLoadSignaled = false
const signalGameReadyToPlaygama = () => {
  if (playgamaLoadSignaled) return
  if (import.meta.env.VITE_APP_PLAYGAMA !== 'true') return
  playgamaLoadSignaled = true
  void import('@/utils/playgamaPlugin').then(({ playgamaGameLoadingStop }) => {
    try { playgamaGameLoadingStop() }
    catch (e) { console.warn('[FLogoProgress] Playgama game_ready failed', e) }
  })
}

// Feed the Bridge's own loading logo. v2 moved this off the deleted
// `bridge.game` module onto `bridge.setGameLoadingProgress(percent)`, and the
// Bridge renders that overlay BY DEFAULT on every platform except Yandex/Y8
// (`disableLoadingLogo` in the config would suppress it). We deliberately keep
// it — it is Playgama's own branding on their own portal, and suppressing a
// portal's loading UI is the kind of deviation a reviewer notices — but an
// overlay stuck at 0% while our splash loads underneath is worse than no
// overlay, so it gets the real number.
//
// Rounded + deduped: `progress` ticks on every asset, and each report walks
// the Bridge's DOM overlay.
let playgamaProgressPromise: Promise<typeof import('@/utils/playgamaPlugin')> | null = null
let lastReportedProgress = -1
if (import.meta.env.VITE_APP_PLAYGAMA === 'true') {
  watch(progress, (val) => {
    const pct = Math.max(0, Math.min(100, Math.round(val)))
    if (pct === lastReportedProgress) return
    lastReportedProgress = pct
    if (!playgamaProgressPromise) playgamaProgressPromise = import('@/utils/playgamaPlugin')
    void playgamaProgressPromise
      .then(({ playgamaSetLoadingProgress }) => playgamaSetLoadingProgress(pct))
      .catch(() => undefined)
  }, { immediate: true })
}

// GamePix's `gameLoaded` is the analogous certification-critical edge —
// the toolkit's pause/resume self-test requires a complete
// `customLoading → gameLoading(0..100) → gameLoaded` chain or
// `processLoadingEvent` dies on every pause click. The plugin guards the
// `gameLoaded` fire internally so re-triggering is harmless. Same
// `import.meta.env` literal pattern as the Playgama branch above so
// non-GamePix builds DCE the dynamic-import entirely.
let gamepixLoadSignaled = false
const signalGameReadyToGamepix = () => {
  if (gamepixLoadSignaled) return
  if (import.meta.env.VITE_APP_GAMEPIX !== 'true') return
  gamepixLoadSignaled = true
  void import('@/utils/gamepixPlugin').then(({ gamePixGameLoadingStop }) => {
    try { gamePixGameLoadingStop() }
    catch (e) { console.warn('[FLogoProgress] GamePix gameLoaded failed', e) }
  })
}

// Yandex's `LoadingAPI.ready()` is certification-mandatory — fire it on the
// same splash-resolved edge as CG / Playgama / GamePix. Cert text: "At the
// moment when the user can start playing the game, the LoadingAPI.ready()
// method from Game Ready must be called." The plugin guards the call
// internally so re-triggering is harmless. Same `import.meta.env` literal
// pattern as the platform branches above so non-Yandex builds DCE the
// dynamic-import entirely.
let yandexLoadSignaled = false
const signalGameReadyToYandex = () => {
  if (yandexLoadSignaled) return
  if (import.meta.env.VITE_APP_YANDEX !== 'true') return
  yandexLoadSignaled = true
  void import('@/utils/yandexPlugin').then(({ yandexLoadingReady }) => {
    try { yandexLoadingReady() }
    catch (e) { console.warn('[FLogoProgress] Yandex LoadingAPI.ready failed', e) }
  })
}

// Poki's `gameLoadingFinished()` is the ONE strictly-required SDK call — every
// byte transferred before it counts toward the load-size metric P4D reports.
// Same splash-resolved edge as CG's `loadingStop` / Playgama's `game_ready` /
// GamePix's `gameLoaded` / Yandex's `LoadingAPI.ready()`; the plugin guards it
// internally so a re-trigger is harmless.
//
// `notifyPortalGameLive()` rides along on the same edge: this game boots straight
// into a live arena, so "the splash is gone" IS "the simulation is running".
// That opens the gameplay bracket — which the plugin then HOLDS until the
// player's first trusted gesture, so nothing is reported for a player who has
// not touched anything yet. See `usePortalGameplay.ts`.
//
// Same `import.meta.env` literal pattern as the branches above so non-Poki
// builds DCE the dynamic import entirely (this component is in the obfuscator's
// exclude list, which is what keeps the `'@/…'` specifier resolvable).
let pokiLoadSignaled = false
const signalGameReadyToPoki = () => {
  if (pokiLoadSignaled) return
  if (import.meta.env.VITE_APP_POKI !== 'true') return
  pokiLoadSignaled = true
  void import('@/utils/pokiPlugin').then(({ pokiGameLoadingFinished }) => {
    try { pokiGameLoadingFinished() }
    catch (e) { console.warn('[FLogoProgress] Poki gameLoadingFinished failed', e) }
  })
  void import('@/use/usePortalGameplay').then(({ notifyPortalGameLive }) => {
    try { notifyPortalGameLive() }
    catch (e) { console.warn('[FLogoProgress] Poki game-live signal failed', e) }
  })
}

watch(done, (isDone) => {
  if (isDone) {
    // The static bar fills its last 5 % and fades (timer-driven), then the game
    // goes live. Without it (tests, dev routes) the old 150 ms beat.
    const loader = staticLoader()
    const goLive = (fn: () => void): void => { if (loader) loader.finish(fn); else window.setTimeout(fn, 150) }
    goLive(() => {
      backdropHidden.value = true
      signalGameReadyToCG()
      signalGameReadyToPlaygama()
      signalGameReadyToGamepix()
      signalGameReadyToYandex()
      signalGameReadyToPoki()
      // Triggers the GamePix first-load interstitial (no-op on other builds
      // — the orchestrator was never armed). GD / GameMonetize used to share
      // this fire but were removed above. Runs alongside the platform
      // `game_ready` / `gameLoaded` signals so the ad lands immediately once
      // the splash is gone and the SDK is fillable.
      // #intro: decide (first-timer? focus?) and play the story or offer Start.
      // First: it raises its hold synchronously, so the first-load ad below waits for it.
      void startIntroFlow()
      notifySplashGone()
      markLoaderGone()
    })
  }
})
</script>

<style scoped lang="sass">
.no-os-ui
  caret-color: transparent
  user-select: none
  -webkit-user-select: none
  -webkit-touch-callout: none
  -webkit-tap-highlight-color: transparent

  &, & *
    -webkit-user-drag: none

// The two fades below are the former `splash-fade` / `logo-fade` <Transition>
// leaves, re-expressed as state classes. Same durations, same easing, same
// end state — but the element's removal is a `setTimeout`, not a
// `transitionend` that a frame-starved page never delivers.
.splash-backdrop
  position: fixed
  inset: 0
  z-index: 150
  background-color: #121831
  background-repeat: no-repeat
  background-position: center
  background-size: cover
  transition: opacity 0.4s ease-out

.splash-backdrop--out
  opacity: 0
  pointer-events: none

</style>
