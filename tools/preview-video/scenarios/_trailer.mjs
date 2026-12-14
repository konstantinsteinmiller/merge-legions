/**
 * ─── Trailer kit: cuts, camera, flashes, the end card and the sound log ─────
 *
 * The cinematic trailer (roadmap #X1, `trailer.mjs`, `pnpm cinematic-trailer`)
 * is CUT: every shot stages its board (and its fight) OFF camera, rolls the
 * page clock forward so the shot opens mid-action, then plays on camera.
 *
 *   cut(ctx, shot, opts)   close the last recap, stage the board, let the arena
 *                          walk the last line back (off camera), start the
 *                          fight, pre-roll to the moment, set the camera, flash
 *   camera / push          a zoom on <body>, so teleported layers (the tier
 *                          reveal, drag ghosts, particles) zoom with the arena
 *   endCard(on)            the logo and "PLAY FREE" — the trailer's only text
 *                          besides the game's own (English, not game copy)
 *   the sound log          every `playSound` the game makes ON camera, with its
 *                          VIDEO time (window.__videoSound, src/use/useSound.ts):
 *                          the recorder captures no audio, so the mixer lays the
 *                          game's own sounds under the picture from this log
 *
 * Page time runs ahead of video time by every off-camera pre-roll; the log
 * subtracts it, and drops sounds made while off camera.
 */
import * as g from './_drive.mjs'

const CSS = `
html.vtr .rival, html.vtr .lg-tip, html.vtr .lsn-root, html.vtr .bv-top,
html.vtr .trait-chips, html.vtr .relic-strip, html.vtr .run-end__panel { display: none !important; }
html.vtr:not(.vtr-recap) .recap { opacity: 0 !important; pointer-events: none !important; }
html.vtr:not(.vtr-runend) .run-end, html.vtr:not(.vtr-runend) .run-end-modal { opacity: 0 !important; }
#vtr-flash {
  position: fixed; inset: 0; z-index: 2147483645; pointer-events: none;
  background: #fff; opacity: 0;
}
#vtr-flash.go { animation: vtr-flash 280ms ease-out both; }
@keyframes vtr-flash { 0% { opacity: 0.7; } 100% { opacity: 0; } }
#vtr-end {
  position: fixed; inset: 0; z-index: 2147483646; pointer-events: none;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1.5vmin;
  background: radial-gradient(ellipse at 50% 45%, rgba(22, 30, 52, 0.86), rgba(5, 8, 16, 0.97));
  opacity: 0; transition: opacity 420ms ease;
}
#vtr-end.on { opacity: 1; }
#vtr-end img {
  width: min(58vmin, 48vw); height: auto;
  filter: drop-shadow(0 1.2vmin 2.4vmin rgba(0, 0, 0, 0.6));
  transform: scale(0.82); transition: transform 700ms cubic-bezier(0.2, 1.5, 0.4, 1);
}
#vtr-end.on img { transform: scale(1); }
#vtr-end span {
  font-family: 'Angry', 'Arial Black', sans-serif; font-size: min(10vmin, 8vw); line-height: 1;
  letter-spacing: 0.04em; text-transform: uppercase; white-space: nowrap;
  color: #fff4d6;
  text-shadow: 0 0.5vmin 0 #6a2e04, 0 0 0.35vmin #6a2e04, 0 0 0.35vmin #6a2e04, 0 0 0.35vmin #6a2e04,
    0 0 3vmin rgba(255, 190, 80, 0.75);
  opacity: 0; transform: translateY(2vmin); transition: opacity 360ms ease 260ms, transform 500ms cubic-bezier(0.2, 1.4, 0.4, 1) 260ms;
}
#vtr-end.on span { opacity: 1; transform: none; }
#vtr-fade {
  position: fixed; inset: 0; z-index: 2147483647; pointer-events: none;
  background: #000; opacity: 0; transition: opacity var(--fade-ms, 1200ms) ease-in;
}
#vtr-fade.on { opacity: 1; }
`

