/**
 * ─── The evolution drawing kit ──────────────────────────────────────────────
 *
 * Pure TS primitives that return SVG markup for a `viewBox="0 0 100 100"` box,
 * in the Merge Legions house style (art-style.md §1–§4): a heavy BLACK ink
 * outline, flat saturated colour in 2–3 HARD cel steps lit from the upper
 * left, ONE crisp gloss, and a face with attitude. Every creature of the 40
 * evolution designs (`docs/evolution-bible.md`) is built from these parts, so
 * the lines look drawn by one hand before any painting exists — and the
 * painter later receives references that already agree with each other.
 *
 * CONTRACT — the same as `src/game/elementalArt.ts`: a design is
 * `(uid) => string`, the inner markup of an `<svg viewBox="0 0 100 100">`,
 * `<defs>` included, and every id it defines starts with `uid` so any number
 * of instances can share one page (the panel shows ~100 at once).
 *
 *   draw: (uid) => {
 *     const p = pen(uid)                 // ONE pen per draw() call — it owns the ids
 *     return p.done(                     // args are evaluated first, so every def
 *       tail,                            //   a part registers lands in <defs>
 *       cel(p, BODY, TONE, { c: [50, 58] }),
 *       face(p, { x: 53, y: 56, mood: 'cute' }),
 *       gloss(40, 44, 6)
 *     )
 *   }
 *
 * UNITS. 1 unit = 2.56 px on the 256 px sprite. `W.out` (1.95) is the ~5 px
 * silhouette line the painted portraits carry; parts and inner lines step
 * down (§3: "heavier on the outer silhouette than on inner detail lines").
 *
 * RULES THE PRIMITIVES ENFORCE (so a family file cannot drift):
 *   • NOTHING IS SEE-THROUGH (§12): no opacity washes, no soft bloom. The
 *     painter keys the sprite off magenta; a translucent glow comes back pink.
 *     Auras here are opaque, outlined, hard-edged rays / rings / discs. The one
 *     sanctioned translucency is `blush` on the body (never over the key).
 *   • FACING RIGHT: faces sit a little right of the body axis and look right;
 *     the arena mirrors enemies with scaleX(-1), so no text, letters or
 *     asymmetric runes anywhere.
 *   • NaN is never masked — `f()` prints it, and the tests reject the markup.
 *
 * PURE: no Vue, no DOM — imported by the /units panel, tests and (later) the
 * art pipeline.
 */

// ─── Numbers & points ────────────────────────────────────────────────────────

export type Pt = readonly [number, number]
/** A path node for `smoothD`: `[x, y]` smooth, or `[x, y, k]` with a per-node
 *  tension — `0` is a sharp corner (flame tips, spikes), `1` the default. */
export type Node = readonly [number, number] | readonly [number, number, number]

/** Two-decimal number for compact markup. NaN / Infinity are NOT masked. */
export const f = (n: number): string => {
  const r = Math.round(n * 100) / 100
  return String(r === 0 ? 0 : r)
}
export const pt = (x: number, y: number): string => `${f(x)} ${f(y)}`
export const toRad = (deg: number): number => (deg * Math.PI) / 180
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const mix = (a: Pt, b: Pt, t: number): Pt => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]
/** The point `r` from (cx, cy) at `deg` (0° = right, 90° = down — SVG space). */
export const polar = (cx: number, cy: number, r: number, deg: number): Pt =>
  [cx + Math.cos(toRad(deg)) * r, cy + Math.sin(toRad(deg)) * r]
export const rotPt = ([x, y]: Pt, [cx, cy]: Pt, deg: number): Pt => {
  const a = toRad(deg)
  const c = Math.cos(a)
  const s = Math.sin(a)
  return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]
}
export const rotPts = (pts: readonly Pt[], c: Pt, deg: number): Pt[] => pts.map((p) => rotPt(p, c, deg))
export const mirPts = <T extends Node>(pts: readonly T[], cx = 50): T[] =>
  pts.map((p) => [2 * cx - p[0], ...p.slice(1)] as unknown as T)
/**
 * A symmetric loop from its right half: `half` runs from the TOP of the axis,
 * clockwise down the right side, to the BOTTOM of the axis (both endpoints on
 * x = cx). Returns the whole clockwise loop, ready for `smoothD` / `polyD`.
 */
export const sym = <T extends Node>(half: readonly T[], cx = 50): T[] =>
  [...half, ...mirPts(half.slice(1, -1), cx).reverse()]

/** Seeded PRNG (mulberry32): the same seed draws the same rocks and specks. */
export const rng = (seed: number): (() => number) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ─── Ink ─────────────────────────────────────────────────────────────────────

export const INK = '#141018'
/** Outline weights in viewBox units (×2.56 = px at 256). */
export const W = {
  /** the outer silhouette: ~5 px at 256 */
  out: 1.95,
  /** limbs, crests, props: ~4 px */
  part: 1.6,
  /** inner lines, eyes, mouths: ~3 px */
  in: 1.2,
  /** facet / crack / quill detail: ~2 px */
  fine: 0.85
} as const

/** Outline attributes at weight `w`. */
export const ink = (w: number = W.out): string =>
  `stroke="${INK}" stroke-width="${f(w)}" stroke-linejoin="round" stroke-linecap="round"`

// ─── Path builders ───────────────────────────────────────────────────────────

export const circleD = (cx: number, cy: number, r: number): string =>
  `M${pt(cx - r, cy)} A${f(r)} ${f(r)} 0 1 0 ${pt(cx + r, cy)} A${f(r)} ${f(r)} 0 1 0 ${pt(cx - r, cy)} Z`
export const ellipseD = (cx: number, cy: number, rx: number, ry: number): string =>
  `M${pt(cx - rx, cy)} A${f(rx)} ${f(ry)} 0 1 0 ${pt(cx + rx, cy)} A${f(rx)} ${f(ry)} 0 1 0 ${pt(cx - rx, cy)} Z`
export const polyD = (pts: readonly Node[]): string => `M${pts.map((p) => pt(p[0], p[1])).join(' L')} Z`
export const lineD = (pts: readonly Node[]): string => `M${pts.map((p) => pt(p[0], p[1])).join(' L')}`
export const rrectD = (x: number, y: number, w: number, h: number, r: number): string => {
  const k = Math.min(r, w / 2, h / 2)
  return `M${pt(x + k, y)} H${f(x + w - k)} Q${pt(x + w, y)} ${pt(x + w, y + k)} V${f(y + h - k)} Q${pt(x + w, y + h)} ${pt(x + w - k, y + h)} H${f(x + k)} Q${pt(x, y + h)} ${pt(x, y + h - k)} V${f(y + k)} Q${pt(x, y)} ${pt(x + k, y)} Z`
}

/**
 * A smooth Catmull-Rom curve through `nodes` as cubic Béziers. Per-node
 * tension (`[x, y, 0]`) makes a sharp corner — flame tips, spikes, claws.
 */
export const smoothD = (nodes: readonly Node[], closed = true, tension = 1): string => {
  const n = nodes.length
  if (n < 3) return closed ? polyD(nodes) : lineD(nodes)
  const at = (i: number): Node => (closed ? nodes[((i % n) + n) % n]! : nodes[Math.max(0, Math.min(n - 1, i))]!)
  const k = (p: Node): number => ((p.length > 2 ? (p as readonly number[])[2]! : 1) * tension) / 6
  let d = `M${pt(at(0)[0], at(0)[1])}`
  const segs = closed ? n : n - 1
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1)
    const p1 = at(i)
    const p2 = at(i + 1)
    const p3 = at(i + 2)
    const k1 = k(p1)
    const k2 = k(p2)
    d += ` C${pt(p1[0] + (p2[0] - p0[0]) * k1, p1[1] + (p2[1] - p0[1]) * k1)} ${pt(p2[0] - (p3[0] - p1[0]) * k2, p2[1] - (p3[1] - p1[1]) * k2)} ${pt(p2[0], p2[1])}`
  }
  return closed ? `${d} Z` : d
}

