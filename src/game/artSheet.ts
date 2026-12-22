/**
 * ─── The art manifest ───────────────────────────────────────────────────────
 *
 * Every drawable the painted-art layer can replace, and everything the art
 * pipeline needs to repaint it: what it is, how big its panel is, which way it
 * faces, where its reference comes from, where its return lands, and the TEXT
 * of the prompt that goes to the image model with it. One generator, one style
 * block, one background rule — per-asset words only where the asset genuinely
 * differs (art-generation-pipeline, PROMPT-ANATOMY.md).
 *
 * THIS GAME'S ROUTE THROUGH THE PIPELINE. Every slot already ships a painted
 * bitmap, and the SVG fallbacks in IngredientUnit / EnemyUnit are generic
 * shapes the paintings no longer resemble. So the REFERENCE for each drawable is
 * the bitmap that ships, laid on the magenta ground — a restyle / re-roll of
 * what exists, registered against its measured box so a repaint drops in at the
 * same size and place. A drawable with no bitmap falls back to its procedural
 * painter on the bench (the SVG), which is also what a new subject should be
 * drawn as first: a restyle of the old picture keeps the old subject.
 *
 * PURE: no Vue, no DOM, no `import.meta.env`. Read in the browser by the
 * `/art-sheets` bench and in plain Node by `pnpm art:prompts` (through
 * `scripts/art/ts-resolve.mjs`), and both must render byte-identical prompt
 * documents — the Art Desk sends what it parses back out of them.
 */
import { ART_PATHS, type ArtKey } from '@/game/artCatalogue'
import { INGREDIENTS, ELEMENTAL_FIRST_TIER, ELEMENTAL_LAST_TIER } from '@/game/ingredients'
import en from '@/i18n/locales/en'
import { FAMILIES, FAMILY_LINE_ORDER, FUSION_ORDER, minRank } from '@/game/legion/families'

export type ArtGroup = 'unit' | 'enemy' | 'boss' | 'projectile' | 'vfx' | 'spell' | 'world' | 'backdrop'
  | 'icons' | 'status' | 'decal' | 'fx-sprite'
export type PromptDoc = 'PROMPTS-UNITS.md' | 'PROMPTS-ENEMIES.md' | 'PROMPTS-VFX.md' | 'PROMPTS-WORLD.md'
  | 'PROMPTS-LEGIONS-BACKGROUNDS.md' | 'PROMPTS-LEGIONS-ICONS.md' | 'PROMPTS-LEGIONS-VFX.md'

/**
 * One panel of a SET — a multi-panel sheet of DIFFERENT subjects (eight league
 * badges, eight family glyphs …) painted in one generation so the family comes
 * back drawn by one hand, and sliced one panel per file.
 */
export interface ArtPanel {
  /** The catalogue key this panel is sliced into (its own file). */
  key: ArtKey
  /** Short name — the key sheet's caption and READ THE PANELS' label. */
  name: string
  /** What the reference panel DRAWS (never what the thing "is" besides). */
  what: string
  /** The file is painted and cut by another job now (a kit sheet in reports/smash-b/), at its own size: this
   *  sheet keeps the panel in its reference and prompt, but a re-slice never writes over that file, and the
   *  lattice test does not hold it to this sheet's panel size. */
  keptBy?: string
}

/**
 * Where the subject sits in ONE panel, as fractions of that panel, measured on
 * SOLID pixels (α > 140) so a soft glow is light rather than extent. For a
 * multi-panel sheet it is the union over every panel. The slicer registers a
 * return onto this box; the SIZE clause quotes it to the painter.
 */
export interface Fit { w: number; h: number; cx: number; cy: number; bottom: number }

export interface ArtDrawable {
  /** Reference file stem (`<id>.png` in art-sheets/) — also the Art Desk job. */
  id: string
  /** Catalogue keys this drawable feeds. Two only for the shared meteor bitmap. */
  keys: readonly ArtKey[]
  group: ArtGroup
  doc: PromptDoc
  title: string
  /** WHAT IT IS — what the reference DRAWS, never what the thing "is" besides. */
  blurb: string
  /** Colour identity: the hue that makes it THIS one, not a swatch to copy. */
  colour: string
  /** Facing / orientation clause. */
  view: string
  /** One panel, in the SHIPPED file's pixels. */
  panel: { w: number; h: number }
  cols: number
  rows: number
  /** The reference is drawn at this multiple of the shipped size so a 128 px
   *  panel reaches the model at 256. Fractions (the fit) do not care. */
  refScale: number
  /** `opaque` = a full-bleed backdrop: no key, no magenta, no trim. */
  bg: 'magenta' | 'opaque'
  /** Keep the shipped pixel size on a re-slice instead of the 256 px cap —
   *  only where the FILE NAME encodes the size or the sprite is shown larger
   *  than 256 device px (the gate). */
  exact?: boolean
  /** A tile that fills its box (the merge slot): registered INSIDE its box. */
  tight?: boolean
  /** READ THE PANELS, for cycles. */
  readPanels?: string
  /** Cut the nominal grid without measuring it — for impact sheets whose last
   *  panels are near-empty BY DESIGN and would read as a different grid. */
  gridCheck?: 'measure' | 'nominal'
  /** Extra per-asset lines, placed right after WHAT IT IS. */
  note?: string
  /** A NEW subject with no painting yet: the reference is the game's own
   *  placeholder drawing (`elementalArt.ts`), which fixes the design, and the
   *  prompt asks for the painted finish instead of a like-for-like repaint. */
  fresh?: boolean
  /** A NEW full-bleed backdrop painted from words — nothing ships to restyle.
   *  Its reference is a block-in PLATE (`plateSvg`), and its prompt is the
   *  backdrop builder's, not the restyle one. */
  backdrop?: BackdropBrief
  /**
   * Where the bench takes the reference from. `shipped` (the default): the
   * bitmap that ships, else the game's drawing. `drawing`: ALWAYS the game's
   * own drawing, even once a painting ships — for every drawable whose
   * prompt says "the reference is the game's placeholder drawing" (`fresh`).
   * Without it, the first export after a slice swaps the reference for the
   * painting itself, its revision changes, and PAINT-STATUS marks a fresh
   * painting as REPAINT (it did exactly that to the four arena-skill icons).
   */
  refFrom?: 'shipped' | 'drawing'
  /** A SET of different subjects, one per panel, each sliced to its own
   *  file (`panels[i].key`); `keys` is those keys in panel order. */
  panels?: readonly ArtPanel[]
  /** What a set's panels are called in its prompt ("icons", "sprites" …). */
  noun?: string
  /** The subject lies ON the ground (decals, the summon portal): the prompt
   *  must not forbid a ground it is made of. */
  onGround?: boolean
  /**
   * FINISH references: shipped bitmaps (paths under `public/`) attached
   * BEFORE the layout reference, which always goes LAST. They show how this
   * game paints — the model matches their finish and copies nothing else. A
   * flat placeholder attached alone comes back as a trace of itself: the
   * first black-hole return was the reference's striped ring, repainted.
   * The Art Desk attaches them in this order; the prompt document's
   * **Attach** line names them for the manual loop. (Backdrops carry theirs
   * on `backdrop.styleRefs`; `styleRefsOf` reads either.)
   */
  styleRefs?: readonly string[]
  /** The shipped painting's LINE is the flaw this repaint fixes (art-style
   *  §12): the style block's "match the reference's rendering" bullet must
   *  not tell the painter to keep it. */
  inkFix?: string
  /** OUTPUT: the pixels to ask for, and the ratio to set in the tool. */
  output: { w: number; h: number; ratio: string }
}

/**
 * One layer of a backdrop plate, in fractions of the canvas (0..1, top-left
 * origin). A plate is a deliberately crude block-in: it fixes the canvas SHAPE
 * (Gemini's return follows the attached image's aspect, not the words), the
 * horizon, and the light/dark plan — never detail.
 */
export type PlateLayer =
  /** A full-width vertical gradient between two heights. */
  | { kind: 'band'; y0: number; y1: number; from: string; to: string }
  /** A full-canvas overlay fading from transparent at `from` to `alpha` at `to` along one axis. */
  | { kind: 'fade'; axis: 'x' | 'y'; from: number; to: number; colour: string; alpha: number }
  /** A soft elliptical light (or shadow). */
  | { kind: 'glow'; cx: number; cy: number; rx: number; ry: number; colour: string; alpha: number }
  /** A blurred silhouette (a ridge, a canyon wall, a tower). */
  | { kind: 'poly'; points: readonly (readonly [number, number])[]; colour: string; alpha?: number }

/** A region the GAME covers — drawn on the `-key.png` only, never on the plate. */
export interface PlateZone {
  /** x, y, w, h as fractions of the canvas. */
  rect: readonly [number, number, number, number]
  label: string
  /** `ui` = interface on top, `units` = where creatures stand, `crop` = what a screen shape keeps. */
  tone: 'ui' | 'units' | 'crop'
}

export interface Plate { base: string; layers: readonly PlateLayer[]; zones: readonly PlateZone[] }

export interface BackdropBrief {
  /** Shipped bitmaps (paths under `public/`) to attach as STYLE references. */
  styleRefs: readonly string[]
  /** WHERE THE GAME COVERS IT — the UI-safe zones, in % of the canvas. */
  covers: readonly string[]
  /** LAYOUT — where each part of the scene sits, in % of the canvas. */
  layout: readonly string[]
  /** Time of day, light direction, where the brightest and darkest values sit. */
  light: string
  mood: string
  /** Per-backdrop exclusions, after the shared ones. */
  avoid: readonly string[]
  /** Per-backdrop count-and-check lines, after the shared ones. */
  checks: readonly string[]
  plate: Plate
}

// ─── The drawables ──────────────────────────────────────────────────────────

const codexName = (tier: number): string =>
  (en.battle.codex.names as Record<string, string>)[`t${tier}`] ?? `Tier ${tier}`

const SQUARE_OUT = { w: 1024, h: 1024, ratio: '1:1' }
const GRID_OUT = { w: 1536, h: 1536, ratio: '1:1' }

/** What each fighter tier's painting shows (the art, not the lore). */
const UNIT_BLURBS: Record<number, string> = {
  1: 'a round molten lava-rock ball with a furious face — angry brows, glowing yellow eyes, a snarling mouth — dark cracked crust over glowing orange magma, and flames licking up from both sides and the top',
  2: 'a white and ice-blue whirlwind: a spiralling tornado funnel with a frosty face in its upper half (glowing pale eyes, a small open mouth) and curls of frost vapour drifting off both sides',
  3: 'a squared, chunky brown boulder with an angry face — heavy brows, gritted teeth — and one stubby stone fist jutting out of its left side',
  4: 'a pale-blue faceted ice-crystal golem head with a jagged crystal crown, calm glowing eyes, and two blocky crystal fists at its lower corners',
  5: 'a living water droplet, glossy blue with a curling pointed top, a determined face, and two swirling water arms curling out to either side',
  6: 'a full-body rock golem of stacked grey-brown boulders, glowing orange eyes, heavy boulder arms and short stubby legs',
  7: 'an upright oval of swirling blue-violet cosmic nebula with a glowing face at its centre, held in a thin teal crystal rim, with luminous tendrils trailing from its lower sides',
  8: 'a creature of inky violet-black shadow smoke with a spiky crystal crown, glowing purple eyes, and wispy tendrils dripping from its lower edge',
  9: 'a round, buff golden chick with angry brows, a small orange beak, and muscular flexing wing-arms at its sides',
  10: 'a round fiery phoenix: orange-red flame feathers flaring out like a mane, fierce eyes, a small beak, and fiery claws at its sides',
  11: 'a hulking dark navy volcanic-rock demon with two curved horns, a small flame crest, glowing orange eyes, glowing lava cracks across its body, and two huge stone fists',
  12: 'a round pink bird-fairy with big glossy pink eyes, a tiny beak, a feather tuft on its head, and four translucent pink insect wings',
  13: 'a deep-blue water-drop sprite with a crescent-moon crest on its head, a calm, confident face, and two faceted blue crystal wings',
  14: 'a navy-blue owl with golden brow feathers, scaled blue-and-gold plumage dotted with little stars, and half-spread wings',
  15: 'a glossy black oil-drop creature with a mischievous grin and a bright reflective sheen, with splash droplets flying off it',
  16: 'a pale golden cherub chick with a glowing halo above its head, soft feathered wings spread wide, and a gentle face',
  17: 'a black obsidian crystal creature, crab-like, with jagged crystal plates, glowing teal eyes, spiky legs, and wisps of dark smoke',
  18: 'a small beige bird-moth with a stern face, between two large butterfly wings patterned in blue, yellow and black',
  19: 'a glowing faceted crystal orb with a swirling cosmic spiral eye at its centre and crackling blue lightning tendrils around it',
  20: 'a pale cream, feathered owl-elf with big pointed ears, round amber eyes, soft feather tufts on its head, and a plump feathered body',
  // The elemental tiers — each blurb describes the placeholder drawing in
  // `elementalArt.ts`, which is the reference these are painted from.
  21: 'a floating riveted steel sphere-knight: a polished steel orb with a dark visor band across its face and two glowing cyan eye slits, a small fin on top, a row of rivets along its lower seam, two floating steel gauntlets at its sides, and a cyan thruster flame beneath it instead of legs',
  22: 'a living drop of liquid mercury: a mirror-chrome teardrop with a curling tip on top, reflective silver bands, a smug half-lidded face, a drip hanging from its underside and little chrome droplets floating around it',
  23: 'a horseshoe-magnet creature resting on its thick red bend, its two arms rising like horns capped with silver pole tips, a dashed cyan field arc between the tips, a small iron shard floating in the gap, and a fierce face on the bend',
  24: 'a glossy translucent blob of honey-coloured amber with a small dark fossil beetle trapped inside it, a smug face, and a drop of honey dripping from its underside',
  25: 'a sand djinn: a round sandy head with a swirled sand turban and a turquoise gem, two small sand arms, and a spiralling tail of sand instead of legs curling down to a point at the lower left, with sand grains flying around it',
  26: 'a round glass potion flask with a cork stopper, filled with bubbling neon-green acid, a grinning face showing through the glass, and green acid droplets floating beside it',
  27: 'a ball of twisted green vines ringed with pale thorns, two leaves and a glowing golden seed on its crown, a fierce face in the middle of the vines, and a single vine tendril trailing down instead of legs',
  28: 'a soft peach-coral sea-anemone creature with a frilled wavy lower edge, a crown of branching orange coral on its head, a grinning face, a few dangling tentacle tips below, and bubbles rising around it',
  29: 'a mushroom creature: a big violet cap covered in glowing cyan spots over a stubby cream stem that is its body, a calm closed-eyed smiling face on the stem, root tendrils dangling below instead of legs, and glowing spores drifting around',
  30: 'a dark blue-grey storm cloud with a furious face, forked yellow lightning bolts hanging below it instead of legs, and a few blue raindrops',
  31: 'a carved green jade sphere with a gold filigree band across its lower half and a gold spiral emblem on its brow, a serene closed-eyed smile, two jade rings with holes floating at its sides, and a small red tassel hanging below it',
  32: 'a floating grey-blue standing stone carved with three glowing cyan runes on its lower half, two glowing cyan eyes near its rounded top, a thin crack, and small rock chips drifting beneath it',
  33: 'a clockwork creature: a big brass cogwheel whose centre is an ivory clock face with a fierce face on it and hour ticks round the rim, two small brass cogs floating beside it, and a brass pendulum hanging below instead of legs',
  34: 'a creature folded from paper: a pointed paper body of flat white and cream facets with crisp creases, a red fold at its tip, two folded paper fins at its sides, a red paper streamer for a tail, and a fierce face on its front',
  35: 'a big iridescent soap bubble with a grinning face floating inside it, a rainbow sheen along its lower edge, a white window reflection at its top left, and two small bubbles floating beside it',
  36: 'a glitching neon cube: cyan front, pale top, violet side, a faint pixel grid, a blocky pixel face with square eyes, yellow and cyan glitch slices shifted across it, and loose pixels trailing below it',
  37: 'a bronze bell with a grinning face, a ring on top to hang from, its clapper dangling below the rim instead of legs, and curved sound-wave arcs pulsing at both sides',
  38: 'an iron lantern with a ring on top, glowing teal glass panes and a pale blue ghost flame inside it with a fierce little face, a soft teal glow around it and a wisp trailing from its base',
  39: 'an ornate lilac-silver hand mirror: a turquoise gem on top of the oval frame, small scrolls at its sides, a shining pale-blue glass that shows a smug face, and the handle tapering down to a turquoise bead instead of legs, with sparkles around it',
  40: 'a heart-shaped faceted ruby with light facet lines, a small gold crown floating above the dip of the heart, a fierce face, and white sparkles',
  41: 'a flame that burns cold: an ice-blue flame with a white-hot core, two smaller flame tongues at its sides, a fierce face in the core, snowflakes floating around it, and a wisp for a tail',
  42: 'a brilliant-cut diamond, crown up and point down, pale white-blue with facet lines and small peach, yellow and mint glints in its facets, a fierce face in its upper facets, and small diamond shards orbiting it',
  43: 'a white-hot violet plasma ball with a fierce face, inside a tilted gold containment ring that passes behind it and in front of it, with small white lightning arcs crackling off it',
  44: 'an icy comet: a round pale-blue icy head at the upper right with a fierce face, streaming a long glowing white-blue tail down to the lower left',
  45: 'a curtain of aurora light shaped into a spirit: a wavy ribbon glowing violet at the top, teal in the middle and green below, faint white light streaks through it, a calm smiling face near the top, and a scalloped, fading lower hem',
  46: 'a blazing sun: a golden disc with a big grin, ringed by two rows of pointed flame rays, one flame flare looping off its brow, and a couple of faint sunspots',
  47: 'a plump golden five-pointed star with a grin, two ribbons of lilac stardust trailing below it instead of legs, and small twinkles around it',
  48: 'a small, blindingly bright pale-blue star core with a fierce little face, spinning inside two crossed violet rings, with light beams shooting straight up and down from it',
  49: 'a shapeless mass of inky violet-black dark matter, rim-lit in violet, with swirling violet wisps inside it, glowing lilac eyes, small dark rocks caught in orbit around it, and a faint thin halo ring behind it',
  50: 'a black hole: a perfectly black sphere with two burning orange eyes, a thin bright ring on its edge, and a blazing orange-white accretion disk tilted around it, passing behind the sphere and in front of it'
}

/** Hue identity for the tiers that live off the extrapolation helpers (12+). */
const UNIT_COLOURS_HIGH: Record<number, string> = {
  12: 'candy pink body, paler pink wings, magenta-pink eyes',
  13: 'deep royal blue with lighter sky-blue crystal wings and a pale moon crest',
  14: 'navy blue plumage with gold trim, gold brows, small white stars',
  15: 'glossy jet black with white and pale-blue reflections',
  16: 'pale gold and cream feathers, a warm yellow halo',
  17: 'black and dark slate crystal with teal glowing eyes',
  18: 'beige body; wings in sky blue, sunny yellow and black',
  19: 'cyan and violet crystal facets, a teal-white spiral, electric blue sparks',
  20: 'cream and warm beige feathers, amber eyes',
  21: 'polished steel greys, a near-black visor, cyan eyes and thruster',
  22: 'mirror-chrome silver with white reflections',
  23: 'magnet red, silver pole tips, a cyan field line',
  24: 'honey amber orange, a dark brown fossil',
  25: 'warm desert-sand tan, a turquoise gem',
  26: 'neon lime-green acid in clear pale-blue glass, a brown cork',
  27: 'deep leaf-green vines, pale bone thorns, a golden seed',
  28: 'a soft peach-coral body, an orange coral crown',
  29: 'a violet cap with glowing cyan spots, a cream stem',
  30: 'dark slate-blue storm cloud, bright yellow lightning',
  31: 'jade green, gold filigree, a red tassel',
  32: 'cool blue-grey stone, glowing cyan runes',
  33: 'polished brass, an ivory clock face',
  34: 'white and cream paper, red folds',
  35: 'a clear iridescent film: pale blue with pink and yellow sheen',
  36: 'neon cyan, electric violet, yellow glitch slices',
  37: 'warm bronze and gold',
  38: 'dark iron, glowing teal glass, a pale blue ghost flame',
  39: 'a lilac-silver frame, pale blue glass, a turquoise gem',
  40: 'deep ruby red with pink glints, a gold crown',
  41: 'ice-blue and white flame',
  42: 'clear white-blue diamond with rainbow glints',
  43: 'violet and white plasma, a gold ring',
  44: 'pale icy blue and white',
  45: 'violet, teal and green aurora light',
  46: 'golden yellow and fiery orange',
  47: 'a golden yellow star, lilac stardust',
  48: 'white and pale blue light, violet rings',
  49: 'inky violet-black, violet rim light',
  50: 'pure black, a blazing orange and white-gold disk'
}

const unitColour = (tier: number): string => {
  const ing = INGREDIENTS[tier - 1]
  if (ing) return `body around ${ing.body}, highlights ${ing.bodyLight}, accents ${ing.accent}, glow ${ing.glow}`
  return UNIT_COLOURS_HIGH[tier] ?? 'the colours of the reference'
}

const BADGE_NOTE = 'The game paints its own round tier badge over the BOTTOM-RIGHT corner (about a quarter of the width), so keep that corner free of the face and of any important detail. Draw no number or badge yourself.'
const FLOAT_NOTE = 'It is a NEW fighter that has never been painted: the reference is the game\'s own placeholder drawing of it. It FLOATS — no legs and no feet; its lower edge ends exactly as the reference draws it (a tail, trail, drip, flame or dangling part), because the game bobs and squashes the whole sprite and nothing may look like it stands on the ground.'

// The fighters: every family's ten-form Rune Forge line (families.ts). They are
// painted as one 3×3 sheet per family (reports/family-lines/*.mjs), so the
// bench only re-exports the shipped portraits as references.
const UNITS: ArtDrawable[] = FAMILY_LINE_ORDER.flatMap((family) => FAMILIES[family].forms.map((tier, i) => ({
  id: `unit-fighter-${tier}`,
  keys: [`fighter-${tier}` as ArtKey],
  group: 'unit' as const,
  doc: 'PROMPTS-UNITS.md' as const,
  title: `Fighter ${family} rank ${i + 1} — ${codexName(tier)}`,
  blurb: `rank ${i + 1} of 10 of the ${family} family's Rune Forge evolution line (reports/family-lines/concepts.md): the same creature as the rank before it, grown bigger and better equipped`,
  colour: `the ${family} family colours, ${FAMILIES[family].color} and ${FAMILIES[family].colorDeep}`,
  view: 'three-quarter front view, like the reference.',
  panel: { w: 256, h: 256 },
  cols: 1,
  rows: 1,
  refScale: 2,
  bg: 'magenta' as const,
  note: BADGE_NOTE,
  fresh: false,
  refFrom: 'shipped' as const,
  output: SQUARE_OUT
})))

