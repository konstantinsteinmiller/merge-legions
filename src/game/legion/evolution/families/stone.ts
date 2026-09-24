/**
 * ─── Stone — the boulder bastion ────────────────────────────────────────────
 *
 * One creature from pebble to walking mountain: a chiselled sandstone boulder,
 * wider than tall, flat-topped, cut into planes (a lit top slab whose edge is
 * the brow, a lit left flank, the front face, a shaded right cheek and
 * underside). The signature is the CRAG RIDGE — a small range of grey granite
 * mountain peaks rising behind its BACK (the left; it faces right), ONE merged
 * massif, each peak lit on its left face and banded with strata: 2 peaks (2) →
 * 3 (3) → taller, behind the crown (4) → a towering snow-capped range (5).
 *
 * Why the back and not the shoulders: a pair of points on the top corners of a
 * block with a face reads as ears or horns whatever their shape (tried: single
 * shards, merged outward-leaning clusters, upright peaks — all ears). One
 * asymmetric massif on the back reads as a mountain, and leaves the front of
 * the flat top free for the crown.
 *
 * The tank role arrives at stage 3 as two stubby rock legs and a round slate
 * shield gripped on the facing side (a stone rim → gold at 4 → gold with gold
 * rivets and a blazing amber boss at 5), a rock fist raised on the back side
 * (gold cuff from 4). The same gold battlement crown sits on the front of the
 * flat top at 4 and 5 (three merlons → four, taller, a bigger amber).
 *
 * Eyes: glowing amber lenses deep-set in dark sockets under the brow of the
 * top slab — wide at 1, glaring by 5.
 *
 * See docs/evolution-bible.md §Stone. PURE.
 */
import {
  GOLD, INK, W, cel, circleD, crown, f, face, fist, gem, gloss, glint, ink, lerp, pen, polyD, pt, rock, smoothD, sparkle,
  type Mood, type Mouth, type Node, type Pen, type Pt, type Tone
} from '../kit'
import { PALETTE } from '../palette'
import type { Lineage } from '../types'

const P = PALETTE.stone
/** Weathered sandstone going grey-brown in the shadow (never flat tan desert). */
const STONE: Tone = { base: '#bda07a', shade: '#8a7358', deep: '#5c4a38', light: '#dcc59c' }
/** The lit top slab and the lit left flank of the boulder. */
const TOP = '#ecd9b2'
const FLANK = '#d2b98f'
/** The crag ridge: mid-grey granite, darker than the lit slab (a mountain, not more body; pale blue-grey read as Frost's ice). */
const CRAG = { lit: '#bdb6ac', shade: '#80776c', strata: '#554c43' }
const SNOW = '#f6fbff'
/** Legs and fists: the body's stone, a step darker (they sit in its shadow). */
const LIMB: Tone = { base: '#ad9068', shade: '#7a6448', deep: '#54432f', light: '#d0b88e' }
/** Slate shield — mid-value so it holds on the navy arena. */
const SLATE: Tone = { base: '#9aa4b0', shade: '#6c7684', deep: '#4c535e', light: '#c6ced8' }
const AMBER = P.glow
const SOCKET = '#3a2c20'
const MOUTH = '#3a1a10'

/** A point of the boulder in unit coords (x −1..1 across `w`, y −1..1 down `h`). */
type U = readonly [number, number]
const at = (cx: number, cy: number, w: number, h: number) => ([u, v]: U): Pt => [cx + (u * w) / 2, cy + (v * h) / 2]

/** The boulder outline: flat top, chamfered corners, slightly hand-cut — wider than tall. */
const BOULDER: readonly U[] = [
  [-0.56, -1], [0.02, -1.04], [0.58, -1], [0.9, -0.84], [1.03, -0.3], [1.01, 0.4], [0.86, 0.86], [0.46, 1.02],
  [-0.08, 1.04], [-0.52, 1.01], [-0.88, 0.86], [-1.03, 0.36], [-1.03, -0.3], [-0.88, -0.84]
]
const boulderD = (cx: number, cy: number, w: number, h: number): string =>
  smoothD(BOULDER.map((u) => [...at(cx, cy, w, h)(u), 0.75] as Node))

/**
 * The boulder body — the same cut at every stage, only bigger: cel volume
 * (shade crescent lower right) + a lit top slab whose lower edge is the
 * chiselled brow, a lit left flank, facet edges and a few cracks and pits.
 */
