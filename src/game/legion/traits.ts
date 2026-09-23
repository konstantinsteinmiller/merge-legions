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
    l2: { healFrac: number; backFromSlot: number }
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
    l2: { burnFrac: 0.18, burnSecs: 3 },
    // A burning enemy bursts for 22 % of ITS max HP onto its own neighbours.
    l4: { explodeFrac: 0.22, explodeRadius: 13 }
  },
  frost: {
    l2: { slowSecs: 7 },
    l4: { at: 3, radius: 26, freezeSecs: 1.5, dmgFrac: 0.5 }
  },
  stone: {
    // The line lends its front its strength: a full line's front gets far more
    // than a bare pair's (so the pair never out-tanks the unit it would merge into).
    l2: { frontShieldLineFrac: 0.15 },
    l4: { shieldFrac: 0.4, knockback: 2.5 }
  },
  sky: {
    l2: { critBonus: 0.1 },
    l4: { critMult: 3 }
  },
  void: {
    // dmgFrac × the side's mean atk, spread over the hole's life.
    l2: { at: 1.5, radius: 15, secs: 1.8, dmgFrac: 0.5 },
    l4: { every: 5, dmgFrac: 1 }
  },
  curio: {
    l2: { every: 2, jumps: 2, frac: 0.5, radius: 18 },
    l4: { jumps: 3, radius: 22, stunSecs: 0.15 }
  },
  tide: {
    l2: { healFrac: 0.06, backFromSlot: 2 },
    l4: { poisonFrac: 0.08, poisonStacks: 3 }
  },
  wild: {
    l2: { regenFrac: 0.008 },
    l4: { reviveFrac: 0.25, delay: 1.5 }
  }
}

/** i18n key of a trait line (`legionData.traits.<family>.l2|l4`). */
export const traitI18nKey = (family: FamilyId, level: 2 | 4): string => `legionData.traits.${family}.l${level}`
