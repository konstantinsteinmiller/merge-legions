/**
 * Line traits (GDD.md §4): 2 or 4 units of one family IN THE LINE switch on a
 * side-wide bonus. Level 4 includes level 2. Bench units never count
 * (`lineTraits` in stats.ts does the counting).
 *
 * The numbers are sized by the balance sims (`scripts/legion/balance.mjs`,
 * `tests/legion/battle/balance.test.ts`) against two opposing pulls:
 * - a 2-trait must be felt — an equal-rank line with one beats a line without
 *   it clearly more often than not (target ≈ +10–25 % win rate; measured
 *   62–76 %), a 4-trait line beats an equal-budget diverse line ≈ 63–89 %, and
 * - it must NEVER make "keep two, don't merge" the right call: a rank-(r+1)
 *   unit still has to beat the rank-r PAIR that carries the trait.
 *
 * Copy for the chips: `legionData.traits.<family>.l2` / `.l4` in en.ts.
 * PURE.
 */
import type { FamilyId } from '@/game/legion/types'
import type { BaseFamilyId, FusionId } from '@/game/legion/families'

export interface TraitDefs {
  /** 2: every ally's hits burn. 4: burning enemies explode when they die. */
  ember: {
    l2: { burnFrac: number; burnSecs: number }
    l4: { explodeFrac: number; explodeRadius: number }
  }
  /** 2: the enemy line starts slowed. 4: a freeze nova on the enemy line at 3 s. */
  frost: {
    l2: { slowSecs: number }
    l4: { at: number; radius: number; freezeSecs: number; dmgFrac: number }
  }
  /** 2: the front unit starts shielded (by a share of the WHOLE line's HP). 4: every unit starts shielded and every melee hit knocks back. */
  stone: {
    l2: { frontShieldLineFrac: number }
    l4: { shieldFrac: number; knockback: number }
  }
  /** 2: + crit chance for every ally. 4: crits hit ×3. */
  sky: {
    l2: { critBonus: number }
    l4: { critMult: number }
  }
  /** 2: an opening black hole on the enemy line. 4: a harder one every 5 s. */
  void: {
    l2: { at: number; radius: number; secs: number; dmgFrac: number }
    l4: { every: number; dmgFrac: number }
  }
  /** 2: every ally's 4th hit chains. 4: chains jump further, hit one more and stun. */
  curio: {
    l2: { every: number; jumps: number; frac: number; radius: number }
    l4: { jumps: number; radius: number; stunSecs: number }
  }
  /** 2: back-row allies' hits heal the weakest ally. 4: every ally's hits poison. */
  tide: {
    l2: { healFrac: number }
    l4: { poisonFrac: number; poisonStacks: number }
  }
  /** 2: every ally regrows HP. 4: the first Wild to fall sprouts back. */
  wild: {
    l2: { regenFrac: number }
    l4: { reviveFrac: number; delay: number }
  }
}

export const TRAIT_DEFS: Readonly<TraitDefs> = {
  ember: {
    // Every ally's hits burn for burnFrac of the hit per second (3 s); an
    // Ember's own burn is raised by the same amount.
    // 0.13 → 0.08 and the burst 0.28 → 0.14 (2026-12-21): the forward front centre (layout.ts) lifted the
    // pair to 87 % and the four to 98 % (bands ≤ 82 / ≤ 93 %); a burst chains through a burning cluster
    l2: { burnFrac: 0.08, burnSecs: 3 },
    // A burning enemy bursts for 14 % of ITS max HP onto its own neighbours.
    l4: { explodeFrac: 0.14, explodeRadius: 17 }
  },
  frost: {
    l2: { slowSecs: 12 },
    // dmgFrac 0.95 → 1.1 (2026-12-21): the forward front centre dropped the four to 48 % (floor 50 %)
    l4: { at: 3, radius: 30, freezeSecs: 2.2, dmgFrac: 1.1 }
  },
  stone: {
    // The line lends its front its strength: a full line's front gets far more
    // than a bare pair's (so the pair never out-tanks the unit it would merge into).
    l2: { frontShieldLineFrac: 0.19 },
    l4: { shieldFrac: 0.6, knockback: 2.5 }
  },
  sky: {
    // 0.10 → 0.12 with the straight 6-slot rows (2026-12-21): the pair sat at 53 % vs the 55 % floor.
    l2: { critBonus: 0.12 },
    l4: { critMult: 3 }
  },
  void: {
    // dmgFrac × the side's mean atk, spread over the hole's life.
    l2: { at: 1.5, radius: 20, secs: 1.8, dmgFrac: 0.8 },
    l4: { every: 5, dmgFrac: 1.5 }
  },
  curio: {
    l2: { every: 2, jumps: 2, frac: 0.5, radius: 23 },
    l4: { jumps: 3, radius: 28, stunSecs: 0.15 }
  },
  tide: {
    l2: { healFrac: 0.33 }, // "back row" = ROWS (constants.ts)
    l4: { poisonFrac: 0.3, poisonStacks: 3 }
  },
  wild: {
    l2: { regenFrac: 0.003 },
    l4: { reviveFrac: 0.12, delay: 1.5 }
  }
}