// The six fusion lines (cross-family merges, owner 2026-12-20): five forms each, ranks 2-6, painted
// from art-sheets/concepts/fusion-*; their first form slot repeats the rank-2 portrait, so it is skipped here.
const FUSION_UNITS: ArtDrawable[] = FUSION_ORDER.flatMap((family) => FAMILIES[family].forms.slice(minRank(family) - 1).map((tier, i) => ({
  id: `unit-fighter-${tier}`,
  keys: [`fighter-${tier}` as ArtKey],
  group: 'unit' as const,
  doc: 'PROMPTS-UNITS.md' as const,
  title: `Fighter ${family} (fusion) rank ${i + minRank(family)} — ${codexName(tier)}`,
  blurb: `rank ${i + minRank(family)} of the ${family} fusion line, born from a ${FAMILIES[family].parents!.join(' + ')} merge: the same creature as the rank before it, grown bigger and better equipped`,
  colour: `the ${family} fusion colours, ${FAMILIES[family].color} and ${FAMILIES[family].colorDeep}`,
  view: 'three-quarter front view, like the reference.',
  panel: { w: 256, h: 256 },
  cols: 1,
  rows: 1,
  refScale: 2,
  bg: 'magenta' as const,
  note: BADGE_NOTE,
  fresh: false,
  refFrom: 'shipped' as const,
  output: SQUARE_OUT
})))

interface Creature { key: ArtKey; id: string; title: string; blurb: string; colour: string; view?: string; boss?: boolean }

const CREATURES: Creature[] = [
  { key: 'enemy-slime', id: 'enemy-slime', title: 'Enemy — slime', blurb: 'a glossy sky-blue slime blob with two big black oval eyes and a soft, dripping lower edge', colour: 'sky blue with white gloss highlights and a deep-blue shadow side' },
  { key: 'enemy-slime-alt', id: 'enemy-slime-alt', title: 'Enemy — slime (caterpillar variant)', blurb: 'a chunky green segmented caterpillar: a blocky head at the LEFT end with angry eyes, and three rounded body segments trailing off to the right', colour: 'fresh leaf green with a darker green shadow side', view: 'side-on, head on the LEFT — it crawls left toward the gate.' },
  { key: 'enemy-runner', id: 'enemy-runner', title: 'Enemy — runner (goblin)', blurb: 'an olive-green goblin with huge pointed ears, a grumpy frown, bright yellow eyes and a small stocky body', colour: 'olive green skin, yellow eyes, a brown loincloth' },
  { key: 'enemy-brute', id: 'enemy-brute', title: 'Enemy — brute (stone cyclops)', blurb: 'a grey stone cyclops golem: one big eye, a single horn on its head, a cracked boulder body and heavy stone arms', colour: 'warm grey stone with darker cracks' },
  { key: 'enemy-spitter', id: 'enemy-spitter', title: 'Enemy — spitter (centaur)', blurb: 'a muscular bald centaur — a tanned human torso on a brown horse body — standing with his arms at his sides', colour: 'tanned skin, chestnut-brown horse body, dark hooves', view: 'side-on, FACING RIGHT exactly like the reference. The game mirrors this one sprite, so do NOT flip it.' },
  { key: 'enemy-warlock', id: 'enemy-warlock', title: 'Enemy — warlock (dryad)', blurb: 'a tree dryad: a calm face of green leaves and bark, a crown of leaves with bare antler-like branches, a vine-wrapped bark body and one small pink flower', colour: 'leaf green, warm bark brown, one pink flower' },
  { key: 'boss-slime-tower', id: 'boss-slime-tower', title: 'Boss wave 5 — slime tower', blurb: 'a tall stack of glossy sky-blue slime in three drooping tiers, dotted with black oval eyes, dripping at every edge', colour: 'sky blue with white gloss highlights', boss: true },
  { key: 'boss-orc', id: 'boss-orc', title: 'Boss wave 10 — orc', blurb: 'a huge green orc head and shoulders: two short horns, jutting lower tusks, a scowling brow and a thick neck', colour: 'moss green skin, ivory tusks and horns', boss: true },
  { key: 'boss-fire-dragon', id: 'boss-fire-dragon', title: 'Boss wave 15 — fire dragon', blurb: 'a red serpentine dragon coiled into a tight spiral, horned head raised, small wings, and flames sprouting along its back', colour: 'scarlet scales, orange belly plates, yellow-orange flames', boss: true },
  { key: 'boss-troll', id: 'boss-troll', title: 'Boss wave 20 — troll', blurb: 'a green, muscular troll bust: bared tusks, small horns, a furious brow, a massive bare chest and huge arms', colour: 'deep green skin, ivory tusks', boss: true },
  { key: 'boss-worm', id: 'boss-worm', title: 'Boss wave 25 — worm', blurb: 'a brown burrowing worm: a thick coiled segmented body, and a furious face with heavy brows on its raised upper segment', colour: 'earthy ochre brown with darker segment rings', boss: true },
  { key: 'boss-silver-dragon', id: 'boss-silver-dragon', title: 'Boss wave 30 — silver dragon', blurb: 'a silver-scaled serpentine dragon coiled in a spiral, horned head raised', colour: 'silver and blue-steel scales, pale belly plates', boss: true }
]

const ENEMIES: ArtDrawable[] = CREATURES.map((c) => ({
  id: c.id,
  keys: [c.key],
  group: c.boss ? 'boss' : 'enemy',
  doc: 'PROMPTS-ENEMIES.md',
  title: c.title,
  blurb: c.blurb,
  colour: c.colour,
  view: c.view ?? 'front-on, like the reference. If it turns at all it turns toward the LEFT — enemies march left, toward the gate.',
  panel: { w: 256, h: 256 },
  cols: 1,
  rows: 1,
  refScale: 2,
  bg: 'magenta',
  note: c.boss
    ? 'It is a BOSS: the game draws it at more than twice a normal enemy\'s size, so it has to read as heavy and dangerous — but it is still this one creature, not a scene.'
    : undefined,
  output: SQUARE_OUT
}))

const single = (d: Omit<ArtDrawable, 'cols' | 'rows' | 'bg' | 'output'> & Partial<Pick<ArtDrawable, 'output'>>): ArtDrawable => ({
  cols: 1, rows: 1, bg: 'magenta', output: SQUARE_OUT, ...d
})

const PROJECTILES: ArtDrawable[] = [
  single({ id: 'proj-fire', keys: ['proj-fire'], group: 'projectile', doc: 'PROMPTS-VFX.md', title: 'Projectile — fire', blurb: 'a fireball: a dark cracked lava-rock core with glowing orange seams, wrapped in flame that trails DOWNWARD behind it', colour: 'black-red rock, orange-yellow flame', view: 'pointing straight UP (north): it flies upward, its flame trails downward. The game rotates it to face its flight.', panel: { w: 128, h: 128 }, refScale: 2 }),
  single({ id: 'proj-ice', keys: ['proj-ice'], group: 'projectile', doc: 'PROMPTS-VFX.md', title: 'Projectile — ice', blurb: 'a sharp icicle shard of translucent pale blue ice with a few frost crystals at its base', colour: 'pale ice blue with white highlights', view: 'point straight UP (north). The game rotates it to face its flight.', panel: { w: 128, h: 128 }, refScale: 2 }),
  single({ id: 'proj-stone', keys: ['proj-stone'], group: 'projectile', doc: 'PROMPTS-VFX.md', title: 'Projectile — stone', blurb: 'a rough, lumpy grey boulder chunk with cracks and chipped edges', colour: 'warm grey stone', view: 'as the reference; it tumbles, so no side is the front.', panel: { w: 128, h: 128 }, refScale: 2 }),
  single({ id: 'proj-shadow', keys: ['proj-shadow'], group: 'projectile', doc: 'PROMPTS-VFX.md', title: 'Projectile — shadow', blurb: 'a dark violet shadow-crystal shard with wisps of black smoke along its sides', colour: 'deep violet crystal, black smoke', view: 'point straight UP (north). The game rotates it to face its flight.', panel: { w: 128, h: 128 }, refScale: 2 })
]

const FLIGHT_PANELS = 'All 9 panels are the SAME projectile in flight, pointing UP, as one looping flicker: its core is identical in every panel and only the flames / wisps / sparkles shift a little from panel to panel, so the loop shimmers. Read left to right along the top row, then the middle row, then the bottom. Panel 9 must lead straight back into panel 1 — no panel is a different pose, and none is a burst.'

const IMPACT_PANELS = 'Panel 1 is the projectile at the instant it lands — whole, the same object as the flight sprite. Panels 2 and 3: it cracks and bursts open. Panels 4 to 6: its fragments fly outward and a cloud blooms. Panels 7 and 8: the fragments shrink and the cloud thins. Panel 9 is only a faint scatter of specks, almost empty — that near-empty last panel is correct, do NOT fill it. Read left to right along the top row, then the middle row, then the bottom.'

const grid = (d: Omit<ArtDrawable, 'cols' | 'rows' | 'bg' | 'output' | 'panel' | 'refScale' | 'group' | 'doc'>): ArtDrawable => ({
  ...d, group: 'vfx', doc: 'PROMPTS-VFX.md', cols: 3, rows: 3, bg: 'magenta',
  panel: { w: 128, h: 128 }, refScale: 2, output: GRID_OUT
})

const VFX: ArtDrawable[] = [
  grid({ id: 'vfx-proj-anim-fire', keys: ['proj-anim-fire'], title: 'Fire projectile — flight loop (3×3)', blurb: 'a fireball in flight: a dark lava-rock core in a mantle of flame that trails DOWNWARD', colour: 'black-red rock, orange-yellow flame', view: 'pointing straight UP (north) in every panel.', readPanels: FLIGHT_PANELS }),
  grid({ id: 'vfx-proj-anim-wind', keys: ['proj-anim-wind'], title: 'Wind projectile — flight loop (3×3)', blurb: 'a swirling ball of wind: pale blue-white cloud curls spiralling up into a pointed tip', colour: 'pale sky blue and white', view: 'pointing straight UP (north) in every panel.', readPanels: FLIGHT_PANELS }),
  grid({ id: 'vfx-proj-anim-cosmic', keys: ['proj-anim-cosmic'], title: 'Cosmic projectile — flight loop (3×3)', blurb: 'a cosmic orb in flight: a teardrop of swirling blue-violet nebula with a bright star at its heart, pale silver wisps around it and tendrils trailing below', colour: 'indigo and teal nebula, a white-cyan star, silver wisps', view: 'pointing straight UP (north) in every panel.', readPanels: FLIGHT_PANELS }),
  grid({ id: 'vfx-impact-fire', keys: ['impact-fire'], title: 'Fire impact burst (3×3)', blurb: 'a fireball\'s impact: the lava-rock core bursts into glowing chunks and flame, then a peach-orange smoke cloud blooms and fades', colour: 'black-red rock chunks, orange flame, peach smoke', view: 'front-on; the burst spreads evenly from the panel centre.', readPanels: IMPACT_PANELS, gridCheck: 'nominal' }),
  grid({ id: 'vfx-impact-ice', keys: ['impact-ice'], title: 'Ice impact burst (3×3)', blurb: 'an ice impact: the icicle splits into pairs of crystal shards flaring outward, then shatters into a frosty white burst that fades', colour: 'pale ice blue, white frost', view: 'front-on; the burst spreads evenly from the panel centre.', readPanels: IMPACT_PANELS, gridCheck: 'nominal' }),
  grid({ id: 'vfx-impact-wind', keys: ['impact-wind'], title: 'Wind impact burst (3×3)', blurb: 'a wind impact: the wind ball flattens into a disc of cloud, bursts into a ring of puffs, then scatters into small drifting wisps', colour: 'pale sky blue and white', view: 'front-on; the burst spreads evenly from the panel centre.', readPanels: IMPACT_PANELS, gridCheck: 'nominal' }),
  grid({ id: 'vfx-impact-stone', keys: ['impact-stone'], title: 'Stone impact burst (3×3)', blurb: 'a stone impact: the boulder cracks apart, grey chunks and dust burst outward, then the dust settles into a pale haze', colour: 'warm grey stone, pale beige dust', view: 'front-on; the burst spreads evenly from the panel centre.', readPanels: IMPACT_PANELS, gridCheck: 'nominal' }),
  grid({ id: 'vfx-impact-cosmic', keys: ['impact-cosmic'], title: 'Cosmic impact burst (3×3)', blurb: 'a cosmic impact: the nebula orb unravels, its swirl breaking into glittering fragments that scatter into a fading field of silver specks', colour: 'indigo and teal nebula, silver specks', view: 'front-on; the burst spreads evenly from the panel centre.', readPanels: IMPACT_PANELS, gridCheck: 'nominal' }),
  grid({ id: 'vfx-impact-shadow', keys: ['impact-shadow'], title: 'Shadow impact burst (3×3)', blurb: 'a shadow impact: the dark crystal cracks open into lilac fragments and black shards that scatter into a fading haze of specks', colour: 'deep violet, lilac, black', view: 'front-on; the burst spreads evenly from the panel centre.', readPanels: IMPACT_PANELS, gridCheck: 'nominal' })
]

const SPELLS: ArtDrawable[] = [
  single({ id: 'spell-meteor', keys: ['vfx-meteor', 'meteor-button'], group: 'spell', doc: 'PROMPTS-VFX.md', title: 'Meteor Storm — meteor (button icon + falling meteor)', blurb: 'a flaming meteor: a dark cracked lava-rock ball with glowing orange seams inside a large swirling mantle of flame that sweeps up and to the right', colour: 'black-red rock, orange-yellow flame', view: 'as the reference — the meteor falls toward the bottom-left, its flame sweeping up behind it.', panel: { w: 256, h: 256 }, refScale: 2, note: 'One file, two uses: the ultimate\'s button icon and every meteor falling in the storm. It has to read at button size.' }),
  single({ id: 'spell-heal', keys: ['spell-heal'], group: 'spell', doc: 'PROMPTS-VFX.md', title: 'Spell icon — Heal', blurb: 'a glossy mint-green bubble orb with a raised lime-green plus sign in its centre and a few small bubbles inside', colour: 'mint and lime green with white gloss', view: 'front-on, perfectly upright.', panel: { w: 128, h: 128 }, refScale: 2, note: 'A button icon, shown small: one clear symbol, bold, centred.' }),
  single({ id: 'spell-revive', keys: ['spell-revive'], group: 'spell', doc: 'PROMPTS-VFX.md', title: 'Spell icon — Revive Guard', blurb: 'a small golden emblem: a cream badge with a gold cross between two spread golden-white wings', colour: 'gold, cream and warm white', view: 'front-on, perfectly upright and symmetrical.', panel: { w: 128, h: 128 }, refScale: 2, note: 'A button icon, shown small: one clear symbol, bold, centred. It is wide and short, like the reference — do not stretch it to fill the square.' }),
  single({ id: 'spell-defender', keys: ['spell-defender'], group: 'spell', doc: 'PROMPTS-VFX.md', title: 'Spell icon — Defender (shield crest)', blurb: 'an ornate shield crest: a carved dark-stone and gold frame topped by a lion\'s head, framing a swirling teal portal, with small chains at its sides', colour: 'dark slate stone, gold trim, teal glow', view: 'front-on, perfectly upright and symmetrical.', panel: { w: 256, h: 256 }, refScale: 2, note: 'Used as a button icon AND drawn over a promoted tank unit at 60% of its size, so it must read at both.' }),
  // Arena skills, slots 5–8. Their references are the procedural SkillIcon
  // drawings (no bitmap ships yet) — so each blurb describes that drawing.
  single({ id: 'spell-warcry', refFrom: 'drawing', keys: ['spell-warcry'], group: 'spell', doc: 'PROMPTS-VFX.md', title: 'Spell icon — Warcry of the Legion', blurb: 'a curved ivory war horn with two gold bands, its gold mouthpiece at the bottom-left and its flared dark bell at the upper-right, blasting three curved red-orange and amber shockwave arcs out of the bell, over a soft crimson glow', colour: 'ivory horn, gold bands, red-orange and amber shockwaves, a crimson glow', view: 'as the reference: the horn sweeps from the bottom-left up to the top-right, bell and shockwaves at the upper-right.', panel: { w: 128, h: 128 }, refScale: 2, note: 'A button icon, shown small: one clear symbol, bold, centred. It is the army\'s battle roar — loud, hot, red and gold.' }),
  single({ id: 'spell-legion', refFrom: 'drawing', keys: ['spell-legion'], group: 'spell', doc: 'PROMPTS-VFX.md', title: 'Spell icon — Legion Call', blurb: 'three ghostly pale-cyan crested warrior helmets with dark T-shaped visor slits and glowing eyes, rising out of a round cyan portal seen at a slant — the middle helmet larger and in front, the other two behind it to either side — with thin wisps of light drifting up', colour: 'pale cyan and white spectral glow, a deep teal portal with a bright cyan rim', view: 'front-on and symmetrical, the portal flat across the bottom.', panel: { w: 128, h: 128 }, refScale: 2, note: 'A button icon, shown small. The helmets are spirits, not metal: translucent light with dark visor slits.' }),
  single({ id: 'spell-execute', refFrom: 'drawing', keys: ['spell-execute'], group: 'spell', doc: 'PROMPTS-VFX.md', title: 'Spell icon — Executioner\'s Mark', blurb: 'a bone-white skull with glowing red eyes, centred inside a crimson targeting ring that has four inward tick marks and four small diamond runes between them, over a dark blood-red glow', colour: 'bone white, crimson red, a deep blood-red glow', view: 'front-on, perfectly upright and symmetrical.', panel: { w: 128, h: 128 }, refScale: 2, note: 'A button icon, shown small: a mark of death. The ring stays a clean circle; the skull reads first.' }),
  single({ id: 'spell-pact', refFrom: 'drawing', keys: ['spell-pact'], group: 'spell', doc: 'PROMPTS-VFX.md', title: 'Spell icon — Soul Pact', blurb: 'two tall soul flames leaning toward each other — a violet one on the left and a golden one on the right, each with a pale inner core — a white four-pointed spark where their tips meet, and a violet and a gold chain link joined together beneath them', colour: 'violet and lilac, amber gold, a white spark', view: 'front-on and mirror-symmetrical.', panel: { w: 128, h: 128 }, refScale: 2, note: 'A button icon, shown small: two souls bound into one — the pact that twins a champion by consuming another.' }),
  single({ id: 'prop-revive-wings', keys: ['revive-wings'], group: 'spell', doc: 'PROMPTS-VFX.md', title: 'Revive Guard — wings overlay', blurb: 'a pair of spread angel wings in golden-white feathers: the left and the right wing are separate, with an EMPTY gap between them', colour: 'warm white feathers, gold edges', view: 'front-on and mirror-symmetrical, wings spread level.', panel: { w: 260, h: 108 }, refScale: 2, exact: true, gridCheck: 'nominal', note: 'The game draws a unit IN that middle gap, behind which these wings sit — so the gap stays empty: no body, no halo, no emblem between the wings.', output: { w: 1040, h: 432, ratio: '12:5 (2.4:1, landscape)' } })
]

const WORLD: ArtDrawable[] = [
  single({ id: 'prop-flying-chest', keys: ['flying-chest'], group: 'world', doc: 'PROMPTS-WORLD.md', title: 'Flying chest reward', blurb: 'a red treasure chest with gold trim and a gold lock, carried between two large spread golden-white feathered wings', colour: 'cherry red wood, gold metal, warm white feathers', view: 'front-on and mirror-symmetrical.', panel: { w: 347, h: 347 }, refScale: 1, exact: true, note: 'A tappable reward that flies across the battlefield: the chest has to read as treasure at a glance.' }),
  single({ id: 'grid-slot-frame', keys: ['slot-frame'], group: 'world', doc: 'PROMPTS-WORLD.md', title: 'Merge grid — empty slot tile', blurb: 'a square slot tile: a thick dark stone-and-iron frame with small rivets, enclosing a recessed, cave-like pattern of dim blue crystals', colour: 'charcoal stone and dark iron, dim teal-blue crystals', view: 'straight down onto the tile, perfectly square and symmetrical.', panel: { w: 256, h: 256 }, refScale: 2, tight: true, note: 'It FILLS its square edge to edge — the frame reaches all four sides, with no margin and no rounded-off corners. Units sit on top of it, so the recessed centre stays dark and quiet.' }),
  single({ id: 'arena-gate', keys: ['gate'], group: 'world', doc: 'PROMPTS-WORLD.md', title: 'Arena — the Lab Gate (ice tower)', blurb: 'an ornate crystal ice tower: pale blue faceted ice crystals in a tall symmetrical spire, a star-shaped crown of crystals, three small purple gems, and a crystal column base', colour: 'pale ice blue and white, violet gems', view: 'front-on, perfectly upright and symmetrical.', panel: { w: 500, h: 712 }, refScale: 1, exact: true, note: 'It stands at the arena\'s LEFT edge as the thing the army defends; the game overlays its own cracks and health bar on it.', output: { w: 1000, h: 1424, ratio: '5:7 (portrait)' } }),
  single({ id: 'arena-portal', keys: ['arena-portal'], group: 'world', doc: 'PROMPTS-WORLD.md', title: 'Arena — enemy spawn portal', blurb: 'a round swirling vortex: bright blue and cyan spiral arms around a dark centre', colour: 'electric blue and cyan, a dark navy centre', view: 'front-on, round.', panel: { w: 256, h: 256 }, refScale: 2, note: 'The game spins and scales it as it opens and closes, so keep it round and centred.' }),
  { id: 'arena-bg', keys: ['arena-bg'], group: 'world', doc: 'PROMPTS-WORLD.md', title: 'Arena — battlefield floor (backdrop)', blurb: 'a dungeon arena floor seen from above: dark, cracked stone flagstones with moss in the seams, a large glowing cyan magic circle in the middle, a few glowing rune tiles, low stone walls with dark alcoves along the top and bottom edges, and small cyan crystals in the corners', colour: 'warm dark stone browns, moss green, glowing cyan runes', view: 'top-down, flat, no perspective.', panel: { w: 1024, h: 512 }, cols: 1, rows: 1, refScale: 1, bg: 'opaque', note: 'Where the game covers it: the ice gate stands on the LEFT edge, enemy portals open near the RIGHT edge (top, centre, bottom), fighters and enemies fight across the middle, a boss health bar and a rank tag sit along the top edge, and a row of up to eight round spell buttons runs along the bottom from the right-hand corner. Keep the floor readable but quiet so units read against it.', output: { w: 2048, h: 1024, ratio: '2:1 (landscape)' } },
  { id: 'arena-scene-bg', keys: ['scene-bg'], group: 'world', doc: 'PROMPTS-WORLD.md', title: 'Scene — full-screen app backdrop', blurb: 'an almost-black deep navy backdrop with a soft, faint vignette and a subtle speckled texture', colour: 'near-black navy (#070a14 to #1c2742)', view: 'flat, no subject.', panel: { w: 768, h: 1376 }, cols: 1, rows: 1, refScale: 1, bg: 'opaque', note: 'Everything covers it: the top HUD, the arena, the upgrade chips, the merge grid and the buttons. It must stay DARK and LOW-CONTRAST everywhere so none of that competes with it. No subject, no focal point.', output: { w: 1152, h: 2064, ratio: '9:16 (portrait)' } }
]

