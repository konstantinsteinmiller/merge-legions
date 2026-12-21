/**
 * Unit combat stats for Merge Legions (GDD.md §3, plan §3.1) — the ONE place a
 * fighter's numbers come from: the battle sim builds its entities from here,
 * bots and the Garrison rank armies with `unitPower`, the HUD's trait chips read
 * `lineTraits`.
 *
 * Shape of the numbers:
 * - A fighter is `{ family, rank }`. Its ROLE (families.ts) picks a base stat
 *   block — tank = HP, bruiser = hits, skirmisher = fast + regenerating, the
 *   five ranged roles differ in range and cadence — and every rank multiplies
 *   HP and ATK by RANK_GROWTH (≈ 2.1). Two rank-r units have 2·HP and 2·DPS;
 *   the rank-(r+1) unit they merge into has 2.1·HP and 2.1·DPS in ONE body that
 *   the enemy must chew through while it keeps all its damage — a merge is
 *   always worth more than the pair it ate (pinned by the balance tests).
 * - The family SIGNATURE (burn, slow, shield, crit, splash, chain, heal, regen)
 *   grows in potency with rank, and a few forms unlock a second effect
 *   (eruption, freeze nova, poison, lifesteal, black hole) — `unitAbility`.
 *
 * DETERMINISM: everything here uses + − × ÷ and Math.sqrt only. `Math.pow` is
 * not guaranteed bit-identical across JS engines, and the ghost Worker
 * re-simulates battles a browser ran, so growth is repeated multiplication.
 *
 * PURE — no Vue, no DOM, no `import.meta.env`.
 */
import type { FamilyId, UnitRef } from '@/game/legion/types'
import { ALL_FAMILY_ORDER, FAMILIES, minRank, type FamilyRole } from '@/game/legion/families'

/** HP and ATK multiplier per rank (and per walker / boss level). */
export const RANK_GROWTH = 2.1

/**
 * `RANK_GROWTH ^ (rank - 1)` for any real rank, bit-identical on every engine:
 * integer steps by repeated multiplication, a fractional remainder by linear
 * interpolation toward the next step (walker / boss levels may be fractional so
 * the core can dial a boss round finely).
 */
export const growth = (rank: number, base: number = RANK_GROWTH): number => {
  const x = rank - 1
  const n = Math.floor(x)
  const f = x - n
  let m = 1
  if (n >= 0) for (let i = 0; i < n; i++) m *= base
  else for (let i = 0; i < -n; i++) m /= base
  return m * (1 + f * (base - 1))
}

export interface CombatStats {
  hp: number
  /** Damage per hit. */
  atk: number
  /** Seconds between attacks. */
  attackInterval: number
  /** Reach in arena units, centre to centre for standard-size bodies. */
  range: number
  /** Walk speed, arena units / second. */
  speed: number
  ranged: boolean
  critChance: number
  /** Defense: the share of every incoming hit (and damage over time) this unit
   *  shrugs off, 0..1. Fighters only (walkers and bosses: 0). */
  def?: number
}

/** Rank-1 stat block per role. Tuned by `scripts/legion/balance.mjs`. */
interface RoleBase {
  hp: number
  atk: number
  attackInterval: number
  range: number
  speed: number
  critChance: number
  def: number
}

/** Melee reach, centre to centre. Bodies touch at 7, but a drawn unit is ~17 wide: 14 leaves a readable step between
 *  them that the bump lunge crosses (2026-12-20, was 9: fighters stood glued together). */
export const MELEE_RANGE = 14

/**
 * Family identities (owner 2026-12-20: "every family has its strengths and
 * weaknesses — earth tanky but low damage, wind high damage but very squishy").
 * The previous blocks are in old-balance.md.
 *
 *   stone  (earth)  the wall: the most HP and almost a fifth of every hit shrugged off, barely scratches
 *   sky    (wind)   glass cannon: the hardest hitter (fast, crits), folds in a few blows
 *   ember  (fire)   brawler: heavy melee hits and burn, ordinary hide
 *   wild   (nature) the survivor: quick claws, thick skin, regrows
 *   frost  (ice)    the anchor: modest damage, sturdy, slows and freezes
 *   tide   (water)  the medic: weak hits that heal the line
 *   curio  (arcane) the spark: fragile, chains its bolts
 *   void   (shadow) the siege: slow, huge splashing blows, paper-thin
 */