const body = (p: Pen, cx: number, cy: number, w: number, h: number): string => {
  const A = at(cx, cy, w, h)
  const poly = (us: readonly U[], fill: string): string => `<path d="${polyD(us.map(A))}" fill="${fill}"/>`
  const edge = (us: readonly U[]): string => `<path d="M${us.map(A).map(([x, y]) => pt(x, y)).join(' L')}" fill="none" ${ink(W.fine)}/>`
  // planes: top slab, left flank, right cheek, underside
  const slab: U[] = [[-1.2, -1.2], [1.2, -1.2], [1.2, -0.66], [0.78, -0.6], [0.36, -0.5], [-0.12, -0.56], [-0.56, -0.47], [-0.84, -0.52], [-1.2, -0.5]]
  const flank: U[] = [[-1.2, -0.5], [-0.84, -0.52], [-0.72, 0.1], [-0.74, 0.66], [-0.62, 1.2], [-1.2, 1.2]]
  const cheek: U[] = [[1.2, -0.66], [0.78, -0.6], [0.84, 0.05], [0.72, 0.72], [0.52, 1.2], [1.2, 1.2]]
  const under: U[] = [[-0.74, 0.66], [-0.2, 0.8], [0.4, 0.76], [0.72, 0.72], [0.52, 1.2], [-0.62, 1.2]]
  let inner = poly(flank, FLANK) + poly(cheek, STONE.shade) + poly(under, STONE.shade) + poly(slab, TOP)
  inner += `<path d="${polyD([A([-1.2, -1.2]), A([-0.2, -1.2]), A([-0.5, -0.78]), A([-1.2, -0.7])])}" fill="#f6e8c8"/>` // slab highlight, upper left
  inner += edge([[-1.2, -0.5], [-0.84, -0.52], [-0.56, -0.47], [-0.12, -0.56], [0.36, -0.5], [0.78, -0.6], [1.2, -0.66]])
  inner += edge([[-0.84, -0.52], [-0.72, 0.1], [-0.74, 0.66], [-0.62, 1.2]])
  inner += edge([[0.78, -0.6], [0.84, 0.05], [0.72, 0.72], [0.52, 1.2]])
  inner += edge([[-0.74, 0.66], [-0.2, 0.8], [0.4, 0.76], [0.72, 0.72]])
  // hairline cracks + pits (seeded by position, so every stage carries the same marks)
  const crack = (us: readonly U[]): string => `<path d="M${us.map(A).map(([x, y]) => pt(x, y)).join(' L')}" fill="none" stroke="${STONE.deep}" stroke-width="${f(W.fine)}" stroke-linecap="round" stroke-linejoin="round"/>`
  inner += crack([[-0.3, -0.98], [-0.22, -0.8], [-0.3, -0.66]])
  inner += crack([[-0.62, 0.3], [-0.5, 0.42], [-0.54, 0.56]]) + crack([[-0.5, 0.42], [-0.38, 0.44]])
  inner += crack([[0.72, 0.3], [0.6, 0.4], [0.64, 0.52]])
  for (const [u, v, r] of [[-0.44, -0.84, 0.028], [0.52, -0.8, 0.022], [-0.9, -0.1, 0.022], [0.3, 0.9, 0.024]] as const) {
    const [x, y] = A([u, v])
    inner += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * w)}" fill="${STONE.shade}"/>`
  }
  return cel(p, boulderD(cx, cy, w, h), STONE, { c: [cx, cy], shade: w * 0.05, deep: w * 0.02, lightK: 0, inner })
}

// ─── Merged rock masses ──────────────────────────────────────────────────────

/** A clip that is the UNION of several paths (any winding). */
const unionClip = (p: Pen, ds: readonly string[]): string => {
  const id = p.id('c')
  p.def(`<clipPath id="${id}">${ds.map((d) => `<path d="${d}"/>`).join('')}</clipPath>`)
  return `url(#${id})`
}
/** Ink behind a merged mass: each part stroked at 2w, so only the OUTSIDE outline shows once filled. */
const inkUnder = (ds: readonly string[], w: number = W.out): string =>
  ds.map((d) => `<path d="${d}" fill="${INK}" stroke="${INK}" stroke-width="${f(w * 2)}" stroke-linejoin="round"/>`).join('')

/**
 * One mountain peak standing on the point `b`: `h` tall, `wd` wide at the
 * base, its tip leaning `lean` units sideways. Straight flanks (curved flanks
 * read as horns), a base as wide as the peak is tall (a narrow one reads as an
 * ear), split along its ridge into a LIT left face and a shaded right face —
 * the low-poly mountain read.
 */
