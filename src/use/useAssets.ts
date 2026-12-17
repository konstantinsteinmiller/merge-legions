import { ref } from 'vue'
import { whenLoaderGone } from '@/use/useLoaderGone'
import { prependBaseUrl } from '@/utils/function'

// merge-legions draws all gameplay art programmatically (via Canvas 2D)
// and uses inline SVG for HUD icons, so the asset preloader is intentionally
// empty. SFX are decoded on first play (see `useSound.ts`); the splash
// screen exits as soon as the JS bundle is parsed.

const loadingProgress = ref(100)
const areAllAssetsLoaded = ref(true)

export const resourceCache = {
  images: new Map<string, HTMLImageElement>(),
  audio: new Map<string, HTMLAudioElement>(),
  audioBuffers: new Map<string, AudioBuffer>()
}

let sharedAudioCtx: AudioContext | null = null
let resumeListenerArmed = false
/** Counts every active reason the audio layer should be globally
 *  silent. The single driver is now `useGamePauseAudio`, which holds one
 *  slot for the whole `isGamePaused` gate (ad mid-show, tab hidden,
 *  platform SDK pause, app modal). Each `suspendAllAudio()` increments,
 *  each `resumeAllAudio()` decrements; the AudioContext only resumes when
 *  the counter hits 0 — so an overlapping suspend (e.g. modal opened
 *  during an ad) can never re-unmute early. */
let suspendDepth = 0

export const getAudioContext = (): AudioContext | null => {
  if (sharedAudioCtx) return sharedAudioCtx
  const Ctor = (window as any).AudioContext || (window as any).webkitAudioContext
  if (!Ctor) return null
  try {
    sharedAudioCtx = new Ctor() as AudioContext
  } catch {
    return null
  }
  armResumeOnGesture()
  return sharedAudioCtx
}

/** True while engine audio is globally suspended (an ad is on-screen, the
 *  tab is hidden, etc.). SFX entry points (`useSound`) read this to refuse
 *  starting a new one-shot during an ad — so nothing leaks past the mute. */
export const isAudioSuspended = (): boolean => suspendDepth > 0

const armResumeOnGesture = (): void => {
  if (resumeListenerArmed) return
  resumeListenerArmed = true
  const resume = () => {
    if (sharedAudioCtx && sharedAudioCtx.state === 'suspended' && suspendDepth === 0) {
      void sharedAudioCtx.resume()
    }
  }
  window.addEventListener('pointerdown', resume, { once: true })
  window.addEventListener('keydown', resume, { once: true })
}

/** Bookkeeping for HTMLAudio elements (music, fallback SFX path) so
 *  the suspend/resume helpers can pause + restart them alongside the
 *  Web Audio context. Loops register on creation in useSound. */
const trackedAudioElements = new Set<HTMLAudioElement>()
const pausedByGlobalSuspend = new WeakSet<HTMLAudioElement>()

export const registerHtmlAudio = (el: HTMLAudioElement) => {
  trackedAudioElements.add(el)
}
export const unregisterHtmlAudio = (el: HTMLAudioElement) => {
  trackedAudioElements.delete(el)
  pausedByGlobalSuspend.delete(el)
}

/** Suspend all engine audio — Web Audio context goes to `suspended`
 *  and any registered HTMLAudio element is paused (and remembered so a
 *  later resume can restart only the ones we actually paused). Stacks:
 *  multiple `suspendAllAudio()` calls require matching `resume` calls
 *  before audio plays again. */
export const suspendAllAudio = (): void => {
  suspendDepth += 1
  if (sharedAudioCtx && sharedAudioCtx.state === 'running') {
    void sharedAudioCtx.suspend()
  }
  for (const el of trackedAudioElements) {
    if (!el.paused) {
      pausedByGlobalSuspend.add(el)
      try { el.pause() } catch { /* ignore */ }
    }
  }
}

