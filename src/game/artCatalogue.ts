/**
 * ─── The drop-in art catalogue ──────────────────────────────────────────────
 *
 * Every painted bitmap the renderer can pick up, by key → public path (no
 * extension; `.webp` is probed first, then `.png`). Full manifest with sizes
 * and rules: art-todo.md.
 *
 * PURE ON PURPOSE. No Vue, no DOM, no `import.meta.env` — this module is read
 * by the game (`useArtOverrides` probes these paths) AND by plain Node through
 * `scripts/art/ts-resolve.mjs` (`pnpm art:status`, `pnpm art:prompts`, the
 * art bench's manifest). The moment it imports anything with a side effect,
 * the headless half of the art pipeline stops working.
 */

export const ART_PATHS = {
  // The merge-tier fighters (also shown on the grid + drag ghost).
  // The ten forms of each family's Rune Forge line (families.ts: ember 101–110,
  // frost 111–120, stone 121–130, tide 131–140, sky 141–150, wild 151–160,
  // curio 161–170, void 171–180). The Merge Idle War portraits 1–50 are
  // archived in src/assets/old-units/.
  'fighter-101': 'images/units/fighter-101',
  'fighter-102': 'images/units/fighter-102',
  'fighter-103': 'images/units/fighter-103',
  'fighter-104': 'images/units/fighter-104',
  'fighter-105': 'images/units/fighter-105',
  'fighter-106': 'images/units/fighter-106',
  'fighter-107': 'images/units/fighter-107',
  'fighter-108': 'images/units/fighter-108',
  'fighter-109': 'images/units/fighter-109',
  'fighter-110': 'images/units/fighter-110',
  'fighter-111': 'images/units/fighter-111',
  'fighter-112': 'images/units/fighter-112',
  'fighter-113': 'images/units/fighter-113',
  'fighter-114': 'images/units/fighter-114',
  'fighter-115': 'images/units/fighter-115',
  'fighter-116': 'images/units/fighter-116',
  'fighter-117': 'images/units/fighter-117',
  'fighter-118': 'images/units/fighter-118',
  'fighter-119': 'images/units/fighter-119',
  'fighter-120': 'images/units/fighter-120',
  'fighter-121': 'images/units/fighter-121',
  'fighter-122': 'images/units/fighter-122',
  'fighter-123': 'images/units/fighter-123',
  'fighter-124': 'images/units/fighter-124',
  'fighter-125': 'images/units/fighter-125',
  'fighter-126': 'images/units/fighter-126',
  'fighter-127': 'images/units/fighter-127',
  'fighter-128': 'images/units/fighter-128',
  'fighter-129': 'images/units/fighter-129',
  'fighter-130': 'images/units/fighter-130',
  'fighter-131': 'images/units/fighter-131',
  'fighter-132': 'images/units/fighter-132',
  'fighter-133': 'images/units/fighter-133',
  'fighter-134': 'images/units/fighter-134',
  'fighter-135': 'images/units/fighter-135',
  'fighter-136': 'images/units/fighter-136',
  'fighter-137': 'images/units/fighter-137',
  'fighter-138': 'images/units/fighter-138',
  'fighter-139': 'images/units/fighter-139',
  'fighter-140': 'images/units/fighter-140',
  'fighter-141': 'images/units/fighter-141',
  'fighter-142': 'images/units/fighter-142',
  'fighter-143': 'images/units/fighter-143',
  'fighter-144': 'images/units/fighter-144',
  'fighter-145': 'images/units/fighter-145',
  'fighter-146': 'images/units/fighter-146',
  'fighter-147': 'images/units/fighter-147',
  'fighter-148': 'images/units/fighter-148',
  'fighter-149': 'images/units/fighter-149',
  'fighter-150': 'images/units/fighter-150',
  'fighter-151': 'images/units/fighter-151',
  'fighter-152': 'images/units/fighter-152',
  'fighter-153': 'images/units/fighter-153',
  'fighter-154': 'images/units/fighter-154',
  'fighter-155': 'images/units/fighter-155',
  'fighter-156': 'images/units/fighter-156',
  'fighter-157': 'images/units/fighter-157',
  'fighter-158': 'images/units/fighter-158',
  'fighter-159': 'images/units/fighter-159',
  'fighter-160': 'images/units/fighter-160',
  'fighter-161': 'images/units/fighter-161',
  'fighter-162': 'images/units/fighter-162',
  'fighter-163': 'images/units/fighter-163',
  'fighter-164': 'images/units/fighter-164',
  'fighter-165': 'images/units/fighter-165',
  'fighter-166': 'images/units/fighter-166',
  'fighter-167': 'images/units/fighter-167',
  'fighter-168': 'images/units/fighter-168',
  'fighter-169': 'images/units/fighter-169',
  'fighter-170': 'images/units/fighter-170',
  'fighter-171': 'images/units/fighter-171',
  'fighter-172': 'images/units/fighter-172',
  'fighter-173': 'images/units/fighter-173',
  'fighter-174': 'images/units/fighter-174',
  'fighter-175': 'images/units/fighter-175',
  'fighter-176': 'images/units/fighter-176',
  'fighter-177': 'images/units/fighter-177',
  'fighter-178': 'images/units/fighter-178',
  'fighter-179': 'images/units/fighter-179',
  'fighter-180': 'images/units/fighter-180',
  // The six fusion lines (families.ts FUSION_ORDER, ranks 2–6): phoenix 181–185, frostfire 186–190,
  // tempest 191–195, glacier 196–200, grove 201–205, starfold 206–210 (art-sheets/concepts/fusion-*).
  'fighter-181': 'images/units/fighter-181',
  'fighter-182': 'images/units/fighter-182',
  'fighter-183': 'images/units/fighter-183',
  'fighter-184': 'images/units/fighter-184',
  'fighter-185': 'images/units/fighter-185',
  'fighter-186': 'images/units/fighter-186',
  'fighter-187': 'images/units/fighter-187',
  'fighter-188': 'images/units/fighter-188',
  'fighter-189': 'images/units/fighter-189',
  'fighter-190': 'images/units/fighter-190',
  'fighter-191': 'images/units/fighter-191',
  'fighter-192': 'images/units/fighter-192',
  'fighter-193': 'images/units/fighter-193',
  'fighter-194': 'images/units/fighter-194',
  'fighter-195': 'images/units/fighter-195',
  'fighter-196': 'images/units/fighter-196',
  'fighter-197': 'images/units/fighter-197',
  'fighter-198': 'images/units/fighter-198',
  'fighter-199': 'images/units/fighter-199',
  'fighter-200': 'images/units/fighter-200',
  'fighter-201': 'images/units/fighter-201',
  'fighter-202': 'images/units/fighter-202',
  'fighter-203': 'images/units/fighter-203',
  'fighter-204': 'images/units/fighter-204',
  'fighter-205': 'images/units/fighter-205',
  'fighter-206': 'images/units/fighter-206',
  'fighter-207': 'images/units/fighter-207',
  'fighter-208': 'images/units/fighter-208',
  'fighter-209': 'images/units/fighter-209',
  'fighter-210': 'images/units/fighter-210',
  // Enemy walkers (public/enemies/) — bitmap over the SVG fallback. `slime-alt`
  // is a second slime look picked at random for variety.
  'enemy-slime': 'enemies/slime2_256x256',
  'enemy-slime-alt': 'enemies/caterpillar_256x256',
  'enemy-runner': 'enemies/goblin_256x256',
  'enemy-brute': 'enemies/ogre_256x256',
  'enemy-spitter': 'enemies/centaur_256x256',
  'enemy-warlock': 'enemies/dryad_256x256',
  // Bosses (public/enemies/bosses/) — rotate by boss wave (5,10,15,20,25,30…);
  // waves past 30 reuse these with a darkness tint (see EnemyUnit).
  'boss-slime-tower': 'enemies/bosses/slime-tower_256x256',
  'boss-orc': 'enemies/bosses/orc_256x256',
  'boss-fire-dragon': 'enemies/bosses/fire-dragon_256x256',
  'boss-troll': 'enemies/bosses/troll_256x256',
  'boss-worm': 'enemies/bosses/worm_256x256',
  'boss-silver-dragon': 'enemies/bosses/silver-dragon_256x256',
  // Environment.
  'arena-bg': 'images/arena/arena-bg',
  'scene-bg': 'images/arena/scene-bg',
  'gate': 'images/arena/gate',
  'arena-portal': 'images/arena/portal',
  'slot-frame': 'images/grid/slot-frame',
  // VFX sprites (static; the CSS keyframes keep animating them).
  // Meteor Storm ultimate: the falling meteor and the ult button icon share the
  // one fireball bitmap; the fall + impact is animated procedurally in CSS.
  'vfx-meteor': 'images/attacks/meteor_256x256',
  'meteor-button': 'images/attacks/meteor_256x256',
  // Unlockable arena spells — button icons + the Revive Guard wings overlay.
  'spell-heal': 'images/attacks/heal_128x128',
  'spell-revive': 'images/attacks/revive_128x128',
  'spell-defender': 'images/attacks/shield-crest_256x256',
  'revive-wings': 'images/props/wings_260x108',
  // Arena skills, slots 5–8. No bitmap ships yet: SpellButton draws their
  // procedural SkillIcon until the pipeline writes these files.
  'spell-warcry': 'images/attacks/warcry_128x128',
  'spell-legion': 'images/attacks/legion-call_128x128',
  'spell-execute': 'images/attacks/executioners-mark_128x128',
  'spell-pact': 'images/attacks/soul-pact_128x128',
  // Ranged-attack projectiles, keyed by element (shared across tiers). A
  // ranged unit with no matching bitmap falls back to a glowing colour dot.
  'proj-fire': 'images/attacks/fire-projectile_128x128',
  'proj-ice': 'images/attacks/ice-projectile_128x128',
  // Optional ANIMATED in-flight projectiles (3×3 sprite sheet, looped). When
  // present these win over the static `proj-*` image for that element — so wind
  // & cosmic ship ONLY the animated version (no static `proj-wind`/`proj-cosmic`
  // slot, which would just be a redundant, never-rendered 404).
  'proj-anim-fire': 'images/attacks/animations/fire-projectile-vfx-9-frames_384x384',
  'proj-anim-wind': 'images/attacks/animations/wind-projectile-vfx-9-frames_384x384',
  'proj-anim-cosmic': 'images/attacks/animations/cosmic-projectile-vfx-9-frames_384x384',
  'proj-stone': 'images/attacks/stone-projectile_128x128',
  'proj-shadow': 'images/attacks/shadow-projectile_128x128',
  // Impact "splitter" bursts — a 3×3 sprite sheet (9 frames) played on land.
  // Absent → fall back to the coloured sparkle burst.
  'impact-fire': 'images/attacks/animations/fire-splitter-vfx-9-frames_384x384',
  'impact-ice': 'images/attacks/animations/ice-splitter-vfx-9-frames_384x384',
  'impact-wind': 'images/attacks/animations/wind-impact-vfx-9-frames_384x384',
  'impact-stone': 'images/attacks/animations/stone-splitter-vfx-9-frames_384x384',
  'impact-cosmic': 'images/attacks/animations/cosmic-splitter-vfx-9-frames_384x384',
  'impact-shadow': 'images/attacks/animations/shadow-splitter-vfx-9-frames_384x384',
  // Flying chest reward (retention-roadmap #1B); falls back to the shipped
  // static chest icon inside FlyingChest.vue when this override is absent.
  'flying-chest': 'images/props/flying-chest_347x347',
  // ── Merge Legions backgrounds (painted by hand from art-sheets/PROMPTS-LEGIONS-BACKGROUNDS.md).
  // Until a file lands, every consumer draws its CSS gradient fallback.
  // Full-screen scene backdrop behind shop + bench, one per orientation.
  'legion-bg-portrait': 'images/legion/bg-portrait',
  'legion-bg-landscape': 'images/legion/bg-landscape',
  // Battle-ground backdrops inside the arena frame — one per league pair, plus the boss rounds'.
  'legion-arena-ember': 'images/legion/arena-ember',
  'legion-arena-frost': 'images/legion/arena-frost',
  'legion-arena-stone': 'images/legion/arena-stone',
  'legion-arena-void': 'images/legion/arena-void',
  'legion-arena-boss': 'images/legion/arena-boss',
  // Loading splash, run-end (crown / defeat) and Garrison report backdrops.
  'legion-splash-bg': 'images/legion/splash-bg',
  'legion-crown-bg': 'images/legion/crown-bg',
  'legion-garrison-bg': 'images/legion/garrison-bg',
  // ── Merge Legions icon sets (art-todo.md). Each family is ONE multi-panel
  // sheet in the manifest (`legion-*` sets in artSheet.ts), sliced one panel
  // per file, so the set comes back drawn by one hand. Until a file lands, the
  // component keeps drawing its own SVG.
  // League badges — LeagueEmblem (HUD badge, league tip, run end, leaderboard).
  'league-bronze': 'images/legion/leagues/bronze',
  'league-silver': 'images/legion/leagues/silver',
  'league-gold': 'images/legion/leagues/gold',
  'league-platinum': 'images/legion/leagues/platinum',
  'league-diamond': 'images/legion/leagues/diamond',
  'league-master': 'images/legion/leagues/master',
  'league-grandmaster': 'images/legion/leagues/grandmaster',
  'league-singularity': 'images/legion/leagues/singularity',
  // Family glyphs — FamilyGlyph (trait chips, enemy chips, recap "why" row).
  'family-ember': 'images/legion/families/ember',
  'family-frost': 'images/legion/families/frost',
  'family-stone': 'images/legion/families/stone',
  'family-sky': 'images/legion/families/sky',
  'family-void': 'images/legion/families/void',
  'family-curio': 'images/legion/families/curio',
  'family-tide': 'images/legion/families/tide',
  'family-wild': 'images/legion/families/wild',
  // HUD / recap icons.
  'icon-heart': 'images/legion/icons/heart',
  'icon-heart-broken': 'images/legion/icons/heart-broken',
  'icon-sword': 'images/legion/icons/sword',
  'icon-shield': 'images/legion/icons/shield',
  'icon-heal': 'images/legion/icons/heal',
  'icon-star': 'images/legion/icons/star',
  'icon-skull': 'images/legion/icons/skull',
  'icon-padlock': 'images/legion/icons/padlock',
  // Result emblems (shown up to ~170 px: 256 px files).
  'icon-crown': 'images/legion/icons/crown',
  'icon-crossed-swords': 'images/legion/icons/crossed-swords',
  'icon-shield-cracked': 'images/legion/icons/shield-cracked',
  'icon-banner-broken': 'images/legion/icons/banner-broken',
  // Meta / feature icons — MetaButtons + FeatureGlyph (run-end unlock cards).
  'meta-codex': 'images/legion/meta/codex',
  'meta-battle-pass': 'images/legion/meta/battle-pass',
  'meta-daily-rewards': 'images/legion/meta/daily-rewards',
  'meta-leaderboard': 'images/legion/meta/leaderboard',
  'meta-garrison': 'images/legion/meta/garrison',
  'meta-relics': 'images/legion/meta/relics',
  // Battle status overlays + the melee slash (ArenaUnit / BattleView).
  'status-flame': 'images/legion/status/flame',
  'status-bubble': 'images/legion/status/bubble',
  'status-ice': 'images/legion/status/ice',
  'status-shield': 'images/legion/status/shield-bubble',
  'status-stun': 'images/legion/status/stun-star',
  'fx-slash': 'images/legion/status/slash',
  // Ground decals under the fight (2:1): slam crack, meteor scorch, worm
  // mound, slime-tower goo.
  'decal-crack': 'images/legion/decals/crack',
  'decal-scorch': 'images/legion/decals/scorch',
  'decal-mound': 'images/legion/decals/mound',
  'decal-goo': 'images/legion/decals/goo',
  // New 3×3 VFX sheets (384 × 384, 9 frames, the impact-* convention).
  // Tide flies and splashes water, not a tinted ice shard, once these land.
  'proj-anim-water': 'images/attacks/animations/water-projectile-vfx-9-frames_384x384',
  'impact-water': 'images/attacks/animations/water-splash-vfx-9-frames_384x384',
  'vfx-heal-burst': 'images/attacks/animations/heal-burst-vfx-9-frames_384x384',
  'vfx-regrow': 'images/attacks/animations/regrow-vfx-9-frames_384x384',
  // The black hole: ONE front-on vortex (384 × 384) the arena squashes to a
  // tilted disk and spins — a 3×3 loop came back half glowing gas, half
  // flat stripes (the model repaints every frame; ANIMATE.md).
  'vfx-black-hole': 'images/attacks/black-hole_384x384',
  'vfx-frost-nova': 'images/attacks/animations/frost-nova-vfx-9-frames_384x384',
  'vfx-revive': 'images/attacks/animations/revive-vfx-9-frames_384x384',
  'vfx-summon': 'images/attacks/animations/legion-portal-vfx-9-frames_384x384',
  'vfx-execute': 'images/attacks/animations/execute-vfx-9-frames_384x384'
} as const

