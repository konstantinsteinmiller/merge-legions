// Phase B (roadmap #1): the picked "Rune Forge" UI kit, the repainted enemy
// cast and the rival portraits — painted from WRITTEN layouts (the desk's
// Gemini account refuses attachments), keyed and cut by
// `node scripts/art/cut-magenta.mjs reports/smash-b/kit.mjs`.
//
//   node scripts/art/art-concepts.mjs reports/smash-b/kit.mjs [--only id] [--force]
//
// Each job's `cut` lists the elements in READING ORDER (rows top to bottom,
// left to right); the cutter finds exactly that many blobs on the magenta
// ground and writes each to `public/<target>.webp`.

export const outDir = 'art-sheets/painted/kit'

const GROUND = `BACKGROUND: one flat, pure magenta (#FF00FF) everywhere around the elements — no gradient, no vignette, no shadow on the ground, no texture, no frame or border around the picture. Every element stands alone, well apart from the others and from the picture edges, with wide magenta gaps between them. Nothing glows or fades into the magenta: every edge is crisp. NO text, NO letters, NO numbers, NO captions anywhere.`

const KIT_STYLE = `STYLE — "Rune Forge" UI kit for a cute fantasy auto-battler mobile game: deep blue-slate stone (#2a3a52 to #1a2436) inside bevelled, polished bronze frames (highlights #e0a456, shadows #6a4418), faint glowing cyan rune lines (#5fe6ff) inlaid along the frames, small faceted blue gems on corners, soft hand-painted highlights, crisp dark outlines. Premium hand-painted mobile-game interface. Flat front view, no perspective, perfectly symmetrical left-to-right, every element EMPTY (no icons, no text) because the game writes into them.`

const CREATURE_STYLE = `STYLE: cute, chunky cartoon monsters for a merge auto-battler — big heads, small sturdy bodies, thick dark outlines, bold saturated colours, glossy hand-painted shading with one soft highlight, mischievous rather than scary. Matches a cast of round cute elemental blob creatures with angry eyebrows. Full body, whole creature visible, standing on nothing (no ground, no base, no shadow).`

const grid = (cols, rows) => `LAYOUT: ${cols} columns × ${rows} rows of separate elements, ${cols * rows} in total, each centred in its own invisible cell, in exactly this reading order (top row left to right, then the next row):`

