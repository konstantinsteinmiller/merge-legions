/**
 * ─── Tide — the pearl healer ────────────────────────────────────────────────
 *
 * One creature from droplet to leviathan: a glossy ocean-blue water droplet,
 * round belly, its tip curling back like a breaking wave. Everything about it
 * is ROUND AND LIQUID — webbed fins with scalloped lobes, bubbles, a pearl in
 * a scallop shell, rolling water — so it never reads as Frost's shard
 * language. The signature is the FINS (none → a webbed crest fin + small side
 * fins → frilled → long and flowing → great leviathan fins). The healer role
 * arrives at stage 3 as a mint-glowing pearl in an open clam shell floating on
 * the facing side, with mint heal crosses (gold pearls on the clam at 4–5).
 * The champion puts on a scallop-shell tiara on a gold band, and its own
 * motif rises behind it: a great breaking wave arching over its head (the
 * body's tip curl, writ large — it sits in the barrel); the legend's wave is
 * doubled, a deep back wave curling in from the facing side, so the two
 * crests arch over it like a whirlpool.
 *
 * Eyes: the sweetest in the roster — huge and round, deep-blue iris, two big
 * catch-lights, pink cheeks at every stage; they stay kind even at stage 5.
 *
 * Hue: saturated OCEAN blue with a turquoise glow behind the face, fins in
 * turquoise, warm pink shell and pearls — against Frost's pale icy cyan and
 * white facets. See docs/evolution-bible.md §Tide. PURE.
 */
import {
  GOLD, W, bubble, cel, crown, f, face, gloss, ink, inkLine, mirror, orb, pen, polar, polyD, pt, smoothD, toRad,
  type Node, type Pen, type Pt, type Tone
} from '../kit'
import { PALETTE } from '../palette'
import type { Lineage } from '../types'

const P = PALETTE.tide

/** The water body: deep navy rim → ocean blue → a brighter lit plane; a turquoise glow behind the face. */
const WATER: Tone = { base: '#2196e8', shade: '#1664c0', deep: '#0c3f86', light: '#3fb6f4' }
const GLOW = '#4fd2ee'
/** Webbed fins: turquoise, lit edge pale aqua, ribs in the shade colour. */
const FIN: Tone = { base: '#34c8e2', shade: '#1b8fc4', deep: '#12699e', light: '#8ff0f4' }
const RIB = '#1b8fc4'
/** The rolling water of the champion's and legend's great wave. */
const WAVE: Tone = { base: '#2ab4ec', shade: '#1673c8', deep: '#0f4e98', light: '#6fdcf6' }
/** The legend's back wave, one step deeper (like Ember's back mane). */
const WAVE_BACK: Tone = { base: '#1b7fd6', shade: '#12559e', deep: '#0a3672', light: '#36a8ec' }
const FOAM = '#eafdff'
/** Pink scallop shell (clam + tiara) and pearls. */
const SHELL: Tone = { base: '#ffb4c8', shade: '#ea88a6', deep: '#c46488', light: '#ffe2ea' }
const SHELL_RIB = '#d8708f'
const PEARL: Tone = { base: '#fff4f4', shade: '#e8cbdc', deep: '#b898bc', light: '#ffffff' }
const HEAL = '#6fe0a0'
const IRIS = '#0c3f8a'
const BLUSH = '#ff8fb0'
const MOUTH_IN = '#0c2a50'

/**
 * The droplet in unit coords (r = 1, y down): round belly, a crest rising up
 * the right, the tip curling back over the left and hooking in — a breaking
 * wave — with the hollow of the curl cut into the outline.
 */