/** A closed blob of `n` points round (cx, cy), radii jittered by `jit` (seeded). */
export const blobPts = (cx: number, cy: number, rx: number, ry: number, n = 8, jit = 0, seed = 1, rot = -90): Pt[] => {
  const r = rng(seed)
  return Array.from({ length: n }, (_, i) => {
    const a = toRad(rot + (i * 360) / n)
    const j = 1 + (r() * 2 - 1) * jit
    return [cx + Math.cos(a) * rx * j, cy + Math.sin(a) * ry * j] as Pt
  })
}

// ─── The pen: ids and <defs> ─────────────────────────────────────────────────

export type Stop = readonly [offset: number, color: string]

export interface Pen {
  /** The sanitised uid every id starts with. */
  readonly uid: string
  /** A fresh id (`<uid>-<tag><n>`), unique within this pen. */
  id(tag?: string): string
  /** Register raw markup in <defs>. */
  def(markup: string): void
  /** A linear gradient (objectBoundingBox) — returns `url(#…)`. */
  lin(stops: readonly Stop[], x1?: number, y1?: number, x2?: number, y2?: number): string
  /** A radial gradient (objectBoundingBox) — returns `url(#…)`. */
  rad(stops: readonly Stop[], cx?: number, cy?: number, r?: number): string
  /** A clip path from `d` — returns `url(#…)`. */
  clip(d: string): string
  /** `<defs>` (if any) followed by the parts, back to front. */
  done(...parts: readonly (string | false | null | undefined)[]): string
}

const stopsM = (s: readonly Stop[]): string => s.map(([o, c]) => `<stop offset="${f(o)}" stop-color="${c}"/>`).join('')

export const pen = (uid: string): Pen => {
  const pre = uid.replace(/[^A-Za-z0-9_-]/g, '') || 'u'
  const defs: string[] = []
  let n = 0
  const id = (tag = 'd'): string => `${pre}-${tag}${n++}`
  return {
    uid: pre,
    id,
    def: (m) => { defs.push(m) },
    lin(stops, x1 = 0, y1 = 0, x2 = 0, y2 = 1) {
      const i = id('l')
      defs.push(`<linearGradient id="${i}" x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}">${stopsM(stops)}</linearGradient>`)
      return `url(#${i})`
    },
    rad(stops, cx = 0.38, cy = 0.32, r = 0.8) {
      const i = id('r')
      defs.push(`<radialGradient id="${i}" cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}">${stopsM(stops)}</radialGradient>`)
      return `url(#${i})`
    },
    clip(d) {
      const i = id('c')
      defs.push(`<clipPath id="${i}"><path d="${d}"/></clipPath>`)
      return `url(#${i})`
    },
    done: (...parts) => (defs.length ? `<defs>${defs.join('')}</defs>` : '') + parts.filter(Boolean).join('')
  }
}

// ─── Fills: flat parts and cel-shaded volumes ────────────────────────────────

/** A flat outlined part. */
export const shape = (d: string, fill: string, w: number = W.part, extra = ''): string =>
  `<path d="${d}" fill="${fill}"${w > 0 ? ` ${ink(w)}` : ''}${extra}/>`

/** The four values of a cel-shaded material: shadow band, local colour, lit plane. */
export interface Tone {
  base: string
  shade: string
  light?: string
  /** An optional darkest rim inside the shadow band (a 3rd step). */
  deep?: string
}

export interface CelOpts {
  /** Shape centre — the lit plane scales about it. */
  c: Pt
  /** Width of the shadow band on the lower right. Default 4.5. */
  shade?: number
  /** Width of the `deep` rim inside it. Default 1.6. */
  deep?: number
  /** Lit plane scale (0 = none). Default 0.62. */
  lightK?: number
  /** How far the lit plane sits toward the light. Default 4.5. */
  lightOff?: number
  /** Light comes FROM this direction (deg, SVG space). Default 225 = upper left. */
  ang?: number
  /** Outline weight; 0 = no outline. Default W.out. */
  w?: number
  /** Markup clipped inside the shape, over the shading (facets, cracks, specks). */
  inner?: string
}

/**
 * A cel-shaded volume with HARD value steps: the shape filled in its shadow,
 * the local colour laid over it shifted toward the light (a crescent of shadow
 * stays on the lower right), a smaller lit plane toward the upper left, all
 * clipped to the shape, then the ink outline on top. Works for any path —
 * concave shapes (flames, clouds) get a shadow under each lobe for free.
 */
export const cel = (p: Pen, d: string, t: Tone, o: CelOpts): string => {
  const a = toRad(o.ang ?? 225)
  const ux = Math.cos(a)
  const uy = Math.sin(a)
  const sh = o.shade ?? 4.5
  const dp = o.deep ?? 1.6
  const k = o.lightK ?? 0.62
  const lo = o.lightOff ?? 4.5
  const [cx, cy] = o.c
  let g = ''
  if (t.deep) {
    g += `<path d="${d}" fill="${t.deep}"/>`
    g += `<path d="${d}" fill="${t.shade}" transform="translate(${pt(ux * dp, uy * dp)})"/>`
  } else {
    g += `<path d="${d}" fill="${t.shade}"/>`
  }
  g += `<path d="${d}" fill="${t.base}" transform="translate(${pt(ux * sh, uy * sh)})"/>`
  if (t.light && k > 0) {
    g += `<path d="${d}" fill="${t.light}" transform="translate(${pt(cx + ux * lo, cy + uy * lo)}) scale(${f(k)}) translate(${pt(-cx, -cy)})"/>`
  }
  g += o.inner ?? ''
  const w = o.w ?? W.out
  return `<g clip-path="${p.clip(d)}">${g}</g>${w > 0 ? `<path d="${d}" fill="none" ${ink(w)}/>` : ''}`
}

/** An ink-backed coloured stroke — rings, tails, vines, bolts, whiskers. */
export const inkLine = (d: string, color: string, w: number, border: number = W.in): string =>
  `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${f(w + border * 2)}" stroke-linecap="round" stroke-linejoin="round"/>` +
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${f(w)}" stroke-linecap="round" stroke-linejoin="round"/>`

// ─── Gloss: the ONE crisp highlight ──────────────────────────────────────────

/** A kidney bean in [-1, 1]: convex on top, concave underneath. */
const BEAN = 'M-1 .2C-.96-.42-.4-.82.3-.78C.86-.74 1.06-.42.92-.14C.82.04.58-.02.36-.08C-.12-.18-.52.02-.72.38C-.86.62-1.02.52-1 .2Z'

/**
 * The single crisp gloss (§3): a white kidney on the most spherical surface,
 * rotated so its convex side faces the light, plus an optional tiny glint.
 */
export const gloss = (x: number, y: number, rx: number, ry: number = rx * 0.55, rot = -38, color = '#ffffff', dot = true): string =>
  `<path d="${BEAN}" transform="translate(${pt(x, y)}) rotate(${f(rot)}) scale(${pt(rx, ry)})" fill="${color}"/>` +
  (dot ? `<circle cx="${f(x + rx * 0.95)}" cy="${f(y + ry * 0.35)}" r="${f(Math.max(0.7, ry * 0.3))}" fill="${color}"/>` : '')

/** A small round glint — for eyes, gems and orbs too small for a kidney. */
export const glint = (x: number, y: number, r: number, color = '#ffffff'): string =>
  `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${color}"/>`

// ─── Face system ─────────────────────────────────────────────────────────────

/**
 * `round`   white sclera, coloured iris, dark pupil, two catch-lights (creatures);
 * `glow`    solid glowing lens with a white-hot core, no pupil (elemental beings);
 * `cyclops` ONE big round eye with iris + pupil (Curio).
 */
export type EyeKind = 'round' | 'glow' | 'cyclops'
/** Mood sets the lids and brows. `cute` = wide open (hatchlings). */
export type Mood = 'cute' | 'bold' | 'fierce' | 'fury' | 'regal' | 'smug'
export type Mouth = 'smile' | 'cat' | 'o' | 'smirk' | 'fang' | 'grin' | 'fangs' | 'snarl' | 'roar' | 'none'
export type Pupil = 'round' | 'slit' | 'star'