interface PeakGeo { out: Pt[]; tip: Pt; lit: Pt[]; shade: Pt[]; bl: Pt; br: Pt; foot: Pt }
const peakGeo = (b: Pt, h: number, wd: number, lean: number): PeakGeo => {
  const bl: Pt = [b[0] - wd / 2, b[1]]
  const br: Pt = [b[0] + wd / 2, b[1]]
  const tip: Pt = [b[0] + lean, b[1] - h]
  const foot: Pt = [b[0] + lean * 0.3 + wd * 0.1, b[1]]
  // a small step on the left flank: layered rock
  const s1: Pt = [lerp(bl[0], tip[0], 0.5) - wd * 0.05, lerp(bl[1], tip[1], 0.5)]
  const s2: Pt = [lerp(bl[0], tip[0], 0.56) + wd * 0.03, lerp(bl[1], tip[1], 0.56)]
  // a skirt below the base, hidden behind the body (or showing as a rock face where it overhangs the back)
  const sk = h * 0.5
  const blL: Pt = [bl[0] + wd * 0.06, bl[1] + sk]
  const brL: Pt = [br[0] - wd * 0.06, br[1] + sk]
  const footL: Pt = [foot[0], foot[1] + sk]
  const out = [blL, bl, s1, s2, tip, br, brL]
  return { out, tip, lit: [blL, bl, s1, s2, tip, foot, footL], shade: [footL, foot, tip, br, brL], bl, br, foot }
}

/**
 * The crag ridge — the signature: a small mountain range rising from the
 * boulder's BACK (the left, it faces right), drawn behind the body so the top
 * slab cuts its feet. ONE merged massif inked round the outside; each peak lit
 * on its left face, shaded on its right, a strata band across, a finer line
 * where a nearer peak overlaps a farther one; snow caps on the legend. It is
 * asymmetric on purpose — a pair of points on the top corners reads as ears.
 * `peaks` = [x as a fraction of the half-width (−1 = back edge), y offset (down +), height, base width, lean (+ = forward)], far to near.
 */
const ridge = (p: Pen, cx: number, cy: number, w: number, h: number, peaks: readonly (readonly [number, number, number, number, number])[], snow = false): string => {
  const parts: string[] = []
  let fills = ''
  let lines = ''
  peaks.forEach(([xk, dy, ph, wd, lean], i) => {
    const g = peakGeo([cx + (xk * w) / 2, cy - h * 0.44 + dy], ph, wd, lean)
    parts.push(polyD(g.out))
    fills += `<path d="${polyD(g.shade)}" fill="${CRAG.shade}"/><path d="${polyD(g.lit)}" fill="${CRAG.lit}"/>`
    const s0: Pt = [lerp(g.bl[0], g.tip[0], 0.34), lerp(g.bl[1], g.tip[1], 0.34)]
    const s1: Pt = [lerp(g.br[0], g.tip[0], 0.34), lerp(g.br[1], g.tip[1], 0.34)]
    const sm: Pt = [lerp(g.foot[0], g.tip[0], 0.34), lerp(g.foot[1], g.tip[1], 0.34)]
    lines += `<path d="M${pt(s0[0], s0[1])} L${pt(sm[0], sm[1] + 1)} L${pt(s1[0], s1[1])}" fill="none" stroke="${CRAG.strata}" stroke-width="${f(W.fine)}" stroke-linecap="round" stroke-linejoin="round"/>`
    lines += `<path d="M${pt(g.foot[0], g.foot[1] + ph * 0.5)} L${pt(g.foot[0], g.foot[1])} L${pt(g.tip[0], g.tip[1])}" fill="none" stroke="${INK}" stroke-width="${f(W.fine)}" stroke-linecap="round"/>`
    if (snow) {
      const c = (k: number, q: Pt): Pt => [lerp(g.tip[0], q[0], k), lerp(g.tip[1], q[1], k)]
      const cap = [g.tip, c(0.42, g.br), c(0.3, g.foot), c(0.26, [lerp(g.foot[0], g.bl[0], 0.5), g.bl[1]]), c(0.44, g.bl)]
      fills += `<path d="${polyD(cap)}" fill="${SNOW}"/>`
      lines += `<path d="M${cap.slice(1).map(([x, y]) => pt(x, y)).join(' L')}" fill="none" stroke="${INK}" stroke-width="${f(W.fine)}" stroke-linejoin="round"/>`
    }
    if (i > 0) lines += `<path d="${polyD(g.out)}" fill="none" stroke="${INK}" stroke-width="${f(W.in)}" stroke-linejoin="round"/>`
  })
  return inkUnder(parts, W.part) + `<g clip-path="${unionClip(p, parts)}">${fills}${lines}</g>`
}

