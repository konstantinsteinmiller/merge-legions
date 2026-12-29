/**
 * ─── THE CINEMATIC TRAILER (roadmap #X1) ────────────────────────────────────
 *
 * Brief (from the roadmap): 60–90 s, MP4 H.264, 1920×1080 and a 1080×1920 cut.
 * Real game footage only, recorded through `window.__video`; no HUD (hearts,
 * coins, wins, meta buttons, tips); the arena, the bench and the shop cards may
 * be in frame where a merge is the shot. Story, rising: draft → merge ladder
 * rank 1 → 5 → the five family traits → relics → a close fight with another
 * player's legion won on the last hit, a heart lost on another → the six boss
 * rounds, ending on a boss going down → the tenth win and the crown. An emphatic
 * English narrator (ElevenLabs, `trailer-voice.mjs`), the game's own theme
 * under it, the logo and "Play free" at the end only.
 *
 * 34 bars of legions-theme (104 BPM) = 78.46 s. The bar → shot table and the
 * narration live in `_trailer-script.mjs`; every board in `_trailer-plans.mjs`
 * (fight timings measured with `calib.mjs`).
 *
 * Every cut stages its board OFF camera and rolls the page clock to the moment
 * (`_trailer.mjs` `cut`), so each shot opens mid-action. The game's own sounds
 * made on camera are logged with their video time into trailer/work/<stem>.cues.json
 * for the mixer (`cinematic-trailer.mjs`).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as g from './_drive.mjs'
import * as K from './_trailer.mjs'
import { PLANS } from './_trailer-plans.mjs'
import { SHOTS, ms, DURATION_MS } from './_trailer-script.mjs'

const WORK = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'trailer', 'work')

/** Start bar of a shot. */
const at = (id) => SHOTS.find((s) => s[2] === id)[0]
const end = (id) => SHOTS.find((s) => s[2] === id)[1]

/**
 * Camera framings per orientation, as [zoom, originX %, originY %]. Landscape
 * lays the arena on the left and the bench + shop on the right; portrait stacks
 * the arena over the bench + shop.
 */
const FRAMES = {
  landscape: {
    arena: [1.06, 58, 55],
    battle: [1.06, 60, 55],
    boss: [1.04, 78, 55],
    board: [1.12, 85, 30],
    finale: [1, 50, 50],
    wide: [1, 50, 50]
  },
  portrait: {
    arena: [1.2, 50, 38],
    battle: [1.2, 50, 38],
    boss: [1.2, 66, 38],
    board: [1.08, 45, 72],
    finale: [1.2, 80, 38],
    wide: [1, 50, 50]
  }
}

