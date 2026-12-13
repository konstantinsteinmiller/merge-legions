// Paint queue of 2026-12-13 (owner review of the Rune Forge pass): the parts
// still drawn in CSS / SVG that read as foreign next to the painted kit.
//
//   node scripts/art/art-concepts.mjs reports/smash-b/kit6.mjs [--only id] [--force]
//   node scripts/art/cut-magenta.mjs reports/smash-b/kit6.mjs [--only id] [--dry]
//
// Not painted yet — QUEUED. Look at every return before cutting (new-ui-skin-todo.md).

export const outDir = 'art-sheets/painted/kit'

const KIT_STYLE = `STYLE — "Rune Forge" UI kit for a cute fantasy auto-battler mobile game: deep blue-slate stone (#2a3a52 to #1a2436) inside bevelled, polished bronze frames (highlights #e0a456, shadows #6a4418), faint glowing cyan rune lines (#5fe6ff) inlaid along the frames, small faceted blue gems, soft hand-painted highlights, crisp dark outlines. Premium hand-painted mobile-game interface. Flat front view, no perspective.`

const ICON_STYLE = `STYLE — one consistent ICON SET for the "Rune Forge" fantasy auto-battler interface: chunky, readable at 20 px, polished bronze and warm gold metal (highlights #ffe08a, shadows #6a4418) with small accents of glowing cyan rune light (#5fe6ff), thick dark outlines (#141a26), soft hand-painted shading with one bright highlight, front view, every icon the same size and line weight, no background disc or frame behind any icon.`

const GROUND = `BACKGROUND: one flat, pure magenta (#FF00FF) everywhere around the elements — the SAME single magenta in every part of the picture, no tiles, no bands, no gradient, no vignette, no frame, no grid lines, no dividers between cells. Every element stands alone, well apart from the others and from the picture edges, with wide magenta gaps between them. Every edge is crisp; nothing glows or fades into the magenta. NO text, NO letters, NO numbers, NO captions or labels anywhere.`

const layout = (cols, rows) => `LAYOUT: exactly ${cols} columns × ${rows} rows = ${cols * rows} elements, each centred in its own invisible cell. Every element is DIFFERENT — never paint any element twice, never add extra elements. Reading order: top row left to right, then the next row:`
const job = (id, cols, rows, intro, items, style, targets, maxPx) => ({
  id,
  textOnly: true,
  prompt: [intro, '', layout(cols, rows), ...items.map((t, i) => `${i + 1}. ${t}`), '', style, '', GROUND, '', `OUTPUT: one image, 4:3 landscape, exactly ${cols * rows} separate elements, no more.`].join('\n'),
  cut: { count: cols * rows, maxPx, targets }
})

const ui = (n) => `images/legion/ui/${n}`
const icon = (n) => `images/legion/ui/icons/${n}`

export const jobs = [
  // Battle speed toggle: the 3-minute 2× buff is earned by watching an ad, so
  // the toggle carries a movie badge while it is locked. The heart states of
  // the recap card: a hand-drawn crack line, a pale CSS shield and a CSS ring
  // stood in for paint.
  job('rune-icons-states', 2, 2, 'Paint a sprite sheet of four small interface icons.', [
    'MOVIE — a chunky clapperboard-and-film icon meaning "watch a video": a bronze film clapper with gold hinges and a small glowing cyan PLAY triangle on its slate face.',
    'BROKEN HEART — a glossy ruby-red heart in a polished bronze rim, CRACKED clean in two down its middle along a jagged zig-zag break, the two halves slightly apart with a dark gap between them, a few tiny ruby shards.',
    'SHIELDED HEART — a glossy ruby-red heart in a bronze rim standing in front of a kite-shaped heater shield of blue-slate stone with a polished bronze border and a cyan rune line, the heart overlapping the shield\'s middle.',
    'BUBBLE — a round, clear, glassy protective bubble: a thin bright cyan rim, a soft pale-blue inner glow fading towards its centre, two curved white highlights at its upper left, almost transparent in the middle (paint the middle a very pale blue, never magenta).'
  ], ICON_STYLE, [icon('movie'), icon('heart-broken'), icon('heart-shield'), icon('bubble')], 256),

  // Shop offer card + the unit-portrait backdrop (the shop, bench and codex
  // tiles still draw a slate square with a family-coloured CSS ring).
  job('rune-kit-cards', 2, 1, 'Paint a sprite sheet of two interface frames.', [
    'SHOP CARD — an empty upright card frame, three quarters as wide as tall: a bevelled polished bronze frame with small blue gems at its four corners and a cyan rune line along its sides, a narrow empty slate NAME BANNER across its top inside the frame, a dark slate face below, and a round empty bronze COIN SOCKET centred on its bottom edge, overlapping the frame. Neutral bronze and slate only — the game tints it per family.',
    'UNIT BACKDROP — a square slate tile with softly rounded corners inside a thin bronze frame, and centred on it a large round carved slate DISC with a polished bronze rim and around the disc\'s edge a thin inlaid channel that glows a soft pale grey-white light (one smooth glowing line: NO glyphs, NO symbols, NO writing in it; neutral, so the game can tint it per family), a small empty bronze pip plate on the disc\'s bottom edge.'
  ], KIT_STYLE, [ui('card-shop'), ui('unit-backdrop')], 512)
]
