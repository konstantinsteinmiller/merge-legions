// Owner batch 2026-12-14:
//   • the drop-target ring around the line pads looked low-effort: a PAINTED
//     rune circle replaces it (light on black, drawn with `mix-blend-mode:
//     screen`, so a glow never has to be keyed out of magenta);
//   • the war-chest resource becomes the violet gem (the coin-explosion
//     particle's design, painted);
//   • the Armory ("weapon chamber") gets its own icon.
//
//   node scripts/art/art-concepts.mjs reports/smash-b/kit8.mjs [--only id] [--force]
//   node scripts/art/cut-magenta.mjs reports/smash-b/kit8.mjs --only rune-kit-icons8
//   python reports/smash-b/cut-black.py   (the rune circles: light on black)
//
// As painted (2026-12-14): the icon sheet carried a thin divider line between
// the two icons (cleared with clearRects), and the keyer took the gem's lilac
// upper-right facet for magenta; its holes were filled back from the painting
// inside the gem's outline (one-off, after the cut).

export const outDir = 'art-sheets/painted/kit'

const MAGENTA = `BACKGROUND: one flat, pure magenta (#FF00FF) everywhere around the elements — the SAME single magenta in every part of the picture, no tiles, no bands, no gradient, no vignette, no frame, no grid lines, no dividers between cells. Every element stands alone, well apart from the other and from the picture edges, with wide magenta gaps. Every edge is crisp; nothing glows or fades into the magenta. NO text, NO letters, NO numbers, NO captions or labels anywhere.`

const ICON_STYLE = `STYLE — "Rune Forge" fantasy auto-battler mobile game icons: chunky, readable at 40 px, thick dark outlines (#141a26), soft hand-painted shading with one bright highlight, polished BRONZE (highlights #e0a456, shadows #6a4418) with small glowing CYAN rune lines (#5fe6ff) where metal is carved. Premium hand-painted mobile-game art, three-quarter front view, no ground, no shadow painted under the objects, no background disc or badge behind them.`

export const jobs = [
  {
    id: 'rune-kit-icons8',
    textOnly: true,
    prompt: [
      'Paint a sprite sheet of TWO game icons, side by side.',
      '',
      'LAYOUT: exactly 2 columns × 1 row = 2 elements, each centred in its own invisible half of the picture. Never paint an element twice, never add extra elements. Left to right:',
      '1. THE VIOLET GEM — the game\'s treasure currency: one big faceted royal-violet diamond (#8a4fe0 body, light lilac #e7cbff top facets, #b784ff lower facets) shaped like a classic cut gem — a wide flat crown on top and a pointed pavilion below — with a small warm gold glint (#ffe9a8) on its top facet and one white sparkle. A single gem, nothing else: no setting, no chest, no coins.',
      '2. THE ARMORY — a weapon chamber icon: a sturdy bronze-framed weapon rack (a rune-carved bronze arch with a dark slate back) holding a crossed sword and battle axe in front of a round bronze shield with a glowing cyan rune at its centre, a small cyan gem on top of the arch.',
      '',
      ICON_STYLE,
      '',
      MAGENTA,
      '',
      'OUTPUT: one image, 4:3 landscape, exactly 2 separate elements, no more.'
    ].join('\n'),
    cut: { count: 2, maxPx: 256, dilate: 1, clearRects: [[594, 0, 606, 896]], targets: ['images/legion/ui/gem', 'images/legion/meta/armory'] }
  },
  {
    id: 'rune-kit-pad-circles',
    textOnly: true,
    prompt: [
      'Paint TWO glowing magic summoning circles side by side on a pure black background, for a fantasy auto-battler game (the light is added onto the game screen, so everything that is not light must be pure black #000000).',
      '',
      'LAYOUT: exactly 2 columns × 1 row. Each circle is centred in its own half, seen from DIRECTLY ABOVE (a perfect circle, not an oval), filling about 80 % of its half, with wide black margins around it.',
      '1. LEFT — a WARM AMBER circle (#ffb43a light, #fff1c8 brightest): a bright thin outer ring, a ring of small carved rune marks between two thin rings, four small diamond points at north / east / south / west, and a faint inner ring around a soft glowing diamond rune in the centre.',
      '2. RIGHT — the SAME design in COOL CYAN (#5fe6ff light, #e6fbff brightest).',
      '',
      'STYLE — "Rune Forge": crisp, elegant, hand-painted magical light lines with a soft glow hugging each line, symmetrical, clean and readable. No letters from any real alphabet (abstract rune marks only), no text, no numbers, no stars, no smoke, no particles, no frame, no second circle inside the halves. Everything outside the circles is PURE BLACK.',
      '',
      'OUTPUT: one image, 16:9 landscape, exactly 2 circles.'
    ].join('\n'),
    cut: null
  }
]