// ─── Merge Legions backdrops (painted from words) ───────────────────────────
//
// NEW paintings, not restyles: nothing ships at these paths yet, and every
// consumer draws a CSS gradient until a file lands. So there is no bitmap to
// use as the reference, and the old MIW backdrops would drag their dungeon
// floor into every return (a restyle keeps the old subject). The reference
// is a PLATE instead — a blurred block-in at the file's exact shape, rendered
// from `plate` by `scripts/art/backdrop-plates.mjs` — because Gemini's return
// follows the attached image's aspect, not the words: square style
// references alone come back square.
//
// Arena grounds are 3:2, not 16:10: 3:2 is a ratio the image tools actually
// emit (16:10 is not, and the slicer would have to squash or crop it), and it
// sits nearer the middle of the 1.2:1 (portrait) … 2:1 (landscape) range the
// arena window cover-crops it to.

const ARENA_OUT = { w: 1536, h: 1024, ratio: '3:2 (landscape)' }

const NO_PORTAL = '· No portal, gate, door, archway, spiral, vortex or glowing ring anywhere near the right edge — the game draws its own portal there, and a painted one shows up twice.'

const ARENA_COVERS = [
  'This is the battle ground INSIDE the game\'s arena window, which cover-crops it: portrait phones keep only the middle 80% of the width (10% lost at each side), landscape screens keep only the middle 75% of the height (12.5% lost at the top and at the bottom). Everything that matters stays inside that middle 80% × 75%.',
  'Two small armies stand on it, five creature portraits a side: the player\'s on the LEFT (about 10% to 46% of the width), the opponent\'s mirrored on the RIGHT (54% to 90%), all between about 30% and 75% of the height. They are SMALL — about 40 px tall on a phone — so the band from 28% to 78% of the height must be quiet, even, mid-value ground: no bright spots, no busy texture, no high-contrast detail, no objects, no strong lines.',
  'The game opens its own portal on the right, at about 80% to 92% of the width and 40% to 65% of the height, and the opponent\'s army steps out of it. Paint that spot as a darker, hazier part of the scene — never a portal, gate, door, arch, spiral or glowing ring.',
  'Trait chips and a relic strip sit along the top edge and damage numbers pop up over the units; in battle the ground fills with spell effects. The painting is the quiet stage for all of it.'
]

const ARENA_LAYOUT = [
  '0–20%: sky and the far distance — the only place for big scenery shapes (landscape screens crop part of it).',
  '20–28%: the horizon and the far edge of the ground.',
  '28–78%: the ground band, receding gently toward the horizon — smooth, even, low-contrast.',
  '78–100%: the near edge, a slightly darker lip of ground (landscape screens crop part of it).',
  'The LEFT is home: a few calm, familiar details of the player\'s side, kept to the horizon and the near lip — never inside the ground band. The RIGHT is the opponent\'s approach: darker, hazier, more ominous.'
]

const ARENA_VIEW = 'a side-on battle stage seen from slightly above — a low, elevated side view, like a theatre stage: the horizon high, the ground a broad band receding gently toward it, so a creature standing anywhere between 30% and 75% of the height stands on believable ground.\n· No top-down view, no dramatic perspective, no tilt, no fisheye, no vanishing-point road leading the eye away.'

const ARENA_CHECKS = [
  '· The band from 28% to 78% of the height is quiet, even ground: shrink the image to a quarter of its size and nothing there catches the eye.',
  '· Nothing at the right edge looks like a portal, gate, door, arch or ring.',
  '· Nothing important sits outside the middle 80% of the width and the middle 75% of the height.'
]

const ARENA_ZONES: readonly PlateZone[] = [
  { rect: [0.1, 0, 0.8, 1], label: 'portrait crop (~1.2:1) keeps this', tone: 'crop' },
  { rect: [0, 0.125, 1, 0.75], label: 'landscape crop (~2:1) keeps this', tone: 'crop' },
  { rect: [0.1, 0.28, 0.36, 0.5], label: 'player line: quiet ground', tone: 'units' },
  { rect: [0.54, 0.28, 0.36, 0.5], label: 'opponent line: quiet ground', tone: 'units' },
  { rect: [0.8, 0.4, 0.12, 0.25], label: 'game\'s portal', tone: 'ui' }
]

interface ArenaPlateSpec {
  base: string
  sky: readonly [string, string]
  horizonGlow: readonly [string, number]
  ground: readonly [string, string]
  /** [a darker tint pooled along the near lip, the colour at the bottom edge]. */
  lip: readonly [string, string]
  /** Far scenery on or above the horizon (walls, peaks, tiers, rocks). */
  skyline: readonly PlateLayer[]
  home: readonly [string, number]
  /** The darkening toward the right edge (the opponent's approach). */
  rift: readonly [string, number]
  extras?: readonly PlateLayer[]
  zones?: readonly PlateZone[]
}

const arenaPlate = (s: ArenaPlateSpec): Plate => ({
  base: s.base,
  layers: [
    { kind: 'band', y0: 0, y1: 0.24, from: s.sky[0], to: s.sky[1] },
    { kind: 'glow', cx: 0.5, cy: 0.22, rx: 0.7, ry: 0.06, colour: s.horizonGlow[0], alpha: s.horizonGlow[1] },
    { kind: 'band', y0: 0.24, y1: 0.78, from: s.ground[0], to: s.ground[1] },
    // The lip grows out of the ground rather than sitting on it as a bar.
    { kind: 'band', y0: 0.78, y1: 1, from: s.ground[1], to: s.lip[1] },
    { kind: 'glow', cx: 0.5, cy: 0.9, rx: 0.7, ry: 0.1, colour: s.lip[0], alpha: 0.6 },
    ...s.skyline,
    ...(s.extras ?? []),
    { kind: 'glow', cx: 0.14, cy: 0.25, rx: 0.07, ry: 0.05, colour: s.home[0], alpha: s.home[1] },
    // The approach is a darkening toward the right EDGE, never a round dark
    // spot: a blob there comes back painted as a hole — i.e. a portal.
    { kind: 'fade', axis: 'x', from: 0.7, to: 1, colour: s.rift[0], alpha: s.rift[1] },
    { kind: 'fade', axis: 'y', from: 0.72, to: 1, colour: '#000000', alpha: 0.3 }
  ],
  zones: s.zones ?? ARENA_ZONES
})

const backdrop = (
  d: Pick<ArtDrawable, 'id' | 'keys' | 'title' | 'blurb' | 'colour' | 'view' | 'output'> & { brief: BackdropBrief; panel: { w: number; h: number } }
): ArtDrawable => ({
  id: d.id,
  keys: d.keys,
  group: 'backdrop',
  doc: 'PROMPTS-LEGIONS-BACKGROUNDS.md',
  title: d.title,
  blurb: d.blurb,
  colour: d.colour,
  view: d.view,
  panel: d.panel,
  cols: 1,
  rows: 1,
  refScale: 1,
  bg: 'opaque',
  backdrop: d.brief,
  output: d.output
})

const LEGION_COLOURS = ['#ff6a1f', '#8fd3ff', '#c8a97e', '#ffcf2e', '#a66cff', '#3fd8c0', '#2fa8f0', '#7fd66a'] as const

