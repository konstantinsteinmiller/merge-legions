/**
 * ─── Curio — the arc-eye oracle ─────────────────────────────────────────────
 *
 * One creature from blinking orb to cosmic oracle: a perfect teal sphere with
 * ONE big eye set in a brass lens bezel (white, violet iris, four-point star
 * pupil). The signature is the BRASS SPARK ANTENNAE — one (1) → two with a
 * spark arcing between (2) → two poking out of the hood (3) → three, sparks
 * jumping tip to tip (4) → five, linked by lightning into ONE crackling crown
 * (5). The caster role arrives at stage 3: a wizard HOOD and floating brass
 * orbs linked by CHAIN LIGHTNING on the facing flank (3), both flanks (4–5).
 *
 * The hood reads as a hood, not a helmet (the placeholder's fault at 48 px),
 * because (a) its face opening is a POINTED ARCH with a rolled brim, the
 * cloth overlapping the orb's sides and drawn over its brow — it is WORN, not
 * a halo round the orb; (b) a tall peak whose tip FLOPS back like a wizard's
 * hat (a hook with a corner — never a smooth droplet curl, which is Tide's);
 * (c) the hood hugs the head and SHOULDERS step out into a cape with a
 * tattered hem, so the silhouette is a hooded figure, not a sack; cloth folds.
 * The brim turns gold with a magenta gem at the arch's apex at 4–5 (the
 * champion's "circlet"). The brass bezel round the eye keeps a white eye
 * readable on the pale teal orb.
 *
 * Lightning is Curio's alone: nobody else draws yellow zig-zags. Chains and
 * arcs stay OUTSIDE the silhouette and above / beside the head — a chain once
 * went straight through the eye.
 *
 * See docs/evolution-bible.md §Curio. PURE.
 */
import {
  GOLD, W, bolt, boltPts, cel, circleD, f, face, gem, gloss, ink, inkLine, orb, pen, smoothD, sparkle, speck,
  type Mood, type Mouth, type Node, type Pen, type Pt, type Tone
} from '../kit'
import { PALETTE } from '../palette'
import type { Lineage } from '../types'

const P = PALETTE.curio

/** The orb: teal, shading toward deep teal, a mint lit plane. */
const ORB: Tone = { base: P.base, shade: P.shade, deep: '#137a6c', light: P.light }
/** The hood: deep-teal cloth, mid-value so it holds on the navy arena. */
const HOOD: Tone = { base: '#1d8578', shade: '#115c53', deep: '#0b4039', light: '#2fa596' }
const LINING = '#062b27'
const FOLD = '#0c4a43'
const BRIM = '#46c4b0'
/** Brass: the lens bezel, the stalks, the chain orbs. */
const BRASS: Tone = { base: '#f2b634', shade: '#c47c16', deep: '#7c4a08', light: '#ffe48c' }
const STALK = '#dc9c26'
/** Spark balls glow pale yellow (light, not metal). */
const SPARK: Tone = { base: '#fff3a0', shade: '#f5c43a', light: '#ffffff' }
const BOLT = '#fff7a0'
const IRIS = '#8a4dff'
const GEM = '#ff5ad2'

/** Unit-coordinate nodes → world nodes about (cx, cy) at scale r. */
const at = (cx: number, cy: number, r: number, list: readonly Node[]): Node[] =>
  list.map((n) => (n.length > 2 ? [cx + n[0] * r, cy + n[1] * r, (n as readonly number[])[2]!] : [cx + n[0] * r, cy + n[1] * r]) as Node)
const U = (cx: number, cy: number, r: number, x: number, y: number): Pt => [cx + x * r, cy + y * r]

/** The orb body — a perfect sphere at every stage, only bigger. */
const body = (p: Pen, cx: number, cy: number, r: number): string =>
  cel(p, circleD(cx, cy, r), ORB, { c: [cx, cy], shade: r * 0.2, deep: r * 0.07, lightK: 0.66, lightOff: r * 0.12 })

// ─── The hood (caster, 3+) ───────────────────────────────────────────────────

