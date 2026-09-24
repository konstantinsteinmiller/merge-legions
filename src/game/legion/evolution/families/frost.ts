/**
 * ─── Frost — the crystal warden (REFERENCE LINE) ────────────────────────────
 *
 * One creature from snow-gem to ice sovereign: a cut-gem body (flat crown,
 * pointed base — it hovers on its point) with its face on a deep-blue front
 * facet, the "window" into the ice. The signature is the ICE CREST: crystal
 * shards growing from the crown edge (none → 3 → 5 → 5 set in a silver
 * circlet → 7 in a tall crown). The controller role arrives at stage 3 as a
 * snowflake scepter gripped by a floating crystal hand, plus an icicle mantle;
 * stage 4 adds the circlet and a frost halo, stage 5 spreads icicle wings.
 *
 * Eyes: glowing ice-cyan lenses with a white-hot core, no pupils — wide and
 * round at 1, cold and lidded by 5.
 *
 * See docs/evolution-bible.md §Frost. PURE.
 */
import {
  SILVER, W, crown, facetGem, face, gem, gloss, inkLine, mirror, orb, pen, ring, shard, snowflake, sparkle,
  type FacetTone, type Pen, type Pt, type Tone
} from '../kit'
import { PALETTE } from '../palette'
import type { Lineage } from '../types'

const P = PALETTE.frost

/** The gem body's four facet values. */
const ICE: FacetTone = { hi: '#ffffff', light: P.light, base: P.base, shade: P.shade }
/** The face facet is the deep window into the ice — so the glowing eyes pop. */
const TABLE = '#62b0ea'
/** Crest / mantle / wing shards. */
const SHARD: Tone = { light: '#ffffff', base: '#c4ebff', shade: '#6fb0ea' }
const SHARD_DEEP: Tone = { light: '#dff4ff', base: '#8fd3ff', shade: '#4a8fd8' }
const MOUTH = '#123a70'
const GLOW = '#9ff4ff'
const SAPPHIRE = P.accent

/** The cut-gem outline in unit coords (flat crown, girdle, pavilion point) and its face facet. */
const GEM_OUT: readonly Pt[] = [[-0.62, -0.84], [0.62, -0.84], [1, -0.2], [0.64, 0.52], [0, 1], [-0.64, 0.52], [-1, -0.2]]
const GEM_IN: readonly Pt[] = [[-0.4, -0.6], [0.46, -0.6], [0.74, -0.16], [0.48, 0.3], [0.04, 0.6], [-0.42, 0.3], [-0.7, -0.16]]

/** The gem body — the same cut at every stage, only bigger. */
const body = (cx: number, cy: number, rx: number, ry: number): string =>
  facetGem(cx, cy, rx, ry, ICE, { outer: GEM_OUT, inner: GEM_IN, tableFill: TABLE }).markup

/** The ice crest: shards fanned up from the crown edge (drawn BEHIND the body). */
const crest = (cx: number, top: number, list: readonly (readonly [dx: number, len: number, w: number, deg: number])[], t: Tone = SHARD): string =>
  list.map(([dx, len, w, deg]) => shard(cx + dx, top + 5, len + 5, w, deg, t)).join('')

/** A floating crystal hand: a small faceted gem, point down. */
const hand = (x: number, y: number, r: number): string =>
  facetGem(x, y, r, r * 1.1, ICE, { n: 5, rot: 90, table: 0.5, tableFill: P.light, w: W.part }).markup

/**
 * The controller's snowflake scepter, floating on the facing side and gripped
 * by a crystal hand: an ice shaft, a snowflake head round an orb / gem, a
 * shard tip. Level 3 → 5 adds silver bands, a sapphire, a bigger head.
 */
const scepter = (p: Pen, x: number, top: number, len: number, lvl: 3 | 4 | 5): string => {
  const head = lvl === 5 ? 8.4 : lvl === 4 ? 7.2 : 6.2
  let m = inkLine(`M${x} ${top + head * 0.6} L${x} ${top + len}`, '#dff4ff', 2.4)
  m += shard(x, top + len - 1, 5, 3.4, 90, SHARD)
  if (lvl >= 4) m += inkLine(`M${x - 2.4} ${top + len * 0.3} h4.8 M${x - 2.4} ${top + len * 0.8} h4.8`, SILVER.base, 1.4, W.fine)
  m += snowflake(x, top, head, '#ffffff', lvl === 5 ? 2 : 1.7)
  m += lvl >= 4 ? gem(x, top, lvl === 5 ? 3.1 : 2.6, SAPPHIRE) : orb(p, x, top, 2.5, SHARD, W.fine * 1.2)
  m += hand(x - 0.5, top + len * 0.52, lvl === 5 ? 6.6 : lvl === 4 ? 6 : 5.4)
  return m
}