const DROP: readonly Node[] = [
  [1, 0.02], [0.84, -0.58], [0.48, -1.02], [0.18, -1.4], [0.02, -1.76], [-0.26, -1.96], [-0.62, -1.92], [-0.86, -1.66],
  [-0.8, -1.38], [-0.5, -1.32, 0.3], [-0.5, -1.14, 0], [-0.72, -0.9], [-0.94, -0.46], [-1, 0.06], [-0.72, 0.74], [0, 1], [0.72, 0.74]
]
const at = (cx: number, cy: number, r: number, u: number, v: number): Pt => [cx + u * r, cy + v * r]
const dropD = (cx: number, cy: number, r: number): string =>
  smoothD(DROP.map((n) => [cx + n[0] * r, cy + n[1] * r, ...(n.length > 2 ? [n[2]!] : [])] as unknown as Node))

/** The body — the same droplet at every stage, only bigger. */
const body = (p: Pen, cx: number, cy: number, r: number): string => {
  // a deep swirl inside the curl's lip, and the turquoise glow behind the face
  const u = (x: number, y: number): string => pt(cx + x * r, cy + y * r)
  const curl = inkLine(`M${u(-0.04, -1.64)} Q${u(-0.34, -1.88)} ${u(-0.6, -1.76)} Q${u(-0.74, -1.56)} ${u(-0.56, -1.47)}`, FIN.light ?? FOAM, 0.075 * r, 0)
  const core = `<ellipse cx="${f(cx + 0.14 * r)}" cy="${f(cy + 0.08 * r)}" rx="${f(0.64 * r)}" ry="${f(0.62 * r)}" fill="${GLOW}"/>`
  return cel(p, dropD(cx, cy, r), WATER, {
    c: [cx, cy], shade: r * 0.2, deep: r * 0.07, lightK: 0.7, lightOff: r * 0.12, inner: core + curl
  })
}

/**
 * A webbed fin: a fan from its root (x, y) toward `deg`, `len` long, `w0` wide
 * at the root and `w` at the rim, the rim scalloped into `lobes` ROUND lobes
 * (never points — that is Frost's crest). `bend` is a world vector added along
 * the fin's length squared, so fins stream back / trail down like water.
 * Ribs of webbing run from the root to each notch.
 */
const fin = (p: Pen, x: number, y: number, deg: number, len: number, w0: number, w: number, lobes: number, bend: Pt = [0, 0], t: Tone = FIN): string => {
  const a = toRad(deg)
  const dx = Math.cos(a)
  const dy = Math.sin(a)
  const L = (u: number, v: number): Pt => {
    const k = (v / len) ** 2
    return [x - dy * u + dx * v + bend[0] * k, y + dx * u + dy * v + bend[1] * k]
  }
  const nodes: Node[] = [[...L(-w0 / 2, 0), 0], L(-w * 0.44, len * 0.5)]
  const ribs: string[] = []
  for (let i = 0; i < lobes; i++) {
    const u0 = -w / 2 + (i * w) / lobes
    const um = u0 + w / lobes / 2
    const prof = 1 - 0.14 * Math.abs((i + 0.5) / lobes - 0.5) * 2
    if (i === 0) nodes.push(L(u0 + 0.2, len * 0.86 * prof))
    nodes.push(L(um, len * prof))
    if (i < lobes - 1) {
      const n = L(u0 + w / lobes, len * 0.8)
      nodes.push([...n, 0])
      const r0 = L((u0 + w / lobes) * 0.2, len * 0.12)
      const rm = L((u0 + w / lobes) * 0.7, len * 0.5)
      ribs.push(`M${pt(r0[0], r0[1])} Q${pt(rm[0], rm[1])} ${pt(n[0], n[1])}`)
    } else {
      nodes.push(L(u0 + w / lobes - 0.2, len * 0.86 * prof))
    }
  }
  nodes.push(L(w * 0.44, len * 0.5), [...L(w0 / 2, 0), 0])
  const d = smoothD(nodes)
  const c = L(0, len * 0.55)
  const inner = `<path d="${ribs.join(' ')}" fill="none" stroke="${RIB}" stroke-width="${f(W.fine)}" stroke-linecap="round"/>`
  return cel(p, d, t, { c, shade: Math.max(1, w * 0.1), deep: Math.max(0.4, w * 0.035), lightK: 0.6, lightOff: w * 0.08, w: W.part, inner })
}

