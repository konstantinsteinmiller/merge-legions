/**
 * ─── Promotion manifest — the art that goes OUTSIDE the game ────────────────
 *
 * A side step of the art pipeline (`scripts/art/art-promotion.mjs`, `pnpm
 * art:promotion`), and a side step on purpose: nothing here is a drawable. The
 * renderer never probes for any of it and the slicer never cuts it. These are
 * the cover images a PORTAL asks for — CrazyGames' 16:9 / 2:3 / 1:1 trio,
 * Poki's square thumbnail, the 9:16 a vertical feed wants — and they land in
 * `src/assets/promotion/` where a submission picks them up, never in `public/`
 * where a build would ship them to every player.
 *
 *   plate (the game's own cast, composited at the target aspect)
 *         → painter (the Art Desk's Gemini window, one generation per aspect)
 *         → master in `art-sheets/promotion/painted/`
 *         → every deliverable size cut from its OWN family's master
 *
 * THREE RULES THIS FILE EXISTS TO HOLD:
 *
 * 1. NO TEXT, NO UI, NO LOGO in a cover. Portals typeset the game's name over
 *    the art in their own type (Poki's own guide says text-free thumbnails
 *    perform better outright); a painted title crosses theirs. The logo ships
 *    as its own file.
 *
 * 2. A DELIVERABLE IS ONLY EVER CUT FROM ITS OWN ASPECT. 1080x1920 is not a
 *    1920x1080 rotated or centre-cropped: the dragon that fills the right third
 *    of the landscape is off the edge of a portrait. One painting per family,
 *    every size in it a pure resize.
 *
 * 3. THE PLATE IS THE FALLBACK. A family with no painting still ships, cut from
 *    its plate, so the deliverables folder is never half a folder.
 *
 * Pure TypeScript — loadable under plain Node through
 * `scripts/art/ts-resolve.mjs`, like `artSheet.ts`.
 */

// ─── Shapes ─────────────────────────────────────────────────────────────────

export interface CoverSize {
  w: number
  h: number
}

/**
 * One sprite laid onto a plate.
 *
 * `size` is a fraction of the plate's SHORT side, never its width, so the same
 * cast lands at the same physical size whether the plate lies down or stands
 * up. Keyed to the long side, a hero that reads in 16:9 is a speck in 9:16.
 */
export interface PlateLayer {
  /** Path under `public/` — a sprite the game already ships. */
  src: string
  /** Centre of the layer, as a fraction of the plate. */
  cx: number
  cy: number
  /** Width, as a fraction of the plate's short side. */
  size: number
  /** Degrees clockwise. */
  rotate?: number
  /** Mirror horizontally — so an enemy on the right faces the hero. */
  flip?: boolean
  /** 0..1. */
  opacity?: number
}

export interface CoverAspect {
  /** `16x9` — the id everything keys on, and the plate's filename. */
  id: string
  label: string
  /** The plate handed to the painter. Its SHAPE is what makes the return come
   *  back at this aspect: an image model follows the reference far more
   *  reliably than a ratio written in words. */
  plate: CoverSize
  /** Every deliverable cut from this family's master. */
  sizes: CoverSize[]
  /** The painted backdrop the plate stands on (path under `public/`). */
  backdrop: string
  /** The cast, back to front. */
  layers: PlateLayer[]
  /** Where the eye is meant to land — the hero's own centre. The plate pools
   *  light here and darkens the corners away from it. */
  focus: { x: number; y: number }
  /** Why this aspect exists, in the prompt's own words. */
  shot: string[]
}

// ─── The cast ───────────────────────────────────────────────────────────────
//
// The sprites the game ships, so the painter restyles THIS game's characters
// instead of inventing a generic fantasy cast. The hero is the Phoenix
// Sovereign — rank 2 of Ember, the first merge every new player makes (round 1
// hands out three Magma Motes), and the warmest, most saturated creature in the
// roster, which is what survives a 200 px carousel tile. The antagonist is the
// Silver Dragon boss: steel blue, so hot orange against icy blue is the one
// complementary clash in the picture and it sits exactly on the hero.

const U = (tier: number): string => `images/units/fighter-${tier}.webp`