/**
 * Side-wide modifiers a line trait can switch on (battle.ts `applyTraitMods`). The 5-unit level of the families and
 * all three levels of the fusions are written in these (owner, 2026-12-20). Each level lists its FULL set (level 4
 * repeats level 2's entries, raised), so the sim applies only the highest level reached.
 */
export interface TraitMods {
  /** Every ally's damage ×. */
  atkMul?: number
  /** Every ally attacks this much faster (interval ÷). */
  haste?: number
  /** Every ally shrugs off this much more of each hit (adds to its defense). */
  defBonus?: number
  /** Every ally's hits burn for this share of the hit per second (3 s). */
  burnFrac?: number
  critBonus?: number
  critMult?: number
  /** Burning enemies burst when they die (the Ember 4 explosion), radius ×. */
  explode?: boolean
  explodeRadiusMul?: number
  /** The enemy line starts slowed this long. */
  startSlowSecs?: number
  /** Slowed or frozen enemies take this much more damage from this side. */
  slowVuln?: number
  /** Every ally starts shielded by this share of its max HP. */
  shieldAll?: number
  /** The front ally starts shielded by this share of the whole line's HP. */
  frontShieldLineFrac?: number
  regenFrac?: number
  /** Back-row hits heal the weakest ally by this share of the damage. */
  backHealFrac?: number
  poisonFrac?: number
  poisonStacks?: number
  knockAll?: number
  /** Chain lightning every Nth hit of every ally. */
  chain?: { every: number; jumps: number; frac: number; radius: number; stunSecs: number }
  /** A freeze nova on the enemy line at `at` s, again every `every` s (0 = once). Frost-4 numbers. */
  nova?: { at: number; every: number }
  /** A black hole on the enemy line at `at` s, again every `every` s (0 = once). Void-2 numbers. */
  hole?: { at: number; every: number }
  /** The first N allies of this line to fall rise again with `sproutFrac` of their HP. */
  sprouts?: number
  sproutFrac?: number
}

/**
 * Level 5 of the eight families (5 of one family = the whole line): one more step of what the family already does,
 * on top of its level 4. Sized as a slight edge over level 4, never a must.
 */
export const TRAIT5: Readonly<Record<BaseFamilyId, TraitMods>> = {
  // hotter burns, explosions reach further
  ember: { burnFrac: 0.13, explodeRadiusMul: 1.3 }, // 0.2 → 0.13 with the level-2 burn (2026-12-21)
  // the freeze nova comes back every 6 s
  frost: { nova: { at: 3, every: 6 } },
  // every unit shrugs off a tenth more
  stone: { defBonus: 0.1 },
  // more crits, faster blows
  sky: { critBonus: 0.18, haste: 1.1 },
  // black holes every 3.5 s
  void: { hole: { at: 1.5, every: 3.5 } },
  // chains jump once more and stun longer
  curio: { chain: { every: 2, jumps: 4, frac: 0.5, radius: 30, stunSecs: 0.35 } },
  // stronger back-row heals, deeper poison
  tide: { backHealFrac: 0.5, poisonFrac: 0.3, poisonStacks: 5 },
  // faster regrowth, the first two Wilds sprout back
  wild: { regenFrac: 0.006, sprouts: 2, sproutFrac: 0.12 }
}