/** The crest fin on the back of the head, under the curl (behind the body). */
const crestFin = (p: Pen, cx: number, cy: number, r: number, len: number, lobes: number): string => {
  const [x, y] = at(cx, cy, r, -0.78, -0.5)
  return fin(p, x, y, 196, len, r * 0.5, r * 0.62 + len * 0.35, lobes, [-len * 0.1, -len * 0.55])
}

/** The side fins (symmetric, behind the body): `trail` bends them down and back like veils. */
const sideFins = (p: Pen, cx: number, cy: number, r: number, len: number, lobes: number, trail: number): string => {
  const [x, y] = at(cx, cy, r, -0.84, 0.3)
  const one = fin(p, x, y, 168, len, r * 0.36, r * 0.34 + len * 0.42, lobes, [-len * 0.08, trail])
  return one + mirror(one, cx)
}

/** A scallop shell fanned from its hinge (x, y): `n` round lobes from a0 to a1 (deg). */
const scallopD = (x: number, y: number, r: number, n: number, a0: number, a1: number): string => {
  const nodes: Node[] = [[x, y, 0]]
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n
    nodes.push([...polar(x, y, r * (i === 0 || i === n ? 0.7 : 0.84), a), 0])
    if (i < n) nodes.push(polar(x, y, r, a0 + ((a1 - a0) * (i + 0.5)) / n))
  }
  return smoothD(nodes)
}
const scallop = (p: Pen, x: number, y: number, r: number, n: number, a0: number, a1: number, t: Tone = SHELL): string => {
  const ribs = Array.from({ length: n - 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * (i + 1)) / n
    const e = polar(x, y, r * 0.8, a)
    const s = polar(x, y, r * 0.18, a)
    return `M${pt(s[0], s[1])} L${pt(e[0], e[1])}`
  }).join(' ')
  const mid = polar(x, y, r * 0.5, (a0 + a1) / 2)
  return cel(p, scallopD(x, y, r, n, a0, a1), t, {
    c: mid, shade: r * 0.14, deep: r * 0.05, lightK: 0.62, lightOff: r * 0.1, w: W.part,
    inner: `<path d="${ribs}" fill="none" stroke="${SHELL_RIB}" stroke-width="${f(W.fine)}" stroke-linecap="round"/>`
  })
}

/** A healing pearl: a lustrous orb. */
const pearl = (p: Pen, x: number, y: number, r: number, w: number = W.in): string => orb(p, x, y, r, PEARL, w)

/**
 * The healer's clam, floating on the facing side: the upper valve fanned up
 * behind a big glowing pearl, the lower valve a scalloped bowl in front.
 * lvl 3 → 5: bigger, a gold rim on the bowl (4), a gold hinge pearl (5).
 */