const LEGION_BACKDROPS: ArtDrawable[] = [
  backdrop({
    id: 'legion-bg-portrait',
    keys: ['legion-bg-portrait'],
    title: 'legion-bg-portrait — scene backdrop, portrait · 1080×1920',
    blurb: 'a war camp\'s staging ground at dusk, seen from a little above: a deep twilight sky over a far fortress ridge with a few banner poles and tiny torch lights, and below it a wide, calm courtyard of large worn flagstones that sinks into soft shadow toward the bottom of the image',
    colour: 'deep navy and indigo (#0c1120 to #1c2742) as the base of the whole image, a dusky violet sky, a thin ember-orange glow on the horizon, cool slate-blue stone; warm colour only as small accents',
    view: 'a gentle, slightly elevated front view: the far horizon high, the courtyard floor receding softly toward it.\n· No dramatic angle, no tilt, no fisheye.',
    panel: { w: 1080, h: 1920 },
    output: { w: 1080, h: 1920, ratio: '9:16 (portrait)' },
    brief: {
      styleRefs: ['images/units/fighter-101.webp', 'enemies/bosses/fire-dragon_256x256.webp'],
      covers: [
        'The top 6% sits under the HUD (hearts, win pips, gold, a settings button): plain dark sky there.',
        'From 6% to 46% of the height the battle-arena window covers almost the full width (3% to 97%) — only its edges show. Paint nothing that matters there: simple sky and the far ridge, no focal point.',
        'From 46% to 100% of the height sit the merge bench (a 2 × 4 grid of tiles), a row of shop cards and a big FIGHT button, one below the other, across the middle 90% of the width. That whole lower 55% must be CALM: dark, low-contrast, smooth, with almost no texture — the tiles, the cards and the small creatures on them must read at a glance.',
        'Phones crop this image: up to 10% off each side on a tall phone, up to 12% off the top and the bottom on a tablet. Nothing important near the edges.'
      ],
      layout: [
        '0–30%: deep twilight sky — near-black indigo at the very top, easing down to dusky violet.',
        '30–46%: the horizon — a thin ember-orange glow behind a low, dark silhouette of distant fortress walls and hills; a few thin banner poles with plain cloth pennants in muted ember orange, frost blue, stone tan and violet; a scatter of tiny warm torch lights. Small and far away.',
        '46–56%: the near edge of the courtyard — a low step of large dark stones whose top edge catches the last warm light. A gentle transition, not a hard bar.',
        '56–100%: the courtyard floor — big, worn, dark slate-blue flagstones in shallow perspective, their joints only faintly visible, a soft pool of cool light in the upper middle fading to deep navy shadow toward the sides and the bottom. The bottom 12% (behind the FIGHT button) is the darkest and plainest part of the whole image.'
      ],
      light: 'Dusk. The last warm light sits low on the horizon behind the far walls; the courtyard is lit softly from above the centre and falls off into shadow at the sides and the bottom. The brightest value is the thin horizon glow; the darkest are the bottom corners.',
      mood: 'a quiet moment before battle — the commander\'s camp, calm, ready and a little magical',
      avoid: [
        '· No tents, carts, crates, weapon racks, tables or props on the courtyard floor — the game\'s own tiles and cards go there.',
        '· No big bright moon, sun or glowing focal object — nothing may out-shine the buttons.'
      ],
      checks: [
        '· The lower 55% is dark, smooth and plain: shrink the image to a quarter of its size and nothing there catches the eye.',
        '· The top 6% is plain enough for small white icons to read on it.'
      ],
      plate: {
        base: '#0c1120',
        layers: [
          { kind: 'band', y0: 0, y1: 0.3, from: '#0a0d1e', to: '#2e2446' },
          { kind: 'band', y0: 0.3, y1: 0.46, from: '#2e2446', to: '#1c1c34' },
          { kind: 'band', y0: 0.46, y1: 0.56, from: '#262c46', to: '#1c2238' },
          { kind: 'band', y0: 0.56, y1: 1, from: '#1a2238', to: '#080b16' },
          { kind: 'glow', cx: 0.5, cy: 0.385, rx: 0.7, ry: 0.04, colour: '#ff8a3c', alpha: 0.5 },
          { kind: 'poly', points: [[0, 0.4], [0.08, 0.375], [0.16, 0.39], [0.26, 0.36], [0.36, 0.385], [0.47, 0.365], [0.58, 0.39], [0.7, 0.355], [0.8, 0.38], [0.9, 0.365], [1, 0.385], [1, 0.465], [0, 0.465]], colour: '#141830' },
          { kind: 'glow', cx: 0.5, cy: 0.47, rx: 0.6, ry: 0.012, colour: '#c9774a', alpha: 0.35 },
          { kind: 'glow', cx: 0.5, cy: 0.61, rx: 0.45, ry: 0.1, colour: '#34426e', alpha: 0.35 },
          { kind: 'fade', axis: 'x', from: 0.35, to: 0, colour: '#05070f', alpha: 0.45 },
          { kind: 'fade', axis: 'x', from: 0.65, to: 1, colour: '#05070f', alpha: 0.45 },
          { kind: 'fade', axis: 'y', from: 0.8, to: 1, colour: '#04060c', alpha: 0.5 }
        ],
        zones: [
          { rect: [0, 0, 1, 0.06], label: 'HUD', tone: 'ui' },
          { rect: [0.03, 0.06, 0.94, 0.4], label: 'arena window (has its own ground)', tone: 'ui' },
          { rect: [0.05, 0.48, 0.9, 0.24], label: 'merge bench 2 x 4', tone: 'ui' },
          { rect: [0.05, 0.74, 0.9, 0.12], label: 'shop cards', tone: 'ui' },
          { rect: [0.22, 0.88, 0.56, 0.08], label: 'FIGHT', tone: 'ui' },
          { rect: [0.1, 0, 0.8, 1], label: 'tall phone keeps this', tone: 'crop' },
          { rect: [0, 0.125, 1, 0.75], label: 'tablet keeps this', tone: 'crop' }
        ]
      }
    }
  }),
  backdrop({
    id: 'legion-bg-landscape',
    keys: ['legion-bg-landscape'],
    title: 'legion-bg-landscape — scene backdrop, landscape · 1920×1080',
    blurb: 'the same war camp\'s staging ground at dusk, seen wide: a deep twilight sky over a far fortress ridge with a few banner poles and tiny torch lights, and a calm, dark courtyard of large worn flagstones below it that falls into soft, even shadow toward the right side and the bottom',
    colour: 'deep navy and indigo (#0c1120 to #1c2742) as the base of the whole image, a dusky violet sky, a thin ember-orange glow on the horizon, cool slate-blue stone; warm colour only as small accents',
    view: 'a gentle, slightly elevated front view with a level horizon: the courtyard floor receding softly toward it.\n· No dramatic angle, no tilt, no fisheye.',
    panel: { w: 1920, h: 1080 },
    output: { w: 1920, h: 1080, ratio: '16:9 (landscape)' },
    brief: {
      styleRefs: ['images/units/fighter-101.webp', 'enemies/bosses/fire-dragon_256x256.webp'],
      covers: [
        'The top 8% sits under the HUD (hearts, win pips, gold, a settings button): plain dark sky there.',
        'The LEFT 58% of the width, from 8% to 97% of the height, is covered by the battle-arena window — only its rim shows. Paint nothing that matters there: sky, the far ridge, atmosphere.',
        'The RIGHT 40% (from 60% to 98% of the width, 8% to 97% of the height) holds the merge bench, the shop cards and the FIGHT button, stacked top to bottom. That column must be CALM: dark, low-contrast, smooth, with almost no texture.',
        'Screens crop this image: up to 12% off each side on a 4:3 tablet, up to 9% off the top and the bottom on a wide phone. Nothing important near the edges.'
      ],
      layout: [
        '0–38%: deep twilight sky — near-black indigo at the top, easing down to dusky violet.',
        '38–45%: the horizon, level across the whole width — a thin ember-orange glow behind a low, dark silhouette of distant fortress walls, towers and hills, with a few thin banner poles (plain cloth pennants in muted ember orange, frost blue, stone tan and violet) and tiny warm torch lights, most of it on the LEFT half.',
        '45–100%: the courtyard floor — big, worn, dark slate-blue flagstones in shallow perspective, their joints only faintly visible, a soft pool of cool light on the left-centre.',
        'The right 40% is the quietest part of the image: the floor and sky there fall into soft, even shadow, deepest toward the bottom-right corner (behind the FIGHT button).'
      ],
      light: 'Dusk. The last warm light sits low on the horizon behind the far walls, strongest on the left; the courtyard is lit softly and falls off into shadow toward the right and the bottom. The brightest value is the horizon glow on the left; the darkest is the bottom-right corner.',
      mood: 'a quiet moment before battle — the commander\'s camp, calm, ready and a little magical',
      avoid: [
        '· No tents, carts, crates, weapon racks, tables or props on the courtyard floor — the game\'s own tiles and cards go there.',
        '· No big bright moon, sun or glowing focal object — nothing may out-shine the buttons.'
      ],
      checks: [
        '· The right 40% is dark, smooth and plain from top to bottom: shrink the image to a quarter of its size and nothing there catches the eye.',
        '· The top 8% is plain enough for small white icons to read on it.'
      ],
      plate: {
        base: '#0c1120',
        layers: [
          { kind: 'band', y0: 0, y1: 0.41, from: '#0a0d1e', to: '#3a2a4c' },
          { kind: 'band', y0: 0.41, y1: 1, from: '#232a44', to: '#080b16' },
          { kind: 'glow', cx: 0.32, cy: 0.405, rx: 0.6, ry: 0.05, colour: '#ff8a3c', alpha: 0.45 },
          { kind: 'poly', points: [[0, 0.37], [0.06, 0.34], [0.1, 0.36], [0.15, 0.3], [0.19, 0.3], [0.21, 0.35], [0.3, 0.37], [0.4, 0.34], [0.5, 0.38], [0.62, 0.37], [0.75, 0.39], [0.88, 0.385], [1, 0.395], [1, 0.45], [0, 0.45]], colour: '#141830' },
          { kind: 'glow', cx: 0.3, cy: 0.62, rx: 0.35, ry: 0.15, colour: '#34426e', alpha: 0.3 },
          { kind: 'fade', axis: 'x', from: 0.5, to: 1, colour: '#05070f', alpha: 0.55 },
          { kind: 'fade', axis: 'y', from: 0.75, to: 1, colour: '#04060c', alpha: 0.4 }
        ],
        zones: [
          { rect: [0, 0, 1, 0.08], label: 'HUD', tone: 'ui' },
          { rect: [0.02, 0.09, 0.56, 0.88], label: 'arena window (has its own ground)', tone: 'ui' },
          { rect: [0.61, 0.1, 0.36, 0.44], label: 'merge bench', tone: 'ui' },
          { rect: [0.61, 0.56, 0.36, 0.22], label: 'shop cards', tone: 'ui' },
          { rect: [0.66, 0.81, 0.26, 0.13], label: 'FIGHT', tone: 'ui' },
          { rect: [0.125, 0, 0.75, 1], label: '4:3 tablet keeps this', tone: 'crop' },
          { rect: [0, 0.09, 1, 0.82], label: 'wide phone keeps this', tone: 'crop' }
        ]
      }
    }
  }),
  backdrop({
    id: 'legion-arena-ember',
    keys: ['legion-arena-ember'],
    title: 'legion-arena-ember — battle ground: Ember Canyon, Bronze + Silver leagues · 1536×1024',
    blurb: 'a volcanic canyon floor at sunset: a broad, flat valley of cooled dark basalt and ash between two canyon walls of layered red-brown rock, a smoky ember-orange sky above, and thin rivers of lava glowing only far away and in the near corners',
    colour: 'warm charcoal and basalt browns for the ground, rust-red and maroon canyon rock, a smoky orange-to-maroon sky, small hot-orange lava accents (#ff6a1f) at the edges only',
    view: ARENA_VIEW,
    panel: { w: ARENA_OUT.w, h: ARENA_OUT.h },
    output: ARENA_OUT,
    brief: {
      styleRefs: ['images/units/fighter-101.webp', 'enemies/bosses/fire-dragon_256x256.webp'],
      covers: ARENA_COVERS,
      layout: [
        ...ARENA_LAYOUT,
        'Sky and distance: a smoky orange-to-maroon sunset sky; layered canyon walls stepping back on both sides; a distant volcano cone venting a soft plume, left of centre.',
        'Ground: dark, smooth, cooled basalt and ash in warm charcoal-brown, with a few long, faint cracks — no glowing lava anywhere in this band.',
        'Home (left): a pair of simple standing stones on the far ground with a warm torch glow beside them, as if the player\'s camp is just out of sight.',
        'Opponent\'s approach (right, 78% to 92% of the width): the canyon narrows into a deep, smoky cleft — darker, with drifting ash and a faint violet-red haze.',
        'Near edge: a lip of darker rock with a few thin lava seams glowing in the far bottom-left and bottom-right corners only.'
      ],
      light: 'Sunset glow from far behind the canyon, warm and low; the ground is lit evenly and softly, a touch brighter in the middle than at the sides. The hottest, brightest colour stays in the far sky and the corner lava seams — never in the ground band.',
      mood: 'the first proving ground: hot, dramatic and adventurous, but friendly — a place to win your first battles',
      avoid: [
        NO_PORTAL,
        '· No lava pools, fire, eruptions or glowing cracks in the ground band — the fire creatures fighting here are orange and must stand out from the floor.'
      ],
      checks: [...ARENA_CHECKS, '· The ground band is quiet, mid-dark, warm-grey basalt — no lava glow and no bright spots in it.'],
      plate: arenaPlate({
        base: '#2a1a18',
        sky: ['#2b1420', '#d0602e'],
        horizonGlow: ['#ffa04a', 0.5],
        ground: ['#4d3b35', '#3a2c29'],
        lip: ['#2a1c1a', '#160e0e'],
        skyline: [
          { kind: 'poly', points: [[0, 0], [0.14, 0], [0.2, 0.12], [0.26, 0.22], [0.3, 0.27], [0, 0.3]], colour: '#5a2a22' },
          { kind: 'poly', points: [[1, 0], [0.84, 0], [0.8, 0.1], [0.74, 0.2], [0.7, 0.27], [1, 0.3]], colour: '#5a2a22' },
          { kind: 'poly', points: [[0.33, 0.245], [0.41, 0.1], [0.45, 0.1], [0.53, 0.245]], colour: '#4a2224' },
          { kind: 'glow', cx: 0.43, cy: 0.06, rx: 0.06, ry: 0.05, colour: '#8a4a4a', alpha: 0.5 }
        ],
        extras: [
          { kind: 'glow', cx: 0.03, cy: 0.95, rx: 0.08, ry: 0.05, colour: '#ff6a1f', alpha: 0.55 },
          { kind: 'glow', cx: 0.97, cy: 0.95, rx: 0.08, ry: 0.05, colour: '#ff6a1f', alpha: 0.55 },
          { kind: 'glow', cx: 0.95, cy: 0.5, rx: 0.14, ry: 0.4, colour: '#7a2a5a', alpha: 0.25 }
        ],
        home: ['#ffb050', 0.4],
        rift: ['#140a12', 0.55]
      })
    }
  }),
  backdrop({
    id: 'legion-arena-frost',
    keys: ['legion-arena-frost'],
    title: 'legion-arena-frost — battle ground: Frost Pass, Gold + Platinum leagues · 1536×1024',
    blurb: 'a high mountain pass in the blue hour: a broad, flat saddle of packed, wind-smoothed snow and dull blue ice lying in soft shade between frosted peaks, under a clear sky with a faint aurora',
    colour: 'cool blue-greys and slate blues for the shaded snow, pale ice blue (#8fd3ff) highlights, deep blue-violet shadows, white only on the far sunlit peaks, one small warm lantern accent on the home side',
    view: ARENA_VIEW,
    panel: { w: ARENA_OUT.w, h: ARENA_OUT.h },
    output: ARENA_OUT,
    brief: {
      styleRefs: ['images/units/fighter-112.webp', 'images/units/fighter-111.webp'],
      covers: ARENA_COVERS,
      layout: [
        ...ARENA_LAYOUT,
        'Sky and distance: a deep-blue to pale-blue sky with a soft teal-green aurora ribbon high up; jagged snowy peaks and a few frosted pines on the far slopes on both sides.',
        'Ground: packed snow in soft shade — cool, MID-VALUE blue-grey, smooth and wind-polished, with a few long, faint wind ripples and patches of dull blue ice. Not bright white.',
        'Home (left): a couple of snow-capped rocks and an old stone cairn with a warm lantern glow, on the far ground near the horizon.',
        'Opponent\'s approach (right, 78% to 92% of the width): the pass drops away into a dark ice gorge filled with cold drifting mist and falling snow — deeper blue-violet shadow.',
        'Near edge: a lip of drifted snow in shade, with a few icicle-hung rocks in the corners.'
      ],
      light: 'Blue hour: the sky is the brightest part; the pass lies in soft, even, cool shade, and a cold rim of light catches the tops of the far peaks. No glare, no sparkle and no bright white on the ground.',
      mood: 'crisp, clear and a little lonely — a higher, harder league, beautiful and cold',
      avoid: [
        NO_PORTAL,
        '· No bright white snowfield in the ground band — the frost creatures fighting here are pale blue and white and would vanish against it.'
      ],
      checks: [...ARENA_CHECKS, '· The ground band is mid-value blue-grey, clearly darker than a pale-blue creature standing on it.'],
      plate: arenaPlate({
        base: '#1e2a3e',
        sky: ['#1b2a5a', '#9cc4e6'],
        horizonGlow: ['#e6f4ff', 0.35],
        ground: ['#5a6f8c', '#46586f'],
        lip: ['#3a4a60', '#222c3c'],
        skyline: [
          { kind: 'glow', cx: 0.5, cy: 0.06, rx: 0.5, ry: 0.03, colour: '#5fe0c0', alpha: 0.35 },
          { kind: 'poly', points: [[0, 0.27], [0, 0.14], [0.06, 0.12], [0.12, 0.2], [0.2, 0.08], [0.28, 0.2], [0.34, 0.27]], colour: '#dfe9f5', alpha: 0.9 },
          { kind: 'poly', points: [[0.66, 0.27], [0.74, 0.1], [0.82, 0.2], [0.9, 0.06], [0.96, 0.16], [1, 0.12], [1, 0.27]], colour: '#dfe9f5', alpha: 0.9 },
          { kind: 'poly', points: [[0, 0.27], [0.2, 0.22], [0.4, 0.25], [0.6, 0.23], [0.8, 0.24], [1, 0.22], [1, 0.29], [0, 0.29]], colour: '#6f86a8' }
        ],
        home: ['#ffc070', 0.35],
        rift: ['#1a1f45', 0.55],
        extras: [{ kind: 'glow', cx: 0.95, cy: 0.5, rx: 0.14, ry: 0.4, colour: '#4a3a8a', alpha: 0.25 }]
      })
    }
  }),
  backdrop({
    id: 'legion-arena-stone',
    keys: ['legion-arena-stone'],
    title: 'legion-arena-stone — battle ground: Stone Colosseum, Diamond + Master leagues · 1536×1024',
    blurb: 'the floor of an ancient sandstone colosseum in warm late-afternoon light: EMPTY tiered stone seating and arches curving along the horizon with faded cloth awnings, a broken column at the left, and a broad, flat floor of packed arena earth',
    colour: 'a muted, cool grey-umber for the arena floor, honey sandstone for the walls and tiers, soft sky blue, cool violet-brown shadows, small accents of muted league colours (bronze, silver-grey, gold, teal) on the awnings',
    view: ARENA_VIEW,
    panel: { w: ARENA_OUT.w, h: ARENA_OUT.h },
    output: ARENA_OUT,
    brief: {
      styleRefs: ['images/units/fighter-122.webp', 'images/units/fighter-121.webp'],
      covers: ARENA_COVERS,
      layout: [
        ...ARENA_LAYOUT,
        'Sky and distance: a warm, clear sky with a few soft clouds; the colosseum\'s curved, EMPTY tiers of pale sandstone seating and arches (no spectators) running along the horizon, with a few faded cloth awnings.',
        'Ground: packed arena earth in a muted, cool grey-umber — mid-dark, clearly darker and greyer than the sandstone walls — smooth and even, with a few shallow scuffs and one faint, worn old circle line.',
        'Home (left): a broken sandstone column and a low wall with one plain hanging banner, standing at the horizon.',
        'Opponent\'s approach (right, 78% to 92% of the width): a collapsed section of the arena wall falling into deep shadow, with dust hanging in the air — a dark, hazy hollow with no door, arch or gate in it.',
        'Near edge: the low stone rim of the arena floor, darker, with rubble in the corners.'
      ],
      light: 'Late-afternoon sun from the upper left, warm and golden; long soft shadows falling to the right; the floor lit evenly, a touch darker toward the right side.',
      mood: 'grand and ancient — a famous arena where veterans fight, heroic rather than grim',
      avoid: [
        NO_PORTAL,
        '· No spectators, statues or carved figures anywhere — the tiers are empty stone.',
        '· No bright sand and no tan or brown boulders in the ground band — the stone creatures fighting here are tan, brown and grey and would blend in.'
      ],
      checks: [...ARENA_CHECKS, '· The ground band is a muted grey-umber, clearly different from a tan or brown boulder standing on it; the tiers are empty.'],
      plate: arenaPlate({
        base: '#3a3028',
        sky: ['#6fa6d6', '#f1d9a8'],
        horizonGlow: ['#fff0c8', 0.35],
        ground: ['#6b6052', '#564c42'],
        lip: ['#3e352d', '#241e1a'],
        skyline: [
          { kind: 'poly', points: [[0, 0.1], [0.25, 0.13], [0.5, 0.14], [0.75, 0.13], [1, 0.1], [1, 0.27], [0, 0.27]], colour: '#d8b884' },
          { kind: 'poly', points: [[0, 0.17], [0.5, 0.195], [1, 0.17], [1, 0.215], [0.5, 0.235], [0, 0.215]], colour: '#a98a60', alpha: 0.8 },
          { kind: 'poly', points: [[0.1, 0.04], [0.135, 0.04], [0.135, 0.29], [0.1, 0.29]], colour: '#e0c79a' }
        ],
        extras: [
          { kind: 'fade', axis: 'x', from: 0.5, to: 1, colour: '#1a120c', alpha: 0.25 },
          { kind: 'glow', cx: 0.95, cy: 0.5, rx: 0.14, ry: 0.4, colour: '#5a4a3a', alpha: 0.3 }
        ],
        home: ['#ffd27a', 0.3],
        rift: ['#1c1612', 0.5]
      })
    }
  }),
  backdrop({
    id: 'legion-arena-void',
    keys: ['legion-arena-void'],
    title: 'legion-arena-void — battle ground: Void Rift, Grandmaster + Singularity leagues · 1536×1024',
    blurb: 'a flat plateau of dark, crystal-veined rock floating in deep space: a vast violet-and-indigo nebula sky with soft star fields and a distant ringed planet above, a few floating rock shards drifting at the edges',
    colour: 'near-black indigo and deep violet (#a66cff family accents) in the sky, mid-dark slate-violet rock, teal crystal accents on the home side, pale star specks',
    view: ARENA_VIEW,
    panel: { w: ARENA_OUT.w, h: ARENA_OUT.h },
    output: ARENA_OUT,
    brief: {
      styleRefs: ['images/units/fighter-172.webp', 'images/units/fighter-171.webp'],
      covers: ARENA_COVERS,
      layout: [
        ...ARENA_LAYOUT,
        'Sky and distance: a deep indigo-to-violet nebula with soft star fields, a distant ringed planet upper right, and a few far floating rocks.',
        'Ground: a smooth plateau of slate-violet rock — MID-DARK, a clear step lighter than a black-violet creature and a clear step darker than a pale one — polished and even, with a few thin, faint violet crystal veins; no glow in this band.',
        'Home (left): a small cluster of calm, softly glowing teal crystals on the far edge of the plateau.',
        'Opponent\'s approach (right, 78% to 92% of the width): the plateau breaks off into space, and there the void is darker and more turbulent — a patch of deep black-violet haze with a few rock shards being drawn into it. A hint only: no ring, no spiral, no bright rim.',
        'Near edge: the broken front lip of the plateau, with a few small rock shards floating free below it.'
      ],
      light: 'Cold nebula light from above and behind; the plateau top catches a soft, even violet sheen and the rock rims glow faintly. No bright light in the ground band.',
      mood: 'the top of the ladder: vast, eerie and awe-inspiring — the edge of reality',
      avoid: [
        NO_PORTAL,
        '· No bright nebula, stars or glowing veins in the ground band, and no near-black ground — the void creatures fighting here are dark violet and black and need a floor a step lighter than they are.'
      ],
      checks: [...ARENA_CHECKS, '· The ground band is mid-dark slate-violet: a black creature and a pale one would both stand out on it.'],
      plate: arenaPlate({
        base: '#120c22',
        sky: ['#07061a', '#3a1f6a'],
        horizonGlow: ['#a66cff', 0.4],
        ground: ['#4a3d66', '#3a3052'],
        lip: ['#241c38', '#0e0a1a'],
        skyline: [
          { kind: 'glow', cx: 0.3, cy: 0.08, rx: 0.3, ry: 0.08, colour: '#6a3ac8', alpha: 0.45 },
          { kind: 'glow', cx: 0.65, cy: 0.12, rx: 0.25, ry: 0.07, colour: '#2a5ac8', alpha: 0.35 },
          { kind: 'glow', cx: 0.78, cy: 0.09, rx: 0.045, ry: 0.068, colour: '#c0a0ff', alpha: 0.6 },
          { kind: 'poly', points: [[0.08, 0.14], [0.14, 0.12], [0.16, 0.16], [0.1, 0.18]], colour: '#2a2240' },
          { kind: 'poly', points: [[0.86, 0.18], [0.92, 0.15], [0.95, 0.19], [0.89, 0.21]], colour: '#2a2240' }
        ],
        extras: [{ kind: 'glow', cx: 0.95, cy: 0.5, rx: 0.14, ry: 0.4, colour: '#5a2a9a', alpha: 0.3 }],
        home: ['#3fd8c0', 0.35],
        rift: ['#05030c', 0.6]
      })
    }
  }),
  backdrop({
    id: 'legion-arena-boss',
    keys: ['legion-arena-boss'],
    title: 'legion-arena-boss — battle ground: boss rounds, every league · 1536×1024',
    blurb: 'a scorched battle plain under a storm: a vast, flat field of dark burnt earth, a boiling sky of deep crimson and violet storm clouds with distant forked lightning, and the broken towers of a ruined fortress on the far horizon',
    colour: 'deep crimson, oxblood and bruise-violet sky; dark umber and ash-grey ground; ember-orange rim lights; a warmer, lighter tint on the left home side',
    view: ARENA_VIEW,
    panel: { w: ARENA_OUT.w, h: ARENA_OUT.h },
    output: ARENA_OUT,
    brief: {
      styleRefs: ['enemies/bosses/fire-dragon_256x256.webp', 'images/units/fighter-103.webp'],
      covers: [
        ...ARENA_COVERS,
        'On boss rounds ONE huge boss stands on the RIGHT half — centred at about 76% of the width and 52% of the height, filling most of that half — with a small escort, while the player\'s line stands on the left.'
      ],
      layout: [
        ...ARENA_LAYOUT,
        'Sky and distance: churning crimson-and-violet storm clouds with distant forked lightning; the dark, broken towers of a ruined fortress low on the horizon, centre-left.',
        'Ground: flat, scorched, dark umber-grey earth with a few long faint cracks — smooth and even, no glow.',
        'Home (left): the ground is a touch warmer and lighter, with one torch-lit broken banner pole on the far ground — the last bit of hope.',
        'Behind the boss (the right half, 55% to 95% of the width, 25% to 75% of the height): an ominous deep-red haze glowing softly from behind, so a big dark creature standing there gets a clear silhouette — a glow in the air, not a shape.',
        'Opponent\'s approach (right, 78% to 92% of the width): the red haze thickens into dark smoke.',
        'Near edge: a darker lip of broken, charred rock.'
      ],
      light: 'Stormlight: the brightest values are the lightning and the red glow low behind the right half; the ground is lit dimly and evenly. High drama in the sky, calm on the ground.',
      mood: 'a boss fight — ominous, epic, the stakes are high; dramatic, but still a bright cartoon, not horror',
      avoid: [
        NO_PORTAL,
        '· No boss, dragon, giant, monster, face or creature silhouette anywhere — not in the clouds, the smoke, the haze or the ruins. The game draws the boss.',
        '· No skulls, bones, blood, corpses or gore — it is a family-friendly cartoon.'
      ],
      checks: [...ARENA_CHECKS, '· No shape in the clouds, smoke or haze reads as a creature or a face.'],
      plate: arenaPlate({
        base: '#1a0e12',
        sky: ['#1a0a18', '#8a1e2a'],
        horizonGlow: ['#ff5a3a', 0.45],
        ground: ['#4a3a3a', '#35292a'],
        lip: ['#221618', '#0e0808'],
        skyline: [
          { kind: 'poly', points: [[0.3, 0.245], [0.31, 0.12], [0.325, 0.1], [0.345, 0.125], [0.35, 0.19], [0.4, 0.19], [0.41, 0.06], [0.425, 0.085], [0.44, 0.05], [0.45, 0.19], [0.52, 0.19], [0.53, 0.13], [0.55, 0.155], [0.56, 0.245]], colour: '#140a10' },
          { kind: 'glow', cx: 0.8, cy: 0.08, rx: 0.04, ry: 0.06, colour: '#f0c0ff', alpha: 0.45 }
        ],
        extras: [{ kind: 'glow', cx: 0.76, cy: 0.5, rx: 0.22, ry: 0.3, colour: '#c0283a', alpha: 0.35 }],
        home: ['#ffb060', 0.35],
        rift: ['#0a0406', 0.55],
        zones: [
          ARENA_ZONES[0]!, ARENA_ZONES[1]!, ARENA_ZONES[2]!,
          { rect: [0.58, 0.18, 0.34, 0.66], label: 'boss: keep the haze behind it soft', tone: 'units' },
          ARENA_ZONES[4]!
        ]
      })
    }
  }),
  backdrop({
    id: 'legion-splash-bg',
    keys: ['legion-splash-bg'],
    title: 'legion-splash-bg — loading splash behind the logo · 1920×1080',
    blurb: 'a heroic twilight panorama at the moment two legions meet: a vast battlefield plain under a dramatic sky, warm ember-orange light sweeping in from the left and cool frost-blue and violet light from the right, meeting in a radiant burst of elemental light in the centre of the sky',
    colour: 'deep navy and indigo (#0c1120 to #1c2742) as the base, warm gold and ember orange (#ff6a1f) on the left and in the core, frost blue (#8fd3ff) and violet (#a66cff) on the right',
    view: 'a wide, straight-on panorama with a level horizon at about 72% of the height.\n· No tilt, no fisheye, no dramatic perspective.',
    panel: { w: 1920, h: 1080 },
    output: { w: 1920, h: 1080, ratio: '16:9 (landscape)' },
    brief: {
      styleRefs: ['images/units/fighter-102.webp', 'images/units/fighter-112.webp'],
      covers: [
        'The game\'s logo — a square about 40% of the screen\'s short side — sits dead centre, with the loading percentage just below it. Behind the logo (the middle 25% of the width, 30% to 70% of the height) the painting must be a soft, even glow: no detail, no shapes, no hard edges, so the colourful logo reads cleanly on it.',
        'PORTRAIT PHONES SEE ONLY THE MIDDLE THIRD: held upright, a phone shows just the central 32% of the width, full height. That central strip must work as a complete picture on its own — sky above, the radiant centre, ground below — and the wide sides are a bonus for landscape screens.',
        'Just below the logo (70% to 80% of the height, in the middle third): calm and a little darker, for the loading percentage.'
      ],
      layout: [
        'Centre (the middle third): a radiant burst in the sky behind the logo\'s position — soft rays fanning outward from about 45% of the height, warm gold at the core, tinted ember orange on its left side and frost blue and violet on its right. The core is a smooth, soft glow, not a white-hot blob.',
        'Left third: warm dusk — ember-orange clouds, a far volcanic ridge, and a few tall plain banners in ember orange and stone tan on a hill.',
        'Right third: cool night — frost-blue and violet clouds, far icy peaks and floating rocks, and a few tall plain banners in frost blue and violet.',
        'Ground (72–100%): a dark, wide plain with a few rocks, darkest at the bottom edge; faint trails of glowing embers and frost sparkles drifting up toward the centre.',
        'Top 12%: dark, calm sky.'
      ],
      light: 'A radiant light from the centre of the sky, just behind the logo; the rest falls off into deep, calm shadow toward the edges and corners, painted into the scene itself (not a frame).',
      mood: 'epic and inviting — the whole game in one glance: elemental legions about to clash',
      avoid: [
        '· No armies, soldiers, creatures or figures — only banners and landscape; the logo is the hero.',
        '· No title, logo shape, emblem, crest, shield or lettering — the game places its own logo in the centre.'
      ],
      checks: [
        '· Crop the image to its middle third: it is still a complete picture with a glowing centre.',
        '· The area right behind the centre is a smooth glow a logo can sit on.'
      ],
      plate: {
        base: '#0c1120',
        layers: [
          { kind: 'band', y0: 0, y1: 0.72, from: '#0a0d20', to: '#2a2450' },
          { kind: 'band', y0: 0.72, y1: 1, from: '#141426', to: '#06070e' },
          { kind: 'fade', axis: 'x', from: 0.5, to: 0, colour: '#c8502a', alpha: 0.35 },
          { kind: 'fade', axis: 'x', from: 0.5, to: 1, colour: '#3a5ac8', alpha: 0.3 },
          { kind: 'glow', cx: 0.5, cy: 0.45, rx: 0.3, ry: 0.5, colour: '#ffd27a', alpha: 0.5 },
          { kind: 'glow', cx: 0.5, cy: 0.45, rx: 0.12, ry: 0.22, colour: '#ffe6b0', alpha: 0.35 },
          { kind: 'poly', points: [[0, 0.62], [0.1, 0.56], [0.2, 0.6], [0.3, 0.55], [0.4, 0.66], [0.45, 0.72], [0, 0.74]], colour: '#1e1426' },
          { kind: 'poly', points: [[0.55, 0.72], [0.62, 0.6], [0.7, 0.64], [0.8, 0.52], [0.9, 0.6], [1, 0.55], [1, 0.74]], colour: '#141a36' },
          { kind: 'fade', axis: 'y', from: 0.15, to: 0, colour: '#05060c', alpha: 0.5 },
          { kind: 'fade', axis: 'y', from: 0.8, to: 1, colour: '#05060c', alpha: 0.5 }
        ],
        zones: [
          { rect: [0.342, 0, 0.316, 1], label: 'portrait phone keeps only this', tone: 'crop' },
          { rect: [0.39, 0.3, 0.22, 0.4], label: 'logo', tone: 'ui' },
          { rect: [0.42, 0.72, 0.16, 0.06], label: 'loading %', tone: 'ui' }
        ]
      }
    }
  }),
  backdrop({
    id: 'legion-crown-bg',
    keys: ['legion-crown-bg'],
    title: 'legion-crown-bg — run-end victory: the crown · 1080×1920',
    blurb: 'a triumphant sky: a radiant golden sunburst breaking through parted clouds high above a far battlefield at dawn, the clouds around it lit gold and rose, fading into a deep royal-blue sky at the top and the edges',
    colour: 'warm gold (#ffd23a) and soft amber at the core, rose and peach on the lit cloud edges, deep royal blue, indigo and violet everywhere else',
    view: 'looking up into the sky from the battlefield, with a low level horizon near the bottom.\n· No tilt, no fisheye, no dramatic perspective.',
    panel: { w: 1080, h: 1920 },
    output: { w: 1080, h: 1920, ratio: '9:16 (portrait)' },
    brief: {
      styleRefs: ['images/units/fighter-143.webp', 'images/units/fighter-102.webp'],
      covers: [
        'The game draws a large crown in the centre (about 25% to 55% of the height), a victory title above it (6% to 18%), and the run\'s rewards and two or three buttons below it (60% to 95%), all across the middle 85% of the width.',
        'Put the brightest light exactly behind the crown: a radiant core at 50% of the width and 40% of the height.',
        'The title band (6–18%) and the whole lower band (60–100%) must be calm — smooth, darker, with little detail — because text, numbers and buttons sit there.',
        'Landscape screens see only the middle third of the height (about 34% to 66%): the radiant core must sit inside it.'
      ],
      layout: [
        '0–20%: a deep royal-blue to violet sky, calm, with a few soft, dim stars.',
        '20–60%: the radiant heart of the picture — a warm golden sunburst centred at 50% of the width and 40% of the height, soft god-rays fanning out, parted clouds lit gold and rose around it, a few small glints of light drifting.',
        '60–100%: clouds below the light fading into a deep, calm indigo; along the very bottom, a faint, dark silhouette of a far battlefield ridge with a few tiny plain banners — low and quiet.',
        'Left and right 10%: calmer and darker than the centre; the light falls off smoothly toward the sides.'
      ],
      light: 'One radiant source behind the crown\'s position; everything else is lit by it and falls off smoothly into deep blue at the edges and the bottom.',
      mood: 'pure triumph — the reward moment after ten victories: glorious, warm and celebratory',
      avoid: [
        '· No crown, trophy, throne, emblem, sun face or any object at the centre — the game draws its own crown there; the centre is LIGHT only.',
        '· No confetti, streamers or sparkle clusters in the title band or the lower band.'
      ],
      checks: [
        '· The brightest point is at about 50% across and 40% down — and it is light, not an object.',
        '· Crop to the middle third of the height: the radiant core is still in it.'
      ],
      plate: {
        base: '#0e1030',
        layers: [
          { kind: 'band', y0: 0, y1: 0.6, from: '#0a0c2a', to: '#2a1f5a' },
          { kind: 'band', y0: 0.6, y1: 1, from: '#2a1f5a', to: '#0a0b1e' },
          { kind: 'glow', cx: 0.5, cy: 0.4, rx: 0.75, ry: 0.32, colour: '#ffd23a', alpha: 0.45 },
          { kind: 'glow', cx: 0.5, cy: 0.4, rx: 0.35, ry: 0.16, colour: '#fff0b0', alpha: 0.45 },
          // Soft god-rays fanning out of the core, then lit cloud banks at the sides.
          ...Array.from({ length: 12 }, (_, i): PlateLayer => {
            const t = (i / 12) * Math.PI * 2 + 0.13
            const far = (a: number): readonly [number, number] => [0.5 + Math.cos(a) * 0.6, 0.4 + Math.sin(a) * 0.6 * (1080 / 1920)]
            return { kind: 'poly', points: [[0.5, 0.4], far(t - 0.05), far(t + 0.05)], colour: '#ffe08a', alpha: 0.1 }
          }),
          { kind: 'glow', cx: 0.12, cy: 0.52, rx: 0.25, ry: 0.07, colour: '#ff9aa0', alpha: 0.22 },
          { kind: 'glow', cx: 0.88, cy: 0.5, rx: 0.25, ry: 0.07, colour: '#ff9aa0', alpha: 0.22 },
          { kind: 'poly', points: [[0, 0.9], [0.15, 0.87], [0.3, 0.9], [0.5, 0.86], [0.7, 0.9], [0.85, 0.87], [1, 0.9], [1, 1], [0, 1]], colour: '#0b0a1c' },
          { kind: 'fade', axis: 'x', from: 0.3, to: 0, colour: '#070818', alpha: 0.45 },
          { kind: 'fade', axis: 'x', from: 0.7, to: 1, colour: '#070818', alpha: 0.45 }
        ],
        zones: [
          { rect: [0.1, 0.06, 0.8, 0.12], label: 'title', tone: 'ui' },
          { rect: [0.25, 0.25, 0.5, 0.3], label: 'crown (drawn by the game)', tone: 'ui' },
          { rect: [0.075, 0.6, 0.85, 0.35], label: 'rewards + buttons', tone: 'ui' },
          { rect: [0, 0.342, 1, 0.316], label: 'landscape keeps only this', tone: 'crop' }
        ]
      }
    }
  }),
  backdrop({
    id: 'legion-garrison-bg',
    keys: ['legion-garrison-bg'],
    title: 'legion-garrison-bg — Garrison report header · 1200×600',
    blurb: 'a mighty fortress wall at dusk, seen from outside and a little below: a long, level stretch of battlemented stone wall between two squat round towers, long plain cloth banners hanging from the battlements, torches glowing along the wall-walk, and a warm dusk sky behind',
    colour: 'warm honey-grey stone lit by dusk, a gold and peach sky fading up to violet, the eight legion colours on the banners (ember orange #ff6a1f, frost blue #8fd3ff, stone tan #c8a97e, sky yellow #ffcf2e, void violet #a66cff, curio teal #3fd8c0, tide blue #2fa8f0, wild green #7fd66a), deep blue-violet shadows',
    view: 'a straight-on view of the wall from a little below, with a level horizon.\n· No tilt, no fisheye, no dramatic perspective.',
    panel: { w: 1200, h: 600 },
    output: { w: 1200, h: 600, ratio: '2:1 (landscape)' },
    brief: {
      styleRefs: ['images/units/fighter-122.webp', 'images/units/fighter-141.webp'],
      covers: [
        'It is the header of the Garrison report — a wide strip at the top of a panel. The report\'s title and its "defended / won" tally may be drawn over the lower third, so the lower 35% is calmer and darker: the shadowed foot of the wall and the ground before it, with little detail.',
        'The image may be cropped to a slightly different shape: nothing important within 8% of any edge.'
      ],
      layout: [
        'Sky (0–35%): a warm dusk gradient — soft gold and peach at the horizon behind the wall, rising into dusky violet at the top, with a few lit clouds.',
        'The wall (25–70%): runs the full width, straight and level, with crenellations along its top; a squat round tower at about 20% and another at about 80% of the width; warm torchlight along the wall-walk.',
        'Banners (hanging from the battlements between the towers, 30–65%): six to eight long plain cloth banners, one per legion colour, with simple stripes or chevrons at most.',
        'Foreground (70–100%): the dark, grassy foot of the wall and a few rocks, falling into soft shadow.'
      ],
      light: 'Dusk from behind the wall (the horizon glows behind it) and warm torchlight on the wall face; the foreground lies in shadow.',
      mood: 'safe and proud — your legion held the fort while you were away',
      avoid: [
        '· No gate, portcullis, door or opening in the wall — a closed, solid wall.',
        '· No soldiers, guards, archers or figures on the battlements or anywhere else — the wall stands unmanned in the picture.',
        '· No emblems, crests, animals, faces or letters on the banners.'
      ],
      checks: [
        '· The wall runs level and full-width, and nobody stands on it.',
        '· The lower 35% is darker and plain enough for a line of white text.'
      ],
      plate: {
        base: '#1e1a2a',
        layers: [
          { kind: 'band', y0: 0, y1: 0.4, from: '#3a2a5a', to: '#f0a060' },
          { kind: 'band', y0: 0.4, y1: 0.72, from: '#6a5a58', to: '#4e4248' },
          { kind: 'band', y0: 0.72, y1: 1, from: '#2a2438', to: '#0e0c16' },
          { kind: 'glow', cx: 0.5, cy: 0.37, rx: 0.6, ry: 0.08, colour: '#ffc080', alpha: 0.4 },
          { kind: 'poly', points: [[0, 0.33], [1, 0.33], [1, 0.72], [0, 0.72]], colour: '#6a5a58' },
          { kind: 'poly', points: [[0.14, 0.2], [0.26, 0.2], [0.26, 0.74], [0.14, 0.74]], colour: '#5e504e' },
          { kind: 'poly', points: [[0.74, 0.2], [0.86, 0.2], [0.86, 0.74], [0.74, 0.74]], colour: '#5e504e' },
          ...LEGION_COLOURS.map((c, i): PlateLayer => {
            const x = 0.3 + i * 0.0557
            return { kind: 'poly', points: [[x, 0.36], [x + 0.03, 0.36], [x + 0.03, 0.62], [x + 0.015, 0.59], [x, 0.62]], colour: c, alpha: 0.85 }
          }),
          ...[0.2, 0.35, 0.5, 0.65, 0.8].map((x): PlateLayer => ({ kind: 'glow', cx: x, cy: 0.35, rx: 0.025, ry: 0.04, colour: '#ffb050', alpha: 0.6 })),
          { kind: 'fade', axis: 'y', from: 0.6, to: 1, colour: '#07060c', alpha: 0.4 }
        ],
        zones: [
          { rect: [0.05, 0.65, 0.9, 0.32], label: 'title + tally may sit here', tone: 'ui' },
          { rect: [0.08, 0.08, 0.84, 0.84], label: 'safe inside 8%', tone: 'crop' }
        ]
      }
    }
  })
]