export interface FaceOpts {
  /** Midpoint between the eyes. Put it a little RIGHT of the body axis (3/4 view facing right). */
  x: number
  y: number
  /** Scale: 1 ≈ a face 30 units wide. */
  s?: number
  eye?: EyeKind
  mood?: Mood
  mouth?: Mouth
  /** Iris colour (`round`, `cyclops`). */
  iris?: string
  pupil?: Pupil
  /** Glow colour (`glow`) — the white-hot core sits inside it. */
  glow?: string
  core?: string
  /** A dark socket behind glowing eyes (deep-set: stone, void). */
  socket?: string
  /** Pupil / core shift toward the facing side, in eye radii. Default 0.2. */
  look?: number
  /** Eye centre offset from the midpoint. Default 8.4. */
  gap?: number
  /** Eye radii at s = 1. Defaults per kind. */
  ew?: number
  eh?: number
  /** 3/4 turn 0..0.4: the far (right) eye narrows. Default 0.12. */
  turn?: number
  /** Mouth drop below the eye line at s = 1. Default 10.5. */
  mouthY?: number
  /** Mouth width multiplier. Default 1. */
  mw?: number
  /** Inside of an open mouth. Default dark red; a glowing being passes its glow. */
  mouthFill?: string
  /** Teeth / fang colour. */
  teeth?: string
  /** Cheek blush colour (hatchlings, juveniles) or false. */
  blush?: string | false
  /** Brow override: `auto` follows the mood; `none` hides it; `arc` = small raised arcs. */
  brow?: 'auto' | 'none' | 'arc'
  /** Brow fill (ink by default; a flame creature can pass its own). */
  browColor?: string
}

/** [outer, inner] lid drop as a fraction of the eye height; null = wide open. */
const LIDS: Record<Mood, readonly [number, number] | null> = {
  cute: null,
  bold: [0.05, 0.27],
  fierce: [0.08, 0.42],
  fury: [0.14, 0.55],
  regal: [0.2, 0.38],  // half-lidded but slanted in: cool, not bored
  smug: [0.4, 0.42]
}
/** Brow thickness [outer, inner] per mood. */
const BROWS: Record<Mood, readonly [number, number]> = {
  cute: [0, 0],
  bold: [1.2, 1.9],
  fierce: [1.5, 2.7],
  fury: [1.9, 3.4],
  regal: [0, 0],
  smug: [0, 0]
}

interface EyeGeo { x: number; y: number; rx: number; ry: number; side: -1 | 1 }

const mouthM = (p: Pen, kind: Mouth, x: number, y: number, s: number, mw: number, fillIn: string, teeth: string): string => {
  const w = 5.2 * s * mw
  const line = (d: string): string => `<path d="${d}" fill="none" ${ink(W.in * s)}/>`
  const withTeeth = (outline: string, teethD: string): string => {
    const c = p.clip(outline)
    return `<path d="${outline}" fill="${fillIn}"/><g clip-path="${c}"><path d="${teethD}" fill="${teeth}"/><ellipse cx="${f(x)}" cy="${f(y + 6.4 * s)}" rx="${f(w * 0.5)}" ry="${f(2.2 * s)}" fill="#ff5a6e"/></g><path d="${outline}" fill="none" ${ink(W.in * s)}/>`
  }
  switch (kind) {
    case 'none': return ''
    case 'smile': return line(`M${pt(x - w * 0.7, y)} Q${pt(x, y + 4 * s)} ${pt(x + w * 0.7, y)}`)
    case 'cat': return line(`M${pt(x - w * 0.75, y)} Q${pt(x - w * 0.37, y + 3.4 * s)} ${pt(x, y + 0.6 * s)} Q${pt(x + w * 0.37, y + 3.4 * s)} ${pt(x + w * 0.75, y)}`)
    case 'smirk': return line(`M${pt(x - w * 0.62, y + 1.2 * s)} Q${pt(x + w * 0.15, y + 3.4 * s)} ${pt(x + w * 0.78, y - 1.1 * s)}`)
    case 'o': return `<ellipse cx="${f(x)}" cy="${f(y + 1.5 * s)}" rx="${f(1.9 * s * mw)}" ry="${f(2.4 * s)}" fill="${fillIn}" ${ink(W.in * s * 0.9)}/>`
    case 'fang': {
      const o = `M${pt(x - w * 0.8, y)} Q${pt(x, y + 1.6 * s)} ${pt(x + w * 0.8, y)} Q${pt(x + w * 0.55, y + 5.4 * s)} ${pt(x, y + 5.6 * s)} Q${pt(x - w * 0.55, y + 5.4 * s)} ${pt(x - w * 0.8, y)} Z`
      return `<path d="${o}" fill="${fillIn}"/><path d="M${pt(x + w * 0.12, y + 0.9 * s)} L${pt(x + w * 0.34, y + 3.6 * s)} L${pt(x + w * 0.54, y + 0.7 * s)} Z" fill="${teeth}" ${ink(W.fine * s)}/><path d="${o}" fill="none" ${ink(W.in * s)}/>`
    }
    case 'grin': {
      const o = `M${pt(x - w, y - 0.4 * s)} Q${pt(x, y + 1.8 * s)} ${pt(x + w, y - 0.4 * s)} Q${pt(x + w * 0.8, y + 7.6 * s)} ${pt(x, y + 7.8 * s)} Q${pt(x - w * 0.8, y + 7.6 * s)} ${pt(x - w, y - 0.4 * s)} Z`
      const t = `M${pt(x - w - 1, y - 2)} L${pt(x + w + 1, y - 2)} L${pt(x + w + 1, y + 1.6 * s)} Q${pt(x, y + 4.4 * s)} ${pt(x - w - 1, y + 1.6 * s)} Z`
      return withTeeth(o, t)
    }
    case 'fangs': {
      const o = `M${pt(x - w, y - 0.4 * s)} Q${pt(x, y + 1.8 * s)} ${pt(x + w, y - 0.4 * s)} Q${pt(x + w * 0.8, y + 7.6 * s)} ${pt(x, y + 7.8 * s)} Q${pt(x - w * 0.8, y + 7.6 * s)} ${pt(x - w, y - 0.4 * s)} Z`
      const t = `M${pt(x - w * 0.72, y)} L${pt(x - w * 0.5, y + 4.4 * s)} L${pt(x - w * 0.26, y + 0.9 * s)} Z M${pt(x + w * 0.26, y + 0.9 * s)} L${pt(x + w * 0.5, y + 4.4 * s)} L${pt(x + w * 0.72, y)} Z`
      return withTeeth(o, t)
    }
    case 'snarl': {
      const o = `M${pt(x - w * 1.05, y)} Q${pt(x, y - 1.2 * s)} ${pt(x + w * 1.05, y)} Q${pt(x + w * 0.95, y + 6.4 * s)} ${pt(x, y + 6.6 * s)} Q${pt(x - w * 0.95, y + 6.4 * s)} ${pt(x - w * 1.05, y)} Z`
      const n = 5
      let t = `M${pt(x - w * 1.2, y - 2)} L${pt(x + w * 1.2, y - 2)}`
      for (let i = n; i >= 0; i--) t += ` L${pt(x - w + (2 * w * i) / n, y + (i % 2 ? 2.8 : 0.6) * s)}`
      t += ' Z'
      let b = `M${pt(x - w * 1.2, y + 9 * s)} L${pt(x + w * 1.2, y + 9 * s)}`
      for (let i = n - 1; i >= 1; i--) b += ` L${pt(x - w + (2 * w * i) / n, y + (i % 2 ? 4.2 : 6.2) * s)}`
      b += ' Z'
      return withTeeth(o, t + b)
    }
    case 'roar': {
      const o = `M${pt(x - w * 1.05, y - 0.6 * s)} Q${pt(x, y + 0.8 * s)} ${pt(x + w * 1.05, y - 0.6 * s)} Q${pt(x + w * 1.05, y + 9.4 * s)} ${pt(x, y + 9.8 * s)} Q${pt(x - w * 1.05, y + 9.4 * s)} ${pt(x - w * 1.05, y - 0.6 * s)} Z`
      const t = `M${pt(x - w * 0.86, y)} L${pt(x - w * 0.6, y + 4.6 * s)} L${pt(x - w * 0.34, y + 0.5 * s)} Z M${pt(x + w * 0.34, y + 0.5 * s)} L${pt(x + w * 0.6, y + 4.6 * s)} L${pt(x + w * 0.86, y)} Z` +
        ` M${pt(x - w * 0.62, y + 9.2 * s)} L${pt(x - w * 0.44, y + 6 * s)} L${pt(x - w * 0.24, y + 9.6 * s)} Z M${pt(x + w * 0.24, y + 9.6 * s)} L${pt(x + w * 0.44, y + 6 * s)} L${pt(x + w * 0.62, y + 9.2 * s)} Z`
      return withTeeth(o, t)
    }
  }
}