const clam = (p: Pen, x: number, y: number, s: number, lvl: 3 | 4 | 5): string => {
  const pr = (lvl === 5 ? 5.4 : lvl === 4 ? 4.9 : 4.4) * s
  let m = scallop(p, x - 0.4 * s, y + 0.6 * s, 10 * s, lvl === 3 ? 5 : 7, -172, -8)
  // the healing glow: an opaque mint ring hugging the pearl (nothing see-through)
  m += `<circle cx="${f(x + 0.2 * s)}" cy="${f(y - 2.4 * s)}" r="${f(pr + 1.5 * s)}" fill="${HEAL}" ${ink(W.fine)}/>`
  m += pearl(p, x + 0.2 * s, y - 2.4 * s, pr)
  const bowl = `M${pt(x - 10.4 * s, y - 0.4 * s)} Q${pt(x, y + 1.6 * s)} ${pt(x + 10.4 * s, y - 0.4 * s)} Q${pt(x + 8.6 * s, y + 7.4 * s)} ${pt(x, y + 7.8 * s)} Q${pt(x - 8.6 * s, y + 7.4 * s)} ${pt(x - 10.4 * s, y - 0.4 * s)} Z`
  const ribs = [-5.4, -1.8, 1.8, 5.4].map((k) => `M${pt(x + k * s, y + 1.2 * s)} L${pt(x + k * 0.8 * s, y + 6.6 * s)}`).join(' ')
  m += cel(p, bowl, SHELL, {
    c: [x, y + 3 * s], shade: 1.6 * s, deep: 0.6 * s, lightK: 0.6, lightOff: 1 * s, w: W.part,
    inner: `<path d="${ribs}" fill="none" stroke="${SHELL_RIB}" stroke-width="${f(W.fine)}" stroke-linecap="round"/>`
  })
  // champion: a gold pearl set on the bowl; legend: two more
  if (lvl >= 4) m += orb(p, x, y + 4.6 * s, 1.8 * s, GOLD, W.fine)
  if (lvl === 5) m += orb(p, x - 5.4 * s, y + 3.8 * s, 1.4 * s, GOLD, W.fine) + orb(p, x + 5.4 * s, y + 3.8 * s, 1.4 * s, GOLD, W.fine)
  return m
}

/** A mint heal cross (symmetric, so it survives mirroring). */
const heal = (x: number, y: number, r: number): string => {
  const k = r * 0.36
  return `<path d="${polyD([[x - k, y - r], [x + k, y - r], [x + k, y - k], [x + r, y - k], [x + r, y + k], [x + k, y + k], [x + k, y + r], [x - k, y + r], [x - k, y + k], [x - r, y + k], [x - r, y - k], [x - k, y - k]])}" fill="${HEAL}" ${ink(W.fine)}/>`
}

/**
 * The scallop tiara (champion → legend, the same tiara twice): a gold band
 * over the brow with a pink scallop shell rising at the front and pearls on
 * the band; the legend's is taller, with side shells and a big pearl.
 */
const tiara = (p: Pen, cx: number, y: number, w: number, lvl: 4 | 5): string => {
  const sx = cx + 2
  let m = ''
  if (lvl === 5) {
    m += scallop(p, sx - w * 0.3, y - 0.6, w * 0.2, 4, -160, -60)
    m += scallop(p, sx + w * 0.3, y - 0.6, w * 0.2, 4, -120, -20)
  }
  m += crown(cx, y + 2, w, 2, { style: 'circlet', metal: GOLD, gem: '', band: lvl === 5 ? 4.4 : 3.8 })
  m += scallop(p, sx, y - 0.4, lvl === 5 ? w * 0.4 : w * 0.34, lvl === 5 ? 7 : 5, -166, -14)
  const pearls = lvl === 5 ? [-0.36, -0.2, 0.2, 0.36] : [-0.3, 0.3]
  m += pearls.map((k) => pearl(p, cx + k * w, y + 0.6 + Math.abs(k) * 1.6, lvl === 5 ? 1.7 : 1.5, W.fine)).join('')
  m += pearl(p, sx, y - 0.6, lvl === 5 ? 3 : 2.4, W.fine * 1.2)
  return m
}

/**
 * The great wave in body units (r = 1 round the droplet's centre): it rises
 * from behind the lower back, arches up the back of the head and curls over
 * the top, the lip hooking back in over the droplet's own curl — the Tide
 * creature sits in the barrel of its wave.
 */
const HOOD: readonly Node[] = [
  [-1.07, 1.29], [-1.6, 0.4], [-1.69, -0.76], [-1.33, -1.82], [-0.62, -2.44], [0.18, -2.49], [0.71, -2.18],
  [0.8, -1.73], [0.49, -1.64, 0], [0.36, -1.96, 0], [-0.09, -2.04], [-0.8, -1.64], [-1.16, -0.76], [-1.07, 0.31], [-0.71, 1.2]
]
/**
 * The champion's aura (the legend's is the same wave, taller and doubled): a
 * filled, cel-shaded breaking wave behind the body with a lip of white foam
 * along its crest. `k` scales it about the body centre.
 */