// ─── Merge Legions icon, status and decal SETS ──────────────────────────────
//
// Every family of small pictures the Legions UI draws as inline SVG / CSS
// (art-todo.md) is ONE multi-panel sheet: eight league badges painted in one
// generation come back as one set, where eight single generations come back
// as eight styles. Each panel is sliced to its own file and registered on its
// OWN measured box (the slicer's `cells` layout) — a set is not an animation,
// so there is no cycle to keep steady, only each icon's size and centre.
//
// The references are the game's own drawings: LeagueEmblem / FamilyGlyph /
// FeatureGlyph mounted on the bench's stage, and `legionIconArt.ts` for the
// icons that live inline in component templates. `refFrom: 'drawing'`, so a
// re-export after a slice still hands the painter the drawing, not the
// painting.

const SET_2x1_OUT = { w: 2048, h: 1024, ratio: '2:1' }
const SET_3x2_OUT = { w: 1536, h: 1024, ratio: '3:2' }
const SET_1x1_OUT = { w: 1536, h: 1536, ratio: '1:1' }

const set = (d: Pick<ArtDrawable, 'id' | 'title' | 'blurb' | 'colour' | 'view' | 'panel' | 'cols' | 'rows' | 'refScale' | 'output'>
  & Partial<Pick<ArtDrawable, 'group' | 'doc' | 'note' | 'noun' | 'onGround' | 'styleRefs'>> & { panels: readonly ArtPanel[] }): ArtDrawable => ({
  group: 'icons',
  doc: 'PROMPTS-LEGIONS-ICONS.md',
  bg: 'magenta',
  fresh: true,
  refFrom: 'drawing',
  noun: 'icons',
  ...d,
  keys: d.panels.map((p) => p.key)
})

const SETS: ArtDrawable[] = [
  set({
    id: 'legion-league-badges',
    // Re-roll (2026-09-24): the first return drew panel borders and came back a
    // near-flat trace. These accepted painted icons show the finish to match.
    styleRefs: ['images/legion/icons/shield.webp', 'images/legion/icons/crown.webp', 'images/attacks/shield-crest_256x256.webp'],
    title: 'League badges — the eight trophy leagues (4×2 set)',
    blurb: 'the eight league badges of the trophy ladder, one per panel: a faceted heraldic shield in the league\'s own colour with a cut gem set in its middle and a pale bevel inside its rim, gaining one ornament per league as they climb — studs along the top rim, then a small wing at each side, a bigger gem, a small gold crown on the top point, a dashed halo ring behind — until the last one is dark with a black core in its gem',
    colour: 'each badge in its league colour (listed per panel), a darker shade of it for the shadow side, near-black ink (#10131f) outlines, pale gold (#fff6c8) studs, gold (#ffd23a) crown',
    view: 'front-on, perfectly upright and mirror-symmetrical, every badge the same way up.',
    note: 'Shown from 30 px (the HUD) to about 90 px (the run end), and dimmed to a grey silhouette for a league not reached yet — so each must read by its SHAPE and ornaments alone, not only by its colour. No numbers, no letters, no ribbon with a name on it.',
    panel: { w: 256, h: 256 },
    cols: 4,
    rows: 2,
    refScale: 1,
    output: SET_2x1_OUT,
    panels: [
      { key: 'league-bronze', name: 'Bronze', what: 'a warm bronze shield (#d08a4a, shadow #6a3a14) with a plain cut gem — no ornaments at all' },
      { key: 'league-silver', name: 'Silver', what: 'a cool silver shield (#cfd8e3, shadow #5a6778), the gem, and ONE stud centred on the top rim' },
      { key: 'league-gold', name: 'Gold', what: 'a gold shield (#ffd23a, shadow #8a5a05), the gem, and TWO studs on the top rim' },
      { key: 'league-platinum', name: 'Platinum', what: 'a pale teal shield (#7fe8d8, shadow #1a6a60), the gem, THREE studs, and a small swept wing on each side' },
      { key: 'league-diamond', name: 'Diamond', what: 'an ice-blue shield (#8fd4ff, shadow #1f4f8a), three studs, the wings, and a visibly BIGGER gem' },
      { key: 'league-master', name: 'Master', what: 'a violet shield (#c77dff, shadow #4a1a7a), three studs, the wings, the big gem, and a small gold crown on the top point' },
      { key: 'league-grandmaster', name: 'Grandmaster', what: 'a crimson-rose shield (#ff5a78, shadow #7a0a28) with everything the Master badge has, plus a thin dashed halo ring behind it' },
      { key: 'league-singularity', name: 'Singularity', what: 'a near-black shield (#1a0c24) rimmed in amber gold (#ffb13b) with the halo, crown, wings and studs, and a black core ringed in amber at the heart of its gem, swallowing the light' }
    ]
  }),
  set({
    id: 'legion-family-glyphs',
    title: 'Family glyphs — the eight elemental families (4×2 set)',
    blurb: 'the eight family glyphs, one per panel: each a single solid symbol in its family colour with a dark outline — a flame, a snowflake, a boulder, a wing, an eye, a star, a water drop and a leaf',
    colour: 'each glyph in its family colour (listed per panel), a darker shade of it for the shadow side, a near-black outline',
    view: 'front-on and upright, as the reference draws each one.',
    note: 'The game shows these as small as 16 px, so each is ONE bold symbol with a strong silhouette and no fine detail. No faces, no eyes except the void eye\'s own pupil, no letters. IT MUST READ AGAINST THE DISC IT SITS ON: in the trait chips that disc is a gradient of the glyph\'s OWN family colour, so the heavy dark outline and a pale lit side are what separate the two — a glyph in the same hue and value as the disc under it disappears into it, which is the one way this set can fail that looks fine on its own sheet.',
    panel: { w: 128, h: 128 },
    cols: 4,
    rows: 2,
    refScale: 2,
    output: SET_2x1_OUT,
    panels: [
      { key: 'family-ember', name: 'Ember', what: 'a flame with one inner lick, molten orange (#ff6a1f) with a yellow-hot core' },
      { key: 'family-frost', name: 'Frost', what: 'a six-armed snowflake with a small V at the tip of the upright arms, icy cyan (#8fd3ff)' },
      { key: 'family-stone', name: 'Stone', what: 'a chunky faceted boulder with two crack lines, warm sandstone (#c8a97e)' },
      { key: 'family-sky', name: 'Sky', what: 'a single swept wing with feathered steps along its lower edge, golden yellow (#ffcf2e)' },
      { key: 'family-void', name: 'Void', what: 'an eye: a violet almond (#a66cff) with a large dark pupil and one white glint' },
      { key: 'family-curio', name: 'Curio', what: 'a five-pointed star, teal (#3fd8c0)' },
      { key: 'family-tide', name: 'Tide', what: 'a water drop with a curling highlight on its lower left, ocean blue (#2fa8f0)' },
      { key: 'family-wild', name: 'Wild', what: 'a leaf with its stem and a centre vein, leaf green (#7fd66a)' }
    ]
  }),
  set({
    id: 'legion-hud-icons',
    title: 'HUD icons — hearts, sword, shield, heal, star, skull, padlock (4×2 set)',
    blurb: 'eight small game-interface icons, one per panel: a heart, a broken heart, a sword, a shield, a plus sign, a star, a skull and a padlock',
    colour: 'the colours listed per panel; near-black or deep-shade outlines',
    view: 'front-on and upright, each exactly as the reference angles it (the sword lies diagonally).',
    note: 'Used from 15 px (the HUD hearts) to about 90 px (the round recap): bold, chunky, one clear silhouette each.',
    panel: { w: 128, h: 128 },
    cols: 4,
    rows: 2,
    refScale: 2,
    output: SET_2x1_OUT,
    panels: [
      { key: 'icon-heart', name: 'Heart', what: 'a plump glossy red heart (#ff3d5e) with a dark red outline and one white gloss stroke on its upper left' },
      { key: 'icon-heart-broken', name: 'Broken heart', what: 'a red heart (light #ff7a8a at the top to deep #c8102e at the point) split by ONE jagged crack running from its dip down to its point' },
      { key: 'icon-sword', name: 'Sword', what: 'a short straight sword lying diagonally — pale steel blade (#f4f7ff) pointing to the top left, a gold crossguard (#ffcf2e) and a brown grip at the bottom right' },
      { key: 'icon-shield', name: 'Shield', what: 'a kite shield in bright sky blue (#6fc3ff) with a deep blue rim (#0c3f6a) and a pale ridge down its middle' },
      { key: 'icon-heal', name: 'Heal', what: 'a chunky green plus sign (#6dff9c) with a dark green outline' },
      { key: 'icon-star', name: 'Star', what: 'a plump gold five-pointed star (#ffd23a) with an amber-brown outline' },
      { key: 'icon-skull', name: 'Skull', what: 'a white skull (#f4f7ff) seen from the front: two dark eye sockets each with a small red glint, three tooth lines along its jaw' },
      { key: 'icon-padlock', name: 'Padlock', what: 'a steel padlock (#cfd8e3): a rounded shackle over a squarish body with a keyhole' }
    ]
  }),
  set({
    id: 'legion-result-emblems',
    title: 'Result emblems — crown, crossed swords, cracked shield, broken banner (2×2 set)',
    blurb: 'the four emblems of a round\'s and a run\'s end, one per panel: a gold crown (victory), two crossed swords (a draw, and the FIGHT button), a cracked shield (a lost round) and a torn banner on a snapped pole (a lost run)',
    colour: 'the colours listed per panel; near-black or deep-shade outlines',
    view: 'front-on and upright, as the reference draws each one.',
    note: 'Shown big — up to about 170 px — in the middle of the screen at the moment a fight or a run ends, and as small as 19 px in the HUD (the crown). The cracked shield\'s crack must run straight down its middle, from its top edge to its bottom point: the game splits the picture along that line and lets the halves fall apart.',
    panel: { w: 256, h: 256 },
    cols: 2,
    rows: 2,
    refScale: 2,
    output: SET_1x1_OUT,
    panels: [
      { key: 'icon-crown', name: 'Crown', what: 'a gold crown (#fff6b0 to #ffd23a to #b8740a) with three points each tipped with a pale pearl, a band across its base, a big red gem in the middle and a teal and a pale-blue gem either side of it', keptBy: 'reports/smash-b/kit27-crown-hd.mjs (512 px, 2026-12-22)' },
      { key: 'icon-crossed-swords', name: 'Crossed swords', what: 'two straight swords crossed in an X, pale steel blades (#dce8f5) pointing up, short brown hilts (#8a6a3a) at the bottom' },
      { key: 'icon-shield-cracked', name: 'Cracked shield', what: 'a dark crimson shield (#6a1a22 and #541019) split down its middle by a jagged crack into two halves, a lighter red rim line along its left half' },
      { key: 'icon-banner-broken', name: 'Broken banner', what: 'a torn crimson war banner (#b3202f to #5a0a14) hanging from a snapped wooden pole (#5c4a38) whose right end is bent down, the cloth in two ragged tongues, a small gold shield emblem (#d8b04a) on the left tongue with a crack through it' }
    ]
  }),
  set({
    id: 'legion-meta-icons',
    // Re-roll (2026-09-24): the first return had a sketchy marker line and a
    // flat clip-art finish unlike the other sets. Match these accepted icons.
    styleRefs: ['images/legion/icons/crown.webp', 'images/legion/icons/heart.webp', 'images/legion/families/ember.webp'],
    title: 'Meta icons — codex, battle pass, daily rewards, leaderboard, garrison, relics (3×2 set)',
    blurb: 'six menu icons, one per panel: a book, three stacked rank chevrons, a calendar page, a podium, a castle wall and a gem',
    colour: 'each in the colour listed per panel, near-black outlines',
    view: 'front-on and upright, as the reference draws each one.',
    note: 'Each sits on a round button about 46 px across and on the run end\'s unlock cards, so each is one bold object that reads at 26 px. No letters, no numbers on the calendar or the podium.',
    panel: { w: 128, h: 128 },
    cols: 3,
    rows: 2,
    refScale: 2,
    output: SET_3x2_OUT,
    panels: [
      { key: 'meta-codex', name: 'Codex', what: 'a closed hardback book with its spine on the left, teal (#7fe8d8)' },
      { key: 'meta-battle-pass', name: 'Battle pass', what: 'three stacked chevrons pointing up like a rank insignia, violet (#d8a6ff)' },
      { key: 'meta-daily-rewards', name: 'Daily rewards', what: 'a calendar page with two binding rings on its top edge and a big tick in its middle, sky blue (#8fd4ff)' },
      { key: 'meta-leaderboard', name: 'Leaderboard', what: 'a three-step podium — a short block, the tall middle block, a lower block — amber (#ffb13b)' },
      { key: 'meta-garrison', name: 'Garrison', what: 'a castle wall with three battlement towers and an arched gate in its middle, sandstone (#c8a97e)' },
      { key: 'meta-relics', name: 'Relics', what: 'a cut gem, flat on top and pointed at the bottom, with its facet lines, violet (#c77dff)' }
    ]
  }),
  set({
    id: 'legion-status-sprites',
    group: 'status',
    doc: 'PROMPTS-LEGIONS-VFX.md',
    noun: 'sprites',
    title: 'Battle status sprites — flame, poison bubble, ice frame, shield bubble, stun star, slash (3×2 set)',
    blurb: 'six battle overlays, one per panel: a tongue of flame, a poison bubble, a frame of ice crystals, a round shield bubble, a stun star and a white slash',
    colour: 'the colours listed per panel; dark-shade outlines',
    view: 'front-on and upright, as the reference draws each one.',
    note: 'The game lays these OVER a small fighting unit: three flames flicker at its feet when it burns, bubbles rise when it is poisoned, the ice frame closes around it when it is frozen, the bubble surrounds it while it is shielded, three stars circle its head when it is stunned, and the slash sweeps across it on every melee hit. The ICE FRAME and the SHIELD BUBBLE must leave their middle EMPTY — flat magenta inside the ring — because the unit has to show through them.',
    panel: { w: 128, h: 128 },
    cols: 3,
    rows: 2,
    refScale: 2,
    output: SET_3x2_OUT,
    panels: [
      { key: 'status-flame', name: 'Burn flame', what: 'a single tongue of flame, point up: a white-hot yellow core, yellow, orange (#ff7a1f), a dark red rim' },
      { key: 'status-bubble', name: 'Poison bubble', what: 'a round poison bubble, lime green (#8fe034) with a dark green rim and one white glint' },
      { key: 'status-ice', name: 'Ice frame', what: 'an oval ring of jagged pale-blue ice crystals pointing outward, around an EMPTY middle' },
      { key: 'status-shield', name: 'Shield bubble', what: 'a round magic shield bubble: a bright pale-cyan rim with two white glints on it, the inside EMPTY' },
      { key: 'status-stun', name: 'Stun star', what: 'one plump yellow five-pointed star (#ffe86a) with a dark amber outline' },
      { key: 'fx-slash', name: 'Slash', what: 'a white crescent sweep like a claw mark — thick in its middle, pointed at both ends — with a pale steel-blue edge' }
    ]
  }),
  set({
    id: 'legion-ground-decals',
    // Re-roll (2026-09-24): the first return was a near-flat trace. Painted
    // rock, molten edges and goo to match: a golem, a fire burst, an acid flask.
    styleRefs: ['images/units/fighter-122.webp', 'images/attacks/animations/fire-splitter-vfx-9-frames_384x384.webp', 'images/units/fighter-135.webp'],
    group: 'decal',
    doc: 'PROMPTS-LEGIONS-VFX.md',
    noun: 'ground marks',
    onGround: true,
    title: 'Ground decals — slam crack, scorch, burrow mound, slime goo (2×2 set of 2:1 panels)',
    blurb: 'four marks a fight leaves on the ground, one per panel, each a wide flat patch seen from a low side view: cracked earth, a scorch mark, a heaped mound of soil and a puddle of green slime',
    colour: 'the colours listed per panel; their edges are ragged dark-coloured contours, never a hard black ring',
    view: 'a patch of ground seen from a low side view: every mark is a wide, flat ellipse about twice as wide as it is tall, lying on the ground — no depth, no walls, no horizon.',
    note: 'The game lays these on the battle ground under the fighters for a second or two: the crack where a boss slams, the scorch where a meteor lands, the mound over a burrowing worm, the goo where the slime tower births a slime.',
    panel: { w: 256, h: 128 },
    cols: 2,
    rows: 2,
    refScale: 2,
    output: SET_2x1_OUT,
    panels: [
      { key: 'decal-crack', name: 'Slam crack', what: 'cracked earth: a dark crater in the middle with jagged cracks radiating out across the ground' },
      { key: 'decal-scorch', name: 'Scorch', what: 'a burnt scorch mark: black-brown charred ground with glowing orange embers along its ragged rim' },
      { key: 'decal-mound', name: 'Burrow mound', what: 'a heaped mound of brown soil (#6a5038) with a few loose clods at its foot' },
      { key: 'decal-goo', name: 'Slime goo', what: 'a puddle of glossy green slime (#78d860) with two small bubbles' }
    ]
  })
]

