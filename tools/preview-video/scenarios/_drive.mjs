/**
 * ─── Driving Merge Legions ─────────────────────────────────────────────────
 *
 * Everything game-specific the scenarios share, so each scenario reads as a
 * beat sheet. The game side is `window.__video` (src/dev/videoSeam.ts, DEV
 * only): stage / drag / tap / fight / closeRecap / state — see its header.
 *
 * Keys: shop cards `shop-0…`, bench `bench-0…7` (row by row, four to a row),
 * line `line-0…4` (0 = front), and `sell`. Units are `[family, rank]`.
 *
 * Files starting with `_` are helpers and are never loaded as scenarios.
 */

const FAMILIES = ['ember', 'frost', 'stone', 'tide', 'sky', 'wild', 'curio', 'void']
const FEATURES = ['speed', 'relics', 'reroll', 'sell', 'freeze', 'codex', 'league', 'achievements',
  'battlePass', 'dailyRewards', 'leaderboard', 'garrison', 'armory']
const LESSONS = ['buy', 'merge', 'deploy', 'fight', 'arrange', 'traitHint', 'traitHint4', 'rank', 'rankOffer',
  'rankBattle', 'armory', 'speed', 'meteor', 'relic', 'soulPact', 'reroll', 'sell', 'freeze', 'hearts',
  'crownPath', 'boss', 'benchFull',
  ...FAMILIES.flatMap((f) => [`traitOn-${f}`, `traitFx-${f}`])]

/** The save blob a scenario boots into: a veteran profile with every feature
 *  revealed and every lesson learned (nothing breathes, no tip pops), 2x battle
 *  speed. No run — the game starts its own, and `stage()` replaces it. */
export const saveFixture = (over = {}) => ({
  legion_profile: {
    v: 1, runsStarted: 6, runsFinished: 5, crowns: 1, trophies: 60, bestTrophies: 70, bestWins: 8,
    unlockedFamilies: ['ember', 'frost', 'stone', 'sky', 'void', 'curio'],
    unlockedRelics: ['meteor', 'heal', 'shieldCrest', 'warcry', 'reviveGuard', 'legionCall'],
    discovered: []
  },
  legion_reveals: { revealed: FEATURES, seen: FEATURES, firstDay: '2026-01-01' },
  legion_lessons: LESSONS,
  legion_speed: 2,
  ...over
})

const STATE_KEY = 'merge-legions_state'

/** Written into the page BEFORE any script runs, so the game boots into it. */
const seedSaveScript = (save) => `
  try {
    localStorage.clear()
    localStorage.setItem(${JSON.stringify(STATE_KEY)}, ${JSON.stringify(JSON.stringify(save))})
  } catch (e) {}
`

/** Real time: until every <img> on the page has decoded. */
const imagesSettled = async (ctx) => {
  await ctx.waitFor(() => [...document.images].every((i) => i.complete), undefined, { timeout: 20_000 })
  await ctx.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))))
  await ctx.evaluate(() => document.fonts.ready.then(() => true))
}

/**
 * Boot to the scene with the fixture save. Reuses the runner's URL and bounces
 * through about:blank so the init scripts run on a real navigation.
 */
export const boot = async (ctx, { save = saveFixture() } = {}) => {
  const url = ctx.page.url()
  await ctx.page.addInitScript(seedSaveScript(save))
  await ctx.page.goto('about:blank')
  await ctx.page.goto(url, { waitUntil: 'domcontentloaded' })
  await ctx.waitFor(() => !!window.__video && window.__video.ready(), undefined, { timeout: 60_000 })
  // Assert the boot, don't hope for it: a modal on frame 0 is a clip of the
  // wrong thing that every log line would call a success.
  const blockers = await ctx.evaluate(() => [
    ...document.querySelectorAll('[role="dialog"], .modal, .resume-banner')
  ].filter((el) => el.getBoundingClientRect().width > 0).map((el) => el.className || el.tagName))
  if (blockers.length) throw new Error(`boot: something is covering the scene: ${blockers.join(' | ')}`)
}

/**
 * Put the page's seeded Math.random back at a known point, so staging and the
 * release each start from a fixed point and two takes are the same fight.
 */
const reseed = (ctx, salt) =>
  ctx.evaluate(([base, s]) => window.__vseed?.reseed(base + s), [Number(ctx.config.seedRandom ?? 7), salt])

/**
 * Give every looping CSS animation a fixed phase by document order, and pause
 * it there. The recorder's clock adopts a paused animation's currentTime as it
 * arms and drives it from there, so the phases hold exactly.
 */
const pinAmbientAnimations = (ctx) => ctx.evaluate(() => {
  let i = 0
  for (const a of document.getAnimations()) {
    const timing = a.effect?.getTiming?.()
    if (!timing || timing.iterations !== Infinity) continue
    const period = typeof timing.duration === 'number' && timing.duration > 0 ? timing.duration : 1000
    a.currentTime = ((i++ * 211) % 997) / 997 * period + (Number(timing.delay) || 0)
    a.pause()
  }
  return i
})

