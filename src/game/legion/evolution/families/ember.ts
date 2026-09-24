/**
 * ─── Ember — the flame-maned brawler (REFERENCE LINE) ──────────────────────
 *
 * One creature from spark to titan: a round ball of living fire with a mane of
 * flame on its head. The mane is the signature (tuft → mohawk → wild mane →
 * crowned double mane → full corona); the bruiser role arrives at stage 3 as a
 * pair of floating volcanic-rock fists that only get heavier from there (gold
 * cuffs, then gold-spiked knuckles). Round white eyes with a dark ember iris
 * and a solid ink brow; the face sits right of centre (facing right).
 *
 * How it is built (the pattern the other family files follow):
 *   • one BODY helper (`ball`) used by all five stages with a growing radius —
 *     the silhouette core never changes, only its size;
 *   • one SIGNATURE helper (`mane`) fed a longer tip list each stage;
 *   • the ROLE part (`fist`) enters at stage 3 and is only ever decorated after;
 *   • champion/legend add the crown + horns; nothing is swapped out.
 *
 * See docs/evolution-bible.md §Ember. PURE.
 */
import {
  GOLD, W, cel, crown, ellipseD, f, face, fist, flameMass, gloss, ink, inkLine, pen, pt, smoothD, sparkle, speck,
  type FlameTip, type Pen, type Pt, type Tone
} from '../kit'
import { PALETTE } from '../palette'
import type { Lineage } from '../types'

const P = PALETTE.ember

/** The fire ball: red rim → orange → amber lit plane; a hot yellow core sits behind the face. */
const FIRE: Tone = { base: '#ff7a1f', shade: P.shade, deep: '#a8280a', light: P.light }
const HOT = '#ffd35a'
/** Mane flames: outlined orange mass, amber middle, yellow-hot core. */
const MANE: Tone = { base: '#ff8a1f', shade: '#e24a12', deep: '#b3300a', light: '#ffa42a' }
const MANE_MID = '#ffb630'
const MANE_CORE = '#ffe066'
/** The deeper back mane of the champion and legend. */
const BACK: Tone = { base: '#f0561a', shade: '#c0300c', deep: '#8a2a05', light: '#ff7a22' }
/** Volcanic rock of the fists — warm and mid-value so it holds on the navy arena. */
const ROCK: Tone = { base: '#7a4038', shade: '#4a2220', deep: '#2c1414', light: '#a8604a' }
const CRACK = '#ffa82a'
const HORN: Tone = { base: '#4a2a36', shade: '#2a1520', light: '#86566a' }

/** The fire ball body — a slightly squat sphere (it is chubby at every stage). */
const ball = (p: Pen, cx: number, cy: number, rx: number, ry: number): string =>
  cel(p, ellipseD(cx, cy, rx, ry), FIRE, {
    c: [cx, cy], shade: rx * 0.2, deep: rx * 0.07, lightK: 0.74, lightOff: rx * 0.1,
    inner: `<ellipse cx="${f(cx + rx * 0.12)}" cy="${f(cy + ry * 0.08)}" rx="${f(rx * 0.56)}" ry="${f(ry * 0.52)}" fill="${HOT}"/>`
  })

/**
 * The flame mane: ONE merged flame mass behind the ball (outlined round the
 * outside only, cel-shaded), with an amber middle and a yellow-hot core.
 */
interface ManeOpts { t?: Tone; mid?: string; core?: string; flow?: Pt; sweep?: number; sweepK?: number }
const mane = (p: Pen, cx: number, cy: number, r: number, tips: readonly FlameTip[], o: ManeOpts = {}): string =>
  flameMass(p, cx, cy, r, tips, o.t ?? MANE, { flow: o.flow ?? [-5, -2], mid: o.mid ?? MANE_MID, core: o.core ?? MANE_CORE, sweep: o.sweep, sweepK: o.sweepK })

/** Evenly spaced mane tips from a0 to a1 (deg) with a length profile. */
const tips = (a0: number, a1: number, lens: readonly number[]): FlameTip[] =>
  lens.map((len, i) => ({ deg: a0 + ((a1 - a0) * i) / Math.max(1, lens.length - 1), len }))