// ─── New 3×3 VFX sheets (painted from the procedural painters) ──────────────
//
// Same lattice and file shape as the shipped `impact-*` / `proj-anim-*`
// sheets (384 × 384, 9 frames). None of these has a painting yet, and most
// have no drawing either — the references are `src/game/vfxPainters.ts`,
// written for the bench, and the prompt asks for the finish of the shipped
// sheets (`fresh`).

/**
 * The shipped sheets the new effects may take their FINISH from — ONLY when a
 * sheet is the effect's OWN element. A 3×3 sheet of another element gets its
 * SUBJECT copied, not just its finish: the first water splash came back with
 * the ice splitter's shards in panels 2–3. Otherwise the refs are single
 * painted sprites (units, relic icons).
 */
const FX_REF = {
  fireBurst: 'images/attacks/animations/fire-splitter-vfx-9-frames_384x384.webp',
  iceBurst: 'images/attacks/animations/ice-splitter-vfx-9-frames_384x384.webp',
  cosmicBurst: 'images/attacks/animations/cosmic-splitter-vfx-9-frames_384x384.webp',
  shadowBurst: 'images/attacks/animations/shadow-splitter-vfx-9-frames_384x384.webp',
  stoneBurst: 'images/attacks/animations/stone-splitter-vfx-9-frames_384x384.webp',
  windBurst: 'images/attacks/animations/wind-impact-vfx-9-frames_384x384.webp',
  cosmicFlight: 'images/attacks/animations/cosmic-projectile-vfx-9-frames_384x384.webp'
} as const

const fxGrid = (d: Omit<ArtDrawable, 'cols' | 'rows' | 'bg' | 'output' | 'panel' | 'refScale' | 'group' | 'doc' | 'fresh' | 'refFrom'>): ArtDrawable => ({
  ...d, group: 'vfx', doc: 'PROMPTS-LEGIONS-VFX.md', cols: 3, rows: 3, bg: 'magenta',
  panel: { w: 128, h: 128 }, refScale: 2, output: GRID_OUT, fresh: true, refFrom: 'drawing'
})

const BURST_TAIL = 'Read left to right along the top row, then the middle row, then the bottom.'

const LEGION_VFX: ArtDrawable[] = [
  fxGrid({ id: 'vfx-proj-anim-water', styleRefs: [FX_REF.cosmicFlight, FX_REF.iceBurst, 'images/units/fighter-131.webp'], keys: ['proj-anim-water'], title: 'Water projectile — flight loop (3×3), the Tide family', blurb: 'a glossy water orb in flight: a round drop of ocean blue with its point at the top, one white gloss highlight, a trail of three shrinking droplets below it and a few specks of spray circling it', colour: 'ocean blue (#2fa8f0) shading to deep sea blue (#0c3f6a), pale aqua highlights, white gloss', view: 'pointing straight UP (north) in every panel.', readPanels: FLIGHT_PANELS, note: 'The Tide family\'s healers throw this. Until it is painted they throw a blue-tinted ICE shard, so it must read as WATER at a glance: round, glossy, liquid — no facets, no crystal.' }),
  fxGrid({ id: 'vfx-impact-water', styleRefs: ['images/units/fighter-131.webp', 'images/units/fighter-132.webp', 'images/attacks/ice-projectile_128x128.webp'], keys: ['impact-water'], title: 'Water impact splash (3×3), the Tide family', blurb: 'a water splash: the water orb lands, flattens into a crown of splash, throws droplets outward in a ring, and ends as a thin mist of specks', colour: 'ocean blue (#2fa8f0), deep sea blue (#0c3f6a), pale aqua spray, white foam', view: 'front-on; the splash spreads evenly from the panel centre.', readPanels: IMPACT_PANELS, gridCheck: 'nominal' }),
  fxGrid({ id: 'vfx-heal-burst', styleRefs: ['images/attacks/heal_128x128.webp', 'images/units/fighter-156.webp', 'images/units/fighter-154.webp'], keys: ['vfx-heal-burst'], title: 'Heal burst (3×3) — the Heal relic, the dryad\'s pulse, Tide heals', blurb: 'a healing burst: a chunky green plus sign pops, a ring of green light spreads at its feet, small leaves and little plus signs fly out and upward, and gold sparkles are left hanging', colour: 'mint and heal green (#6dff9c, #6fe0a0), leaf green (#7fd66a), pale gold sparkles (#fff7b0), dark green outlines', view: 'front-on; the burst rises from the lower middle of the panel.', readPanels: `Panel 1: the plus sign pops, small. Panels 2 and 3: it is at full size and the first leaves and little plus signs fly out. Panels 4 to 6: it rises and SHRINKS, breaking into small plus signs, while the leaves spread and the green ring widens. Panels 7 and 8: only leaves and sparkles are left, fewer and smaller each panel. Panel 9 is a few tiny sparkles, almost empty — that near-empty last panel is correct, do NOT fill it. ${BURST_TAIL}`, gridCheck: 'nominal' }),
  fxGrid({ id: 'vfx-regrow', styleRefs: ['images/units/fighter-153.webp', 'images/units/fighter-156.webp', 'images/units/fighter-152.webp'], keys: ['vfx-regrow'], title: 'Regrowth burst (3×3) — the Wild family springing back', blurb: 'a sprout bursting back to life: a small mound of earth, three green vines curling up out of it with leaves along them and a sparkle at their tips, then leaves tearing loose and spiralling up and away', colour: 'leaf green (#7fd66a), deep forest green (#1f5a1a), brown soil (#6a5038), pale gold sparkles', view: 'front-on; the vines grow up from the bottom middle of the panel.', readPanels: `Panel 1: a mound of earth with the first green tip. Panels 2 to 4: the vines grow up and curl, leaves unfolding along them. Panels 5 and 6: fully grown, the first leaves tear loose. Panels 7 and 8: the vines BREAK APART into loose leaves and shrink back into the mound while the leaves spiral up — fewer, smaller pieces each panel. Panel 9 is a few leaves, almost empty — do NOT fill it. ${BURST_TAIL}`, gridCheck: 'nominal' }),
  fxGrid({ id: 'vfx-frost-nova', styleRefs: [FX_REF.iceBurst, 'images/units/fighter-112.webp'], keys: ['vfx-frost-nova'], title: 'Frost nova (3×3) — ice bursts and the frost dragon', blurb: 'a frost nova: a white-blue flash bursts, a ring of faceted ice shards flies outward with a racing ring of frost, and snowflake specks are left hanging', colour: 'white, pale ice blue (#bfe6ff), icy cyan (#8fd3ff), deep ice-blue outlines (#1f5a8a)', view: 'front-on; the burst spreads evenly from the panel centre.', readPanels: `Panel 1: a bright white-blue flash, the shards just forming around it. Panels 2 and 3: the shards fly out in a ring. Panels 4 to 6: the ring of shards is at its widest, a ring of frost racing out with it. Panels 7 and 8: the shards shrink and fade, snowflakes hang in the air. Panel 9 is a few faint snowflakes, almost empty — do NOT fill it. ${BURST_TAIL}`, gridCheck: 'nominal' }),
  fxGrid({ id: 'vfx-revive', styleRefs: ['images/attacks/revive_128x128.webp', 'images/units/fighter-143.webp', 'images/units/fighter-102.webp'], keys: ['vfx-revive'], title: 'Revive burst (3×3) — Revive Guard and the Wild sprout', blurb: 'a golden revive: a bright four-point spark, hard-edged golden rays, two wings of solid golden feathers spreading wide, a golden halo above them, then drifting feathers and sparkles. The light is ONLY the spark and its hard rays: behind and between the wings there is bare background — no glowing disc, no soft light, no rose or pink tint anywhere', colour: 'warm gold (#ffd23a, #ffe27a), cream white light (#fff0b4), amber-brown outlines', view: 'front-on and mirror-symmetrical; the burst spreads from the panel centre.', readPanels: `Panel 1: a small bright spark. Panels 2 and 3: rays flare and the two light wings spread. Panels 4 and 5: the wings fully open, the halo above them. Panels 6 and 7: the wings BREAK UP into drifting golden feathers — fewer and smaller each panel, every feather solid gold. Panels 8 and 9: a few sparkles, the last one almost empty — do NOT fill it. ${BURST_TAIL}`, gridCheck: 'nominal' }),
  fxGrid({ id: 'vfx-summon', styleRefs: ['images/arena/portal.webp', 'images/attacks/legion-call_128x128.webp'], onGround: true, keys: ['vfx-summon'], title: 'Legion Call portal (3×3) — spectral warriors rising', blurb: 'a spectral portal opening flat on the ground: a glowing cyan ellipse whose dark teal CENTRE holds a swirl of light (no heart shape, no symbol, no object inside it), pale wisps of light rising out of it while it is open', colour: 'deep teal (#021a2a, #0b5f86) centre, bright cyan (#3fd8ff) rim, pale cyan-white (#b8f6ff) light and wisps', view: 'a low side view: the portal lies FLAT on the ground as a wide ellipse, low in the panel, in every panel.', readPanels: `Panel 1: a small slit of light on the ground. Panels 2 and 3: the portal opens wide. Panels 4 to 6: fully open, wisps of light rising out of it. Panels 7 and 8: it closes. Panel 9 is a thin fading line, almost empty — do NOT fill it. ${BURST_TAIL}`, gridCheck: 'nominal' }),
  fxGrid({ id: 'vfx-execute', styleRefs: ['images/attacks/executioners-mark_128x128.webp', FX_REF.shadowBurst, 'images/units/fighter-172.webp'], keys: ['vfx-execute'], title: 'Execute strike (3×3) — the Executioner\'s Mark', blurb: 'an execution strike: a crimson dashed target ring snaps shut, then two white-hot slashes with red edges cross in an X, a white flash where they cross, and red shards burst out', colour: 'crimson (#ff2d4a), white-hot cores, deep blood-red outlines (#4a0010)', view: 'front-on; the strike is centred in the panel.', readPanels: `Panel 1: the red target ring, wide, a small white glint in its middle. Panel 2: the ring tightens and the first slash starts, top left to bottom right. Panel 3: the first slash complete. Panels 4 and 5: the second slash crosses it and the X flashes white. Panels 6 and 7: red shards burst out. Panels 8 and 9: the shards fall and fade, the last one almost empty — do NOT fill it. ${BURST_TAIL}`, gridCheck: 'nominal' })
]

// ─── Effects that need IDENTITY from frame to frame: ONE sprite + code motion ─
//
// Round two painted the black hole as a 3×3 loop and it came back with frames
// that disagree — half glowing gas, half flat stripes. The model repaints every
// panel (ANIMATE.md), so it is ONE painting the game moves: the vortex spins
// inside a squashed wrapper. (The water flight's loop came back consistent on
// its retry and ships as a 3×3 sheet.)

const LEGION_FX_SPRITES: ArtDrawable[] = [
  single({
    id: 'sprite-black-hole',
    keys: ['vfx-black-hole'],
    group: 'fx-sprite',
    doc: 'PROMPTS-LEGIONS-VFX.md',
    fresh: true,
    refFrom: 'drawing',
    styleRefs: ['images/units/fighter-178.webp', 'images/units/fighter-177.webp', FX_REF.shadowBurst],
    title: 'Black hole vortex — ONE sprite the game spins (the Void family\'s artillery)',
    blurb: 'a black hole seen straight from the front: a perfectly black round core with a thin, bright lilac-white rim, four spiral arms of glowing, streaming gas curling around it — pale lilac-white where they leave the core, blue-violet, then deep indigo at their tails — inside a dark indigo disc of gas, and small pale specks being drawn inward along the arms',
    colour: 'a pure black core; blue-leaning violet (#6a4cff), lilac (#a898ff) and pale lilac-white (#e6e0ff) gas; deep indigo (#35258a, #1a1050) at the edges. NO pink, rose or magenta-leaning purple anywhere: the background key removes anything close to magenta, and a pinkish violet comes back half transparent',
    view: 'straight from the FRONT, perfectly circular — a round vortex, not a tilted disk. The game squashes it into a tilted disk itself.',
    note: 'THE GAME SPINS THIS PICTURE — about one full turn every 1.8 seconds, squashed to half its height. So it must be ROTATIONALLY BALANCED: the four arms evenly spaced and the same size, no light coming from one side, no highlight, shadow, lettering or feature that would visibly go round and round with it. The reference draws the arms as flat single-colour bands: that is notation for where they go — paint them as streaming, glowing gas with bright knots and streaks flowing inward. The core stays a perfectly black, flat, round disc with a thin bright rim.',
    panel: { w: 384, h: 384 },
    refScale: 2,
    // A 384 px file: above the slicer's 256 px default cap, so kept as shipped.
    exact: true
  })
]

export const ART_DRAWABLES: readonly ArtDrawable[] = [
  ...UNITS, ...FUSION_UNITS, ...ENEMIES, ...PROJECTILES, ...VFX, ...SPELLS, ...WORLD, ...LEGION_BACKDROPS, ...SETS, ...LEGION_VFX, ...LEGION_FX_SPRITES
]

// ─── Geometry ───────────────────────────────────────────────────────────────

/** The file the pipeline writes (and the renderer probes) for a drawable —
 *  for a SET, its first panel's file (`targetsOf` has them all). */
export const targetOf = (d: ArtDrawable): string => `${ART_PATHS[d.keys[0]!]}.webp`

/** Every file a drawable writes: one per panel for a set, else its one file. */
export const targetsOf = (d: ArtDrawable): string[] =>
  d.panels ? d.panels.map((p) => `${ART_PATHS[p.key]}.webp`) : [targetOf(d)]

/**
 * What the prompt heading names as the return's destination (the Art Desk
 * parses it out of `(<reference>.png → <target>)`). A set writes one file per
 * panel, so it names their folder — without parentheses, which would end the
 * heading's contract early.
 */
export const headingTarget = (d: ArtDrawable): string => {
  if (!d.panels) return targetOf(d)
  const t = targetsOf(d)
  const dir = t[0]!.slice(0, t[0]!.lastIndexOf('/'))
  return t.every((x) => x.startsWith(`${dir}/`)) ? `${dir}/*.webp ×${t.length}` : `${t.length} files`
}

/** Reference image name in art-sheets/. */
export const referenceFile = (d: ArtDrawable): string => `${d.id}.png`

/** Pixel size of the reference image: the lattice, at the reference scale. */
export const referenceSize = (d: ArtDrawable): { w: number; h: number } => ({
  w: d.panel.w * d.cols * d.refScale,
  h: d.panel.h * d.rows * d.refScale
})

/** Every target the manifest can write. */
export const manifestTargets = (): Set<string> => new Set(ART_DRAWABLES.flatMap(targetsOf))

/**
 * The `sheet-index.json` document the slicer reads.
 *
 * Every transparent drawable is a "walk" in the slicer's vocabulary — N panels
 * of ONE thing, never trimmed, keyed, and registered onto the box the bench
 * measured, then composed back into the file the game loads. A single sprite is
 * a one-panel walk; a 3×3 VFX sheet composes back into a 3×3 GRID
 * (`layout: 'grid'`), not a strip. A SET is `layout: 'cells'`: every panel is
 * registered on its OWN measured box (`panelFits`) and written to its own
 * file (`targets`). Opaque backdrops are `scenery`: written at their declared
 * shape, no key.
 */
export const buildIndex = (fits: Record<string, Fit> = {}, panelFits: Record<string, (Fit | null)[]> = {}) => ({
  generator: 'src/game/artSheet.ts',
  sheets: [],
  walks: ART_DRAWABLES.filter((d) => d.bg === 'magenta').map((d) => {
    const ref = referenceSize(d)
    return {
      id: d.id,
      kind: d.group,
      title: d.title,
      file: referenceFile(d),
      // The catalogue keys, so a return saved as `fighter-10.png` still lands.
      // Not for a set: `icon-heart.png` is one panel's name, never the sheet's.
      aliases: d.panels ? [] : [...d.keys],
      target: targetOf(d),
      // a panel another job owns (`keptBy`) gets no target: the slicer skips it
      ...(d.panels ? { targets: d.panels.map((p, i) => (p.keptBy ? null : targetsOf(d)[i])), names: d.panels.map((p) => p.name) } : {}),
      width: ref.w,
      height: ref.h,
      panel: { w: d.panel.w * d.refScale, h: d.panel.h * d.refScale },
      cols: d.cols,
      rows: d.rows,
      frames: d.cols * d.rows,
      layout: d.panels ? 'cells' : d.cols * d.rows > 1 ? 'grid' : 'strip',
      gridCheck: d.gridCheck ?? 'measure',
      anchor: 'centre',
      tight: d.tight === true,
      // Frame height cap for the written file: the shipped frame height. The
      // slicer lowers the 256 default to it, or keeps it outright when `exact`.
      maxEdge: d.panel.h,
      exact: d.exact === true,
      fit: fits[d.id] ?? null,
      ...(d.panels ? { panelFits: panelFits[d.id] ?? null } : {}),
      // Finish references the desk attaches BEFORE the reference (public/-relative).
      ...(styleRefsOf(d).length ? { styleRefs: [...styleRefsOf(d)] } : {})
    }
  }),
  scenery: ART_DRAWABLES.filter((d) => d.bg === 'opaque').map((d) => ({
    id: d.id,
    title: d.title,
    file: referenceFile(d),
    aliases: [...d.keys],
    target: targetOf(d),
    width: d.panel.w,
    height: d.panel.h,
    bg: 'opaque',
    ...(styleRefsOf(d).length ? { styleRefs: [...styleRefsOf(d)] } : {})
  }))
})

// ─── The prompt ─────────────────────────────────────────────────────────────

const pct = (v: number): string => `${Math.round(v * 100)}%`

const STYLE = [
  'STYLE — one art direction for the whole game:',
  '· Vibrant stylized vector cartoon: bold, clean BLACK ink outlines (about 3–5 px at 256 px), flat saturated colour with soft cel shading and one crisp glossy highlight.',
  '· A chunky, readable silhouette that still reads at 48 px on a phone.',
  '· Match the reference\'s own rendering — the same outline weight, the same shading depth, the same amount of detail. This is a repaint of that picture, not a redesign of it.',
  'AVOID — this is exactly how repaints go wrong:',
  '· photographic texture, painterly brush noise, 3D-render gloss, airbrushed gradients',
  '· thin, grey, broken or missing outlines',
  '· fine detail that turns to mush when the sprite is shown small',
  '· text, letters, numbers, logos, signatures or watermarks anywhere'
]

/** STYLE for a `fresh` drawable: the reference is a placeholder that fixes the
 *  DESIGN, and what is asked for is the finish — the one line that differs. */
