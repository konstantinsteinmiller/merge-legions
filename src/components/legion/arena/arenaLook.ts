/**
 * Pure lookup tables + small maths for the arena renderer: which painting a
 * battle entity wears, which way it faces, which projectile / impact sheet an
 * element flies with (and the tinted stand-in for the elements that have no
 * painting), relic icons, damage-number styling and the intro choreography.
 *
 * No Vue, no DOM — unit-tested in `tests/legion/arena/arenaLook.test.ts`.
 */
import type { ArtKey } from '@/game/artCatalogue'
import type { ElementKind } from '@/game/ingredients'
import type { EnemyKind } from '@/game/units'
import type { UnitLook, WalkerId, BossId, RelicId, Side, HitKind, FamilyId } from '@/game/legion/types'
import { FAMILIES, portraitTier } from '@/game/legion/families'
import type { ArenaPoint } from '@/game/legion/layout'

// ─── Entity looks ────────────────────────────────────────────────────────────

/** Legion walker → the MIW enemy painting it reuses. */
export const WALKER_ART: Readonly<Record<WalkerId, ArtKey>> = {
  slime: 'enemy-slime',
  caterpillar: 'enemy-slime-alt',
  goblin: 'enemy-runner',
  ogre: 'enemy-brute',
  centaur: 'enemy-spitter',
  dryad: 'enemy-warlock'
}

/** `EnemyUnit`'s vector drawing to show while a walker painting is missing. */
export const WALKER_FALLBACK: Readonly<Record<WalkerId, EnemyKind>> = {
  slime: 'slime',
  caterpillar: 'slime',
  goblin: 'runner',
  ogre: 'brute',
  centaur: 'spitter',
  dryad: 'warlock'
}

/** MIW's boss rotation (waves 5, 10, 15 …) — also the order the rounds meet them. */
export const BOSS_ORDER: readonly BossId[] = ['slime-tower', 'orc', 'fire-dragon', 'troll', 'worm', 'silver-dragon']

export const bossArt = (boss: BossId): ArtKey => `boss-${boss}` as ArtKey

/** The MIW wave whose boss sprite this is — `EnemyUnit`'s `bossWave` selector. */
export const bossWave = (boss: BossId): number => (Math.max(0, BOSS_ORDER.indexOf(boss)) + 1) * 5

/** Boss rounds 5 / 10 / 15 meet the bosses in MIW order. A best guess for the
 *  shop-phase silhouette only (the real opponent is rolled on FIGHT). */
export const bossForRound = (round: number): BossId =>
  BOSS_ORDER[Math.max(0, Math.floor(round / 5) - 1) % BOSS_ORDER.length]!

/** Dragons breathe instead of throwing a projectile. */
export const BREATH_BOSSES: ReadonlySet<BossId> = new Set<BossId>(['fire-dragon', 'silver-dragon'])

export const lookArtKey = (look: UnitLook): ArtKey => {
  if (look.kind === 'fighter') return `fighter-${look.tier}` as ArtKey
  if (look.kind === 'walker') return WALKER_ART[look.walker]
  return bossArt(look.boss)
}

/** Look of a line unit in the shop (always a player fighter). */
export const fighterLook = (family: FamilyId, rank: number): UnitLook =>
  ({ kind: 'fighter', tier: portraitTier(family, rank), corrupted: false })

/**
 * Which way the painting faces as painted. The 50 portraits are frontal or
 * look right (they marched right in MIW). The walkers and bosses were
 * repainted for Merge Legions (roadmap #1, Rune Forge pass) facing RIGHT or
 * frontal, like the fighters; the arena mirrors the enemy side to face left.
 * Every shipped FILE must therefore face right or front: the portraits painted
 * looking left are mirrored on every install by
 * `reports/family-lines/install-units.py` (its MIRROR set), and the dryad
 * walker was mirrored on disk. Enemy art shown OUTSIDE the arena (the intro's
 * boss, the shop's boss silhouette, the boss lesson) is mirrored in its CSS.
 */
export const nativeFacing = (_look: UnitLook): 1 | -1 => 1

/** Mirror the painting so it faces `facing`. */
export const isMirrored = (look: UnitLook, facing: 1 | -1): boolean => nativeFacing(look) !== facing

export type LookVariant = 'normal' | 'corrupted' | 'ghost'

