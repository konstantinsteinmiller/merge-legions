/**
 * The battle sim, bundled into the Worker from the game's own source.
 *
 * `@/game/legion/battle` is the SAME pure module the client runs (fixed-step,
 * seeded, integer-hashed RNG — no `Math.random`, no DOM, no Vue), resolved at
 * bundle time by the `[alias]` in wrangler.toml. So the Worker replays a
 * reported fight from its init + recorded inputs and gets the outcome the
 * client saw, bit for bit, on the same V8.
 *
 * Loaded lazily by `index.ts` (`import('./ghostSim')`) so only
 * `POST /ghosts/result` pays for evaluating the battle module; esbuild inlines
 * the dynamic import into the single Worker bundle.
 */
import { simulateBattle, type BattleInit } from '@/game/legion/battle'
import type { BattleInput, BattleOutcome } from '@/game/legion/types'

/** The PLAYER-side (reporter-side) outcome of a re-simulated battle. */
export const resimulate = (init: BattleInit, inputs: readonly BattleInput[]): BattleOutcome =>
  simulateBattle(init, inputs).outcome
