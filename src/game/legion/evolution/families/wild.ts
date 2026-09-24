/**
 * ─── Wild — the thorn stag ──────────────────────────────────────────────────
 *
 * One creature from sprout-kit to forest king: a round leaf-green critter —
 * cheek-fur tufts on both sides, a cream fox mask (cheeks, muzzle, chin) with
 * a little dark nose — that reads as a BEAST, not a ball. Its leaf ears are
 * the signature (small sprout ears → big veined fox ears + a bushy leaf tail
 * → … → the ears framing great blossoming antlers); the skirmisher role
 * arrives at stage 3 as paws with pink toe beans and curved thorn claws,
 * raised in a swipe (front paw high by the face, back paw low), later with
 * bramble wrist cuffs (4) and gold-tipped claws (5). The champion grows branch
 * antlers with a blossom on every tine and wears a gold vine circlet with a
 * seed gem, a ruff of broad leaves round its cheeks and chin; the legend's
 * rack spreads wide and heavy with bloom over a full leaf mane.
 *
 * Leaves are drawn as MERGED masses (tail, mane): one ink outline round the
 * outside, so they never read as a porcupine or a sun. The mane never goes
 * over the top of the head — that is where the antlers rise, and a mane all
 * round would turn the legend into Ember's corona in silhouette.
 *
 * Eyes: round, amber iris with a slit pupil (a wild animal), two catch-lights.
 *
 * See docs/evolution-bible.md §Wild. PURE.
 */
import {
  GOLD, INK, W, cel, crown, f, face, gem, gloss, glint, ink, inkLine, mirror, pen, polar, pt, smoothD, sparkle, toRad,
  type Node, type Pen, type Pt, type Tone
} from '../kit'
import { PALETTE } from '../palette'
import type { Lineage } from '../types'

const P = PALETTE.wild

/** Leaf-green fur shading toward deep forest green. */
const FUR: Tone = { base: '#74d05c', shade: '#46a23a', deep: '#2c7424', light: '#a8ea7e' }
/** The cream fox mask. */
const CREAM = '#fbf5d6'
const CREAM_SHADE = '#e2d49c'
const NOSE = '#3a2418'
/** Leaves (ears, tail, mane) one step deeper than the fur so they separate from it. */
const LEAF: Tone = { base: '#4fb83f', shade: '#2f7f28', deep: '#1f5a1a', light: '#8fdc62' }
const VEIN = '#2a7022'
/** Bark antlers and bramble. */
const BARK: Tone = { base: '#9a6636', shade: '#6a4020', light: '#c89058' }
const THORN = '#f4e8c2'
const THORN_SHADE = '#cdb88a'
/** Toe-bean pads. */
const PAD = '#ff9fb2'
/** Blossoms. */
const BLOSSOM = '#ff8fb8'
const BLOSSOM_LIGHT = '#ffd0e0'
const SEED = '#ffe66b'
const IRIS = '#e8a21a'

/**
 * The critter in unit coords (r = 1, y down): a round body with two fur tufts
 * jutting from each cheek. The same shape at every stage, only bigger.
 */
const CRITTER: readonly Node[] = [
  [0.04, -1], [0.64, -0.82], [0.97, -0.3], [1.17, 0.02, 0], [0.99, 0.13, 0.4], [1.12, 0.33, 0], [0.9, 0.46],
  [0.64, 0.82], [0, 1], [-0.64, 0.82], [-0.9, 0.46], [-1.12, 0.33, 0], [-0.99, 0.13, 0.4], [-1.17, 0.02, 0], [-0.97, -0.3], [-0.64, -0.82]
]
const critterD = (cx: number, cy: number, r: number): string =>
  smoothD(CRITTER.map((n) => [cx + n[0] * r, cy + n[1] * r * 0.95, ...(n.length > 2 ? [n[2]!] : [])] as unknown as Node))

/** The cream fox mask round the face (x, y = the face midpoint): cheeks, muzzle and chin — the green stays dominant. */
const maskD = (x: number, y: number, s: number): string => smoothD([
  [x - 15.5 * s, y + 3 * s], [x - 8.4 * s, y + 8.2 * s], [x - 0.5 * s, y + 3.8 * s, 0.5], [x + 8.4 * s, y + 7.8 * s], [x + 14.5 * s, y + 2.6 * s],
  [x + 15 * s, y + 11 * s], [x + 6 * s, y + 18.5 * s], [x - 2 * s, y + 20 * s], [x - 12 * s, y + 16 * s], [x - 16.5 * s, y + 9.5 * s]
])

