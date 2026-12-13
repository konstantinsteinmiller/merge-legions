// The full Rune Forge UI skin (new-ui-skin-todo.md, sheets 3–10): modal
// frames and controls, badges, every icon in one hand, league emblems, family
// medallions and relic icons. Same hand as kit.mjs / kit2.mjs; painted from
// words (the desk's Gemini account refuses attachments).
//
//   node scripts/art/art-concepts.mjs reports/smash-b/kit3.mjs [--only id] [--force]
//   node scripts/art/cut-magenta.mjs reports/smash-b/kit3.mjs [--only id] [--dry]
//
// Icons that already shipped are cut to their EXISTING paths (the old file is
// archived by the cutter), so every use in the game switches at once.
//
// Look at every return before cutting: if Gemini repeats an element or adds
// cells, count what was painted (`cut.count`) and skip repeats with `null`.

export const outDir = 'art-sheets/painted/kit'

const GROUND = `BACKGROUND: one flat, pure magenta (#FF00FF) everywhere around the elements — no gradient, no vignette, no shadow on the ground, no texture, no frame or border around the picture. Every element stands alone, well apart from the others and from the picture edges, with wide magenta gaps between them. Nothing glows or fades into the magenta: every edge is crisp. NO text, NO letters, NO numbers, NO captions anywhere — every symbol is a drawn shape, never a letter.`

const KIT_STYLE = `STYLE — "Rune Forge" UI kit for a cute fantasy auto-battler mobile game: deep blue-slate stone (#2a3a52 to #1a2436) inside bevelled, polished bronze frames (highlights #e0a456, shadows #6a4418), faint glowing cyan rune lines (#5fe6ff) inlaid along the frames, small faceted blue gems, soft hand-painted highlights, crisp dark outlines. Premium hand-painted mobile-game interface. Flat front view, no perspective.`

