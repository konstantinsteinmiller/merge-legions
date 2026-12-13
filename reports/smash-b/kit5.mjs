// Roadmap #7 (painted front / back line pads) and #6 (a TEST paint of the
// fire family's tiers in the Rune Forge style, for the owner to compare with
// the Merge Idle War style before the family lines are repainted).
//
//   node scripts/art/art-concepts.mjs reports/smash-b/kit5.mjs [--only id] [--force]
//   node scripts/art/cut-magenta.mjs reports/smash-b/kit5.mjs [--only id] [--dry]

export const outDir = 'art-sheets/painted/kit'

const GROUND = `BACKGROUND: one flat, pure magenta (#FF00FF) everywhere around the elements — the SAME single magenta in every part of the picture, no tiles, no bands, no gradient, no vignette, no frame, no grid lines, no dividers between cells. Every element stands alone, well apart from the others and from the picture edges, with wide magenta gaps between them. Every edge is crisp; nothing glows or fades into the magenta. NO text, NO letters, NO numbers, NO captions or labels anywhere.`

const layout = (cols, rows) => `LAYOUT: exactly ${cols} columns × ${rows} rows = ${cols * rows} elements, each centred in its own invisible cell. Every element is DIFFERENT — never paint any element twice, never add extra elements. Reading order: top row left to right, then the next row:`
const job = (id, cols, rows, intro, items, style, targets, maxPx) => ({
  id,
  textOnly: true,
  prompt: [intro, '', layout(cols, rows), ...items.map((t, i) => `${i + 1}. ${t}`), '', style, '', GROUND, '', `OUTPUT: one image, 4:3 landscape, exactly ${cols * rows} separate elements, no more.`].join('\n'),
  cut: { count: cols * rows, maxPx, targets }
})

const PAD_STYLE = `STYLE — "Rune Forge" fantasy auto-battler: a battle-arena ground pad seen from a LOW three-quarter angle, so each pad is a wide flat OVAL about three and a half times as wide as tall. Carved dark slate stone disc (#2a3a52 to #1a2436) with a polished bronze rim (highlights #e0a456, shadows #6a4418), a glowing rune circle inlaid in its top face, small faceted gems on the rim, soft hand-painted shading, crisp dark outlines. Premium hand-painted mobile-game art. The pad is flat on the ground: no pillar, no base, no shadow painted under it.`

const UNIT_STYLE = `STYLE — "Rune Forge": cute, chunky, readable fantasy creatures for a merge auto-battler mobile game, each one a single character facing the viewer (three-quarter front), big expressive eyes, thick dark outlines (#141a26), soft hand-painted shading with one bright highlight, saturated warm fire colours (ember orange #ff6a1f, deep red #8a2a05, gold flame #ffd23a). The Rune Forge touch: pieces of polished BRONZE armour or ornaments with small glowing CYAN rune lines (#5fe6ff) and faceted blue gems — more bronze, more runes and a bigger, prouder silhouette at every tier. One consistent hand across the whole set: the SAME creature line evolving, never a different species per tier. Full body, no ground, no shadow, no background disc.`

const ui = (n) => `images/legion/ui/${n}`

export const jobs = [
  job('rune-kit-pads', 2, 2, 'Paint a sprite sheet of four battle-line ground pads.', [
    'FRONT PAD — the slate pad with a warm AMBER rune circle (#ffb43a) and a diamond rune in its middle, amber gems on the bronze rim, softly lit.',
    'BACK PAD — the same slate pad with a cool CYAN rune circle (#5fe6ff) and a diamond rune in its middle, blue gems on the bronze rim, softly lit.',
    'FRONT PAD, ACTIVE — the amber pad with its rune circle blazing bright, a warm light rising from its face.',
    'BACK PAD, ACTIVE — the cyan pad with its rune circle blazing bright, a cool light rising from its face.'
  ], PAD_STYLE, [ui('pad-front'), ui('pad-back'), ui('pad-front-on'), ui('pad-back-on')], 512),

  job('rune-fire-tiers', 3, 2, 'Paint a sprite sheet of six evolution tiers of ONE fire creature line (the Ember family), each a bigger, stronger form of the one before.', [
    'TIER 1 — EMBER SPARK: a small round lump of glowing magma with a cheeky flame on top, tiny stubby arms, big angry-cute eyes; one small bronze ring around its middle with a single cyan rune.',
    'TIER 2 — FLAME IMP: the spark grown into a small imp of living flame, two little horns of fire, a bronze collar with two cyan runes, clawed hands.',
    'TIER 3 — MAGMA BRUISER: a stocky lava brawler with cracked magma skin, big fists, bronze knuckle guards and shoulder plates with glowing cyan runes, a flame crest.',
    'TIER 4 — FORGE KNIGHT: a fire warrior in bronze plate armour inlaid with cyan runes, a flaming sword, a helmet with a flame plume, molten cracks glowing between the plates.',
    'TIER 5 — INFERNO WARLORD: a towering fire champion with a bronze crown of flames, a rune-covered bronze breastplate, a great flaming axe, a cape of fire, blazing eyes.',
    'TIER 6 — SUNFORGE TITAN: a mighty fire titan, its body a living forge, a ring of floating bronze runestones around its shoulders, a sun-bright core in its chest, wings of flame.'
  ], UNIT_STYLE, ['t1', 't2', 't3', 't4', 't5', 't6'].map((t) => `../art-sheets/concepts/fire-rune/${t}`), 384)
]

// As painted (2026-12-13): the ACTIVE pads carry light beams that fade into the
// magenta (translucent, they cannot key cleanly) — cut the plain pair only; the
// code draws the active glow and beam over them.
const AS_PAINTED = {
  'rune-kit-pads': { targets: [ui('pad-front'), ui('pad-back'), null, null] }
}
for (const j of jobs) if (AS_PAINTED[j.id]) Object.assign(j.cut, AS_PAINTED[j.id])
// The painter captioned every tier ("TIER 1 — EMBER SPARK"): drop the text blobs.
Object.assign(jobs.find((j) => j.id === 'rune-fire-tiers').cut, { clearRects: [[0, 385, 1200, 425], [0, 853, 1200, 896]] })