/**
 * Enemy-side FIGHTERS are either a bot's corrupted elementals (the evil
 * variant) or a real player's ghost (crimson rim). Walkers and bosses are
 * painted enemies already.
 */
export const lookVariant = (look: UnitLook, side: Side): LookVariant => {
  if (look.kind !== 'fighter' || side !== 'enemy') return 'normal'
  return look.corrupted ? 'corrupted' : 'ghost'
}

export const familyColor = (family: FamilyId | null | undefined): string =>
  family ? FAMILIES[family].color : '#cfd8e3'

export const familyColorDeep = (family: FamilyId | null | undefined): string =>
  family ? FAMILIES[family].colorDeep : '#3a4458'

// ─── Projectiles & impacts ──────────────────────────────────────────────────

export interface ProjArt {
  /** 3×3 animated flight sheet (wins over `still`). */
  anim: ArtKey | null
  /** Static sprite. */
  still: ArtKey | null
  /** CSS filter for a borrowed painting (water rides a tinted ice shard). */
  tint: string | null
  /** Glow / trail / fallback-dot colour. */
  glow: string
}

export const ELEMENT_GLOW: Readonly<Record<ElementKind, string>> = {
  fire: '#ff8a1f',
  ice: '#9fe0ff',
  wind: '#fff3a0',
  stone: '#d8b98e',
  water: '#3fb6ff',
  cosmic: '#59f0d6',
  shadow: '#b45cff',
  gold: '#ffd23c'
}

const PROJ_ANIM: Partial<Record<ElementKind, ArtKey>> = {
  fire: 'proj-anim-fire', wind: 'proj-anim-wind', cosmic: 'proj-anim-cosmic'
}
const PROJ_STILL: Partial<Record<ElementKind, ArtKey>> = {
  fire: 'proj-fire', ice: 'proj-ice', stone: 'proj-stone', shadow: 'proj-shadow'
}
const IMPACT: Partial<Record<ElementKind, ArtKey>> = {
  fire: 'impact-fire', ice: 'impact-ice', wind: 'impact-wind', stone: 'impact-stone', cosmic: 'impact-cosmic', shadow: 'impact-shadow'
}

/**
 * Elements with no painting borrow a sibling's, re-tinted: water (Tide) rides
 * the ice shard and splash pushed into a deep sea blue; gold rides the wind
 * sheet warmed up.
 */
export const BORROWED_ART: Readonly<Partial<Record<ElementKind, { from: ElementKind; tint: string }>>> = {
  water: { from: 'ice', tint: 'hue-rotate(22deg) saturate(2.6) brightness(0.92)' },
  gold: { from: 'wind', tint: 'sepia(0.7) saturate(2.6) hue-rotate(-12deg) brightness(1.08)' }
}

export const projectileArt = (element: ElementKind): ProjArt => {
  const borrow = BORROWED_ART[element]
  const src = borrow ? borrow.from : element
  return {
    anim: PROJ_ANIM[src] ?? null,
    still: PROJ_STILL[src] ?? null,
    tint: borrow ? borrow.tint : null,
    glow: ELEMENT_GLOW[element] ?? '#ffffff'
  }
}

/**
 * An element's OWN painted sheets, for the elements that borrow a sibling's
 * today (water rides the tinted ice shard). The renderer asks for these first
 * and falls back to `projectileArt` / `impactArt` while they are missing —
 * so the borrowed look stays until the painting lands, and nothing changes
 * for the elements that already have their own.
 */
const OWN_ART: Readonly<Partial<Record<ElementKind, { flight: ArtKey; impact: ArtKey }>>> = {
  water: { flight: 'proj-anim-water', impact: 'impact-water' }
}

export const ownProjectileArt = (element: ElementKind): ArtKey | null => OWN_ART[element]?.flight ?? null
export const ownImpactArt = (element: ElementKind): ArtKey | null => OWN_ART[element]?.impact ?? null

export const impactArt = (element: ElementKind): { key: ArtKey | null; tint: string | null } => {
  const borrow = BORROWED_ART[element]
  return {
    key: IMPACT[borrow ? borrow.from : element] ?? null,
    tint: borrow ? borrow.tint : null
  }
}

// ─── Relics ─────────────────────────────────────────────────────────────────

