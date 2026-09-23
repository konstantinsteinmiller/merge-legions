/**
 * PvE enemies of Merge Legions: MIW's six walkers (FTUE bots, boss escorts) and
 * six bosses (every 5th round, GDD.md §2). The battle sim builds their
 * entities from here exactly like fighters from `stats.ts`.
 *
 * LEVEL is the dial. A level-L walker is statted like a rank-L fighter of a
 * comparable role (HP and ATK × RANK_GROWTH per level); levels may be
 * FRACTIONAL (1.5 sits halfway to 2) so the core workstream can size a boss
 * round finely, and `power` on the side remains the last-mile knob (tuning.ts).
 * `bossLevelForRound` is the suggested level for the run's boss rounds —
 * measured so that round 5's boss is beatable by any sane 3–5 unit rank-1/2
 * line (tests/legion/battle/balance.test.ts).
 *
 * Each boss has ONE readable special on a timer with a short tell (the entity's
 * `tell` ramps 0 → 1 before it lands, see battle.ts `SimEntity`):
 *   slime-tower  · births small slimes (max 3 alive)
 *   orc          · ground slam — AoE round itself, knockback + stun
 *   fire-dragon  · fire breath — a cone that burns
 *   troll        · regenerates (every second, a visible heal)
 *   worm         · burrows (untargetable), then erupts under its target
 *   silver-dragon· frost breath — a cone that slows
 *
 * PURE.
 */
import type { BossId, WalkerId } from '@/game/legion/types'
import type { ElementKind } from '@/game/ingredients'
import { growth, MELEE_RANGE, NO_ABILITY, type CombatStats, type UnitAbility } from '@/game/legion/stats'

export const ALL_WALKERS: readonly WalkerId[] = ['slime', 'caterpillar', 'goblin', 'ogre', 'centaur', 'dryad']
export const ALL_BOSSES: readonly BossId[] = ['slime-tower', 'orc', 'fire-dragon', 'troll', 'worm', 'silver-dragon']

export interface EnemyBase extends CombatStats {
  element: ElementKind
  /** Render size multiplier (bosses ≈ 2). */
  scale: number
}

export interface WalkerDef extends EnemyBase {
  id: WalkerId
  /** On-hit extras (same shape as a fighter's signature). */
  ability: Partial<UnitAbility>
  /** Dryad: heal every ally within `radius` by `frac` of their max HP every `every` s. */
  healPulse?: { every: number; radius: number; frac: number }
}

export type BossSpecial =
  | { kind: 'spawn'; first: number; every: number; tell: number; maxAlive: number; hpFrac: number; atkFrac: number }
  | { kind: 'slam'; first: number; every: number; tell: number; radius: number; dmgMult: number; knockback: number; stunSecs: number }
  | { kind: 'breath'; first: number; every: number; tell: number; length: number; cosHalfAngle: number; dmgMult: number; element: ElementKind; burnFrac: number; burnSecs: number; slowSecs: number }
  | { kind: 'regen'; frac: number }
  | { kind: 'burrow'; first: number; every: number; tell: number; secs: number; radius: number; dmgMult: number; knockback: number; stunSecs: number }

export interface BossDef extends EnemyBase {
  id: BossId
  ability: Partial<UnitAbility>
  special: BossSpecial
}

export const WALKER_DEFS: Readonly<Record<WalkerId, WalkerDef>> = {
  // The FTUE's first foes: soft, slow, harmless alone.
  slime: { id: 'slime', hp: 80, atk: 6, attackInterval: 1.1, range: MELEE_RANGE - 1, speed: 8, ranged: false, critChance: 0.03, element: 'water', scale: 0.8, ability: {} },
  // A sturdier slime whose sticky bite slows.
  caterpillar: { id: 'caterpillar', hp: 115, atk: 6, attackInterval: 1.2, range: MELEE_RANGE - 1, speed: 7, ranged: false, critChance: 0.03, element: 'stone', scale: 0.85, ability: { slowSecs: 0.8 } },
  // Fast runner: reaches the line first, hits fast, folds fast.
  goblin: { id: 'goblin', hp: 76, atk: 6.5, attackInterval: 0.7, range: MELEE_RANGE - 1, speed: 19, ranged: false, critChance: 0.08, element: 'stone', scale: 0.85, ability: {} },
  // Brute tank: slow, huge, every blow shoves.
  ogre: { id: 'ogre', hp: 325, atk: 15, attackInterval: 1.6, range: MELEE_RANGE + 1, speed: 6, ranged: false, critChance: 0.03, element: 'stone', scale: 1.3, ability: { knockback: 2 } },
  // Ranged spitter (MIW hurled rocks with the stone projectile).
  centaur: { id: 'centaur', hp: 92, atk: 10.5, attackInterval: 1.5, range: 32, speed: 9, ranged: true, critChance: 0.05, element: 'stone', scale: 1, ability: {} },
  // Healer: mends the weakest ally with every bolt and pulses a group heal.
  dryad: { id: 'dryad', hp: 110, atk: 5, attackInterval: 1.4, range: 26, speed: 8, ranged: true, critChance: 0.03, element: 'water', scale: 1, ability: { healFrac: 1 }, healPulse: { every: 3.5, radius: 32, frac: 0.08 } }
}

