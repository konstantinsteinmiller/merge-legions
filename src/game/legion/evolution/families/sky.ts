/**
 * ─── Sky — the storm raptor ─────────────────────────────────────────────────
 *
 * One creature from chick to storm roc: an upright golden egg-bird with a
 * cream belly and a hooked orange beak pointing right. The signature is its
 * WINGS + CREST, drawn in a 3/4 view — the NEAR wing in front of the body on
 * its back side (left), the FAR wing behind the head on the facing side,
 * smaller and in shadow. Each wing is ONE outline (a fan of separately inked
 * feathers reads as a sun): gold coverts along the leading edge over deeper
 * amber flight feathers, the primaries splayed like fingers; the crest is a
 * merged plume swept back. A nub + a 3-feather tuft (1) → small open wings,
 * 3-feather crest (2) → big raised wings, 5-feather crest (3) → white-tipped
 * primaries, the crest behind a silver tiara (4) → frame-spanning wings,
 * 7-feather crest, tall tiara (5). The striker role arrives at stage 3: talons thrust
 * forward and the beak open for a cry. The aura is the family's own: gusts of
 * wind — opaque, inked ribbons that end in a curl (one at 4, two at 5).
 *
 * Metal is SILVER with a sky-blue gem: gold is the body's own colour
 * (`GOLD.base` = `#ffcf2e`) and vanished on it.
 *
 * Eyes: round bird eyes, white with a dark-brown iris and catch-lights.
 *
 * See docs/evolution-bible.md §Sky. PURE.
 */
import {
  INK, SILVER, W, cel, crown, f, face, gloss, lerp, mix, pen, polar, polyD, pt, rotPt, smoothD, sparkle,
  type Mood, type Node, type Pen, type Pt, type Tone
} from '../kit'
import { PALETTE } from '../palette'
import type { Lineage } from '../types'

const P = PALETTE.sky
/** Body plumage: golden, shading toward amber-brown. */
const PLUME: Tone = { base: P.base, shade: '#eea21a', deep: '#c47a0a', light: P.light }
const BELLY = '#fff4c4'
/** Flight feathers: a step deeper than the body so the wings separate from it. */
const WING: Tone = { base: '#f7a41c', shade: '#d67d0c', deep: '#9a5206', light: '#ffc93a' }
/** The far wing sits in shadow behind the body. */
const FAR: Tone = { base: '#dc8a16', shade: '#b86a0c', deep: '#7a4406', light: '#f0a52a' }
/** The wing's upper coverts wear the body's gold, so the darker flight feathers read under them. */
const COVERT = '#ffd84a'
const QUILL = '#b86a0a'
const TIP = '#ffffff'
const BEAK: Tone = { base: P.accent, shade: '#d05a0c', light: '#ffb86a' }
const MOUTH = '#6a1410'
const SHIN = '#ff9a2a'
const CLAW = '#fff4dc'
/** Wind: pale sky blue, lit edge white. */
const WIND: Tone = { base: '#e2f4ff', shade: '#9fd4f4', light: '#ffffff' }
const GEM = '#2f9bff'
/** Eggshell: warm off-white (pure white turns into a red glint under the corrupted filter). */
const SHELL: Tone = { base: '#f5ecdb', shade: '#dccdb0', light: '#fbf5ea' }

// ─── Merged masses ───────────────────────────────────────────────────────────

/** A clip that is the UNION of several paths (any winding). */
const unionClip = (p: Pen, ds: readonly string[]): string => {
  const id = p.id('c')
  p.def(`<clipPath id="${id}">${ds.map((d) => `<path d="${d}"/>`).join('')}</clipPath>`)
  return `url(#${id})`
}
const paths = (ds: readonly string[], fill: string, tr = ''): string =>
  `<g fill="${fill}"${tr ? ` transform="${tr}"` : ''}>${ds.map((d) => `<path d="${d}"/>`).join('')}</g>`

/**
 * A merged, cel-shaded mass of several parts (feathers, plumes): ink behind
 * every part at twice the outline width, then the fills clipped to their
 * union — the outline only runs round the OUTSIDE. `inner` is laid over the
 * shading inside the union (covert band, feather lines, white tips).
 */