/** The floating wisp it trails instead of legs — a merged pair of tongues streaming down-back. */
const wisp = (p: Pen, cx: number, cy: number, r: number, len: number): string =>
  flameMass(p, cx, cy, r, [{ deg: 96, len }, { deg: 116, len: len * 0.7 }], BACK, { flow: [-len * 0.35, 0], mid: MANE_MID, core: '', width: 0.5 })

/** Glowing lava veins across a fist's fingers (ink-edged so they read as cracks). */
const cracks = (x: number, y: number, r: number): string => {
  // one short Y-branching crack + a nick on the far knuckle: lava, not lightning
  const d = `M${pt(x - r * 0.62, y - r * 0.58)} L${pt(x - r * 0.36, y - r * 0.3)} L${pt(x - r * 0.4, y - r * 0.02)} M${pt(x - r * 0.36, y - r * 0.3)} L${pt(x - r * 0.04, y - r * 0.4)} M${pt(x + r * 0.5, y - r * 0.66)} L${pt(x + r * 0.56, y - r * 0.44)}`
  return inkLine(d, CRACK, Math.max(0.85, r * 0.1), W.fine * 0.5)
}

/** Flames trailing from a fist's wrist (the fists float, so they trail fire). */
const cuffFlames = (p: Pen, x: number, y: number, r: number): string =>
  flameMass(p, x, y + r * 0.3, r * 0.7, [{ deg: 100, len: r * 0.75 }, { deg: 128, len: r * 0.5 }], BACK, { flow: [-r * 0.45, 0], mid: MANE_MID, core: '', width: 0.62 })

/** A curling obsidian horn from (x, y), `dir` = outward; `band` adds a gold ring. */
const horn = (x: number, y: number, s: number, dir: -1 | 1, band = false): string => {
  const tip: Pt = [x + dir * 7 * s, y - 17 * s]
  const d = smoothD([
    [x - dir * 3 * s, y + 1.5 * s], [x + dir * 5 * s, y - 0.2 * s], [x + dir * 10 * s, y - 8 * s], [tip[0], tip[1], 0],
    [x + dir * 6.4 * s, y - 8.6 * s], [x + dir * 2 * s, y - 4.4 * s]
  ])
  let m = `<path d="${d}" fill="${HORN.base}" ${ink(W.part)}/>`
  m += `<path d="M${pt(x + dir * 1 * s, y - 2.4 * s)} Q${pt(x + dir * 6.6 * s, y - 4.8 * s)} ${pt(x + dir * 7.6 * s, y - 12.5 * s)}" fill="none" stroke="${HORN.light}" stroke-width="${f(1.1 * s)}" stroke-linecap="round"/>`
  if (band) {
    m += `<path d="${smoothD([[x + dir * 5.4 * s, y - 2.2 * s], [x + dir * 9.6 * s, y - 5.8 * s], [x + dir * 9.8 * s, y - 8.6 * s], [x + dir * 6.3 * s, y - 6.2 * s], [x + dir * 3.2 * s, y - 4 * s]])}" fill="${GOLD.base}" ${ink(W.in)}/>`
  }
  // gold-hot tip
  m += `<path d="${smoothD([[x + dir * 8.8 * s, y - 11 * s], [x + dir * 8.3 * s, y - 14 * s], [tip[0], tip[1], 0], [x + dir * 6.2 * s, y - 13 * s], [x + dir * 6.7 * s, y - 10.2 * s]])}" fill="${GOLD.base}" ${ink(W.in)}/>`
  return m
}

const sparks = (list: readonly (readonly [number, number, number])[]): string =>
  list.map(([x, y, r]) => (r > 1.6 ? sparkle(x, y, r, '#ffe27a') : speck(x, y, r, '#ffd23a'))).join('')