const wave = (p: Pen, cx: number, cy: number, r: number, k = 1, t: Tone = WAVE, dir: 1 | -1 = 1): string => {
  const to = (u: number, v: number): Pt => [cx + dir * u * r * k, cy + v * r * k]
  const d = smoothD(HOOD.map((n) => [...to(n[0], n[1]), ...(n.length > 2 ? [n[2]!] : [])] as unknown as Node))
  const q = (u: number, v: number): string => { const [a, b] = to(u, v); return pt(a, b) }
  const foam = `M${q(-1.36, -1.6)} Q${q(-0.9, -2.28)} ${q(-0.1, -2.36)} Q${q(0.56, -2.3)} ${q(0.7, -1.9)}`
  const streak = `M${q(-1.36, 0.6)} Q${q(-1.52, -0.4)} ${q(-1.3, -1.2)}`
  return cel(p, d, t, {
    c: to(-0.8, -1), shade: r * k * 0.16, deep: r * k * 0.05, lightK: 0.7, lightOff: r * k * 0.08, w: W.out,
    inner: `<path d="${foam}" fill="none" stroke="${FOAM}" stroke-width="${f(r * k * 0.13)}" stroke-linecap="round"/>` +
      `<path d="${streak}" fill="none" stroke="${t.light ?? t.base}" stroke-width="${f(r * k * 0.07)}" stroke-linecap="round"/>`
  })
}

const eyes = (p: Pen, x: number, y: number, s: number, mood: 'cute' | 'bold' | 'fierce' | 'regal', mouth: 'smile' | 'cat' | 'grin' | 'smirk' | 'fang' | 'fangs', blush = true): string =>
  face(p, { x, y, s, eye: 'round', mood, mouth, iris: IRIS, ew: 6, eh: 7, gap: 8.8, blush: blush ? BLUSH : false, mouthFill: MOUTH_IN })

const bubbles = (list: readonly (readonly [number, number, number])[]): string =>
  list.map(([x, y, r]) => bubble(x, y, r, '#d4f4ff')).join('')

