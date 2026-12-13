// Shop card backgrounds per family + one for skills (owner, 2026-12-13): the
// shop's cards wore one slate card with a CSS-drawn coloured border; each
// family now gets its own painted card so offers stand apart, in the Rune
// Forge hand, and the drawn borders go.
//
//   node scripts/art/art-concepts.mjs reports/smash-b/kit7.mjs [--only id] [--force]
//   node scripts/art/cut-magenta.mjs reports/smash-b/kit7.mjs [--only id] [--dry]

export const outDir = 'art-sheets/painted/kit'

const GROUND = `BACKGROUND: one flat, pure magenta (#FF00FF) everywhere around the cards — the SAME single magenta in every part of the picture, no tiles, no bands, no gradient, no vignette, no frame, no grid lines, no dividers between cells. Every card stands alone, well apart from the others and from the picture edges, with wide magenta gaps between them. Every card edge is crisp; nothing glows or fades into the magenta. NO text, NO letters, NO numbers, NO captions or labels anywhere — not on the cards, not under them.`

const STYLE = `STYLE — "Rune Forge" fantasy auto-battler mobile game UI, premium hand-painted. Every card is the SAME blank card design: an upright rectangle exactly 4 wide by 5 tall with softly rounded corners, a polished BRONZE frame (highlights #e0a456, mid #b47a36, shadows #6a4418) of even width all round, with a small trapezoid NOTCH tab in the middle of the top edge. Inside the frame a carved stone face. What changes per card is ONLY the colour of the face, the faint motif carved into it and the colour of the four small faceted gems set in the frame's corners. The motif is subtle and stays near the face's EDGES and corners; the CENTRE of every face is calm, smooth and empty (a creature will be drawn there later). Soft hand-painted shading, crisp dark outline around each card (#141a26). Flat, front-on, no perspective, no tilt, no shadow under the card, nothing standing on or in front of the card.`

const layout = `LAYOUT: exactly 3 columns × 3 rows = 9 cards, each centred in its own invisible cell, all the SAME size. Every card is DIFFERENT — never paint any card twice, never add extra cards. Reading order: top row left to right, then the next row:`

const items = [
  'EMBER — face of warm dark red-brown stone (#5a1e0c to #2a0e06) with faint glowing orange ember cracks (#ff6a1f) along its edges, ORANGE gems.',
  'FROST — face of icy blue-grey stone (#24425e to #12233a) with faint pale frost crystals (#8fd3ff) creeping in from the corners, ICE-BLUE gems.',
  'STONE — face of warm sandy-brown rock (#4a3c2c to #2a2018) with faint carved strata lines and small pebbles (#c8a97e) at its edges, AMBER-BROWN gems.',
  'SKY — face of deep twilight blue stone (#1f3354 to #0f1a30) with faint golden wind swirls and tiny clouds (#ffcf2e) at its edges, GOLDEN-YELLOW gems.',
  'VOID — face of deep violet-black stone (#2a1448 to #120822) with a faint purple nebula haze and tiny stars (#a66cff) at its edges, VIOLET gems.',
  'CURIO — face of deep teal stone (#0f3c38 to #08201e) with faint turquoise arcane constellation lines (#3fd8c0) at its edges, TEAL gems.',
  'TIDE — face of deep ocean-blue stone (#0c3352 to #061a2c) with faint curling wave lines (#2fa8f0) along its bottom edge and corners, BRIGHT-BLUE gems.',
  'WILD — face of deep forest-green stone (#1c3a18 to #0c1e0a) with faint leaves and curling vines (#7fd66a) growing in from the corners, GREEN gems.',
  'SKILL — a special card: face of warm dark GOLD-bronze stone (#4a3410 to #22170a) with a faint glowing golden rune circle (#ffd23a) around the calm centre and tiny cyan rune marks (#5fe6ff) in the corners, the bronze frame slightly richer and brighter, GOLDEN gems.'
]

const ui = (n) => `images/legion/ui/cards/${n}`

export const jobs = [{
  id: 'rune-kit-family-cards',
  textOnly: true,
  prompt: [
    'Paint a sprite sheet of nine blank collectible-card backgrounds for a fantasy merge auto-battler shop — one per creature family plus one for skills.',
    '',
    layout,
    ...items.map((t, i) => `${i + 1}. ${t}`),
    '',
    STYLE,
    '',
    GROUND,
    '',
    'OUTPUT: one image, square 1:1, exactly 9 separate upright cards (each 4 wide × 5 tall), no more.'
  ].join('\n'),
  cut: {
    count: 9,
    maxPx: 384,
    // rows sit only 19 px apart: the default 2-block dilation bridged them
    dilate: 1,
    // the void face is violet: only ground reachable from the edge is keyed
    keepEnclosed: true,
    targets: ['ember', 'frost', 'stone', 'sky', 'void', 'curio', 'tide', 'wild', 'skill'].map(ui)
  }
}]