/** The body: fur ball + cream mask + nose. The face goes on top. */
const body = (p: Pen, cx: number, cy: number, r: number, fx: number, fy: number, s: number): string => {
  const m = maskD(fx, fy, s)
  const mask = `<g clip-path="${p.clip(m)}"><path d="${m}" fill="${CREAM_SHADE}"/><path d="${m}" fill="${CREAM}" transform="translate(${pt(-1.4 * s, -1.6 * s)})"/></g>`
  return cel(p, critterD(cx, cy, r), FUR, { c: [cx, cy], shade: r * 0.2, deep: r * 0.06, lightK: 0.66, lightOff: r * 0.1, inner: mask })
}

/** The little dark nose on the muzzle bridge. */
const nose = (x: number, y: number, s: number): string =>
  `<path d="${smoothD([[x - 2.1 * s, y - 1 * s], [x + 2.1 * s, y - 1 * s], [x, y + 1.6 * s, 0.6]])}" fill="${NOSE}" ${ink(W.fine * s)}/>` + glint(x - 0.7 * s, y - 0.4 * s, 0.5 * s)

// ─── leaves ───────────────────────────────────────────────────────────────────

const along = (x: number, y: number, deg: number) => (a: number, c: number): Pt => {
  const t = toRad(deg)
  return [x + Math.cos(t) * a - Math.sin(t) * c, y + Math.sin(t) * a + Math.cos(t) * c]
}
/** A pointed leaf from its stem (x, y) toward `deg`: round belly, sharp tip. */
const leafD = (x: number, y: number, len: number, w: number, deg: number, bend = 0): string => {
  const L = along(x, y, deg)
  return smoothD([[...L(0, 0), 0], L(len * 0.3, -w / 2), L(len * 0.72, -w * 0.3 + bend * 0.5), [...L(len, bend), 0], L(len * 0.62, w * 0.42 + bend * 0.5), L(len * 0.26, w / 2)])
}
const leafHalfD = (x: number, y: number, len: number, w: number, deg: number, bend = 0): string => {
  const L = along(x, y, deg)
  return smoothD([[...L(0, 0), 0], L(len * 0.3, -w / 2), L(len * 0.72, -w * 0.3 + bend * 0.5), [...L(len, bend), 0], [...L(len * 0.5, bend * 0.3), 0]])
}
const veinD = (x: number, y: number, len: number, deg: number, bend = 0): string => {
  const L = along(x, y, deg)
  const a = L(len * 0.06, 0)
  const m = L(len * 0.5, bend * 0.3)
  const b = L(len * 0.84, bend * 0.8)
  return `M${pt(a[0], a[1])} Q${pt(m[0], m[1])} ${pt(b[0], b[1])}`
}

interface LeafTip { x: number; y: number; len: number; w: number; deg: number; bend?: number }

/**
 * A MERGED mass of leaves (tail, mane): every leaf inked in one pass and
 * filled inside their union, so only the outside carries the heavy outline;
 * each leaf keeps its lit half and midrib so the mass still reads as leaves.
 */
const leafMass = (p: Pen, list: readonly LeafTip[], t: Tone = LEAF): string => {
  const all = list.map((l) => leafD(l.x, l.y, l.len, l.w, l.deg, l.bend)).join(' ')
  let g = `<path d="${all}" fill="${t.deep ?? t.shade}"/>`
  g += `<path d="${all}" fill="${t.shade}" transform="translate(-0.5 -0.5)"/>`
  g += list.map((l) => `<path d="${leafD(l.x, l.y, l.len, l.w, l.deg, l.bend)}" fill="${t.base}" transform="translate(-1.3 -1.3)"/>`).join('')
  g += list.map((l) => `<path d="${leafHalfD(l.x, l.y, l.len * 0.94, l.w * 0.9, l.deg, l.bend)}" fill="${t.light ?? t.base}" transform="translate(-1.3 -1.3)"/>`).join('')
  g += `<path d="${list.map((l) => veinD(l.x - 1.3, l.y - 1.3, l.len, l.deg, l.bend)).join(' ')}" fill="none" stroke="${VEIN}" stroke-width="${f(W.fine)}" stroke-linecap="round"/>`
  return `<path d="${all}" fill="${INK}" stroke="${INK}" stroke-width="${f(W.out * 2)}" stroke-linejoin="round"/><g clip-path="${p.clip(all)}">${g}</g>`
}