/**
 * The house face. Eyes are cut by a LID LINE (clipped, so the shape stays
 * crisp) and the brow sits on that line as a solid ink wedge — the furrowed
 * look of the painted portraits. Mood drives lid + brow; `cute` leaves the
 * eyes wide open. Everything scales with `s`.
 */
export const face = (p: Pen, o: FaceOpts): string => {
  const s = o.s ?? 1
  const kind = o.eye ?? 'round'
  const mood = o.mood ?? 'bold'
  const look = o.look ?? 0.2
  const turn = o.turn ?? 0.12
  const gap = (o.gap ?? 8.4) * s
  const ew = (o.ew ?? (kind === 'cyclops' ? 10 : kind === 'glow' ? 5.2 : 5.4)) * s
  const eh = (o.eh ?? (kind === 'cyclops' ? 10 : kind === 'glow' ? 5.6 : 6.4)) * s
  const eyes: EyeGeo[] = kind === 'cyclops'
    ? [{ x: o.x, y: o.y, rx: ew, ry: eh, side: 1 }]
    : [
        { x: o.x - gap, y: o.y, rx: ew * (1 + turn * 0.25), ry: eh, side: -1 },
        { x: o.x + gap, y: o.y, rx: ew * (1 - turn * 0.5), ry: eh * (1 - turn * 0.15), side: 1 }
      ]
  const lid = LIDS[mood]
  const browT = BROWS[mood]
  const browOn = o.brow !== 'none'
  const browCol = o.browColor ?? INK
  let out = ''

  eyes.forEach((e, i) => {
    // Lid for this eye. `smug` droops the near eye and lifts the far one.
    let lidE = lid
    if (mood === 'smug' && e.side === 1) lidE = [0.16, 0.2]
    const top = e.y - e.ry
    let clipAttr = ''
    let browM = ''
    if (lidE) {
      if (kind === 'cyclops') {
        const yO = top + lidE[0] * 2 * e.ry
        const yI = top + lidE[1] * 2 * e.ry
        const L = e.x - e.rx - 3
        const R = e.x + e.rx + 3
        const slope = (yI - yO) / (e.rx + 3)
        const poly: Pt[] = [[L, yO], [e.x, yI], [R, yO], [R, e.y + e.ry + 3], [L, e.y + e.ry + 3]]
        clipAttr = ` clip-path="${p.clip(polyD(poly))}"`
        if (browOn && browT[1] > 0) {
          const tO = browT[0] * s
          const tI = browT[1] * s
          const xo = e.rx + 1.6 * s
          browM = `<path d="${polyD([[e.x - xo, yO + slope * -1.6 * s], [e.x, yI], [e.x + xo, yO + slope * -1.6 * s], [e.x + xo, yO - tO], [e.x, yI - tI], [e.x - xo, yO - tO]])}" fill="${browCol}" ${ink(W.fine * s)}/>`
        } else {
          browM = `<path d="M${pt(L + 2, yO)} L${pt(e.x, yI)} L${pt(R - 2, yO)}" fill="none" ${ink(W.in * s)}/>`
        }
      } else {
        const xO = e.x + e.side * e.rx
        const xI = e.x - e.side * e.rx
        const yO = top + lidE[0] * 2 * e.ry
        const yI = top + lidE[1] * 2 * e.ry
        const slope = (yI - yO) / (xI - xO)
        const yAt = (x: number): number => yO + slope * (x - xO)
        const xOe = xO + e.side * 3
        const xIe = xI - e.side * 3
        const bottom = e.y + e.ry + 3
        clipAttr = ` clip-path="${p.clip(polyD([[xOe, yAt(xOe)], [xIe, yAt(xIe)], [xIe, bottom], [xOe, bottom]]))}"`
        if (browOn && browT[1] > 0) {
          const xa = xO + e.side * 1.4 * s
          const xb = xI - e.side * 0.9 * s
          browM = `<path d="${polyD([[xa, yAt(xa)], [xb, yAt(xb)], [xb, yAt(xb) - browT[1] * s], [xa, yAt(xa) - browT[0] * s]])}" fill="${browCol}" ${ink(W.fine * s)}/>`
        } else {
          browM = `<path d="M${pt(xO + e.side * 0.6 * s, yAt(xO + e.side * 0.6 * s))} L${pt(xI - e.side * 0.4 * s, yAt(xI - e.side * 0.4 * s))}" fill="none" ${ink(W.in * s)}/>`
          if (mood === 'smug' && e.side === 1 && browOn) {
            browM += `<path d="M${pt(e.x - e.rx * 0.9, top - 2.2 * s)} Q${pt(e.x, top - 5 * s)} ${pt(e.x + e.rx, top - 2.8 * s)}" fill="none" ${ink(W.in * s)}/>`
          }
        }
      }
    } else if (o.brow === 'arc') {
      browM = `<path d="M${pt(e.x - e.rx * 0.7, top - 2.2 * s)} Q${pt(e.x, top - 4.4 * s)} ${pt(e.x + e.rx * 0.7, top - 2.2 * s)}" fill="none" ${ink(W.in * s)}/>`
    }

    const d = ellipseD(e.x, e.y, e.rx, e.ry)
    let inside = ''
    if (kind === 'glow') {
      const g = o.glow ?? '#bff4ff'
      inside += `<path d="${d}" fill="${g}"/>`
      inside += `<ellipse cx="${f(e.x + look * e.rx * 0.9)}" cy="${f(e.y + e.ry * 0.12)}" rx="${f(e.rx * 0.5)}" ry="${f(e.ry * 0.56)}" fill="${o.core ?? '#ffffff'}"/>`
    } else {
      const ir = Math.min(e.rx, e.ry) * (kind === 'cyclops' ? 0.62 : 0.74)
      const ix = e.x + look * e.rx * (kind === 'cyclops' ? 0.5 : 0.9)
      const iy = e.y + e.ry * 0.1
      inside += `<path d="${d}" fill="#ffffff"/>`
      inside += `<circle cx="${f(ix)}" cy="${f(iy)}" r="${f(ir)}" fill="${o.iris ?? '#5a2a14'}" ${ink(W.fine * s)}/>`
      const pup = o.pupil ?? 'round'
      if (pup === 'slit') inside += `<ellipse cx="${f(ix)}" cy="${f(iy)}" rx="${f(ir * 0.28)}" ry="${f(ir * 0.82)}" fill="#120c14"/>`
      else if (pup === 'star') inside += `<path d="${polyD(starPts(ix, iy, ir * 0.72, ir * 0.3, 4, -90))}" fill="#120c14"/>`
      else inside += `<circle cx="${f(ix)}" cy="${f(iy)}" r="${f(ir * 0.56)}" fill="#120c14"/>`
      inside += glint(ix - ir * 0.34, iy - ir * 0.36, ir * 0.3)
      inside += glint(ix + ir * 0.36, iy + ir * 0.34, ir * 0.13)
    }
    if (o.socket) out += `<path d="${ellipseD(e.x, e.y, e.rx + 1.7 * s, e.ry + 1.5 * s)}" fill="${o.socket}"/>`
    out += `<g${clipAttr}>${inside}<path d="${d}" fill="none" ${ink(W.in * s)}/></g>${browM}`
    if (o.blush && i < 2) {
      out += `<ellipse cx="${f(e.x - e.side * 0.6 * s)}" cy="${f(e.y + e.ry + 2.6 * s)}" rx="${f(3.4 * s)}" ry="${f(1.8 * s)}" fill="${o.blush}" opacity="0.6"/>`
    }
  })

  const mx = o.x + look * 3 * s
  const my = o.y + (o.mouthY ?? 10.5) * s
  out += mouthM(p, o.mouth ?? 'smile', mx, my, s, o.mw ?? 1, o.mouthFill ?? '#4a0d18', o.teeth ?? '#ffffff')
  return out
}