export const jobs = [
  {
    id: 'rune-kit-frames',
    textOnly: true,
    prompt: [
      'Paint a sprite sheet of game-interface parts.', '', grid(3, 2),
      '1. PANEL FRAME — a large empty square panel: a bronze bevelled border about 8 % of its width thick, a small faceted cyan-blue gem set in each of the four corners, a thin glowing cyan rune line running along the inside of the border; the interior is plain, evenly lit dark slate stone (#1c2638) with no pattern (it will be stretched).',
      '2. HUD PLATE — a wide horizontal plate, three times as wide as tall, rounded rectangle, plain dark slate interior inside a slim bronze rim with a tiny gem at each end.',
      '3. BENCH SOCKET — a square recessed slot: a quiet dark slate inset with a thin bronze rim and a darker hollow middle; low contrast, calm.',
      '4. CARD FRAME — a portrait card, 4 wide by 5 tall: bronze rim with rounded corners, a slate interior slightly lighter in the centre, a small bronze notch at the top centre.',
      '5. PORTRAIT RING — a circular bronze ring with four small rivets and a thin cyan inner glow line; the middle is plain dark slate.',
      '6. NAMEPLATE — a wide tab, four times as wide as tall: dark slate with a bronze rim and pointed bronze end caps on both sides.',
      '', KIT_STYLE, '', GROUND, '',
      'OUTPUT: one image, 4:3 landscape, exactly six separate elements.'
    ].join('\n'),
    cut: { count: 6, maxPx: 512, targets: ['images/legion/ui/panel', 'images/legion/ui/hud-plate', 'images/legion/ui/socket', 'images/legion/ui/ring', 'images/legion/ui/card', 'images/legion/ui/nameplate'] }
  },
  {
    id: 'rune-kit-buttons',
    textOnly: true,
    prompt: [
      'Paint a sprite sheet of game buttons.', '', grid(2, 2),
      '1. PRIMARY BUTTON — big, three times as wide as tall: a glowing amber-gold faceted gem slab (bright #ffd75a in the centre to deep orange #e07a10 at the edges) shaped as an elongated hexagon, set in a thick polished bronze rim, a bright white gloss streak along its upper part, a warm golden glow inside it. Empty.',
      '2. PRIMARY BUTTON, OFF — exactly the same shape and bronze rim, but the slab is dull grey-blue slate stone with no glow (the disabled state). Empty.',
      '3. SECONDARY BUTTON — two and a half times as wide as tall, a rounded hexagon of blue-slate faceted gem with a soft cyan inner glow, in a slim bronze rim. Empty.',
      '4. ROUND BUTTON — a circular slate gem in a bronze ring with a soft cyan inner glow. Empty.',
      '', KIT_STYLE, '', GROUND, '',
      'OUTPUT: one image, 4:3 landscape, exactly four separate buttons.'
    ].join('\n'),
    cut: { count: 4, maxPx: 640, targets: ['images/legion/ui/btn-primary', 'images/legion/ui/btn-primary-off', 'images/legion/ui/btn-secondary', 'images/legion/ui/btn-round'] }
  },
  {
    id: 'rune-walkers',
    textOnly: true,
    prompt: [
      'Paint a sprite sheet of six enemy monsters for a cute merge auto-battler.', '', grid(3, 2),
      'Every monster walks toward the LEFT: body and face turned to the left in a three-quarter side view.',
      '1. SLIME — a wobbly glossy blue slime blob with two big shiny eyes, angry little brows and a cheeky grin.',
      '2. CATERPILLAR — a chunky bright green caterpillar with five round segments, tiny fangs and angry brows, crawling left.',
      '3. GOBLIN — a small olive-green goblin with huge pointy ears, a crooked dagger, a ragged brown tunic, a sly grin.',
      '4. ROCK OGRE — a hulking one-eyed ogre made of grey boulders, a stone horn on its head, big stone fists.',
      '5. CENTAUR — a stocky cute centaur warrior: bald head with a topknot, bare chest, a short spear, a brown horse body.',
      '6. DRYAD — a forest dryad: bark-skinned body, antler-like branches with green leaves on her head, vine arms, a few pink flowers.',
      '', CREATURE_STYLE, '', GROUND, '',
      'OUTPUT: one image, 4:3 landscape, exactly six separate monsters, each about the same size.'
    ].join('\n'),
    cut: { count: 6, maxPx: 256, targets: ['enemies/slime2_256x256', 'enemies/caterpillar_256x256', 'enemies/goblin_256x256', 'enemies/ogre_256x256', 'enemies/centaur_256x256', 'enemies/dryad_256x256'] }
  },
  {
    id: 'rune-bosses',
    textOnly: true,
    prompt: [
      'Paint a sprite sheet of six BOSS monsters for a cute merge auto-battler.', '', grid(3, 2),
      'Every boss faces the LEFT: body and face turned to the left in a three-quarter side view. Bigger and more armoured than ordinary monsters, still cute.',
      '1. SLIME TOWER — three glossy slime blobs stacked into a wobbly tower (green at the bottom, teal in the middle, blue on top), each with eyes, the top one wearing a tiny crown.',
      '2. ORC WARLORD — a big green orc with tusks, a horned iron helmet, spiked bronze shoulder plates and a heavy double axe.',
      '3. FIRE DRAGON — a chubby red-orange dragon with small wings, golden belly scales and a puff of ember from its mouth.',
      '4. TROLL — a huge mossy green troll with tusks, a fur loincloth and a spiked wooden club.',
      '5. SAND WORM — a giant purple segmented worm reared up in an S curve, a round mouth ringed with teeth, a short stub tail at the bottom (no ground).',
      '6. SILVER DRAGON — a chubby silver-blue dragon with icy crystal spikes on its back and frosty breath.',
      '', CREATURE_STYLE, '', GROUND, '',
      'OUTPUT: one image, 4:3 landscape, exactly six separate bosses, each about the same size.'
    ].join('\n'),
    cut: { count: 6, maxPx: 256, targets: ['enemies/bosses/slime-tower_256x256', 'enemies/bosses/orc_256x256', 'enemies/bosses/fire-dragon_256x256', 'enemies/bosses/troll_256x256', 'enemies/bosses/worm_256x256', 'enemies/bosses/silver-dragon_256x256'] }
  },
  {
    id: 'rune-rivals',
    textOnly: true,
    prompt: [
      'Paint a sprite sheet of six rival warlord portraits for a cute fantasy auto-battler.', '', grid(3, 2),
      'Each is a head-and-shoulders bust, facing the viewer, cut off in a soft round shape at the bottom (no frame, no ring, no background disc).',
      '1. an orc warlord with tusks, a scar and a horned iron helmet, smirking.',
      '2. a goblin chief with huge ears, a feathered headband and a sly grin.',
      '3. a dryad queen with a bark face, a crown of antler branches and green leaves.',
      '4. a troll chieftain with tusks, mossy hair and a bone necklace.',
      '5. a centaur captain with a topknot, war paint and a bronze shoulder guard.',
      '6. a hooded void warlock with glowing violet eyes under a dark hood and a small violet rune on the forehead.',
      '', CREATURE_STYLE.replace('Full body, whole creature visible, standing on nothing (no ground, no base, no shadow).', 'Busts only.'), '', GROUND, '',
      'OUTPUT: one image, 4:3 landscape, exactly six separate portraits, each about the same size.'
    ].join('\n'),
    cut: { count: 6, maxPx: 256, targets: ['images/legion/rivals/orc', 'images/legion/rivals/goblin', 'images/legion/rivals/dryad', 'images/legion/rivals/troll', 'images/legion/rivals/centaur', 'images/legion/rivals/warlock'] }
  }
]