/**
 * One leaf ear (left; mirror for the right): a big pointed LEAF — midrib, side
 * veins, the tip curling outward — standing where a fox's ear would.
 */
const ear = (p: Pen, x: number, y: number, len: number, w: number, deg: number): string => {
  const bend = -w * 0.28
  const d = leafD(x, y, len, w, deg, bend)
  const L = along(x, y, deg)
  const veins = [0.3, 0.5, 0.68].flatMap((k) => [-1, 1].map((sd) => {
    const a = L(len * k, bend * k * k * 0.8)
    const b = L(len * (k + 0.16), sd * w * 0.3 + bend * (k + 0.16) ** 2 * 0.8)
    return `M${pt(a[0], a[1])} L${pt(b[0], b[1])}`
  })).join(' ')
  return cel(p, d, LEAF, {
    c: L(len * 0.5, 0), shade: w * 0.14, deep: w * 0.05, lightK: 0.62, lightOff: w * 0.1, w: W.part,
    inner: `<path d="${veinD(x, y, len, deg, bend)} ${veins}" fill="none" stroke="${VEIN}" stroke-width="${f(W.fine)}" stroke-linecap="round"/>`
  })
}
/** The pair of leaf ears on top of the head, splayed out like a fox's. */
const ears = (p: Pen, cx: number, cy: number, r: number, len: number, w: number, splay: number): string => {
  const one = ear(p, cx - r * 0.5, cy - r * 0.62, len, w, -90 - splay)
  return one + mirror(one, cx)
}

/** The bushy leaf tail curling up behind the back — a merged mass of 2 → 4 leaves. */
const tail = (p: Pen, x: number, y: number, s: number, n: 2 | 3 | 4): string => {
  const all: LeafTip[] = [
    { x, y, len: 23 * s, w: 13 * s, deg: 222, bend: 4 * s },
    { x, y, len: 19 * s, w: 11 * s, deg: 198, bend: 3.5 * s },
    { x, y, len: 18 * s, w: 10.5 * s, deg: 246, bend: 3 * s },
    { x, y, len: 15 * s, w: 9 * s, deg: 176, bend: 2.5 * s }
  ]
  return leafMass(p, all.slice(0, n))
}

/** The hatchling's tiny curled vine tail with one leaf (it becomes the bushy leaf tail at 2). */
const vineTail = (p: Pen, x: number, y: number): string =>
  inkLine(`M${pt(x, y)} C${pt(x - 6, y + 1)} ${pt(x - 10, y - 4)} ${pt(x - 7, y - 7)} C${pt(x - 5, y - 9)} ${pt(x - 2.4, y - 6.6)} ${pt(x - 4.6, y - 5)}`, BARK.base, 1.5, W.fine) +
  leafMass(p, [{ x: x - 7.6, y: y - 6.8, len: 7, w: 4.6, deg: 220 }])

/**
 * The leaf mane (champion: a ruff; legend: a full mane): BROAD leaves round
 * the cheeks, chin and nape — never over the top, where the antlers rise —
 * merged into one mass. Each tip is [deg, extra length].
 */
const mane = (p: Pen, cx: number, cy: number, r: number, list: readonly (readonly [deg: number, len: number])[]): string =>
  leafMass(p, list.map(([deg, len]) => {
    const b = polar(cx, cy, r * 0.8, deg)
    const l = r * 0.34 + len
    return { x: b[0], y: b[1], len: l, w: l * 1.02, deg, bend: l * 0.1 }
  }))

// ─── paws ────────────────────────────────────────────────────────────────────

/**
 * A raised paw seen palm-on: a furry mitt, a pink palm pad and three toe
 * beans; `claws` curved cream thorns out of the toes (the skirmisher); `cuff`
 * a bramble band round the wrist (champion); `gold` gold-tipped claws (legend).
 * `dir` = which way the claws hook (outward).
 */