// ─── Element motifs ──────────────────────────────────────────────────────────

/** Points of an n-armed star (outer R, inner r), first arm at `rot`°. */
export const starPts = (cx: number, cy: number, R: number, r: number, n = 5, rot = -90): Pt[] =>
  Array.from({ length: n * 2 }, (_, i) => polar(cx, cy, i % 2 === 0 ? R : r, rot + (i * 180) / n))

/** A four-point sparkle with ink — magic, glints, crit flashes. */
export const sparkle = (x: number, y: number, r: number, color = '#fff6c8', w: number = W.fine): string => {
  const k = r * 0.22
  return `<path d="M${pt(x, y - r)} Q${pt(x + k, y - k)} ${pt(x + r, y)} Q${pt(x + k, y + k)} ${pt(x, y + r)} Q${pt(x - k, y + k)} ${pt(x - r, y)} Q${pt(x - k, y - k)} ${pt(x, y - r)} Z" fill="${color}" ${ink(w)}/>`
}

/** A star speck (no outline) — inside void / cosmic bodies. */
export const speck = (x: number, y: number, r: number, color = '#ffffff'): string =>
  `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${color}"/>`

/** Colours of a fire tongue, rim to core. */
export interface FlameTone { rim: string; base: string; core: string }

/**
 * One flame tongue: base centred on (x, y), tip `h` up, leaning `lean` units
 * sideways (negative = back, i.e. left, for a creature facing right).
 */
export const tongueD = (x: number, y: number, w: number, h: number, lean = 0): string => {
  const tx = x + lean
  const ty = y - h
  return `M${pt(x - w / 2, y)} C${pt(x - w * 0.62, y - h * 0.5)} ${pt(tx - w * 0.28 + lean * 0.1, ty + h * 0.34)} ${pt(tx, ty)} C${pt(tx + w * 0.12 - lean * 0.25, ty + h * 0.42)} ${pt(x + w * 0.62, y - h * 0.42)} ${pt(x + w / 2, y)} Z`
}

/**
 * A flame tongue in WORLD space: base centred on `b`, pointing along `deg`,
 * `len` long, `w` wide at the base; `flow` (a world vector) bends the tip —
 * the same flow on every tongue makes a whole mane stream one way (back and
 * up for a creature facing right: flow ≈ [-6, -2]).
 */
export const tongueW = (b: Pt, deg: number, w: number, len: number, flow: Pt = [0, 0]): string => {
  const dx = Math.cos(toRad(deg))
  const dy = Math.sin(toRad(deg))
  // local (u across, v along) → world; +u is clockwise of the direction
  const L = (u: number, v: number, k = 0): Pt => [b[0] - dy * u + dx * v + flow[0] * k, b[1] + dx * u + dy * v + flow[1] * k]
  // A bulbous base and a tip that hooks along `flow` (the tip moves most).
  const bl = L(-w / 2, 0)
  const c1 = L(-w * 0.74, len * 0.38, 0.12)
  const c2 = L(-w * 0.2, len * 0.64, 0.42)
  const tip = L(0, len, 1)
  const c3 = L(w * 0.3, len * 0.54, 0.26)
  const c4 = L(w * 0.72, len * 0.3, 0.06)
  const br = L(w / 2, 0)
  return `M${pt(bl[0], bl[1])} C${pt(c1[0], c1[1])} ${pt(c2[0], c2[1])} ${pt(tip[0], tip[1])} C${pt(c3[0], c3[1])} ${pt(c4[0], c4[1])} ${pt(br[0], br[1])} Z`
}

/** One tongue of a flame mass: direction (deg), length past the body edge, optional width. */
export interface FlameTip { deg: number; len: number; w?: number }

export interface FlameMassOpts {
  /** The world vector every tip streams along. Default [-5, -2] (back and up). */
  flow?: Pt
  /** Where the tongue bases sit, as a fraction of r (hidden inside the body). Default 0.72. */
  inset?: number
  /** Default tongue width as a fraction of r. Default 0.62. */
  width?: number
  /** Colour of the middle layer and of the hot core ('' = none). */
  mid?: string
  core?: string
  /** Shadow band width. Default 2.2. */
  shade?: number
  /** Sweep: every tongue points partly toward this direction (deg) instead
   *  of straight out — a mane streams back like hair instead of radiating
   *  like a sun. Default: none. */
  sweep?: number
  /** How much of the sweep direction each tongue takes (0..1). Default 0.5. */
  sweepK?: number
}

/** Blend two angles (deg) the short way round. */
const blendDeg = (a: number, b: number, k: number): number => {
  const d = (((b - a) % 360) + 540) % 360 - 180
  return a + d * k
}

/**
 * ONE merged flame silhouette growing out of a body circle (cx, cy, r) — a
 * mane, a corona, a bonfire aura, a wisp. All tongues are inked in one pass
 * and filled together inside their union, so the outline only runs round the
 * OUTSIDE of the mass (it reads as one fire, not a fan of spikes); a middle
 * and a hot core layer of the same tongues, shorter, give the inner flames.
 * Draw it BEHIND the body it grows from.
 */
export const flameMass = (p: Pen, cx: number, cy: number, r: number, tips: readonly FlameTip[], t: Tone, o: FlameMassOpts = {}): string => {
  const flow = o.flow ?? [-5, -2]
  const inset = o.inset ?? 0.72
  const wr = o.width ?? 0.62
  const layer = (kw: number, kl: number, kf: number): string => tips.map((tp) => {
    const b = polar(cx, cy, r * inset, tp.deg)
    const dir = o.sweep === undefined ? tp.deg : blendDeg(tp.deg, o.sweep, o.sweepK ?? 0.5)
    return tongueW(b, dir, (tp.w ?? r * wr) * kw, (r * (1 - inset) + tp.len) * kl, [flow[0] * kf, flow[1] * kf])
  }).join(' ')
  const all = layer(1, 1, 1)
  const sh = o.shade ?? 2.2
  let g = `<path d="${all}" fill="${t.deep ?? t.shade}"/>`
  g += `<path d="${all}" fill="${t.shade}" transform="translate(${pt(-sh * 0.25, -sh * 0.25)})"/>`
  g += `<path d="${all}" fill="${t.base}" transform="translate(${pt(-sh * 0.7, -sh * 0.7)})"/>`
  if (o.mid !== '') g += `<path d="${layer(0.66, 0.74, 0.8)}" fill="${o.mid ?? t.light ?? t.base}"/>`
  if (o.core) g += `<path d="${layer(0.36, 0.46, 0.55)}" fill="${o.core}"/>`
  return `<path d="${all}" fill="${INK}" stroke="${INK}" stroke-width="${f(W.out * 2)}" stroke-linejoin="round"/><g clip-path="${p.clip(all)}">${g}</g>`
}

/** An outlined flame tongue with its hot core — ember manes, auras, wisps. */
export const flame = (x: number, y: number, w: number, h: number, lean: number, t: FlameTone, ow: number = W.part): string =>
  `<path d="${tongueD(x, y, w, h, lean)}" fill="${t.base}" ${ink(ow)}/>` +
  `<path d="${tongueD(x + w * 0.06, y - h * 0.04, w * 0.5, h * 0.62, lean * 0.62)}" fill="${t.core}"/>`

