/**
 * Merge Legions — scene-level juice primitives (scene-ui workstream).
 *
 * Everything here is transform / opacity only (compositor-friendly, 60 fps on a
 * mid phone) and respects `prefers-reduced-motion`. It is the toolbox the scene
 * components and `LegionFxLayer.vue` share:
 *
 *   • `flyToken()`       a unit / relic / coin / spark flies along an ARC from one
 *                        rect to another (FLIP: rendered at the destination,
 *                        animated from the inverse transform) — rendered by
 *                        LegionFxLayer, which is mounted once by the scene.
 *   • `incomingKeys`     drop keys whose unit is still in flight — the holder
 *                        hides its unit until the token lands, then pops it in.
 *                        (BenchGrid reads it; the arena MAY read it for line-i.)
 *   • `denyShake` / `squish` / `popIn` / `hop`   WAAPI one-shots on any element,
 *                        using the individual `translate` / `scale` properties so
 *                        they compose with whatever `transform` the element has.
 *   • `twinPulseDelay()` a negative animation-delay on a shared epoch, so every
 *                        twin glow on screen (bench AND arena) pulses in sync.
 *   • `showTip()`        a small wordless-first info bubble (long-press a relic).
 *
 * DOM lookups go through the plan §3.3 anchors: `[data-reveal-key]` (unit
 * holders), `[data-drop]`, `[data-drag-src]`, `[data-lesson]`.
 */
import { ref, shallowRef } from 'vue'
import type { RelicId, UnitRef } from '@/game/legion/types'

export const reducedMotion = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches

export interface RectLike { left: number; top: number; width: number; height: number }

const rectOf = (el: Element | null | undefined): RectLike | null => {
  if (!el) return null
  const r = el.getBoundingClientRect()
  if (r.width === 0 && r.height === 0) return null
  return { left: r.left, top: r.top, width: r.width, height: r.height }
}

export const centerOf = (r: RectLike): { x: number; y: number } => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })

const q = (sel: string): HTMLElement | null =>
  typeof document === 'undefined' ? null : document.querySelector<HTMLElement>(sel)

/** The element holding the unit at `key` (bench-i / line-i), else its slot. */
export const unitElFor = (key: string): HTMLElement | null =>
  q(`[data-reveal-key="${key}"]`) ?? q(`[data-drop="${key}"]`)
/** The slot / drop target element for `key`. */
export const slotElFor = (key: string): HTMLElement | null =>
  q(`[data-drop="${key}"]`) ?? q(`[data-reveal-key="${key}"]`)
/** A drag source (bench / line unit, shop card). */
export const srcElFor = (key: string): HTMLElement | null =>
  q(`[data-drag-src="${key}"]`) ?? unitElFor(key)
export const lessonEl = (anchor: string): HTMLElement | null => q(`[data-lesson="${anchor}"]`)

export const unitRectFor = (key: string): RectLike | null => rectOf(unitElFor(key))
export const slotRectFor = (key: string): RectLike | null => rectOf(slotElFor(key))
export const srcRectFor = (key: string): RectLike | null => rectOf(srcElFor(key))
export const elRect = rectOf

// ─── Units in flight ────────────────────────────────────────────────────────

/** Drop keys whose unit is still flying in; the holder hides its unit meanwhile. */
export const incomingKeys = ref<Set<string>>(new Set())
/** Drop keys that just received their unit — the holder plays its landing pop.
 *  Maps key → nonce, so a second landing on the same slot replays it. */
export const landedKeys = ref<Record<string, number>>({})
let landNonce = 0

const setIncoming = (key: string, on: boolean): void => {
  const next = new Set(incomingKeys.value)
  if (on) next.add(key)
  else next.delete(key)
  incomingKeys.value = next
}

export const markLanded = (key: string): void => {
  landedKeys.value = { ...landedKeys.value, [key]: ++landNonce }
  const n = landNonce
  window.setTimeout(() => {
    if (landedKeys.value[key] !== n) return
    const next = { ...landedKeys.value }
    delete next[key]
    landedKeys.value = next
  }, 520)
}

export type FlightKind = 'unit' | 'relic' | 'coin' | 'spark'

export interface Flight {
  id: number
  kind: FlightKind
  unit?: UnitRef
  relic?: RelicId
  /** Spark / glow colour. */
  color?: string
  from: RectLike
  to: RectLike
  duration: number
  /** Arc height in px (positive = up). */
  arc: number
  /** Extra rotation over the flight (deg) — coins tumble. */
  spin: number
  delay: number
}

/** Rendered by LegionFxLayer. */
export const flights = shallowRef<Flight[]>([])
const flightDone = new Map<number, () => void>()
let flightSeq = 0

export interface FlyOptions {
  kind: FlightKind
  from: RectLike
  to: RectLike
  unit?: UnitRef
  relic?: RelicId
  color?: string
  duration?: number
  arc?: number
  spin?: number
  delay?: number
  /** Hide the destination's unit until the token lands (`incomingKeys`). */
  hideKey?: string
}