const HERO = U(102)              // Phoenix Sovereign
const MOTE = U(101)               // Magma Mote — what the phoenix was merged from
const BOSS = 'enemies/bosses/silver-dragon_256x256.webp'
const BRUTE = U(121)              // Boulder Brute (stone)
const WISP = U(113)              // Frostfire Wisp (frost)
const OWL = U(144)               // Star Owl (sky)
const GOBLIN = 'enemies/goblin_256x256.webp'

const BG_WIDE = 'images/legion/bg-landscape.webp'
const BG_TALL = 'images/legion/bg-portrait.webp'

// ─── The four families ──────────────────────────────────────────────────────
//
// Plate = the family's largest deliverable or an exact multiple of it, so the
// cut is a clean downscale. The free Gemini app hands back ~1.1 MP whatever it
// is asked (1376x768 for a 16:9 plate), so the two big deliverables are a
// ~1.4x upscale of the return — a cover survives that; a sprite would not.

export const COVER_ASPECTS: CoverAspect[] = [
  {
    id: '16x9',
    label: '16:9 landscape',
    plate: { w: 1920, h: 1080 },
    sizes: [{ w: 1920, h: 1080 }],
    backdrop: BG_WIDE,
    focus: { x: 0.46, y: 0.48 },
    layers: [
      { src: OWL, cx: 0.2, cy: 0.3, size: 0.22, rotate: -12 },
      { src: WISP, cx: 0.27, cy: 0.62, size: 0.24, rotate: 10 },
      { src: GOBLIN, cx: 0.9, cy: 0.86, size: 0.26, rotate: 8 },
      { src: MOTE, cx: 0.36, cy: 0.8, size: 0.17, rotate: -18 },
      { src: MOTE, cx: 0.55, cy: 0.84, size: 0.16, rotate: 16 },
      { src: BOSS, cx: 0.82, cy: 0.42, size: 0.78 },
      { src: HERO, cx: 0.46, cy: 0.47, size: 0.66, rotate: 8 },
      { src: BRUTE, cx: 0.1, cy: 0.84, size: 0.36, rotate: -6 }
    ],
    shot: [
      'A WIDE LANDSCAPE SHOT — the full-width hero image at the top of a game page,',
      'and the tile a portal carousel shows at about 200 x 112 pixels. The Phoenix',
      'Sovereign is dead centre and takes up more than half the height of the frame,',
      'wings spread wide across the middle. The Silver Dragon fills the right third,',
      'rearing up and cropped by the right edge; the clash of fire and frost happens',
      'between them, just right of centre. The allied legion charges in from the left',
      'behind the hero, one Boulder Brute big and cropped in the bottom-left corner.'
    ]
  },
  {
    id: '9x16',
    label: '9:16 portrait',
    plate: { w: 1080, h: 1920 },
    sizes: [{ w: 1080, h: 1920 }],
    backdrop: BG_TALL,
    focus: { x: 0.5, y: 0.52 },
    layers: [
      { src: BOSS, cx: 0.72, cy: 0.17, size: 1.0, rotate: -10 },
      { src: WISP, cx: 0.14, cy: 0.76, size: 0.3, rotate: 10 },
      { src: OWL, cx: 0.86, cy: 0.77, size: 0.28, rotate: -10 },
      { src: MOTE, cx: 0.34, cy: 0.83, size: 0.26, rotate: -18 },
      { src: MOTE, cx: 0.66, cy: 0.85, size: 0.25, rotate: 16 },
      { src: HERO, cx: 0.5, cy: 0.52, size: 0.92, rotate: -4 },
      { src: BRUTE, cx: 0.12, cy: 0.95, size: 0.44, rotate: -6 }
    ],
    shot: [
      'A TALL PORTRAIT SHOT, the shape of a phone held upright. Build it as ONE',
      'vertical gesture read from top to bottom: the Silver Dragon looms over the top',
      'quarter, head and jaws coming DOWN into the frame; the Phoenix Sovereign is in',
      'the exact centre, enormous, surging UP at it; the merge flash and the two Magma',
      'Motes it was born from blaze in the lower quarter below it. The fire-and-frost',
      'clash sits between the phoenix and the dragon, about a third of the way down.',
      'Do not lay the landscape composition on its side, and keep everything that',
      'matters out of the left and right margins of a frame this narrow.'
    ]
  },
  {
    id: '2x3',
    label: '2:3 portrait',
    plate: { w: 1024, h: 1536 },
    sizes: [{ w: 800, h: 1200 }],
    backdrop: BG_TALL,
    focus: { x: 0.5, y: 0.54 },
    layers: [
      { src: BOSS, cx: 0.72, cy: 0.18, size: 0.94, rotate: -10 },
      { src: WISP, cx: 0.12, cy: 0.76, size: 0.26, rotate: 10 },
      { src: OWL, cx: 0.88, cy: 0.76, size: 0.25, rotate: -10 },
      { src: MOTE, cx: 0.33, cy: 0.85, size: 0.22, rotate: -18 },
      { src: MOTE, cx: 0.67, cy: 0.87, size: 0.21, rotate: 16 },
      { src: HERO, cx: 0.5, cy: 0.54, size: 0.86, rotate: -4 },
      { src: BRUTE, cx: 0.1, cy: 0.94, size: 0.38, rotate: -6 }
    ],
    shot: [
      'A PORTRAIT POSTER, a little wider than a phone screen — CrazyGames shows it in',
      'its portrait grid. The same vertical gesture as the tall shot: dragon looming',
      'down from the top, the Phoenix Sovereign huge in the centre surging up at it,',
      'the merge flash below — with just enough width for one ally charging in on',
      'each side.'
    ]
  },
  {
    id: '1x1',
    label: '1:1 square',
    plate: { w: 1024, h: 1024 },
    sizes: [
      { w: 800, h: 800 },
      { w: 628, h: 628 },
      { w: 600, h: 600 },
      { w: 512, h: 512 }
    ],
    backdrop: BG_WIDE,
    focus: { x: 0.47, y: 0.54 },
    layers: [
      { src: BOSS, cx: 0.9, cy: 0.2, size: 0.72, rotate: -15 },
      { src: MOTE, cx: 0.26, cy: 0.86, size: 0.2, rotate: -18 },
      { src: MOTE, cx: 0.66, cy: 0.9, size: 0.19, rotate: 16 },
      { src: HERO, cx: 0.47, cy: 0.54, size: 0.8, rotate: 6 }
    ],
    shot: [
      'A SQUARE TILE — the one that sits in a grid of forty other squares and has to',
      'win, shown as small as 200 pixels across. Crop in HARDER than the wide shot:',
      'the Phoenix Sovereign alone fills most of the square, its face in the centre,',
      'wing tips cropped by the edges. Only the Silver Dragon\'s head and one claw',
      'break in from the top-right corner, frost breath blasting at the phoenix. No',
      'allies — at this size they are mud. Two Magma Motes fuse in the bright flash',
      'below the hero.'
    ]
  }
]