export const EMBER: Lineage = {
  family: 'ember',
  quality: 'reference',
  concept: 'A ball of living fire that grows a mane of flame and a pair of volcanic fists — the brawler that punches first.',
  core: 'A squat sphere of fire (red rim → orange → amber lit plane), a hot yellow core behind the face, a flame wisp trailing below instead of legs.',
  eyes: 'Big round white eyes, dark ember-red iris, two catch-lights; a solid ink brow that angles harder every stage.',
  signature: 'The flame mane, ONE merged mass of fire streaming back: a 3-tip tuft (1) → a 5-tip mohawk (2) → a wild 7-tip mane (3) → a double mane worn through a gold crown between horns (4) → a full corona round the whole head (5).',
  palette: P,
  stages: [
    {
      name: 'Cinderling',
      blurb: 'A tiny, chubby ball of living fire with a small three-tipped flame tuft streaming back from its head and a little flame wisp trailing below (it floats). Huge round white eyes with dark ember-red irises under a small grumpy brow, blushing cheeks and a one-fang grin. Red-orange rim, amber body, a hot yellow glow behind the face.',
      draw: (uid) => {
        const p = pen(uid)
        return p.done(
          wisp(p, 50, 62, 19, 13),
          mane(p, 50, 62, 20, tips(-124, -60, [7, 13, 7]), { flow: [-3, -1], sweep: -110, sweepK: 0.35 }),
          ball(p, 50, 62, 21, 19.5),
          face(p, { x: 53, y: 61, s: 1.08, mood: 'bold', mouth: 'fang', iris: '#7a1606', blush: '#e2261a' }),
          gloss(38.5, 51, 5.4, 2.8, -40),
          sparks([[23, 50, 2.6], [79, 44, 2.2], [77, 79, 1.1], [24, 73, 0.9]])
        )
      }
    },
    {
      name: 'Flarekin',
      blurb: 'The same fire ball, bigger and bolder: its tuft has grown into a five-tipped flame mohawk swept back over its head, and two small round flame paws float at its sides. Fierce brows over the same round eyes, a toothy grin, a double wisp below.',
      draw: (uid) => {
        const p = pen(uid)
        return p.done(
          wisp(p, 50, 60, 22, 15),
          mane(p, 50, 60, 23, tips(-152, -42, [6, 11, 16, 13, 7]), { flow: [-5, -1.5], sweep: -120, sweepK: 0.45 }),
          ball(p, 50, 60, 24, 22.5),
          cel(p, ellipseD(21.5, 69, 6.4, 5.8), FIRE, { c: [21.5, 69], shade: 1.8, deep: 0.7, lightK: 0.6, lightOff: 1.2, w: W.part }),
          cel(p, ellipseD(80, 67, 6.8, 6.2), FIRE, { c: [80, 67], shade: 1.9, deep: 0.7, lightK: 0.6, lightOff: 1.2, w: W.part }),
          face(p, { x: 54, y: 58, s: 1.14, mood: 'fierce', mouth: 'grin', iris: '#7a1606', blush: '#e2261a' }),
          gloss(36.5, 47, 6, 3.1, -40),
          sparks([[15, 46, 2.8], [85, 40, 2.4], [86, 85, 1.2], [14, 83, 1]])
        )
      }
    },
    {
      name: 'Blazefist',
      blurb: 'The warrior: a bigger fire ball whose mane has become a wild seven-tipped blaze streaming back, and the brawler has arrived — two heavy floating fists of volcanic rock with glowing lava cracks, flames licking up from the wrists, the front fist bigger. Heavy furrowed brows, a fanged grin.',
      draw: (uid) => {
        const p = pen(uid)
        return p.done(
          cuffFlames(p, 17, 68, 11),
          wisp(p, 50, 56, 24, 17),
          mane(p, 50, 56, 25, tips(-176, -32, [7, 12, 17, 20, 17, 11, 6]), { flow: [-6, -2], sweep: -125, sweepK: 0.5 }),
          ball(p, 50, 56, 26, 24.5),
          face(p, { x: 54.5, y: 54, s: 1.18, mood: 'fierce', mouth: 'fangs', iris: '#7a1606' }),
          gloss(35, 42, 6.4, 3.3, -40),
          fist(p, 17, 68, 11, ROCK, { thumb: 1, tilt: 8, over: cracks(17, 68, 11) }),
          cuffFlames(p, 84, 66, 12.5),
          fist(p, 84, 66, 12.5, ROCK, { thumb: -1, tilt: -8, over: cracks(84, 66, 12.5) }),
          sparks([[9, 40, 2.6], [91, 36, 2.8], [62, 93, 1.2], [28, 90, 1.1]])
        )
      }
    },
    {
      name: 'Pyre Champion',
      blurb: 'The champion: the same maned fire ball, its mane now doubled — a deep red back mane flaring behind the orange one — and crowned: a gold three-point crown with a ruby, set between two curling obsidian horns with gold-hot tips. The volcanic fists wear gold wrist cuffs. Fierce eyes, a snarl of teeth.',
      draw: (uid) => {
        const p = pen(uid)
        return p.done(
          mane(p, 50, 55, 26, tips(-206, -8, [7, 11, 15, 19, 21, 20, 16, 11, 7]), { t: BACK, mid: '#ff8a22', core: '', flow: [-6, -2], sweep: -140, sweepK: 0.5 }),
          cuffFlames(p, 15, 69, 12),
          wisp(p, 50, 55, 25, 18),
          mane(p, 50, 55, 26, tips(-166, -44, [8, 13, 17, 18, 15, 11, 6]), { flow: [-6, -2], sweep: -125, sweepK: 0.5 }),
          horn(36, 37, 1, -1), horn(64, 37, 1, 1),
          ball(p, 50, 55, 27, 25.5),
          crown(50, 34, 22, 9, { style: 'spiky', n: 3, gem: '#ff2d4a' }),
          face(p, { x: 54.5, y: 55, s: 1.2, mood: 'fierce', mouth: 'snarl', iris: '#7a1606' }),
          gloss(34, 44, 6.4, 3.3, -40),
          fist(p, 15, 69, 12, ROCK, { thumb: 1, tilt: 8, over: cracks(15, 69, 12), cuff: GOLD }),
          cuffFlames(p, 85, 67, 13.5),
          fist(p, 85, 67, 13.5, ROCK, { thumb: -1, tilt: -8, over: cracks(85, 67, 13.5), cuff: GOLD }),
          sparks([[7, 34, 2.8], [94, 30, 3], [66, 95, 1.3], [30, 94, 1.2]])
        )
      }
    },
    {
      name: 'Inferno Titan',
      blurb: 'The legend: the biggest fire ball of the line, its double mane now a full corona of fire blazing all round the head and down the sides. A tall five-point gold crown with a big ruby, great obsidian horns banded in gold. Huge volcanic fists with gold cuffs and gold-spiked knuckles. Blazing fury, a roaring fanged mouth.',
      draw: (uid) => {
        const p = pen(uid)
        return p.done(
          mane(p, 50, 54, 28, tips(-252, -22, [24, 22, 20, 18, 18, 19, 21, 21, 19, 15, 10]), { t: BACK, mid: '#ff8a22', core: '', flow: [-8, -1], sweep: 180, sweepK: 0.5 }),
          cuffFlames(p, 14, 71, 13.5),
          wisp(p, 50, 54, 27, 19),
          mane(p, 50, 54, 28, tips(-186, -26, [9, 13, 16, 18, 17, 14, 10, 7]), { flow: [-6, -2], sweep: -130, sweepK: 0.5 }),
          horn(35, 35, 1.28, -1, true), horn(65, 35, 1.28, 1, true),
          ball(p, 50, 54, 29, 27.5),
          crown(50, 30, 27, 13, { style: 'spiky', n: 5, gem: '#ff2d4a' }),
          face(p, { x: 55, y: 53, s: 1.26, mood: 'fury', mouth: 'roar', mw: 1.15, iris: '#7a1606' }),
          gloss(32.5, 43, 6.8, 3.5, -40),
          fist(p, 14, 71, 13.5, ROCK, { thumb: 1, tilt: 8, over: cracks(14, 71, 13.5), cuff: GOLD, spikes: GOLD.base }),
          cuffFlames(p, 86, 69, 15),
          fist(p, 86, 69, 15, ROCK, { thumb: -1, tilt: -8, over: cracks(86, 69, 15), cuff: GOLD, spikes: GOLD.base }),
          sparks([[5, 22, 2.6], [95, 16, 2.8], [70, 96, 1.4], [27, 96, 1.3]])
        )
      }
    }
  ]
}