/** Install the overlay, the trailer API (`window.__tr`) and the sound log. Call in setup(). */
export const install = async (ctx) => {
  await ctx.evaluate(([css, logo]) => {
    if (window.__tr) return
    const root = document.documentElement
    root.classList.add('vtr')
    const st = document.createElement('style')
    st.textContent = css
    document.head.appendChild(st)
    const flash = document.createElement('div')
    flash.id = 'vtr-flash'
    const end = document.createElement('div')
    end.id = 'vtr-end'
    const img = document.createElement('img')
    img.src = logo
    const cta = document.createElement('span')
    cta.textContent = 'Play free'
    end.append(img, cta)
    const fade = document.createElement('div')
    fade.id = 'vtr-fade'
    // Outside <body>: the camera zooms the body, never the trailer's own layers.
    root.append(flash, end, fade)
    const body = document.body
    const sounds = []
    let t0 = null
    let offset = 0
    let offcam = false
    window.__videoSound = (name, ratio, pitch) => {
      if (t0 === null || offcam) return
      sounds.push({ t: Math.round(performance.now() - t0 - offset), name, ratio, pitch })
    }
    window.__tr = {
      /** Video time starts now (call at the top of record()). */
      arm() { t0 = performance.now(); offset = 0; sounds.length = 0 },
      offcam(on) { offcam = on },
      addOffset(ms) { offset += ms },
      sounds: () => sounds.slice(),
      ui(cls, on) { root.classList.toggle(cls, on) },
      flash() { flash.className = ''; void flash.offsetWidth; flash.className = 'go' },
      cam(z, fx, fy, ms = 0, ease = 'cubic-bezier(0.25, 0.6, 0.3, 1)') {
        body.style.transformOrigin = `${fx}% ${fy}%`
        body.style.transition = ms > 0 ? `transform ${ms}ms ${ease}` : 'none'
        body.style.transform = z === 1 ? '' : `scale(${z})`
      },
      end(on) { end.className = on ? 'on' : '' },
      fade(on, ms = 1200) { fade.style.setProperty('--fade-ms', `${ms}ms`); fade.className = on ? 'on' : '' }
    }
  }, [CSS, new URL('/images/logo/logo_512x512.png', ctx.page.url()).href])
  await ctx.evaluate(() => document.fonts.load('40px Angry').then(() => document.fonts.ready).then(() => true))
  await ctx.evaluate(() => new Promise((done) => {
    const img = document.querySelector('#vtr-end img')
    if (img.complete) done(true)
    else img.onload = img.onerror = () => done(true)
  }))
}

/** Shot clock in absolute VIDEO ms from the frame counter (no drift off the bar grid). */
export const timeline = (ctx) => {
  const now = () => (ctx.frame() * 1000) / ctx.format.fps
  return {
    now,
    async until(ms) {
      const left = Math.min(ms, ctx.durationMs) - now()
      if (left > 0) await ctx.wait(left)
      return now() < ctx.durationMs
    }
  }
}

/**
 * Advance the page clock by `ms` WITHOUT capturing — the off-camera half of a cut.
 * It steps at the take's own frame interval: the fight sim's result depends on
 * the step sequence, so an off-camera stretch must step exactly as capture does.
 */
export const preroll = (ctx, ms) => ctx.evaluate(async ([ms, dt]) => {
  window.__tr.offcam(true)
  const n = Math.max(1, Math.round(ms / dt))
  for (let i = 0; i < n; i++) {
    window.__vclock.step(dt)
    await Promise.resolve()
  }
  window.__tr.addOffset(n * dt)
  window.__tr.offcam(false)
}, [ms, 1000 / ctx.fps])

export const camera = (ctx, z, fx, fy, ms = 0) => ctx.evaluate(([z, fx, fy, ms]) => window.__tr.cam(z, fx, fy, ms), [z, fx, fy, ms])
/** A camera move that starts on the NEXT frame, so a cut's instant set and its slow push can be issued together. */
export const push = (ctx, z, fx, fy, ms) => ctx.evaluate(([z, fx, fy, ms]) => {
  setTimeout(() => window.__tr.cam(z, fx, fy, ms), 0)
}, [z, fx, fy, ms])
export const flash = (ctx) => ctx.evaluate(() => window.__tr.flash())
export const ui = (ctx, cls, on) => ctx.evaluate(([c, o]) => window.__tr.ui(c, o), [cls, on])
export const endCard = (ctx, on) => ctx.evaluate((o) => window.__tr.end(o), on)
export const fade = (ctx, on, ms) => ctx.evaluate(([on, ms]) => window.__tr.fade(on, ms), [on, ms])

/** Off camera: run the staged fight to its verdict. Returns { outcome, ms (page ms from FIGHT), t (sim), player }. */
const runOut = (ctx, capMs = 45_000) => ctx.evaluate(async ([capMs, dt]) => {
  window.__tr.offcam(true)
  let n = 0
  let b = window.__video.battle()
  while (n * dt < capMs && !(b && b.over)) {
    window.__vclock.step(dt)
    await Promise.resolve()
    n++
    b = window.__video.battle()
  }
  window.__tr.addOffset(n * dt)
  return { outcome: b?.outcome ?? null, ms: Math.round(n * dt), t: b?.t ?? null, player: b?.player ?? [] }
}, [capMs, 1000 / ctx.fps])

/** Stage a board and (optionally) start its fight, all off camera, from a fixed seed. */
const stageAndFight = async (ctx, id, plan, opponent, settleMs, salt) => {
  await ctx.evaluate(() => { window.__tr.offcam(true); window.__video.closeRecap() })
  await ctx.evaluate((s) => window.__vseed?.reseed(7 + s), salt * 97 + 11)
  await ctx.evaluate((p) => window.__video.stage(p), plan)
  await preroll(ctx, settleMs)
  if (!opponent) return true
  await ctx.evaluate(() => window.__tr.offcam(true))
  const ok = await ctx.evaluate((o) => window.__video.fight(o), opponent)
  if (!ok) ctx.log.warn(`cut ${id}: FIGHT refused`)
  return ok
}

