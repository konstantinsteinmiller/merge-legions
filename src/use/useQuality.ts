/**
 * Graphics quality for weak devices (#perf-1, 2026-12-13).
 *
 * One switch, `lowFx`, read by the battle: it pauses the ambient CSS
 * animations around a fight (backdrop fog/portal, HUD, side panels), stops the
 * unit layer's idle bob and status motion, and thins the particles. It never
 * lowers the render resolution (the sharpness rule: never below the display's
 * own pixel ratio).
 *
 * `lowFx` is on when the player picks "Reduced" in Options, or on "Auto"
 * (the default) when the device looks weak:
 *   • at boot: a software / known-weak GPU in the WebGL renderer string, no
 *     WebGL at all, or ≤ 2 GB memory / ≤ 2 cores;
 *   • while playing: a median battle frame slower than 25 fps (the watchdog),
 *     remembered on this device so the next session starts reduced.
 * `?gfx=reduced|full` forces a tier for testing and turns the watchdog off,
 * so a full-vs-reduced A/B is never quietly flipped mid-measurement.
 *
 * #perf-2 (2026-12-14), a second step for the weakest devices: when battles
 * still run under 25 fps on the reduced tier, `lowRes` draws the battle canvas
 * at 1 canvas pixel per CSS pixel instead of the display's ratio (the owner's
 * call in roadmap #perf-2: "it's ok to draw less … a smaller drawn viewport").
 * Only that canvas: the DOM, the backdrop and every text stay at full
 * resolution, and the full tier never gets it. Remembered like the first step;
 * picking a mode in Options starts over. `?gfx=lowres` forces both steps.
 *
 * Device-local on purpose (plain localStorage, never the cloud save): a phone's
 * verdict must not follow the player onto their desktop.
 */
import { computed, ref, watch, type Ref } from 'vue'

export type GraphicsMode = 'auto' | 'full' | 'reduced'
export const GRAPHICS_MODES: readonly GraphicsMode[] = ['auto', 'full', 'reduced']

const MODE_KEY = 'merge-legions_graphics'
const VERDICT_KEY = 'merge-legions_graphics_weak'

const read = (k: string): string | null => {
  try { return localStorage.getItem(k) } catch { return null }
}
const write = (k: string, v: string): void => {
  try { localStorage.setItem(k, v) } catch { /* storage blocked: session only */ }
}

const urlParam = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('gfx')
const urlForced: GraphicsMode | null = urlParam === 'reduced' || urlParam === 'lowres' ? 'reduced' : urlParam === 'full' ? 'full' : null

const stored = read(MODE_KEY)
export const graphicsMode: Ref<GraphicsMode> = ref(
  stored === 'full' || stored === 'reduced' ? stored : 'auto'
)

export const setGraphicsMode = (m: GraphicsMode): void => {
  graphicsMode.value = m
  write(MODE_KEY, m)
  // a fresh choice starts the low-resolution step over
  if (lowResWeak.value) { lowResWeak.value = false; write(LOWRES_KEY, '0') }
  samples.length = 0
}

// ─── Boot-time device check ─────────────────────────────────────────────────
/** GPU strings that mean a software rasteriser or a GPU too weak for the arena. */
const WEAK_GPU = [
  /swiftshader/i, /llvmpipe/i, /softpipe/i, /software/i, /microsoft basic render/i,
  // Midgard T6xx–T8xx (a Mali-T860 tablet ran 4–7 fps, #perf-2) and the first Bifrosts
  /mali-[47]\d{2}\b/i, /mali-t[678]\d{2}/i, /mali-g(31|51|52|71|72)\b/i,
  /adreno \(tm\) [345]\d{2}\b/i, /powervr sgx/i, /powervr rogue g[e6]/i,
  /intel\(r\) (hd|uhd) graphics (2000|2500|3000|4000|400|405|500|505|600|605)\b/i,
  /intel\(r\) hd graphics$/i, /gma \d/i
]

export interface DeviceProbe { renderer: string | null; webgl: 0 | 1 | 2; memory: number | null; cores: number | null; ua: string }

const probeDevice = (): DeviceProbe => {
  const nav = typeof navigator !== 'undefined' ? navigator : null
  const out: DeviceProbe = {
    renderer: null,
    webgl: 0,
    memory: (nav as (Navigator & { deviceMemory?: number }) | null)?.deviceMemory ?? null,
    cores: nav?.hardwareConcurrency ?? null,
    ua: nav?.userAgent ?? ''
  }
  if (typeof document === 'undefined') return out
  try {
    const c = document.createElement('canvas')
    const gl = (c.getContext('webgl2') as WebGLRenderingContext | null) ?? null
    const gl1 = gl ?? (c.getContext('webgl') as WebGLRenderingContext | null)
    out.webgl = gl ? 2 : gl1 ? 1 : 0
    if (gl1) {
      const ext = gl1.getExtension('WEBGL_debug_renderer_info')
      out.renderer = String(ext ? gl1.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl1.getParameter(gl1.RENDERER))
      gl1.getExtension('WEBGL_lose_context')?.loseContext()
    }
  } catch { /* no WebGL */ }
  return out
}

