// Re-roll of sky T6 (fighter-146, owner 2026-12-13): the line sheet's cut kept
// magenta between the feathers and lost the tip of its left wing. One creature,
// alone on its picture, so nothing reaches a neighbour or an edge.
//
//   node scripts/art/art-concepts.mjs reports/family-lines/reroll-sky6.mjs [--force]
//   node scripts/art/cut-magenta.mjs reports/family-lines/reroll-sky6.mjs
//   python reports/family-lines/install-units.py --only=146
import { GROUND, STYLE } from './rune.mjs'

export const outDir = 'art-sheets/painted/families'

export const jobs = [{
  id: 'sky-t6-reroll',
  textOnly: true,
  prompt: [
    'Paint ONE creature: tier 6 of 10 of the sky family of a merge game — a round fluffy YELLOW BIRD (orange beak, determined frowning brow; its fluffy wing tufts have grown into real golden wings).',
    'At this tier: a full bronze harness across its chest with one faceted blue gem, both wings spread wide with crackling white-gold lightning in the wing tips, little orange talons. It stays this same round yellow bird — never an eagle, a harpy or a humanoid.',
    'BOTH WINGS COMPLETE: every feather of both wings, tip to tip, is inside the picture, with a wide magenta margin all round (the creature fills about 70 % of the picture width). No lightning bolt leaves the wing tips by more than a little.',
    '', STYLE('sunny yellow #ffcf2e, gold #ffb020, warm brown #8a5a05'), '', GROUND, '',
    'OUTPUT: one image, square, exactly 1 creature, centred.'
  ].join('\n'),
  cut: { count: 1, maxPx: 384, dilate: 3, keepEnclosed: true, targets: ['../art-sheets/concepts/sky-line/t6'] }
}]