interface PawOpts { claws?: boolean; cuff?: boolean; gold?: boolean; tilt?: number }
const paw = (p: Pen, x: number, y: number, r: number, dir: -1 | 1, o: PawOpts = {}): string => {
  let m = ''
  if (o.claws) {
    for (const [k, len] of [[-0.6, 1.0], [0, 1.2], [0.6, 1.0]] as const) {
      const bx = x + k * r
      const by = y - r * 0.66
      const tip: Pt = [bx + dir * r * 0.42 + k * r * 0.3, by - r * len]
      const d = smoothD([[bx - r * 0.28, by + r * 0.1], [bx - r * 0.16 + dir * r * 0.06, by - r * len * 0.55], [tip[0], tip[1], 0], [bx + r * 0.2 + dir * r * 0.18, by - r * len * 0.4], [bx + r * 0.28, by + r * 0.1]])
      m += `<path d="${d}" fill="${THORN}" ${ink(W.in)}/>`
      m += `<path d="M${pt(bx + r * 0.06, by - r * 0.1)} Q${pt(bx + dir * r * 0.12, by - r * len * 0.5)} ${pt(tip[0] - dir * r * 0.04, tip[1] + r * 0.2)}" fill="none" stroke="${THORN_SHADE}" stroke-width="${f(W.fine)}" stroke-linecap="round"/>`
      if (o.gold) m += `<path d="${smoothD([[tip[0], tip[1], 0], [tip[0] - dir * r * 0.02 + r * 0.14, tip[1] + r * 0.3], [tip[0] - r * 0.16, tip[1] + r * 0.32]])}" fill="${GOLD.base}" ${ink(W.fine)}/>`
    }
  }
  const mitt = smoothD([[x - r, y - 0.1 * r], [x - 0.8 * r, y - 0.78 * r], [x, y - 1.02 * r], [x + 0.8 * r, y - 0.78 * r], [x + r, y - 0.1 * r], [x + 0.7 * r, y + 0.72 * r], [x, y + 0.9 * r], [x - 0.7 * r, y + 0.72 * r]])
  const pads = `<ellipse cx="${f(x)}" cy="${f(y + 0.2 * r)}" rx="${f(0.46 * r)}" ry="${f(0.36 * r)}" fill="${PAD}" ${ink(W.fine)}/>` +
    [-0.5, 0, 0.5].map((k) => `<ellipse cx="${f(x + k * r)}" cy="${f(y - 0.46 * r + Math.abs(k) * 0.12 * r)}" rx="${f(0.19 * r)}" ry="${f(0.22 * r)}" fill="${PAD}" ${ink(W.fine)}/>`).join('')
  m += cel(p, mitt, FUR, { c: [x, y], shade: r * 0.24, deep: r * 0.08, lightK: 0.6, lightOff: r * 0.18, w: W.out })
  m += pads
  if (o.cuff) m += bramble(x, y + 0.74 * r, r * 1.6, 3, 0.5)
  return o.tilt ? `<g transform="rotate(${f(o.tilt)} ${pt(x, y)})">${m}</g>` : m
}

/** A bramble: a twisted bark vine across `w` with `n` cream thorns hooking down. */
const bramble = (x: number, y: number, w: number, n: number, sag = 1): string => {
  let m = inkLine(`M${pt(x - w / 2, y - sag * 1.4)} Q${pt(x, y + sag * 4)} ${pt(x + w / 2, y - sag * 1.4)}`, BARK.base, 2.2, W.in)
  m += `<path d="M${pt(x - w * 0.42, y - sag * 0.6)} Q${pt(x, y + sag * 3.2)} ${pt(x + w * 0.42, y - sag * 0.6)}" fill="none" stroke="${BARK.light}" stroke-width="0.7" stroke-linecap="round" transform="translate(0 -0.5)"/>`
  for (let i = 0; i < n; i++) {
    const k = n === 1 ? 0.5 : i / (n - 1)
    const tx = x - w * 0.36 + k * w * 0.72
    const ty = y + sag * 4 * (1 - (2 * k - 1) ** 2) * 0.5 - sag * 1.4 * (2 * k - 1) ** 2 + 0.6
    m += `<path d="${smoothD([[tx - 1.5, ty], [tx + 1.5, ty], [tx + 0.6, ty + 2.6], [tx - 0.4, ty + 3.8, 0]])}" fill="${THORN}" ${ink(W.fine)}/>`
  }
  return m
}

