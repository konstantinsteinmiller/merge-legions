/**
 * ─── Reference drawings for the Merge Legions icon, status and decal sets ───
 *
 * The art bench (`/#/art-sheets`) lays every panel of a set on the magenta
 * lattice from a DRAWING, and the painting registers against exactly that
 * drawing (art-generation-pipeline: "the reference is the only thing that
 * carries a design between generations"). Where the game already draws the
 * subject as an SVG component (LeagueEmblem, FamilyGlyph, FeatureGlyph) the
 * bench mounts that component. The icons below live INLINE in component
 * templates instead (the HUD heart, the recap's sword and star, the result
 * banner's crown …), so their geometry is copied here VERBATIM from the
 * component named on each entry, with every colour the component's CSS gives
 * it written inline — the bench serialises the SVG to an image, where no
 * stylesheet survives. `tests/art/legionIconArt.test.ts` pins every copy to its
 * source file, so a redrawn icon cannot silently keep an old reference.
 *
 * The status overlays and ground decals are drawn by the game in CSS
 * (gradients, borders, clip-paths), which has no SVG to copy: those entries
 * are procedural painters written for the bench, drawn to the CSS look (same
 * colours, same proportions of the box the game gives them). They are the
 * design brief the painter follows; the CSS stays the in-game fallback.
 *
 * PURE: strings only — no Vue, no DOM. Read by the bench and by Node tests.
 */
import type { ArtKey } from '@/game/artCatalogue'

export interface IconArt {
  /** The SVG viewBox the geometry is written in. */
  viewBox: string
  /** Inner SVG markup (defs included), every colour inline. */
  body: string
  /** Where the drawing comes from — the component it is copied from, or the
   *  CSS class it is painted to look like. */
  source: string
}

/** The heart every Legions heart is drawn from (LegionHud `HEART`). */
export const HEART_D = 'M12 21 C12 21 3 14.6 3 8.6 C3 5.6 5.3 3.5 8 3.5 C9.8 3.5 11.2 4.5 12 5.9 C12.8 4.5 14.2 3.5 16 3.5 C18.7 3.5 21 5.6 21 8.6 C21 14.6 12 21 12 21 Z'

// ─── Icons copied from the components ───────────────────────────────────────

