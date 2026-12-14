/**
 * Trailer calibration (roadmap #X1, authoring aid): runs every fight of
 * `_trailer-plans.mjs` in REAL time during setup and prints its timeline —
 * events (traits, relics, novas, black holes, deaths) and both sides twice a
 * second — so each shot's pre-roll can land on its moment. Run:
 *
 *   node tools/preview-video/record.mjs --formats trailer --scenarios calib --only-setup --out preview-videos-draft
 *   (PV_CALIB=hook,pvp to pick fights)
 */
import * as g from './_drive.mjs'
import { PLANS } from './_trailer-plans.mjs'

export default {
  id: 'calib',
  label: 'Trailer calibration',
  async setup(ctx) {
    await g.boot(ctx)
    const pick = process.env.PV_CALIB ? process.env.PV_CALIB.split(',') : Object.keys(PLANS)
    for (const id of pick) {
      const s = PLANS[id]
      if (!s?.opponent) continue
      ctx.log.info(`${id} before stage: ${JSON.stringify(await ctx.evaluate(() => { const s = window.__video.state(); return { phase: s.phase, paused: s.paused, dialogs: [...document.querySelectorAll('[role=dialog]')].map((d) => d.className) } }))}`)
      await ctx.evaluate(() => window.__video.closeRecap())
      await ctx.evaluate((p) => window.__video.stage(p), s.plan)
      // The arena walks the last fight's line back first; FIGHT before that ends and the walk-back drops the new fight.
      await ctx.wait(2500)
      const ok = await ctx.evaluate((o) => window.__video.fight(o), s.opponent)
      if (!ok) { ctx.log.warn(`${id}: fight refused`); continue }
      const t0 = Date.now()
      let seen = 0
      let line = ''
      while (Date.now() - t0 < 40_000) {
        await ctx.wait(500)
        const b = await ctx.evaluate(() => window.__video.battle())
        if (!b) continue
        if (b.t === 0 && Date.now() - t0 > 3000 && Date.now() - t0 < 3600) ctx.log.info(`${id} stuck? ${JSON.stringify(await ctx.evaluate(() => { const s = window.__video.state(); return { phase: s.phase, paused: s.paused, dialogs: [...document.querySelectorAll('[role=dialog]')].map((d) => d.className) } }))}`)
        const ev = b.events.slice(seen)
        seen = b.events.length
        line = `${id} wall ${((Date.now() - t0) / 1000).toFixed(1)}s sim ${b.t}s | P ${b.player.join(' ')} | E ${b.enemy.join(' ')}` +
          (ev.length ? ` | ${ev.map((e) => `${e.type}${e.what ? ':' + e.what : ''}@${e.t}`).join(' ')}` : '')
        ctx.log.info(line)
        if (b.over) { ctx.log.info(`${id}: OVER ${b.outcome} at sim ${b.t}s, wall ${((Date.now() - t0) / 1000).toFixed(1)}s`); break }
      }
      await ctx.wait(2500)
    }
  },
  async record(ctx) { await ctx.wait(ctx.durationMs) }
}