export const ROLE_BASE: Readonly<Record<FamilyRole, RoleBase>> = {
  tank: { hp: 205, atk: 7.8, attackInterval: 1.2, range: MELEE_RANGE, speed: 9, critChance: 0.05, def: 0.18 },
  bruiser: { hp: 169, atk: 17.8, attackInterval: 1.0, range: MELEE_RANGE, speed: 12, critChance: 0.05, def: 0.05 },
  skirmisher: { hp: 175, atk: 11, attackInterval: 0.65, range: MELEE_RANGE, speed: 16, critChance: 0.08, def: 0.1 },
  controller: { hp: 135, atk: 12.4, attackInterval: 1.2, range: 30, speed: 10, critChance: 0.05, def: 0.1 },
  striker: { hp: 81, atk: 15.6, attackInterval: 0.85, range: 36, speed: 11, critChance: 0.2, def: 0 },
  healer: { hp: 129, atk: 11, attackInterval: 1.1, range: 28, speed: 10, critChance: 0.05, def: 0.05 },
  caster: { hp: 111, atk: 17.6, attackInterval: 1.3, range: 34, speed: 10, critChance: 0.05, def: 0 },
  artillery: { hp: 96, atk: 21, attackInterval: 1.6, range: 42, speed: 9, critChance: 0.05, def: 0 }
}

const clampRank = (family: FamilyId, rank: number): number =>
  Math.max(minRank(family), Math.min(FAMILIES[family].forms.length, Math.floor(rank) || 1))

const round2 = (v: number): number => Math.round(v * 100) / 100

export function unitStats(u: UnitRef): CombatStats {
  const fam = FAMILIES[u.family]
  const base = ROLE_BASE[fam.role]
  const r = clampRank(u.family, u.rank)
  // a fusion is a touch stronger than either parent at its rank (families.ts `statMul`)
  const g = growth(r) * (fam.statMul ?? 1)
  const ab = unitAbility(u)
  return {
    hp: Math.round(base.hp * g),
    atk: round2(base.atk * g),
    attackInterval: base.attackInterval,
    // Ranged forms reach a touch further as they grow (a capstone out-ranges a recruit).
    range: fam.ranged ? base.range + (r - 1) * 0.6 : base.range,
    speed: base.speed,
    ranged: fam.ranged,
    critChance: ab.critChance,
    def: base.def
  }
}

/** Render size per rank (the sim's body radius scales with it too). */
export const unitScale = (u: UnitRef): number => Math.min(1.3, 0.92 + 0.05 * (clampRank(u.family, u.rank) - 1))

// ─── Signatures ──────────────────────────────────────────────────────────────

/** Everything a unit does besides hitting. Zero = the effect is absent. Walker
 *  and boss defs reuse this shape (enemies.ts) so the sim has ONE on-hit path. */
export interface UnitAbility {
  critChance: number
  /** Crit damage multiplier (the Sky 4-trait raises the whole side's to 3). */
  critMult: number
  /** Burn DoT: dps = hit damage × burnFrac, lasting burnSecs. */
  burnFrac: number
  burnSecs: number
  /** Splash: this fraction of the hit to every other enemy within splashRadius of the target. */
  splashFrac: number
  splashRadius: number
  /** Ember eruption — splashed enemies burn too. */
  splashBurns: boolean
  /** Slow on hit, seconds. */
  slowSecs: number
  /** Frost freeze nova round its target every novaEvery s (0 = none). */
  novaEvery: number
  novaRadius: number
  novaFreeze: number
  novaDmgFrac: number
  /** Shield at battle start, fraction of max HP. */
  shieldFrac: number
  /** Knockback per hit, arena units. */
  knockback: number
  /** Stun per hit, seconds. */
  stunOnHit: number
  /** Chain lightning every Nth hit (0 = none). */
  chainEvery: number
  chainJumps: number
  chainFrac: number
  chainRadius: number
  /** Heal the weakest ally by atk × healFrac per attack. */
  healFrac: number
  /** Poison: +1 stack per hit, each stack dps = atk × poisonFrac, max poisonStacks, 4 s. */
  poisonFrac: number
  poisonStacks: number
  /** Regenerate this fraction of max HP per second. */
  regenFrac: number
  /** Heal self by this fraction of damage dealt. */
  lifesteal: number
  /** Void black hole at its target every holeEvery s (0 = none). */
  holeEvery: number
  holeRadius: number
  /** Total black-hole damage as a multiple of the caster's atk. */
  holeDmgFrac: number
}

export const NO_ABILITY: Readonly<UnitAbility> = Object.freeze({
  critChance: 0.05, critMult: 2,
  burnFrac: 0, burnSecs: 0,
  splashFrac: 0, splashRadius: 0, splashBurns: false,
  slowSecs: 0,
  novaEvery: 0, novaRadius: 0, novaFreeze: 0, novaDmgFrac: 0,
  shieldFrac: 0, knockback: 0, stunOnHit: 0,
  chainEvery: 0, chainJumps: 0, chainFrac: 0, chainRadius: 0,
  healFrac: 0,
  poisonFrac: 0, poisonStacks: 0,
  regenFrac: 0, lifesteal: 0,
  holeEvery: 0, holeRadius: 0, holeDmgFrac: 0
})