/** The cloak: a tall peak whose tip FLOPS back like a wizard's hat (a hook, not a droplet curl), the hood hugging the head, then SHOULDERS stepping out into a cape with a tattered hem (a hooded figure, not a sack). */
const CLOAK: readonly Node[] = [
  [-1.54, 1.12, 0], [-1.46, 0.62], [-1.14, 0.16, 0.6], [-1.1, -0.36], [-0.84, -0.98], [-0.52, -1.46], [-0.44, -1.76], [-0.64, -1.82], [-0.98, -1.86, 0],
  [-0.6, -2.08], [-0.22, -2.14, 0.5], [0.02, -1.88], [0.14, -1.5], [0.58, -1.06], [1.06, -0.44], [1.14, 0.16, 0.6], [1.48, 0.62], [1.56, 1.12, 0],
  [1.24, 0.98], [0.96, 1.14, 0], [0.62, 0.94], [0, 1.02], [-0.62, 0.94], [-0.96, 1.14, 0], [-1.24, 0.98]
]
/** The face opening: a POINTED ARCH (the hood cue), a touch narrower than the orb at the sides. */
const ARCH: readonly Node[] = [
  [0, -1.3, 0], [0.6, -0.92], [0.86, -0.3], [0.92, 0.34], [0.94, 1.4, 0], [-0.94, 1.4, 0], [-0.92, 0.34], [-0.86, -0.3], [-0.6, -0.92]
]
/** The lining seen inside the opening (ends inside the cloak — the orb covers its lower part). */
const LINING_ARCH: readonly Node[] = [[0, -1.3, 0], [0.6, -0.92], [0.86, -0.3], [0.92, 0.34], [0.8, 0.72], [0, 0.84], [-0.8, 0.72], [-0.92, 0.34], [-0.86, -0.3], [-0.6, -0.92]]
const BRIM_LINE: readonly Node[] = [[-0.94, 0.36], [-0.86, -0.3], [-0.6, -0.92], [0, -1.3, 0], [0.6, -0.92], [0.86, -0.3], [0.94, 0.36]]
const APEX: Pt = [0, -1.3]

/** Cloth folds (fine ink) and, for the legend, star flecks — clipped into the cloak. */
const cloakInner = (cx: number, cy: number, r: number, stars: boolean): string => {
  const u = (x: number, y: number): string => `${f(cx + x * r)} ${f(cy + y * r)}`
  let m = `<path d="M${u(-0.62, -1.5)} Q${u(-0.9, -0.9)} ${u(-1.02, -0.2)} M${u(-1.08, 0.5)} Q${u(-1.2, 0.8)} ${u(-1.26, 1.02)} M${u(1.04, 0.5)} Q${u(1.18, 0.8)} ${u(1.26, 1.02)}" fill="none" stroke="${FOLD}" stroke-width="${f(W.fine)}" stroke-linecap="round"/>`
  if (stars) {
    m += ([[-0.98, -0.62, 2.2], [-0.62, -1.62, 1.8], [0.98, -0.2, 2], [1.16, 0.7, 1.8], [-1.2, 0.7, 2]] as const)
      .map(([x, y, k]) => sparkle(cx + x * r, cy + y * r, k, SPARK.base, W.fine * 0.7)).join('')
  }
  return m
}

/** The back of the hood + the dark lining of the opening (drawn BEHIND the orb). */
const hoodBack = (p: Pen, cx: number, cy: number, r: number, stars: boolean): string =>
  cel(p, smoothD(at(cx, cy, r, CLOAK)), HOOD, { c: [cx, cy - 0.5 * r], shade: r * 0.14, deep: r * 0.05, lightK: 0.72, lightOff: r * 0.12, inner: cloakInner(cx, cy, r, stars) }) +
  `<path d="${smoothD(at(cx, cy, r, LINING_ARCH))}" fill="${LINING}"/>`

/**
 * The front of the hood (drawn AFTER the orb): the same cloak with the arch
 * cut out, kept to the head (above the orb's middle) so the orb's lower half
 * sits in front of the cape; then the rolled brim along the arch — gold with
 * a gem at the apex from stage 4.
 */
const hoodFront = (p: Pen, cx: number, cy: number, r: number, stars: boolean, gold: 0 | 4 | 5): string => {
  const holed = `${smoothD(at(cx, cy, r, CLOAK))} ${smoothD(at(cx, cy, r, [...ARCH].reverse()))}`
  const head = p.clip(`M${f(cx - 2 * r)} ${f(cy - 3 * r)} H${f(cx + 2 * r)} V${f(cy + 0.34 * r)} H${f(cx - 2 * r)} Z`)
  const [ax, ay] = U(cx, cy, r, APEX[0], APEX[1])
  return `<g clip-path="${head}">${cel(p, holed, HOOD, { c: [cx, cy - 0.5 * r], shade: r * 0.14, deep: r * 0.05, lightK: 0.72, lightOff: r * 0.12, inner: cloakInner(cx, cy, r, stars) })}</g>` +
    inkLine(smoothD(at(cx, cy, r, BRIM_LINE), false), gold ? GOLD.base : BRIM, gold === 5 ? 2.6 : 2.2, W.in) +
    (gold ? gem(ax, ay + 0.6, gold === 5 ? 3.4 : 2.8, GEM) : '')
}

