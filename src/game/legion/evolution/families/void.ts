/**
 * ─── Void — the black-hole wraith ───────────────────────────────────────────
 *
 * One creature from wisp to singularity: a round-topped star ghost whose body
 * flares into a bell-shaped, scalloped skirt, with a tail that curls UP at the
 * back (facing right, the curl trails left). The body is TALL on purpose —
 * the face lives in the dome and the belly below it is kept free for the
 * signature, THE SINGULARITY: star specks (1) → a violet swirl (2) → a black
 * hole with light spiralling into it (3) → bigger (4) → great (5). The
 * artillery role arrives at stage 3: a tilted accretion ring round the belly
 * (behind, then IN FRONT of the hole's lower rim) and eclipse moons in orbit
 * — its shells. Crescent ear-wisps (2) grow into horns (3); a gold circlet
 * with a star joins them (4) and grows (5); the ring gains a gold edge (4)
 * and, for the legend, a second GOLD RING tilted the other way that crosses
 * it like a gyroscope (5) — Void's own aura, and an outline no other legend
 * has (Tide's ring is round and sits behind). Both rings run BELOW the mouth:
 * nothing crosses the face.
 *
 * Readability on the navy arena (the rule for dark bodies): the body is MID
 * violet with a lilac top plane AND a lilac RIM LIGHT on its lower-right edge
 * (the tone's `deep` step is lighter than its shade), the horns carry a lilac
 * lit stripe, the moons a bright lit crescent. Eyes glow lavender on the
 * darker body; the mouth glows magenta (an ink mouth vanishes on violet, and a
 * LIGHT mouth keeps it apart from the DARK hole below it).
 *
 * See docs/evolution-bible.md §Void. PURE.
 */
import {
  GOLD, W, cel, circleD, crown, f, face, gem, gloss, ink, pen, polyD, ringHalf, smoothD, sparkle, speck, starPts, swirlD,
  type Mood, type Mouth, type Node, type Pen, type Tone
} from '../kit'
import { PALETTE } from '../palette'
import type { Lineage } from '../types'

const P = PALETTE.void

/** Ghost body: mid violet, lilac top plane, and a lilac RIM LIGHT (the `deep` step) on the lower-right edge. */
const BODY: Tone = { base: P.base, shade: P.shade, light: '#9d70f5', deep: '#c6a4ff' }
/** Horns: deep indigo with a lilac lit stripe. */
const HORN = '#3f2478'
const HORN_LIT = '#b894ff'
/** Eclipse moons: a dark disc with a bright lit crescent. */
const MOON_DARK = '#35205f'
const MOON_LIT = '#dcc8ff'
/** The singularity. */
const HOLE = '#07050c'
const ACC = P.accent
const HOT = '#ffd2f3'
const SWIRL = '#e8a4ff'
/** Face: lavender glow with a white core; a glowing magenta maw. */
const GLOW = '#d9b8ff'
const MAW = '#ff7ad6'
const STAR = '#f4ecff'

/**
 * The ghost in unit coords (dome radius 1, centre 0,0): a round dome, sides
 * flaring into a bell skirt with a scalloped hem, and a tail that sweeps
 * down-left and curls UP at the tip (the gap inside the curl must survive at
 * 48 px).
 */
const GHOST: readonly Node[] = [
  [-1, 0.02], [-0.74, -0.68], [0, -1], [0.74, -0.68], [1, 0.02],
  [1.1, 0.8], [1.32, 1.46, 0.5],
  [1.02, 1.8, 0], [0.72, 1.6], [0.42, 1.84, 0], [0.12, 1.62],
  [-0.18, 1.86, 0.4],
  [-0.64, 1.96], [-1.1, 1.86], [-1.48, 1.58], [-1.62, 1.18], [-1.46, 0.88, 0],
  [-1.35, 1.2], [-1.18, 1.38], [-1.1, 1.32, 0.5], [-1.1, 0.76]
]
const ghostD = (cx: number, cy: number, r: number): string =>
  smoothD(GHOST.map((n) => (n.length > 2 ? [cx + n[0] * r, cy + n[1] * r, (n as readonly number[])[2]!] : [cx + n[0] * r, cy + n[1] * r]) as Node))