/** Every deliverable cover, flat, with the family it is cut from. */
export const coverDeliverables = (): Array<{ aspect: CoverAspect; size: CoverSize }> =>
  COVER_ASPECTS.flatMap((aspect) => aspect.sizes.map((size) => ({ aspect, size })))

/** jpg for the portals that still ask for one, webp for everything modern. */
export const COVER_FORMATS = ['jpg', 'webp'] as const
export type CoverFormat = (typeof COVER_FORMATS)[number]

/** `cover_1920x1080.jpg` — this repo's existing naming; the size is in the name
 *  because the thing on the other end is a file picker in a submission form. */
export const coverFile = (size: CoverSize, format: CoverFormat | string): string =>
  `cover_${size.w}x${size.h}.${format}`

/** The plate a family is painted from, and the stem its master is filed under. */
export const plateStem = (aspect: CoverAspect): string => `cover-${aspect.id}`

// ─── The prompt ─────────────────────────────────────────────────────────────

const DELIVERABLE = (a: CoverAspect): string[] => [
  'WHAT COMES BACK',
  `ONE finished piece of cover art, ${a.plate.w} x ${a.plate.h} pixels, exactly`,
  `${a.label}, filled edge to edge. One single image and nothing else — not a sheet`,
  'of options, not a grid, not two versions side by side, not a mock-up of a store',
  'page or a phone, not a poster with a border or a mount around it. The painting',
  'runs all the way to all four edges.'
]

/** Stated as a fact about the picture rather than a style note: "there is no
 *  interface in this world" binds where "no UI" reads as a preference. */