export const resumeAllAudio = (): void => {
  suspendDepth = Math.max(0, suspendDepth - 1)
  if (suspendDepth > 0) return
  if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume()
  }
  for (const el of trackedAudioElements) {
    if (pausedByGlobalSuspend.has(el)) {
      pausedByGlobalSuspend.delete(el)
      void el.play().catch(() => { /* autoplay blocked / element gone */ })
    }
  }
}

// ─── Active one-shot SFX registry ─────────────────────────────────────────
// Transient one-shot SFX (the Web Audio fast path in `useSound`) play on the
// shared AudioContext and aren't HTMLAudio elements, so the suspend gate only
// FREEZES them via `ctx.suspend()`. On an early gate-drop they'd resume and
// tail audibly under an ad. We track them so an ad can hard-STOP them outright.
const activeOneShotSources = new Set<AudioBufferSourceNode>()

/** Register a one-shot Web Audio source so `killOneShotSfx()` can stop it.
 *  Auto-removes itself when the source finishes. */
export const registerOneShotSource = (source: AudioBufferSourceNode): void => {
  activeOneShotSources.add(source)
  source.addEventListener('ended', () => activeOneShotSources.delete(source), { once: true })
}

/**
 * Hard-stop EVERY in-flight one-shot SFX so nothing tails into an ad — called
 * right before an interstitial / rewarded ad is requested. Covers:
 *   • Web Audio one-shots  (stopped outright), and
 *   • non-looping tracked HTMLAudio (the decode-fallback one-shots) — paused
 *     AND dropped from the auto-resume set so the gate's resume can't restart
 *     them under or after the ad.
 * Intentionally leaves the bg music (HTMLAudio with `loop=true` → owned by
 * `forceStopMusic`) and the gameplay Web Audio LOOP (owned by the scene's
 * pause watcher) alone, so each is restored by its proper lifecycle.
 */
export const killOneShotSfx = (): void => {
  for (const s of [...activeOneShotSources]) {
    try { s.stop() } catch { /* already ended */ }
    activeOneShotSources.delete(s)
  }
  for (const el of trackedAudioElements) {
    if (el.loop) continue // bg music — forceStopMusic owns its stop/restart
    pausedByGlobalSuspend.delete(el)
    if (!el.paused) { try { el.pause() } catch { /* ignore */ } }
  }
}

// Visibility-driven suspend used to live here (`armVisibilitySuspend`). It
// moved into the unified pause gate: `useGamePause` owns the
// `visibilitychange` listener (flipping `isVisibilityHidden`) and
// `useGamePauseAudio` suspends/resumes audio off that gate for ALL builds —
// so there is one suspend driver instead of two overlapping ones.

// ⚠️ TEMP TEST HARNESS (remove before commit) — exposes the live audio state
// so the Chrome MCP can assert "no sound during the fake interstitial". Reads
// the module-private AudioContext + tracked-element registry that aren't
// otherwise observable from the page. Paired with `window.__testInterstitial`
// / `window.__audioDebug` in `useAds.ts`.
export const __audioDebugSnapshot = () => ({
  audioCtxState: sharedAudioCtx ? sharedAudioCtx.state : 'none',
  suspendDepth,
  trackedAudioCount: trackedAudioElements.size,
  trackedAudioPaused: [...trackedAudioElements].map((e) => e.paused),
  anyTrackedAudioPlaying: [...trackedAudioElements].some((e) => !e.paused),
  activeOneShotSfx: activeOneShotSources.size
})

export const getCachedImage = (src: string): HTMLImageElement => {
  // Route every bitmap src through `prependBaseUrl` so the URL matches
  // the build's base. Critical for wavedash (and any other build that
  // ships with `--base=./`) where the CDN serves the bundle under a
  // hashed path prefix — bare `/images/foo.webp` 404s against the CDN
  // root, but `<base>/images/foo.webp` hits the build folder. Cache
  // keys off the prefixed URL so multiple callers (one passing the
  // leading slash, another not) still hit the same entry after the
  // helper's normalisation.
  const prefixed = prependBaseUrl(src)
  const existing = resourceCache.images.get(prefixed)
  if (existing) return existing
  const img = new Image()
  img.src = prefixed
  resourceCache.images.set(prefixed, img)
  return img
}