const ICON_STYLE = `STYLE — one consistent ICON SET for the "Rune Forge" fantasy auto-battler interface: chunky, readable at 24 px, polished bronze and warm gold metal (highlights #ffe08a, shadows #6a4418) with deep blue-slate stone parts (#2a3a52), small accents of glowing cyan rune light (#5fe6ff), thick dark outlines (#141a26), soft hand-painted shading with one bright highlight, a slight three-quarter tilt allowed, every icon the same size and the same line weight, no background disc or frame behind any icon.`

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
  job('rune-kit-modal', 3, 3, 'Paint a sprite sheet of game-interface frames and controls.', [
    'MODAL FRAME — a large empty square window frame: a thick bevelled bronze border about 7 % of its width, an ornate bronze crest notch at the top centre, a faceted blue gem in each corner, a thin glowing cyan rune line inside the border; plain evenly lit dark slate interior (#1c2638), no pattern (it will be stretched).',
    'TITLE PLAQUE — a wide banner plaque, five times as wide as tall: dark slate face inside a bronze rim, pointed bronze end caps with a small blue gem in each. Empty.',
    'CLOSE BUTTON — a round slate gem button in a thick bronze ring, a chunky bronze X-shaped cross in the middle.',
    'TAB, IDLE — a tab three times as wide as tall with rounded top corners and a straight bottom edge: dull dark slate inside a slim bronze rim. Empty.',
    'TAB, ACTIVE — exactly the same tab shape, but lit: a glowing blue-cyan faceted gem face inside a brighter polished bronze rim. Empty.',
    'LIST ROW — a long row plate, six times as wide as tall, slightly rounded corners: plain slate face, slim bronze rim, a tiny gem at each end. Empty.',
    'BAR WELL — a long thin sunken track, eight times as wide as tall, fully rounded ends: a dark hollow groove inside a slim bronze rim. Empty.',
    'SLIDER KNOB — a round polished bronze knob with a faceted cyan gem in its centre.',
    'DROPDOWN PLATE — a wide plate four times as wide as tall: slate face in a bronze rim, a small bronze downward chevron near the right end. Otherwise empty.'
  ], KIT_STYLE, [ui('modal'), ui('title-plaque'), ui('btn-close'), ui('tab'), ui('tab-on'), ui('row'), ui('bar-well'), ui('knob'), ui('dropdown')], 640),

  job('rune-kit-badges', 3, 3, 'Paint a sprite sheet of small game-interface badges and reward tiles.', [
    'NOTIFICATION BADGE — a small round glowing ember-red faceted gem set in a thin bronze ring. Empty.',
    'RIBBON TAG — a small red cloth ribbon banner with forked ends and slim bronze edging. Empty.',
    'PADLOCK — a chunky closed bronze padlock with a glowing cyan keyhole.',
    'CHECK MARK — a chunky polished gold check mark (tick) with a bronze outline.',
    'STAR, FULL — a chunky five-pointed gold star with a bright highlight.',
    'STAR, EMPTY — the same five-pointed star shape as a dark slate socket with a thin bronze rim, unlit.',
    'REWARD TILE — a square tile: slate face, bronze rim, a small blue gem in each corner. Empty.',
    'SEAL — a round gold wax seal with a simple embossed rune shape (a drawn sign, not a letter).',
    'PROGRESS FILL — a long thin glowing amber-gold gem bar, eight times as wide as tall, fully rounded ends, a bright gloss along its top.'
  ], KIT_STYLE, [ui('badge-dot'), ui('ribbon'), 'images/legion/icons/padlock', icon('check'), 'images/legion/icons/star', icon('star-off'), ui('reward-tile'), ui('seal'), ui('bar-fill')]),

  job('rune-icons-menu', 3, 3, 'Paint a sprite sheet of nine menu icons.', [
    'GEAR — a bronze cog wheel with a cyan gem in its hub.',
    'TROPHY — a gold trophy cup on a slate base.',
    'CODEX TOME — a thick closed book with a bronze-bound slate cover and a glowing cyan rune on it.',
    'GIFT BOX — a slate gift box tied with a gold ribbon and a bow.',
    'WAR BANNER — a hanging blue banner on a bronze pole with a gold trim.',
    'ANVIL AND HAMMER — a dark iron anvil with a bronze hammer resting on it.',
    'KEEP TOWER — a small round stone castle tower with a bronze-capped roof and a lit window.',
    'LAUREL PODIUM — a three-step slate podium with a gold laurel wreath above it.',
    'RELIC ORB — a glowing cyan crystal orb held in a bronze claw stand.'
  ], ICON_STYLE, ['images/icons/settings-icon_128x128', 'images/icons/trophy_128x128', 'images/legion/meta/codex', 'images/legion/meta/daily-rewards', 'images/legion/meta/battle-pass', icon('armory'), 'images/legion/meta/garrison', 'images/legion/meta/leaderboard', 'images/legion/meta/relics']),

  job('rune-icons-game', 3, 3, 'Paint a sprite sheet of nine game stat icons.', [
    'HEART — a glossy red heart with a bronze rim.',
    'BROKEN HEART — the same red heart split in two by a jagged crack.',
    'SWORD — a short sword with a steel blade and a bronze hilt, pointing up-right.',
    'SHIELD — a round bronze shield with a slate centre and a blue gem.',
    'SKULL — a cartoon bone-white skull with dark eye holes and a bronze crack.',
    'CROWN — a gold crown with three points and red and blue gems.',
    'CROSSED SWORDS — two short swords crossed in an X, bronze hilts.',
    'COIN — a thick gold coin seen from the front with an embossed rune shape (a drawn sign, not a letter).',
    'WAR CHEST — a small closed treasure chest of dark wood with bronze bands and a gold lock.'
  ], ICON_STYLE, ['images/legion/icons/heart', 'images/legion/icons/heart-broken', 'images/legion/icons/sword', 'images/legion/icons/shield', 'images/legion/icons/skull', 'images/legion/icons/crown', 'images/legion/icons/crossed-swords', 'images/props/coin_128x128', 'images/icons/chest_128x128']),

  job('rune-icons-misc', 3, 3, 'Paint a sprite sheet of nine interface icons.', [
    'WAR HORN — a curved bronze war horn with a slate band, sound waves shown as two small cyan arcs at its mouth.',
    'WAR HORN, MUTED — the same horn with no sound arcs and a slate bar laid diagonally across it.',
    'FILM REEL — a bronze film reel with a short strip of film unrolling.',
    'LIGHTNING — a chunky gold lightning bolt with a cyan glow edge.',
    'HEAL POTION — a round glass bottle with glowing green liquid and a bronze cork cap.',
    'CRACKED SHIELD — a bronze kite shield broken by a jagged crack.',
    'TORN BANNER — a hanging blue banner on a bronze pole, torn and frayed at the bottom.',
    'HOURGLASS — a bronze-framed hourglass with glowing gold sand.',
    'SCROLL — a rolled parchment scroll with bronze end caps, half open, blank.'
  ], ICON_STYLE, ['images/icons/sound-icon_128x128', icon('horn-off'), icon('film'), icon('speed'), 'images/legion/icons/heal', 'images/legion/icons/shield-cracked', 'images/legion/icons/banner-broken', icon('hourglass'), icon('scroll')]),

  job('rune-leagues', 4, 2, 'Paint a sprite sheet of eight league emblems, rising in rank.', [
    'BRONZE LEAGUE — a simple round bronze shield emblem with one small blue gem.',
    'SILVER LEAGUE — a silver shield emblem with small wings and one blue gem.',
    'GOLD LEAGUE — a gold shield emblem with wings and a red gem.',
    'PLATINUM LEAGUE — a pale platinum shield emblem with larger wings and a cyan gem.',
    'DIAMOND LEAGUE — a shield emblem of faceted blue diamond crystal with silver wings.',
    'MASTER LEAGUE — a violet-and-gold shield emblem with wings and a small crown on top.',
    'GRANDMASTER LEAGUE — a crimson-and-gold shield emblem with large wings, a crown and flames behind it.',
    'SINGULARITY LEAGUE — a dark cosmic emblem: a black-violet shield with a swirling starry core, gold wings and a radiant halo.'
  ], ICON_STYLE, ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'master', 'grandmaster', 'singularity'].map((t) => `images/legion/leagues/${t}`)),

  job('rune-families', 4, 2, 'Paint a sprite sheet of eight family medallions for a creature-merging game. EVERY medallion is the SAME simple round polished bronze ring — one smooth unbroken band, nothing attached to it: NO tabs, NO clasps, NO plates, NO studs, NO rune marks, NO letters, NO symbols on the ring at all. The only symbol is the one in the middle.', [
    'EMBER — a round bronze medallion with an orange flame symbol. The bronze ring is PLAIN: no clasps, no marks, no runes, no letters on the ring.',
    'FROST — a round bronze medallion with an ice-blue snowflake symbol.',
    'STONE — a round bronze medallion with a grey boulder symbol.',
    'SKY — a round bronze medallion with a white feathered wing symbol.',
    'VOID — a round bronze medallion with a violet glowing eye symbol.',
    'CURIO — a round bronze medallion with a gold star symbol.',
    'TIDE — a round bronze medallion with a blue water droplet symbol.',
    'WILD — a round bronze medallion with a green leaf-and-claw symbol.'
  ], ICON_STYLE, ['ember', 'frost', 'stone', 'sky', 'void', 'curio', 'tide', 'wild'].map((f) => `images/legion/ui/families/${f}`), 256),

  job('rune-relics', 4, 2, 'Paint a sprite sheet of eight magic relic icons.', [
    'METEOR — a flaming orange meteor rock with a fiery tail.',
    'HEAL — a glowing green leaf-and-cross charm in a bronze setting.',
    'REVIVE GUARD — a pair of small golden angel wings around a glowing heart.',
    'SHIELD CREST — a blue kite shield with a bronze crest.',
    'WAR CRY — a bronze war horn blasting red-orange sound arcs.',
    'LEGION CALL — a raised bronze war banner with three small spear tips behind it.',
    "EXECUTIONER'S MARK — a dark red target sigil with a bronze axe blade across it.",
    'SOUL PACT — a violet glowing soul flame held between two bronze hands.'
  ], ICON_STYLE, ['meteor', 'heal', 'reviveGuard', 'shieldCrest', 'warcry', 'legionCall', 'executionersMark', 'soulPact'].map((r) => `images/legion/ui/relics/${r}`), 256)
]