/** Stage the run (shop phase), then let the art settle — REAL time. */
export const stage = async (ctx, plan) => {
  await reseed(ctx, 0)
  await ctx.evaluate((p) => window.__video.stage(p), plan)
  await imagesSettled(ctx)
  // One real beat so the staged scene has painted and every entrance
  // transition has finished before frame 0.
  await ctx.wait(900)
  await pinAmbientAnimations(ctx)
  const s = await snapshot(ctx)
  ctx.log.info(`staged round ${s.round} · gold ${s.gold} · bench ${s.bench.map((u) => u ?? '-').join(' ')} · ` +
    `line ${s.line.map((u) => u ?? '-').join(' ')}`)
  return s
}

/** Call at the very top of `record()`: the seeded RNG restarts at a fixed point. */
export const release = (ctx) => reseed(ctx, 1)

/** Fire a drag and return at once — it animates on the page's (virtual) rAF.
 *  Pace the beat with `wait`; never await the drag itself. */
export const drag = (ctx, from, to, ms = 650) =>
  ctx.evaluate(([f, t, m]) => window.__video.drag(f, t, m), [from, to, ms])

export const tap = (ctx, key) => ctx.evaluate((k) => window.__video.tap(k), key)

/** FIGHT against a scripted opponent (`OpponentPlan`, see the seam). */
export const fight = (ctx, opponent) => ctx.evaluate((o) => window.__video.fight(o), opponent)

export const closeRecap = (ctx) => ctx.evaluate(() => window.__video.closeRecap())

export const snapshot = (ctx) => ctx.evaluate(() => window.__video.state())

/** A one-line verdict for the log, so two takes can be compared by eye. */
export const logState = async (ctx, label) => {
  const s = await snapshot(ctx)
  ctx.log.info(`${label}: ${s.phase} · round ${s.round} · wins ${s.wins} · hearts ${s.lives} · gold ${s.gold} · ` +
    `bench ${s.bench.map((u) => u ?? '-').join(' ')} · line ${s.line.map((u) => u ?? '-').join(' ')}` +
    `${s.outcome ? ` · outcome ${s.outcome}` : ''}`)
  return s
}

/** Authoring aid: with PV_TRACE=1 in the environment, log the state every
 *  `everyMs` of video alongside the beats. */
export const trace = (ctx, everyMs = 1000) => {
  if (!process.env.PV_TRACE) return
  void (async () => {
    for (let t = everyMs; t < ctx.durationMs; t += everyMs) {
      await ctx.wait(everyMs)
      await logState(ctx, `t=${(t / 1000).toFixed(1)}s`)
    }
  })()
}

/**
 * Clamp every wait to what is left of the clip, so `--duration 6` ends cleanly
 * instead of scheduling beats past the last frame. Returns false once the clip
 * is spent — a beat list stops on it.
 */
export const budget = (ctx) => {
  let spent = 0
  const wait = async (ms) => {
    const take = Math.min(ms, Math.max(0, ctx.durationMs - spent))
    spent += take
    if (take > 0) await ctx.wait(take)
    return spent < ctx.durationMs
  }
  wait.at = () => spent
  return wait
}

/** Re-stage mid-recording (a jump to the next round's shop): instant, no waiting. */
export const stageNow = (ctx, plan) => ctx.evaluate((p) => window.__video.stage(p), plan)

/**
 * One round of a multi-round clip, on a round-relative timeline (ms from the
 * round's own start): stage → drags → FIGHT → the verdict → recap held → the
 * recap closes. Returns false once the clip is spent.
 *
 *   { plan, drags: [{ at, from, to, ms }], fightAt, opponent, verdictAt, endAt, label }
 */
export const playRound = async (ctx, wait, r) => {
  const t0 = wait.at()
  const at = (ms) => wait(Math.max(0, t0 + ms - wait.at()))
  if (r.plan) await stageNow(ctx, r.plan)
  for (const d of r.drags) {
    if (!(await at(d.at))) return false
    await drag(ctx, d.from, d.to, d.ms ?? 650)
    if (d.beat) ctx.beat(d.beat)
  }
  if (!(await at(r.fightAt))) return false
  await logState(ctx, `${r.label}: FIGHT`)
  await fight(ctx, r.opponent)
  // The verdict is the sim's, so wait for it (in video time) rather than
  // trusting a fixed second: a rebalance moves it, and a fixed cut then
  // re-stages the next round in the middle of a fight. `verdictAt` is the
  // latest second it may take; `hold` is how long the recap card stays up.
  if (!(await untilPhase(ctx, wait, 'recap', t0 + r.verdictAt))) return false
  await logState(ctx, `${r.label}: verdict`)
  if (r.beat) ctx.beat(r.beat)
  if (!(await wait(r.hold ?? 1600))) return false
  await closeRecap(ctx)
  return true
}

/** Step video time in 100 ms beats until the run reaches `phase`, or until the
 *  clip second `deadline` (absolute, ms). False once the clip is spent. */
export const untilPhase = async (ctx, wait, phase, deadline) => {
  while (wait.at() < deadline) {
    const s = await ctx.evaluate(() => window.__video.state().phase)
    if (s === phase) return true
    if (!(await wait(100))) return false
  }
  return true
}
