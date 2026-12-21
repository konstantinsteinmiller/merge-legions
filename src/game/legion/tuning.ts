/**
 * Opponent tuning for scripted rounds and bot rubber-banding (GDD.md §8).
 *
 * The FTUE promises beats — "the Phoenix wins in ~8 s", "a near-miss loss vs a
 * corrupted Stone line", "a bot tuned to be winnable" — against whatever line
 * the player ACTUALLY built. Because the battle is deterministic, the core can
 * ask: which enemy `power` makes THIS fight land where we want? `tunePower`
 * answers with a bounded bisection over log-power (geometric midpoints, so the
 * search itself stays bit-identical across engines — only Math.sqrt), keeping
 * the best candidate seen in case the band is unreachable.
 *
 * Also here: `specPower` / `sidePower`, a scalar army strength for bots,
 * matchmaking and the Garrison (fighters via `unitPower`, walkers / bosses on
 * the same √(HP × DPS) scale).
 *
 * PURE.
 */
import type { BattleInput, BattleSideSpec, BattleUnitSpec } from '@/game/legion/types'
import { simulateBattle, type BattleInit } from '@/game/legion/battle'
import { unitPower } from '@/game/legion/stats'
import { BOSS_DEFS, WALKER_DEFS, bossStats, walkerStats } from '@/game/legion/enemies'

/** Search range of the enemy power multiplier (max 6 → 16 on 2026-12-21: a planned defeat must hold against a line
 *  far ahead of its round — the tuner needed ~10× against rank-4 lines in round 3). */
export const TUNE_MIN_POWER = 0.15
export const TUNE_MAX_POWER = 16
/** Bisection steps (each one simulated battle). */
export const TUNE_STEPS = 14

export interface TuneOptions {
  init: BattleInit
  /** The PLAYER's outcome to land. */
  want: 'win' | 'loss'
  /** The WINNER's remaining HP fraction must fall in [lo, hi]. */
  hpBand: [number, number]
  /** Recorded player inputs to include (rarely needed: tuning runs before the fight). */
  inputs?: readonly BattleInput[]
  /** Search ceiling (default TUNE_MAX_POWER): the show-off prologue keeps its old 6, which its timing was tuned on. */
  maxPower?: number
}

const round4 = (v: number): number => Math.round(v * 10000) / 10000

/**
 * The ENEMY power multiplier that makes `simulateBattle` give the player
 * `want` with the winner's hpFrac inside `hpBand`. Best effort: when the band
 * is unreachable (a line too strong to ever lose, or too weak to ever win at
 * the floor) it returns the closest candidate it evaluated. Deterministic.
 */
export function tunePower(o: TuneOptions): number {
  const lo = Math.max(0, Math.min(o.hpBand[0], o.hpBand[1]))
  const hi = Math.min(1, Math.max(o.hpBand[0], o.hpBand[1]))
  // Signed score: + player's HP left when the player wins, − enemy's when it loses.
  const bandLo = o.want === 'win' ? lo : -hi
  const bandHi = o.want === 'win' ? hi : -lo
  const mid = (bandLo + bandHi) / 2
  const score = (p: number): number => {
    const r = simulateBattle({ ...o.init, enemy: { ...o.init.enemy, power: p } }, o.inputs)
    if (r.outcome === 'win') return r.hpFrac.player
    if (r.outcome === 'loss') return -r.hpFrac.enemy
    return 0
  }
  let a = TUNE_MIN_POWER
  let b = o.maxPower ?? TUNE_MAX_POWER
  let best = 1
  let bestMiss = Infinity
  let bestDev = Infinity
  for (let i = 0; i < TUNE_STEPS; i++) {
    const p = round4(Math.sqrt(a * b))
    const s = score(p)
    const miss = s < bandLo ? bandLo - s : s > bandHi ? s - bandHi : 0
    const dev = Math.abs(s - mid)
    // Ties: in band, prefer the band's middle; out of band (a saturated fight,
    // e.g. the player always wins untouched), prefer the power that leans
    // toward the unreachable side.
    const tie = Math.abs(miss - bestMiss) <= 1e-9
    const better = miss < bestMiss - 1e-9 ||
      (tie && (miss === 0 ? dev < bestDev : s > bandHi ? p > best : p < best))
    if (better) {
      best = p
      bestMiss = miss
      bestDev = dev
    }
    // Any power inside the band is exact (the fight is deterministic): done.
    if (miss === 0) break
    // Player doing better than wanted → a stronger enemy, and vice versa.
    if (s > mid) a = p
    else b = p
  }
  return best
}

/** Scalar strength of one battle unit (same √(HP × DPS) scale as `unitPower`). */
export function specPower(spec: BattleUnitSpec): number {
  if (spec.kind === 'fighter') return unitPower({ family: spec.family, rank: spec.rank })
  if (spec.kind === 'walker' && WALKER_DEFS[spec.walker]) {
    const s = walkerStats(spec.walker, spec.level)
    return Math.round(Math.sqrt(s.hp * (s.atk / s.attackInterval)) * 10) / 10
  }
  if (spec.kind === 'boss' && BOSS_DEFS[spec.boss]) {
    const s = bossStats(spec.boss, spec.level)
    // A boss's special roughly doubles what its plain hits are worth.
    return Math.round(Math.sqrt(s.hp * (s.atk / s.attackInterval) * 2) * 10) / 10
  }
  return 0
}

/**
 * Army strength of a side: the sum of its units' power, scaled by the side's
 * `power` knob (HP × damage both scale, so strength scales linearly with it).
 */
export function sidePower(side: BattleSideSpec): number {
  let s = 0
  for (const u of side.units) if (u) s += specPower(u)
  const p = Number.isFinite(side.power) && (side.power as number) > 0 ? (side.power as number) : 1
  return Math.round(s * p * 10) / 10
}