const mass = (p: Pen, ds: readonly string[], t: Tone, c: Pt, o: { shade?: number; lightK?: number; lightOff?: number; inner?: string; w?: number } = {}): string => {
  const w = o.w ?? W.out
  const sh = o.shade ?? 2.4
  const k = o.lightK ?? 0.6
  const lo = o.lightOff ?? 3
  const u = -Math.SQRT1_2
  let g = paths(ds, t.deep ?? t.shade)
  g += paths(ds, t.shade, `translate(${pt(u * sh * 0.35, u * sh * 0.35)})`)
  g += paths(ds, t.base, `translate(${pt(u * sh, u * sh)})`)
  if (t.light && k > 0) g += paths(ds, t.light, `translate(${pt(c[0] + u * lo, c[1] + u * lo)}) scale(${f(k)}) translate(${pt(-c[0], -c[1])})`)
  g += o.inner ?? ''
  const under = ds.map((d) => `<path d="${d}" fill="${INK}" stroke="${INK}" stroke-width="${f(w * 2)}" stroke-linejoin="round"/>`).join('')
  return `${under}<g clip-path="${unionClip(p, ds)}">${g}</g>`
}

/**
 * A long feather / plume from base `b` along `deg`, `len` long, `w` wide,
 * its axis curving by `curl` degrees toward the tip (negative = anticlockwise).
 * `blunt` rounds the tip (chick fluff) instead of a blade point.
 */
const bladeD = (b: Pt, deg: number, len: number, w: number, curl = 0, blunt = false): string => {
  const mid = polar(b[0], b[1], len * 0.52, deg + curl * 0.25)
  const tip = polar(b[0], b[1], len, deg + curl)
  const C = (t: number): Pt => [
    (1 - t) ** 2 * b[0] + 2 * (1 - t) * t * mid[0] + t * t * tip[0],
    (1 - t) ** 2 * b[1] + 2 * (1 - t) * t * mid[1] + t * t * tip[1]
  ]
  const N = (t: number): Pt => {
    const dx = 2 * (1 - t) * (mid[0] - b[0]) + 2 * t * (tip[0] - mid[0])
    const dy = 2 * (1 - t) * (mid[1] - b[1]) + 2 * t * (tip[1] - mid[1])
    const l = Math.hypot(dx, dy) || 1
    return [-dy / l, dx / l]
  }
  const prof = [[0, 0.4], [0.3, 0.5], [0.66, 0.44], [0.88, blunt ? 0.34 : 0.22]] as const
  const L: Node[] = prof.map(([t, k]): Node => { const c = C(t); const n = N(t); return [c[0] + n[0] * w * k, c[1] + n[1] * w * k] })
  const R: Node[] = prof.map(([t, k]): Node => { const c = C(t); const n = N(t); return [c[0] - n[0] * w * k, c[1] - n[1] * w * k] }).reverse()
  const end: Node = blunt ? [tip[0], tip[1]] : [tip[0], tip[1], 0]
  return smoothD([...L, end, ...R])
}

// ─── Body, face, beak ────────────────────────────────────────────────────────

const TILT = 6
/** The upright egg (wider at the bottom), leaning a little forward — the same at every stage. */
const eggD = (cx: number, cy: number, rx: number, ry: number): string =>
  smoothD(Array.from({ length: 16 }, (_, i) => {
    const t = (i / 16) * Math.PI * 2 - Math.PI / 2
    return rotPt([cx + rx * Math.cos(t) * (1 + 0.1 * Math.sin(t)), cy + ry * Math.sin(t)], [cx, cy], TILT)
  }))

const body = (p: Pen, cx: number, cy: number, rx: number, ry: number): string => {
  const bx = cx + rx * 0.24
  const by = cy + ry * 0.4
  // the cream belly on the facing side (no marks on it: scallops there read as a second mouth)
  const belly = `<ellipse cx="${f(bx)}" cy="${f(by)}" rx="${f(rx * 0.52)}" ry="${f(ry * 0.45)}" transform="rotate(${TILT} ${pt(bx, by)})" fill="${BELLY}"/>`
  return cel(p, eggD(cx, cy, rx, ry), PLUME, { c: [cx, cy], shade: rx * 0.24, deep: rx * 0.08, lightK: 0.6, lightOff: rx * 0.14, inner: belly })
}

/**
 * The hooked raptor beak, pointing right, from its root (x, y) on the face.
 * `open` (deg) drops the lower mandible for a cry.
 */
