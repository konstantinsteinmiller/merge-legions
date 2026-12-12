/**
 * ─── SUCCESS (30 s): "the comeback" ─────────────────────────────────────────
 *
 * Three rounds, one arc — a different story from the 10 s clip, not a longer one.
 *
 *   0–10.5   ROUND 2: a merge, a thin line — and the raiders win. A heart cracks.
 *   10.5–24  ROUND 3: Sky + Frost both fuse, a full line of rank-2 units — the win.
 *   24–30    ROUND 4: Ember + Ember fuse into a NEW rank-3 unit (the reveal) and
 *            it is carried to the front — the last seconds still move.
 *
 * Each round runs on its own timeline (`playRound`): stage → buys and merges →
 * FIGHT → verdict → recap held → closed. The fight is the real sim; its
 * strength is the dial (`power`, chosen with a headless sim run).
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
  verdictAt: 9000,
  endAt: 10500
}

const B = {
  label: 'B',
  plan: {
    round: 3, wins: 0, lives: 4, gold: 10, relics: [],
    bench: [['sky', 1], null, null, null, null, null, null, null],
    line: [['stone', 2], ['ember', 2], ['frost', 1], null, null],
    offers: [{ unit: ['sky', 1] }, { unit: ['frost', 1] }, { unit: ['ember', 2] }]
  },
  drags: [
    { at: 400, from: 'shop-0', to: 'bench-0', ms: 700 },
    { at: 1600, from: 'bench-0', to: 'line-3', ms: 700 },
    { at: 2700, from: 'shop-1', to: 'line-2', ms: 700 }
  ],
  fightAt: 3900,
  opponent: { name: 'Raiders', trophies: 35, power: 0.8, units: [['ember', 2], ['stone', 2], ['wild', 2], null, null] },
  verdictAt: 12000,
  endAt: 13500
}

const C = {
  label: 'C',
  plan: {
    round: 4, wins: 1, lives: 4, gold: 10, relics: [],
    bench: [['ember', 2], null, null, null, null, null, null, null],
    line: [['stone', 2], ['frost', 2], ['sky', 2], null, null],
    offers: [{ unit: ['ember', 2] }, { unit: ['sky', 1] }, { unit: ['frost', 1] }, { unit: ['stone', 2] }]
  },
  drags: [
    { at: 500, from: 'shop-0', to: 'bench-0', ms: 750, beat: 'merge' },
    { at: 1900, from: null, beat: 'poster' }, //      past the bloom: the new unit, the beam, the rays
    { at: 3000, from: 'bench-0', to: 'line-0', ms: 750 }
  ],
  fightAt: 99_000,
  opponent: null,
  verdictAt: 99_000,
  endAt: 99_000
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
    if (!(await g.playRound(ctx, wait, B))) return
    // The last round has no fight inside the clip: it plays out to the end.
    await g.stageNow(ctx, C.plan)
    const t0 = wait.at()
    for (const d of C.drags) {
      if (!(await wait(Math.max(0, t0 + d.at - wait.at())))) return
      if (d.from) await g.drag(ctx, d.from, d.to, d.ms)
      if (d.beat) ctx.beat(d.beat)
    }
    await g.logState(ctx, 'end')
    await wait(ctx.durationMs - wait.at())
  }
}