// ─── antlers, blossoms, circlet ────────────────────────────────────────────────

/** A five-petal blossom — ROUND petals (a star would read as a spark). */
const blossom = (x: number, y: number, r: number): string => {
  // five round petals inked in one pass (merged outline), then filled
  const petals = Array.from({ length: 5 }, (_, i) => {
    const [px, py] = polar(x, y, r * 0.52, -90 + i * 72)
    return `M${pt(px - r * 0.48, py)} a${f(r * 0.48)} ${f(r * 0.48)} 0 1 0 ${f(r * 0.96)} 0 a${f(r * 0.48)} ${f(r * 0.48)} 0 1 0 ${f(-r * 0.96)} 0 Z`
  }).join(' ')
  const lit = Array.from({ length: 5 }, (_, i) => {
    const [px, py] = polar(x, y, r * 0.52, -90 + i * 72)
    return `<circle cx="${f(px - r * 0.1)}" cy="${f(py - r * 0.1)}" r="${f(r * 0.24)}" fill="${BLOSSOM_LIGHT}"/>`
  }).join('')
  return `<path d="${petals}" fill="${INK}" stroke="${INK}" stroke-width="${f(W.fine * 2)}"/>` +
    `<path d="${petals}" fill="${BLOSSOM}"/>` + lit +
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.3)}" fill="${SEED}" ${ink(W.fine * 0.8)}/>`
}

/**
 * One branching antler (left; mirror for the right) from its root (x, y):
 * a thick bark beam with tines, all inked in ONE pass so the branches merge,
 * blossoms at the tips and a few leaves. `lvl` 4 → 5 adds a tine, size, bloom.
 */
const antler = (p: Pen, x: number, y: number, s: number, lvl: 4 | 5): string => {
  const q = (dx: number, dy: number): string => pt(x + dx * s, y + dy * s)
  const beam = `M${q(0, 2)} C${q(-2, -5)} ${q(-7, -9)} ${q(-11, -13)} C${q(-14, -16)} ${q(-17, -19)} ${q(-21, -23)}`
  const tines = [
    `M${q(-5, -7.6)} C${q(-5.4, -12)} ${q(-3.6, -16)} ${q(-2.4, -21)}`,
    `M${q(-12, -14)} C${q(-12.4, -19)} ${q(-11.4, -23)} ${q(-12, -27)}`,
    ...(lvl === 5 ? [`M${q(-17.4, -19.4)} C${q(-21, -18.6)} ${q(-24, -17.6)} ${q(-27, -19)}`] : [])
  ]
  const wb = 3.6 * s
  const wt = 2.7 * s
  let m = `<path d="${beam}" fill="none" stroke="${INK}" stroke-width="${f(wb + W.part * 2)}" stroke-linecap="round"/>`
  m += `<path d="${tines.join(' ')}" fill="none" stroke="${INK}" stroke-width="${f(wt + W.part * 2)}" stroke-linecap="round"/>`
  m += `<path d="${beam}" fill="none" stroke="${BARK.base}" stroke-width="${f(wb)}" stroke-linecap="round"/>`
  m += `<path d="${tines.join(' ')}" fill="none" stroke="${BARK.base}" stroke-width="${f(wt)}" stroke-linecap="round"/>`
  m += `<path d="${beam}" fill="none" stroke="${BARK.light}" stroke-width="${f(wb * 0.3)}" stroke-linecap="round" transform="translate(${pt(-0.7 * s, -0.3 * s)})"/>`
  m += leafMass(p, [{ x: x - 8 * s, y: y - 10.6 * s, len: 6.4 * s, w: 4.2 * s, deg: 120 }, { x: x - 15 * s, y: y - 17 * s, len: 6 * s, w: 4 * s, deg: -60 }])
  const tips: Pt[] = [[-2.4, -21], [-12, -27], [-21, -23], ...(lvl === 5 ? [[-27, -19] as Pt] : [])]
  m += tips.map(([dx, dy], i) => blossom(x + dx * s, y + dy * s, (lvl === 5 ? 4.2 : 3.8) * s * (i === 1 ? 1.12 : 1))).join('')
  return m
}

