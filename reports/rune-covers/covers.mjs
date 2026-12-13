// Roadmap #9 (= #120 in Rune Forge) — four painted cover scenarios, 16:9 first.
// A cover keeps its OWN painted ground (no magenta), carries no text, no UI and
// no logo: the logo is composited per size afterwards, never top-left (the
// CrazyGames banner sits there, up to the middle of the width).
// The winning scenario is then painted again at 1:1, 9:16 and 2:3.
//
//   node scripts/art/art-concepts.mjs reports/rune-covers/covers.mjs [--only id] [--force]

export const outDir = 'art-sheets/promotion/rune'

const CAST = `THE ARMY (the player's creatures, all cute and chunky, armour of polished bronze with small glowing cyan runes): a MAGMA GOLEM (cracked orange-red magma rock body with glowing lava cracks, a flame crown, fierce slanted glowing yellow eyes, bronze arm bands), an ICE WHIRLWIND spirit (a swirling tornado of ice and snow with a pale frosty face and orbiting ice shards, a bronze crown of ice), a STONE GOLEM (a chunky brown rock golem with a glowing cyan heart rune in its chest and a cyan halo), a TIDE SPIRIT (an aqua water-drop creature with a grumpy face swirling a cyan water orb), a golden GRIFFIN CHICK (a fluffy yellow bird with bronze wing armour).`

const STYLE = `STYLE — "Rune Forge": premium hand-painted mobile game key art, thick dark outlines, rich saturated colour, soft painted shading, glowing cyan rune light and warm ember light, strong contrast between a dark slate-blue background and bright characters. Big readable shapes: the picture must still read as a tiny thumbnail.`

const RULES = `COVER RULES:
· NO text, NO letters, NO numbers, NO logo, NO UI, NO buttons, NO frame or border anywhere.
· One clear focal point; the main character's FACE is large and expressive.
· Keep the TOP-LEFT quarter free of important detail (a store banner covers it).
· Keep a calmer, darker area in the lower centre for a title added later.
· A full painted background edge to edge (no flat colour ground, no magenta).`

const cover = (id, scene) => ({
  id,
  textOnly: true,
  prompt: [
    'Paint a cover image (store thumbnail key art) for a fantasy MERGE auto-battler mobile game: the player merges two identical creatures into a stronger one and sends the army to fight monsters that pour out of a red portal vortex.', '',
    'THE SCENE:', scene, '', CAST, '', STYLE, '', RULES, '',
    'OUTPUT: one WIDE landscape image, 16:9 aspect ratio (for example 1920 x 1080).'
  ].join('\n')
})

export const jobs = [
  cover('cover-merge-burst', [
    '· The MERGE moment, filling the centre: two identical small magma golems leap at each other from left and right and fuse in a blinding cyan-and-gold burst of rune light; out of the burst a much BIGGER, fiercer magma golem with flaming wings and full bronze armour bursts toward the viewer, roaring, fists raised.',
    '· Behind, small and out of focus: the rest of the army cheering on a dark stone battlefield; a red portal vortex glows on the far right horizon.'
  ].join('\n')),
  cover('cover-boss-portal', [
    '· Scale and danger: a HUGE chubby fire dragon in iron armour with glowing red runes bursts out of a swirling red portal vortex on the RIGHT half, mouth open in a roar (no fire breath).',
    '· In the lower LEFT foreground, seen from behind and the side, the small brave army faces it in a line: magma golem, ice whirlwind, stone golem, tide spirit, griffin chick, their bronze armour and cyan runes glowing; the magma golem in front turns its head to the viewer with a fierce grin. NO name labels, captions or name plates under or above any unit; the top-left corner is open sky or glow, never a dark band.'
  ].join('\n')),
  cover('cover-champion', [
    '· A hero close-up: ONE big evolved MAGMA CHAMPION fills the right two thirds, three-quarter view, charging toward the viewer: a towering magma-rock golem with flaming wings, a crown of fire, full polished bronze armour with glowing cyan runes, a glowing lava core in its chest, a fierce happy battle grin, one huge fist pulled back.',
    '· Behind it, smaller: the ice whirlwind and the stone golem charging along, and goblin and orc foes tumbling away; embers and cyan sparks in the air.'
  ].join('\n')),
  cover('cover-evolution', [
    '· Growth you can see: one creature line evolving from LEFT to RIGHT in five steps that get bigger each time, standing on a rising stone stair of a rune forge: a tiny round magma pebble with a flame crown → a small magma imp with one bronze ring → a magma brute with bronze arm bands → a winged magma knight → a HUGE magma champion with flaming wings, crown of fire and full bronze armour on the right, glowing with cyan runes and lava light.',
    '· Cyan merge sparks link each step to the next. Warm forge glow from below, dark slate stone hall behind.'
  ].join('\n')),
  // Owner 2026-12-13: "a big hero character on a rather plain background, so the hero stands out and is recognizable on a
  // small game tile". Poki: one clear foreground object, dynamic pose, no text; close-ups fill 40 %+ of the frame.
  {
    id: 'cover-hero',
    textOnly: true,
    prompt: [
      'Paint a cover image (store thumbnail key art) for a fantasy MERGE auto-battler mobile game.', '',
      'THE SUBJECT — ONE character only, HUGE: an evolved MAGMA CHAMPION, a chunky cute-but-fierce magma-rock golem with glowing orange lava cracks, a crown of fire, two flaming wings, polished bronze armour with small glowing cyan runes, a glowing lava core in its chest and big fierce happy glowing yellow eyes with a confident battle grin. Dynamic pose: lunging toward the viewer, one huge bronze-banded fist punching forward at the camera, slight low angle, three-quarter view.',
      '· It fills about 70 % of the picture height and stands in the RIGHT-CENTRE; its FACE is the largest, brightest, sharpest thing in the image.',
      '· No other characters, no monsters, no crowd, no props.', '',
      'THE BACKGROUND — deliberately PLAIN: a smooth dark slate-blue to deep navy gradient (#0e1626 to #24344f) with one soft warm orange glow behind the champion and a few floating embers and cyan sparks near it. No landscape, no buildings, no detailed scenery.', '',
      STYLE, '',
      RULES, '',
      'OUTPUT: one WIDE landscape image, 16:9 aspect ratio (for example 1920 x 1080).'
    ].join('\n')
  }
]
