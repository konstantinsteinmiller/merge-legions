/**
 * ─── CRAZYGAMES FAIL (18.5 s, 1080x1620 only): "one win from the crown" ─────
 *
 * WHAT THE VIEWER SEES
 *
 * The same boss-round shop as the success clip (`cg.mjs`, round 15, nine wins,
 * the boss arena): two rank-3 Embers fuse into a rank-4 under the tier-reveal
 * spotlight inside the first 3 seconds, the new unit goes to the front, FIGHT
 * against the Fire Dragon. The traits fire, the meteor falls — and the line
 * goes down with the dragon on a sliver of HP. The loss card lands in the last
 * seconds: one more merge would have done it, so the viewer wants the retry.
 *
 * BEAT SHEET  (18.5 s @ 30 fps; seconds into `record`) — cg.mjs's timing
 *
 *   0.30  drag: shop Ember 3 onto the bench Ember 3      → MERGE, rank 4 reveal
 *   2.60  drag: the new Ember up to the front slot        → Glut ② + Leere ②
 *   3.70  FIGHT against the Fire Dragon (stronger: `power`)
 *   4–16  the boss fight, lost by a hair
 *   16+   the loss card
 *
 * Authoring: PV_POWER tunes the boss side; PV_TRACE=1 logs both sides' HP every
 * second of video, so a take can be checked for "close" without watching it.
 */

import * as g from './_drive.mjs'
import { PLAN } from './cg.mjs'

export const OPPONENT = {
  name: 'Fire Dragon',
  trophies: 0,
  // 1.2 wins on the last unit; 1.26 sits on the flip (a 9 % loss or a fight
  // still running at the end, take to take); 1.3 lost every take, the dragon on
  // 16–20 % (measured 2026-12-17).
  power: Number(process.env.PV_POWER ?? 1.3),
  // No escort (unlike cg.mjs): with the slimes the verdict jumps from "runs
  // past the clip" to "a wipe with the dragon untouched" — alone, it is a duel
  // that can be tuned to a near miss.
  units: [null, { boss: 'fire-dragon', level: Number(process.env.PV_LEVEL ?? 3) }, null, null, null]
}

const traceBattle = (ctx, everyMs = 1000) => {
  if (!process.env.PV_TRACE) return
  void (async () => {
    for (let t = everyMs; t < ctx.durationMs; t += everyMs) {
      await ctx.wait(everyMs)
      const b = await ctx.evaluate(() => window.__video.battle())
      if (b) ctx.log.info(`t=${(t / 1000).toFixed(1)}s sim ${b.t}s${b.over ? ` OVER ${b.outcome}` : ''} | P ${b.player.join(' ')} | E ${b.enemy.join(' ')}`)
    }
  })()
}

export default {
  id: 'cg-fail',
  label: 'One win from the crown',

  async setup(ctx) {
    await g.boot(ctx)
    await g.stage(ctx, PLAN)
  },

  async record(ctx) {
    const wait = g.budget(ctx)
    await g.release(ctx)
    traceBattle(ctx, 1000)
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
    const end = await g.logState(ctx, 'end')
    if (end.outcome !== 'loss') ctx.log.warn(`cg-fail: the take did not end on the loss card (${end.phase}, ${end.outcome ?? 'no outcome'}) — re-tune PV_POWER`)
  }
}
