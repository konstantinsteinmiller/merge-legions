// Roadmap #6 — the six cross-family FUSION lines, five tiers each, Rune Forge
// style, one sheet per line (concepts: reports/family-lines/concepts.md § Fusion lines).
// A fusion creature is ONE new creature that visibly carries BOTH parents'
// tier-1 spines; it starts as strong as a mid-tier family unit (upright, first
// bronze plates) and grows to a titan at tier 5.
//
//   node scripts/art/art-concepts.mjs reports/family-lines/fusion.mjs [--only id] [--force]
//   node scripts/art/cut-magenta.mjs reports/family-lines/fusion.mjs [--only id] [--dry]

export const outDir = 'art-sheets/painted/families'

const STYLE = (colours) => `STYLE — "Rune Forge": cute, chunky, readable creatures for a merge auto-battler mobile game, three-quarter front view facing the viewer, thick dark outlines (#141a26), soft hand-painted shading with one bright highlight, saturated colours (${colours}). Armour and gear are polished BRONZE (highlights #e0a456, shadows #6a4418) with small glowing CYAN rune lines (#5fe6ff) and faceted blue gems. Premium hand-painted mobile game art. Full body, no ground, no shadow, no background disc, no pedestal.`

const GROUND = `BACKGROUND: one flat pure magenta (#FF00FF) everywhere around the creatures — the same single magenta in every part of the picture, no tiles, no bands, no gradient, no frame, no grid lines, no dividers. Every creature stands alone, well apart from the others and from the picture edges, with wide magenta gaps. Crisp edges, nothing glows or fades into the magenta. NO text, NO letters, NO numbers, NO captions, NO labels anywhere in the picture.`

const spine = (L) => `THE FUSION (the most important rule): this creature is born from merging two families, and EVERY tier must show BOTH parents at a glance. Parent A: ${L.a}. Parent B: ${L.b}. The fusion is ONE creature (never two creatures side by side, never a rider on a mount): ${L.body}. EVERY tier keeps exactly these: ${L.keep}. ${L.never} All five tiers are the SAME creature growing up: each tier is the one before plus size, armour and power.`