export const BOSS_DEFS: Readonly<Record<BossId, BossDef>> = {
  'slime-tower': {
    id: 'slime-tower', hp: 1600, atk: 34, attackInterval: 1.5, range: MELEE_RANGE + 2, speed: 5, ranged: false, critChance: 0.03, element: 'water', scale: 2,
    ability: {},
    special: { kind: 'spawn', first: 2.5, every: 4.5, tell: 0.5, maxAlive: 3, hpFrac: 0.7, atkFrac: 0.8 }
  },
  orc: {
    id: 'orc', hp: 1600, atk: 33, attackInterval: 1.6, range: MELEE_RANGE + 2, speed: 7, ranged: false, critChance: 0.05, element: 'stone', scale: 2,
    ability: {},
    special: { kind: 'slam', first: 4, every: 6.5, tell: 0.9, radius: 17, dmgMult: 1.5, knockback: 5, stunSecs: 0.5 }
  },
  'fire-dragon': {
    id: 'fire-dragon', hp: 1450, atk: 27, attackInterval: 1.6, range: 34, speed: 6, ranged: true, critChance: 0.05, element: 'fire', scale: 2.1,
    ability: {},
    special: { kind: 'breath', first: 3.5, every: 7, tell: 0.7, length: 40, cosHalfAngle: 0.8, dmgMult: 1, element: 'fire', burnFrac: 0.3, burnSecs: 3, slowSecs: 0 }
  },
  troll: {
    id: 'troll', hp: 1500, atk: 36, attackInterval: 1.7, range: MELEE_RANGE + 2, speed: 6, ranged: false, critChance: 0.05, element: 'stone', scale: 2,
    ability: {},
    special: { kind: 'regen', frac: 0.012 }
  },
  worm: {
    id: 'worm', hp: 1500, atk: 32, attackInterval: 1.5, range: MELEE_RANGE + 2, speed: 7, ranged: false, critChance: 0.05, element: 'stone', scale: 1.9,
    ability: {},
    special: { kind: 'burrow', first: 4.5, every: 9, tell: 0.5, secs: 1.4, radius: 14, dmgMult: 1.4, knockback: 4, stunSecs: 0.35 }
  },
  'silver-dragon': {
    id: 'silver-dragon', hp: 1500, atk: 26, attackInterval: 1.5, range: 34, speed: 6, ranged: true, critChance: 0.05, element: 'ice', scale: 2.1,
    ability: { slowSecs: 0.6 },
    special: { kind: 'breath', first: 3.5, every: 7, tell: 0.7, length: 40, cosHalfAngle: 0.8, dmgMult: 0.85, element: 'ice', burnFrac: 0, burnSecs: 0, slowSecs: 3 }
  }
}

/** Lowest level the sim accepts (half a slime is still a slime). */
export const MIN_LEVEL = 0.25

const levelMult = (level: number): number => growth(Math.max(MIN_LEVEL, Number(level) || 1))
const round2 = (v: number): number => Math.round(v * 100) / 100

const scaled = <T extends EnemyBase>(def: T, level: number): EnemyBase => {
  const g = levelMult(level)
  return {
    hp: Math.round(def.hp * g),
    atk: round2(def.atk * g),
    attackInterval: def.attackInterval,
    range: def.range,
    speed: def.speed,
    ranged: def.ranged,
    critChance: def.critChance,
    element: def.element,
    scale: def.scale
  }
}

export const walkerStats = (walker: WalkerId, level: number): EnemyBase => scaled(WALKER_DEFS[walker], level)
export const bossStats = (boss: BossId, level: number): EnemyBase => scaled(BOSS_DEFS[boss], level)

/** Full on-hit ability of a walker / boss (defaults filled from NO_ABILITY). */
export const walkerAbility = (walker: WalkerId): UnitAbility =>
  ({ ...NO_ABILITY, critChance: WALKER_DEFS[walker].critChance, ...WALKER_DEFS[walker].ability })
export const bossAbility = (boss: BossId): UnitAbility =>
  ({ ...NO_ABILITY, critChance: BOSS_DEFS[boss].critChance, ...BOSS_DEFS[boss].ability })

/**
 * Suggested boss level for a boss round (5, 10, 15, …). Round 5 → 1 (beatable by
 * any sane rank-1/2 line of 3–5 units); each later boss round climbs with the
 * Recruits ladder (maxOfferRank) at ≈ +1.1 levels per 5 rounds. The core may
 * still fine-tune with the side's `power` (tuning.ts).
 */
export const bossLevelForRound = (round: number): number =>
  Math.max(1, Math.round((1 + (Math.max(5, round) - 5) * 0.22) * 100) / 100)

/** Which boss a boss round shows by default: MIW's order, cycling. */
export const bossForRound = (round: number): BossId =>
  ALL_BOSSES[Math.max(0, Math.floor(round / 5) - 1) % ALL_BOSSES.length]!

/** i18n keys. */
export const bossNameKey = (boss: BossId): string => `legionData.bosses.${boss}`
export const walkerNameKey = (walker: WalkerId): string => `legionData.walkers.${walker}`