// ─── Role parts ──────────────────────────────────────────────────────────────

/** Two stubby rock legs (stage 3+), splayed, flat feet — drawn BEHIND the body. */
const legs = (p: Pen, cx: number, y: number, dx: number, w: number, h: number): string =>
  [-1, 1].map((s) => {
    const x = cx + s * dx
    const d = smoothD([[x - w * 0.42, y, 0.3], [x + w * 0.42, y, 0.3], [x + w * 0.58 + s * 1.2, y + h, 0.2], [x - w * 0.58 + s * 1.2, y + h, 0.2]])
    const toe = `<path d="M${pt(x - w * 0.5 + s * 1.2, y + h * 0.7)} L${pt(x + w * 0.52 + s * 1.2, y + h * 0.72)}" fill="none" ${ink(W.fine)}/>`
    return cel(p, d, LIMB, { c: [x, y + h / 2], shade: w * 0.2, deep: w * 0.06, lightK: 0.5, lightOff: w * 0.1, w: W.part, inner: toe })
  }).join('')

/**
 * The round slate shield, gripped on the facing side: a rim (stone → gold at
 * 4 → gold with studs at 5), a slate face with a carved peak, a boss (stone →
 * amber). Three rock fingers curl over its inner rim — it is HELD, not floating.
 */
const shield = (p: Pen, x: number, y: number, r: number, lvl: 3 | 4 | 5): string => {
  const rim: Tone = lvl >= 4 ? GOLD : LIMB
  let m = cel(p, circleD(x, y, r), rim, { c: [x, y], shade: r * 0.2, deep: r * 0.06, lightK: 0.6, lightOff: r * 0.2 })
  m += cel(p, circleD(x, y, r * 0.8), SLATE, { c: [x, y], shade: r * 0.14, deep: r * 0.05, lightK: 0.62, lightOff: r * 0.14, w: W.in })
  if (lvl === 5) {
    for (let i = 0; i < 8; i++) {
      const a = (i * 45 + 22.5) * Math.PI / 180
      m += `<circle cx="${f(x + Math.cos(a) * r * 0.9)}" cy="${f(y + Math.sin(a) * r * 0.9)}" r="${f(r * 0.07)}" fill="${GOLD.light}" ${ink(W.fine * 0.8)}/>`
    }
  }
  // a carved mountain on the slate (symmetric, survives mirroring)
  const pk = r * 0.46
  m += `<path d="${polyD([[x - pk, y + pk * 0.5], [x - pk * 0.35, y - pk * 0.3], [x - pk * 0.1, y + pk * 0.05], [x + pk * 0.3, y - pk * 0.62], [x + pk, y + pk * 0.5]])}" fill="${SLATE.shade}" stroke="${SLATE.deep}" stroke-width="${f(W.fine)}" stroke-linejoin="round"/>`
  const bossR = lvl === 5 ? r * 0.3 : lvl === 4 ? r * 0.26 : r * 0.22
  m += lvl >= 4
    ? gem(x, y + r * 0.08, bossR, AMBER, '#fff4c8', W.in)
    : `<circle cx="${f(x)}" cy="${f(y + r * 0.08)}" r="${f(bossR)}" fill="${SLATE.light}" ${ink(W.in)}/>` + glint(x - bossR * 0.35, y - bossR * 0.3 + r * 0.08, bossR * 0.3)
  // the gripping fingers over the inner (left) rim
  for (let i = 0; i < 3; i++) {
    const fy = y - r * 0.34 + i * r * 0.3
    const fx = x - r * 0.98
    m += `<path d="${smoothD([[fx - r * 0.12, fy - r * 0.12], [fx + r * 0.22, fy - r * 0.13], [fx + r * 0.26, fy + r * 0.02], [fx + r * 0.2, fy + r * 0.14], [fx - r * 0.12, fy + r * 0.13]])}" fill="${i === 0 ? LIMB.light : LIMB.base}" ${ink(W.in)}/>`
  }
  return m
}

/** A rock fist raised on the back side (stage 3+); gold cuff from 4. */
const backFist = (p: Pen, x: number, y: number, r: number, cuff = false): string =>
  fist(p, x, y, r, LIMB, { thumb: 1, tilt: 10, cuff: cuff ? GOLD : undefined })

