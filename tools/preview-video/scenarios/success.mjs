/**
 * ─── SUCCESS (10 s): "one merge turns the round" ────────────────────────────
 *
 * WHAT THE VIEWER SEES
 *
 * A round-4 shop with 10 gold. A fresh Ember card is dragged onto the Ember on
 * the bench — they fuse into a rank-2 Ember (merge pop, a diamond joins). The
 * fused unit is carried to the front line, a Sky archer is bought straight
 * into the last slot, FIGHT — and the fight at 2x: the line holds, the
 * stronger front breaks the raiders, the win lands.
 *
 * BEAT SHEET  (10 s @ 30 fps = 300 frames; seconds into `record`)
 *
 *   0.00  the shop, a card already lifting
 *   0.30  drag: shop card 0 onto the bench Ember          → MERGE, rank 2
 *   1.60  drag: the merged Ember up to the front slot      → deploy
 *   2.60  drag: shop card 1 (Sky) into the back slot       → buy + place
 *   3.60  FIGHT — the portal opens, the raiders walk in
 *   4–8.5 THE PAYOFF: the fight, the line wins
 *   8.5+  the win banner, the last second still moves
 */

import * as g from './_drive.mjs'

export const PLAN = {
  round: 4,
  wins: 3,
  lives: 4,
  gold: 10,
  relics: [],
  bench: [['ember', 1], null, ['frost', 1], null, null, null, null, null],
  line: [null, ['stone', 2], ['frost', 1], null, null],
  offers: [
    { unit: ['ember', 1] },
    { unit: ['sky', 1] },
    { unit: ['stone', 1] },
    { unit: ['frost', 2] }
  ]
}

export const OPPONENT = {
  name: 'Raiders',
  trophies: 40,
  power: Number(process.env.PV_POWER_10 ?? 0.2),
  units: [['ember', 2], ['stone', 1], ['wild', 1], null, null]
}

export default {
  id: 'success',
  label: 'One merge turns the round',

  async setup(ctx) {
    await g.boot(ctx)
    await g.stage(ctx, PLAN)
  },

  async record(ctx) {
    const wait = g.budget(ctx)
    await g.release(ctx)
    g.trace(ctx, 500)
    ctx.beat('open')
    if (!(await wait(300))) return //                                   0.30
    await g.drag(ctx, 'shop-0', 'bench-0', 650)
    if (!(await wait(1200))) return //                                  1.50
    ctx.beat('poster')
    await g.drag(ctx, 'bench-0', 'line-0', 650)
    if (!(await wait(900))) return //                                   2.40
    await g.logState(ctx, 'before fight')
    await g.fight(ctx, OPPONENT)
    ctx.beat('fight')
    if (!(await wait(5200))) return //                                  7.60
    await g.logState(ctx, 'payoff')
    ctx.beat('payoff')
    if (!(await wait(2200))) return //                                  9.80
    await g.logState(ctx, 'end')
    await wait(200)
  }
}
