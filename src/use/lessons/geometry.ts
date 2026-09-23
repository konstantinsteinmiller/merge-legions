/**
 * Screen geometry for the lesson layer — Bézier arcs that bow the way a thrown
 * thing would, arc-length sampling so a spark travels at an even speed, and
 * the arena frame recovered from the line slots' on-screen positions. PURE.
 */
import { PLAYER_SLOT_POS, BOSS_POS } from '@/game/legion/layout'

export interface Pt { x: number; y: number }
/** A screen box in CSS px, viewport coordinates. */
export interface Box { x: number; y: number; w: number; h: number; r?: number }
export interface Cubic { p0: Pt; p1: Pt; p2: Pt; p3: Pt }

export const boxCenter = (b: Box): Pt => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })
export const dist = (a: Pt, b: Pt): number => Math.hypot(b.x - a.x, b.y - a.y)
const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))

export const cubicAt = (c: Cubic, t: number): Pt => {
  const u = 1 - t
  const a = u * u * u
  const b = 3 * u * u * t
  const d = 3 * u * t * t
  const e = t * t * t
  return {
    x: a * c.p0.x + b * c.p1.x + d * c.p2.x + e * c.p3.x,
    y: a * c.p0.y + b * c.p1.y + d * c.p2.y + e * c.p3.y
  }
}

export const cubicTangent = (c: Cubic, t: number): Pt => {
  const u = 1 - t
  return {
    x: 3 * u * u * (c.p1.x - c.p0.x) + 6 * u * t * (c.p2.x - c.p1.x) + 3 * t * t * (c.p3.x - c.p2.x),
    y: 3 * u * u * (c.p1.y - c.p0.y) + 6 * u * t * (c.p2.y - c.p1.y) + 3 * t * t * (c.p3.y - c.p2.y)
  }
}

/** The sub-curve between t0 and t1 (de Casteljau). */
export const splitCubic = (c: Cubic, t0: number, t1: number): Cubic => {
  const left = (k: Cubic, t: number): Cubic => {
    const a = lerp(k.p0, k.p1, t)
    const b = lerp(k.p1, k.p2, t)
    const cc = lerp(k.p2, k.p3, t)
    const d = lerp(a, b, t)
    const e = lerp(b, cc, t)
    const f = lerp(d, e, t)
    return { p0: k.p0, p1: a, p2: d, p3: f }
  }
  const right = (k: Cubic, t: number): Cubic => {
    const a = lerp(k.p0, k.p1, t)
    const b = lerp(k.p1, k.p2, t)
    const cc = lerp(k.p2, k.p3, t)
    const d = lerp(a, b, t)
    const e = lerp(b, cc, t)
    const f = lerp(d, e, t)
    return { p0: f, p1: e, p2: cc, p3: k.p3 }
  }
  if (t1 <= t0) return { p0: cubicAt(c, t0), p1: cubicAt(c, t0), p2: cubicAt(c, t0), p3: cubicAt(c, t0) }
  const head = left(c, t1)
  return right(head, t0 / t1)
}

const f1 = (n: number): string => (Math.round(n * 10) / 10).toString()
export const cubicPath = (c: Cubic): string =>
  `M${f1(c.p0.x)} ${f1(c.p0.y)}C${f1(c.p1.x)} ${f1(c.p1.y)} ${f1(c.p2.x)} ${f1(c.p2.y)} ${f1(c.p3.x)} ${f1(c.p3.y)}`

/** Cumulative arc length at SAMPLES+1 evenly spaced t values. */
const SAMPLES = 48
export const lengthTable = (c: Cubic): number[] => {
  const out = [0]
  let prev = c.p0
  let acc = 0
  for (let i = 1; i <= SAMPLES; i++) {
    const p = cubicAt(c, i / SAMPLES)
    acc += dist(prev, p)
    out.push(acc)
    prev = p
  }
  return out
}