const ICONS: Partial<Record<ArtKey, IconArt>> = {
  'icon-heart': {
    source: 'src/components/legion/LegionHud.vue',
    viewBox: '0 0 24 24',
    body: `<path d="${HEART_D}" fill="#ff3d5e" stroke="#5a0616" stroke-width="1.6"/>`
      + '<path d="M7 6.5 C5.8 7 5.2 8 5.3 9.4" fill="none" stroke="rgba(255,255,255,0.8)" stroke-width="1.6" stroke-linecap="round"/>'
  },
  'icon-heart-broken': {
    source: 'src/components/legion/meta/SecondChanceOffer.vue',
    viewBox: '0 0 48 44',
    body: '<defs><linearGradient id="hb-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ff7a8a"/><stop offset="100%" stop-color="#c8102e"/></linearGradient></defs>'
      + '<path d="M24 41 C10 31 3 23 3 14 A10.5 10.5 0 0 1 24 9 A10.5 10.5 0 0 1 45 14 C45 23 38 31 24 41 Z" fill="url(#hb-fill)" stroke="#3a0610" stroke-width="2.4" stroke-linejoin="round"/>'
      + '<path d="M24 10 L20 18 L27 24 L21 32 L24 40" fill="none" stroke="#3a0610" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>'
  },
  'icon-sword': {
    source: 'src/components/legion/RecapCard.vue',
    viewBox: '0 0 24 24',
    body: '<path d="M3 3 L6.5 3 L17 13.5 L13.5 17 L3 6.5 Z" fill="#f4f7ff" stroke="#0f1a30" stroke-width="1.6" stroke-linejoin="round"/>'
      + '<path d="M12 18.5 L18.5 12 L20 13.5 L13.5 20 Z" fill="#ffcf2e" stroke="#0f1a30" stroke-width="1.4" stroke-linejoin="round"/>'
      + '<path d="M16.2 17.2 L19.5 20.5" stroke="#0f1a30" stroke-width="3.2" stroke-linecap="round"/>'
      + '<path d="M16.2 17.2 L19.5 20.5" stroke="#b8742a" stroke-width="1.6" stroke-linecap="round"/>'
  },
  'icon-shield': {
    source: 'src/components/legion/RecapCard.vue',
    viewBox: '0 0 24 24',
    body: '<path d="M12 2.5 L20 5.5 V11.5 C20 16.5 16.5 20 12 21.5 C7.5 20 4 16.5 4 11.5 V5.5 Z" fill="#6fc3ff" stroke="#0c3f6a" stroke-width="1.8" stroke-linejoin="round"/>'
      + '<path d="M12 5.5 V18.5" stroke="rgba(255,255,255,0.7)" stroke-width="1.6"/>'
  },
  'icon-heal': {
    source: 'src/components/legion/RecapCard.vue',
    viewBox: '0 0 24 24',
    body: '<path d="M9 3 H15 V9 H21 V15 H15 V21 H9 V15 H3 V9 H9 Z" fill="#6dff9c" stroke="#0c5a2a" stroke-width="1.8" stroke-linejoin="round"/>'
  },
  'icon-star': {
    source: 'src/components/legion/RecapCard.vue',
    viewBox: '0 0 24 24',
    body: '<path d="M12 2 L14.6 9.1 L22 9.4 L16.2 14 L18.2 21.3 L12 17.1 L5.8 21.3 L7.8 14 L2 9.4 L9.4 9.1 Z" fill="#ffd23a" stroke="#6a3a00" stroke-width="1.6" stroke-linejoin="round"/>'
  },
  'icon-skull': {
    source: 'src/components/legion/FightButton.vue',
    viewBox: '0 0 32 32',
    body: '<path d="M16 3 C8 3 4 8.5 4 14 C4 18 6 20.5 8.5 21.5 L8.5 26 L23.5 26 L23.5 21.5 C26 20.5 28 18 28 14 C28 8.5 24 3 16 3 Z" fill="#f4f7ff" stroke="#1a0610" stroke-width="2.4" stroke-linejoin="round"/>'
      + '<ellipse cx="11" cy="14.5" rx="3.6" ry="4" fill="#1a0610"/>'
      + '<ellipse cx="21" cy="14.5" rx="3.6" ry="4" fill="#1a0610"/>'
      + '<circle cx="11.4" cy="15" r="1.4" fill="#ff3a4a"/>'
      + '<circle cx="20.6" cy="15" r="1.4" fill="#ff3a4a"/>'
      + '<path d="M13 26 V22.5 M16 26 V22.5 M19 26 V22.5" stroke="#1a0610" stroke-width="2"/>'
  },
  'icon-padlock': {
    source: 'src/components/legion/meta/LegionCodexModal.vue',
    viewBox: '0 0 24 24',
    // The codex draws it in `currentColor` (the row's pale text); a steel lock here.
    body: '<path d="M7 10V7a5 5 0 0 1 10 0v3h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h1Zm2 0h6V7a3 3 0 0 0-6 0v3Z" fill="#cfd8e3" stroke="#0f1a30" stroke-width="1.1" stroke-linejoin="round"/>'
      // The keyhole is the one addition to the codex's glyph (it has none).
      + '<circle cx="12" cy="15" r="1.7" fill="#0f1a30"/><line x1="12" y1="15.5" x2="12" y2="18" stroke="#0f1a30" stroke-width="1.4" stroke-linecap="round"/>'
  },
  'icon-crown': {
    source: 'src/components/legion/meta/RunEndModal.vue',
    // The component's box is 0 0 120 96, but its side pearls (r 5 at x 4 /
    // 116) and their ink overhang it — padded so the reference is whole.
    viewBox: '-4 -2 128 96',
    body: '<defs><linearGradient id="ic-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fff6b0"/><stop offset="45%" stop-color="#ffd23a"/><stop offset="100%" stop-color="#b8740a"/></linearGradient></defs>'
      + '<path d="M10 78 L4 22 L34 48 L60 8 L86 48 L116 22 L110 78 Z" fill="url(#ic-gold)" stroke="#3a2404" stroke-width="4" stroke-linejoin="round"/>'
      + '<rect x="10" y="76" width="100" height="14" rx="4" fill="url(#ic-gold)" stroke="#3a2404" stroke-width="4"/>'
      + '<circle cx="60" cy="58" r="8" fill="#ff3d5a" stroke="#3a2404" stroke-width="3"/>'
      + '<circle cx="32" cy="64" r="5.5" fill="#3fd8c0" stroke="#3a2404" stroke-width="2.5"/>'
      + '<circle cx="88" cy="64" r="5.5" fill="#8fd3ff" stroke="#3a2404" stroke-width="2.5"/>'
      + '<circle cx="4" cy="22" r="5" fill="#fff6b0" stroke="#3a2404" stroke-width="2.5"/>'
      + '<circle cx="60" cy="8" r="6" fill="#fff6b0" stroke="#3a2404" stroke-width="2.5"/>'
      + '<circle cx="116" cy="22" r="5" fill="#fff6b0" stroke="#3a2404" stroke-width="2.5"/>'
      + '<path d="M20 30 L26 70" stroke="#fff" stroke-width="3" opacity="0.45" stroke-linecap="round"/>'
  },
  'icon-crossed-swords': {
    source: 'src/components/legion/arena/ResultBanner.vue',
    viewBox: '0 0 56 56',
    body: '<g stroke="#10182a" stroke-width="2.5" stroke-linejoin="round">'
      + '<path d="M8 6 L30 30 L26 34 L4 10 V6 Z" fill="#dce8f5"/>'
      + '<path d="M48 6 L26 30 L30 34 L52 10 V6 Z" fill="#b8c8dc"/>'
      + '<path d="M24 32 L32 40 M18 38 L26 46" stroke="#8a6a3a" stroke-width="5" stroke-linecap="round"/>'
      + '<path d="M32 32 L24 40 M38 38 L30 46" stroke="#8a6a3a" stroke-width="5" stroke-linecap="round"/>'
      + '</g>'
  },
  'icon-shield-cracked': {
    source: 'src/components/legion/arena/ResultBanner.vue',
    viewBox: '0 0 48 56',
    body: '<path d="M24 3 L6 9 V26 C6 38 14 47 24 53 L22 40 L27 30 L21 20 L25 11 Z" fill="#6a1a22" stroke="#1a0206" stroke-width="2.5" stroke-linejoin="round"/>'
      + '<path d="M24 8 L10 13 V26 C10 35 15 42 22 47" fill="none" stroke="#b8414e" stroke-width="2" stroke-linecap="round"/>'
      + '<path d="M24 3 L42 9 V26 C42 38 34 47 24 53 L22 40 L27 30 L21 20 L25 11 Z" fill="#541019" stroke="#1a0206" stroke-width="2.5" stroke-linejoin="round"/>'
  },
  'icon-banner-broken': {
    source: 'src/components/legion/meta/RunEndModal.vue',
    viewBox: '0 0 120 120',
    body: '<defs><linearGradient id="ib-cloth" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#b3202f"/><stop offset="100%" stop-color="#5a0a14"/></linearGradient></defs>'
      + '<path d="M18 10 L96 10" stroke="#5c4a38" stroke-width="7" stroke-linecap="round"/>'
      + '<path d="M96 10 L112 22" stroke="#5c4a38" stroke-width="7" stroke-linecap="round"/>'
      + '<circle cx="18" cy="10" r="6" fill="#c8a97e" stroke="#2b1405" stroke-width="2"/>'
      + '<path d="M26 13 H58 L55 70 L48 62 L42 80 L36 66 L28 76 Z" fill="url(#ib-cloth)" stroke="#2b0508" stroke-width="3" stroke-linejoin="round"/>'
      + '<path d="M62 13 H92 L96 58 L86 50 L80 72 L72 56 L66 92 Z" fill="url(#ib-cloth)" stroke="#2b0508" stroke-width="3" stroke-linejoin="round"/>'
      + '<path d="M42 26 L50 30 C50 42 47 48 42 52 C37 48 34 42 34 30 Z" fill="#d8b04a" stroke="#2b0508" stroke-width="2"/>'
      + '<path d="M42 27 L40 36 L44 41 L41 51" fill="none" stroke="#2b0508" stroke-width="2" stroke-linecap="round"/>'
  },
  // The stun star is SVG in the game too (ArenaUnit `.au-stun`); one star of the three.
  'status-stun': {
    source: 'src/components/legion/arena/ArenaUnit.vue',
    viewBox: '-10 -10 20 20',
    body: '<path d="M0 -8 L2.4 -2.4 L8 -2.4 L3.6 1.2 L5.2 7 L0 3.6 L-5.2 7 L-3.6 1.2 L-8 -2.4 L-2.4 -2.4 Z" fill="#ffe86a" stroke="#6a4a00" stroke-width="1.2"/>'
  }
}

