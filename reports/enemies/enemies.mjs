// Roadmap #10 — the enemies coming out of the portal vortex, Rune Forge style.
// The six walker roles keep their ids and stats; each gets the creature that
// matches what it does. The six bosses keep their identity, restyled.
//
//   walker id     role (enemies.ts)           creature
//   slime         weak slow melee             rune slime
//   caterpillar   slow melee, slows on hit    spider (webs)
//   goblin        fast melee                  goblin
//   ogre          heavy melee, knockback      stone golem
//   centaur       ranged                      orc spear-thrower
//   dryad         ranged healer               goblin shaman
//
//   node scripts/art/art-concepts.mjs reports/enemies/enemies.mjs [--only id] [--force]
//   node scripts/art/cut-magenta.mjs reports/enemies/enemies.mjs [--only id] [--dry]

import { GROUND, STYLE, gridCut } from '../family-lines/rune.mjs'

export const outDir = 'art-sheets/painted/enemies'

const FOE_GEAR = 'They are the FOES of a bronze-and-cyan rune army, so their gear is dark IRON and rusty bronze with glowing EMBER-RED rune lines (#ff5a3a) and red gems — never cyan.'
const FOE_VIEW = 'three-quarter view, body and face turned to the RIGHT (marching right)'

export const WALKERS = [
  ['slime', 'a RUNE SLIME: a wobbly blue jelly slime with a mischievous grumpy face, a tiny dented iron helmet with a red rune on top, a small red gem floating inside its jelly'],
  ['caterpillar', 'a SPIDER: a chubby round dark-purple spider with eight short jointed legs, a cluster of glowing red eyes and little fangs, an iron plate on its back with a red rune, a small sack of silk web on its rear'],
  ['goblin', 'a GOBLIN: a small wiry green goblin with huge pointy ears, a sly grin, a rusty iron dagger raised, ragged leather tunic with an iron shoulder pad, mid-run, leaning forward'],
  ['ogre', 'a STONE GOLEM: a big chunky grey-brown rock golem with huge stone fists, iron bands round its arms, a glowing red rune core in its chest and two glowing red eyes, heavy and slow'],
  ['centaur', 'an ORC SPEAR-THROWER: a stocky green orc with tusks and a scowl, iron shoulder armour and a leather harness, one arm drawn back holding a javelin ready to throw, a quiver of javelins on its back'],
  ['dryad', 'a GOBLIN SHAMAN: a small green goblin in a hooded tattered robe with feathers and bone beads, holding a crooked wooden staff topped with a glowing red-green crystal, casting with its other hand']
]

export const BOSSES = [
  ['slime-tower', 'SLIME TOWER: three big jelly slimes stacked into a tower (green at the bottom, teal in the middle, blue on top), each with a face, the top one wearing a small iron crown with a red gem'],
  ['orc', 'ORC WARLORD: a huge armoured green orc with tusks, a horned iron helmet, spiked iron shoulder plates with red runes, a big double-bladed battle axe'],
  ['fire-dragon', 'FIRE DRAGON: a chubby orange-red dragon with bat wings, a cream belly, small horns, iron armour plates with red runes on its chest and head, mouth closed (no fire breath painted — the game draws it)'],
  ['troll', 'TROLL: a hulking green troll with a big nose, small eyes and an underbite, mossy skin, a fur loincloth with an iron belt, a huge spiked wooden club with iron bands'],
  ['worm', 'GIANT WORM: a giant purple worm rearing up in an S-curve, a round mouth full of teeth, segmented body with iron plates riveted on its back glowing with red runes'],
  ['silver-dragon', 'FROST DRAGON: a chubby pale silver-blue ice dragon with frosty wings, icy spikes along its back, iron armour plates with red runes on its chest and head, mouth closed (no frost breath painted — the game draws it)']
]

const sheet = (id, what, list, extra) => ({
  id,
  textOnly: true,
  prompt: [
    `Paint a sprite sheet of six ${what} for a merge auto-battler mobile game. They step out of a magic portal vortex to fight the player's army: cute but clearly villains, mischievous and readable at small size.`,
    extra, '',
    'LAYOUT: exactly 3 columns × 2 rows = 6 creatures, each centred in its own invisible cell, reading order top row left to right, then the bottom row. Every creature is a different one:',
    ...list.map(([, d], i) => `${i + 1}. ${d}.`),
    '', STYLE('each creature its own natural colours as described', FOE_GEAR, FOE_VIEW), '', GROUND, '',
    'OUTPUT: one image, square, exactly 6 separate creatures, no more.'
  ].filter((l) => l !== undefined).join('\n'),
  cut: { count: 6, maxPx: 384, ...gridCut(3, 2), targets: list.map(([k]) => `../art-sheets/concepts/enemies/${id === 'enemy-bosses' ? 'boss-' : ''}${k}`) }
})

export const jobs = [
  sheet('enemy-walkers', 'enemy creatures (the common foes of every wave)', WALKERS, 'All six are about the same size; the stone golem is the biggest and bulkiest.'),
  sheet('enemy-bosses', 'BOSS enemies (each one guards a boss round)', BOSSES, 'Bosses are big, imposing and well armoured, but still cute and chunky.')
]

// As painted (2026-12-13): the walker sheet is a free layout (the golem spans
// two columns), so it is cut by shape, not by grid cells.
Object.assign(jobs[0].cut, { clearRects: [], joinRects: [], dilate: undefined })
// The boss sheet's troll swings his club across the column line and the worm's
// tail reaches back over it: a grid cut erased a strip of the club (the divider
// band) and handed the tail tip to the troll. No divider lines were painted, so
// it is cut by shape too.
Object.assign(jobs[1].cut, { clearRects: [], joinRects: [], dilate: undefined })