/** t at which the curve has covered fraction `s` (0..1) of its length. */
export const tAtFraction = (table: readonly number[], s: number): number => {
  const total = table[table.length - 1] ?? 0
  if (total <= 0) return clamp(s, 0, 1)
  const target = clamp(s, 0, 1) * total
  let lo = 0
  let hi = table.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if ((table[mid] ?? 0) < target) lo = mid + 1
    else hi = mid
  }
  const i = Math.max(1, lo)
  const a = table[i - 1] ?? 0
  const b = table[i] ?? a
  const frac = b > a ? (target - a) / (b - a) : 0
  return (i - 1 + frac) / (table.length - 1)
}

export interface Arc {
  /** Centre → centre: what the echo rides. */
  full: Cubic
  /** The visible stroke, trimmed so it starts at the source's rim and stops short of the target. */
  drawn: Cubic
  d: string
  length: number
  table: number[]
  drawnTable: number[]
  drawnLength: number
  /** Direction of travel where the drawn stroke ends, degrees (for the arrowhead). */
  endAngle: number
}

export interface ArcOptions {
  /** 1 = bow upward (default), -1 = bow downward. */
  bow?: 1 | -1
  /** Viewport, to keep the bulge on screen. */
  view: { w: number; h: number }
  /** Trim from each end, px (usually ~half the source/target size). */
  trimStart?: number
  trimEnd?: number
  /** Bulge as a fraction of the distance. */
  lift?: number
  /** Endpoint size (px): close neighbours hop at least this high so the arc clears their tops. */
  size?: number
}

/**
 * A cubic that leaves `from`, bows away from the straight line and lands on
 * `to`. The bulge is perpendicular to the chord, on the UPPER side (screen y
 * up) — or, for a near-vertical chord, toward the middle of the screen so the
 * arc never swings off the edge. Control points are clamped into the viewport.
 */
export const buildArc = (from: Pt, to: Pt, o: ArcOptions): Arc => {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const len = Math.max(1, Math.hypot(dx, dy))
  // Unit normal to the chord.
  let nx = -dy / len
  let ny = dx / len
  const bow = o.bow ?? 1
  if (Math.abs(ny) > 0.5) {
    // Mostly horizontal chord (within ~60° of level): bow up (or down).
    if (ny * bow > 0) { nx = -nx; ny = -ny }
  } else {
    // Steep chord (bench → line, card → bench): bulge toward the screen's centre
    // line so the arc — and the echo riding it — never skims the edge (bow -1: away).
    const midX = (from.x + to.x) / 2
    const towardCentre = (o.view.w / 2 - midX) >= 0 ? 1 : -1
    if (Math.sign(nx || 1) !== towardCentre * bow) { nx = -nx; ny = -ny }
  }
  // Neighbours (two bench slots side by side) get a proper HOP: a short chord
  // with a proportional bulge would be eaten entirely by the rim trims.
  const size = o.size ?? 0
  const minLift = Math.max(len < 200 ? 40 + (200 - len) * 0.24 : 28, size > 0 && len < size * 2.6 ? size * 1.05 : 0)
  const lift = clamp(len * (o.lift ?? 0.34), minLift, Math.max(minLift, Math.min(170, o.view.h * 0.22)))
  // Short hops lean their handles slightly outward, which rounds the top.
  const spread = len < 200 ? -0.08 * (1 - len / 200) : 0
  const margin = 10
  const keep = (p: Pt): Pt => ({ x: clamp(p.x, margin, o.view.w - margin), y: clamp(p.y, margin, o.view.h - margin) })
  const p1 = keep({ x: from.x + dx * (0.18 + spread) + nx * lift, y: from.y + dy * (0.18 + spread) + ny * lift })
  const p2 = keep({ x: from.x + dx * (0.82 - spread) + nx * lift, y: from.y + dy * (0.82 - spread) + ny * lift })
  const full: Cubic = { p0: from, p1, p2, p3: to }
  const table = lengthTable(full)
  const length = table[table.length - 1] ?? len
  const t0 = tAtFraction(table, clamp((o.trimStart ?? 0) / length, 0, 0.4))
  const t1 = tAtFraction(table, clamp(1 - (o.trimEnd ?? 0) / length, 0.6, 1))
  const drawn = splitCubic(full, t0, t1)
  const drawnTable = lengthTable(drawn)
  const tan = cubicTangent(drawn, 1)
  return {
    full,
    drawn,
    d: cubicPath(drawn),
    length,
    table,
    drawnTable,
    drawnLength: drawnTable[drawnTable.length - 1] ?? 0,
    endAngle: (Math.atan2(tan.y, tan.x) * 180) / Math.PI
  }
}