export const FUSIONS = [
  {
    id: 'phoenix', parents: 'ember × sky', name: 'Phoenix',
    colours: 'sunny yellow #ffcf2e, flame orange #ff7a1a, magma red #c8321e, glowing lava gold #ffd36a',
    a: 'EMBER — a cracked dark magma-rock body glowing orange in the cracks, a crown of flames, fierce slanted eyes',
    b: 'SKY — a round fluffy yellow bird with an orange beak, a determined frowning brow and fluffy wing tufts',
    body: 'a round yellow bird whose breast and back are cracked magma rock glowing in the cracks, a crest of real flames on its head, and wings whose feather tips burn',
    keep: 'the round yellow bird shape with the orange beak, the cracked glowing magma breast, the flame crest, the burning wing tips, fierce slanted eyes under a frowning brow',
    never: 'Never turn it into a plain eagle, a humanoid or a rock golem with wings.',
    tiers: [
      'a chunky fire-chick standing upright, small flame-tipped wings, a bronze collar with one cyan rune',
      'real burning wings spread a little, bronze shoulder guards, bronze-capped talons',
      'bigger, a bronze chest harness over the magma breast, a long tail of flame feathers, a small flame bow held in one wing',
      'large sweeping wings of fire, a bronze crown with a sun gem set into its flame crest, two floating rune stones',
      'a towering sun-phoenix titan, huge blazing wings spread wide, a glowing sun-bright magma core in its breast, a halo of rune stones'
    ]
  },
  {
    id: 'frostfire', parents: 'ember × frost', name: 'Frostfire',
    colours: 'magma red #c8321e, flame orange #ff7a1a, ice white #eaf8ff, frost blue #8fd3ff',
    a: 'EMBER — a cracked dark magma-rock body glowing orange in the cracks, a crown of flames, fierce slanted eyes',
    b: 'FROST — a swirling whirlwind of ice and snow with a pale frosty face and small ice shards orbiting it',
    body: 'a cracked magma-rock core whose LEFT half burns with orange flames and whose RIGHT half is wrapped in a swirling frost whirlwind with orbiting ice shards; one eye glows orange, the other pale blue',
    keep: 'the magma-rock core split fire-left / ice-right, the flame crown on the fire side and an icicle crown on the ice side, the orange eye and the pale-blue eye, ice shards orbiting the ice side',
    never: 'Never paint two separate creatures, a plain fire creature or a plain ice creature: both halves are always on the one body.',
    tiers: [
      'a squat split-element rock with stubby arms (one flaming fist, one ice fist), a bronze band with a cyan rune round its middle',
      'upright, a bronze shoulder plate on each side, a small shield that is half fire half ice',
      'bigger, a bronze harness, a long staff with a flame on one end and an ice crystal on the other',
      'a bronze crown that burns on one side and is frozen on the other, a ring of flames and ice shards circling it, two floating rune stones',
      'a towering frostfire titan, a blazing fire wing on one side and a glacier wing on the other, a swirling fire-and-ice halo of rune stones'
    ]
  },
  {
    id: 'tempest', parents: 'tide × sky', name: 'Tempest',
    colours: 'aqua #6fe0ff, ocean blue #2fa8f0, sunny yellow #ffcf2e, storm white #f4fbff',
    a: 'TIDE — a glossy water-drop body with a curled wave crest on top, a determined face and splashing droplet hands',
    b: 'SKY — a round fluffy yellow bird with an orange beak, a determined frowning brow and fluffy wing tufts',
    body: 'a round bird made of glossy blue water with a yellow beak and a curled wave crest on its head, its wings made of splashing water edged with crackling yellow lightning',
    keep: 'the round water-bird body, the orange-yellow beak, the curled wave crest, the splashing water wings edged with yellow lightning, the determined frowning brow',
    never: 'Never turn it into a fish, a mermaid, a plain yellow bird or a humanoid.',
    tiers: [
      'a round water-chick with small splashing wings, a bronze collar with a cyan rune',
      'bigger water wings with little lightning sparks, bronze shoulder clasps, a bubble shield',
      'upright, a bronze harness, a rolling storm cloud under its feet, a trident of lightning',
      'great sweeping wings of wave and lightning, a bronze crown with a pearl, two floating rune stones',
      'a towering tempest titan, a hurricane of sea water swirling round it, huge storm wings crackling with lightning, a rune halo'
    ]
  },
  {
    id: 'glacier', parents: 'frost × tide', name: 'Glacier',
    colours: 'ice white #eaf8ff, frost blue #8fd3ff, aqua #6fe0ff, deep sea #0c3f6a',
    a: 'FROST — a swirling whirlwind of ice and snow with a pale frosty face and small ice shards orbiting it',
    b: 'TIDE — a glossy water-drop body with a curled wave crest on top, a determined face and splashing droplet hands',
    body: 'a big glossy water-drop body that is half frozen into clear faceted ice, a frozen wave crest on top, snowflakes and ice shards swirling round it',
    keep: 'the water-drop shape half frozen into faceted ice, the frozen curled wave crest, the determined face with glowing pale-blue eyes, ice shards orbiting it',
    never: 'Never turn it into a yeti, an ice golem with a separate head, a fish or a humanoid.',
    tiers: [
      'a half-frozen water drop with little ice hands, a bronze collar with a cyan rune',
      'bigger, upright, a bronze shoulder clasp, a frozen-wave shield',
      'a bronze harness, a long ice spear tipped with a rune gem, a frost mist round its base',
      'a bronze crown of icicles and shells, a frozen wave curling over its head, two floating rune stones',
      'a towering glacier titan, a frozen tidal wave rising behind it, a glowing ice-blue core, a halo of rune stones'
    ]
  },
  {
    id: 'grove', parents: 'stone × wild', name: 'Grovewarden',
    colours: 'warm grey stone #a89a86, dark earth #5c4a38, crystal violet #8f7bff, leaf green #7fd66a',
    a: 'STONE — a squat carved grey boulder with a stern heavy-browed face, gritted teeth and a stone peg on its side',
    b: 'WILD — a round deep-blue drop-shaped creature with two faceted blue crystal leaf-wings and a crescent-moon mark on its head',
    body: 'a carved grey boulder with the stern heavy-browed face, overgrown with vines and moss, two faceted blue crystal leaf-wings growing from its back and a glowing crescent-moon mark on its brow',
    keep: 'the carved boulder body, the stern face with gritted teeth, the vines and moss, the two blue crystal leaf-wings on its back, the glowing crescent-moon mark',
    never: 'Never turn it into a tree, an elf, a deer or a humanoid stone knight with a separate head.',
    tiers: [
      'a squat mossy boulder with stubby arms, small crystal wings, a bronze band with a cyan rune',
      'upright, bronze pauldrons, a stone shield wrapped in vines',
      'bigger, a bronze harness, a stone hammer with crystal leaves sprouting from it, flowers in the moss',
      'a bronze crown carved into its brow with the moon mark glowing in it, big crystal wings, two floating rune stones',
      'a towering living-hill titan, a small tree growing on its shoulders, huge crystal wings, a full-moon rune halo'
    ]
  },
  {
    id: 'starfold', parents: 'curio × void', name: 'Starfold',
    colours: 'paper cream #f3ead2, scarf red #e2463a, cosmic violet #a66cff, nebula teal #3fe0c8',
    a: 'CURIO — a folded cream origami-crystal body with a pointed top, a sly toothy grin and a red scarf',
    b: 'VOID — a crystalline hexagonal shell with a swirling cosmic galaxy inside it, glowing eyes in the swirl and wispy violet tendrils below',
    body: 'a folded cream origami-crystal body whose facets open like windows onto a swirling violet galaxy inside, a sly toothy grin, a red scarf, and wispy violet tendrils hanging below',
    keep: 'the folded cream origami facets with the galaxy showing inside, the sly toothy grin, the red scarf, the violet tendrils below, small stars drifting round it',
    never: 'Never turn it into a human magician, a paper bird, an octopus or a ghost.',
    tiers: [
      'a small folded star-crystal with the galaxy peeking through, a bronze clasp with a cyan rune on its red scarf',
      'little folded arms, a bronze shoulder fold, folded star cards floating beside it',
      'upright, the scarf now a long red cape, a bronze harness, a staff topped with a tiny swirling galaxy',
      'bigger, its facets opened wide on a bright galaxy, a bronze crown of folded crystal, paper cranes and two rune stones orbiting it',
      'a towering starfold titan, unfolded like a great paper star around a blazing galaxy core, a halo of rune stones and paper cranes'
    ]
  }
]