/** The stubby pebble paws of the juvenile (they become the fist and the shield hand). */
const paw = (p: Pen, x: number, y: number, r: number): string =>
  cel(p, smoothD([[x - r, y - r * 0.5], [x - r * 0.2, y - r], [x + r * 0.9, y - r * 0.6], [x + r, y + r * 0.5], [x + r * 0.1, y + r * 0.95], [x - r * 0.9, y + r * 0.6]]), LIMB, { c: [x, y], shade: r * 0.3, deep: r * 0.1, lightK: 0.55, lightOff: r * 0.25, w: W.part })

/** The gold battlement crown on the flat top (4 and 5 — the same crown, grown). */
const battlement = (cx: number, baseY: number, w: number, h: number, n: number, band: number): string =>
  crown(cx, baseY, w, h, { style: 'crenel', n, metal: GOLD, gem: AMBER, band })

/**
 * Deep-set eyes: a dark socket only ABOVE each eye — the shadow of the brow —
 * so the amber glows out from under the slab instead of sitting in goggles.
 */
const GAP = 9
const EW = 5
const EH = 5.3
/** `k` sizes the brow shadow (the hatchling's is light, so it looks up, not grumpy). */
const sockets = (x: number, y: number, s: number, k = 1): string =>
  ([[-1, 1.03], [1, 0.94]] as const).map(([side, turn]) => {
    const ex = x + side * GAP * s
    const rx = EW * s * turn + 1.9 * s * k
    const ry = EH * s + 1.9 * s * k
    const yb = y - EH * s * (k < 1 ? 0.2 : -0.25)
    return `<path d="M${pt(ex - rx, yb)} A${f(rx)} ${f(ry)} 0 0 1 ${pt(ex + rx, yb)} Z" fill="${SOCKET}"/>`
  }).join('')

const faceOf = (p: Pen, x: number, y: number, s: number, mood: Mood, mouth: Mouth, blush = false): string =>
  sockets(x, y, s, mood === 'cute' ? 0.7 : 1) +
  face(p, { x, y, s, eye: 'glow', mood, mouth, glow: AMBER, core: '#fff4c8', gap: GAP, ew: EW, eh: EH, mouthFill: MOUTH, blush: blush ? '#e88a6a' : false })

const dust = (list: readonly (readonly [number, number, number])[]): string =>
  list.map(([x, y, r]) => sparkle(x, y, r, '#ffe0a0')).join('')