export type ArtKey = keyof typeof ART_PATHS

export const ART_KEYS = Object.keys(ART_PATHS) as ArtKey[]

/**
 * The same keys grouped by what they are, for `pnpm art:status` — "which
 * drop-ins will the renderer actually find, per kind". A key sits in exactly
 * one group (pinned by `tests/art/artSheet.test.ts`).
 */
export const ART_CATALOGUE: Record<string, readonly ArtKey[]> = {
  units: ART_KEYS.filter((k) => k.startsWith('fighter-')),
  enemies: ART_KEYS.filter((k) => k.startsWith('enemy-')),
  bosses: ART_KEYS.filter((k) => k.startsWith('boss-')),
  projectiles: ART_KEYS.filter((k) => k.startsWith('proj-') && !k.startsWith('proj-anim-')),
  vfx: ART_KEYS.filter((k) => k.startsWith('proj-anim-') || k.startsWith('impact-') || k.startsWith('vfx-')),
  spells: [
    'meteor-button', 'spell-heal', 'spell-revive', 'spell-defender', 'revive-wings',
    'spell-warcry', 'spell-legion', 'spell-execute', 'spell-pact'
  ],
  world: ['arena-bg', 'scene-bg', 'gate', 'arena-portal', 'slot-frame', 'flying-chest'],
  legion: ART_KEYS.filter((k) => k.startsWith('legion-')),
  leagues: ART_KEYS.filter((k) => k.startsWith('league-')),
  families: ART_KEYS.filter((k) => k.startsWith('family-')),
  icons: ART_KEYS.filter((k) => k.startsWith('icon-')),
  meta: ART_KEYS.filter((k) => k.startsWith('meta-')),
  status: ART_KEYS.filter((k) => k.startsWith('status-') || k === 'fx-slash'),
  decals: ART_KEYS.filter((k) => k.startsWith('decal-'))
}

/** The path under `public/`, extensionless, that the probe tries for `key`. */
export const artBase = (key: ArtKey): string => ART_PATHS[key]

/** The drop-in the pipeline writes for `key` (the renderer also accepts `.png`). */
export const artTarget = (_kind: string, key: ArtKey): string => `${ART_PATHS[key]}.webp`