// ─── Cuts recorded AS PAINTED (the prompt stays as asked) ───────────────────
// rune-kit-modal: captions under every part (dropped) and the list row twice.
const AS_PAINTED = {
  'rune-kit-modal': {
    count: 10, dropText: 40,
    targets: [ui('modal'), ui('title-plaque'), ui('btn-close'), ui('tab'), ui('tab-on'), ui('row'), null, ui('bar-well'), ui('knob'), ui('dropdown')]
  },
  // rune-kit-badges: the empty star painted twice (row 2 has four parts).
  'rune-kit-badges': {
    count: 10, maxPx: 256,
    targets: [ui('badge-dot'), ui('ribbon'), 'images/legion/icons/padlock', icon('check'), 'images/legion/icons/star', icon('star-off'), null, ui('reward-tile'), ui('seal'), ui('bar-fill')]
  },
  // rune-icons-menu: the laurel podium is three pieces (two laurel halves +
  // the steps), joined by their region on the sheet.
  'rune-icons-menu': { maxPx: 256, joinRects: [[440, 590, 760, 840]] },
  'rune-icons-game': { maxPx: 256 },
  // rune-families (re-roll 2026-12-13, plain rings): 12 medallions, the
  // third row repeats the second.
  'rune-families': { count: 12, targets: [...['ember', 'frost', 'stone', 'sky', 'void', 'curio', 'tide', 'wild'].map((f) => `images/legion/ui/families/${f}`), null, null, null, null] },
  // rune-icons-misc: the horn's two sound arcs float beside it.
  'rune-icons-misc': { maxPx: 256, joinRects: [[30, 20, 380, 260]] },
  // rune-leagues: 12 emblems for 8 tiers. Kept by look: bronze, silver, gold,
  // platinum, (two stone rune shields: skipped), diamond, master, (a second
  // diamond and a second master: skipped), grandmaster, singularity. The
  // grandmaster's flames and the singularity's halo are joined by region.
  'rune-leagues': {
    count: 12, maxPx: 256,
    joinRects: [[610, 560, 890, 880], [900, 570, 1190, 880]],
    targets: ['bronze', 'silver', 'gold', 'platinum', null, null, 'diamond', 'master', null, null, 'grandmaster', 'singularity'].map((t) => t && `images/legion/leagues/${t}`)
  },
  // rune-relics: painted on a 4×3 grid of tiles (row 3 repeats row 2) and
  // several icons in pieces (horn arcs, hands + flame, meteor sparks): every
  // tile is joined into one element by its rectangle.
  'rune-relics': {
    count: 12, maxPx: 256,
    joinRects: [0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => [c * 300 + 6, r * 298 + 6, c * 300 + 294, r * 298 + 292])),
    targets: ['meteor', 'heal', 'reviveGuard', 'shieldCrest', 'warcry', 'legionCall', 'executionersMark', 'soulPact', null, null, null, null].map((t) => t && `images/legion/ui/relics/${t}`)
  }
}
for (const j of jobs) if (AS_PAINTED[j.id]) Object.assign(j.cut, AS_PAINTED[j.id])
// Icons cut over files the art manifest (src/game/artSheet.ts) already ships
// keep its lattice: the result emblems and league badges 256, the HUD and
// menu icons 128.
const LATTICE = [
  ['^images/legion/icons/(crown|crossed-swords|shield-cracked|banner-broken)$', 256],
  ['^images/legion/leagues/', 256],
  ['^images/legion/(icons|meta)/', 128]
]
for (const j of jobs) j.cut.squareTo = LATTICE
