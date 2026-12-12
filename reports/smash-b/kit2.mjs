// Phase B follow-up (roadmap #1): the Rune Forge parts the first kit did not
// cover — the pieces the first-minute work added or still drew in CSS (chip
// pills, the sold-card slot, win pips, the merge hint's glyphs, the reroll
// rune, the row icons). Same hand as `kit.mjs`; painted from words.
//
//   node scripts/art/art-concepts.mjs reports/smash-b/kit2.mjs [--force]
//   node scripts/art/cut-magenta.mjs reports/smash-b/kit2.mjs [--dry]

export const outDir = 'art-sheets/painted/kit'

const GROUND = `BACKGROUND: one flat, pure magenta (#FF00FF) everywhere around the elements — no gradient, no vignette, no shadow on the ground, no texture, no frame or border around the picture. Every element stands alone, well apart from the others and from the picture edges, with wide magenta gaps between them. Nothing glows or fades into the magenta: every edge is crisp. NO text, NO letters, NO numbers, NO captions anywhere — every symbol is a drawn shape, never a letter.`

const KIT_STYLE = `STYLE — "Rune Forge" UI kit for a cute fantasy auto-battler mobile game: deep blue-slate stone (#2a3a52 to #1a2436) inside bevelled, polished bronze frames (highlights #e0a456, shadows #6a4418), faint glowing cyan rune lines (#5fe6ff) inlaid along the frames, small faceted blue gems, soft hand-painted highlights, crisp dark outlines. Premium hand-painted mobile-game interface. Flat front view, no perspective, perfectly symmetrical left-to-right unless the element is an arrow.`

const grid = (cols, rows) => `LAYOUT: ${cols} columns × ${rows} rows of separate elements, ${cols * rows} in total, each centred in its own invisible cell, in exactly this reading order (top row left to right, then the next row):`

export const jobs = [
  {
    id: 'rune-kit-parts',
    textOnly: true,
    prompt: [
      'Paint a sprite sheet of small game-interface parts.', '', grid(3, 3),
      '1. CHIP PLATE — a small pill-shaped plate, three times as wide as tall, fully rounded ends: plain dark slate interior inside a slim polished bronze rim. Empty (a number is written into it).',
      '2. EMPTY CARD SLOT — a portrait card-shaped recess, 4 wide by 5 tall, rounded corners: a dark hollow slate inset with a thin dull bronze rim, calm and low contrast — the place an empty card leaves behind. Empty.',
      '3. WIN PIP, EMPTY — a small diamond-shaped (rotated square) socket: a dull dark slate faceted gem, unlit, in a thin bronze setting.',
      '4. WIN PIP, FULL — exactly the same diamond setting, but the gem is bright glowing gold (#ffd75a centre to #e0900e edges) with a white sparkle highlight.',
      '5. FRONT ROW ICON — a sturdy bronze kite shield seen from the front, a glowing cyan rune line around its edge and a small blue gem in the middle.',
      '6. BACK ROW ICON — a short wooden recurve bow drawn with a bronze-tipped arrow nocked, pointing up-right, a faint cyan glow on the arrowhead.',
      '7. REROLL ICON — two curved bronze arrows chasing each other in a circle (a refresh symbol), cyan rune glow on the arrowheads, empty middle.',
      '8. PLUS — a chunky plus sign of polished gold with a bronze outline and a soft highlight.',
      '9. MERGE ARROW — a chunky arrow pointing to the RIGHT, polished gold with a bronze outline and a bright highlight on its upper edge.',
      '', KIT_STYLE, '', GROUND, '',
      'OUTPUT: one image, 4:3 landscape, exactly nine separate elements.'
    ].join('\n'),
    // As PAINTED (2026-12-12): Gemini laid it out 4 × 3 and repeated the empty
    // pip, the bow and the arrow; the reroll ring came as two arrow pieces
    // (joined by `dilate`). The repeats are counted and skipped (`null`).
    cut: {
      count: 12,
      maxPx: 384,
      dilate: 4,
      targets: [
        'images/legion/ui/chip', 'images/legion/ui/card-slot', 'images/legion/ui/pip-off', null,
        'images/legion/ui/pip-on', 'images/legion/ui/row-front', 'images/legion/ui/row-back', null,
        'images/legion/ui/reroll', 'images/legion/ui/plus', 'images/legion/ui/arrow', null
      ]
    }
  }
]