/**
 * The six fusion line traits (2 / 4 / 5 fusions of one line in the line). Each its own idea built from both parents,
 * a step stronger than a family trait of the same level (a fusion costs two units of rank r to make).
 */
export const FUSION_TRAITS: Readonly<Record<FusionId, { l2: TraitMods; l4: TraitMods; l5: TraitMods }>> = {
  // Phoenix (ember × sky) — "Rebirth": crits that burn, and the fallen rise from their ashes.
  phoenix: {
    l2: { burnFrac: 0.1, critBonus: 0.08 },
    l4: { burnFrac: 0.12, critBonus: 0.1, critMult: 2.6, sprouts: 1, sproutFrac: 0.35 },
    l5: { burnFrac: 0.14, critBonus: 0.12, critMult: 2.8, sprouts: 2, sproutFrac: 0.35, atkMul: 1.08 }
  },
  // Frostfire (ember × frost) — "Thermal shock": slowed enemies burn and crack.
  frostfire: {
    l2: { startSlowSecs: 8, burnFrac: 0.08, slowVuln: 0.12 },
    l4: { startSlowSecs: 12, burnFrac: 0.1, slowVuln: 0.22, explode: true },
    l5: { startSlowSecs: 12, burnFrac: 0.12, slowVuln: 0.28, explode: true, nova: { at: 3, every: 7 } }
  },
  // Tempest (tide × sky) — "Storm front": lightning leaps from every hit, the rain heals.
  tempest: {
    l2: { chain: { every: 3, jumps: 2, frac: 0.55, radius: 24, stunSecs: 0 }, critBonus: 0.05 },
    l4: { chain: { every: 2, jumps: 3, frac: 0.55, radius: 28, stunSecs: 0.2 }, critBonus: 0.08, backHealFrac: 0.2 },
    l5: { chain: { every: 2, jumps: 4, frac: 0.6, radius: 30, stunSecs: 0.3 }, critBonus: 0.1, backHealFrac: 0.3, haste: 1.08 }
  },
  // Glacier (frost × tide) — "Permafrost": ice armour, and the battlefield freezes over.
  glacier: {
    l2: { shieldAll: 0.14, backHealFrac: 0.2 },
    l4: { shieldAll: 0.3, backHealFrac: 0.3, startSlowSecs: 10, nova: { at: 3, every: 0 } },
    l5: { shieldAll: 0.4, backHealFrac: 0.35, startSlowSecs: 12, nova: { at: 3, every: 7 }, defBonus: 0.08 }
  },
  // Grovewarden (stone × wild) — "Living wall": a mossy shield wall that grows back.
  grove: {
    l2: { frontShieldLineFrac: 0.22, regenFrac: 0.004 },
    l4: { shieldAll: 0.45, regenFrac: 0.005, knockAll: 2.5, defBonus: 0.06 },
    l5: { shieldAll: 0.55, regenFrac: 0.007, knockAll: 3, defBonus: 0.1, sprouts: 1, sproutFrac: 0.3 }
  },
  // Starfold (curio × void) — "Collapse": black holes and the arcs that leap between the stars.
  starfold: {
    l2: { hole: { at: 1.5, every: 0 }, chain: { every: 3, jumps: 2, frac: 0.5, radius: 23, stunSecs: 0 } },
    l4: { hole: { at: 1.5, every: 4.5 }, chain: { every: 2, jumps: 3, frac: 0.5, radius: 26, stunSecs: 0.15 } },
    l5: { hole: { at: 1.2, every: 3.5 }, chain: { every: 2, jumps: 3, frac: 0.55, radius: 28, stunSecs: 0.2 }, atkMul: 1.1 }
  }
}

/** i18n key of a trait line (`legionData.traits.<family>.l2|l4|l5`). */
export const traitI18nKey = (family: FamilyId, level: 2 | 4 | 5): string => `legionData.traits.${family}.l${level}`