// ─── Procedural painters for what the game draws in CSS ─────────────────────

/** N points on an ellipse, jittered by a fixed pattern (deterministic). */
const ring = (n: number, cx: number, cy: number, rx: number, ry: number, jitter: readonly number[], phase = 0): [number, number][] =>
  Array.from({ length: n }, (_, i) => {
    const a = phase + (i / n) * Math.PI * 2
    const j = jitter[i % jitter.length] ?? 1
    return [cx + Math.cos(a) * rx * j, cy + Math.sin(a) * ry * j]
  })

const f1 = (v: number): string => (Math.round(v * 10) / 10).toString()
const pts = (p: [number, number][]): string => p.map(([x, y]) => `${f1(x)},${f1(y)}`).join(' ')

/** One ice shard: a long faceted crystal pointing outward from (x, y). */
const shard = (x: number, y: number, ang: number, len: number, wid: number): string => {
  const cx = Math.cos(ang), sx = Math.sin(ang)
  const nx = -sx, ny = cx
  const tip: [number, number] = [x + cx * len, y + sx * len]
  const a: [number, number] = [x + nx * wid, y + ny * wid]
  const b: [number, number] = [x - nx * wid, y - ny * wid]
  const mid: [number, number] = [x + cx * len * 0.55 + nx * wid * 0.9, y + sx * len * 0.55 + ny * wid * 0.9]
  const mid2: [number, number] = [x + cx * len * 0.55 - nx * wid * 0.9, y + sx * len * 0.55 - ny * wid * 0.9]
  return `<polygon points="${pts([a, mid, tip, mid2, b])}" fill="url(#ice-g)" stroke="#1f5a8a" stroke-width="1.6" stroke-linejoin="round"/>`
    + `<polyline points="${pts([[x, y], tip])}" fill="none" stroke="rgba(255,255,255,0.75)" stroke-width="1"/>`
}

