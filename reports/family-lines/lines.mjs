// Roadmap #6 — the other seven family evolution lines, tiers 2–10, Rune Forge
// style, one 3×3 sheet each (concepts: reports/family-lines/concepts.md).
// T1 of every family is its existing unit, kept as is. Fire: ./fire.mjs.
//
//   node scripts/art/art-concepts.mjs reports/family-lines/lines.mjs [--only id] [--force]
//   node scripts/art/cut-magenta.mjs reports/family-lines/lines.mjs [--only id] [--dry]

export const outDir = 'art-sheets/painted/families'

const STYLE = (colours) => `STYLE — "Rune Forge": cute, chunky, readable creatures for a merge auto-battler mobile game, three-quarter front view facing the viewer, thick dark outlines (#141a26), soft hand-painted shading with one bright highlight, saturated family colours (${colours}). Armour and gear are polished BRONZE (highlights #e0a456, shadows #6a4418) with small glowing CYAN rune lines (#5fe6ff) and faceted blue gems. Premium hand-painted mobile game art. Full body, no ground, no shadow, no background disc, no pedestal.`

const GROUND = `BACKGROUND: one flat pure magenta (#FF00FF) everywhere around the creatures — the same single magenta in every part of the picture, no tiles, no bands, no gradient, no frame, no grid lines, no dividers. Every creature stands alone, well apart from the others and from the picture edges, with wide magenta gaps. Crisp edges, nothing glows or fades into the magenta. NO text, NO letters, NO numbers, NO captions, NO labels anywhere in the picture.`

const spine = (t1, keep, never) => `THE CREATURE LINE (one creature growing up — the most important rule): every tier is the SAME creature as tier 1, only older, bigger and better equipped. Tier 1 (already exists, not painted here) is ${t1}. EVERY tier keeps exactly these: ${keep}. ${never} Tier 2 stays small and close to tier 1 (only a little bigger, the first bronze ring); limbs and armour grow gradually from tier to tier.`