/** The frost halo of the champion and legend: a pale ice ring behind the head set with shard points. */
const halo = (cx: number, cy: number, r: number, n: number): string => {
  let m = ring(cx, cy, r, r, '#e6f7ff', 3)
  for (let i = 0; i < n; i++) {
    const a = -90 + (i * 360) / n
    const x = cx + Math.cos((a * Math.PI) / 180) * r
    const y = cy + Math.sin((a * Math.PI) / 180) * r
    m += shard(x, y, 7, 4.6, a, SHARD)
  }
  return m
}

/** Icicles jutting from the girdle corners like a mantle (symmetric). */
const mantle = (cx: number, cy: number, rx: number, ry: number, list: readonly (readonly [len: number, w: number, deg: number, dy: number])[]): string => {
  const x = cx - rx * 0.9
  const y = cy - ry * 0.2
  const one = list.map(([len, w, deg, dy]) => shard(x + 3, y + dy, len, w, deg, SHARD_DEEP)).join('')
  return one + mirror(one, cx)
}

const snow = (list: readonly (readonly [number, number, number])[]): string =>
  list.map(([x, y, r]) => (r >= 2.5 ? snowflake(x, y, r, '#ffffff', 1) : sparkle(x, y, r + 0.6, '#eafaff'))).join('')

