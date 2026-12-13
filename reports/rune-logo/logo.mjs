// Roadmap #8 — a new "Merge Legions" title logo in the Rune Forge style.
// Three genuinely different directions, one picture each (text-only desk).
// The pick becomes the master: node scripts/logo/build-logo.mjs --master <file>
//
//   node scripts/art/art-concepts.mjs reports/rune-logo/logo.mjs [--only id] [--force]

export const outDir = 'art-sheets/logo/rune'

const WORDS = `THE WORDS — the most important rule, check every letter:
· Exactly two words: "MERGE" and "LEGIONS", spelled M-E-R-G-E and L-E-G-I-O-N-S, in capital letters.
· NO other text anywhere: no tagline, no subtitle, no numbers, no signature, no watermark.
· Every letter separate, complete and readable; never drop, double, fuse or invent a letter.`

const STYLE = `STYLE — "Rune Forge", the game's UI look: forged POLISHED BRONZE (highlights #e0a456, mid #b8782e, shadows #6a4418) and dark slate-blue stone (#1e2b42 to #33445f), with thin glowing CYAN rune lines (#5fe6ff) and small faceted blue gems. Hand-painted premium mobile game logo art: bold dark outlines (#141a26), chunky readable silhouette, soft painted shading with one crisp highlight per shape, gentle bevels. It must still read at 128 px wide on a phone, so no fine filigree.`

const GROUND = `BACKGROUND: every pixel that is not the logo is ONE flat pure magenta #FF00FF (red 255, green 0, blue 255), edge to edge. Not transparent (no checkerboard), not pink, not a gradient, no card or panel behind the logo, no drop shadow, no sparks or glow spilling onto the magenta. One thick near-black sticker outline runs round the whole logo, and the magenta touches it on every side. No magenta or pink inside the logo.`

const OUT = `SIZE: the logo spans about 92 % of the width, centred, never cut by an edge.
OUTPUT: one square image (1:1), exactly ONE logo, nothing else.`

const logo = (id, design) => ({
  id,
  textOnly: true,
  prompt: [
    'Paint the title logo of a fantasy merge auto-battler mobile game called "MERGE LEGIONS".', '',
    WORDS, '', 'THE DESIGN:', design, '', STYLE, '', GROUND, '', OUT
  ].join('\n')
})

export const jobs = [
  logo('logo-forge-plaque', [
    '· "LEGIONS" is the big word: huge chunky chiselled letters of dark slate stone, each letter rimmed with a polished bronze edge and a glowing cyan rune line carved down its middle.',
    '· "MERGE" sits above it, smaller, in solid polished bronze letters with a deep bevel, on a short bronze ribbon-plate with two rivets.',
    '· Behind the words: a bronze-rimmed hexagonal stone shield with a glowing cyan rune circle, two crossed short swords behind the shield, their hilts and tips showing.',
    '· Solid, heavy, forged: a war-banner logo.'
  ].join('\n')),
  logo('logo-mascots', [
    '· The two words stacked: "MERGE" on top, "LEGIONS" below and bigger, both in fat rounded fantasy letters of polished bronze with a cyan glowing rune inlay running through each letter and a thick dark 3D edge underneath.',
    '· Two cute mascot creatures lean on the words: on the LEFT a tiny round orange-red MAGMA-ROCK creature with glowing lava cracks, a little flame crown and fierce slanted yellow eyes, peeking over the "M"; on the RIGHT a small swirling ICE WHIRLWIND with a pale frosty face and two ice shards orbiting it, hugging the "S".',
    '· Playful and friendly, like a top casual mobile game logo, still clearly fantasy-battle.'
  ].join('\n')),
  logo('logo-merge-spark', [
    '· "MERGE" and "LEGIONS" on one bold arched line or stacked (MERGE above), in sharp heavy fantasy capitals of polished bronze with bright gold highlights and a thick dark extrusion.',
    '· Between and behind the words: two halves of a round bronze rune medallion clashing together into ONE, with a bright cyan burst of light and short cyan sparks where they fuse — the moment of a merge.',
    '· The cyan burst stays inside the black sticker outline (no glow on the magenta). Energetic and bright.'
  ].join('\n'))
]