const pendingDecodes = new Map<string, Promise<AudioBuffer | null>>()

/**
 * Sound files load at the lower tier (owner 2026-12-16: "middle priority").
 * `fetch` offers only high / low / auto — Chrome's Medium cannot be asked for —
 * so the background loads (the SFX warm-up, the music) use `low`: behind the
 * urgent post-load set (coach hand, popup chunks, FX sheet: High), ahead of
 * prefetches (Lowest). A sound fetched because it must play NOW keeps `auto`.
 */
export type AudioFetchPriority = 'low' | 'auto'
export const audioFetch = (src: string, priority: AudioFetchPriority): Promise<Response> =>
  fetch(src, { priority } as RequestInit)

export const loadAudioBuffer = async (src: string, priority: AudioFetchPriority = 'auto'): Promise<AudioBuffer | null> => {
  const cached = resourceCache.audioBuffers.get(src)
  if (cached) return cached
  const existing = pendingDecodes.get(src)
  if (existing) return existing

  const ctx = getAudioContext()
  if (!ctx) return null

  const promise = (async () => {
    try {
      const res = await audioFetch(src, priority)
      if (!res.ok) return null
      const arrayBuffer = await res.arrayBuffer()
      const buffer = await ctx.decodeAudioData(arrayBuffer)
      resourceCache.audioBuffers.set(src, buffer)
      return buffer
    } catch (e) {
      console.warn(`[assets] decodeAudioData failed for ${src}`, e)
      return null
    } finally {
      pendingDecodes.delete(src)
    }
  })()
  pendingDecodes.set(src, promise)
  return promise
}

// ─── Critical art-asset preload ────────────────────────────────────────
// The only bitmaps MergeLegions needs decoded BEFORE first paint. Everything
// else in the HUD/arena is DOM + inline SVG (or a drop-in override that renders
// a vector fallback until its bitmap is confirmed), so this list stays tiny.
const CRITICAL_IMAGE_SRCS: ReadonlyArray<string> = [
  // Coin sprite — the wallet badge (IconCoin) and coin-fly VFX (useCoinExplosion)
  // paint it immediately.
  '/images/props/coin_128x128.webp',
  // Splash logo — decoded before the splash mounts so the FLogoProgress
  // <img> never paints a blank box on first frame.
  '/images/logo/logo_256x256.webp'
]

/** Block until `img.complete && naturalWidth > 0` (success) or `error`
 *  fires (failure). Cached images that already decoded resolve
 *  synchronously on the next microtask. */
const decodeImage = (src: string): Promise<void> => {
  const img = getCachedImage(src)
  if (img.complete && img.naturalWidth > 0) return Promise.resolve()
  return new Promise<void>(resolve => {
    const done = () => {
      img.removeEventListener('load', done)
      img.removeEventListener('error', done)
      resolve()
    }
    img.addEventListener('load', done, { once: true })
    img.addEventListener('error', done, { once: true })
  })
}

// ─── Off-hot-path background warm-up ───────────────────────────────────────
// Runs ONCE, only after the splash has hidden (hot path fully done + first
// paint), so it never contends with first-frame work: warm the gameplay SFX
// (they decode on first play anyway; this just smooths the opening burst).
//
// The old Epicrolla renderer warm-up (iso grid-tiles / props / ball skins /
// parchment ribbon via useEpicArt + useEpicSkins) was removed: MergeLegions
// renders the arena in the DOM, none of those bitmaps ship, and warming them
// only fired a wall of 404s that CrazyGames' resource audit flagged. The
// parchment ribbon that IS used (FReward) loads via its own CSS background.
let backgroundWarmStarted = false