export const STONE_LINE: Lineage = {
  family: 'stone',
  quality: 'reference',
  concept: 'A pebble that grows a mountain range on its back, legs and a shield until it is a walking mountain fortress — the tank that holds the front.',
  core: 'A chiselled sandstone boulder, wider than tall and flat-topped, cut into planes: a lit top slab whose edge is the brow, a lit left flank, the front face, a shaded right cheek and underside; hairline cracks and pits.',
  eyes: 'Glowing amber lenses with a white-hot core, deep-set in dark sockets under the brow of the top slab; wide at 1, glaring by 5.',
  signature: 'The crag ridge — a small range of grey granite peaks rising behind its back (the left; it faces right), one merged massif, each peak lit on its left face and banded with strata: none (1) → 2 peaks (2) → 3 peaks (3) → taller, behind a gold battlement crown (4) → a towering snow-capped range (5).',
  palette: P,
  stages: [
    {
      name: 'Pebbling',
      blurb: 'A small, chubby pebble of warm sandstone, wider than tall with a flat top, cut into a few clean planes — a pale lit top slab, a lit left side, a shaded right cheek. Big glowing amber eyes deep-set in dark sockets right under the edge of the top slab, rosy cheeks and a small happy smile; a hairline crack on its crown. It floats just off the ground.',
      draw: (uid) => {
        const p = pen(uid)
        return p.done(
          body(p, 50, 63, 50, 36),
          faceOf(p, 53, 64, 0.98, 'cute', 'smile', true),
          gloss(36, 51.5, 4.4, 2, -8),
          dust([[20, 50, 2.2], [81, 46, 1.8]])
        )
      }
    },
    {
      name: 'Boulderkin',
      blurb: 'The same pebble grown into a boulder, and its signature has arrived: two small grey granite mountain peaks rising from behind its back (the side away from where it faces), each lit on its left face with a band of strata. Two stubby rock paws float at its sides. Glowing amber eyes deep-set under a bold brow, a toothy grin.',
      draw: (uid) => {
        const p = pen(uid)
        const [cx, cy, w, h] = [50, 60, 56, 40]
        return p.done(
          paw(p, 17, 70, 6.2),
          ridge(p, cx, cy, w, h, [[-0.3, 0, 17, 25, -1], [-0.8, 4, 12, 18, -3]]),
          body(p, cx, cy, w, h),
          paw(p, 83.5, 70, 6.6),
          faceOf(p, 53, 61, 1.04, 'bold', 'grin'),
          gloss(34, 45.5, 4.6, 2.1, -8),
          dust([[12, 44, 2.2], [89, 40, 2]])
        )
      }
    },
    {
      name: 'Bastion Golem',
      blurb: 'The warrior tank: a bigger boulder standing on two stubby splayed stone legs, the mountains on its back grown into a ridge of three granite peaks. It raises a rock fist on its back side and grips a big round slate shield on its facing side — a stone rim, a carved mountain on its face, a round stone boss, three rock fingers curled over the rim. Fierce glowing eyes, a gritted snarl.',
      draw: (uid) => {
        const p = pen(uid)
        const [cx, cy, w, h] = [47, 55, 58, 43]
        return p.done(
          ridge(p, cx, cy, w, h, [[-0.3, 0, 22, 29, -1], [0.18, 1, 15, 21, 1], [-0.82, 4, 16, 20, -4]]),
          legs(p, cx, cy + h * 0.36, 12, 12, 14),
          body(p, cx, cy, w, h),
          backFist(p, 13, 58, 8.5),
          faceOf(p, 49, 57, 1.1, 'fierce', 'snarl'),
          gloss(29.5, 40, 4.8, 2.2, -8),
          shield(p, 81, 65, 15, 3),
          dust([[8, 84, 1.6], [93, 38, 2]])
        )
      }
    },
    {
      name: 'Rampart Lord',
      blurb: 'The champion: the same shielded golem, bigger, wearing a gold battlement crown with three merlons and an amber gem on the front of its flat top, the granite ridge behind it taller. Its shield now has a gold rim and a glowing amber boss; a gold cuff on its raised back fist. Fierce glowing eyes, a fanged snarl.',
      draw: (uid) => {
        const p = pen(uid)
        const [cx, cy, w, h] = [47, 56, 61, 45]
        return p.done(
          ridge(p, cx, cy, w, h, [[-0.3, 0, 26, 32, -1], [0.22, 1, 18, 23, 1], [-0.84, 4, 19, 22, -4]]),
          legs(p, cx, cy + h * 0.36, 13, 13, 14),
          body(p, cx, cy, w, h),
          battlement(cx + w * 0.16, cy - h / 2 + 1.5, 24, 6.5, 3, 5),
          backFist(p, 11, 58, 9.5, true),
          faceOf(p, 49, 60, 1.14, 'fierce', 'fangs'),
          gloss(28, 41.5, 4.8, 2.2, -8),
          shield(p, 82, 67, 16.5, 4),
          dust([[6, 84, 1.6], [94, 32, 2.2]])
        )
      }
    },
    {
      name: 'Mountain Colossus',
      blurb: 'The legend: a walking mountain — the biggest boulder of the line, carrying a towering range of four snow-capped granite peaks on its back that rises high above its head, and a tall gold battlement crown with four merlons and a big amber gem in front of them. A great slate shield with a gold rim studded with gold rivets and a blazing amber boss, a gold-cuffed rock fist, pebbles orbiting it. Furious glowing eyes, a roaring maw.',
      draw: (uid) => {
        const p = pen(uid)
        const [cx, cy, w, h] = [47, 58, 66, 49]
        return p.done(
          ridge(p, cx, cy, w, h, [[-0.26, 0, 34, 38, -1], [0.3, 1, 26, 29, 1], [-0.86, 4, 26, 25, -5], [0.8, 3, 15, 19, 2]], true),
          legs(p, cx, cy + h * 0.36, 14.5, 14.5, 13),
          body(p, cx, cy, w, h),
          battlement(cx + w * 0.16, cy - h / 2 + 1.5, 30, 10, 4, 6.5),
          backFist(p, 9.5, 60, 10.5, true),
          faceOf(p, 50, 63, 1.2, 'fury', 'roar'),
          gloss(26, 43.5, 5.2, 2.4, -8),
          shield(p, 82, 71, 17.5, 5),
          rock(7, 88, 3.6, 21, LIMB), rock(95, 93, 3, 23, LIMB), rock(92, 30, 2.8, 5, LIMB)
        )
      }
    }
  ]
}