export const TIDE: Lineage = {
  family: 'tide',
  quality: 'reference',
  concept: 'A glossy water droplet that grows webbed fins and carries a pearl of healing water — the healer that keeps the line alive.',
  core: 'A glossy ocean-blue droplet — round belly, its tip rising and curling back over its head like a breaking wave — with a turquoise glow behind the face.',
  eyes: 'The sweetest eyes in the roster: huge and round, deep-blue iris, two big catch-lights, pink cheeks; they stay kind even at stage 5.',
  signature: 'Webbed fins with round scalloped lobes: none (1) → a crest fin on the back of the head + two small side fins (2) → bigger frilled fins (3) → long flowing fins, a scallop tiara, a great breaking wave arching over it (4) → great leviathan fins, a taller tiara, the wave doubled into a whirlpool arch (5).',
  palette: P,
  stages: [
    {
      name: 'Dropling',
      blurb: 'A tiny, chubby, glossy ocean-blue water droplet with a round belly, its pointed tip curling back over its head like a little breaking wave, a turquoise glow behind its face. Huge sparkling round eyes with deep-blue irises, pink cheeks, a sweet :3 smile. Two bubbles float beside it.',
      draw: (uid) => {
        const p = pen(uid)
        return p.done(
          body(p, 50, 66, 17.5),
          eyes(p, 52.5, 65, 0.88, 'cute', 'cat'),
          gloss(40, 57, 4.2, 2.2, -40),
          bubbles([[77, 52, 3.2], [81, 62, 1.9], [23, 78, 1.6]])
        )
      }
    },
    {
      name: 'Ripplefin',
      blurb: 'The same water droplet, bigger, and its signature has grown in: a soft webbed turquoise crest fin with three round scalloped lobes on the back of its head, under the wave curl, and two small webbed side fins. Bright round eyes under a first bold brow, a happy toothy grin, bubbles rising round it.',
      draw: (uid) => {
        const p = pen(uid)
        return p.done(
          crestFin(p, 50, 64, 19.5, 8, 3),
          sideFins(p, 50, 64, 19.5, 7.5, 2, 2),
          body(p, 50, 64, 19.5),
          eyes(p, 53, 63, 0.96, 'bold', 'grin'),
          gloss(38.5, 55, 4.6, 2.4, -40),
          bubbles([[81, 46, 3.4], [86, 57, 2], [16, 44, 2]])
        )
      }
    },
    {
      name: 'Tidemender',
      blurb: 'The warrior healer: the same droplet with bigger frilled webbed fins, and the healer has arrived — an open pink scallop clam floating on its facing side, holding a big pearl that glows mint-green, with mint heal crosses and bubbles rising from it. Determined round eyes under firm brows, pink cheeks, a warm smile.',
      draw: (uid) => {
        const p = pen(uid)
        return p.done(
          crestFin(p, 45, 62, 21, 11, 4),
          sideFins(p, 45, 62, 21, 11, 3, 4),
          body(p, 45, 62, 21),
          eyes(p, 48, 60.5, 1.02, 'bold', 'smile'),
          gloss(32.5, 52, 5, 2.6, -40),
          clam(p, 82, 74, 0.95, 3),
          heal(84, 54, 3.2), heal(92, 62, 2.2),
          bubbles([[76, 44, 2.4], [90, 44, 1.6]])
        )
      }
    },
    {
      name: 'Pearl Regent',
      blurb: 'The champion: the same finned droplet, crowned — a gold band over its brow set with pearls and a pink scallop shell rising at the front — and a great breaking wave rising behind its back and curling over its head, a lip of white foam along the crest. Long flowing webbed fins; a bigger clam set with a gold pearl holds its mint-glowing pearl under heal crosses. Regal half-lidded eyes, pink cheeks, a gentle smirk.',
      draw: (uid) => {
        const p = pen(uid)
        return p.done(
          wave(p, 47, 62, 22.5, 0.9),
          crestFin(p, 46, 61, 22.5, 13, 4),
          sideFins(p, 46, 61, 22.5, 15, 3, 9),
          body(p, 46, 61, 22.5),
          tiara(p, 44.2, 37.6, 26, 4),
          eyes(p, 49, 60, 1.06, 'regal', 'smirk'),
          gloss(33, 51, 5.2, 2.7, -40),
          clam(p, 83, 75, 1.05, 4),
          heal(85, 55, 3.4), heal(93, 64, 2.3)
        )
      }
    },
    {
      name: 'Tidal Leviathan',
      blurb: 'The legend: the biggest droplet of the line, a gentle sea-leviathan in a whirlpool of two great breaking waves — a bright wave rising behind its back and a deeper blue one rising on its facing side, their foam-capped crests curling toward each other over its head. Great flowing webbed leviathan fins, a tall scallop-shell tiara on a gold band with a big pearl and two side shells, and a great clam set with three gold pearls round its large mint-glowing pearl, mint heal crosses rising. Fierce but kind round eyes, pink cheeks, a big open grin.',
      draw: (uid) => {
        const p = pen(uid)
        return p.done(
          wave(p, 58, 66, 24, 0.72, WAVE_BACK, -1),
          wave(p, 47, 62, 24, 0.98),
          crestFin(p, 47, 61, 24, 15, 5),
          sideFins(p, 47, 61, 24, 18, 4, 13),
          body(p, 47, 61, 24),
          tiara(p, 45, 36.2, 28, 5),
          eyes(p, 50, 60, 1.1, 'fierce', 'grin'),
          gloss(33.5, 50, 5.5, 2.9, -40),
          clam(p, 84, 76, 1.15, 5),
          heal(87, 54, 3.6), heal(95, 63, 2.4)
        )
      }
    }
  ]
}
