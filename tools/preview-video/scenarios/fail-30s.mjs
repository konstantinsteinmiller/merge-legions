/**
 * ─── FAIL (30 s): "so close" ────────────────────────────────────────────────
 *
 *   0–11    ROUND 2: a merge, a win — this looks easy.
 *   11–23.4 ROUND 3: the Frost merge sits in the shop; the player buys a lone
 *           Sky instead and FIGHTs anyway. A tight fight, a loss, a heart.
 *   23.4–30 ROUND 5 (the player's next try): the merge they should have made —
 *           Frost onto Frost, carried to the front. Still moving at the end.
 */

import * as g from './_drive.mjs'

export const PLAN_A = {
  round: 2, wins: 0, lives: 5, gold: 10, relics: [],
  bench: [['ember', 1], null, null, null, null, null, null, null],
  line: [['stone', 1], null, ['sky', 1], null, null],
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
  opponent: { name: 'Raiders', trophies: 30, power: 0.6, units: [['ember', 1], ['stone', 1], ['sky', 1], null, null] },
  verdictAt: 9600,
  endAt: 11000
}

const B = {
  label: 'B',
  plan: {
    round: 3, wins: 1, lives: 5, gold: 10, relics: [],
    bench: [['frost', 1], null, null, null, null, null, null, null],
    line: [['stone', 2], ['ember', 2], null, ['sky', 1], null],
    offers: [{ unit: ['frost', 1] }, { unit: ['sky', 1] }, { unit: ['stone', 1] }]
  },
  drags: [
    { at: 500, from: 'shop-1', to: 'line-4', ms: 700 }
  ],
  fightAt: 2400,
  opponent: { name: 'Raiders', trophies: 40, power: 1.7, units: [['stone', 2], ['frost', 2], ['ember', 2], null, null] },
  verdictAt: 10900,
  endAt: 12400,
  beat: 'payoff'
}

const C = {
  plan: {
    round: 5, wins: 2, lives: 4, gold: 10, relics: [],
    bench: [['frost', 1], null, null, null, null, null, null, null],
    line: [['stone', 2], ['ember', 2], null, null, null],
    offers: [{ unit: ['frost', 1] }, { unit: ['sky', 1] }, { unit: ['stone', 1] }]
  },
  drags: [
    { at: 500, from: 'shop-0', to: 'bench-0', ms: 700 },
    { at: 1900, from: 'bench-0', to: 'line-2', ms: 700 }
  ]
}

export default {
  id: 'fail-30s',
  label: 'So close',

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
    await g.stageNow(ctx, C.plan)
    const t0 = wait.at()
    for (const d of C.drags) {
      if (!(await wait(Math.max(0, t0 + d.at - wait.at())))) return
      await g.drag(ctx, d.from, d.to, d.ms)
    }
    await g.logState(ctx, 'end')
    await wait(ctx.durationMs - wait.at())
  }
}