/**
 * The family signature at a rank. Early forms show the effect plainly; merged
 * forms push it harder and — from the rank noted — unlock a second, flashier
 * one, so a merge is also a visible upgrade, not just bigger numbers.
 */
/** The share of each parent's signature a fusion carries (both at once: a Phoenix burns AND crits). */
export const FUSION_SIGNATURE = 0.8

export function unitAbility(u: UnitRef): UnitAbility {
  const r = clampRank(u.family, u.rank)
  const parents = FAMILIES[u.family].parents
  if (parents) {
    // A fusion: both parents' signatures at the same rank, each at FUSION_SIGNATURE strength (the stronger value of
    // every field wins, so nothing doubles), the crit chance of its own role or better.
    const pa = unitAbility({ family: parents[0], rank: r })
    const pb = unitAbility({ family: parents[1], rank: r })
    const out: UnitAbility = { ...NO_ABILITY }
    const k = FUSION_SIGNATURE
    for (const key of Object.keys(NO_ABILITY) as (keyof UnitAbility)[]) {
      const va = pa[key], vb = pb[key]
      if (typeof va === 'boolean') { (out as unknown as Record<string, unknown>)[key] = va || (vb as boolean); continue }
      const hi = (va as number) > (vb as number) ? (va as number) : (vb as number)
      ;(out as unknown as Record<string, number>)[key] = hi
    }
    // Scale the potencies, not the cadences / radii (an "every N s" scaled down would fire MORE often).
    out.burnFrac *= k; out.splashFrac *= k; out.slowSecs *= k; out.novaFreeze *= k; out.novaDmgFrac *= k
    out.shieldFrac *= k; out.knockback *= k; out.stunOnHit *= k; out.chainFrac *= k; out.healFrac *= k
    out.poisonFrac *= k; out.regenFrac *= k; out.lifesteal *= k; out.holeDmgFrac *= k
    out.critChance = Math.max(ROLE_BASE[FAMILIES[u.family].role].critChance, pa.critChance > pb.critChance ? pa.critChance : pb.critChance)
    out.critMult = pa.critMult > pb.critMult ? pa.critMult : pb.critMult
    return out
  }
  const a: UnitAbility = { ...NO_ABILITY, critChance: ROLE_BASE[FAMILIES[u.family].role].critChance }
  switch (u.family) {
    case 'ember':
      // 0.2 → 0.17 base (2026-12-21): the front centre stepped forward and ember's burn chains rose with it
      a.burnFrac = 0.17 + 0.03 * r
      a.burnSecs = 3
      if (r >= 3) {
        // Eruption: each blow splashes molten rock round the target.
        a.splashFrac = 0.26 + 0.05 * (r - 3)
        // (16: units keep a personal space since 2026-12-20, so a neighbour stands ~15 off)
        a.splashRadius = 16
        a.splashBurns = true
      }
      break
    case 'frost':
      a.slowSecs = 1.4 + 0.1 * r
      if (r >= 3) {
        a.novaEvery = Math.max(5, 7.5 - 0.5 * (r - 3))
        a.novaRadius = 14 + r
        a.novaFreeze = 0.8 + 0.1 * r
        a.novaDmgFrac = 0.6
      }
      break
    case 'stone':
      // + 0.2 at rank 5 (2026-12-21): with the forward front centre a lone rank 5 met both rank 4s at once and
      // beat the pair on only 6 of 10 seeds; the shield is its own (pairs and fours are unchanged)
      a.shieldFrac = r === 1 ? 0.12 : 0.1 + 0.07 * r + (r >= 5 ? 0.2 : 0)
      a.knockback = 1.6 + 0.2 * r
      if (r >= 4) a.stunOnHit = 0.2
      break
    case 'sky':
      a.critChance = 0.2 + 0.025 * r
      break
    case 'void':
      a.splashFrac = 0.38 + 0.035 * r
      a.splashRadius = 15 + 0.5 * r
      if (r >= 5) {
        a.holeEvery = 8
        a.holeRadius = 17
        a.holeDmgFrac = 1.2
      }
      break
    case 'curio':
      a.chainEvery = r >= 4 ? 2 : 3
      a.chainJumps = 2 + Math.floor((r - 1) / 3)
      a.chainFrac = 0.6
      a.chainRadius = 23
      break
    case 'tide':
      a.healFrac = 0.6 + 0.1 * r
      if (r >= 3) {
        a.poisonFrac = 0.12
        a.poisonStacks = 3 + Math.floor((r - 3) / 2)
      }
      break
    case 'wild':
      a.regenFrac = 0.016 + 0.002 * r
      if (r >= 3) a.lifesteal = 0.12 + 0.03 * (r - 3)
      break
  }
  return a
}

