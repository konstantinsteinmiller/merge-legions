/**
 * ─── CRAZYGAMES (18.5 s): "the boss slayer" ─────────────────────────────────
 *
 * WHAT THE VIEWER SEES
 *
 * A boss-round shop (round 15, the boss arena). Two rank-3 Embers meet: the
 * card is dragged onto the bench Ember and they fuse into a rank-4 Ember under
 * the tier-reveal spotlight — the hook, inside the first 3 seconds. The new
 * unit is carried to the empty front slot, which lights Glut beside Leere,
 * FIGHT — the Fire Dragon and its escort come through the portal, the line's
 * traits fire (burn, black holes), the meteor relic falls, and the dragon goes
 * down. The win card lands in the last seconds.
 *
 * BEAT SHEET  (18.5 s @ 30 fps; seconds into `record`)
 *
 *   0.30  drag: shop Ember 3 onto the bench Ember 3      → MERGE, rank 4 reveal
 *   2.60  drag: the new Ember up to the front slot        → Glut ② + Leere ②
 *   3.70  FIGHT against the Fire Dragon
 *   4–16  the boss fight
 *   16+   the win card
 */

import * as g from './_drive.mjs'

export const PLAN = {
  round: 15,
  wins: 9,
  lives: 3,
  gold: 12,
  relics: ['meteor', 'warcry'],
  bench: [['ember', 3], null, null, null, null, null, null, null],
  line: [null, ['ember', 3], ['void', 3], ['void', 2], ['sky', 3]],
  offers: [
    { unit: ['ember', 3] },
    { unit: ['frost', 2] },
    { unit: ['sky', 2] },
    { unit: ['void', 2] }
  ]
}

// `power` is the verdict dial (HP and damage of the boss side); PV_POWER
// overrides it while authoring, so a take can be tuned without an edit.
export const OPPONENT = {
  name: 'Fire Dragon',
  trophies: 0,
  power: Number(process.env.PV_POWER ?? 0.35),
  units: [{ walker: 'slime', level: 6 }, { boss: 'fire-dragon', level: 3 }, { walker: 'slime', level: 6 }, null, null]
}

export default {
  id: 'cg',
  label: 'The boss slayer',

  async setup(ctx) {
    await g.boot(ctx)
    await g.stage(ctx, PLAN)
  },

  async record(ctx) {
    const wait = g.budget(ctx)
    await g.release(ctx)
    g.trace(ctx, 1000)
    ctx.beat('open')
    if (!(await wait(300))) return //                                   0.30
    await g.drag(ctx, 'shop-0', 'bench-0', 700)
    if (!(await wait(1500))) return //                                  1.80
    ctx.beat('poster')
    if (!(await wait(800))) return //                                   2.60
    await g.drag(ctx, 'bench-0', 'line-0', 700)
    if (!(await wait(1100))) return //                                  3.70
    await g.logState(ctx, 'before fight')
    await g.fight(ctx, OPPONENT)
    ctx.beat('fight')
    if (!(await wait(12300))) return //                                16.00
    await g.logState(ctx, 'payoff')
    ctx.beat('payoff')
    await wait(ctx.durationMs - wait.at())
    await g.logState(ctx, 'end')
  }
}