/** The gold vine circlet with a seed gem on the brow (the same circlet at 4 and 5, bigger). */
const circlet = (cx: number, y: number, w: number, lvl: 4 | 5): string => {
  let m = crown(cx, y, w, 2, { style: 'circlet', metal: GOLD, gem: '', band: lvl === 5 ? 3.4 : 3 })
  // two little gold leaves cradling the seed
  const lf = (deg: number): string => `<path d="${leafD(cx, y - 1.6, lvl === 5 ? 6 : 5, lvl === 5 ? 3.6 : 3, deg)}" fill="${GOLD.base}" ${ink(W.fine)}/>`
  m += lf(-160) + lf(-20)
  if (lvl === 5) m += sparkle(cx, y - 7.2, 3.4, SEED)
  m += gem(cx, y - 2.2, lvl === 5 ? 2.8 : 2.3, '#ffb020', '#fff6c8')
  return m
}

const eyes = (p: Pen, x: number, y: number, s: number, mood: 'cute' | 'bold' | 'fierce' | 'fury', mouth: 'cat' | 'fang' | 'fangs' | 'snarl' | 'roar'): string =>
  face(p, { x, y, s, eye: 'round', mood, mouth, iris: IRIS, pupil: 'slit', ew: 5.4, eh: 6.2, gap: 8.6, mouthY: 10, blush: mood === 'cute' || mood === 'bold' ? '#ff8a8a' : false })

const leaves = (list: readonly (readonly [number, number, number, number])[]): string =>
  list.map(([x, y, len, deg]) => `<path d="${leafD(x, y, len, len * 0.6, deg)}" fill="${LEAF.light}" ${ink(W.fine)}/>`).join('')

