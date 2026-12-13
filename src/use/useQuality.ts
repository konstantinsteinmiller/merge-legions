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

const urlForced = ((): GraphicsMode | null => {
  if (typeof location === 'undefined') return null
  const v = new URLSearchParams(location.search).get('gfx')
  return v === 'reduced' || v === 'full' ? v : null
})()

const stored = read(MODE_KEY)
export const graphicsMode: Ref<GraphicsMode> = ref(
  stored === 'full' || stored === 'reduced' ? stored : 'auto'
)

export const setGraphicsMode = (m: GraphicsMode): void => {
  graphicsMode.value = m
  write(MODE_KEY, m)
}

// ─── Boot-time device check ─────────────────────────────────────────────────
/** GPU strings that mean a software rasteriser or a GPU too weak for the arena. */
const WEAK_GPU = [
  /swiftshader/i, /llvmpipe/i, /softpipe/i, /software/i, /microsoft basic render/i,
  /mali-[47]\d{2}\b/i, /mali-t[67]\d{2}/i, /mali-g(31|51|52)\b/i,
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
const WINDOW = 120
const SLOW_MS = 40 // 25 fps
const samples: number[] = []

/**
 * Feed one battle frame (seconds). Ignores stalls (a hidden tab, an ad, a GC
 * hiccup over 250 ms). After WINDOW frames, a median slower than 25 fps
 * switches Auto to reduced and remembers it on this device.
 */
export const noteBattleFrame = (dt: number): void => {
  if (urlForced || watchdogWeak.value || graphicsMode.value !== 'auto') return
  const ms = dt * 1000
  if (ms <= 0 || ms > 250) return
  samples.push(ms)
  if (samples.length < WINDOW) return
  const sorted = [...samples].sort((a, b) => a - b)
  samples.length = 0
  if (sorted[sorted.length >> 1]! > SLOW_MS) {
    watchdogWeak.value = true
    write(VERDICT_KEY, '1')
  }
}

/** True: battles run with reduced effects. */
export const lowFx = computed<boolean>(() => {
  if (urlForced) return urlForced === 'reduced'
  if (graphicsMode.value === 'reduced') return true
  if (graphicsMode.value === 'full') return false
  return watchdogWeak.value || bootWeak()
})

/**
 * `html.legion-lowfx` mirrors `lowFx` on every screen (not only in battle), so
 * plain CSS can drop decoration on weak devices: the line's light beams and
 * pulsing sigil glows, the fight button's idle shine.
 */
if (typeof document !== 'undefined') {
  watch(lowFx, (v) => document.documentElement.classList.toggle('legion-lowfx', v), { immediate: true })
}

/** Test-only: forget the watchdog's samples and verdict. */
export const resetQualityWatchdog = (): void => {
  samples.length = 0
  watchdogWeak.value = false
}