/** Pure: does this probe describe a weak device? (exported for tests) */
export const isWeakDevice = (p: DeviceProbe): boolean => {
  if (p.webgl === 0) return true
  if (p.renderer && WEAK_GPU.some((re) => re.test(p.renderer!))) return true
  if (p.memory !== null && p.memory <= 2) return true
  if (p.cores !== null && p.cores <= 2) return true
  // Chromebooks with an integrated GPU and little memory
  if (/CrOS/.test(p.ua) && p.memory !== null && p.memory <= 4) return true
  return false
}

let probed: boolean | null = null
const bootWeak = (): boolean => {
  if (probed === null) probed = isWeakDevice(probeDevice())
  return probed
}

// ─── The watchdog: median battle frame ──────────────────────────────────────
const watchdogWeak = ref(read(VERDICT_KEY) === '1')
const LOWRES_KEY = 'merge-legions_graphics_lowres'
const lowResWeak = ref(read(LOWRES_KEY) === '1')
const WINDOW = 120
const SLOW_MS = 40 // 25 fps
const samples: number[] = []

/**
 * Feed one battle frame (seconds). Ignores stalls (a hidden tab, an ad, a GC
 * hiccup over 250 ms). After WINDOW frames, a median slower than 25 fps
 * switches Auto to reduced and remembers it on this device; on the reduced
 * tier (Auto-weak or picked), a second slow verdict turns on `lowRes`.
 */
export const noteBattleFrame = (dt: number): void => {
  noteFxFrame(dt)
  if (urlForced || lowResWeak.value || graphicsMode.value === 'full') return
  const ms = dt * 1000
  if (ms <= 0 || ms > 250) return
  samples.push(ms)
  if (samples.length < WINDOW) return
  const sorted = [...samples].sort((a, b) => a - b)
  samples.length = 0
  if (sorted[sorted.length >> 1]! <= SLOW_MS) return
  if (!lowFx.value) {
    watchdogWeak.value = true
    write(VERDICT_KEY, '1')
  } else {
    lowResWeak.value = true
    write(LOWRES_KEY, '1')
  }
}

// ─── The play watchdog: any gameplay frame under 20 fps (2026-12-20) ────────
//
// The battle watchdog above only hears battle frames. The 0.6.0 playtests had
// phones at 2–10 fps in the SHOP (a PowerVR GE8320, a Mali-G68 at 3.2x), so
// every gameplay frame now counts: a window of 90 frames whose median is slower
// than 20 fps switches Auto to the light tier for good on this device, the same
// verdict the battle watchdog writes. Fed by `startPlayFpsWatch` (LegionScene),
// which only samples while the game is visible and not paused.
const PLAY_WINDOW = 90
const PLAY_SLOW_MS = 50 // 20 fps
const playSamples: number[] = []

/** Feed one gameplay frame (ms). Exported for tests. */
export const notePlayFrame = (ms: number): void => {
  if (urlForced || graphicsMode.value !== 'auto' || watchdogWeak.value) return
  if (ms <= 0 || ms > 400) return // a stall (hidden tab, ad, GC), not a frame rate
  playSamples.push(ms)
  if (playSamples.length < PLAY_WINDOW) return
  const sorted = [...playSamples].sort((a, b) => a - b)
  playSamples.length = 0
  if (sorted[sorted.length >> 1]! <= PLAY_SLOW_MS) return
  watchdogWeak.value = true
  write(VERDICT_KEY, '1')
}

let playRaf = 0
let playLast = 0
/**
 * Sample every frame while `active()` holds (visible, unpaused play). Idempotent;
 * returns a stop function. Stops by itself once the light tier is on.
 */
export const startPlayFpsWatch = (active: () => boolean): (() => void) => {
  if (typeof requestAnimationFrame === 'undefined' || playRaf) return () => {}
  const tick = (t: number): void => {
    if (watchdogWeak.value || graphicsMode.value !== 'auto' || urlForced) { playRaf = 0; return }
    playRaf = requestAnimationFrame(tick)
    // (a hidden tab pauses the game, so `active()` covers it: useGamePause owns visibility)
    const ok = active()
    if (ok && playLast) notePlayFrame(t - playLast)
    playLast = ok ? t : 0
  }
  playRaf = requestAnimationFrame(tick)
  return () => { if (playRaf) cancelAnimationFrame(playRaf); playRaf = 0; playLast = 0 }
}

/** True: battles run with reduced effects. */
export const lowFx = computed<boolean>(() => {
  if (urlForced) return urlForced === 'reduced'
  if (graphicsMode.value === 'reduced') return true
  if (graphicsMode.value === 'full') return false
  return watchdogWeak.value || bootWeak()
})

