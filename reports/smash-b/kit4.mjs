// Rune Forge skin, part 2 (new-ui-skin-todo.md sheets 11–12): the battle HP
// bars (army bar frame, unit bar frame, red gem fill), the commander portrait
// frames (boss / hero), the leaderboard plate, and the helper icons (play,
// fast-forward, …). Same hand as kit3.mjs; text-only prompts.
//
//   node scripts/art/art-concepts.mjs reports/smash-b/kit4.mjs [--only id] [--force]
//   node scripts/art/cut-magenta.mjs reports/smash-b/kit4.mjs [--only id] [--dry]

export const outDir = 'art-sheets/painted/kit'

const GROUND = `BACKGROUND: one flat, pure magenta (#FF00FF) everywhere around the elements — the SAME single magenta in every part of the picture, no tiles, no bands, no gradient, no vignette, no shadow on the ground, no frame or border around the picture. Every element stands alone, well apart from the others and from the picture edges, with wide magenta gaps between them. Nothing glows or fades into the magenta: every edge is crisp. Every element is ONE connected shape (no floating sparks, arcs or detached pieces). NO text, NO letters, NO numbers, NO captions or labels anywhere — every symbol is a drawn shape, never a letter.`

const KIT_STYLE = `STYLE — "Rune Forge" UI kit for a cute fantasy auto-battler mobile game: deep blue-slate stone (#2a3a52 to #1a2436) inside bevelled, polished bronze frames (highlights #e0a456, shadows #6a4418), faint glowing cyan rune lines (#5fe6ff) inlaid along the frames, small faceted blue gems, soft hand-painted highlights, crisp dark outlines. Premium hand-painted mobile-game interface. Flat front view, no perspective.`

const ICON_STYLE = `STYLE — one consistent ICON SET for the "Rune Forge" fantasy auto-battler interface: chunky, readable at 20 px, polished bronze and warm gold metal (highlights #ffe08a, shadows #6a4418) with small accents of glowing cyan rune light (#5fe6ff), thick dark outlines (#141a26), soft hand-painted shading with one bright highlight, front view, every icon the same size and line weight, no background disc or frame behind any icon.`

const layout = (cols, rows) => `LAYOUT: exactly ${cols} columns × ${rows} rows = ${cols * rows} elements, each centred in its own invisible cell. Every element is DIFFERENT — never paint any element twice, never add extra elements. Reading order: top row left to right, then the next row:`
const out = (n) => `OUTPUT: one image, 4:3 landscape, exactly ${n} separate elements, no more.`

const job = (id, cols, rows, intro, items, style, targets, maxPx = 384) => ({
  id,
  textOnly: true,
  prompt: [intro, '', layout(cols, rows), ...items.map((t, i) => `${i + 1}. ${t}`), '', style, '', GROUND, '', out(cols * rows)].join('\n'),
  cut: { count: cols * rows, maxPx, targets }
})

const ui = (n) => `images/legion/ui/${n}`
const icon = (n) => `images/legion/ui/icons/${n}`

export const jobs = [
  job('rune-kit-bars', 3, 2, 'Paint a sprite sheet of battle health-bar parts and portrait frames.', [
    'ARMY HEALTH BAR FRAME — a very long thin empty bar frame, ten times as wide as tall: a bevelled bronze rim around a dark hollow slate groove, ornate bronze end caps (a small blue gem in each cap), the groove itself completely EMPTY and dark (it will be filled by code).',
    'BOSS PORTRAIT FRAME — a round dark-iron frame with jagged spikes around its rim, small red gems and a little horned skull ornament at the bottom, the inside an EMPTY dark circle.',
    'HERO PORTRAIT FRAME — a round polished bronze frame with four small blue gems and a cyan rune line, a small laurel ornament at the bottom, the inside an EMPTY dark circle.',
    'UNIT HEALTH BAR FRAME — a small slim capsule frame, six times as wide as tall: thin bronze rim, dark hollow groove, tiny rounded end caps, the groove EMPTY.',
    'LEADERBOARD PLATE — a wide bronze plate, three times as wide as tall, with a gold laurel branch curling around its left end and a slate face. Otherwise empty.',
    'HEALTH FILL — a long thin glowing RED gem bar, ten times as wide as tall, fully rounded ends, a bright gloss along its top and a deeper red along its bottom.'
  ], KIT_STYLE, [ui('hpbar-frame'), ui('frame-boss'), ui('frame-hero'), ui('unitbar-frame'), ui('rank-plate'), ui('hp-fill')], 640),

  job('rune-icons-helpers', 3, 3, 'Paint a sprite sheet of nine small interface helper icons.', [
    'PLAY — a chunky right-pointing triangle in polished gold with a bronze outline.',
    'FAST FORWARD — two chunky right-pointing triangles side by side in polished gold.',
    'PAUSE — two chunky upright gold bars side by side.',
    'BACK — a chunky left-pointing gold arrow.',
    'NEXT — a chunky right-pointing gold arrow.',
    'SWAP — two curved gold arrows chasing each other in a circle.',
    'FREEZE — an ice-blue snowflake with a gold centre.',
    'SELL — a gold coin with a small downward arrow on it.',
    'EYE — a watchful eye shape in bronze with a cyan iris.'
  ], ICON_STYLE, ['play', 'fast-forward', 'pause', 'back', 'next', 'swap', 'freeze', 'sell', 'eye'].map(icon), 192)
]

// Sheet 13: the in-battle FIGHT pill (the button while the fight runs) and a
// boss-round variant, plus a HUD chip plate at the round buttons' height.
jobs.push(job('rune-kit-fight', 3, 1, 'Paint a sprite sheet of three wide interface plates.', [
  'BATTLE PILL — a wide rounded slate pill, four times as wide as tall, in a polished bronze rim with a small blue gem at each end and a faint cyan rune line along the rim; two small round empty bronze sockets sit side by side in its middle. Otherwise empty.',
  'BOSS BATTLE PILL — the same pill, but its rim dark iron with small red gems and tiny spikes at the ends; two small empty sockets in its middle.',
  'HUD CHIP — a short rounded slate plate, three times as wide as tall, with a polished bronze rim and a round empty socket at its left end. Otherwise empty.'
], KIT_STYLE, [ui('fight-pill'), ui('fight-pill-boss'), ui('hud-chip')], 512))

// As painted (2026-12-12): the bars sheet came back with a spare boss and hero
// frame (8 parts); the helpers' fast-forward, pause and swap are two pieces each.
const AS_PAINTED = {
  'rune-kit-bars': { count: 8, targets: [ui('hpbar-frame'), ui('frame-boss'), ui('frame-hero'), ui('unitbar-frame'), null, null, ui('rank-plate'), ui('hp-fill')] },
  // drawn as a 2×3 grid with white divider lines and repeats (as painted 2026-12-13)
  'rune-kit-fight': { count: 6, clearRects: [[792, 0, 812, 896], [0, 288, 1200, 306], [0, 589, 1200, 607]], targets: [ui('fight-pill'), ui('hud-chip'), ui('fight-pill-boss'), null, null, null] },
  'rune-icons-helpers': { joinRects: [[420, 10, 770, 290], [880, 10, 1110, 290], [850, 300, 1150, 600]] }
}
for (const j of jobs) if (AS_PAINTED[j.id]) Object.assign(j.cut, AS_PAINTED[j.id])