export const WILD: Lineage = {
  family: 'wild',
  quality: 'reference',
  concept: 'A round leaf-eared critter that grows thorn claws and the blossoming antlers of a forest king — the skirmisher that keeps growing back.',
  core: 'A round leaf-green critter with a fur tuft on each cheek and a cream fox mask (cheeks, muzzle, chin) round a little dark nose; a vine tail (1) that becomes a bushy leaf tail curling up behind it.',
  eyes: 'Round eyes, amber iris with a slit pupil (a wild animal), two catch-lights; a fang from stage 2.',
  signature: 'Leaf ears that end up framing antlers: small sprout ears (1) → big veined fox leaf ears + a bushy leaf tail (2) → bigger ears, thorn-clawed paws raised in a swipe (3) → blossoming branch antlers between the ears, a gold seed circlet, a leaf ruff round the cheeks and chin (4) → a great spreading rack heavy with blossoms over a full leaf mane (5).',
  palette: P,
  stages: [
    {
      name: 'Sproutling',
      blurb: 'A tiny, chubby, round leaf-green critter with little fur tufts on its cheeks, a cream fox-mask muzzle with a tiny dark nose, and two small sprout leaves on its head for ears. Huge round eyes with amber irises and slit pupils, pink cheeks, a :3 cat smile, a tiny curled vine tail with one leaf.',
      draw: (uid) => {
        const p = pen(uid)
        return p.done(
          vineTail(p, 36, 74),
          ears(p, 50, 64, 18, 10, 7, 26),
          body(p, 50, 64, 18, 52.5, 62, 0.86),
          nose(53.3, 67.4, 0.86),
          eyes(p, 52.5, 62, 0.86, 'cute', 'cat'),
          gloss(40.5, 53.5, 4.2, 2.2, -35),
          leaves([[76, 46, 5, -40], [24, 50, 4.4, 220]])
        )
      }
    },
    {
      name: 'Leafkit',
      blurb: 'The same critter, bigger, and its signature has grown in: two big pointed leaf ears standing like a fox\'s, veined like leaves, and a bushy tail of leaves curling up behind its back. Small round paws with pink toe beans float at its sides. Bold amber slit eyes, a little fang grin.',
      draw: (uid) => {
        const p = pen(uid)
        return p.done(
          tail(p, 33, 70, 1, 2),
          ears(p, 50, 62, 21, 17, 11, 20),
          body(p, 50, 62, 21, 53, 60, 0.96),
          nose(53.9, 66, 0.96),
          eyes(p, 53, 60, 0.96, 'bold', 'fang'),
          gloss(38.5, 50, 4.8, 2.5, -35),
          paw(p, 23, 75, 5.4, -1),
          paw(p, 79, 74, 5.8, 1),
          leaves([[84, 40, 5, -40], [16, 44, 4.6, 220]])
        )
      }
    },
    {
      name: 'Thornclaw',
      blurb: 'The warrior skirmisher: the same leaf-eared beast, bigger, its bushy leaf tail fuller, and the skirmisher has arrived — green paws with pink toe beans and long curved cream thorn claws hooked outward, raised in a swipe — the front paw high beside its face, the back paw low. Fierce amber slit eyes, bared fangs.',
      draw: (uid) => {
        const p = pen(uid)
        return p.done(
          tail(p, 30, 68, 1.12, 3),
          ears(p, 50, 60, 23, 20, 12.5, 18),
          body(p, 50, 60, 23, 53.5, 57, 1.04),
          nose(54.3, 63.4, 1.04),
          eyes(p, 53.5, 57, 1.04, 'fierce', 'fangs'),
          gloss(36.5, 47, 5, 2.6, -35),
          paw(p, 18, 74, 9.4, -1, { claws: true, tilt: -18 }),
          paw(p, 85, 58, 10.2, 1, { claws: true, tilt: 14 })
        )
      }
    },
    {
      name: 'Bloomhorn',
      blurb: 'The champion: the same beast, crowned by its own growth — antlers of living branch rising between its leaf ears, a pink blossom on every tine, and a gold vine circlet on its brow set with an amber seed gem between two gold leaves; a ruff of broad leaves round its cheeks and chin. Its thorn-clawed paws, raised in a swipe, now wear bramble wrist cuffs. Fierce amber eyes, a snarl.',
      draw: (uid) => {
        const p = pen(uid)
        const a = antler(p, 45, 44, 0.92, 4)
        return p.done(
          tail(p, 34, 68, 1.1, 3),
          mane(p, 50, 61, 24.5, [[176, 3], [138, 5], [100, 5], [62, 5], [24, 3]]),
          a, mirror(a),
          ears(p, 50, 60, 24.5, 20, 12.5, 30),
          body(p, 50, 60, 24.5, 53.5, 58, 1.08),
          circlet(51, 44, 18, 4),
          nose(54.4, 64.6, 1.08),
          eyes(p, 53.5, 58, 1.08, 'fierce', 'snarl'),
          gloss(35.5, 48, 5.2, 2.7, -35),
          paw(p, 15, 75, 10, -1, { claws: true, cuff: true, tilt: -18 }),
          paw(p, 87, 57, 10.8, 1, { claws: true, cuff: true, tilt: 14 })
        )
      }
    },
    {
      name: 'Elderhorn',
      blurb: 'The legend: a forest king — the biggest beast of the line under a great spreading rack of branch antlers heavy with pink blossoms, a full mane of broad leaves round its cheeks and chin with pink blossoms tucked in it, its leaf ears, and a gold vine circlet with a large amber seed gem and a gold sparkle over it. Huge paws raised in a swipe, with pink toe beans, gold-tipped thorn claws and bramble cuffs. Furious amber eyes, a roar.',
      draw: (uid) => {
        const p = pen(uid)
        const a = antler(p, 44.5, 43, 1.1, 5)
        return p.done(
          tail(p, 33, 67, 1.2, 4),
          mane(p, 50, 60, 26, [[206, 5], [174, 9], [142, 11], [110, 10], [78, 10], [46, 11], [14, 9], [-18, 5]]),
          blossom(14, 58, 4.4), blossom(56, 94, 4), blossom(88, 76, 4),
          a, mirror(a),
          ears(p, 50, 59, 26, 21, 13, 38),
          body(p, 50, 59, 26, 54, 57, 1.14),
          circlet(51, 41.5, 20, 5),
          nose(55, 64, 1.14),
          eyes(p, 54, 57, 1.14, 'fury', 'roar'),
          gloss(34.5, 46, 5.4, 2.8, -35),
          paw(p, 13, 77, 11.2, -1, { claws: true, cuff: true, gold: true, tilt: -18 }),
          paw(p, 88, 56, 12.2, 1, { claws: true, cuff: true, gold: true, tilt: 14 })
        )
      }
    }
  ]
}