const runBackgroundWarmup = (): void => {
  if (backgroundWarmStarted) return
  backgroundWarmStarted = true
  void (async () => {
    try {
      // Sound is never part of the first load (owner 2026-12-16): not before
      // the loading screen is gone, whatever released the warm-up.
      await whenLoaderGone
      const sp = await import('@/use/useSoundPreload')
      await sp.preloadGameplaySounds()
    } catch { /* non-critical */ }
  })()
}

// ─── The splash gate (roadmap #14) ─────────────────────────────────────────
// The splash used to resolve on the two bitmaps above (and a hard 4 s timer),
// so on a slow link it faded long before the scene had even rendered: on a
// throttled first visit the HUD plates, every portrait, the walkers and the
// arena backdrop all arrived 11–12 s AFTER the fade (measured). Now the splash
// stays until the game scene reports its first screen dressed: the scene
// registers every asset that screen (and, for a first-timer, the intro) will
// show with `trackSplashAsset`, the bar counts them, and `markSceneReady()`
// opens the gate. Music and SFX stay behind it, as before.

/** Longest the splash waits for the scene before it gives up and shows it anyway. */
// (Fast 3G, cold cache, desktop: the first screen is in at ~27 s; the cap is
// for links slower than that, where the stall hint already shows.)
export const SPLASH_CAP_MS = 40000
// Two stages share the bar: the boot (the critical bitmaps and the scene's own
// code) fills the first BOOT_SHARE, the scene's first screen the rest. Without
// the split the bar ran to 99 % on the two boot bitmaps and then stood still
// while the scene's code and art loaded (measured: 16 s at 99 %).
const BOOT_SHARE = 0.2
const gate = { boot: { total: 0, done: 0 }, scene: { total: 0, done: 0 } }
let gateOpen = false
let progressFloor = 0
const reportGate = (): void => {
  if (gateOpen) return
  const part = (g: { total: number; done: number }): number => (g.total > 0 ? g.done / g.total : 0)
  const pct = Math.floor((BOOT_SHARE * part(gate.boot) + (1 - BOOT_SHARE) * part(gate.scene)) * 99)
  // Never backwards (the scene's total grows as it registers more), never 100
  // before the gate opens.
  progressFloor = Math.max(progressFloor, Math.min(99, pct))
  loadingProgress.value = progressFloor
}
/** Count one asset into the splash's bar: `boot` before the scene, else the scene's first screen. */
export const trackSplashAsset = <T>(p: Promise<T>, stage: 'boot' | 'scene' = 'scene'): Promise<T> => {
  if (gateOpen) return p
  const g = gate[stage]
  g.total += 1
  reportGate()
  const settle = (): void => { g.done += 1; reportGate() }
  p.then(settle, settle)
  return p
}
let resolveScene: (() => void) | null = null
const sceneReady = new Promise<void>((done) => { resolveScene = done })
/** The game scene's first screen is dressed: the splash may go. Idempotent. */
export const markSceneReady = (): void => { resolveScene?.(); resolveScene = null }
/** Settles when the splash gate has opened (the scene is on screen). */
let resolveOpened: (() => void) | null = null
export const whenSplashGateOpen = new Promise<void>((done) => { resolveOpened = done })
/** Dev routes (the art bench, the playground, the labs) have no scene to wait for. */
const bootsIntoScene = (): boolean => {
  if (typeof window === 'undefined') return false
  return !/#\/(art-sheets|playground|legion-arena-lab|units|legion-lessons-lab)\b/.test(window.location.hash)
}
/** Decode one image URL (cache-warm: resolves at once when already decoded). */
export const decodeSrc = (src: string): Promise<void> => {
  if (typeof Image === 'undefined') return Promise.resolve()
  // Kept referenced: a decoded image nobody holds may be dropped from the
  // memory cache, and the <img> that shows it later fetches and decodes again.
  const cached = resourceCache.images.get(src)
  if (cached?.complete && cached.naturalWidth > 0) return Promise.resolve()
  const img = cached ?? new Image()
  if (!cached) {
    img.src = src
    resourceCache.images.set(src, img)
  }
  return img.decode().catch(() => undefined)
}

