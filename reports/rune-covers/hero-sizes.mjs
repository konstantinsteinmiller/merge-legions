// #9 — the recommended cover ("cover-hero": one huge magma champion on a plain
// ground) painted again at its OWN aspect for every family of sizes, never cropped
// from the 16:9 master (promotion rule: a size is cut only from its own aspect).
// Paint after the 13:12 Gemini reset:
//
//   node scripts/art/art-concepts.mjs reports/rune-covers/hero-sizes.mjs
//
// Each prompt names the 16:9 painting's look so the four read as one cover.

export const outDir = 'art-sheets/promotion/rune'

const HERO = `THE SUBJECT — ONE character only, HUGE: an evolved MAGMA CHAMPION, a chunky cute-but-fierce magma-rock golem with glowing orange lava cracks, a crown of fire with a small cyan rune gem, two flaming wings, polished bronze armour with small glowing cyan runes, a glowing lava core in its chest and big fierce happy glowing yellow eyes with a confident battle grin. Dynamic pose: lunging toward the viewer, one huge bronze-banded fist punching forward at the camera, slight low angle, three-quarter view. Its FACE is the largest, brightest, sharpest thing in the image. No other characters, no monsters, no crowd, no props.`

const GROUND = `THE BACKGROUND — deliberately PLAIN: a smooth dark slate-blue to deep navy gradient (#0e1626 to #24344f) with one soft warm orange glow behind the champion and a few floating embers and cyan sparks near it. No landscape, no buildings, no detailed scenery.`

const STYLE = `STYLE — "Rune Forge": premium hand-painted mobile game key art, thick dark outlines, rich saturated colour, soft painted shading, glowing cyan rune light and warm ember light, strong contrast between the dark plain background and the bright character. It must read as a tiny thumbnail.`

const RULES = `COVER RULES: NO text, NO letters, NO numbers, NO logo, NO UI, NO frame or border anywhere. The character is never cut by the image edge except the tips of the wings.`

const job = (id, framing, output) => ({
  id,
  textOnly: true,
  prompt: ['Paint a cover image (store thumbnail key art) for a fantasy MERGE auto-battler mobile game.', '', HERO, '', 'FRAMING:', framing, '', GROUND, '', STYLE, '', RULES, '', output].join('\n')
})

export const jobs = [
  job('cover-hero-1x1',
    '· Square store tile: the champion centred slightly right, filling about 80 % of the height; the fist reaches toward the lower-left corner.\n· Keep the TOP-LEFT corner calm (a portal badge may sit there) and some empty space low in the frame for a title added later. The plain gradient runs smoothly to every edge: no band, no strip, no floor, no horizon line.',
    'OUTPUT: one SQUARE image, 1:1 aspect ratio (for example 1080 x 1080).'),
  job('cover-hero-9x16',
    '· Tall phone portrait: the champion fills the MIDDLE of the frame, about 55 % of the height, face around 40 % from the top, wings spread wide to both sides.\n· Leave empty space above the crown and below the feet for a title and a play button added later. ONE continuous plain gradient fills the WHOLE frame edge to edge: no inner panel, no lighter rectangle, no box, no band, no strip, no floor, no horizon line.',
    'OUTPUT: one TALL portrait image, 9:16 aspect ratio (for example 1080 x 1920).'),
  job('cover-hero-2x3',
    '· Portrait poster: the champion fills about 70 % of the height, centred, face in the upper half, the punching fist coming at the viewer in the lower half.\n· Keep the bottom fifth calm plain gradient for a title added later.',
    'OUTPUT: one portrait image, 2:3 aspect ratio (for example 800 x 1200).')
]