/**
 * A CUT. `shot` = { plan, opponent? } from _trailer-plans.mjs.
 *   settleMs   off-camera time after staging: the arena walks the last fight's
 *              line back and the shop finishes its entrance (FIGHT any sooner
 *              and the walk-back drops the new fight)
 *   fightMs    off-camera time after FIGHT: the shot opens this far into the fight
 */
export const cut = async (ctx, T, id, shot, opts = {}) => {
  const { settleMs = 1800, fightMs: fightMsIn = 0, prerollUntil = null, rehearse = null, cam = [1, 50, 50], pushTo = null, pushMs = 0, salt = 0, flashCut = true, recap = false, runEnd = false } = opts
  let fightMs = fightMsIn
  let opponent = shot.opponent
  // REHEARSE (a fight whose verdict IS the shot): play it out off camera at
  // the take's own step for each power in turn, keep the first that gives the
  // wanted outcome, then stage it again and pre-roll so the verdict lands
  // `verdictAt` ms into the shot. Same seed + same steps = the same fight.
  if (rehearse && opponent) {
    let pick = null
    for (const power of rehearse.powers) {
      const o = { ...opponent, power }
      await stageAndFight(ctx, id, shot.plan, o, settleMs, salt)
      const r = await runOut(ctx)
      ctx.log.info(`cut ${id}: rehearsal power ${power} → ${r.outcome} at sim ${r.t}s (${r.ms} ms) · P ${r.player.join(' ')}`)
      if (r.outcome !== rehearse.want) continue
      // `closest`: of every power that gives the outcome, keep the one that
      // leaves the line the least health (a win on the last hit).
      const left = r.player.reduce((sum, u) => sum + Number(String(u).split('@')[1]?.replace('%', '') ?? 0), 0)
      if (!pick || left < pick.left) pick = { o, r, left }
      if (!rehearse.closest) break
    }
    if (pick) ctx.log.info(`cut ${id}: rehearsal picked power ${pick.o.power} (line left ${pick.left}%)`)
    if (!pick) ctx.log.warn(`cut ${id}: no rehearsal gave a ${rehearse.want}`)
    else {
      opponent = pick.o
      fightMs = Math.max(0, pick.r.ms - rehearse.verdictAt)
    }
  }
  await ui(ctx, 'vtr-recap', recap)
  await ui(ctx, 'vtr-runend', runEnd)
  await stageAndFight(ctx, id, shot.plan, opponent, settleMs, salt)
  if (opponent) {
    if (fightMs > 0) await preroll(ctx, fightMs)
    if (prerollUntil) {
      const spent = await ctx.evaluate(async ({ enemiesAtMost, hpAtMost, simAtLeast, capMs, dt }) => {
        window.__tr.offcam(true)
        let n = 0
        const done = () => {
          const b = window.__video.battle()
          if (!b || b.over) return true
        if (simAtLeast !== undefined) return b.t >= simAtLeast
          const alive = b.enemy.map((e) => Number(String(e).split('@')[1]?.replace('%', '') ?? 100))
          return alive.length <= enemiesAtMost && Math.max(...alive) <= hpAtMost
        }
        while (n * dt < capMs && !done()) {
          window.__vclock.step(dt)
          await Promise.resolve()
          n++
        }
        window.__tr.addOffset(n * dt)
        window.__tr.offcam(false)
        return Math.round(n * dt)
      }, { ...prerollUntil, dt: 1000 / ctx.fps })
      ctx.log.info(`cut ${id}: pre-rolled ${spent} ms to the moment`)
    }
  }
  await ctx.evaluate(() => window.__tr.offcam(false))
  await camera(ctx, ...cam, 0)
  if (pushTo) await push(ctx, ...pushTo, pushMs)
  if (flashCut) await flash(ctx)
  const b = await ctx.evaluate(() => window.__video.battle())
  const s = await g.snapshot(ctx)
  ctx.log.info(`cut ${id} @${(T.now() / 1000).toFixed(2)}s: ${s.phase}` +
    (b && shot.opponent ? ` · sim ${b.t}s · P ${b.player.length} · E ${b.enemy.join(' ')}` : ` · bench ${s.bench.map((u) => u ?? '-').join(' ')}`))
}

/** Log the fight's state now (authoring aid). */
export const logFight = async (ctx, label) => {
  const b = await ctx.evaluate(() => window.__video.battle())
  if (b) ctx.log.info(`${label}: sim ${b.t}s · over ${b.over} ${b.outcome ?? ''} · P ${b.player.join(' ')} · E ${b.enemy.join(' ')}`)
}