const STYLE_FRESH = STYLE.map((line) => line.startsWith('· Match the reference\'s own rendering')
  ? '· The attached reference is a flat PLACEHOLDER drawn by the game. It fixes the DESIGN: the silhouette, every part and where it sits, the colours, the size. Keep all of that. It does not fix the FINISH: give it the full painted finish of this game\'s other fighters — soft cel shading, one crisp glossy highlight, a material that reads true to its element, a lively expressive cartoon face — without adding a part the reference does not draw.'
  : line)

/**
 * The clauses every faceless set and effect shares (PROMPT-ANATOMY §8: the
 * style block only grips where it has something to hold). Hoisted, so the
 * icon builder and the effect builder cannot drift apart — the weakest copy
 * is the one that produces the bad batch.
 */
const INK_MEASURED = '· The ink is MEASURED, not an adjective: the outer outline is at its heaviest about 2% of a panel\'s shorter side — the weight of a brush pen, not of a technical pen — with lighter inner lines. Hold the finished sheet at thumbnail size: if an outline has thinned to a hairline there, it is several times too thin.'
const NO_FACE_EXCEPTION = '· A SUBJECT WITH NO FACE IS NOT AN EXCEPTION TO ANY OF THIS. Most of this game\'s art is creatures, so on an object or an effect it is easy to read "flat colour" as the whole brief and hand back vector clip-art. These are painted to exactly the same standard as the creatures: the same ink, the same light, the same shine. And give nothing a face or eyes the reference does not draw.'

const PAINTED_CARTOON = '· Vibrant stylized cartoon, PAINTED: bold, clean BLACK ink outlines, flat saturated colour with soft cel shading in two or three steps and one crisp glossy highlight.'
const paintedLead = (line: string): string => (line.startsWith('· Vibrant stylized vector cartoon') ? PAINTED_CARTOON : line)

/** STYLE for a SET painted from the game's own placeholder drawings. */
const STYLE_SET = STYLE.map(paintedLead).flatMap((line) => line.startsWith('· Match the reference\'s own rendering')
  ? [
      '· The attached reference is a flat PLACEHOLDER drawn by the game. It fixes the DESIGN of every panel: the silhouette, every part and where it sits, the colours, the size in its panel. Keep all of that. It does not fix the FINISH: paint each one like this game\'s painted relic and skill icons — a heavy black ink outline, soft cel shading in two or three steps, one crisp glossy highlight, materials that read true (gold, steel, gem, cloth, stone, water, fire) — without adding a part the reference does not draw.',
      INK_MEASURED,
      NO_FACE_EXCEPTION
    ]
  : [line])

/** STYLE for a NEW effect sheet painted from the game's procedural painter.
 *  The first pilot (the black hole) came back as a clean trace of the flat
 *  placeholder — same striped ring, no glow, nine identical panels — so this
 *  block says in so many words what the placeholder's shapes MEAN and what
 *  each one must become. Never shared with the sets' block (STYLE_SET). */
const FX_LEAD = '· Vibrant stylized cartoon effects, PAINTED: luminous, saturated energy and matter with soft cel shading and crisp highlights, outlined in brush-pen ink in a dark shade of the element\'s own colour.'
const STYLE_FX = [
  ...STYLE.flatMap((line) => {
    if (line.startsWith('· Vibrant stylized vector cartoon')) return [FX_LEAD]
    // An effect's glow IS a gradient: the ban is on shapeless haze, not on light.
    if (line.startsWith('· photographic texture')) return ['· photographic texture, painterly brush noise, 3D-render gloss, a soft airbrushed haze with no shape inside it']
    if (!line.startsWith('· Match the reference\'s own rendering')) return [line]
    return [
      '· The LAYOUT reference is a flat PLACEHOLDER drawn by the game. It fixes the DESIGN: what is in each panel, where it sits, how big it is, its colours, and which panels are nearly empty. It does NOT fix the FINISH. Its flat bands, stripes, dashes, dotted rings and hard single-colour shapes are NOTATION for where things go — never a look to copy. A sheet that comes back as the same flat bands and stripes, neatly repainted, is a trace of the placeholder, and it is unusable.',
      '· FINISH — every shape becomes a painted VOLUME of energy or matter: an inner glow running from a hot white core through the element\'s colour ramp to a deep shade at its edge; soft cel steps, two or three of them; crisp highlights; energy streaks, wisps, sparks and flecks that carry MOTION, stretched and tapered along the way they travel; and brush-pen ink contours in a DARK SHADE OF THE ELEMENT\'S OWN COLOUR (deep violet for void, deep sea blue for water, deep green for nature, deep crimson for the execute), heavier on the outer edge and thinner inside — not a uniform black cartoon line. The finish references are never subjects: no panel may show a shard, flame, rock or creature taken from them.',
      '· The glow lives INSIDE each shape\'s own outline: bright cores and luminous edges painted into the shape itself, never a haze spilling out onto the background (the magenta rule below stands).',
      '· NOTHING IS EVER SEE-THROUGH. A fading thing SHRINKS, breaks into fewer and smaller pieces, or is simply gone in the next panel — it is never painted half-transparent or ghostly, because translucent paint over the magenta ground comes back PINK and grey after the key. Every piece that is present is painted at full, solid colour; light is painted as solid shapes (hard-edged rays, solid rim bands), never as a soft bloom around a shape.',
      '· MOTION BETWEEN PANELS: every panel is a visibly different moment. In a loop each panel advances the rotation or the flow — the streaks, knots and sparks sit somewhere new every time. Hold a thumbnail of panel 1 against a thumbnail of panel 5: if they look alike, the effect will stand still in the game.',
      INK_MEASURED,
      NO_FACE_EXCEPTION
    ]
  }),
  '· flat single-colour bands, stripes, dashes or evenly spaced dots traced from the placeholder, and nine near-identical panels'
]

/** STYLE for marks that lie on the ground: the same finish, but a mark frays
 *  into the floor, so its contour is a dark shade of its own colour — a clean
 *  black ring would read as a hole cut in the stage. */
const STYLE_GROUND = STYLE_SET.map((line) => (line === PAINTED_CARTOON
  ? '· Vibrant stylized cartoon, PAINTED: bold simple shapes, saturated colour with soft cel shading in two or three steps and one crisp highlight where a surface is wet or glowing. Outlines are dark COLOURED contours (a deep shade of the mark\'s own colour), ragged where the mark frays into the ground — never a clean black ring.'
  : line.replace('a heavy black ink outline, ', 'a dark coloured contour, ')))

/** STYLE for a repaint whose reference is right in every way but its LINE:
 *  one bullet, in place of "match its rendering", so the block does not say
 *  both "keep the reference's outline" and "change it" (PROMPT-ANATOMY §8). */
const styleInkFix = (flaw: string): string[] => STYLE.map((line) => (line.startsWith('· Match the reference\'s own rendering')
  ? `· Match the reference's shading depth, its amount of detail and its colours — but NOT its line: ${flaw} are the one flaw this repaint exists to fix. Give it the same clean, heavy BLACK ink outline every other fighter in the game wears (about 3–5 px at 256 px on the outer silhouette, lighter inside). A grey, soft or broken line here is the wrong answer however good the rest is.`
  : line))

/** STYLE_FX for ONE effect sprite the game moves: the same finish, with the
 *  panel wording and the between-panels motion rule taken out (its motion is
 *  code — the note says how). */
const STYLE_FX_SPRITE = STYLE_FX.flatMap((line) => {
  if (line.startsWith('· MOTION BETWEEN PANELS')) return []
  if (line.startsWith('· FINISH')) return [line.replace('no panel may show', 'nothing in the picture may show')]
  if (line.startsWith('· The LAYOUT reference')) {
    return ['· The LAYOUT reference is a flat PLACEHOLDER drawn by the game. It fixes the DESIGN: the silhouette, every part and where it sits, how big it is, its colours. It does NOT fix the FINISH. Its flat bands, stripes and hard single-colour shapes are NOTATION for where things go — never a look to copy. A picture that comes back as the same flat bands, neatly repainted, is a trace of the placeholder, and it is unusable.']
  }
  if (line === INK_MEASURED) return [INK_MEASURED.replace('a panel\'s shorter side', 'the image\'s shorter side').replace('the finished sheet', 'the finished picture')]
  if (line.startsWith('· flat single-colour bands')) return ['· flat single-colour bands, stripes, dashes or evenly spaced dots traced from the placeholder']
  return [line]
})

const styleFor = (d: ArtDrawable): string[] => {
  if (d.inkFix) return styleInkFix(d.inkFix)
  if (d.panels) return d.onGround ? STYLE_GROUND : STYLE_SET
  if (d.fresh && d.cols * d.rows > 1) return STYLE_FX
  if (d.fresh && d.styleRefs?.length) return STYLE_FX_SPRITE
  return d.fresh ? STYLE_FRESH : STYLE
}

/** The canvas's shape in words, for the lead clause. */
const shapeWords = (d: ArtDrawable): string => {
  const r = d.output.w / d.output.h
  if (Math.abs(r - 1) < 0.01) return 'One square image'
  if (Math.abs(r - 2) < 0.01) return 'One landscape image, twice as wide as it is tall —'
  if (Math.abs(r - 1.5) < 0.01) return 'One landscape image, half again as wide as it is tall —'
  return `One ${r > 1 ? 'landscape' : 'portrait'} image`
}

/** The wrong panel counts worth naming (PROMPT-ANATOMY §1). The 3×3 sheets
 *  keep the wording they were first painted with. */
const wrongCounts = (n: number): string => {
  const [a, b] = n === 9 ? [4, 16] : n === 8 ? [6, 16] : n === 6 ? [4, 9] : n === 4 ? [6, 9] : [Math.max(2, n - 2), n * 2]
  return `Not 1, not ${a}, not ${b}.`
}

const BACKGROUND = [
  'BACKGROUND — read this before anything else. It matters more than the style.',
  'Fill every pixel that is not the subject with solid, flat, pure magenta #FF00FF. Treat it as a green-screen: one flat chroma-key colour, edge to edge.',
  '· EXACTLY #FF00FF — red 255, green 0, blue 255. Not pink, not rose, not dusty pink, not mauve, not a soft or tinted version of it. Only the true colour can be cut away cleanly; a near miss has to be flood-filled instead, and a flood fill eats any pale paint it can reach.',
  '· NOT transparent. Transparency gets exported as a grey-and-white CHECKERBOARD and then baked into the artwork as though the squares were paint.',
  '· NOT white, cream, parchment, paper, or any tinted or textured ground.',
  '· The subject must NOT sit on a card, panel, badge, frame or rectangle of any kind. The magenta must touch its outline on every side.',
  '· No drop shadow onto the background, and no vignette.',
  '· The subject itself must contain no magenta or hot pink.',
  '· The colours above are for the SUBJECT. The ground is not part of the painting: it stays a vivid, eye-hurting #FF00FF however the subject is lit.',
  'KEEP ANY GLOW TIGHT. A halo, aura or bloom spreading into the background is measured as part of the subject when the return is fitted back onto the reference — a wide aura comes back as a tiny subject inside a huge smear — and soft light over magenta turns pink instead of transparent. Any glow belongs inside the subject\'s own outline.'
]

const FULL_BLEED = [
  'IT FILLS THE IMAGE, edge to edge, corner to corner. There is NO background behind it and NO magenta anywhere in this one: it is itself the background the game is drawn on top of. No frame, no border, no card, no matting, no rounded corners, no letterboxing.'
]

const shapeLine = (d: ArtDrawable): string[] => {
  if (d.bg === 'opaque') {
    return [
      'WHAT COMES BACK IS ONE FULL-BLEED BACKDROP PAINTING.',
      `One ${d.output.w} x ${d.output.h} image (${d.output.ratio}), the same composition as the attached reference, repainted.`
    ]
  }
  if (d.panels) {
    const n = d.panels.length
    const noun = d.noun ?? 'icons'
    return [
      `WHAT COMES BACK IS A SHEET OF ${n} SEPARATE ${noun.toUpperCase()}, NOT ONE PICTURE.`,
      `${shapeWords(d)} ${d.output.w} x ${d.output.h} pixels (${d.output.ratio}) — holding ${n} SEPARATE ${noun} laid out ${d.cols} across and ${d.rows} down, one per panel, on exactly the grid of the attached reference, read left to right along the top row and then the next.`,
      `· ${n} panels. ${wrongCounts(n)} Exactly ${d.rows} rows of ${d.cols} — do not add a row or a column.`,
      `· ONE big drawing filling the canvas is the wrong answer however well it is painted${d.output.w !== d.output.h ? ', and so is a square canvas' : ''}.`
    ]
  }
  if (d.cols * d.rows > 1) {
    const n = d.cols * d.rows
    return [
      'WHAT COMES BACK IS A SPRITE SHEET, NOT ONE PICTURE.',
      `${shapeWords(d)}, ${d.output.w} x ${d.output.h} pixels, holding ${n} SEPARATE small drawings laid out ${d.cols} across and ${d.rows} down, on exactly the grid of the attached reference.`,
      `· ${n} panels. ${wrongCounts(n)} Exactly ${d.rows} rows of ${d.cols} — do not add a row or a column.`,
      '· ONE big drawing filling the canvas is the wrong answer however well it is painted.'
    ]
  }
  const what = d.group === 'unit' || d.group === 'enemy' || d.group === 'boss' ? 'character' : 'object'
  return [
    'WHAT COMES BACK IS ONE OBJECT ON A FLAT MAGENTA GROUND.',
    d.fresh
      ? `One ${d.output.w} x ${d.output.h} image (${d.output.ratio}) holding exactly ONE ${what}: the new one drawn in the attached reference, painted properly. Not a sheet, not several poses, not a scene.`
      : `One ${d.output.w} x ${d.output.h} image (${d.output.ratio}) holding exactly ONE ${what}: the one in the attached reference, repainted. Not a sheet, not several poses, not a scene.`
  ]
}

const notLine = (d: ArtDrawable): string[] => {
  if (d.bg === 'opaque') {
    return [
      'THIS IS A BACKDROP, NOT A SCENE WITH CHARACTERS.',
      '· Draw ONLY what the reference shows. No characters, no creatures, no units, no UI, no buttons, no text.',
      '· Keep the reference\'s layout: every wall, circle and feature stays where it is.'
    ]
  }
  if (d.panels) {
    return [
      `THIS IS A SET OF ${d.panels.length} SEPARATE ${(d.noun ?? 'icons').toUpperCase()} — the reference settles every argument about what belongs in each panel.`,
      '· Draw ONLY what each reference panel shows, and nothing else, in the same panel.',
      d.onGround
        ? '· Each mark IS the ground it lies on, and nothing more: no horizon, no walls, no grass, no rocks or scenery around it, no card, frame or background plate behind it, no UI, no text, no numbers, no letters.'
        : '· NO ground, no floor, no cast shadow, no scenery, no card, disc, badge, frame or background plate behind any of them, no UI, no text, no numbers, no letters.',
      '· If it is not in the reference, it is not in the picture.'
    ]
  }
  return [
    `THIS IS ${d.cols * d.rows > 1 ? 'ONE EFFECT' : 'ONE SUBJECT'} ALONE — the reference settles every argument about what belongs.`,
    '· Draw ONLY what the reference shows, and nothing else.',
    d.onGround
      ? '· It lies flat on a ground that is NOT drawn: no floor texture, no scenery, no second character, no frame, no UI, no text.'
      : '· NO ground, no floor, no cast shadow, no scenery, no second character, no frame, no UI, no text.',
    '· If it is not in the reference, it is not in the picture.'
  ]
}

/** The grid clauses — independent of whether a fit has been measured yet. */
const gridLines = (d: ArtDrawable): string[] => d.cols * d.rows > 1
  ? [
      d.panels
        ? 'WHERE each one sits is not a composition choice: every one is centred in its OWN panel, exactly where the reference puts it. Do not move one toward its neighbours, do not line them up along a baseline, do not tidy the spacing.'
        : 'WHERE it sits in its panel is not a composition choice: every panel is centred on the same point, the spot the effect is played at. Do not re-centre panels on their own outlines, do not tidy the spacing.',
      'Do NOT draw the panel edges: no boxes, borders, gutters, guides or numbers, in any colour, magenta included. Leave a clear band of magenta between neighbouring panels — no drawing touches its neighbour.'
    ]
  : []

const sizeLine = (d: ArtDrawable, fit: Fit | undefined): string[] => {
  if (d.bg === 'opaque') return []
  const where = d.cols * d.rows > 1 ? 'a panel' : 'the canvas'
  if (!fit) {
    return [
      `SIZE — keep the subject exactly as big as it is in the reference, in the same place in ${where}.`,
      'Bigger is not better here: the game shows this file scaled into a fixed box, and a bigger subject reads as a different, bigger thing next to the others.',
      ...gridLines(d)
    ]
  }
  if (d.panels) {
    return [
      `SIZE — measure each one against its own PANEL, not against the whole sheet. In the reference every one sits centred in its panel at the size READ THE PANELS gives it; the biggest spans ${pct(fit.w)} of a panel's width and ${pct(fit.h)} of its height, and none reaches its panel's edge.`,
      `Keep each one that size and in that place — the same margin of magenta around it. If one reaches much further than ${pct(Math.max(fit.w, fit.h) + 0.1)} of its panel, it is too big.`,
      'Bigger is not clearer here: the game shows each file scaled into a fixed box, and an icon painted bigger than its drawing reads as a different, bigger thing next to the others.',
      ...gridLines(d)
    ]
  }
  const lines = [
    `SIZE — measure it against ${d.cols * d.rows > 1 ? 'the PANEL, not the whole sheet' : 'the CANVAS'}. In the reference the subject spans ${pct(fit.w)} of ${where}'s width and ${pct(fit.h)} of its height, centred ${pct(fit.cx)} across and ${pct(fit.cy)} down.`,
    fit.w < 0.85 && fit.h < 0.85
      ? `Keep it that size and in that place — the same margin of magenta around it. If yours reaches much further than ${pct(Math.max(fit.w, fit.h) + 0.1)} of the ${d.cols * d.rows > 1 ? 'panel' : 'canvas'}, it is too big.`
      : 'Keep it that size and in that place: it reaches right out to the edge in the reference, and it does in yours — but never past it, and never cropped by it.',
    'Bigger is not clearer here: the game shows this file scaled into a fixed box, and a bigger subject reads as a different, bigger thing next to the others.',
    ...gridLines(d)
  ]
  return lines
}

const checkLine = (d: ArtDrawable): string[] => {
  const lines = ['BEFORE YOU CALL IT FINISHED, count and check:']
  if (d.bg === 'opaque') {
    lines.push('· It fills the whole image, edge to edge, with no border, frame or matting.')
    lines.push('· There is not one character, creature, button or word in it.')
    lines.push(`· The canvas is ${d.output.ratio}.`)
    return lines
  }
  if (d.panels) {
    lines.push(`· ${d.cols} panels across, ${d.rows} down, ${d.panels.length} in all.`)
    lines.push(`· Every panel holds exactly one of the ${d.noun ?? 'icons'} — the one READ THE PANELS names for it, in that order.`)
    lines.push('· All of them share one outline weight, one light from the upper left and one level of detail.')
    lines.push('· No panel edges, numbers, labels or guides are drawn.')
  } else if (d.cols * d.rows > 1) {
    lines.push(`· ${d.cols} panels across, ${d.rows} down, ${d.cols * d.rows} in all.`)
    lines.push('· Every panel shows the same effect, at the same size, in the same colours.')
    lines.push('· No panel edges, numbers or guides are drawn.')
  } else {
    lines.push('· There is exactly one subject, and nothing else.')
    lines.push('· It is about as big as in the reference, in the same place.')
  }
  lines.push('· Every pixel that is not the subject is flat, vivid #FF00FF — hold it against a pure magenta swatch, not against your memory of one.')
  lines.push('· No glow spills out onto the magenta.')
  return lines
}

/**
 * STYLE for a backdrop painted from words. The character block above is
 * written for one subject on magenta — outline weight "at 256 px", a glossy
 * highlight, a 48 px silhouette — and read with a landscape in mind most of it
 * does not apply. This is the same art direction for a PLACE, one step quieter
 * than the creatures that will stand on it.
 */
const STYLE_BACKDROP = [
  'STYLE — the art direction of this game\'s characters (the attached style references), applied to a place:',
  '· Vibrant stylized painterly cartoon: big, simple, bold shapes; rich saturated colour; soft cel lighting in two or three clear value steps with a gentle gradient inside each shape; clean, crisp shape edges.',
  '· Outlines: dark COLOURED contours (a deep shade of each shape\'s own colour, never pure black), firm on the nearest shapes and fading out with distance. The characters drawn on top wear heavy black ink — the backdrop stays one step quieter than they are.',
  '· Depth from atmosphere: far shapes lighter, hazier, cooler and lower in contrast; near shapes richer and darker.',
  '· Readable on a phone: a few large masses, not many small ones. Surface texture is SUGGESTED with a few simple strokes, cracks or specks per surface — never an all-over pattern.',
  'AVOID — this is exactly how backdrops go wrong:',
  '· photographic or photo-real texture, realistic rendering, 3D-render gloss, film grain, noise, painterly brush-noise mush',
  '· flat vector clip-art with no light in it, or an all-over busy pattern',
  '· fine, high-contrast detail (speckle, pebbles, grass blades, cracks) where the game puts creatures or buttons',
  '· text, letters, numbers, runes or glyphs that read as writing, logos, signatures or watermarks anywhere'
]