export default {
  id: 'trailer',
  label: 'Cinematic trailer',

  async setup(ctx) {
    await g.boot(ctx)
    await g.stage(ctx, PLANS.hook.plan)
    await K.install(ctx)
  },

  async record(ctx) {
    const T = K.timeline(ctx)
    const vp = ctx.page.viewportSize()
    const F = FRAMES[vp.width >= vp.height ? 'landscape' : 'portrait']
    const cues = []
    const cutBoom = (gainDb = -4) => cues.push({ t: Math.round(T.now()), name: '@boom', gainDb })
    const sfx = (name, offsetMs = 0, gainDb = 0) => cues.push({ t: Math.round(T.now() + offsetMs), name, gainDb })
    const shot = async (id, opts) => {
      await T.until(ms(at(id)))
      await K.cut(ctx, T, id, PLANS[id], opts)
    }
    const drag = (from, to, msDrag = 650) => g.drag(ctx, from, to, msDrag)

    await g.release(ctx)
    await ctx.evaluate(() => window.__tr.arm())

    // ── 0–2 HOOK: the Fire Dragon's breath over a full line ──
    await K.cut(ctx, T, 'hook', PLANS.hook, { fightMs: 1300, cam: F.battle, pushTo: [1.22, ...F.battle.slice(1)], pushMs: ms(2), flashCut: false })
    sfx('boss-incoming', 0, -2)
    await T.until(ms(0.9))
    ctx.beat('poster')

    // ── 2–4 DRAFT: three cards off the shop ──
    await shot('draft', { settleMs: 1400, cam: F.board })
    cutBoom(-6)
    await drag('shop-0', 'bench-0', 600)
    await T.until(ms(at('draft') + 0.5))
    await drag('shop-1', 'bench-1', 600)
    await T.until(ms(at('draft') + 1.0))
    await drag('shop-2', 'bench-2', 600)

    // ── 4–10 MERGE LADDER: two of a kind fuse, rank 1 → 5 ──
    for (const id of ['merge1', 'merge2', 'merge3', 'merge4']) {
      await shot(id, { settleMs: 1400, cam: F.board, pushTo: [F.board[0] + 0.08, F.board[1], F.board[2]], pushMs: ms(1.5) })
      cutBoom(-7)
      await T.until(ms(at(id)) + 120)
      await drag('shop-0', 'bench-1', 700)
    }

    // ── 10–15 TRAITS: a line of one family lights up its power ──
    // Each fight runs ~850 ms of FIGHT stamp before its clock starts; the sim then runs at 2×.
    const traits = { traitEmber: 1050, traitFrost: 1750, traitSky: 1150, traitVoid: 1150, traitCurio: 1250 }
    for (const [id, fightMs] of Object.entries(traits)) {
      await shot(id, { fightMs, cam: F.arena, pushTo: [F.arena[0] + 0.08, F.arena[1], F.arena[2]], pushMs: ms(1) })
      cutBoom(-5)
    }

    // ── 15–18 RELICS: meteor, war cry, revive guard ──
    await shot('relicMeteor', { fightMs: 2450, cam: F.arena })
    cutBoom(-5)
    await shot('relicWarcry', { fightMs: 700, cam: F.arena })
    cutBoom(-5)
    await shot('relicRevive', { fightMs: 1450, cam: F.arena })
    cutBoom(-5)

    // ── 18–20.5 THE CLOSE ONE: another player's legion, won on the last hit ──
    // Rehearsed off camera: the strongest opponent the line still beats, the
    // last hit landing ~1.4 s before the cut.
    await T.until(ms(at('pvp')))
    await K.cut(ctx, T, 'pvp', PLANS.pvp, { cam: F.battle, rehearse: { want: 'win', closest: true, powers: [1.0, 0.99, 0.98, 0.975, 0.97, 0.965, 0.96, 0.955, 0.95, 0.94, 0.93, 0.92, 0.9, 0.88, 0.86, 0.84, 0.82, 0.8, 0.77, 0.74, 0.7], verdictAt: ms(end('pvp') - at('pvp')) - 1400 } })
    cutBoom(-3)
    await ctx.stepUntil(() => window.__video.battle()?.over === true, { timeoutMs: ms(end('pvp') - at('pvp')) - 300, label: 'pvp verdict' })
    await K.logFight(ctx, 'pvp end')

    // ── 20.5–22 …and a heart lost on another ──
    await shot('loss', { cam: F.wide, recap: true, rehearse: { want: 'loss', powers: [1.0, 1.4], verdictAt: 450 } })
    cutBoom(-5)
    await T.until(ms(at('loss')) + 700)
    await K.logFight(ctx, 'loss +0.7 s')

    // ── 22–26 BOSS MONTAGE: half a bar each, the Silver Dragon winding up ──
    const bosses = { bossSlime: 1950, bossOrc: 3150, bossDragon: 2800, bossTroll: 2350, bossWorm: 4250, bossSilver: 2050 }
    for (const [id, fightMs] of Object.entries(bosses)) {
      await shot(id, { fightMs, cam: F.boss, pushTo: id === 'bossSilver' ? [1.22, F.boss[1], F.boss[2]] : null, pushMs: ms(1.5) })
      cutBoom(id === 'bossSilver' ? -2 : -4)
    }

    // ── 26–30 FINALE: a boss goes down ──
    await shot('finale', { cam: F.finale, rehearse: { want: 'win', powers: [1.0, 0.9, 0.8], verdictAt: ms(3) } })
    cutBoom(-1)
    const killed = await ctx.stepUntil(() => window.__video.battle()?.over === true, { timeoutMs: ms(end('finale') - at('finale')) - 200, label: 'finale kill' })
    await K.logFight(ctx, `finale ${killed ? 'kill' : 'NO KILL'} @${(T.now() / 1000).toFixed(2)}s`)
    if (killed) { await K.flash(ctx); cutBoom(0) }

    // ── 30–32.5 THE TENTH WIN AND THE CROWN ──
    // A quick win, the recap held a beat, then the run ends crowned (RunEndModal's moment).
    await shot('crown', { cam: F.wide, recap: true, runEnd: true, rehearse: { want: 'win', powers: [0.5], verdictAt: 150 } })
    cutBoom(-4)
    // The recap mounts ~2.5 s after the verdict (the game's own pacing); closing
    // it ends the run. A flash covers the one frame of shop between the two.
    await ctx.stepUntil(() => !!document.querySelector('.recap.is-open, .run-end'), { timeoutMs: 4500, label: 'crown recap' })
    if (await ctx.evaluate(() => !document.querySelector('.run-end'))) {
      await ctx.wait(450)
      await K.flash(ctx)
      sfx('crown-fanfare', 0, -3)
      await g.closeRecap(ctx)
    }
    const crowned = await ctx.stepUntil(() => !!document.querySelector('.run-end.is-crowned'), { timeoutMs: 1500, label: 'crowned' })
    ctx.log.info(`crown: run end ${crowned ? 'crowned on screen' : 'NOT on screen'} @${(T.now() / 1000).toFixed(2)}s`)

    // ── 32.5–34 END CARD: the logo and "PLAY FREE" ──
    await T.until(ms(at('end')))
    await K.endCard(ctx, true)
    sfx('vs-whoosh', -120, -4)
    await T.until(ms(33.72))
    await K.fade(ctx, true, 600)
    await T.until(DURATION_MS)

    // The game's own sounds, made on camera, with their video time.
    const sounds = await ctx.evaluate(() => window.__tr.sounds())
    mkdirSync(WORK, { recursive: true })
    const file = join(WORK, `${ctx.variant.stem}.cues.json`)
    writeFileSync(file, JSON.stringify({ durationMs: DURATION_MS, cues, sounds }, null, 1))
    ctx.log.info(`cues: ${cues.length} trailer + ${sounds.length} game sounds → ${file}`)
  }
}