const EXCLUSIONS = [
  'WHAT IS NOT IN IT',
  '· NO TEXT ANYWHERE. No title, no game name, no tagline, no caption, no number,',
  '  no letter on a banner or a flag, no rune that looks like a letter, no',
  '  signature, no watermark, no studio mark, no age rating. Every portal typesets',
  '  the game\'s name over this art in its own type; a painted title crosses theirs',
  '  and gets the cover sent back.',
  '· NO LOGO and no wordmark. The logo is a separate file delivered beside this one.',
  '· NO USER INTERFACE of any kind: no buttons, no health bars, no damage numbers,',
  '  no coin counter, no timer, no stars, no level badge, no card frames, no grid',
  '  slots, no merge arrows, no tutorial hand, no HUD, no phone or browser frame.',
  '· No border, no frame, no rounded corners, no letterboxing, no bars. The art IS',
  '  the whole rectangle.'
]

const WHAT_IT_IS = [
  'WHAT IT IS',
  'Cover art for Merge Legions, a bright cartoon auto-battler where you merge two',
  'identical elemental creatures into a mightier one and send your legion into',
  'battle. The picture is the most exciting half-second the game has: a merge',
  'has JUST happened — two Magma Motes slammed together in a blinding white-gold',
  'flash — and the Phoenix Sovereign they became is bursting out of that flash,',
  'wings flung wide, diving talons-first at the Silver Dragon boss, an instant',
  'before the hit lands. Its fire meets the dragon\'s frost breath in a burst of',
  'sparks, embers and ice shards.'
]

/**
 * Named AND shown: the plate's identity holds for the subject the prompt talks
 * about most and loosens over the extras, which come back as creatures that are
 * in no sprite folder unless they are described as well.
 *
 * Built from the aspect's OWN layers. Describing the legion to a plate that has
 * none reads as an invitation: the first square came back with a Boulder
 * Brute, an owl, a goblin and TWO Frostfire Wisps, "only where the plate has
 * them" notwithstanding. A character the plate leaves out is not mentioned.
 */
const CAST = (a: CoverAspect): string[] => {
  const has = (src: string): boolean => a.layers.some((l) => l.src === src)
  const legion = [
    has(BRUTE) && 'Boulder Brute — a big grey-brown boulder with a furious face and stubby stone fists',
    has(WISP) && 'Frostfire Wisp — ONE pale ice-blue flame spirit with snowflakes around it and angry eyes',
    has(OWL) && 'Star Owl — a navy-blue owl with gold star-speckled feathers and golden eyes'
  ].filter((s): s is string => !!s)
  const count = 1 + (has(BOSS) ? 1 : 0) + 2 + legion.length + (has(GOBLIN) ? 1 : 0)
  return [
    `THE CAST — exactly ${count} characters from the game, each ONCE, and nobody else`,
    ...CAST_CORE,
    ...(legion.length ? ['· THE LEGION, charging the same way the hero is:', ...legion.map((s) => `  – ${s}`)] : []),
    ...(has(GOBLIN) ? ['· ONE GOBLIN: a squat olive-green goblin with long pointed ears, an enemy grunt', '  ducking away from the blast.'] : []),
    ...(legion.length ? [] : ['· NO allies, no minions, no crowd: nobody but the characters above is in this image.'])
  ]
}

const CAST_CORE = [
  '· THE HERO, Phoenix Sovereign: a plump, round fire-bird built from layered',
  '  flame-shaped feathers in orange, scarlet and gold, a flame crest, a short',
  '  hooked golden beak, fierce narrowed amber eyes under heavy flaming brows,',
  '  flame wings. In the plate it faces front; in the painting it is ATTACKING —',
  '  wings spread to full span, talons thrust forward, beak wide open in a battle',
  '  cry, eyes blazing. Still the same round chunky bird, not a slim realistic one.',
  '· THE BOSS, Silver Dragon: a serpentine dragon with steel-blue and silver',
  '  armoured scales, swept-back horns, a spiky crest and icy-blue eyes. Rearing,',
  '  jaws wide open, blasting a cone of pale-blue frost breath at the hero.',
  '· TWO MAGMA MOTES: small round balls of cracked molten rock glowing orange',
  '  through the cracks, wrapped in flame, with angry slanted eyes — shown fusing',
  '  into the white-gold merge flash under the hero, their fire trails spiralling',
  '  up into it.'
]