/**
 * `html.legion-lowfx` mirrors `lowFx` on every screen (not only in battle); the
 * decoration CSS keys on `html.fx-calm` (below), which follows it.
 */
if (typeof document !== 'undefined') {
  watch(lowFx, (v) => document.documentElement.classList.toggle('legion-lowfx', v), { immediate: true })
}

// ─── Rich FX: glows only where 50+ fps holds ────────────────────────────────
//
// 2026-12-15, owner's call after the Poki fit tests (median 38 fps): every
// blur, drop-shadow, backdrop blur and animated glow is OFF by default
// (`scripts/postcss-lean-fx.mjs` gates them behind `html.fx-rich`). A device
// earns them back when its battles — the heaviest scene — hold 50+ fps most of
// the time, and loses them again for good when, with them on, they don't.
//   promote: two windows in a row with ≥ 75 % of frames at ≥ 50 fps (lean)
//   demote:  one window with < 50 % of frames at ≥ 50 fps (rich)
// Options "Full" forces them on, "Reduced" off; `?fx=rich|lean` forces a tier
// for A/B measurement and freezes the verdict.
const FX_KEY = 'merge-legions_fx_rich'
const fxParam = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('fx')
const fxForced: boolean | null = fxParam === 'rich' ? true : fxParam === 'lean' ? false : null
/** '1' earned, '0' lost (never promoted again on this device), null untested. */
const fxVerdict = ref<string | null>(read(FX_KEY))
const FX_WINDOW = 120
const FX_FAST_MS = 20 // 50 fps
const fxSamples: number[] = []
let fxGoodWindows = 0

/** True: blurs, drop-shadows and animated glows are drawn. */
export const fxRich = computed<boolean>(() => {
  if (fxForced !== null) return fxForced
  if (urlForced) return urlForced === 'full'
  if (graphicsMode.value === 'full') return true
  if (graphicsMode.value === 'reduced' || lowFx.value) return false
  return fxVerdict.value === '1'
})

function noteFxFrame (dt: number): void {
  if (fxForced !== null || urlForced || graphicsMode.value !== 'auto' || lowFx.value) return
  if (fxVerdict.value === '0') return
  const ms = dt * 1000
  if (ms <= 0 || ms > 250) return
  fxSamples.push(ms)
  if (fxSamples.length < FX_WINDOW) return
  const fast = fxSamples.filter((m) => m <= FX_FAST_MS).length / fxSamples.length
  fxSamples.length = 0
  if (fxVerdict.value === '1') {
    if (fast < 0.5) { fxVerdict.value = '0'; write(FX_KEY, '0') }
    return
  }
  fxGoodWindows = fast >= 0.75 ? fxGoodWindows + 1 : 0
  if (fxGoodWindows >= 2) { fxVerdict.value = '1'; write(FX_KEY, '1') }
}

if (typeof document !== 'undefined') {
  watch(fxRich, (v) => document.documentElement.classList.toggle('fx-rich', v), { immediate: true })
}

// ─── Calm: no decorative loops on truly weak devices ───────────────────────
//
// 2026-12-15 (owner): the shop's decorative LOOPS — the meta buttons' claim glow
// and red-pin pulse, the pads' light pillars, the twins' grow/shrink pulse, the
// idle bob, the relic cards' shine — stop only where the device is truly weak:
// a software rasteriser / very weak GPU (boot probe) or battles under 25 fps
// (the 6–12 fps class), i.e. `lowFx`. Anything that holds ~30 fps keeps them.
// `html.fx-calm` carries it to CSS.

/**
 * True: celebrations shrink to a handful of particles (≤ 8 alive), battle
 * impacts to a few sparks and DOM effects, and celebration rays / sparkle rings
 * are not drawn (owner, 2026-12-20, after phones at 2–6 fps in the 0.6.0
 * playtests). Same verdict as `lowFx`: a weak GPU at boot, battles under 25 fps,
 * or any gameplay under 20 fps.
 */
export const fxLite = computed<boolean>(() => lowFx.value)

/** True: the decorative loops (pulses, pillars, shines) stand still. */
export const fxCalm = computed<boolean>(() => lowFx.value)

if (typeof document !== 'undefined') {
  watch(fxCalm, (v) => document.documentElement.classList.toggle('fx-calm', v), { immediate: true })
}

/** True: the battle canvas draws at 1 px per CSS px (the second weak step). */
export const lowRes = computed<boolean>(() => urlParam === 'lowres' || (!urlForced && lowFx.value && lowResWeak.value))

/** Test-only: forget the watchdog's samples and verdicts. */
export const resetQualityWatchdog = (): void => {
  samples.length = 0
  playSamples.length = 0
  watchdogWeak.value = false
  lowResWeak.value = false
  fxSamples.length = 0
  fxGoodWindows = 0
  fxVerdict.value = null
}
