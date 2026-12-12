/**
 * ─── FAIL (10 s): "the merge you left on the table" ─────────────────────────
 *
 * WHAT THE VIEWER SEES
 *
 * A round-4 shop, 10 gold, a Frost card that would fuse with the Frost on the
 * bench into a rank-2 — the obvious move. The player buys a lone Sky into the
 * line instead and hits FIGHT with the merge still sitting there. The fight is
 * close, goes the raiders' way at the last blow, and the loss lands with a
 * heart cracking. The player wants one more try.
 *
 * BEAT SHEET  (10 s @ 30 fps = 300 frames; seconds into `record`)
 *
 *   0.00  the shop: the Frost card sits right above its twin on the bench
 *   0.40  drag: the Sky card into the back slot       → buy + place (THE MISTAKE)
 *   1.80  drag: the Stone card onto the line           → another small unit
 *   3.40  FIGHT — with the rank-2 merge never played
 *   4–8   a close fight that tips the wrong way
 *   8–10  the defeat, the heart lost
 */

import * as g from './_drive.mjs'

export const PLAN = {
  round: 4,
  wins: 3,
  lives: 4,
  gold: 10,
  relics: [],
  bench: [['frost', 1], null, ['ember', 1], null, null, null, null, null],
  line: [['stone', 2], ['ember', 1], null, null, null],
  offers: [
    { unit: ['frost', 1] },
    { unit: ['sky', 1] },
    { unit: ['stone', 1] },
    { unit: ['wild', 2] }
  ]
}

export const OPPONENT = {
  name: 'Raiders',
  trophies: 40,
  power: 1.4,
  units: [['ember', 2], ['frost', 2], ['sky', 1], null, null]
}

export default {
  id: 'fail',
  label: 'The merge you left on the table',

  async setup(ctx) {
    await g.boot(ctx)
    await g.stage(ctx, PLAN)
  },

  async record(ctx) {
    const wait = g.budget(ctx)
    await g.release(ctx)
    g.trace(ctx, 500)
    ctx.beat('open')
    if (!(await wait(200))) return //                                   0.20
    await g.drag(ctx, 'shop-1', 'line-4', 600)
    if (!(await wait(800))) return //                                   1.00
    ctx.beat('poster')
    await g.logState(ctx, 'before fight')
    await g.fight(ctx, OPPONENT)
    ctx.beat('fight')
    if (!(await wait(6500))) return //                                  7.50
    await g.logState(ctx, 'verdict')
    ctx.beat('payoff')
    if (!(await wait(2300))) return //                                  9.80
    await g.logState(ctx, 'end')
    await wait(200)
  }
}