const READ_THE_PLATE = [
  'READ THE ATTACHED PLATE',
  'The attached image is a BLOCKING PLATE, not a painting to copy. Every creature',
  'in it is the game\'s own artwork, dropped in at the size and the place it',
  'belongs. Take from it, exactly:',
  '· WHO IS IN IT — these creatures, these silhouettes, these colours. A player has',
  '  spent hours looking at them; different creatures are a different game.',
  '· WHERE THINGS ARE — every character in the plate stays roughly where the plate',
  '  puts it, at roughly the size it gives it. The hero stays CENTRED.',
  '· THE WORLD — a stone battle plaza at dusk under a castle wall with banners.',
  'Change everything else. The plate is stiff, flat, evenly lit, every creature',
  'is a front-facing icon and nothing is happening — fixing that is the job. Pose',
  'every creature in action, give each one a readable expression, throw real light',
  'from the fire and the flash across the whole scene, add speed lines, sparks,',
  'embers, ice shards, dust and depth.'
]

/** The CTR brief, written as marks a painter can check off rather than "make it
 *  eye-catching". Each line comes from a portal's own thumbnail guidance or
 *  from what a tile has to survive: ~200 px wide, a fifth of a second, a grid
 *  of forty other games. */
const CLICKABLE = [
  'WHAT MAKES IT CLICKABLE — this is the whole job',
  'This image is judged at about 200 pixels wide, for a fifth of a second, in a',
  'grid of forty other games. Everything below is about winning THAT look.',
  '· ONE HERO, ENORMOUS, IN THE CENTRE. The Phoenix Sovereign is unmistakably the',
  '  subject: the biggest, brightest, sharpest thing in the image, filling at least',
  '  half the frame. Everything else is supporting cast — fewer and smaller beats',
  '  more. A collage of equal characters reads as noise and is skipped.',
  '· THE FACE IS THE HOOK. The phoenix\'s face is close to the centre of the frame,',
  '  large, with an exaggerated, readable expression: blazing eyes, brows slammed',
  '  down, beak wide open mid-battle-cry. Heroic and thrilling — never gory, never',
  '  horror.',
  '· MOTION, NOT A POSE. The hero is mid-dive with its body tilted into the attack,',
  '  wings swept, feathers and flames streaming behind it. Nothing stands still.',
  '· THE MOMENT BEFORE THE HIT. The talons are a hand\'s breadth from the dragon and',
  '  have NOT landed. Tension is the whole of it; a finished hit has none left.',
  '· MAXIMUM CONTRAST WHERE THE EYE LANDS. Hot orange and gold fire against icy',
  '  blue frost and a deep indigo night: the brightest, most saturated meeting of',
  '  colours in the whole image is at the hero and the clash, and nowhere else.',
  '· EVERYTHING POINTS AT IT. Radial light rays from the merge flash, speed lines,',
  '  sparks and embers flung outward, every body leaning into the same charge —',
  '  every line in the picture leads to the hero.',
  '· THREE PLANES OF DEPTH. Something large, sharp and cropped by the frame in the',
  '  foreground; the hero and the dragon crisp in the middle; a softer, slightly',
  '  blurred background behind. Flat art with no depth reads as a sticker.',
  '· A QUIET EDGE AND A BRIGHT CENTRE. The plaza and the sky darken and cool toward',
  '  the corners, so the centre is the brightest part of the image.',
  '· NOTHING IMPORTANT IN THE OUTER EIGHTH of the frame, on any side. Portals crop',
  '  to shapes nobody warned us about; what gets cut is whatever was nearest the',
  '  edge. The hero\'s face sits well inside the middle third.',
  '· SQUINT TEST: shrunk to a 200-pixel blur it must still read as "a flaming bird',
  '  striking a blue dragon" — a clean hero silhouette against a darker ground.'
]

const CAMERA = [
  'THE CAMERA',
  'A low, heroic three-quarter angle, close to the ground and looking slightly UP',
  'at the hero, so the phoenix towers and its near wing and talons are',
  'foreshortened toward the viewer. Real perspective and real depth — not a flat',
  'side view, not a top-down diagram, not a row of icons.'
]

const COLOUR = [
  'COLOUR',
  'The game\'s own palette: hot orange, scarlet and gold for the phoenix and the',
  'Magma Motes; steel blue, silver and pale ice blue for the dragon and its frost;',
  'a deep indigo-to-violet dusk sky with a thin warm glow on the horizon; cool',
  'slate-blue stone for the plaza. Saturated and punchy. No brown or grey wash, no',
  'teal-and-orange film grade, and no large areas of pale mint or aqua (a portal\'s',
  'own page colour, where the tile would vanish).'
]