/** The prompt body of a backdrop painted from words (`d.backdrop`). */
const backdropBody = (d: ArtDrawable, b: BackdropBrief): string[] => [
  [
    'WHAT COMES BACK IS ONE FULL-BLEED BACKDROP PAINTING — a NEW painting, not a repaint of anything.',
    `One ${d.output.w} x ${d.output.h} image (${d.output.ratio}): the place described below, painted edge to edge at exactly the shape of the attached plate.`
  ],
  [
    'THIS IS AN EMPTY STAGE — THE GAME DRAWS EVERYTHING THAT MOVES, AND ALL ITS BUTTONS, ON TOP OF IT.',
    '· No characters, creatures, units, people, animals or monsters, and no silhouettes of any — not even tiny ones in the far distance.',
    '· No UI: no buttons, panels, cards, frames, icons, health bars, title areas, or empty boxes waiting for them.',
    '· No text, letters, numbers, runes or symbols that read as writing, and no logos, signatures or watermarks.',
    ...b.avoid
  ],
  [
    'READ THE ATTACHED IMAGES:',
    '· The LAST attached image is the PLATE: a deliberately crude, blurred block-in of this painting at its exact shape. Take from it the canvas shape, the horizon, where each area sits and which areas are light or dark. Do NOT copy its flat colours, soft blobs or empty areas as they are — it has no detail, texture, outlines or atmosphere, and painting those is the job.',
    '· Any other attached image is a STYLE reference: a character from this game. Match how it is painted — its colour, its cel lighting, its bold shapes — but do NOT put it, or anything like it, in the scene.'
  ],
  [`WHAT IT IS: ${d.blurb}.`],
  ['WHERE THE GAME COVERS IT (every position is a % of the canvas, measured from the top-left corner):', ...b.covers.map((l) => `· ${l}`)],
  ['LAYOUT:', ...b.layout.map((l) => `· ${l}`)],
  [`THE VIEW: ${d.view}`],
  [`PALETTE: ${d.colour}.`, `LIGHT: ${b.light}`, `MOOD: ${b.mood}.`],
  STYLE_BACKDROP,
  FULL_BLEED,
  [
    'BEFORE YOU CALL IT FINISHED, count and check:',
    '· It fills the whole image, edge to edge, with no border, frame, matting or rounded corners.',
    '· There is not one character, creature, figure, button or word in it — look again at the far distance, the skyline and the edges, where small figures hide.',
    `· The canvas is ${d.output.ratio}, the same shape as the plate.`,
    ...b.checks
  ],
  [`OUTPUT: one image, ${d.output.w} x ${d.output.h} pixels (${d.output.ratio}). If your tool has an aspect-ratio control, set it to ${d.output.ratio.split(' ')[0]}. PNG if you can choose. No labels, captions, numbers or watermarks.`]
].map((lines) => lines.join('\n'))

/** Every finish reference a drawable carries (a backdrop's live on its brief). */
export const styleRefsOf = (d: ArtDrawable): readonly string[] => d.styleRefs ?? d.backdrop?.styleRefs ?? []

/** What a finish reference IS, in words — the model is told what it is
 *  looking at, so a sheet is not mistaken for a subject to reproduce. */
const refKind = (r: string): string => r.includes('/animations/') ? 'an effect sheet'
  : r.startsWith('images/units/') ? 'a fighter'
    : r.startsWith('images/arena/') ? 'an arena prop'
      : 'an icon'
const refKinds = (refs: readonly string[]): string => {
  const words = refs.map(refKind)
  return words.length === 1 ? words[0]! : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}

/** The clause that tells the model which attached image is which, for a
 *  drawable with FINISH references (the backdrop builder has its own). */
const attachedLine = (d: ArtDrawable): string[] => {
  const n = d.styleRefs?.length ?? 0
  if (!n) return []
  return [
    `READ THE ATTACHED IMAGES — ${n + 1} of them, in this order:`,
    `· The first ${n === 1 ? 'one is a FINISH reference' : `${n} are FINISH references`}: ${refKinds(d.styleRefs!)} this game already ships, painted. Match HOW they are painted: the ink, the glow held inside each shape, the cel steps, the crisp highlights, the energy and the motion. Take nothing else from them — do NOT copy their subjects, shapes, faces, colours or layout into the ${d.cols * d.rows > 1 ? 'panels, and do not add a panel for them' : 'picture'}.`,
    d.cols * d.rows > 1
      ? '· The LAST image is the LAYOUT reference, drawn by the game: it fixes the grid, what is in each panel, where it sits, how big it is and its colours. It is a flat placeholder — STYLE says how to read it.'
      : '· The LAST image is the LAYOUT reference, drawn by the game: it fixes the shape, every part and where it sits, how big it is and its colours. It is a flat placeholder — STYLE says how to read it.'
  ]
}

/** READ THE PANELS for a set: what each panel draws, in order — plus, once
 *  the bench has measured them, how big each one is in its own panel. */
const panelsLine = (d: ArtDrawable, panelFits?: readonly (Fit | null)[] | null): string[] => {
  if (!d.panels) return []
  return [
    `READ THE PANELS — ${d.panels.length} different ${d.noun ?? 'icons'}, in this order, left to right along the top row and then the next:`,
    ...d.panels.map((p, i) => {
      const f = panelFits?.[i]
      const size = f ? ` It spans about ${pct(f.w)} of its panel's width and ${pct(f.h)} of its height.` : ''
      return `· Panel ${i + 1} — ${p.name}: ${p.what}.${size}`
    })
  ]
}

/** The prompt, as "# <heading>\n\n<body>" — the heading names the reference
 *  and the target in its last parenthesis (the Art Desk's contract). */
export const promptFor = (d: ArtDrawable, fit?: Fit, panelFits?: readonly (Fit | null)[] | null): string => {
  if (d.backdrop) return `# ${d.title}  (${referenceFile(d)} → ${targetOf(d)})\n\n${backdropBody(d, d.backdrop).join('\n\n')}`
  const body: string[] = []
  const para = (lines: string[]): void => { if (lines.length) body.push(lines.join('\n')) }
  para(d.styleRefs?.length
    ? shapeLine(d).map((l) => l
      .replace('on exactly the grid of the attached reference.', 'on exactly the grid of the LAST attached image (the layout reference).')
      .replace('on exactly the grid of the attached reference, read', 'on exactly the grid of the LAST attached image (the layout reference), read')
      .replace('the new one drawn in the attached reference', 'the new one drawn in the LAST attached image (the layout reference)'))
    : shapeLine(d))
  // With finish references attached, "the reference" is ambiguous: it is the LAST one.
  para(d.styleRefs?.length
    ? notLine(d).map((l) => l.replace('— the reference settles', '— the LAYOUT reference (the last image) settles'))
    : notLine(d))
  para(attachedLine(d))
  para([`WHAT IT IS: ${d.blurb}.`, ...(d.note ? [d.note] : [])])
  if (d.readPanels) para([`READ THE PANELS: ${d.readPanels}`])
  para(panelsLine(d, panelFits))
  para([`COLOUR IDENTITY (keep the HUE — it is how a player tells this one from the others): ${d.colour}.`])
  para([`THE VIEW: ${d.view}`, d.onGround ? '· No dramatic perspective, no tilt, no horizon.' : '· No dramatic perspective, no tilt, no ground plane.'])
  if (d.panels) {
    para([
      `ONE SET: all ${d.panels.length} ${d.noun ?? 'icons'} are drawn by the same hand for the same game screen — identical outline weight, identical light from the upper left, identical depth of shading, identical gloss. Each keeps its own colours and its own shape (READ THE PANELS).`,
      '· A sheet whose line weight or rendering changes from panel to panel is several different sets side by side, and the result is unusable.'
    ])
  } else if (d.cols * d.rows > 1) {
    para([
      `ONE EFFECT: all ${d.cols * d.rows} panels are the same effect at a different moment. Identical colours, identical materials, identical line weight in every panel — only the moment changes.`,
      '· Effects that change colour or style between panels are several different effects side by side, and the result is unusable.'
    ])
  }
  para(styleFor(d))
  para(sizeLine(d, fit))
  para(d.bg === 'opaque' ? FULL_BLEED : BACKGROUND)
  para(checkLine(d))
  para([`OUTPUT: one image, ${d.output.w} x ${d.output.h} pixels (${d.output.ratio}). If your tool has an aspect-ratio control, set it to ${d.output.ratio.split(' ')[0]}${d.cols * d.rows > 1 ? ' — a return with a different ratio crushes the grid and cannot be cut' : ''}. PNG if you can choose. No labels, captions, numbers or watermarks.`])
  const heading = `${d.title}  (${referenceFile(d)} → ${headingTarget(d)})`
  return `# ${heading}\n\n${body.join('\n\n')}`
}

// ─── The documents ──────────────────────────────────────────────────────────

/** Longer than any backtick run in the body, so the fence cannot close early. */
const fenceFor = (body: string): string => {
  let longest = 0
  for (const run of body.match(/`+/g) ?? []) longest = Math.max(longest, run.length)
  return '`'.repeat(Math.max(3, longest + 1))
}

/** One prompt as a document block: the heading OUTSIDE the fence (it is the
 *  operator's line), the body inside a `text` fence (one-click copy). */
export const block = (text: string): string => {
  const cut = text.indexOf('\n')
  const heading = (cut < 0 ? text : text.slice(0, cut)).replace(/^#+\s*/, '')
  const body = (cut < 0 ? '' : text.slice(cut + 1)).replace(/^\n+/, '')
  const fence = fenceFor(body)
  return [`## ${heading}`, '', `${fence}text`, body, fence].join('\n')
}

/** The prompt body a document block holds — what the Art Desk parses back. */
export const promptBody = (text: string): string => {
  const cut = text.indexOf('\n')
  return (cut < 0 ? '' : text.slice(cut + 1)).replace(/^\n+/, '')
}

const DOC_TITLES: Record<PromptDoc, string> = {
  'PROMPTS-UNITS.md': 'the merge-tier fighters',
  'PROMPTS-ENEMIES.md': 'enemies and bosses',
  'PROMPTS-VFX.md': 'projectiles, VFX sheets and spell icons',
  'PROMPTS-WORLD.md': 'the arena, the grid and the rewards',
  'PROMPTS-LEGIONS-BACKGROUNDS.md': 'the Merge Legions backgrounds',
  'PROMPTS-LEGIONS-ICONS.md': 'the Merge Legions icon sets (league badges, family glyphs, HUD, results, meta)',
  'PROMPTS-LEGIONS-VFX.md': 'the Merge Legions battle sprites, ground decals and new 3×3 VFX sheets'
}

const DEFAULT_INTRO = [
  'For each block: attach the reference named in the heading\'s parenthesis (from `art-sheets/`), then paste the text inside the fence. The heading is for you, not the model — copy only what is inside the fence. Save the return into `art-sheets/painted/` under the reference\'s name (any extension), then `pnpm art:slice`.',
  ''
]

/**
 * The operator's manual for the backdrops painted from words. No `## ` line
 * and no fence in here: the Art Desk and the fence test both read `## ` as a
 * prompt heading and a bare fence as the end of a block.
 */
const LEGION_INTRO = [
  'These ten are NEW paintings, not repaints. Nothing ships at these paths yet: every screen draws a CSS gradient until its file lands in `public/images/legion/`, so they can be painted in any order and dropped in one at a time.',
  '',
  '### How to paint one',
  '',
  '1. **One fresh Gemini chat per backdrop.** A chat that has already painted one drifts toward it on the next.',
  '2. **Attach, in this order:** one or two of the style references named on the block\'s **Attach** line (from `public/`), then the block\'s **plate** from `art-sheets/` — **last**. The plate is a blurred block-in of the composition at the file\'s exact shape, and the shape is the point: Gemini\'s return follows the attached image\'s aspect ratio, not the words, so square style references on their own come back square. If your tool has an aspect-ratio control (AI Studio has one), set it as well.',
  '3. **Paste only what is inside the fence**, never the heading — the heading is for you.',
  '4. If Gemini answers *"I can\'t edit images for you yet"*, or only describes a picture, reply in the same chat: *Generate the image now: one new painting, exactly as described above, using the attached images as the prompt describes them.*',
  '5. **Use the highest resolution on offer** (2K on Nano Banana Pro). A ~1-megapixel return (768×1376, 1376×768, 1264×848) still works — it is upscaled ×1.2–1.4 on the way in — but a 2K return stays crisper.',
  '6. Download it and save it as `art-sheets/painted/<name>.png` — the `.png` name in the heading\'s parenthesis (any image extension is fine).',
  '',
  '### Accept a return only if',
  '',
  '- **Not one character, creature or figure** anywhere — zoom into the skyline, the far distance and the edges, where tiny figures hide. The style references are the usual culprit: re-roll without them if one sneaks in.',
  '- **No text, letters, rune-like glyphs, logo or signature** — and no visible Gemini sparkle watermark in a corner (a backdrop shows its corners; AI Studio returns carry no visible mark).',
  '- **The shape is right**: the ratio in the heading, the same as the plate — not square.',
  '- **The calm zones are calm.** Open the block\'s key (`art-sheets/<name>-key.png`: the plate plus the game\'s UI, unit and crop zones — never sent to Gemini) beside the return, shrink both to phone size, and check that nothing bright, busy or high-contrast sits where the key shows units or UI.',
  '- **Arena grounds:** nothing near the right edge looks like a portal, gate, door, arch, spiral or ring — the game draws its own portal there.',
  '- **No frame, border, rounded corners, letterboxing or painted-in vignette box.**',
  '- **The style matches the fighters**: bold simple shapes, saturated colour, soft cel lighting — not photo-real, not grainy, not flat vector clip-art.',
  '',
  '### Convert and drop in',
  '',
  'The slicer converts in its own private headless Chrome — no npm dependency — and writes each backdrop at the exact size in its heading.',
  '',
  '1. **Once:** the slicer reads `art-sheets/sheet-index.json`, which learns these ten backdrops on the next bench export — `pnpm dev`, then `pnpm art:export` in a second terminal.',
  '2. **Per painting:**',
  '',
  '       pnpm art:slice -- art-sheets/painted/legion-arena-ember.png --fit crop --quality 0.85',
  '',
  '   writes `public/images/legion/arena-ember.webp`. `--fit crop` centre-crops a return that came back at a neighbouring ratio (a 16:9 return of the 2:1 Garrison header) instead of squashing it; `--quality 0.85` keeps a full-screen WebP to a few hundred kB. Add `--dry` first to print the plan and write nothing.',
  '3. `pnpm art:prompts` refreshes `PAINT-STATUS.md`. Reload the game (or `__art.refresh()` in a dev console).',
  '',
  'The plates and keys are rendered from the manifest by `node --import ./scripts/art/ts-resolve.mjs scripts/art/backdrop-plates.mjs` — re-run it after changing a `plate` in `src/game/artSheet.ts`.',
  ''
]

/**
 * The operator's manual for the sets and the new effect sheets. No `## ` line
 * and no fence in here (the Art Desk reads `## ` as a prompt heading and a
 * bare fence as a block's end).
 */
const SET_INTRO = [
  'A block titled "(N×M set)" is ONE generation that comes back as N×M DIFFERENT pictures — the whole family painted by one hand. The slicer cuts every panel to its own file and registers each on its own measured box. A "(3×3)" block is a 9-frame effect sheet, cut back into one 384 × 384 file. The game keeps drawing its own SVG / CSS for every file that is not there yet, so any of these can be painted and dropped in at any time.',
  '',
  'For each block: attach the reference named in the heading\'s parenthesis (from `art-sheets/`), then paste the text inside the fence. The heading is for you, not the model — copy only what is inside the fence. Save the return into `art-sheets/painted/` under the reference\'s name (any extension), then `pnpm art:slice`. The numbered key sheet `art-sheets/<name>-key.png` (never sent) names every panel.',
  '',
  'Accept a set only if every panel holds the subject its key names, in that order; all panels share one outline weight and one light; the ice frame and the shield bubble keep an EMPTY magenta middle; nothing has grown a face; and there is no text anywhere.',
  ''
]

/** The effects document: the sets' manual, plus the finish-reference rule. */
const FX_INTRO = [
  ...SET_INTRO,
  'A block with an **Attach, in this order** line under its heading takes several images: attach the FINISH references it names first (from `public/`, in that order), then the layout reference LAST — the Art Desk attaches them the same way. The prompt tells the model which is which; a return that copies a finish reference\'s subject into a panel is a re-roll.',
  ''
]

const DOC_INTROS: Partial<Record<PromptDoc, string[]>> = {
  'PROMPTS-LEGIONS-BACKGROUNDS.md': LEGION_INTRO,
  'PROMPTS-LEGIONS-ICONS.md': SET_INTRO,
  'PROMPTS-LEGIONS-VFX.md': FX_INTRO
}

/** The operator's line under a backdrop's heading — outside the fence, so it
 *  is never copied into the model; the Art Desk's parser skips it. */
const attachLine = (d: ArtDrawable, b: BackdropBrief): string =>
  `**Attach:** ${b.styleRefs.map((r) => `\`public/${r}\``).join(' and/or ')} (style), then the plate \`art-sheets/${referenceFile(d)}\` LAST · `
  + `**Save the return as:** \`art-sheets/painted/${referenceFile(d)}\` · **Ships as:** \`public/${targetOf(d)}\`, ${d.panel.w}×${d.panel.h} · `
  + `**Check it against:** \`art-sheets/${d.id}-key.png\``

/** The operator's line under a sheet with FINISH references: which images to
 *  attach, in which order. Outside the fence; the Art Desk reads the same
 *  line to attach them itself (`parsePromptDoc` → `styleRefs`). */
const attachRefsLine = (d: ArtDrawable, refs: readonly string[]): string =>
  `**Attach, in this order:** ${refs.map((r) => `\`public/${r}\``).join(', ')} (finish), then the layout reference \`art-sheets/${referenceFile(d)}\` LAST · `
  + `**Save the return as:** \`art-sheets/painted/${referenceFile(d)}\``

const docBlock = (d: ArtDrawable, fit: Fit | undefined, panelFits?: readonly (Fit | null)[] | null): string => {
  const text = block(promptFor(d, fit, panelFits))
  const line = d.backdrop ? attachLine(d, d.backdrop) : d.styleRefs?.length ? attachRefsLine(d, d.styleRefs) : null
  if (!line) return text
  const cut = text.indexOf('\n')
  return `${text.slice(0, cut)}\n\n${line}${text.slice(cut)}`
}

export const promptDocs = (fits: Record<string, Fit> = {}, panelFits: Record<string, (Fit | null)[]> = {}): Record<PromptDoc, string> => {
  const out = {} as Record<PromptDoc, string>
  for (const doc of Object.keys(DOC_TITLES) as PromptDoc[]) {
    const items = ART_DRAWABLES.filter((d) => d.doc === doc)
    out[doc] = [
      `# Prompts — ${DOC_TITLES[doc]}`,
      '',
      'Generated from `src/game/artSheet.ts` by `pnpm art:prompts` (or the `/#/art-sheets` bench export). Do not edit by hand — edit the manifest and regenerate.',
      '',
      ...(DOC_INTROS[doc] ?? DEFAULT_INTRO),
      ...items.flatMap((d) => [docBlock(d, fits[d.id], panelFits[d.id]), ''])
    ].join('\n')
  }
  return out
}

// ─── Backdrop plates ────────────────────────────────────────────────────────

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * The PLATE for a backdrop painted from words, as an SVG document at the
 * reference's pixel size — or, with `key`, the same plate with the zones the
 * game covers drawn and labelled over it (the operator's check sheet; never
 * sent to the model). Pure string work: `scripts/art/backdrop-plates.mjs`
 * rasterises it, and a bench could render it as it is.
 */
export const plateSvg = (d: ArtDrawable, key = false): string | null => {
  const plate = d.backdrop?.plate
  if (!plate) return null
  const { w: W, h: H } = referenceSize(d)
  const S = Math.min(W, H)
  const n = (v: number): string => String(Math.round(v * 10) / 10)
  const X = (f: number): string => n(f * W)
  const Y = (f: number): string => n(f * H)
  const defs: string[] = [
    `<filter id="soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${n(S * 0.01)}"/></filter>`
  ]
  const body: string[] = [`<rect width="${W}" height="${H}" fill="${plate.base}"/>`]
  plate.layers.forEach((l, i) => {
    const id = `l${i}`
    if (l.kind === 'band') {
      defs.push(`<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${l.from}"/><stop offset="1" stop-color="${l.to}"/></linearGradient>`)
      body.push(`<rect x="0" y="${Y(l.y0)}" width="${W}" height="${n((l.y1 - l.y0) * H)}" fill="url(#${id})"/>`)
    } else if (l.kind === 'fade') {
      const [a, b] = l.axis === 'x' ? [X(l.from), X(l.to)] : [Y(l.from), Y(l.to)]
      const coords = l.axis === 'x' ? `x1="${a}" y1="0" x2="${b}" y2="0"` : `x1="0" y1="${a}" x2="0" y2="${b}"`
      defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" ${coords}><stop offset="0" stop-color="${l.colour}" stop-opacity="0"/><stop offset="1" stop-color="${l.colour}" stop-opacity="${l.alpha}"/></linearGradient>`)
      body.push(`<rect width="${W}" height="${H}" fill="url(#${id})"/>`)
    } else if (l.kind === 'glow') {
      defs.push(`<radialGradient id="${id}"><stop offset="0" stop-color="${l.colour}" stop-opacity="${l.alpha}"/><stop offset="1" stop-color="${l.colour}" stop-opacity="0"/></radialGradient>`)
      body.push(`<ellipse cx="${X(l.cx)}" cy="${Y(l.cy)}" rx="${X(l.rx)}" ry="${Y(l.ry)}" fill="url(#${id})"/>`)
    } else {
      const pts = l.points.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')
      body.push(`<polygon points="${pts}" fill="${l.colour}" fill-opacity="${l.alpha ?? 1}" filter="url(#soft)"/>`)
    }
  })
  if (key) {
    const TONE = { ui: '#ff9a3c', units: '#5dff9a', crop: '#ffffff' } as const
    const font = n(S * 0.026)
    for (const z of plate.zones) {
      const [x, y, w, h] = z.rect
      const c = TONE[z.tone]
      const fill = z.tone === 'crop' ? 'none' : c
      const dash = z.tone === 'crop' ? ` stroke-dasharray="${n(S * 0.015)} ${n(S * 0.01)}"` : ''
      body.push(`<rect x="${X(x)}" y="${Y(y)}" width="${X(w)}" height="${Y(h)}" fill="${fill}" fill-opacity="0.16" stroke="${c}" stroke-width="${n(S * 0.004)}"${dash}/>`)
      const tx = X(x + 0.01)
      const ty = z.tone === 'crop' ? Y(y + h - 0.012) : Y(y + 0.012)
      const base = z.tone === 'crop' ? 'auto' : 'hanging'
      body.push(`<text x="${tx}" y="${ty}" dominant-baseline="${base}" font-family="Arial, Helvetica, sans-serif" font-size="${font}" font-weight="700" fill="${c}" stroke="#000" stroke-width="${n(S * 0.004)}" paint-order="stroke">${esc(z.label)}</text>`)
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs.join('')}</defs>${body.join('')}</svg>`
}