/** √(effective HP × effective DPS) with the signature folded in — the raw formula. */
const rawPower = (u: UnitRef): number => {
  const s = unitStats(u)
  const a = unitAbility(u)
  const effHp = (s.hp * (1 + a.shieldFrac + a.regenFrac * 12 + a.lifesteal * 0.5)) / (1 - (s.def ?? 0))
  let dps = (s.atk / s.attackInterval) * (1 + a.critChance * (a.critMult - 1))
  dps *= 1 + a.burnFrac * a.burnSecs * 0.5 + a.splashFrac * 0.8 + a.poisonFrac * a.poisonStacks * 2
  if (a.chainEvery > 0) dps *= 1 + (a.chainFrac * a.chainJumps * 0.6) / a.chainEvery
  if (a.novaEvery > 0) dps *= 1.12
  if (a.holeEvery > 0) dps *= 1.15
  if (a.slowSecs > 0) dps *= 1.08
  if (a.knockback > 0) dps *= 1.05
  dps += (s.atk * a.healFrac) / s.attackInterval
  return Math.sqrt(effHp * dps)
}

/** Power of every family's rank-1 form. The families are balanced BY
 *  MEASUREMENT (≈ 46–57 % win rate each against the field, balance.mjs), so a
 *  rank-1 unit of any family is worth the same; the formula above only
 *  supplies the shape of each family's rank curve (unlocks included). Without
 *  this, √(HP × DPS) would call a Frost worth 60 % of an Ember — slows, range
 *  and safety don't show in raw numbers — and bots would never buy one. */
export const POWER_RANK1 = 50

const RANK1_RAW: Readonly<Record<FamilyId, number>> = (() => {
  const out = {} as Record<FamilyId, number>
  for (const f of ALL_FAMILY_ORDER) {
    const parents = FAMILIES[f].parents
    // A fusion is measured against its parents' rank-1 forms, so its bonus shows in its power (bots buy toward it).
    out[f] = parents ? (rawPower({ family: parents[0], rank: 1 }) + rawPower({ family: parents[1], rank: 1 })) / 2 : rawPower({ family: f, rank: 1 })
  }
  return out
})()

/**
 * A monotone scalar strength of one unit: POWER_RANK1 at rank 1 for every
 * family, then the family's own √(effective HP × effective DPS) curve (≈ ×2.1
 * per rank, more where a rank unlocks an ability). Bots size armies with it,
 * the Garrison ranks lines, the recap can compare sides. Strictly increasing in
 * rank for every family (pinned by a test).
 */
export function unitPower(u: UnitRef): number {
  const f = Object.prototype.hasOwnProperty.call(FAMILIES, u.family) ? u.family : 'ember'
  return Math.round((rawPower({ family: f, rank: u.rank }) / RANK1_RAW[f]) * POWER_RANK1 * 10) / 10
}

// ─── Traits (line only) ──────────────────────────────────────────────────────

/** A line trait's level: 2, 4, or 5 (the whole line of one family / fusion, owner 2026-12-20). */
export type TraitLevel = 2 | 4 | 5

/** Trait level for a count of one family in the line (GDD §4: 2 → level 2, 4 → level 4, 5 → level 5). */
export const traitLevelFor = (count: number): 0 | TraitLevel => (count >= 5 ? 5 : count >= 4 ? 4 : count >= 2 ? 2 : 0)

/** The next count that raises a trait (2 → 4 → 5), or null at the top. */
export const nextTraitCount = (count: number): number | null => (count < 2 ? 2 : count < 4 ? 4 : count < 5 ? 5 : null)

/**
 * One entry per family PRESENT in the line (count ≥ 1), in codex order, so the
 * HUD can draw "1/2" progress chips too. Bench units never count — callers
 * pass the line only.
 */
export function lineTraits(units: readonly (UnitRef | null)[]): { family: FamilyId; count: number; level: 0 | TraitLevel }[] {
  const counts: Partial<Record<FamilyId, number>> = {}
  for (const u of units) {
    if (!u || !Object.prototype.hasOwnProperty.call(FAMILIES, u.family)) continue
    counts[u.family] = (counts[u.family] ?? 0) + 1
  }
  const out: { family: FamilyId; count: number; level: 0 | TraitLevel }[] = []
  for (const family of ALL_FAMILY_ORDER) {
    const count = counts[family] ?? 0
    if (count > 0) out.push({ family, count, level: traitLevelFor(count) })
  }
  return out
}
