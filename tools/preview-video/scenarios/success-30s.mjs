/**
 * ─── SUCCESS (30 s): "the comeback" ─────────────────────────────────────────
 *
 * Two rounds, one arc — a different story from the 10 s clip, not a longer one.
 *
 *   0–~11    ROUND 2: a merge, a thin line — and the raiders win. A heart cracks.
 *   ~11–30   ROUND 5, THE BOSS: Ember + Ember fuse into a NEW rank-3 unit (the
 *            reveal), Sky + Sky too, both carried into the line — FIGHT against
 *            the Slime Tower, and the boss goes down. BOSS SLAIN holds the end.
 *
 * Each round runs on its own timeline (`playRound`): stage → buys and merges →
 * FIGHT → the sim's verdict → recap held → closed. The fight is the real sim;
 * its strength is the dial (`power`; PV_POWER_BOSS overrides it for tuning).
 */

import * as g from './_drive.mjs'

export const PLAN_A = {
  round: 2, wins: 0, lives: 5, gold: 10, relics: [],
  bench: [['ember', 1], null, null, null, null, null, null, null],
  line: [['stone', 1], null, null, null, null],
  offers: [{ unit: ['ember', 1] }, { unit: ['frost', 1] }, { unit: ['sky', 1] }]
}

const A = {
  label: 'A',
  plan: null,
  drags: [
    { at: 400, from: 'shop-0', to: 'bench-0', ms: 700 },
    { at: 1600, from: 'bench-0', to: 'line-1', ms: 700 }
  ],
  fightAt: 2400,
  opponent: { name: 'Raiders', trophies: 30, power: 1.3, units: [['ember', 2], ['stone', 2], ['sky', 1], null, null] },
  verdictAt: 10_000,
  hold: 1500
}

const BOSS = {
  label: 'BOSS',
  plan: {
    round: 5, wins: 2, lives: 4, gold: 10, relics: ['meteor'],
    bench: [['sky', 2], ['ember', 2], null, null, null, null, null, null],
    line: [['stone', 2], null, ['frost', 2], null, ['void', 2]],
    offers: [{ unit: ['ember', 2] }, { unit: ['sky', 2] }, { unit: ['frost', 1] }, { unit: ['stone', 1] }]
  },
  drags: [
    { at: 400, from: 'shop-0', to: 'bench-1', ms: 750, beat: 'merge' },
    { at: 2300, from: 'bench-1', to: 'line-1', ms: 700 },
    { at: 3300, from: 'shop-1', to: 'bench-0', ms: 700 },
    { at: 5100, from: 'bench-0', to: 'line-3', ms: 700 }
  ],
  fightAt: 6100,
  opponent: {
    name: 'Slime Tower', trophies: 0, power: Number(process.env.PV_POWER_BOSS ?? 0.5),
    units: [{ walker: 'slime', level: 3 }, { boss: 'slime-tower', level: 1 }, { walker: 'slime', level: 3 }, null, null]
  },
  verdictAt: 19_000,
  hold: 30_000,
  beat: 'payoff'
}

export default {
  id: 'success-30s',
  label: 'The comeback',

  async setup(ctx) {
    await g.boot(ctx)
    await g.stage(ctx, PLAN_A)
  },

  async record(ctx) {
    const wait = g.budget(ctx)
    await g.release(ctx)
    g.trace(ctx, 1000)
    ctx.beat('open')
    if (!(await g.playRound(ctx, wait, A))) return
    // The boss round holds its recap to the last frame (`hold` outlasts it).
    if (!(await g.playRound(ctx, wait, BOSS))) return
    await g.logState(ctx, 'end')
    await wait(ctx.durationMs - wait.at())
  }
}