const beak = (x: number, y: number, s: number, open = 0): string => {
  const S = (u: number, v: number): Node => [x + u * s, y + v * s]
  const upper = smoothD([S(-2.6, -3.4), S(2.6, -3.6), S(6.6, -1.4), [...S(7.8, 2.2), 0] as Node, S(5.4, 0.6), S(1.2, 1.1), S(-2.6, 1.4)])
  const pivot: Pt = [x - 2 * s, y + 1 * s]
  const lowPts = [S(-2.2, 0.9), S(4.6, 1.3), [...S(5.4, 2.4), 0] as Node, S(1.8, 3.8), S(-2.2, 3.2)].map((n) => {
    const r = rotPt([n[0], n[1]], pivot, open)
    return (n.length > 2 ? [r[0], r[1], 0] : r) as Node
  })
  let m = ''
  if (open > 0) {
    const tipLow = rotPt([x + 5.4 * s, y + 2.4 * s], pivot, open)
    m += `<path d="M${pt(x - 2.4 * s, y + 0.8 * s)} L${pt(x + 6 * s, y + 1.2 * s)} L${pt(tipLow[0], tipLow[1])} L${pt(x - 2.2 * s, y + 3.2 * s)} Z" fill="${MOUTH}" ${`stroke="${INK}" stroke-width="${f(W.in)}" stroke-linejoin="round"`}/>`
    const tg = rotPt([x + 1.4 * s, y + 2.4 * s], pivot, open * 0.6)
    m += `<ellipse cx="${f(tg[0])}" cy="${f(tg[1])}" rx="${f(2 * s)}" ry="${f(1 * s)}" fill="#ff5a6e"/>`
  }
  m += `<path d="${smoothD(lowPts)}" fill="${BEAK.shade}" stroke="${INK}" stroke-width="${f(W.in)}" stroke-linejoin="round"/>`
  m += `<path d="${upper}" fill="${BEAK.base}" stroke="${INK}" stroke-width="${f(W.in)}" stroke-linejoin="round"/>`
  m += `<path d="M${pt(x - 1.4 * s, y - 2.4 * s)} Q${pt(x + 3 * s, y - 2.8 * s)} ${pt(x + 5.4 * s, y - 0.8 * s)}" fill="none" stroke="${BEAK.light}" stroke-width="${f(1.1 * s)}" stroke-linecap="round"/>`
  return m
}

const eyes = (p: Pen, x: number, y: number, s: number, mood: Mood, open = 0): string =>
  face(p, { x, y, s, eye: 'round', mood, mouth: 'none', iris: '#3a2410', gap: 7.8, ew: 5.3, eh: 6.1, blush: mood === 'cute' ? '#ff8a5a' : false }) +
  beak(x + 2.6 * s, y + 5.6 * s, s, open)

// ─── Signature: crest + wings ────────────────────────────────────────────────

/** The crest: a merged plume of feathers swept BACK from the crown of the head (drawn behind it). */
const crest = (p: Pen, x: number, y: number, list: readonly (readonly [deg: number, len: number, w: number])[], blunt = false): string => {
  const ds = list.map(([deg, len, w], i) => bladeD([x + i * 1.2 - list.length * 0.6, y], deg, len, w, -24, blunt))
  const lines = list.map(([deg, len], i) => {
    const b: Pt = [x + i * 1.2 - list.length * 0.6, y]
    const m = polar(b[0], b[1], len * 0.5, deg - 6)
    const e = polar(b[0], b[1], len * 0.8, deg - 16)
    return `<path d="M${pt(b[0], b[1])} Q${pt(m[0], m[1])} ${pt(e[0], e[1])}" fill="none" stroke="${QUILL}" stroke-width="${f(W.fine)}" stroke-linecap="round"/>`
  }).join('')
  return mass(p, ds, PLUME, [x, y - 8], { shade: 1.8, lightK: 0.55, lightOff: 2, inner: lines, w: W.part })
}

interface WingOpts {
  /** Which side of the span the trailing edge hangs: -1 = anticlockwise of `dir`, 1 = clockwise. */
  side: -1 | 1
  /** Number of flight feathers along the trailing edge. */
  n: number
  t?: Tone
  /** Foreshortening of the wing's depth (the far wing). Default 1. */
  depth?: number
  /** White flight-feather tips (champion, legend). */
  tips?: boolean
  /** Rounded feather ends (the chick's nubs) instead of blades. */
  soft?: boolean
}

