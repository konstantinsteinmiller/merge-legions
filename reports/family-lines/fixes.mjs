// Roadmap #6 follow-up (owner, 2026-12-13): repaint every family's TIER 1 so
// it is the baby of its own Rune Forge line, and re-roll the four tiers that
// broke their line (fire T2, tide T9, void T4, sky T9). Stone T2–T10 are
// recoloured to the new stone T1's warm brown afterwards (recolor-stone.py).
//
//   node scripts/art/art-concepts.mjs reports/family-lines/fixes.mjs [--only id] [--force]
//   node scripts/art/cut-magenta.mjs reports/family-lines/fixes.mjs [--only id] [--dry]

import { GROUND, STYLE, gridCut } from './rune.mjs'

export const outDir = 'art-sheets/painted/families'

const BABY = [
  ['fire', 'a tiny round lump of cracked orange-red MAGMA ROCK with glowing lava cracks, a small FLAME CROWN flickering on top, fierce slanted glowing yellow eyes under dark angry brows, two stubby little rock nubs for arms and two tiny stubby feet'],
  ['frost', 'a small swirling WHIRLWIND of ice and snow (a little tornado shape) with a pale frosty face — glowing pale-blue eyes and a little "o" mouth — and two small ice shards orbiting it'],
  ['stone', 'a small squat carved WARM BROWN BOULDER (sandstone brown #a07850, dark brown shadows #5c4a38) with a stern frowning face — heavy brow, gritted teeth — and a short stone peg sticking out of its side, tiny stubby feet'],
  ['tide', 'a small glossy aqua WATER DROP with a curled wave crest on top, a determined little face (slight frown) and two tiny splashing droplet hands'],
  ['sky', 'a small round fluffy YELLOW CHICK with an orange beak, a determined frowning brow, small fluffy wing tufts at its sides and tiny orange feet'],
  ['wild', 'a small round deep-blue DROP-shaped creature with two small faceted blue crystal leaf-wings, a calm smiling face, and a little glowing crescent-moon mark on its pointed head, tiny stubby feet'],
  ['curio', 'a small folded ORIGAMI-CRYSTAL body (cream paper facets, a pointed top), a sly toothy grin, a short red scarf fluttering behind it and two tiny pointed paper feet'],
  ['void', 'a small crystalline hexagonal violet SHELL with a swirling cosmic galaxy inside it, two glowing eyes in the swirl, and short wispy violet tendrils hanging below']
]

const t1 = {
  id: 'families-t1',
  textOnly: true,
  prompt: [
    'Paint a sprite sheet of eight BABY creatures, the first evolution tier of eight different elemental families of a merge game. Each one is the smallest, simplest, cutest form of its creature: NO armour, NO bronze, NO weapons, NO crowns, no runes — just the creature itself, small and chubby, with big readable features. Its later tiers grow up from exactly this body, so its body shape, face and colours must be the ones described.',
    '',
    'LAYOUT: exactly 4 columns × 2 rows = 8 creatures, each centred in its own invisible cell, reading order top row left to right, then the bottom row. All eight are the same small size and fill about 60 % of their cell:',
    ...BABY.map(([f, d], i) => `${i + 1}. ${f.toUpperCase()} — ${d}.`),
    '', STYLE('each family its own colours as described', 'No armour or gear at this tier.'), '', GROUND, '',
    'OUTPUT: one image, square, exactly 8 separate creatures, no more.'
  ].join('\n'),
  cut: { count: 8, maxPx: 384, ...gridCut(4, 2), targets: BABY.map(([f]) => `../art-sheets/concepts/${f}-line/t1`) }
}

const REROLL = [
  ['fire', 2, 'the magma-rock creature (cracked orange-red magma rock with glowing lava cracks, a flame crown on top, fierce slanted glowing yellow eyes): only a LITTLE bigger than its round baby form, still round and chubby, two stubby rock arms, short stubby feet, ONE bronze ring round its middle with a single cyan rune. No other armour'],
  ['tide', 9, 'the water-drop creature (a glossy aqua water-drop body with a curled wave crest on top, a determined frowning face, splashing water hands): big and powerful, a bronze crown of shells and coral on its head, bronze shoulder plates and bracers, three white pearl runestones with cyan runes floating around it, a cascading water mantle. It MUST keep its face, its round drop body and its wave crest — never a faceless wave'],
  ['void', 4, 'the cosmic-shell creature (a crystalline hexagonal violet shell with a swirling galaxy inside, two glowing eyes in the swirl, wispy violet tendrils hanging below instead of legs): small thick tendril arms, bronze bracers, one bronze shoulder mount carrying a small void-orb launcher. NO legs — it floats on its tendrils'],
  ['sky', 9, 'the round fluffy yellow bird (orange beak, determined frowning brow): big and mighty, LARGE spread golden wings crackling with lightning (bigger wings than any earlier tier), a bronze crown with a lightning gem, a bronze harness, three storm-cloud runestones with cyan runes floating around it']
]

const reroll = {
  id: 'family-rerolls',
  textOnly: true,
  prompt: [
    'Paint a sprite sheet of four creatures, each one a single evolution tier of a different elemental creature line in a merge game. Each must be recognisably the same creature as the rest of its line (described), only at that tier.',
    '',
    'LAYOUT: exactly 2 columns × 2 rows = 4 creatures, each centred in its own invisible cell, reading order top row left to right, then the bottom row:',
    ...REROLL.map(([f, t, d], i) => `${i + 1}. ${f.toUpperCase()} TIER ${t} of 10 — ${d}.`),
    '', STYLE('fire: ember orange and deep red; tide: aqua and ocean blue; void: cosmic violet and nebula teal; sky: sunny yellow and gold'), '', GROUND, '',
    'OUTPUT: one image, square, exactly 4 separate creatures, no more.'
  ].join('\n'),
  cut: { count: 4, maxPx: 384, ...gridCut(2, 2), targets: REROLL.map(([f, t]) => `../art-sheets/concepts/${f}-line/t${t}`) }
}

export const jobs = [t1, reroll]

// As painted (2026-12-13): the model drew a 4×3 sheet whose third row repeats
// the second, so the cut uses the 4×3 cells and blanks the duplicate row.
{
  const g = gridCut(4, 3)
  Object.assign(t1.cut, { clearRects: [...g.clearRects, [0, 690, 1024, 1024]], joinRects: g.joinRects.slice(0, 8) })
}