/** Fly a token from one rect to another. Resolves when it has landed. */
export const flyToken = (o: FlyOptions): Promise<void> => {
  const duration = reducedMotion() ? Math.min(160, o.duration ?? 420) : (o.duration ?? 420)
  const f: Flight = {
    id: ++flightSeq,
    kind: o.kind,
    unit: o.unit,
    relic: o.relic,
    color: o.color,
    from: o.from,
    to: o.to,
    duration,
    arc: reducedMotion() ? 0 : (o.arc ?? Math.min(140, 40 + Math.hypot(o.to.left - o.from.left, o.to.top - o.from.top) * 0.28)),
    spin: o.spin ?? 0,
    delay: o.delay ?? 0
  }
  if (o.hideKey) setIncoming(o.hideKey, true)
  return new Promise((resolve) => {
    const finish = (): void => {
      if (!flightDone.has(f.id)) return
      flightDone.delete(f.id)
      flights.value = flights.value.filter((x) => x.id !== f.id)
      if (o.hideKey) {
        setIncoming(o.hideKey, false)
        markLanded(o.hideKey)
      }
      resolve()
    }
    flightDone.set(f.id, finish)
    flights.value = [...flights.value, f]
    // Safety net: a flight whose element never mounted still lands.
    window.setTimeout(finish, f.delay + f.duration + 400)
  })
}

/** Called by LegionFxLayer once a flight element is in the DOM. */
export const runFlight = (el: HTMLElement, f: Flight): void => {
  const to = f.to
  const toC = centerOf(to)
  const fromC = centerOf(f.from)
  const s0 = to.width > 0 ? f.from.width / to.width : 1
  // Quadratic bezier from → control → to; control lifted by `arc`.
  const cx = (fromC.x + toC.x) / 2
  const cy = Math.min(fromC.y, toC.y) - f.arc
  const frames: Keyframe[] = []
  const N = 12
  for (let i = 0; i <= N; i++) {
    const t = i / N
    const u = 1 - t
    const x = u * u * fromC.x + 2 * u * t * cx + t * t * toC.x
    const y = u * u * fromC.y + 2 * u * t * cy + t * t * toC.y
    // Scale eases from the source size to the destination's with a small
    // mid-flight bulge — the token "lifts" off the card and settles.
    const base = s0 + (1 - s0) * t
    const bulge = f.kind === 'unit' || f.kind === 'relic' ? Math.sin(Math.PI * t) * 0.18 : 0
    frames.push({
      transform: `translate3d(${(x - toC.x).toFixed(1)}px, ${(y - toC.y).toFixed(1)}px, 0) scale(${(base + bulge).toFixed(3)}) rotate(${(f.spin * t).toFixed(1)}deg)`,
      opacity: f.kind === 'spark' ? (t < 0.1 ? t * 10 : 1) : 1
    })
  }
  const anim = el.animate(frames, {
    duration: f.duration,
    delay: f.delay,
    easing: 'cubic-bezier(0.45, 0.05, 0.3, 1)',
    fill: 'both'
  })
  anim.onfinish = () => flightDone.get(f.id)?.()
  anim.oncancel = () => flightDone.get(f.id)?.()
}

// ─── One-shot element animations (WAAPI, composing) ──────────────────────────

const canAnimate = (el: Element | null | undefined): el is HTMLElement =>
  !!el && typeof (el as HTMLElement).animate === 'function'

/** Blocked action: a quick horizontal shake. */
export const denyShake = (el: Element | null | undefined): void => {
  if (!canAnimate(el)) return
  if (reducedMotion()) {
    el.animate([{ opacity: 1 }, { opacity: 0.55 }, { opacity: 1 }], { duration: 260 })
    return
  }
  el.animate(
    [
      { translate: '0 0' }, { translate: '-6px 0' }, { translate: '5px 0' },
      { translate: '-4px 0' }, { translate: '3px 0' }, { translate: '0 0' }
    ],
    { duration: 360, easing: 'ease-out', composite: 'add' }
  )
}