export const FROST: Lineage = {
  family: 'frost',
  quality: 'reference',
  concept: 'A living cut gem of ice that grows a crest of crystal shards and takes up a snowflake scepter — the controller that freezes the line.',
  core: 'A cut-gem body — flat crown, wide girdle, pointed base it hovers on — in faceted ice planes (white top-left → cyan → blue lower right) round a deep-blue front facet that holds the face.',
  eyes: 'Glowing ice-cyan lenses with a white-hot core on the deep-blue face facet, no pupils; wide and round at 1, cold and lidded by 5. A small mouth.',
  signature: 'The ice crest: bare crown (1) → 3 crystal shards (2) → 5 shards (3) → 5 shards set in a silver circlet with a sapphire (4) → a tall 7-shard crown (5).',
  palette: P,
  stages: [
    {
      name: 'Frostling',
      blurb: 'A tiny living gem of ice: a chubby cut-gem body with a flat top and a pointed base it hovers on, made of clean faceted planes — white on the upper left, pale cyan, blue on the lower right — round a deep-blue front facet. On that facet, huge round glowing ice-cyan eyes with white-hot cores, frost-pink cheeks and a small round "o" mouth. Two little snowflakes drift beside it.',
      draw: (uid) => {
        const p = pen(uid)
        return p.done(
          body(50, 60, 21, 23),
          face(p, { x: 51.5, y: 56, s: 0.92, eye: 'glow', mood: 'cute', mouth: 'o', glow: GLOW, ew: 5.6, eh: 6.4, mouthFill: MOUTH, blush: '#ffc4d8', mouthY: 10 }),
          gloss(38, 46.5, 4.6, 2.2, -12),
          snow([[21, 44, 3.2], [81, 40, 2.6], [78, 78, 1.2], [24, 76, 1]])
        )
      }
    },
    {
      name: 'Shardling',
      blurb: 'The same ice gem, bigger, and its signature has grown in: a crest of three crystal shards rising from the flat top, the middle one tallest. The same glowing ice-cyan eyes, now under a bold brow, and a confident smirk. Snowflakes drift round it.',
      draw: (uid) => {
        const p = pen(uid)
        return p.done(
          crest(50, 58 - 0.84 * 25, [[-9, 10, 6.5, -118], [9, 11, 6.5, -64], [0, 15, 8, -90]]),
          body(50, 58, 23, 25),
          face(p, { x: 52, y: 53.5, s: 1, eye: 'glow', mood: 'bold', mouth: 'smirk', glow: GLOW, mouthFill: MOUTH, blush: '#ffc4d8' }),
          gloss(36.5, 43, 5, 2.4, -12),
          snow([[16, 40, 3.2], [85, 34, 2.8], [84, 80, 1.2], [18, 78, 1]])
        )
      }
    },
    {
      name: 'Rime Warden',
      blurb: 'The warrior: a bigger ice gem whose crest is now five shards, with icicles jutting from its sides like a mantle. The controller arrives: a floating crystal hand grips an ice scepter topped with a big snowflake round a small ice orb, held up on its facing side. Glowing eyes narrowed under hard brows, a cold smirk.',
      draw: (uid) => {
        const p = pen(uid)
        const top = 56 - 0.84 * 27
        return p.done(
          crest(50, top, [[-14, 8, 6, -138], [14, 8, 6, -42], [-7, 13, 7, -112], [7, 13, 7, -68], [0, 18, 8.5, -90]]),
          mantle(50, 56, 25, 27, [[13, 6.5, 168, 0], [11, 5.5, 146, -4]]),
          body(50, 56, 25, 27),
          face(p, { x: 52, y: 51, s: 1.08, eye: 'glow', mood: 'fierce', mouth: 'smirk', glow: GLOW, mouthFill: MOUTH }),
          gloss(35, 40, 5.4, 2.6, -12),
          scepter(p, 85, 34, 52, 3),
          snow([[12, 36, 2.8], [14, 84, 1.2], [58, 96, 1]])
        )
      }
    },
    {
      name: 'Glacier Regent',
      blurb: 'The champion: the same ice gem wearing its crest as a crown — five crystal shards rising from a silver circlet set with a sapphire — framed by a pale frost halo ringed with shard points. A longer icicle mantle; its scepter is now silver-banded with a sapphire in the snowflake. Cool half-lidded glowing eyes, a knowing smirk.',
      draw: (uid) => {
        const p = pen(uid)
        const top = 55 - 0.84 * 28.5
        return p.done(
          halo(50, 44, 30, 8),
          crest(50, top - 3, [[-14, 10, 6.5, -134], [14, 10, 6.5, -46], [-7, 15, 7.5, -110], [7, 15, 7.5, -70], [0, 21, 9, -90]]),
          mantle(50, 55, 26.5, 28.5, [[16, 7, 170, 0], [13, 6, 148, -4], [9, 5, 192, 4]]),
          body(50, 55, 26.5, 28.5),
          crown(50, top + 4, 30, 3, { style: 'circlet', metal: SILVER, gem: SAPPHIRE, band: 4.6 }),
          face(p, { x: 52, y: 51, s: 1.1, eye: 'glow', mood: 'regal', mouth: 'smirk', glow: GLOW, mouthFill: MOUTH }),
          gloss(34, 41, 5.4, 2.6, -12),
          scepter(p, 87, 30, 58, 4),
          snow([[10, 88, 1.3], [60, 97, 1.1]])
        )
      }
    },
    {
      name: 'Everwinter Sovereign',
      blurb: 'The legend: the biggest ice gem of the line, crowned with a tall seven-shard crystal crown on its silver circlet and sapphire, great wings of long icicles fanning from behind its shoulders, a frost halo of shard points behind its head. Its scepter is taller, with a large snowflake head round a sapphire. Fierce glowing eyes, bared icy fangs.',
      draw: (uid) => {
        const p = pen(uid)
        const top = 54 - 0.84 * 30
        const wing = [[30, 8.5, 194, -2], [25, 7.5, 216, -6], [19, 6.5, 238, -10], [15, 5.5, 172, 3]] as const
        const wings = wing.map(([len, w, deg, dy]) => shard(29, 46 + dy, len, w, deg, SHARD)).join('')
        return p.done(
          halo(50, 36, 30, 10),
          wings, mirror(wings),
          crest(50, top - 4, [[-18, 9, 6, -146], [18, 9, 6, -34], [-12, 14, 7, -124], [12, 14, 7, -56], [-6, 19, 8, -104], [6, 19, 8, -76], [0, 25, 9.5, -90]]),
          mantle(50, 54, 28, 30, [[16, 7, 172, 0], [12, 6, 150, -4], [10, 5, 194, 5]]),
          body(50, 54, 28, 30),
          crown(50, top + 4, 34, 3, { style: 'circlet', metal: SILVER, gem: SAPPHIRE, band: 5 }),
          face(p, { x: 52, y: 49, s: 1.14, eye: 'glow', mood: 'fierce', mouth: 'fangs', mw: 0.9, glow: GLOW, mouthFill: MOUTH, teeth: '#eafaff' }),
          gloss(33, 38, 5.6, 2.7, -12),
          scepter(p, 88, 26, 64, 5),
          snow([[8, 92, 1.3], [62, 97, 1.1]])
        )
      }
    }
  ]
}