/** Star specks inside the body (unit coords + radius), kept off the face and the belly. */
const STARS: readonly (readonly [number, number, number])[] = [
  [-0.66, 0.42, 0.05], [-0.4, 1.44, 0.045], [0.8, 0.66, 0.042], [0.72, 1.42, 0.05], [-0.84, 1.1, 0.036], [0.36, -0.8, 0.034]
]

/** The ghost body — the same shape at every stage, only bigger. */
const body = (p: Pen, cx: number, cy: number, r: number): string => {
  const specks = STARS.map(([x, y, k]) => speck(cx + x * r, cy + y * r, k * r, STAR)).join('') +
    sparkle(cx - 0.66 * r, cy + 0.8 * r, 0.1 * r, STAR, W.fine * 0.7)
  return cel(p, ghostD(cx, cy, r), BODY, { c: [cx, cy + 0.3 * r], shade: r * 0.2, deep: r * 0.075, lightK: 0.62, lightOff: r * 0.16, inner: specks })
}

/**
 * THE SINGULARITY on the belly: lvl 2 a violet swirl on a dark spot; lvl 3+ a
 * black hole — a magenta glow disc with three pale-pink infall arms
 * spiralling into a black core (a vortex, not a bullseye); lvl 5 a glint.
 */
const singularity = (p: Pen, x: number, y: number, r: number, lvl: 2 | 3 | 4 | 5): string => {
  if (lvl === 2) {
    return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="#2a1250" ${ink(W.in)}/>` +
      `<path d="${swirlD(x, y, r * 0.82, 1.5, 150)}" fill="none" stroke="${SWIRL}" stroke-width="1.4" stroke-linecap="round"/>` +
      speck(x, y, r * 0.2, '#ffffff')
  }
  const R = r + 2.9
  const c = p.clip(circleD(x, y, R))
  const arms = [0, 120, 240].map((a) => `<path d="${swirlD(x, y, R * 1.02, 0.42, a)}" fill="none" stroke="${HOT}" stroke-width="${f(R * 0.2)}" stroke-linecap="round"/>`).join('')
  let m = `<circle cx="${f(x)}" cy="${f(y)}" r="${f(R)}" fill="${ACC}"/><g clip-path="${c}">${arms}</g><circle cx="${f(x)}" cy="${f(y)}" r="${f(R)}" fill="none" ${ink(W.in)}/>`
  m += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${HOLE}" ${ink(W.fine)}/>`
  m += `<path d="${swirlD(x, y, r * 0.78, 1.2, 200)}" fill="none" stroke="#3a1c66" stroke-width="0.9" stroke-linecap="round"/>`
  if (lvl === 5) m += sparkle(x - r * 0.42, y - r * 0.46, r * 0.26, HOT, W.fine * 0.6)
  return m
}

/** Unstroked arc of an ellipse half (the hot stripe inside a band). */
const arcD = (cx: number, cy: number, rx: number, ry: number, half: 'back' | 'front'): string =>
  `M${f(cx - rx)} ${f(cy)} A${f(rx)} ${f(ry)} 0 0 ${half === 'back' ? 1 : 0} ${f(cx + rx)} ${f(cy)}`

/**
 * The accretion ring round the belly, centred on the black hole, tilted up
 * toward the facing side and flat enough that its front half crosses the
 * hole's lower rim (the classic black-hole read): a magenta band with a hot
 * stripe; lvl 4 a thin gold edge, lvl 5 a second, wide gold band. Draw 'back'
 * before the body and 'front' after the hole.
 */
const accretion = (x: number, y: number, rx: number, ry: number, rot: number, lvl: 3 | 4 | 5, half: 'back' | 'front'): string => {
  let m = ''
  if (lvl >= 4) m += ringHalf(x, y, rx + 3.4, ry + 1.2, rot, GOLD.base, 1.6, half)
  m += ringHalf(x, y, rx, ry, rot, ACC, 3.4, half)
  m += `<g transform="rotate(${f(rot)} ${f(x)} ${f(y)})"><path d="${arcD(x, y, rx, ry, half)}" fill="none" stroke="${HOT}" stroke-width="1" stroke-linecap="round"/></g>`
  return m
}

/** The legend's second ring: a gold band tilted the OTHER way, crossing the first like a gyroscope (off the face). */
const goldRing = (x: number, y: number, rx: number, ry: number, rot: number, half: 'back' | 'front'): string =>
  ringHalf(x, y, rx, ry, rot, GOLD.base, 3, half) +
  `<g transform="rotate(${f(rot)} ${f(x)} ${f(y)})"><path d="${arcD(x, y, rx, ry, half)}" fill="none" stroke="${GOLD.light}" stroke-width="0.9" stroke-linecap="round"/></g>`

/** A point at angle t (deg) on an ellipse (rx, ry) centred on (x, y) and rotated by rot (deg). */
const onEllipse = (x: number, y: number, rx: number, ry: number, rot: number, t: number): [number, number] => {
  const lx = rx * Math.cos((t * Math.PI) / 180)
  const ly = ry * Math.sin((t * Math.PI) / 180)
  const a = (rot * Math.PI) / 180
  return [x + lx * Math.cos(a) - ly * Math.sin(a), y + lx * Math.sin(a) + ly * Math.cos(a)]
}

/** A crescent horn from its base (x, y), curving out and hooking back in; `dir` = outward. */
const horn = (x: number, y: number, s: number, dir: -1 | 1, tilt: number): string => {
  const X = (u: number): number => x + dir * u * s
  const Y = (v: number): number => y + v * s
  const d = smoothD([[X(-2.8), Y(1.4)], [X(3.4), Y(1.8)], [X(7.9), Y(-4.4)], [X(4.6), Y(-14.5), 0], [X(2.2), Y(-5.4)]])
  const lit = `M${f(X(0.6))} ${f(Y(-0.2))} Q${f(X(5.6))} ${f(Y(-3.2))} ${f(X(5))} ${f(Y(-10.6))}`
  return `<g transform="rotate(${f(dir * tilt)} ${f(x)} ${f(y)})"><path d="${d}" fill="${HORN}" ${ink(W.part)}/>` +
    `<path d="${lit}" fill="none" stroke="${HORN_LIT}" stroke-width="${f(1.3 * s)}" stroke-linecap="round"/></g>`
}
/** A pair of horns on the dome at ±deg from the top. */
const horns = (cx: number, cy: number, r: number, deg: number, s: number, tilt: number): string => {
  const a = (deg * Math.PI) / 180
  const dx = Math.sin(a) * r * 0.92
  const y = cy - Math.cos(a) * r * 0.92
  return horn(cx - dx, y, s, -1, tilt) + horn(cx + dx, y, s, 1, tilt)
}

/** An eclipse moon (a shell): a dark disc with a bright lit crescent on the upper left and a crater. */
const moon = (p: Pen, x: number, y: number, r: number): string => {
  const c = p.clip(circleD(x, y, r))
  return `<g clip-path="${c}"><circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${MOON_LIT}"/>` +
    `<circle cx="${f(x + r * 0.42)}" cy="${f(y + r * 0.34)}" r="${f(r * 0.98)}" fill="${MOON_DARK}"/>` +
    `<circle cx="${f(x + r * 0.5)}" cy="${f(y + r * 0.1)}" r="${f(r * 0.2)}" fill="#241444"/></g>` +
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="none" ${ink(W.part)}/>`
}

/** The champion's gold circlet with a gold star and magenta gem (lvl 5: wider, a bigger star, two gold crescent points). */
const diadem = (cx: number, baseY: number, w: number, lvl: 4 | 5): string => {
  const band = lvl === 5 ? 4.8 : 4.2
  const R = lvl === 5 ? 6.6 : 5.4
  const sy = baseY - band - R * 0.62
  let m = ''
  if (lvl === 5) {
    for (const dir of [-1, 1] as const) {
      const x = cx + dir * w * 0.3
      const t = baseY - band + 0.6
      m += `<path d="${smoothD([[x - dir * 2.2, t], [x + dir * 1.8, t - 3], [x + dir * 1.2, t - 8.4, 0], [x - dir * 0.4, t - 3.6], [x - dir * 2.6, t - 1]])}" fill="${GOLD.base}" ${ink(W.in)}/>`
    }
  }
  m += crown(cx, baseY, w, 0, { style: 'circlet', band, gem: '' })
  m += `<path d="${polyD(starPts(cx, sy, R, R * 0.45, 5, -90))}" fill="${GOLD.base}" ${ink(W.in)}/>`
  m += `<path d="${polyD(starPts(cx - R * 0.08, sy - R * 0.06, R * 0.5, R * 0.22, 5, -90))}" fill="${GOLD.light}"/>`
  m += gem(cx, sy + R * 0.06, R * 0.3, ACC)
  return m
}

const eyes = (p: Pen, x: number, y: number, s: number, mood: Mood, mouth: Mouth, blush = false, mw = 1): string =>
  face(p, { x, y, s, eye: 'glow', mood, mouth, mw, glow: GLOW, core: '#ffffff', ew: 5.4, eh: 6.2, mouthY: 9.4, mouthFill: MAW, teeth: '#ffffff', blush: blush ? '#ff8fd6' : false })

const twinkles = (list: readonly (readonly [number, number, number])[]): string =>
  list.map(([x, y, r]) => (r > 1.4 ? sparkle(x, y, r, STAR) : speck(x, y, r, '#cdb4ff'))).join('')

export const VOID: Lineage = {
  family: 'void',
  quality: 'reference',
  concept: 'A little star-filled ghost that grows a black hole in its belly and learns to throw it — the artillery that bends the battlefield.',
  core: 'A tall, round-topped violet ghost — its face in the dome, a free belly below — flaring into a bell skirt with a scalloped hem and a tail that curls up at the back; star specks inside, a lilac top plane and a lilac rim light on its lower-right edge.',
  eyes: 'Glowing lavender eyes with a white core; a glowing magenta mouth (an ink mouth vanishes on violet, and a light mouth stays apart from the dark black hole below it).',
  signature: 'The singularity on the belly: star specks (1) → a violet swirl (2) → a black hole with pale-pink light spiralling in, inside a tilted magenta accretion ring (3) → bigger, the ring edged in gold (4) → a great black hole in a double ring: the gold-edged magenta ring crossed by a gold ring tilted the other way, like a gyroscope (5). Crescent ear-wisps (2) grow into horns (3) flanking a gold star circlet (4–5); eclipse moons orbit as its shells (2 → 3 → 3).',
  palette: P,
  stages: [
    {
      name: 'Voidling',
      blurb: 'A tiny round-topped violet ghost flaring into a little scalloped skirt, with a tail curling up behind it, tiny white stars glinting inside its body, a lilac sheen on top and a lilac rim of light on its lower edge. Huge glowing lavender eyes with white cores, pink cheeks and a small glowing magenta "o" mouth.',
      draw: (uid) => {
        const p = pen(uid)
        const [cx, cy, r] = [55, 41, 17]
        return p.done(
          body(p, cx, cy, r),
          eyes(p, cx + 2, cy - 2.5, 0.92, 'cute', 'o', true),
          gloss(cx - 9, cy - 9.5, 4.2, 2.1, -35),
          twinkles([[22, 32, 2.4], [84, 30, 2], [86, 74, 1.1], [16, 60, 0.9]])
        )
      }
    },
    {
      name: 'Gloomwisp',
      blurb: 'The same star ghost, bigger, with two little crescent ear-wisps on its head and its signature appearing: a glowing violet swirl turning on a dark spot in the middle of its belly, well below its face. Bold glowing eyes, pink cheeks, a glowing magenta fang grin.',
      draw: (uid) => {
        const p = pen(uid)
        const [cx, cy, r] = [55, 38, 19]
        return p.done(
          horns(cx, cy, r, 44, 0.62, 16),
          body(p, cx, cy, r),
          singularity(p, cx + 1, cy + r * 0.98, 5.4, 2),
          eyes(p, cx + 2.2, cy - 0.3 * r, 0.98, 'bold', 'fang', true),
          gloss(cx - 10, cy - 11, 4.6, 2.3, -35),
          twinkles([[16, 28, 2.6], [88, 26, 2.2], [90, 76, 1.2], [12, 64, 1]])
        )
      }
    },
    {
      name: 'Riftcaller',
      blurb: 'The warrior artillery: the same ghost with crescent horns and a black hole now open in the middle of its belly — a black core with pale-pink light spiralling into it inside a magenta glow — a tilted magenta accretion ring circling its body and crossing in front of the hole, and two eclipse moons (dark discs with bright crescents) orbiting as its shells. Fierce glowing eyes, a glowing grin.',
      draw: (uid) => {
        const p = pen(uid)
        const [cx, cy, r] = [55, 35, 20.5]
        const [hx, hy] = [cx + 1, cy + r * 1.02]
        return p.done(
          accretion(hx, hy, 34, 6.2, -12, 3, 'back'),
          horns(cx, cy, r, 40, 0.88, 12),
          body(p, cx, cy, r),
          singularity(p, hx, hy, 5.6, 3),
          eyes(p, cx + 2.4, cy - 0.34 * r, 1.02, 'fierce', 'grin'),
          gloss(cx - 11, cy - 11.5, 4.8, 2.4, -35),
          accretion(hx, hy, 34, 6.2, -12, 3, 'front'),
          moon(p, 15, 26, 5), moon(p, 89, 86, 4.6),
          twinkles([[88, 30, 2.2], [12, 88, 1.1]])
        )
      }
    },
    {
      name: 'Eclipse Lord',
      blurb: 'The champion: the same ringed ghost wearing a gold circlet with a gold star and a magenta gem between its crescent horns, a bigger black hole in its belly, its magenta accretion ring now edged by a thin gold ring, and three eclipse moons in orbit. Fierce glowing eyes, glowing fangs.',
      draw: (uid) => {
        const p = pen(uid)
        const [cx, cy, r] = [55, 35, 22]
        const [hx, hy] = [cx + 1, cy + r * 1.02]
        return p.done(
          accretion(hx, hy, 37, 6.8, -12, 4, 'back'),
          horns(cx, cy, r, 42, 1.04, 12),
          body(p, cx, cy, r),
          diadem(cx, cy - r * 0.8, 19, 4),
          singularity(p, hx, hy, 6.4, 4),
          eyes(p, cx + 2.4, cy - 0.36 * r, 1.06, 'fierce', 'fangs'),
          gloss(cx - 12.5, cy - 10.5, 5, 2.5, -35),
          accretion(hx, hy, 37, 6.8, -12, 4, 'front'),
          moon(p, 13, 24, 5.2), moon(p, 90, 22, 4.4), moon(p, 89, 88, 4.8),
          twinkles([[10, 88, 1.2]])
        )
      }
    },
    {
      name: 'Event Horizon',
      blurb: 'The legend: the biggest star ghost of the line, a great black hole blazing in its belly with pale-pink light spiralling into it, circled by a double accretion ring — the gold-edged magenta ring and a second, gold ring tilted the other way, crossing it like a gyroscope below its face — tall crescent horns, a gold circlet with a big gold star flanked by two gold crescents, and three eclipse moons in orbit, two of them riding the gold ring. Furious glowing eyes, a roaring glowing maw.',
      draw: (uid) => {
        const p = pen(uid)
        const [cx, cy, r] = [53, 36, 24.5]
        const [hx, hy] = [cx + 1, cy + r * 1.02]
        // the shells ride the crossing gold ring
        const l = onEllipse(hx, hy, 44, 9.6, 22, 196)
        const rr = onEllipse(hx, hy, 44, 9.6, 22, 18)
        return p.done(
          goldRing(hx, hy, 44, 9.6, 22, 'back'),
          accretion(hx, hy, 38, 7.4, -12, 5, 'back'),
          horns(cx, cy, r, 44, 1.36, 12),
          body(p, cx, cy, r),
          diadem(cx, cy - r * 0.8, 23, 5),
          singularity(p, hx, hy, 7.6, 5),
          eyes(p, cx + 2.4, cy - 0.4 * r, 1.08, 'fury', 'roar', false, 0.94),
          gloss(cx - 13, cy - 10, 5.2, 2.6, -35),
          accretion(hx, hy, 38, 7.4, -12, 5, 'front'),
          goldRing(hx, hy, 44, 9.6, 22, 'front'),
          moon(p, l[0], l[1], 5.4), moon(p, rr[0], rr[1], 5.2), moon(p, 88, 16, 4.8)
        )
      }
    }
  ]
}