export const LINES = [
  {
    id: 'frost', colours: 'ice white #eaf8ff, frost blue #8fd3ff, deep blue #1f5a8a',
    t1: 'a small swirling WHIRLWIND of ice and snow with a pale frosty face (glowing pale-blue eyes, a little "o" mouth) and two small ice shards orbiting it',
    keep: 'the swirling ice-whirlwind body, the pale frosty face with glowing pale-blue eyes, ice shards orbiting it',
    never: 'Never turn it into a different creature (no yeti, no ice golem, no humanoid wizard with legs): the whirlwind IS the creature, gear floats on or is held by the whirlwind.',
    tiers: [
      'a fuller whirlwind, two orbiting shards, a bronze ring with a cyan rune round its swirl',
      'small ice hands formed from the shards',
      'an upright whirlwind torso, a bronze shoulder guard, an ice-crystal staff',
      'bronze bracers on the ice hands, the staff topped with a rune gem',
      'a bronze circlet and harness, a ring of snowstorm swirling round its base',
      'taller, an ice-crystal mantle, two staffs of shards orbiting it',
      'a bronze crown of icicles, a frozen rune halo forming behind it',
      'a towering ice storm, three frozen runestones floating around it',
      'a mighty titan whirlwind with a glacier crown and a ring of floating runestones'
    ]
  },
  {
    id: 'stone', colours: 'warm grey stone #a89a86, sandstone #c8a97e, dark earth #5c4a38',
    t1: 'a squat carved grey BOULDER with a stern frowning face (heavy brow, gritted teeth) and a short stone peg sticking out of its side',
    keep: 'the carved boulder body, the stern heavy-browed face with gritted teeth, the stone peg on its side',
    never: 'Never turn it into a different creature (no humanoid stone knight with a separate head): the boulder IS the creature, armour is bolted onto the stone.',
    tiers: [
      'a bigger boulder, a bronze band with a cyan rune round its middle',
      'stubby stone arms and legs',
      'upright, a bronze-rimmed tower shield',
      'bronze pauldrons, the side peg grown into a short pillar club',
      'full bronze plates bolted onto the stone, a great shield',
      'bigger, moss and crystals on its back, a stone hammer',
      'a bronze crown carved into its brow, cyan runes glowing in its cracks',
      'towering, three boulder runestones floating around it',
      'a living mountain titan with a rune halo and a glowing crystal heart'
    ]
  },
  {
    id: 'tide', colours: 'aqua #6fe0ff, ocean blue #2fa8f0, deep sea #0c3f6a',
    t1: 'a glossy WATER DROP with a curled wave crest on top, a determined little face, and splashing droplet hands at its sides',
    keep: 'the glossy water-drop body, the curled wave crest, the determined face, the splashing droplet hands',
    never: 'Never turn it into a different creature (no mermaid, no fish, no humanoid priestess with legs): the water drop IS the creature.',
    tiers: [
      'a bigger drop, a bronze collar with a cyan rune',
      'little water arms holding a small shell',
      'an upright water body, a bronze shoulder clasp, a coral staff',
      'bronze bracers, a floating bubble shield',
      'a bronze harness, a halo of bubbles, the coral staff topped with a rune pearl',
      'taller, a cascading water mantle',
      'a bronze crown of shells and coral, pearls orbiting it',
      'a towering wave body, three pearl runestones floating around it',
      'a mighty titan of living sea water, a glowing whirlpool core, a rune halo'
    ]
  },
  {
    id: 'sky', colours: 'sunny yellow #ffcf2e, gold #ffb020, warm brown #8a5a05',
    t1: 'a round fluffy YELLOW CHICK with an orange beak, a determined frowning brow and fluffy wing tufts at its sides',
    keep: 'the round fluffy yellow bird body, the orange beak, the determined frowning brow, the fluffy wing tufts (growing into wings)',
    never: 'Never turn it into a different creature (no eagle with a different head, no harpy, no humanoid archer): it stays this same round yellow bird.',
    tiers: [
      'a bigger chick, a bronze collar with a cyan rune',
      'real wing feathers appear, little talons',
      'stands upright, a bronze shoulder pad, a small feather bow',
      'bronze bracers and a small bronze helmet',
      'a full bronze harness, crackling lightning in its wing tips',
      'bigger, long sweeping wings, a great lightning bow',
      'a bronze crown with a lightning gem, crackling golden feathers',
      'towering, three storm-cloud runestones floating around it',
      'a mighty thunderbird titan of storm and gold, a rune halo of lightning'
    ]
  },
  {
    id: 'wild', colours: 'deep blue #3a4fc8, crystal violet #8f7bff, leaf green #7fd66a',
    t1: 'a round deep-blue DROP-shaped creature with two faceted blue crystal leaf-wings, a calm face, and a little crescent-moon mark on its pointed head',
    keep: 'the round deep-blue drop body, the faceted crystal leaf-wings, the crescent-moon mark on its head, the calm face',
    never: 'Never turn it into a different creature (no elf, no deer, no humanoid ranger with a new head): the blue drop with crystal wings IS the creature.',
    tiers: [
      'a bigger drop, a bronze ring with a cyan rune, the wings a little bigger',
      'little vine arms and legs',
      'upright, a bronze shoulder leaf, a thorn spear',
      'bronze bracers, fuller crystal wings',
      'a bronze harness, twin thorn blades',
      'taller, antler-like crystal growths on its head',
      'a bronze crown of crystal leaves, the moon mark glowing',
      'towering, three crystal-leaf runestones floating around it',
      'a mighty titan of crystal and vine with a full-moon halo'
    ]
  },
  {
    id: 'curio', colours: 'paper cream #f3ead2, scarf red #e2463a, teal #3fd8c0',
    t1: 'a folded ORIGAMI-CRYSTAL body (cream paper facets, a pointed top), a sly toothy grin, and a red scarf fluttering behind it',
    keep: 'the folded cream origami-crystal body, the sly toothy grin, the red scarf',
    never: 'Never turn it into a different creature (no human magician, no paper bird as the main body): the folded crystal IS the creature.',
    tiers: [
      'a bigger fold, a bronze clasp with a cyan rune on its scarf',
      'little folded paper arms',
      'upright, a bronze shoulder fold, a paper fan',
      'bronze bracers, folded glyph cards floating beside it',
      'a bronze harness, the scarf now a long red cape, a rune-paper staff',
      'taller, small paper cranes orbiting it',
      'a bronze crown of folded crystal',
      'towering, three paper runestones floating around it',
      'a mighty titan of folded crystal and paper cranes with a rune halo'
    ]
  },
  {
    id: 'void', colours: 'cosmic violet #a66cff, nebula teal #3fe0c8, deep night #2a1450',
    t1: 'a crystalline hexagonal SHELL with a swirling cosmic galaxy inside it, two glowing eyes in the swirl, and wispy violet tendrils hanging below',
    keep: 'the crystalline shell body with the swirling cosmic galaxy inside, the glowing eyes in the swirl, the wispy tendrils below',
    never: 'Never turn it into a different creature (no octopus, no ghost, no humanoid gunner): the cosmic shell IS the creature.',
    tiers: [
      'a bigger shell, a bronze rim band with a cyan rune',
      'the tendrils thicken into small arms',
      'upright, a bronze shoulder mount, a small void-orb launcher',
      'bronze bracers, a bigger launcher',
      'a bronze harness, two launchers, the galaxy swirl brighter',
      'bigger, the shell opens a little with a galaxy glowing inside',
      'a bronze crown of shell spikes, dark stars orbiting it',
      'towering, three void runestones floating around it',
      'a mighty titan shell around a black-hole core with a rune halo'
    ]
  }
]

// Every sheet is a clean 3×3 on 1024×1024 (as fire was): thin cleared lines
// between the cells and every blob inside one cell joined (floating runestones).
const N = 3, W = 1024, C = W / N
const gridCut = {
  dilate: 1,
  clearRects: [1, 2].flatMap((k) => [[Math.round(k * C) - 6, 0, Math.round(k * C) + 6, W], [0, Math.round(k * C) - 6, W, Math.round(k * C) + 6]]),
  joinRects: Array.from({ length: N * N }, (_, i) => [Math.round((i % N) * C), Math.round(Math.floor(i / N) * C), Math.round((i % N + 1) * C), Math.round((Math.floor(i / N) + 1) * C)])
}

export const jobs = LINES.map((L) => ({
  id: `${L.id}-line-t2-t10`,
  textOnly: true,
  prompt: [
    `Paint a sprite sheet of nine evolution tiers (tier 2 to tier 10) of ONE ${L.id} creature for a merge game: each tier is the tier before it, grown bigger and stronger.`,
    '', spine(L.t1, L.keep, L.never), '',
    'LAYOUT: exactly 3 columns × 3 rows = 9 creatures, each centred in its own invisible cell, reading order top row left to right, then the next rows. Every creature is DIFFERENT (a later tier), never paint one twice. Each tier is visibly bigger than the one before:',
    ...L.tiers.map((t, i) => `${i + 1}. TIER ${i + 2} — ${t}.`),
    '', STYLE(L.colours), '', GROUND, '',
    'OUTPUT: one image, square, exactly 9 separate creatures, no more.'
  ].join('\n'),
  cut: { count: 9, maxPx: 384, ...gridCut, targets: Array.from({ length: 9 }, (_, i) => `../art-sheets/concepts/${L.id}-line/t${i + 2}`) }
}))