/**
 * A crystal shard — a long faceted hexagon from `root` (x, y) toward `deg`,
 * split down its axis into a lit and a shaded plane. Ice crests, orbiting
 * shards, icicle mantles; stone and gems too with other tones.
 */
export const shard = (x: number, y: number, len: number, w: number, deg: number, t: Tone, ow: number = W.part): string => {
  const at = (along: number, across: number): Pt => {
    const a = toRad(deg)
    return [x + Math.cos(a) * along - Math.sin(a) * across, y + Math.sin(a) * along + Math.cos(a) * across]
  }
  const rl = at(0, -w * 0.42)
  const sl = at(len * 0.7, -w / 2)
  const tip = at(len, 0)
  const sr = at(len * 0.7, w / 2)
  const rr = at(0, w * 0.42)
  const mid0 = at(0, 0)
  const mid1 = at(len * 0.7, 0)
  // The "-w" half faces (sin a, -cos a); it is lit when that points up-left.
  const leftLit = Math.cos(toRad(deg)) - Math.sin(toRad(deg)) > 0
  const litHalf = leftLit ? [rl, sl, tip, mid1, mid0] : [mid0, mid1, tip, sr, rr]
  return `<path d="${polyD([rl, sl, tip, sr, rr])}" fill="${t.shade}"/>` +
    `<path d="${polyD(litHalf)}" fill="${t.light ?? t.base}"/>` +
    `<path d="${polyD([mid1, tip, leftLit ? sr : sl])}" fill="${t.base}"/>` +
    `<path d="${lineD([mid0, mid1, tip])}" fill="none" stroke="${INK}" stroke-width="${f(W.fine * 0.8)}" stroke-linecap="round" opacity="0.55"/>` +
    `<path d="${polyD([rl, sl, tip, sr, rr])}" fill="none" ${ink(ow)}/>`
}

/** The four values of a faceted material, brightest first. */
export interface FacetTone { hi: string; light: string; base: string; shade: string }

export interface FacetOpts {
  /** Outer outline in UNIT coords (-1..1, scaled by rx / ry). Default: a regular n-gon. */
  outer?: readonly Pt[]
  /** The table facet in unit coords, same vertex count. Default: `outer` × `table`. */
  inner?: readonly Pt[]
  n?: number
  rot?: number
  /** Table scale when `inner` is not given. Default 0.6. */
  table?: number
  /** Table shift (units) — toward the face side. */
  tableOff?: Pt
  /** Table colour. Default `light`. */
  tableFill?: string
  /** Markup laid over the facets, under the outline (an inner glow, a heart). */
  over?: string
  w?: number
}

/**
 * A faceted gem body: an outer polygon, a flat TABLE facet (where a face
 * goes) and bevel facets between them, each lit by how squarely it faces the
 * upper-left light — four hard values. The Frost body; any crystal or gem.
 * Returns the markup and both polygons in world coords.
 */
export const facetGem = (cx: number, cy: number, rx: number, ry: number, t: FacetTone, o: FacetOpts = {}): { markup: string; outer: Pt[]; inner: Pt[] } => {
  const n = o.outer?.length ?? o.n ?? 6
  const rot = o.rot ?? -90
  const k = o.table ?? 0.6
  const [ox, oy] = o.tableOff ?? [0, 0]
  const unitOuter: Pt[] = o.outer ? [...o.outer] : Array.from({ length: n }, (_, i) => polar(0, 0, 1, rot + (i * 360) / n))
  const unitInner: Pt[] = o.inner ? [...o.inner] : unitOuter.map(([x, y]) => [x * k, y * k] as Pt)
  const outer = unitOuter.map(([x, y]) => [cx + x * rx, cy + y * ry] as Pt)
  const inner = unitInner.map(([x, y]) => [cx + ox + x * rx, cy + oy + y * ry] as Pt)
  let m = ''
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const mx = (unitOuter[i]![0] + unitOuter[j]![0]) / 2
    const my = (unitOuter[i]![1] + unitOuter[j]![1]) / 2
    const lit = Math.cos(Math.atan2(my, mx) - toRad(225))
    const fill = lit > 0.8 ? t.hi : lit > 0.25 ? t.light : lit > -0.5 ? t.base : t.shade
    m += `<path d="${polyD([outer[i]!, outer[j]!, inner[j]!, inner[i]!])}" fill="${fill}" stroke="${INK}" stroke-width="${f(W.fine * 0.9)}" stroke-linejoin="round"/>`
  }
  m += `<path d="${polyD(inner)}" fill="${o.tableFill ?? t.light}" stroke="${INK}" stroke-width="${f(W.fine * 0.9)}" stroke-linejoin="round"/>`
  m += o.over ?? ''
  m += `<path d="${polyD(outer)}" fill="none" ${ink(o.w ?? W.out)}/>`
  return { markup: m, outer, inner }
}

export interface FistOpts {
  /** Which side the thumb curls toward: -1 = left (a fist on the body's right), 1 = right. */
  thumb?: -1 | 1
  /** Tilt in degrees. */
  tilt?: number
  /** Markup clipped inside the palm block (cracks, glow veins). */
  inner?: string
  /** A band round the wrist (gold cuffs for champions): its tone. */
  cuff?: Tone
  /** Spikes on the knuckles (legends). */
  spikes?: string
  /** Markup drawn over the finished fist, inside its tilt (lava cracks, runes of light). */
  over?: string
}

/**
 * A floating cartoon fist seen from the front — a palm block, four knuckle
 * segments across the top and a thumb across the lower front (the fists of
 * the painted brawlers and golems). Centre (x, y), half-width `r`.
 */
export const fist = (p: Pen, x: number, y: number, r: number, t: Tone, o: FistOpts = {}): string => {
  const th = o.thumb ?? -1
  let m = ''
  if (o.cuff) {
    m += cel(p, rrectD(x - r * 0.74, y + r * 0.6, r * 1.48, r * 0.6, r * 0.2), o.cuff, { c: [x, y + r * 0.9], shade: r * 0.16, deep: 0, lightK: 0.6, lightOff: r * 0.1, w: W.part })
  }
  // The back of the hand: a rounded block.
  m += cel(p, rrectD(x - r, y - r * 0.42, r * 2, r * 1.2, r * 0.46), t, { c: [x, y], shade: r * 0.3, deep: r * 0.1, lightK: 0.6, lightOff: r * 0.26, inner: o.inner, w: W.out })
  if (o.spikes) {
    for (const kx of [-0.7, -0.23, 0.23, 0.7]) {
      m += `<path d="${polyD([[x + kx * r - r * 0.15, y - r * 0.66], [x + kx * r, y - r * 1.24], [x + kx * r + r * 0.15, y - r * 0.66]])}" fill="${o.spikes}" ${ink(W.fine * 1.1)}/>`
    }
  }
  // Four curled fingers seen from the front: their rounded tops ARE the knuckles.
  for (let i = 0; i < 4; i++) {
    const fx = x - r + r * 0.04 + i * r * 0.48
    const fill = i === 0 ? (t.light ?? t.base) : i === 1 ? t.base : t.base
    m += `<path d="${rrectD(fx, y - r * 0.8, r * 0.48, r * 1.02, r * 0.23)}" fill="${fill}" ${ink(W.in)}/>`
    m += `<path d="M${pt(fx + r * 0.12, y - r * 0.6)} Q${pt(fx + r * 0.24, y - r * 0.68)} ${pt(fx + r * 0.36, y - r * 0.6)}" fill="none" stroke="${t.light ?? '#fff'}" stroke-width="${f(W.fine)}" stroke-linecap="round"/>`
  }
  // The thumb folds across the lower fingers, tip toward `th`.
  m += `<path d="${smoothD([[x - th * r * 1.02, y + r * 0.06], [x - th * r * 0.3, y + r * 0.02], [x + th * r * 0.36, y + r * 0.2, 0.7], [x - th * r * 0.24, y + r * 0.5], [x - th * r * 0.96, y + r * 0.46]])}" fill="${t.base}" ${ink(W.in)}/>`
  m += `<path d="M${pt(x - th * r * 0.62, y + r * 0.12)} Q${pt(x - th * r * 0.05, y + r * 0.08)} ${pt(x + th * r * 0.22, y + r * 0.2)}" fill="none" stroke="${t.light ?? t.base}" stroke-width="${f(W.fine)}" stroke-linecap="round"/>`
  m += o.over ?? ''
  return o.tilt ? `<g transform="rotate(${f(o.tilt)} ${pt(x, y)})">${m}</g>` : m
}