export default () => {
  const preloadAssets = async (): Promise<void> => {
    loadingProgress.value = 0
    areAllAssetsLoaded.value = false
    // Drop-in art overrides (art-todo.md) — probed in parallel, never awaited:
    // the vector fallbacks render until a bitmap is confirmed decodable. These
    // are MergeLegions's OWN optional unit/projectile art, not Epicrolla props.
    //
    // #hot-1: not before the scene's own code has arrived — on a slow link the
    // probes otherwise share the line with the LegionScene chunk (≈ 213 kB
    // gzipped) and the first frame waits for both. `main.ts` starts that chunk
    // at boot; the scene then dresses itself (`FIRST_SCREEN_KIT` + these).
    // #14: no broad "first wave" art probe here any more. ~60 slots fetched the
    // moment the scene's code arrived (every league badge, the other arenas,
    // the meta and status icons) and shared the link with the first screen,
    // which then finished ~9 s later on Fast 3G. The scene now probes what it
    // shows (its units, the coming battle) and `artSrc` probes whatever else
    // renders, on demand; everything else follows `releaseDeferredLoading()`.
    void trackSplashAsset(import('@/views/LegionScene.vue'), 'boot')
      .catch(() => undefined)
    // ── HOT PATH ── Just the two critical bitmaps (coin + splash logo). The
    // arena/HUD is DOM + inline SVG, so there's no renderer texture set to warm.
    // (The Epicrolla iso-renderer's grid-tile/prop/ball-skin warm-up was removed
    // — those bitmaps aren't shipped and only 404'd; see CRITICAL_IMAGE_SRCS.)
    //
    // `Promise.allSettled` swallows individual asset errors so a 404 on one
    // bitmap doesn't strand the splash screen.
    const imageTasks = CRITICAL_IMAGE_SRCS.map((src) => trackSplashAsset(decodeImage(src), 'boot'))
    await Promise.allSettled(imageTasks)
    // #14: then the scene's own first screen (it registers its assets as it
    // mounts), capped so a scene that never reports cannot strand the splash.
    if (bootsIntoScene()) {
      await Promise.race([sceneReady, new Promise<void>((done) => window.setTimeout(done, SPLASH_CAP_MS))])
    }
    gateOpen = true
    resolveOpened?.()
    loadingProgress.value = 100
    areAllAssetsLoaded.value = true
    // #hot-1: the off-path warm-up (remaining art probes + SFX decode) waits
    // for the scene's first interactive frame — `releaseDeferredLoading()`,
    // called by LegionScene — so it never shares the link with the scene's
    // own code and UI kit. The timer is only a net for a scene that never calls.
    if (typeof window !== 'undefined') window.setTimeout(releaseDeferredLoading, DEFERRED_NET_MS)
  }

  return {
    loadingProgress,
    areAllAssetsLoaded,
    preloadAssets,
    resourceCache
  }
}

const DEFERRED_NET_MS = 20000
let deferredReleased = false
/**
 * #hot-1 — release everything the first screen does not need: the remaining
 * art slots (bosses, higher ranks, effects) and then the SFX decode. Idempotent.
 */
export const releaseDeferredLoading = (): void => {
  if (deferredReleased) return
  deferredReleased = true
  void import('@/use/useArtOverrides').then((m) => m.releaseArtProbe()).catch(() => {})
  scheduleBackgroundWarmup()
}

/** Schedule the off-hot-path warm-up on the first idle slot (rIC), falling back
 *  to a short timeout. Runs after the current frame so first paint isn't hit. */
const scheduleBackgroundWarmup = (): void => {
  if (typeof window === 'undefined') { runBackgroundWarmup(); return }
  const ric = (window as any).requestIdleCallback as
    | ((cb: () => void, opts?: { timeout: number }) => number)
    | undefined
  if (typeof ric === 'function') ric(() => runBackgroundWarmup(), { timeout: 3000 })
  else setTimeout(runBackgroundWarmup, 0)
}