/** The sprite house style — bold ink, cel shading — with the one rule a cover
 *  drops: a sprite is forbidden its own ground and shadow, and a cover IS the
 *  ground, the light and the shadow out to its four edges. */
const STYLE = [
  'STYLE — the game\'s own art direction, finished as key art',
  '· Vibrant stylized vector cartoon: bold, clean BLACK ink outlines on every',
  '  character, flat saturated colour with soft cel shading and crisp glossy',
  '  highlights — the same rendering as the attached creatures, so they are',
  '  recognisably the same characters.',
  '· Key-art finish on top of that: a strong warm rim light from the fire, bloom',
  '  around every flame, a few volumetric rays from the merge flash, drifting',
  '  embers and ice shards, cast shadows on the plaza, and a background painted a',
  '  touch softer and darker than the characters so they pop.',
  '· This picture IS its own ground. It owns the floor, the sky, the light and',
  '  every shadow out to all four edges — shadows and a vignette are wanted here.',
  'AVOID:',
  '· photographic texture, realistic anatomy, 3D-render plastic gloss, painterly',
  '  brush noise, muddy or greyed-out colour',
  '· thin, grey, broken or missing outlines',
  '· gore, blood or horror — exciting, heroic and family-friendly'
]

/** A ready-to-paste prompt for one cover aspect. */
export const promptForCover = (a: CoverAspect): string => [
  ...DELIVERABLE(a),
  '',
  ...EXCLUSIONS,
  '',
  ...WHAT_IT_IS,
  ...(a.layers.some((l) => l.src === BRUTE || l.src === WISP || l.src === OWL) ? ['Its legion charges in behind it.'] : []),
  '',
  ...a.shot,
  '',
  ...CAST(a),
  '',
  ...READ_THE_PLATE,
  '',
  ...CLICKABLE,
  '',
  ...CAMERA,
  '',
  ...COLOUR,
  '',
  ...STYLE,
  '',
  'CHECK BEFORE YOU ANSWER',
  '· Is there a single letter, digit, rune-letter or logo anywhere? There must not be.',
  '· Is there a button, a bar, a number, a frame or a card anywhere? There must not be.',
  '· Does the painting reach all four edges, with no border and no bars?',
  '· Is the Phoenix Sovereign centred, the biggest and brightest thing, mid-attack?',
  '· Would you know this is a game about merging creatures and battling from a',
  '  200-pixel-wide copy?',
  '',
  'OUTPUT',
  `One image, ${a.plate.w} x ${a.plate.h} pixels, aspect ratio exactly ${a.label},`,
  'PNG if you can, JPEG otherwise. No text, no logo, no interface, no border.'
].join('\n')

/**
 * `art-sheets/promotion/PROMPTS-PROMOTION.md`.
 *
 * NOT in `art-sheets/` itself, and the folder is load-bearing: the Art Desk
 * scans `art-sheets/PROMPTS-*.md` (not recursively) and hands every return to
 * the slicer, which would refuse every cover. One directory down, the desk
 * never sees them and `pnpm art:promotion` alone paints and files them.
 */
export const promotionPromptDoc = (): string => [
  '# Promotion prompts — one cover per generation',
  '',
  'Generated from `src/game/promotionSheet.ts` — do not hand-edit, re-run',
  '`pnpm art:promotion --plates` instead.',
  '',
  'These are the images that go on a STORE PAGE, not into the game. Attach the',
  'plate named in the heading and paste the block beside it; drop the return in',
  '`art-sheets/promotion/painted/` under the same stem and run',
  '`pnpm art:promotion --no-generate`, which cuts every deliverable size out of',
  'it into `src/assets/promotion/`.',
  '',
  '`pnpm art:promotion` on its own does all of that including the painting — it',
  'drives the same signed-in Gemini window the Art Desk uses. This document is',
  'the hand route, and the record of what the automated one sends.',
  '',
  ...COVER_ASPECTS.map((a) => [
    `## ${a.id} — ${a.label}  (${plateStem(a)}.png)`,
    '',
    `Cuts ${a.sizes.map((s) => `${s.w}x${s.h}`).join(', ')} in ${COVER_FORMATS.join(' and ')}.`,
    '',
    '```text',
    promptForCover(a),
    '```',
    ''
  ].join('\n'))
].join('\n')