/** An irregular rock chunk with a lit top facet (seeded, so it never flickers). */
export const rock = (x: number, y: number, r: number, seed: number, t: Tone, ow: number = W.part): string => {
  const pts = blobPts(x, y, r, r * 0.86, 7, 0.18, seed, -80)
  const top = pts.map(([px, py]) => [x + (px - x) * 0.62 - r * 0.16, y + (py - y) * 0.55 - r * 0.24] as Pt)
  return `<path d="${polyD(pts)}" fill="${t.shade}" ${ink(ow)}/>` +
    `<path d="${polyD(pts.map(([px, py]) => [x + (px - x) * 0.86 - r * 0.08, y + (py - y) * 0.84 - r * 0.1] as Pt))}" fill="${t.base}"/>` +
    `<path d="${polyD(top)}" fill="${t.light ?? t.base}"/>` +
    `<path d="${polyD(pts)}" fill="none" ${ink(ow)}/>`
}

/** A feather from its quill end (x, y) toward `deg`. */
export const feather = (x: number, y: number, len: number, w: number, deg: number, t: Tone, ow: number = W.part): string => {
  const at = (along: number, across: number): Pt => {
    const a = toRad(deg)
    return [x + Math.cos(a) * along - Math.sin(a) * across, y + Math.sin(a) * along + Math.cos(a) * across]
  }
  const nodes: Node[] = [[...at(0, 0), 0], at(len * 0.3, -w * 0.5), at(len * 0.72, -w * 0.46), [...at(len, 0), 0.3], at(len * 0.72, w * 0.46), at(len * 0.3, w * 0.5)]
  const d = smoothD(nodes)
  const half: Node[] = [[...at(0, 0), 0], at(len * 0.3, -w * 0.5), at(len * 0.72, -w * 0.46), [...at(len, 0), 0.3], [...at(len * 0.5, 0), 0]]
  return `<path d="${d}" fill="${t.base}"/>` +
    `<path d="${smoothD(half)}" fill="${t.light ?? t.base}"/>` +
    `<path d="${lineD([at(len * 0.08, 0), at(len * 0.8, 0)])}" fill="none" stroke="${t.shade}" stroke-width="${f(W.fine)}" stroke-linecap="round"/>` +
    `<path d="${d}" fill="none" ${ink(ow)}/>`
}

/** A leaf from its stem (x, y) toward `deg`, with a midrib. */
export const leaf = (x: number, y: number, len: number, w: number, deg: number, t: Tone, ow: number = W.part): string => {
  const at = (along: number, across: number): Pt => {
    const a = toRad(deg)
    return [x + Math.cos(a) * along - Math.sin(a) * across, y + Math.sin(a) * along + Math.cos(a) * across]
  }
  const d = smoothD([[...at(0, 0), 0], at(len * 0.35, -w / 2), [...at(len, 0), 0], at(len * 0.45, w / 2)])
  const half = smoothD([[...at(0, 0), 0], at(len * 0.35, -w / 2), [...at(len, 0), 0], [...at(len * 0.5, 0), 0]])
  return `<path d="${d}" fill="${t.base}"/><path d="${half}" fill="${t.light ?? t.base}"/>` +
    `<path d="${lineD([at(len * 0.05, 0), at(len * 0.78, 0)])}" fill="none" stroke="${t.shade}" stroke-width="${f(W.fine)}" stroke-linecap="round"/>` +
    `<path d="${d}" fill="none" ${ink(ow)}/>`
}

/** A spiral of `turns` round (cx, cy) — void swirls, wind curls, whirlpools. */
export const swirlD = (cx: number, cy: number, r: number, turns = 1.6, start = 0): string => {
  const n = Math.max(8, Math.round(turns * 14))
  const pts: Pt[] = Array.from({ length: n + 1 }, (_, i) => {
    const k = i / n
    return polar(cx, cy, r * (0.12 + 0.88 * k), start + k * turns * 360)
  })
  return smoothD(pts, false)
}

/** A water droplet, point toward `deg` (default up), with its gloss. */
export const droplet = (x: number, y: number, r: number, t: Tone, deg = -90, ow: number = W.part): string => {
  const tip = polar(x, y, r * 2.1, deg)
  const d = smoothD([[tip[0], tip[1], 0], polar(x, y, r, deg + 70), polar(x, y, r, deg + 140), polar(x, y, r, deg + 180), polar(x, y, r, deg + 220), polar(x, y, r, deg + 290)])
  return `<path d="${d}" fill="${t.base}" ${ink(ow)}/>` +
    `<ellipse cx="${f(x + r * 0.28)}" cy="${f(y + r * 0.3)}" rx="${f(r * 0.5)}" ry="${f(r * 0.4)}" fill="${t.shade}"/>` +
    `<path d="${d}" fill="none" ${ink(ow)}/>` +
    glint(x - r * 0.35, y - r * 0.3, r * 0.3)
}

/** A bubble: pale fill, ink ring, one glint. */
export const bubble = (x: number, y: number, r: number, fill = '#e6f8ff', ow: number = W.fine): string =>
  `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}" ${ink(ow)}/>` + glint(x - r * 0.35, y - r * 0.35, r * 0.28)

/** A lightning bolt through `pts`, ink-backed. */
export const bolt = (pts: readonly Pt[], color = '#fff7a0', w = 1.8): string => inkLine(lineD(pts), color, w, W.fine)

/** A zig-zag bolt from a to b with `n` kinks of amplitude `amp` (seeded). */
export const boltPts = (a: Pt, b: Pt, n = 4, amp = 3, seed = 7): Pt[] => {
  const r = rng(seed)
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = Math.hypot(dx, dy) || 1
  const nx = -dy / len
  const ny = dx / len
  const pts: Pt[] = [a]
  for (let i = 1; i < n; i++) {
    const k = i / n
    const off = (i % 2 ? 1 : -1) * amp * (0.6 + r() * 0.5)
    pts.push([a[0] + dx * k + nx * off, a[1] + dy * k + ny * off])
  }
  pts.push(b)
  return pts
}

/** A six-armed snowflake with side branches, ink-backed. */
export const snowflake = (x: number, y: number, r: number, color = '#ffffff', w = 1.3): string => {
  let d = ''
  for (let i = 0; i < 6; i++) {
    const a = i * 60 - 90
    const tip = polar(x, y, r, a)
    const m = polar(x, y, r * 0.55, a)
    d += `M${pt(x, y)} L${pt(tip[0], tip[1])} `
    const b1 = polar(m[0], m[1], r * 0.3, a - 45)
    const b2 = polar(m[0], m[1], r * 0.3, a + 45)
    d += `M${pt(b1[0], b1[1])} L${pt(m[0], m[1])} L${pt(b2[0], b2[1])} `
  }
  return inkLine(d.trim(), color, w, W.fine)
}

/** A glossy sphere: cel volume + gloss — orbs, pearls, spark balls, moons. */
export const orb = (p: Pen, x: number, y: number, r: number, t: Tone, ow: number = W.part): string =>
  cel(p, circleD(x, y, r), t, { c: [x, y], shade: r * 0.34, deep: r * 0.12, lightK: 0.55, lightOff: r * 0.3, w: ow }) +
  gloss(x - r * 0.38, y - r * 0.4, r * 0.34, r * 0.2, -40, '#ffffff', false)