/** Point at arc-length fraction `s` of a cubic (even speed). */
export const pointAt = (c: Cubic, table: readonly number[], s: number): Pt => cubicAt(c, tAtFraction(table, s))

/**
 * A smooth path through several points (Catmull-Rom → cubic Béziers), for the
 * trait thread. Two points give a gentle upward sag-free curve.
 */
export const threadPath = (pts: readonly Pt[], lift = 18): string => {
  if (pts.length < 2) return ''
  if (pts.length === 2) {
    const [a, b] = pts as [Pt, Pt]
    const mx = (a.x + b.x) / 2
    const my = (a.y + b.y) / 2 - lift
    return `M${f1(a.x)} ${f1(a.y)}Q${f1(mx)} ${f1(my)} ${f1(b.x)} ${f1(b.y)}`
  }
  let d = `M${f1(pts[0]!.x)} ${f1(pts[0]!.y)}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!
    const p1 = pts[i]!
    const p2 = pts[i + 1]!
    const p3 = pts[Math.min(pts.length - 1, i + 2)]!
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }
    d += `C${f1(c1.x)} ${f1(c1.y)} ${f1(c2.x)} ${f1(c2.y)} ${f1(p2.x)} ${f1(p2.y)}`
  }
  return d
}

/**
 * Recover the arena's on-screen frame from the line slots' centres. The arena
 * draws slot `i` at `PLAYER_SLOT_POS[i]` (percent of its box), so any two slots
 * with different x (and two with different y) pin the frame. Null when the
 * slots on screen don't span both axes.
 */
export const arenaFrameFromSlots = (slots: readonly { index: number; center: Pt }[]): Box | null => {
  const known = slots.filter((s) => PLAYER_SLOT_POS[s.index])
  let bestX: [number, number, number] | null = null // [i, j, |Δpct|]
  let bestY: [number, number, number] | null = null
  for (let i = 0; i < known.length; i++) {
    for (let j = i + 1; j < known.length; j++) {
      const a = PLAYER_SLOT_POS[known[i]!.index]!
      const b = PLAYER_SLOT_POS[known[j]!.index]!
      const ddx = Math.abs(a.x - b.x)
      const ddy = Math.abs(a.y - b.y)
      if (ddx > 0 && (!bestX || ddx > bestX[2])) bestX = [i, j, ddx]
      if (ddy > 0 && (!bestY || ddy > bestY[2])) bestY = [i, j, ddy]
    }
  }
  if (!bestX || !bestY) return null
  const sx = (() => {
    const a = known[bestX[0]]!
    const b = known[bestX[1]]!
    const pa = PLAYER_SLOT_POS[a.index]!
    const pb = PLAYER_SLOT_POS[b.index]!
    const w = (b.center.x - a.center.x) / ((pb.x - pa.x) / 100)
    return { w, x: a.center.x - (pa.x / 100) * w }
  })()
  const sy = (() => {
    const a = known[bestY[0]]!
    const b = known[bestY[1]]!
    const pa = PLAYER_SLOT_POS[a.index]!
    const pb = PLAYER_SLOT_POS[b.index]!
    const h = (b.center.y - a.center.y) / ((pb.y - pa.y) / 100)
    return { h, y: a.center.y - (pa.y / 100) * h }
  })()
  if (!(sx.w > 20) || !(sy.h > 20)) return null
  return { x: sx.x, y: sy.y, w: sx.w, h: sy.h }
}

/** Where the boss stands inside an arena frame. */
export const portalPoint = (arena: Box): Pt => ({ x: arena.x + (BOSS_POS.x / 100) * arena.w, y: arena.y + (BOSS_POS.y / 100) * arena.h })
/** The middle of the player's half. */
export const arenaPoint = (arena: Box): Pt => ({ x: arena.x + 0.3 * arena.w, y: arena.y + 0.52 * arena.h })

export const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
export const easeInOutSine = (t: number): number => -(Math.cos(Math.PI * t) - 1) / 2
export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3)
export const unit01 = (v: number): number => clamp(v, 0, 1)