/**
 * One wing as ONE outline — a broad raptor wing, not a fan and not a leaf.
 * Every flight feather has a base on the arm, a direction and a length: the
 * outer primaries point almost along the span and splay past its end like
 * fingers (the raptor read), the secondaries hang from the arm toward the
 * trailing side. The outline runs along the smooth leading edge, then from
 * tip to notch to tip back to the root — one ink line round the outside. The
 * notches sit halfway down each feather between the primaries (separated
 * fingers) and shallower between the secondaries. Inside: a lit covert strip
 * along the leading edge, a feather line into every notch, white caps on the
 * primaries of the champion and legend.
 */
const wing = (p: Pen, root: Pt, dir: number, span: number, o: WingOpts): string => {
  const t = o.t ?? WING
  const dep = o.depth ?? 1
  const a = (dir * Math.PI) / 180
  const u: Pt = [Math.cos(a), Math.sin(a)]
  const nv: Pt = [-u[1] * o.side, u[0] * o.side]
  // local (x along the span, y toward the trailing side) → world
  const W2 = (x: number, y: number): Pt => [root[0] + (u[0] * x + nv[0] * y * dep) * span, root[1] + (u[1] * x + nv[1] * y * dep) * span]
  const n = o.n
  const fs = Array.from({ length: n }, (_, i) => {
    const k = n === 1 ? 0 : i / (n - 1) // 0 = outermost primary … 1 = innermost secondary
    const prim = k < 0.45
    const bx = lerp(0.62, 0.06, k)
    const th = (lerp(4, 78, k) * Math.PI) / 180
    const len = lerp(0.46, 0.5, k) + (prim ? 0.08 * (1 - k / 0.45) : 0)
    const dx = Math.cos(th)
    const dy = Math.sin(th)
    return { k, prim, b: [bx, 0.03] as Pt, d: [dx, dy] as Pt, len, tip: [bx + dx * len, 0.03 + dy * len] as Pt }
  })
  const along = (q: (typeof fs)[number], s: number): Pt => [q.b[0] + q.d[0] * q.len * s, q.b[1] + q.d[1] * q.len * s]
  // notches between neighbours: halfway down the primaries, shallow between secondaries
  const notch = fs.slice(0, -1).map((q, i) => {
    const r = fs[i + 1]!
    const s = q.prim ? 0.6 : 0.8
    return mix(along(q, s), along(r, s), 0.5)
  })
  const lead: Node[] = ([[0.24, -0.14], [0.52, -0.17], [0.84, -0.08]] as const).map(([x, y]) => W2(x, y))
  const trail: Node[] = []
  fs.forEach((q, i) => {
    const w = W2(q.tip[0], q.tip[1])
    trail.push(o.soft ? w : [w[0], w[1], 0])
    if (i < n - 1) trail.push([...W2(notch[i]![0], notch[i]![1]), 0.35])
  })
  const outline = smoothD([[...W2(0, 0), 0.6] as Node, ...lead, ...trail, W2(0.02, 0.4), W2(-0.06, 0.18)])
  // covert strip along the leading edge, scalloped underneath
  const cov: Node[] = [W2(-0.02, 0.02), W2(0.25, -0.09), W2(0.55, -0.12), W2(0.8, -0.05), W2(0.72, 0.07), W2(0.6, 0.11), W2(0.47, 0.09), W2(0.34, 0.14), W2(0.2, 0.12), W2(0.06, 0.16)]
  let inner = `<path d="${smoothD(cov)}" fill="${o.t === FAR ? t.light : COVERT}" stroke="${t.deep ?? t.shade}" stroke-width="${f(W.fine)}"/>`
  notch.forEach((v, i) => {
    const q = fs[i + 1]!
    const from = W2(...along(q, 0.12))
    const to = W2(v[0], v[1])
    inner += `<path d="M${pt(from[0], from[1])} L${pt(to[0], to[1])}" fill="none" stroke="${t.deep ?? t.shade}" stroke-width="${f(W.fine)}" stroke-linecap="round"/>`
  })
  if (o.tips) {
    fs.forEach((q, i) => {
      if (!q.prim && i > 0 && !fs[i - 1]!.prim) return
      const tip = W2(q.tip[0], q.tip[1])
      const prev = i === 0 ? W2(...mix(along(q, 0.55), [0.86, -0.07], 0.5)) : W2(notch[i - 1]![0], notch[i - 1]![1])
      const next = i < n - 1 ? W2(notch[i]![0], notch[i]![1]) : W2(...along(q, 0.6))
      const mid = W2(...along(q, 0.5))
      inner += `<path d="${polyD([mix(prev, tip, -0.08), tip, mix(next, tip, -0.08), mid])}" fill="${TIP}"/>`
    })
  }
  return cel(p, outline, t, { c: W2(0.5, 0.15), shade: span * 0.06, deep: span * 0.022, lightK: 0.5, lightOff: span * 0.05, inner, w: W.out })
}