/** A faceted gem (round-cut) — crowns, chests, staffs. */
export const gem = (x: number, y: number, r: number, color: string, light = '#ffffff', ow: number = W.fine * 1.2): string => {
  const out = Array.from({ length: 8 }, (_, i) => polar(x, y, r, -90 + i * 45))
  const inn = Array.from({ length: 8 }, (_, i) => polar(x - r * 0.08, y - r * 0.1, r * 0.5, -90 + i * 45))
  return `<path d="${polyD(out)}" fill="${color}" ${ink(ow)}/>` +
    `<path d="${polyD([out[5]!, out[6]!, out[7]!, out[0]!, inn[0]!, inn[7]!, inn[6]!, inn[5]!])}" fill="${light}" opacity="0.55"/>` +
    `<path d="${polyD(out)}" fill="none" ${ink(ow)}/>` +
    glint(x - r * 0.3, y - r * 0.32, r * 0.24)
}

// ─── Aura, crown, crest (stages 4–5) ─────────────────────────────────────────

/**
 * Hard-edged light rays (opaque, outlined — §12). For small accents and VFX —
 * NOT as a legend's aura: a burst behind the body merges with the outline and
 * every legend turns into the same spiky ball in silhouette (bible §1 rule 6).
 */
export const rays = (cx: number, cy: number, r0: number, r1: number, n: number, halfDeg: number, fill: string, rot = 0, ow: number = W.fine * 1.2): string =>
  Array.from({ length: n }, (_, i) => {
    const a = rot + (i * 360) / n
    return `<path d="${polyD([polar(cx, cy, r0, a - halfDeg), polar(cx, cy, r1, a), polar(cx, cy, r0, a + halfDeg)])}" fill="${fill}" ${ink(ow)}/>`
  }).join('')

/** Alternating long/short rays in two colours — the capstone sunburst. */
export const burst = (cx: number, cy: number, r0: number, rLong: number, rShort: number, n: number, cLong: string, cShort: string, rot = 0): string =>
  rays(cx, cy, r0, rShort, n, 180 / n * 0.55, cShort, rot + 180 / n) + rays(cx, cy, r0, rLong, n, 180 / n * 0.62, cLong, rot)

/**
 * Half of an ink-backed elliptical ring, for rings that pass BEHIND then IN
 * FRONT of a body: draw 'back' before the body, 'front' after it.
 */
export const ringHalf = (cx: number, cy: number, rx: number, ry: number, rot: number, color: string, w: number, half: 'back' | 'front'): string => {
  const d = half === 'back'
    ? `M${pt(cx - rx, cy)} A${f(rx)} ${f(ry)} 0 0 1 ${pt(cx + rx, cy)}`
    : `M${pt(cx - rx, cy)} A${f(rx)} ${f(ry)} 0 0 0 ${pt(cx + rx, cy)}`
  return `<g transform="rotate(${f(rot)} ${pt(cx, cy)})">${inkLine(d, color, w)}</g>`
}

/** A whole ink-backed ring (halos, auras). */
export const ring = (cx: number, cy: number, rx: number, ry: number, color: string, w: number, rot = 0): string =>
  `<g transform="rotate(${f(rot)} ${pt(cx, cy)})">${inkLine(ellipseD(cx, cy, rx, ry), color, w)}</g>`

/** Precious metals. */
export const GOLD: Required<Tone> = { base: '#ffcf2e', shade: '#e0901a', light: '#fff09a', deep: '#9a5a08' }
export const SILVER: Required<Tone> = { base: '#dfe8f2', shade: '#9aa8ba', light: '#ffffff', deep: '#5f6b7a' }

export type CrownStyle = 'spiky' | 'tiara' | 'crenel' | 'circlet'

export interface CrownOpts {
  style?: CrownStyle
  /** Number of points (spiky / tiara). */
  n?: number
  metal?: Tone
  /** Gem colour on the band / points; '' for none. */
  gem?: string
  /** Band height. */
  band?: number
}

/**
 * A crown sitting on `baseY`, `w` wide, points up to `h` above the band. The
 * champion / legend motif — the SAME crown grows between stage 4 and 5
 * (more points, taller, bigger gem), never a different one.
 */
export const crown = (cx: number, baseY: number, w: number, h: number, o: CrownOpts = {}): string => {
  const style = o.style ?? 'spiky'
  const m = o.metal ?? GOLD
  const band = o.band ?? Math.max(3, h * 0.36)
  const L = cx - w / 2
  const R = cx + w / 2
  const top = baseY - band
  let body = ''
  if (style === 'crenel') {
    const n = o.n ?? 4
    const cw = w / (n * 2 - 1)
    const pts: Pt[] = [[L, baseY], [L, top - h]]
    for (let i = 0; i < n; i++) {
      const x0 = L + i * 2 * cw
      pts.push([x0 + cw, top - h])
      if (i < n - 1) pts.push([x0 + cw, top - h * 0.35], [x0 + 2 * cw, top - h * 0.35], [x0 + 2 * cw, top - h])
    }
    pts.push([R, top - h], [R, baseY])
    body = `<path d="${polyD(pts)}" fill="${m.base}" ${ink(W.part)}/>`
    body += `<path d="${polyD([[L + 1, baseY - 0.8], [L + 1, top], [R - 1, top], [R - 1, baseY - 0.8]])}" fill="${m.shade}" opacity="0.55"/>`
  } else if (style === 'circlet') {
    body = `<path d="M${pt(L, baseY)} Q${pt(cx, baseY + 2.2)} ${pt(R, baseY)} L${pt(R, top)} Q${pt(cx, top + 2.2)} ${pt(L, top)} Z" fill="${m.base}" ${ink(W.part)}/>`
  } else {
    const n = o.n ?? 5
    const pts: Node[] = [[L, baseY, 0]]
    for (let i = 0; i <= n * 2; i++) {
      const x = L + (w * i) / (n * 2)
      const tip = i % 2 === 1
      const mid = Math.abs(i - n) / n
      const hh = style === 'tiara' ? h * (1 - mid * 0.7) : h * (1 - mid * 0.25)
      pts.push([x, tip ? top - hh : top, 0])
    }
    pts.push([R, baseY, 0])
    body = `<path d="${polyD(pts)}" fill="${m.base}" ${ink(W.part)}/>`
    body += `<path d="M${pt(L + 1, top + 0.4)} L${pt(R - 1, top + 0.4)}" stroke="${m.shade}" stroke-width="${f(W.fine)}"/>`
    for (let i = 1; i <= n * 2; i += 2) {
      const x = L + (w * i) / (n * 2)
      const mid = Math.abs(i - n) / n
      const hh = style === 'tiara' ? h * (1 - mid * 0.7) : h * (1 - mid * 0.25)
      body += `<circle cx="${f(x)}" cy="${f(top - hh)}" r="${f(Math.max(0.9, w * 0.035))}" fill="${m.light ?? m.base}" ${ink(W.fine * 0.8)}/>`
    }
  }
  // lit left edge + band shine
  body += `<path d="M${pt(L + 1.6, baseY - 1)} L${pt(L + 1.6, top - (style === 'crenel' ? h - 1 : 0))}" stroke="${m.light ?? '#fff'}" stroke-width="${f(W.in)}" stroke-linecap="round"/>`
  if (o.gem !== '') body += gem(cx, baseY - band / 2, Math.max(1.6, band * 0.5), o.gem ?? '#ff3b5c')
  return body
}

/** Evenly fan `n` items from angle a0 to a1 (inclusive) — crests, manes, wings. */
export const fan = (n: number, a0: number, a1: number, fn: (deg: number, i: number, k: number) => string): string =>
  Array.from({ length: n }, (_, i) => {
    const k = n === 1 ? 0.5 : i / (n - 1)
    return fn(lerp(a0, a1, k), i, k)
  }).join('')

/** Mirror markup across x = cx (symmetric limbs, wings, horns). */
export const mirror = (markup: string, cx = 50): string => `<g transform="matrix(-1 0 0 1 ${f(2 * cx)} 0)">${markup}</g>`

/** Scale markup about a point (shrink a reused part for an earlier stage). */
export const scaleAt = (markup: string, cx: number, cy: number, k: number): string =>
  `<g transform="translate(${pt(cx, cy)}) scale(${f(k)}) translate(${pt(-cx, -cy)})">${markup}</g>`
