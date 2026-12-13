// Owner batch 2026-12-14 (late): the drawn family-colour rings every unit
// token stands on (bench, shop cards, drag ghost, recap) did not fit Rune
// Forge. One painted base medallion per family replaces them.
//
//   node scripts/art/art-concepts.mjs reports/smash-b/kit9.mjs [--force]
//   node scripts/art/cut-magenta.mjs reports/smash-b/kit9.mjs

export const outDir = 'art-sheets/painted/kit'

const FAM = [
  ['ember', 'warm EMBER ORANGE (#ff6a1f, deep #8a2a05)'],
  ['frost', 'icy FROST BLUE (#8fd3ff, deep #1f5a8a)'],
  ['stone', 'earthy SANDSTONE BEIGE (#c8a97e, deep #5c4a38)'],
  ['tide', 'ocean TIDE BLUE (#2fa8f0, deep #0c3f6a)'],
  ['sky', 'bright SKY GOLD YELLOW (#ffcf2e, deep #8a5a05)'],
  ['wild', 'leafy WILD GREEN (#7fd66a, deep #1f5a1a)'],
  ['curio', 'mystic CURIO TEAL (#3fd8c0, deep #0c5a50)'],
  ['void', 'deep VOID VIOLET (#a66cff, deep #3a1a6a)']
]

const STYLE = `STYLE — "Rune Forge" fantasy auto-battler mobile game: every element is a round unit BASE MEDALLION a creature will stand on, seen straight from the FRONT (a perfect circle, not an oval). Each one: a polished BRONZE outer rim (highlights #e0a456, shadows #6a4418) with small rivets, inside it a thin enamel band in the family colour, and a dark blue-slate stone face (#1a2436 to #2a3a52) lit from its centre by a soft glow of the family colour, fading to dark at the edge. Soft hand-painted shading, crisp dark outlines (#141a26). All eight are the SAME design and the SAME size — only the colour of the enamel band, the glow and one small faceted gem at the bottom of the rim changes. Nothing stands on them: empty bases.`

const GROUND = `BACKGROUND: one flat, pure magenta (#FF00FF) everywhere around the elements — the SAME single magenta in every part of the picture, no tiles, no bands, no gradient, no vignette, no frame, no grid lines, no dividers between cells. Every element stands alone, well apart from the others and from the picture edges, with wide magenta gaps between them. Every edge is crisp; nothing glows or fades into the magenta outside the bronze rim. NO text, NO letters, NO numbers, NO runes, NO captions or labels anywhere.`

export const jobs = [{
  id: 'rune-kit-unit-bases',
  textOnly: true,
  prompt: [
    'Paint a sprite sheet of eight round unit base medallions, one per creature family.',
    '',
    'LAYOUT: exactly 4 columns × 2 rows = 8 elements, each centred in its own invisible cell. Never paint an element twice, never add extra elements. Reading order: top row left to right, then the bottom row:',
    ...FAM.map(([, c], i) => `${i + 1}. the base in ${c}.`),
    '',
    STYLE,
    '',
    GROUND,
    '',
    'OUTPUT: one image, 4:3 landscape, exactly 8 separate round medallions, no more.'
  ].join('\n'),
  cut: { count: 8, maxPx: 256, dilate: 1, targets: FAM.map(([f]) => `images/legion/ui/bases/${f}`) }
}]

// As painted (2026-12-14): the painter added a third row of four spare bases;
// rows 1–2 are the eight families in order. Cut all twelve, ship the first 8.
Object.assign(jobs[0].cut, { count: 12, targets: [...jobs[0].cut.targets, null, null, null, null] })