/** MIW's merge squish (0.8 → 1.15 → 1). */
export const squish = (el: Element | null | undefined, strength = 1): void => {
  if (!canAnimate(el) || reducedMotion()) return
  const lo = 1 - 0.2 * strength
  const hi = 1 + 0.15 * strength
  el.animate(
    [{ scale: '1' }, { scale: `${hi} ${lo}`, offset: 0.3 }, { scale: `${lo} ${hi}`, offset: 0.6 }, { scale: '1' }],
    { duration: 340, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' }
  )
}

/** Landing pop: from small to overshoot to rest. */
export const popIn = (el: Element | null | undefined): void => {
  if (!canAnimate(el) || reducedMotion()) return
  el.animate(
    [{ scale: '0.55', opacity: 0.4 }, { scale: '1.14', opacity: 1, offset: 0.55 }, { scale: '1' }],
    { duration: 300, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' }
  )
}

/** A unit hops into place (line placement). */
export const hop = (el: Element | null | undefined): void => {
  if (!canAnimate(el) || reducedMotion()) return
  el.animate(
    [
      { translate: '0 0', scale: '1' },
      { translate: '0 -22%', scale: '0.94 1.08', offset: 0.35 },
      { translate: '0 0', scale: '1.12 0.88', offset: 0.7 },
      { translate: '0 0', scale: '1' }
    ],
    { duration: 380, easing: 'ease-out', composite: 'add' }
  )
}

/** A card lifts off before its unit flies out. */
export const liftCard = (el: Element | null | undefined): void => {
  if (!canAnimate(el) || reducedMotion()) return
  el.animate(
    [{ translate: '0 0', scale: '1' }, { translate: '0 -10%', scale: '1.06', offset: 0.35 }, { translate: '0 0', scale: '1' }],
    { duration: 380, easing: 'cubic-bezier(0.3, 1.4, 0.5, 1)', composite: 'add' }
  )
}

// ─── Twin glow sync ─────────────────────────────────────────────────────────

/** Period of the twin-pulse glow (bench + arena use the same clock). */
export const TWIN_PULSE_MS = 1400
/** Negative CSS animation-delay that phase-locks a twin glow to the shared epoch. */
export const twinPulseDelay = (): string => `-${Date.now() % TWIN_PULSE_MS}ms`

// ─── Info tip (long-press a relic / tap a trait chip) ────────────────────────

export interface TipState {
  id: number
  /** The anchor's viewport rect — the FX layer places the bubble against it
   *  once it has measured the bubble (`placeTipElement`: clamped 8 px inside
   *  the safe viewport, flipped when a side lacks room, arrow on the anchor). */
  anchor: RectLike
  /** Preferred side (the other one is used when this one has no room). */
  prefer: 'above' | 'below'
  title: string
  body: string
  color?: string
  /** A painted icon before the title / the body line (owner 2026-12-21: the family's medallion before its name). */
  titleIcon?: string
  bodyIcon?: string
  /** Opened by the game itself (a new skill, a first synergy): it stays its
   *  whole time — a touch elsewhere or a drag does not close it. */
  pinned?: boolean
  /** A unit's combat numbers, drawn as an icon grid under the body. */
  stats?: TipStat[]
}

/** One line of a unit's stat grid: which stat (icon + i18n label) and its shown value. */
export interface TipStat { key: 'hp' | 'atk' | 'def' | 'spd' | 'range'; value: string }
export const tip = ref<TipState | null>(null)
let tipSeq = 0
let tipTimer = 0

/** How long a tip the game opens by itself stays up (owner 2026-12-19). */
export const PINNED_TIP_MS = 7000

export interface TipOptions {
  /** Auto-close after this long (default `tapTipMs()`). */
  ms?: number
  pinned?: boolean
  stats?: TipStat[]
  /** A painted icon before the title / the body (a family medallion before the family name). */
  titleIcon?: string | null
  bodyIcon?: string | null
}

/** A tip the player opened by tapping: 3.2 s with a mouse; twice that on a touch
 *  screen (owner 2026-12-19: on a phone the synergy / skill tip closed before it
 *  could be read). */
export const TAP_TIP_MS = 3200
export const TOUCH_TIP_MS = TAP_TIP_MS * 2
export const tapTipMs = (): number => {
  const coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  return coarse ? TOUCH_TIP_MS : TAP_TIP_MS
}

/** Only one tip is ever open: other popovers (the league badge) close when a tip
 *  opens, and close the tip when they open. */
type TipListener = () => void
const tipOpenListeners = new Set<TipListener>()
export const onTipOpen = (fn: TipListener): (() => void) => {
  tipOpenListeners.add(fn)
  return () => { tipOpenListeners.delete(fn) }
}

export const showTip = (el: Element | null | undefined, title: string, body: string, color?: string, opts: TipOptions = {}): void => {
  const r = rectOf(el)
  if (!r || (!title && !body)) return
  // Things near the top of the screen (the trait chips, the relic strip) open
  // their tip below; everything else above, out from under the finger.
  const prefer = r.top < 140 ? 'below' : 'above'
  tip.value = { id: ++tipSeq, anchor: r, prefer, title, body, color, ...(opts.pinned ? { pinned: true } : {}), ...(opts.stats?.length ? { stats: opts.stats } : {}), ...(opts.titleIcon ? { titleIcon: opts.titleIcon } : {}), ...(opts.bodyIcon ? { bodyIcon: opts.bodyIcon } : {}) }
  window.clearTimeout(tipTimer)
  tipTimer = window.setTimeout(() => hideTip({ force: true }), opts.ms ?? tapTipMs())
  for (const fn of tipOpenListeners) fn()
}
/** Close the tip. A pinned one only closes on its timer or with `force`. */
export const hideTip = (opts: { force?: boolean } = {}): void => {
  if (tip.value?.pinned && !opts.force) return
  window.clearTimeout(tipTimer)
  tip.value = null
}
