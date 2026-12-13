// Roadmap #6 — the Ember (fire) evolution line, tiers 2–10, Rune Forge style.
// T1 is the existing unit (public/images/units/fighter-1.webp), kept as is.
//
//   node scripts/art/art-concepts.mjs reports/family-lines/fire.mjs [--force]
//   node scripts/art/cut-magenta.mjs reports/family-lines/fire.mjs [--dry]

export const outDir = 'art-sheets/painted/families'

const SPINE = `THE CREATURE LINE (one creature growing up — the most important rule): every tier is the SAME creature as tier 1, only older, bigger and better armoured. Tier 1 (already exists, not painted here) is a round lump of cracked orange-red MAGMA ROCK with glowing lava cracks, flames licking up from its top into a FLAME CROWN, small flames at its sides, and fierce slanted glowing yellow eyes under dark angry brows. EVERY tier keeps exactly these: the cracked magma-rock body with glowing lava cracks, the flame crown on top of its head, the fierce slanted glowing yellow eyes. Never turn it into a different creature (no golem with a separate head, no flame spirit, no humanoid knight with a face): the rock body IS the creature, armour is strapped onto the rock.`

const STYLE = `STYLE — "Rune Forge": cute, chunky, readable creatures for a merge auto-battler mobile game, three-quarter front view facing the viewer, thick dark outlines (#141a26), soft hand-painted shading with one bright highlight, saturated fire colours (ember orange #ff6a1f, deep red #8a2a05, gold flame #ffd23a). Armour is polished BRONZE (highlights #e0a456, shadows #6a4418) with small glowing CYAN rune lines (#5fe6ff) and faceted blue gems. Premium hand-painted mobile game art. Full body, no ground, no shadow, no background disc, no pedestal.`

const GROUND = `BACKGROUND: one flat pure magenta (#FF00FF) everywhere around the creatures — the same single magenta in every part of the picture, no tiles, no bands, no gradient, no frame, no grid lines, no dividers. Every creature stands alone, well apart from the others and from the picture edges, with wide magenta gaps. Crisp edges, nothing glows or fades into the magenta. NO text, NO letters, NO numbers, NO captions, NO labels anywhere in the picture.`

const TIERS = [
  'TIER 2 — the magma rock a little bigger, two stubby rock arms; one bronze ring round its middle with a single cyan rune.',
  'TIER 3 — stubby rock legs appear, bigger rock fists wearing bronze knuckle bands; the flame crown taller.',
  'TIER 4 — stands upright on its rock legs, a bronze shoulder plate, a small round bronze rune shield on one arm.',
  'TIER 5 — a bronze chest band and bronze gauntlets over the rock; the flame crown is now a tall swept-back crest.',
  'TIER 6 — a full bronze harness strapped over the magma rock (lava cracks glow between the plates), a flaming bronze mace.',
  'TIER 7 — bigger and broader, a cape of fire streaming from the flame crest, a two-handed bronze hammer burning with fire.',
  'TIER 8 — a bronze crown sunk into the flame crest, glowing cyan runes in the armour, molten veins brighter, the fire hammer bigger.',
  'TIER 9 — towering and massive, small flame jets erupting from its rock shoulders, three bronze runestones floating around it.',
  'TIER 10 — a mighty titan of magma rock, a sun-bright glowing core in its chest, a ring of floating bronze runestones, great wings of flame.'
]

export const jobs = [{
  id: 'fire-line-t2-t10',
  textOnly: true,
  prompt: [
    'Paint a sprite sheet of nine evolution tiers (tier 2 to tier 10) of ONE fire creature for a merge game: each tier is the tier before it, grown bigger and stronger.',
    '', SPINE, '',
    'LAYOUT: exactly 3 columns × 3 rows = 9 creatures, each centred in its own invisible cell, reading order top row left to right, then the next rows. Every creature is DIFFERENT (a later tier), never paint one twice. Each tier is visibly bigger than the one before:',
    ...TIERS.map((t, i) => `${i + 1}. ${t}`),
    '', STYLE, '', GROUND, '',
    'OUTPUT: one image, square, exactly 9 separate creatures, no more.'
  ].join('\n'),
  cut: { count: 9, maxPx: 384, targets: ['t2', 't3', 't4', 't5', 't6', 't7', 't8', 't9', 't10'].map((t) => `../art-sheets/concepts/fire-line/${t}`) }
}]

// As painted (2026-12-13, 1024×1024, a clean 3×3): a hammer reaches the next
// cell's runestones and the runestones float apart from their tier, so the cut
// clears thin lines between the cells and joins every blob inside one cell.
const N = 3, W = 1024, C = W / N
Object.assign(jobs[0].cut, {
  dilate: 1,
  clearRects: [1, 2].flatMap((k) => [[Math.round(k * C) - 6, 0, Math.round(k * C) + 6, W], [0, Math.round(k * C) - 6, W, Math.round(k * C) + 6]]),
  joinRects: Array.from({ length: N * N }, (_, i) => [Math.round((i % N) * C), Math.round(Math.floor(i / N) * C), Math.round((i % N + 1) * C), Math.round((Math.floor(i / N) + 1) * C)])
})