/** The tail: a merged fan of feathers streaming down and back (drawn behind the body). */
const tail = (p: Pen, b: Pt, list: readonly (readonly [deg: number, len: number, w: number])[]): string => {
  const ds = list.map(([deg, len, w]) => bladeD(b, deg, len, w, 10))
  const inner = list.slice(1).map(([deg, len]) => {
    const e = polar(b[0], b[1], len * 0.9, deg + 6)
    return `<path d="M${pt(b[0], b[1])} L${pt(e[0], e[1])}" fill="none" stroke="${WING.deep}" stroke-width="${f(W.fine)}" stroke-linecap="round"/>`
  }).join('')
  return mass(p, ds, WING, b, { shade: 2, lightK: 0.5, lightOff: 2, inner, w: W.part })
}

// ─── Role: talons ────────────────────────────────────────────────────────────

/** A hooked claw from `b` toward `deg`, curling clockwise (down, for a foot reaching right). */
const clawD = (b: Pt, deg: number, len: number, w: number, curl = 1): string => {
  const tip = polar(b[0], b[1], len, deg + 38 * curl)
  const m1 = polar(b[0], b[1], len * 0.62, deg + 6 * curl)
  const bl = polar(b[0], b[1], w / 2, deg - 90 * curl)
  const br = polar(b[0], b[1], w / 2, deg + 90 * curl)
  const outer = polar(m1[0], m1[1], w * 0.44, deg - 90 * curl)
  const inner = polar(m1[0], m1[1], w * 0.1, deg + 90 * curl)
  return smoothD([bl, outer, [tip[0], tip[1], 0], inner, br])
}

/**
 * One raptor leg thrust forward: a short thick orange shin from inside the
 * body to the ankle, then a big grasping foot — three short toes spread
 * forward ending in big hooked ivory claws, and one back claw. The claws are
 * the read at 48 px, so they are the biggest part.
 */
const foot = (hip: Pt, ankle: Pt, s: number, dim = false): string => {
  const shin = dim ? '#e0781a' : SHIN
  const claw = dim ? '#e6d8b8' : CLAW
  const dir = (Math.atan2(ankle[1] - hip[1], ankle[0] - hip[0]) * 180) / Math.PI
  const bar = (a: Pt, b: Pt, w: number): string =>
    `<path d="M${pt(a[0], a[1])} L${pt(b[0], b[1])}" stroke="${INK}" stroke-width="${f(w + W.in * 2)}" stroke-linecap="round"/>` +
    `<path d="M${pt(a[0], a[1])} L${pt(b[0], b[1])}" stroke="${shin}" stroke-width="${f(w)}" stroke-linecap="round"/>`
  let m = bar(hip, ankle, 3.6 * s)
  const toes = [[dir - 42, 3.4], [dir - 6, 3.8], [dir + 32, 3.2]] as const
  const ends: [Pt, number][] = toes.map(([deg, len]) => [polar(ankle[0], ankle[1], len * s, deg), deg])
  const back = polar(ankle[0], ankle[1], 2.6 * s, dir + 175)
  m += bar(ankle, back, 2.8 * s)
  for (const [e] of ends) m += bar(ankle, e, 3 * s)
  m += `<path d="${clawD(back, dir + 175, 4.6 * s, 2.8 * s, -1)}" fill="${claw}" stroke="${INK}" stroke-width="${f(W.in)}" stroke-linejoin="round"/>`
  for (const [e, deg] of ends) m += `<path d="${clawD(e, deg, 6.8 * s, 3.3 * s)}" fill="${claw}" stroke="${INK}" stroke-width="${f(W.in)}" stroke-linejoin="round"/>`
  return m
}

