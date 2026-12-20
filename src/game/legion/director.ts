/**
 * The difficulty DIRECTOR (roadmap #19): keeps campaign fights close.
 *
 * Owner, 2026-12-17: "situations where my team is completely demolishing the enemies … 90+% health left" — build
 * an adaptive balancer that makes battles closer ("I almost lost!", "I barely won!"), with a near-miss loss every
 * 3rd–4th round that the player cannot prevent, a slightly harder run after every crowned run, and never a fight
 * whose sides are completely out of balance — unless the player left pads empty with units on the bench.
 *
 * Three levers, all on the opponent's `power` (HP × damage; the composition is never touched, so the shop's preview
 * of the coming legion stays true):
 *
 *   fate loss  On a FATE round the enemy is tuned so the player loses narrowly (the enemy keeps 10–20 % HP): the
 *              line was nearly enough, and the next shop's merges carry it. The rhythm is rolled per run: a gap of
 *              3 or 4 (from the run seed, before round 3; 3 is likelier the hotter the player) — a fate round is the
 *              one after gap − 1 WON rounds in a row, so a loss the player took on its own resets the count (a
 *              fixed schedule stacked fate on top of organic losses and halved the crown rate in the sims) — and only
 *              when the player would have won THIS fight comfortably (≥ FATE_IF_WIN_ABOVE of its HP): a player
 *              who only scrapes by is already having its close fights. Never on a boss round, never below
 *              FATE_MIN_LIVES hearts, at most `fateBudget(heat)` per run. A round that is fate-ELIGIBLE (streak,
 *              hearts, budget) always gets a bot, never a ghost, so the shop's preview can tell before FIGHT.
 *   trim       A win the player would take with more than `trimCap(heat)` of its HP is trimmed to a narrower win.
 *   soften     A loss the enemy would take with more than SOFTEN_ABOVE of its HP is eased to a close loss — unless
 *              the player fought with empty pads while units waited on the bench ("slack": its own doing).
 *
 * HEAT (profile.heat, 0..HEAT_MAX): +1 after a crowned run, −1 after a failed one. Hotter runs trim wins tighter,
 * roll the 3-round gap more often and allow one more fate loss.
 *
 * Not directed: the first run's scripted rounds 1–4 and its first boss (they have their own bands), the show-off
 * prologue, and the mercy round after any loss (a narrow win, `BANDS.mercy`, opponents.ts `mercySide`).
 *
 * PURE: the schedule needs only (run seed, run index, heat); the tuning runs the deterministic battle sim, so the
 * same opponent comes back after a reload.
 */
import { START_LIVES, isBossRound } from '@/game/legion/constants'
import { hashSeed, createRng } from '@/game/legion/rng'
import type { DirectorTag, LegionProfile, RunState } from '@/game/legion/types'

/** Highest heat: four crowned runs in a row (net) is as hard as it gets. */
export const HEAT_MAX = 4
/** A fate round never takes the player below this many hearts (it needs at least this many to fire). */
export const FATE_MIN_LIVES = 3
/** A fate loss only replaces a win the player would have taken with at least this share of its HP. */
export const FATE_IF_WIN_ABOVE = 0.35
/** The near-miss loss: the enemy keeps this share of its HP. */
export const FATE_BAND: readonly [number, number] = [0.1, 0.2]
/** A loss the enemy would take with more than this share of its HP left is eased… */
export const SOFTEN_ABOVE = 0.5
/** …to a close loss in this band. */
export const SOFTEN_BAND: readonly [number, number] = [0.15, 0.35]
/** The floor of a trimmed win: the player keeps at least this much HP. */
export const TRIM_FLOOR = 0.12

export const heatOf = (p: Pick<LegionProfile, 'heat'>): number => Math.max(0, Math.min(HEAT_MAX, Math.floor(p.heat ?? 0)))

/** Heat after a finished run: hotter after a crown, cooler after a failed run. */
export const heatAfterRun = (heat: number, crowned: boolean): number => Math.max(0, Math.min(HEAT_MAX, heat + (crowned ? 1 : -1)))

/** The most HP a player may keep after a won bot fight: 55 % cold, 5 points less per heat step (35 % at the top). */
export const trimCap = (heat: number): number => Math.round((0.55 - 0.05 * Math.max(0, Math.min(HEAT_MAX, heat))) * 100) / 100

/** Fate losses a run may hold: 2, a third from heat 2. */
export const fateBudget = (heat: number): number => (heat >= 2 ? 4 : 3)

/** The run's fate gap, 3 or 4 rounds; the 3 grows likelier with heat (35 % cold → 75 % at the top). */
export const fateGap = (seed: number, heat: number): 3 | 4 =>
  createRng(hashSeed(seed, 'fate-gap')).chance(0.35 + 0.1 * Math.max(0, Math.min(HEAT_MAX, heat))) ? 3 : 4

/** Fate losses already taken this run (rounds the director tuned to a loss, recorded in the history). */
const fatesTaken = (run: Pick<RunState, 'history'>): number => run.history.filter((h) => h.director === 'fate').length

/** Rounds won in a row at the end of the history (a boss win counts, any loss resets). */
const winStreak = (run: Pick<RunState, 'history'>): number => {
  let n = 0
  for (let i = run.history.length - 1; i >= 0 && run.history[i]!.outcome === 'win'; i--) n++
  return n
}

/**
 * May the CURRENT round of `run` be a fate loss? Not a boss round (nor the first run's scripted rounds 1–4), the
 * player has won the last gap − 1 rounds in a row, still has FATE_MIN_LIVES hearts, and the run's fate budget is
 * not spent. (Whether it IS one depends on the fight: `FATE_IF_WIN_ABOVE`, decided at FIGHT in `opponents.ts`.)
 */
export const isFateEligible = (run: Pick<RunState, 'seed' | 'runIndex' | 'round' | 'lives' | 'history' | 'showOff'>, heat: number): boolean => {
  if (run.showOff || isBossRound(run.round)) return false
  if (run.runIndex === 1 && run.round <= 4) return false
  if (winStreak(run) < fateGap(run.seed, heat) - 1) return false
  if (run.lives < Math.min(FATE_MIN_LIVES, START_LIVES)) return false
  return fatesTaken(run) < fateBudget(heat)
}

/** The player fought with empty pads while units waited on the bench: a lopsided loss is its own doing. */
export const slackLine = (run: Pick<RunState, 'line' | 'bench'>): boolean => run.line.some((u) => !u) && run.bench.some((u) => !!u)