// ─── The signature: brass spark antennae ─────────────────────────────────────

/** A spark ball; `blaze` gives it a white-hot core (the legend's tips). */
const spark = (p: Pen, x: number, y: number, r: number, blaze = false): string =>
  orb(p, x, y, r, SPARK, W.in) + (blaze ? `<circle cx="${f(x + r * 0.12)}" cy="${f(y + r * 0.14)}" r="${f(r * 0.38)}" fill="#ffffff"/>` : '')

/** An antenna: a brass stalk from `base` bending to a spark ball at `tip`; `grommet` rings the hole it pokes through. */
const antenna = (p: Pen, base: Pt, tip: Pt, r: number, bend = 0, o: { blaze?: boolean; grommet?: boolean } = {}): string =>
  inkLine(`M${f(base[0])} ${f(base[1])} Q${f((base[0] + tip[0]) / 2 + bend)} ${f((base[1] + tip[1]) / 2)} ${f(tip[0])} ${f(tip[1])}`, STALK, 1.9, W.fine) +
  (o.grommet ? `<ellipse cx="${f(base[0])}" cy="${f(base[1])}" rx="2.4" ry="1.5" fill="${BRASS.base}" ${ink(W.fine)}/>` : '') +
  spark(p, tip[0], tip[1], r, o.blaze)

/** Spark arcs jumping between antenna tips — Curio's lightning, above the head. */
const arcs = (tips: readonly Pt[], r: number, seed: number, w = 1.9): string => {
  let m = ''
  for (let i = 0; i < tips.length - 1; i++) {
    const a = tips[i]!
    const b = tips[i + 1]!
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const ux = (b[0] - a[0]) / d
    const uy = (b[1] - a[1]) / d
    m += bolt(boltPts([a[0] + ux * r, a[1] + uy * r], [b[0] - ux * r, b[1] - uy * r], 4, 2.1, seed + i), BOLT, w)
  }
  return m
}

// ─── The role: brass orbs and chain lightning ────────────────────────────────

/** A floating brass orb of the chain (a little tesla sphere with an equator band). */
const node = (p: Pen, x: number, y: number, r: number): string =>
  orb(p, x, y, r, BRASS, W.part) +
  `<path d="M${f(x - r * 0.96)} ${f(y + r * 0.1)} Q${f(x)} ${f(y + r * 0.62)} ${f(x + r * 0.96)} ${f(y + r * 0.1)}" fill="none" stroke="${BRASS.deep}" stroke-width="0.8"/>`

/** Chain lightning: thick ink-backed bolts between brass orbs, outside the silhouette. */
const chain = (p: Pen, pts: readonly Pt[], r: number, seed: number): string => {
  let m = ''
  for (let i = 0; i < pts.length - 1; i++) m += bolt(boltPts(pts[i]!, pts[i + 1]!, 4, 2.6, seed + i), BOLT, 2.3)
  return m + pts.map(([x, y]) => node(p, x, y, r)).join('')
}

// ─── Face ────────────────────────────────────────────────────────────────────

/** The brass lens bezel the eye sits in (drawn under the face). */
const bezel = (x: number, y: number, R: number): string =>
  `<circle cx="${f(x)}" cy="${f(y)}" r="${f(R)}" fill="${BRASS.base}" ${ink(W.part)}/>` +
  `<path d="M${f(x - R * 0.72)} ${f(y - R * 0.3)} A${f(R * 0.8)} ${f(R * 0.8)} 0 0 1 ${f(x + R * 0.2)} ${f(y - R * 0.76)}" fill="none" stroke="${BRASS.light}" stroke-width="1.1" stroke-linecap="round"/>`