/** The feathered "trouser" of a raptor's leg: a tuft over the top of the shin, three feather points down. */
const trouser = (p: Pen, x: number, y: number, r: number): string =>
  cel(p, smoothD([[x - r, y - r * 0.2], [x - r * 0.3, y - r * 0.95], [x + r * 0.8, y - r * 0.7], [x + r * 1.1, y + r * 0.2], [x + r * 1.05, y + r * 1.25, 0], [x + r * 0.55, y + r * 0.8], [x + r * 0.25, y + r * 1.45, 0], [x - r * 0.1, y + r * 0.85], [x - r * 0.55, y + r * 1.25, 0], [x - r * 0.85, y + r * 0.45]]), PLUME,
    { c: [x, y], shade: r * 0.3, deep: r * 0.1, lightK: 0.55, lightOff: r * 0.25, w: W.part })

// ─── Aura: gusts of wind ─────────────────────────────────────────────────────

/** Points of a spiral: from angle a0 to a1 round (cx, cy), radius r0 → r1. */
const spiral = (cx: number, cy: number, r0: number, r1: number, a0: number, a1: number, n = 8): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => polar(cx, cy, lerp(r0, r1, i / n), lerp(a0, a1, i / n)))

/**
 * A gust: an opaque, inked ribbon along a centreline, fat in the middle and
 * tapering to both ends — the wind the striker rides. Lit edge on top.
 */
const gust = (line: readonly Pt[], w: number): string => {
  const n = line.length
  const L: Node[] = []
  const R: Node[] = []
  line.forEach((c, i) => {
    const a = line[Math.max(0, i - 1)]!
    const b = line[Math.min(n - 1, i + 1)]!
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const l = Math.hypot(dx, dy) || 1
    const k = Math.sin((Math.PI * (i + 0.5)) / n) ** 0.7
    const hw = (w / 2) * Math.max(0.15, k)
    L.push([c[0] - (dy / l) * hw, c[1] + (dx / l) * hw])
    R.push([c[0] + (dy / l) * hw, c[1] - (dx / l) * hw])
  })
  const d = smoothD([[...line[0]!, 0] as Node, ...L.slice(1, -1), [...line[n - 1]!, 0] as Node, ...R.slice(1, -1).reverse()])
  const hi = smoothD(line.slice(1, -1).map((c, i) => [c[0], c[1] - w * 0.12 * Math.sin((Math.PI * (i + 1)) / n)] as Node), false)
  return `<path d="${d}" fill="${WIND.base}" stroke="${INK}" stroke-width="${f(W.part)}" stroke-linejoin="round"/>` +
    `<path d="${hi}" fill="none" stroke="${WIND.light}" stroke-width="${f(Math.max(0.8, w * 0.16))}" stroke-linecap="round"/>`
}

const glints = (list: readonly (readonly [number, number, number])[]): string =>
  list.map(([x, y, r]) => sparkle(x, y, r, '#fff6c8')).join('')