const PAINTERS: Partial<Record<ArtKey, IconArt>> = {
  // `.au-flame`: a tongue of flame licking up from the feet — white-hot core,
  // yellow, orange, fading red rim (three of them flicker per burning unit).
  'status-flame': {
    source: 'CSS .au-flame (ArenaUnit.vue)',
    viewBox: '0 0 100 100',
    body: '<defs><radialGradient id="fl-g" cx="50%" cy="78%" r="70%"><stop offset="0" stop-color="#fff6c0"/><stop offset="0.25" stop-color="#ffcf3a"/><stop offset="0.6" stop-color="#ff7a1f"/><stop offset="1" stop-color="#d43a00"/></radialGradient></defs>'
      + '<path d="M50 6 C58 24 76 34 76 60 C76 80 64 94 50 94 C36 94 24 80 24 62 C24 46 34 40 38 26 C42 36 44 42 46 48 C50 36 52 22 50 6 Z" fill="url(#fl-g)" stroke="#8a2a05" stroke-width="3.5" stroke-linejoin="round"/>'
      + '<path d="M50 44 C54 54 62 60 62 72 C62 82 57 88 50 88 C43 88 38 82 38 73 C38 64 46 58 50 44 Z" fill="#fff3a8" opacity="0.9"/>'
  },
  // `.au-bubble`: a sickly poison bubble rising.
  'status-bubble': {
    source: 'CSS .au-bubble (ArenaUnit.vue)',
    viewBox: '0 0 100 100',
    body: '<defs><radialGradient id="bb-g" cx="35%" cy="35%" r="70%"><stop offset="0" stop-color="#e6ffb4"/><stop offset="0.55" stop-color="#8fe034"/><stop offset="1" stop-color="#3f8a10"/></radialGradient></defs>'
      + '<circle cx="50" cy="52" r="36" fill="url(#bb-g)" stroke="#2a5a06" stroke-width="3.5"/>'
      + '<path d="M30 40 C33 31 40 26 48 25" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round"/>'
      + '<circle cx="64" cy="66" r="4" fill="#e6ffb4" opacity="0.8"/>'
  },
  // `.au-ice`: the frozen unit. The CSS is a translucent block the unit shows
  // through; a painting cannot carry that translucency over a chroma key, so the
  // brief is a FRAME of crystals around an empty middle (the unit shows in it).
  'status-ice': {
    source: 'CSS .au-ice (ArenaUnit.vue) — redrawn as a crystal frame with an empty centre',
    viewBox: '0 0 100 100',
    body: '<defs><linearGradient id="ice-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4fcff"/><stop offset="0.5" stop-color="#a8dcff"/><stop offset="1" stop-color="#5aa8e6"/></linearGradient></defs>'
      + `<ellipse cx="50" cy="52" rx="36" ry="40" fill="none" stroke="#bfe6ff" stroke-width="5" opacity="0.9"/>`
      + `<ellipse cx="50" cy="52" rx="36" ry="40" fill="none" stroke="#1f5a8a" stroke-width="1.5"/>`
      + ring(12, 50, 52, 36, 40, [1, 0.96, 1.03, 0.98], -Math.PI / 2)
        .map(([x, y], i) => shard(x, y, Math.atan2(y - 52, x - 50) + (i % 2 ? 0.25 : -0.2), 11 + (i % 3) * 4, 4.5))
        .join('')
  },
  // `.au-shield`: a shimmering bubble — a bright rim, two white glints, an
  // EMPTY middle (the CSS tints it faintly; on a reference any tint over the
  // magenta reads as a pink disc, so the reference leaves it out).
  'status-shield': {
    source: 'CSS .au-shield (ArenaUnit.vue)',
    viewBox: '0 0 100 100',
    body: '<circle cx="50" cy="50" r="42" fill="none" stroke="#d7f0ff" stroke-width="6"/>'
      + '<circle cx="50" cy="50" r="42" fill="none" stroke="#2a78c0" stroke-width="1.6"/>'
      + '<path d="M22 32 A36 36 0 0 1 44 15" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round"/>'
      + '<path d="M78 70 A36 36 0 0 1 64 83" fill="none" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round" opacity="0.8"/>'
  },
  // `.lgx-slash`: a bright crescent swept across the target (a circle's right
  // border in CSS, rotated -30°).
  'fx-slash': {
    source: 'CSS .lgx-slash (BattleView.vue)',
    viewBox: '0 0 100 100',
    body: '<path d="M52 6 C80 14 94 34 94 52 C94 72 80 88 56 96 C74 82 80 68 80 52 C80 36 72 20 52 6 Z" fill="#ffffff" stroke="#6a7aa0" stroke-width="2.5" stroke-linejoin="round"/>'
      + '<path d="M60 16 C76 26 84 40 84 52" fill="none" stroke="#cfe6ff" stroke-width="3" stroke-linecap="round"/>'
  },
  // ── Ground decals (2:1): what a slam, a meteor, a burrow and a goo birth
  // leave on the floor. Seen from the arena's low side view, so every one is
  // a flat ellipse.
  'decal-crack': {
    source: 'CSS .lgx-crack (BattleView.vue) — redrawn as broken ground (thin radial lines read as a spider)',
    viewBox: '0 0 200 100',
    body: '<ellipse cx="100" cy="52" rx="90" ry="38" fill="#6a553c" stroke="#2a1c10" stroke-width="3.5"/>'
      + '<ellipse cx="100" cy="46" rx="80" ry="30" fill="#8a7050"/>'
      + ring(8, 100, 50, 84, 36, [1, 0.86, 0.95, 0.8, 1, 0.9, 0.84, 0.95], 0.2)
        .map(([x, y], i) => {
          // A wedge: wide at the crater, tapering to a point near the rim,
          // with one kink along the way.
          const a = Math.atan2(y - 50, x - 100)
          const nx = -Math.sin(a) * 7, ny = Math.cos(a) * 3.2
          const bx = 100 + (x - 100) * 0.22, by = 50 + (y - 50) * 0.22
          const kx = 100 + (x - 100) * 0.6 + (i % 2 ? 5 : -5), ky = 50 + (y - 50) * 0.6 + (i % 2 ? -2 : 2)
          return `<polygon points="${pts([[bx + nx, by + ny], [kx + nx * 0.45, ky + ny * 0.45], [x, y], [kx - nx * 0.45, ky - ny * 0.45], [bx - nx, by - ny]])}" fill="#1a1008" stroke="#1a1008" stroke-width="1.5" stroke-linejoin="round"/>`
        }).join('')
      + '<ellipse cx="100" cy="50" rx="30" ry="12" fill="#140c06" stroke="#2a1c10" stroke-width="2.5"/>'
      + '<polygon points="62,34 74,30 76,38 64,40" fill="#a88a64" stroke="#2a1c10" stroke-width="2" stroke-linejoin="round"/>'
      + '<polygon points="128,62 142,58 146,66 132,70" fill="#a88a64" stroke="#2a1c10" stroke-width="2" stroke-linejoin="round"/>'
      + '<polygon points="120,30 130,27 131,33 121,35" fill="#a88a64" stroke="#2a1c10" stroke-width="2" stroke-linejoin="round"/>'
  },
  'decal-scorch': {
    source: 'CSS .lgx-scorch (BattleView.vue)',
    viewBox: '0 0 200 100',
    // The CSS fades its rim into the floor; on a reference a soft fade over
    // magenta is a pink halo, so the rim is a ragged, opaque ember edge.
    body: '<defs><radialGradient id="sc-g" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#140802"/><stop offset="0.6" stop-color="#2e1206"/><stop offset="1" stop-color="#5a2208"/></radialGradient></defs>'
      + `<polygon points="${pts(ring(22, 100, 50, 88, 38, [1, 0.9, 0.97, 0.86, 1, 0.92]))}" fill="#ff7a22" stroke="#6a2a08" stroke-width="3" stroke-linejoin="round"/>`
      + `<polygon points="${pts(ring(22, 100, 50, 80, 33, [0.97, 0.88, 1, 0.9, 0.95, 0.86], 0.14))}" fill="url(#sc-g)"/>`
      + ring(10, 100, 50, 70, 29, [1, 0.8, 0.9, 0.75, 1])
        .map(([x, y]) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="3" fill="#ffb13b" stroke="#6a2a08" stroke-width="1"/>`).join('')
  },
  'decal-mound': {
    source: 'CSS .lgx-mound (BattleView.vue)',
    viewBox: '0 0 200 100',
    body: '<defs><radialGradient id="md-g" cx="50%" cy="70%" r="60%"><stop offset="0" stop-color="#8a6a48"/><stop offset="0.5" stop-color="#6a5038"/><stop offset="1" stop-color="#4a3624"/></radialGradient></defs>'
      + '<path d="M14 80 C30 46 62 26 100 24 C138 26 170 46 186 80 C150 92 50 92 14 80 Z" fill="url(#md-g)" stroke="#2a1a0c" stroke-width="4" stroke-linejoin="round"/>'
      + '<path d="M60 44 C76 34 92 31 108 32" fill="none" stroke="#a88460" stroke-width="4" stroke-linecap="round"/>'
      + '<circle cx="40" cy="84" r="6" fill="#5a4230" stroke="#2a1a0c" stroke-width="2"/><circle cx="162" cy="83" r="5" fill="#5a4230" stroke="#2a1a0c" stroke-width="2"/>'
  },
  'decal-goo': {
    source: 'CSS .lgx-tell-goo (BattleView.vue)',
    viewBox: '0 0 200 100',
    body: '<defs><radialGradient id="gg-g" cx="50%" cy="45%" r="55%"><stop offset="0" stop-color="#c8ffb0"/><stop offset="0.5" stop-color="#78d860"/><stop offset="1" stop-color="#3a9a3a"/></radialGradient></defs>'
      + '<path d="M22 56 C20 36 60 26 100 28 C142 26 182 38 178 56 C184 70 150 78 128 74 C120 84 96 82 90 76 C64 82 26 76 22 56 Z" fill="url(#gg-g)" stroke="#1f5a1a" stroke-width="3.5" stroke-linejoin="round"/>'
      + '<path d="M56 40 C70 34 86 32 100 33" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity="0.85"/>'
      + '<circle cx="132" cy="48" r="7" fill="#b8ff9a" stroke="#1f5a1a" stroke-width="2"/><circle cx="70" cy="60" r="4" fill="#b8ff9a" stroke="#1f5a1a" stroke-width="1.6"/>'
  }
}

/** The reference drawing for an art key, or null when it is drawn another way. */
export const iconArt = (key: ArtKey): IconArt | null => ICONS[key] ?? PAINTERS[key] ?? null

/** Every key with a drawing in this module (the drift test walks it). */
export const ICON_ART_KEYS = [...Object.keys(ICONS), ...Object.keys(PAINTERS)] as ArtKey[]

/** Keys whose geometry is COPIED from a component (the drift test pins these). */
export const COPIED_ICON_KEYS = Object.keys(ICONS) as ArtKey[]

/** A standalone SVG document for `key` at `px` × `px` (or `w` × `h`). */
export const iconSvg = (key: ArtKey, w: number, h = w): string | null => {
  const a = iconArt(key)
  if (!a) return null
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${a.viewBox}">${a.body}</svg>`
}