/** The one eye in its bezel, and the mouth. Cheeks (1–2) are two blush ovals. */
const eye = (p: Pen, x: number, y: number, s: number, mood: Mood, mouth: Mouth, cheeks = false): string =>
  bezel(x, y, 10 * s + 2.3) +
  face(p, { x, y, s, eye: 'cyclops', mood, mouth, iris: IRIS, pupil: 'star', look: 0.3, mouthY: 14.4, mouthFill: '#06312c', blush: false }) +
  (cheeks
    ? `<ellipse cx="${f(x - 11 * s)}" cy="${f(y + 12.5 * s)}" rx="${f(3.2 * s)}" ry="${f(1.7 * s)}" fill="#ff7fa8" opacity="0.6"/>` +
      `<ellipse cx="${f(x + 11 * s)}" cy="${f(y + 12.5 * s)}" rx="${f(3 * s)}" ry="${f(1.6 * s)}" fill="#ff7fa8" opacity="0.6"/>`
    : '')

const twinkles = (list: readonly (readonly [number, number, number])[]): string =>
  list.map(([x, y, r]) => (r > 1.4 ? sparkle(x, y, r, '#fff7c8') : speck(x, y, r, '#fff3a0'))).join('')

export const CURIO: Lineage = {
  family: 'curio',
  quality: 'reference',
  concept: 'A curious teal orb with one big eye that grows spark antennae and a wizard hood — the caster whose lightning jumps between enemies.',
  core: 'A perfect teal sphere (deep-teal shadow, mint lit plane, one gloss) with one big eye set in a brass lens bezel.',
  eyes: 'ONE big cyclops eye in a brass bezel: white, violet iris, a four-point star pupil; a V brow that hardens each stage.',
  signature: 'Brass spark antennae with glowing spark-ball tips: one (1) → two with a spark arcing between (2) → two poking out of the hood (3) → three, sparks jumping tip to tip (4) → five, linked by lightning into one crackling crown (5). The hood (3+): a pointed-arch face opening with a rolled brim, a tall peak whose tip flops back, shoulders stepping out into a tattered cape; its brim turns gold with a magenta gem at 4–5. Chain lightning between brass orbs on the facing flank (3) → both flanks (4–5).',
  palette: P,
  stages: [
    {
      name: 'Blinkling',
      blurb: 'A tiny round teal orb with one huge curious eye set in a brass lens bezel — white, violet iris, star-shaped pupil — and a single wobbly brass antenna topped with a glowing pale-yellow spark ball. Pink cheeks and a small happy smile.',
      draw: (uid) => {
        const p = pen(uid)
        const [cx, cy, r] = [50, 60, 18.5]
        return p.done(
          antenna(p, [cx + 3, cy - 16], [cx + 9, cy - 34], 3.5, 5),
          body(p, cx, cy, r),
          eye(p, cx + 1.5, cy - 2, 0.8, 'cute', 'smile', true),
          gloss(cx - 10, cy - 11, 4.4, 2.2, -35),
          twinkles([[24, 40, 2.2], [80, 46, 1.9], [78, 80, 1], [22, 76, 0.9]])
        )
      }
    },
    {
      name: 'Sparkeye',
      blurb: 'The same one-eyed teal orb, bigger, now with two brass antennae whose glowing spark balls crackle with a little lightning arc jumping between them above its head. A bold eye in its brass bezel under a V brow, pink cheeks, a confident smirk.',
      draw: (uid) => {
        const p = pen(uid)
        const [cx, cy, r] = [50, 59, 20.5]
        const tips: Pt[] = [[cx - 15, cy - 37], [cx + 17, cy - 37]]
        return p.done(
          arcs(tips, 3.6, 3),
          antenna(p, [cx - 6, cy - 18], tips[0]!, 3.6, -3), antenna(p, [cx + 7, cy - 18], tips[1]!, 3.6, 3),
          body(p, cx, cy, r),
          eye(p, cx + 1.5, cy - 2, 0.88, 'bold', 'smirk', true),
          gloss(cx - 11, cy - 12, 4.8, 2.4, -35),
          twinkles([[16, 44, 2.4], [86, 48, 2], [84, 84, 1.1], [16, 80, 1]])
        )
      }
    },
    {
      name: 'Voltseer',
      blurb: 'The warrior caster: the same eye-orb now wearing a deep-teal wizard hood — a pointed-arch opening with a rolled brim pulled over its brow, a tall peak whose tip flops back like a wizard hat, and shoulders stepping out into a cape with a tattered hem — with its two antennae poking out of the hood through brass-ringed holes, a spark arcing between them, and three floating brass orbs linked by thick chain lightning down its facing side. A fierce eye, a sly grin.',
      draw: (uid) => {
        const p = pen(uid)
        const [cx, cy, r] = [45, 62, 21.5]
        const tips: Pt[] = [U(cx, cy, r, -1.08, -1.86), U(cx, cy, r, 1.12, -1.8)]
        return p.done(
          hoodBack(p, cx, cy, r, false),
          body(p, cx, cy, r),
          eye(p, cx + 1.5, cy + 0.5, 0.84, 'fierce', 'grin'),
          gloss(cx - 11, cy - 9, 4.4, 2.2, -35),
          hoodFront(p, cx, cy, r, false, 0),
          arcs(tips, 3.6, 5),
          antenna(p, U(cx, cy, r, -0.72, -1.14), tips[0]!, 3.6, -2, { grommet: true }), antenna(p, U(cx, cy, r, 0.66, -1.1), tips[1]!, 3.6, 2, { grommet: true }),
          chain(p, [[83, 34], [90, 58], [84, 82]], 4.2, 11)
        )
      }
    },
    {
      name: 'Astral Magus',
      blurb: 'The champion: the same hooded eye-orb, its brim now trimmed in gold with a magenta gem at the point of the arch over its brow, three antennae rising through the hood with sparks jumping from tip to tip, and brass orbs chained by crackling lightning on both flanks. A regal half-lidded eye, a knowing smirk.',
      draw: (uid) => {
        const p = pen(uid)
        const [cx, cy, r] = [50, 62, 22.5]
        const tips: Pt[] = [U(cx, cy, r, -1.1, -1.84), U(cx, cy, r, 0.22, -2.24), U(cx, cy, r, 1.16, -1.8)]
        return p.done(
          hoodBack(p, cx, cy, r, false),
          body(p, cx, cy, r),
          eye(p, cx + 1.5, cy + 0.5, 0.86, 'regal', 'smirk'),
          gloss(cx - 11.5, cy - 9, 4.6, 2.3, -35),
          hoodFront(p, cx, cy, r, false, 4),
          arcs(tips, 3.7, 21),
          antenna(p, U(cx, cy, r, -0.72, -1.14), tips[0]!, 3.6, -2, { grommet: true }),
          antenna(p, U(cx, cy, r, 0.04, -1.42), tips[1]!, 3.8, 1),
          antenna(p, U(cx, cy, r, 0.66, -1.1), tips[2]!, 3.6, 2, { grommet: true }),
          chain(p, [[14, 88], [7, 66]], 3.8, 31),
          chain(p, [[87, 34], [93, 58], [86, 82]], 4.2, 11)
        )
      }
    },
    {
      name: 'Cosmic Oracle',
      blurb: 'The legend: the biggest eye-orb of the line under a star-flecked wizard hood (the floppy peak, the tattered cape) whose gold brim is set with a big magenta gem, a crown of five brass antennae whose white-hot spark tips are all linked by crackling lightning into one crown, and two arcs of brass orbs chained by thick lightning on both flanks. A fierce all-seeing eye, a fanged grin.',
      draw: (uid) => {
        const p = pen(uid)
        const [cx, cy, r] = [50, 63, 23.5]
        const tips: Pt[] = [U(cx, cy, r, -1.26, -1.62), U(cx, cy, r, -0.5, -2.2), U(cx, cy, r, 0.28, -2.36), U(cx, cy, r, 0.96, -2.08), U(cx, cy, r, 1.38, -1.56)]
        return p.done(
          hoodBack(p, cx, cy, r, true),
          body(p, cx, cy, r),
          eye(p, cx + 1.5, cy + 0.5, 0.9, 'fierce', 'fangs'),
          gloss(cx - 12, cy - 9, 4.8, 2.4, -35),
          hoodFront(p, cx, cy, r, true, 5),
          arcs(tips, 4, 41, 2),
          antenna(p, U(cx, cy, r, -0.8, -1.02), tips[0]!, 3.8, -2, { blaze: true, grommet: true }),
          antenna(p, U(cx, cy, r, -0.36, -1.3), tips[1]!, 3.8, -1, { blaze: true, grommet: true }),
          antenna(p, U(cx, cy, r, 0.04, -1.44), tips[2]!, 4.2, 1, { blaze: true }),
          antenna(p, U(cx, cy, r, 0.42, -1.26), tips[3]!, 3.8, 1, { blaze: true, grommet: true }),
          antenna(p, U(cx, cy, r, 0.78, -0.98), tips[4]!, 3.8, 2, { blaze: true, grommet: true }),
          chain(p, [[20, 94], [8, 78], [6, 58]], 4, 31),
          chain(p, [[89, 32], [95, 58], [88, 84]], 4.4, 11)
        )
      }
    }
  ]
}