/** GDD §5 art keys — the shipped skill icons. */
export const RELIC_ART: Readonly<Record<RelicId, ArtKey>> = {
  meteor: 'meteor-button',
  heal: 'spell-heal',
  reviveGuard: 'spell-revive',
  shieldCrest: 'spell-defender',
  warcry: 'spell-warcry',
  legionCall: 'spell-legion',
  executionersMark: 'spell-execute',
  soulPact: 'spell-pact'
}

export const RELIC_ACCENT: Readonly<Record<RelicId, string>> = {
  meteor: '#ff8a1f',
  heal: '#3ddc7a',
  reviveGuard: '#ffe27a',
  shieldCrest: '#7fd6ff',
  warcry: '#ff5a2a',
  legionCall: '#5ce1ff',
  executionersMark: '#ff2d4a',
  soulPact: '#c084fc'
}

/** How long Warcry's aura lasts (GDD §5: +60% damage for the first 8 s). */
export const WARCRY_SECS = 8

// ─── Damage numbers ─────────────────────────────────────────────────────────

export type NumVariant =
  | 'dmg' | 'hurt' | 'crit' | 'heal' | 'absorb' | 'burn' | 'poison' | 'chain' | 'blast' | 'execute' | 'frost' | 'void' | 'sudden'
  /** #18: the freshly merged unit's first hit — big, in its family colour, gold rim. */
  | 'hero'

export const hitVariant = (kind: HitKind, crit: boolean): NumVariant => {
  if (kind === 'execute') return 'execute'
  if (crit) return 'crit'
  switch (kind) {
    case 'burn': return 'burn'
    case 'poison': return 'poison'
    case 'chain': return 'chain'
    case 'meteor':
    case 'explode': return 'blast'
    case 'nova': return 'frost'
    case 'blackHole': return 'void'
    default: return 'dmg'
  }
}

/** Short numbers: 9999 → "9999", 12345 → "12.3K". Never shows 0 for a real hit. */
export const fmtAmount = (n: number): string => {
  const v = Math.max(1, Math.round(Math.abs(n)))
  if (v < 10_000) return String(v)
  const tiers = ['', 'K', 'M', 'B', 'T']
  let t = 0
  let m = v
  while (m >= 1000 && t < tiers.length - 1) { m /= 1000; t++ }
  const digits = m >= 100 ? 0 : m >= 10 ? 1 : 2
  return m.toFixed(digits).replace(/\.?0+$/, '') + tiers[t]
}

// ─── Stage geometry & the intro ─────────────────────────────────────────────

/** Where the enemy portal opens (behind the opponent's line). */
export const PORTAL_POS: ArenaPoint = { x: 81, y: 47 }

export const INTRO_SECS = 1.2
/** Real seconds the result banner holds before the run is told. */
export const END_HOLD_SECS = 1.3
/** The killing blow's bullet time. */
export const SLOWMO_SECS = 0.6
export const SLOWMO_RATE = 0.35
/** A WIN's killing blow is the moment the game sells (roadmap #1, Phase C):
 *  ~3× the sim time of a loss's beat, deeper, with a push-in on the last foe. */
export const SLOWMO_WIN_SECS = 1.2
export const SLOWMO_WIN_RATE = 0.22
/** Shop return: survivors walk back to their slots. */
export const WALK_BACK_SECS = 0.7

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
export const easeOutCubic = (k: number): number => 1 - Math.pow(1 - k, 3)
export const easeInOutCubic = (k: number): number => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)
export const easeOutBack = (k: number): number => {
  const c1 = 1.5
  const c3 = c1 + 1
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2)
}

/**
 * Enemy step-out progress 0..1 for the entity in `slot` at intro time `t`
 * (seconds). Bosses (slot 0 of a one-unit side, or `boss`) take longer and land
 * with a stomp. Everything is in place by `INTRO_SECS`.
 */
export const introProgress = (t: number, slot: number, boss: boolean): number => {
  if (boss) return clamp01((t - 0.3) / 0.75)
  const s = Math.max(0, Math.min(4, slot < 0 ? 4 : slot))
  const start = 0.22 + s * 0.1
  return clamp01((t - start) / 0.55)
}

/** Intro speed follows the battle speed, within reason (the lab's 0.25× slows it too). */
export const introRate = (speed: number): number => Math.max(0.25, Math.min(1.5, speed))