export const SKY: Lineage = {
  family: 'sky',
  quality: 'reference',
  concept: 'A fluffy golden chick whose wings and crest grow until it is a storm roc that strikes from above — the striker that crits.',
  core: 'An upright golden egg-bird leaning a little forward, a cream belly on its facing side, a hooked orange raptor beak pointing right.',
  eyes: 'Big round bird eyes, white with a dark-brown iris and catch-lights; the brow angles harder each stage, the hooked beak opens for a cry from 3.',
  signature: 'Wings + crest in a 3/4 view — the near wing in front on its back side, the far wing behind its head, smaller and in shadow; each wing ONE outline of amber flight feathers under gold coverts, the primaries splayed like fingers: a nub + 3-feather tuft (1) → small open wings, 3-feather crest (2) → big raised wings, 5-feather crest (3) → white-tipped primaries, the crest behind a silver tiara (4) → frame-spanning wings, 7-feather crest, tall tiara (5).',
  palette: P,
  stages: [
    {
      name: 'Galechick',
      blurb: 'A tiny round golden chick just hatched, sitting in the bottom half of its cracked eggshell. A stubby rounded wing nub at its side, a soft three-feather tuft on its head, huge round dark eyes, peach cheeks and a small hooked orange beak pointing right. A couple of sparkles.',
      draw: (uid) => {
        const p = pen(uid)
        const [cx, cy, rx, ry] = [50, 55, 18, 19.5]
        const rim: Node[] = [[29.5, 67, 0], [34, 62, 0], [38.5, 67, 0], [43.5, 61.5, 0], [48.5, 67, 0], [53.5, 61.5, 0], [58.5, 67, 0], [63.5, 62, 0], [67.5, 66.5, 0], [70.5, 64, 0]]
        const shellD = smoothD([...rim, [71.5, 74], [64, 84.5], [50, 87], [35, 84.5], [28.5, 74]])
        return p.done(
          crest(p, cx + 2, cy - ry + 3, [[-116, 10, 6], [-94, 12.5, 6.6], [-72, 9, 5.6]], true),
          body(p, cx, cy, rx, ry),
          wing(p, [cx - 13.5, cy + 1], 204, 12, { side: -1, n: 3, soft: true }),
          cel(p, shellD, SHELL, { c: [50, 74], shade: 2.6, deep: 0, lightK: 0.6, lightOff: 2, w: W.part,
            inner: `<path d="M35 77 L39 79 L37 82 M60 76 L63 79.5" fill="none" stroke="#c8b898" stroke-width="${f(W.fine)}" stroke-linecap="round" stroke-linejoin="round"/>` }),
          eyes(p, 54, 49.5, 1.02, 'cute'),
          gloss(40, 42, 4.4, 2.1, -35),
          glints([[20, 44, 2.4], [82, 40, 2]])
        )
      }
    },
    {
      name: 'Gustling',
      blurb: 'The same golden bird, bigger, out of its shell and flying: small wings open at its sides — the near wing spread in front of its body, the far wing peeking up behind its head — a three-feather crest swept back, a short fan of tail feathers, and a curl of breeze under it. Bold round eyes, a hooked orange beak.',
      draw: (uid) => {
        const p = pen(uid)
        const [cx, cy, rx, ry] = [50, 54, 19.5, 21.5]
        return p.done(
          gust([[30, 90], [44, 89], [58, 90], [68, 88], ...spiral(72, 82, 5.5, 1.6, 100, -150, 6)], 5),
          tail(p, [cx - 8, cy + ry - 4], [[108, 13, 7], [126, 15, 7.5], [144, 12, 7]]),
          crest(p, cx + 2, cy - ry + 3, [[-136, 15, 6.4], [-116, 19, 7.2], [-96, 14, 6.4]]),
          wing(p, [cx + 11, cy - 8], -44, 15, { side: 1, n: 3, t: FAR, depth: 0.85 }),
          body(p, cx, cy, rx, ry),
          wing(p, [cx - 15, cy - 2], 212, 21, { side: -1, n: 4 }),
          eyes(p, 54.5, 48, 1.06, 'bold'),
          gloss(39, 40, 4.8, 2.3, -35),
          glints([[13, 34, 2.2], [89, 30, 2]])
        )
      }
    },
    {
      name: 'Talonstrike',
      blurb: 'The warrior striker: the same golden bird with big raised wings — gold coverts over amber flight feathers whose long primaries splay like fingers — the near wing sweeping up and back in front of it, the far wing rising behind its head. A five-feather crest streams back, a longer tail, and feathered legs thrust forward, their big hooked ivory talons spread to strike; swooshes of wind stream behind it. Fierce round eyes under hard brows, the hooked beak open for a cry.',
      draw: (uid) => {
        const p = pen(uid)
        const [cx, cy, rx, ry] = [50, 51, 20.5, 22.5]
        return p.done(
          gust([[4, 66], [10, 62], [18, 63], [24, 60]], 4.6),
          gust([[3, 84], [11, 80], [20, 82], [28, 79]], 4.6),
          tail(p, [cx - 8, cy + ry - 5], [[104, 16, 8], [122, 19, 8.5], [140, 17, 8], [158, 13, 7]]),
          crest(p, cx + 2, cy - ry + 3, [[-152, 13, 6], [-136, 17, 6.6], [-120, 20, 7], [-104, 16, 6.4], [-90, 11, 5.4]]),
          wing(p, [cx + 9, cy - 11], -54, 22, { side: 1, n: 4, t: FAR, depth: 0.8 }),
          foot([cx - 1, cy + ry - 7], [cx + 8, cy + ry + 5], 0.9, true),
          body(p, cx, cy, rx, ry),
          foot([cx + 9, cy + ry - 4], [cx + 19, cy + ry + 4], 1.05),
          trouser(p, cx + 9, cy + ry - 5, 4.6),
          wing(p, [cx - 16, cy - 4], 220, 31, { side: -1, n: 5 }),
          eyes(p, 55, 44.5, 1.1, 'fierce', 16),
          gloss(39, 37, 5, 2.4, -35),
          glints([[93, 30, 2.2]])
        )
      }
    },
    {
      name: 'Tempest Crest',
      blurb: 'The champion: the same bird, bigger, its five-feather crest rising behind a silver tiara set with a sky-blue gem, its raised wings now tipped with white primaries, a longer golden tail, feathered legs and talons thrust out, and a great swoosh of wind curling up behind it. Fierce eyes, the hooked beak parted.',
      draw: (uid) => {
        const p = pen(uid)
        const [cx, cy, rx, ry] = [50, 51, 21, 23.5]
        return p.done(
          gust([[46, 95], [32, 95], [19, 90], [10, 80], ...spiral(16, 72, 7, 2, 162, 420, 8)], 7.5),
          tail(p, [cx - 8, cy + ry - 5], [[102, 18, 8], [120, 22, 9], [138, 20, 8.5], [156, 15, 7.5]]),
          crest(p, cx + 2, cy - ry + 3, [[-152, 15, 6.4], [-136, 19, 7], [-120, 23, 7.4], [-104, 19, 6.8], [-90, 13, 5.8]]),
          wing(p, [cx + 9, cy - 12], -56, 26, { side: 1, n: 4, t: FAR, depth: 0.8, tips: true }),
          foot([cx - 1, cy + ry - 7], [cx + 8, cy + ry + 6], 0.95, true),
          body(p, cx, cy, rx, ry),
          crown(cx + 3, cy - ry + 6, 17, 4.5, { style: 'tiara', n: 3, metal: SILVER, gem: GEM, band: 3.6 }),
          foot([cx + 9, cy + ry - 4], [cx + 20, cy + ry + 5], 1.1),
          trouser(p, cx + 9, cy + ry - 5, 4.9),
          wing(p, [cx - 16, cy - 5], 224, 35, { side: -1, n: 5, tips: true }),
          eyes(p, 55, 45.5, 1.14, 'fierce', 10),
          gloss(38, 37.5, 5.2, 2.5, -35),
          glints([[94, 24, 2.4], [84, 94, 1.8]])
        )
      }
    },
    {
      name: 'Storm Roc',
      blurb: 'The legend: a storm roc whose great white-tipped wings span the whole frame — the near wing sweeping up and back in front, the far wing towering behind its head — a seven-feather crest streaming back behind a tall silver tiara with a big sky-blue gem, long golden tail plumes, big hooked talons on feathered legs thrust out, and two great swooshes of storm wind curling round it. Furious eyes, the hooked beak wide open in a war cry.',
      draw: (uid) => {
        const p = pen(uid)
        const [cx, cy, rx, ry] = [50, 51, 22, 24.5]
        return p.done(
          gust([[44, 97], [29, 97], [15, 92], [6, 82], ...spiral(12, 73, 7.5, 2, 165, 425, 8)], 8.5),
          gust([[58, 97], [71, 97], [84, 94], ...spiral(89, 86, 6, 1.8, 90, -170, 7)], 6.5),
          tail(p, [cx - 8, cy + ry - 5], [[100, 22, 8.5], [117, 27, 9.5], [134, 26, 9], [151, 21, 8], [166, 15, 7]]),
          crest(p, cx + 2, cy - ry + 3, [[-162, 14, 6], [-148, 18, 6.6], [-134, 23, 7.2], [-120, 27, 7.6], [-106, 23, 7], [-93, 17, 6.2], [-82, 11, 5.4]]),
          wing(p, [cx + 9, cy - 13], -58, 30, { side: 1, n: 5, t: FAR, depth: 0.8, tips: true }),
          foot([cx - 1, cy + ry - 7], [cx + 9, cy + ry + 6], 1, true),
          body(p, cx, cy, rx, ry),
          crown(cx + 3, cy - ry + 6, 20, 7.5, { style: 'tiara', n: 5, metal: SILVER, gem: GEM, band: 4.2 }),
          foot([cx + 10, cy + ry - 4], [cx + 22, cy + ry + 5], 1.22),
          trouser(p, cx + 10, cy + ry - 5, 5.3),
          wing(p, [cx - 17, cy - 5], 228, 40, { side: -1, n: 6, tips: true }),
          eyes(p, 55.5, 45.5, 1.2, 'fury', 22),
          gloss(37, 37, 5.4, 2.6, -35),
          glints([[95, 16, 2.4]])
        )
      }
    }
  ]
}