// Layout 3 + 2 on a square sheet: tiers 1–3 across the top half, 4–5 centred
// across the bottom half. Every blob inside one region is joined (floating rune stones).
const W = 1024, H2 = W / 2, C3 = W / 3
const joinRects = [
  ...[0, 1, 2].map((k) => [Math.round(k * C3), 0, Math.round((k + 1) * C3), H2]),
  [0, H2, H2, W], [H2, H2, W, W]
]

// Grove (as painted 2026-12-13): T5's moon rises above the middle into T3's
// cell, so its rows split at y = 440; T2 and T3 stand 10 px apart (x ≈ 670)
// and the moon's glow nears T3, so both gaps are cleared first.
const SPLIT = 440
const groveJoin = [
  ...[0, 1, 2].map((k) => [Math.round(k * C3), 0, Math.round((k + 1) * C3), SPLIT]),
  [0, SPLIT, H2, W], [H2, SPLIT, W, W]
]

export const jobs = FUSIONS.map((L) => ({
  id: `fusion-${L.id}-t1-t5`,
  textOnly: true,
  prompt: [
    `Paint a sprite sheet of five evolution tiers (tier 1 to tier 5) of ONE fusion creature for a merge game, born from merging the ${L.parents.toUpperCase()} families: each tier is the tier before it, grown bigger and stronger.`,
    '', spine(L), '',
    'LAYOUT: exactly 5 creatures. TOP ROW: tiers 1, 2 and 3, left to right, each centred in its own third of the top half. BOTTOM ROW: tiers 4 and 5, left to right, each centred in its own half of the bottom half. Every creature is DIFFERENT (a later tier), never paint one twice. Each tier is visibly bigger than the one before; tier 1 already stands upright and is about as big as tier 2 of an ordinary family, tier 5 is the biggest by far:',
    ...L.tiers.map((t, i) => `${i + 1}. TIER ${i + 1} — ${t}.`),
    '', STYLE(L.colours), '', GROUND, '',
    'OUTPUT: one image, square, exactly 5 separate creatures, no more.'
  ].join('\n'),
  cut: { count: 5, maxPx: 384, dilate: 1, joinRects: L.id === 'grove' ? groveJoin : joinRects, ...(L.id === 'grove' ? { clearRects: [[662, 0, 678, 440], [560, 420, 1024, 450]] } : {}), targets: Array.from({ length: 5 }, (_, i) => `../art-sheets/concepts/fusion-${L.id}/t${i + 1}`) }
}))
