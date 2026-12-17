#!/usr/bin/env node
/**
 * Poki playtest-recording probe: runs POKI'S OWN recorder (the PokiSDK core, `?playtest=2`) on a local build and saves the frames
 * its video encoder is fed, so a black or incomplete recording is caught here instead of in ten real playtest videos.
 *
 *   node tools/poki-recorder/probe.mjs [--dist dist] [--profile desktop|phone|all] [--secs 30] [--out <dir>] [--no-play]
 *
 * How it works. The SDK loads its recorder as a blob Worker that composites the source canvas(es) it picked (or that the game
 * named with `PokiSDK.playtestSetCanvas`) plus an optional HTML-capture bitmap into an OffscreenCanvas, encodes that with
 * WebCodecs and streams it to wss://playtest-recorder.poki.io. This probe swaps the worker for the same source with
 *   - a fake WebSocket (nothing leaves the machine; it opens immediately and swallows every packet),
 *   - a no-op VideoEncoder (no codec dependency in headless Chrome),
 *   - and a snapshot loop that posts the worker's composited canvas back as a PNG every `SNAP_MS`.
 * That canvas is exactly what Poki encodes. Each snapshot is scored against a screenshot of the page taken at the same moment
 * (mean absolute difference on a 64 px-wide thumbnail, plus the share of near-black pixels), and the probe FAILS when the
 * recording does not look like the screen.
 *
 * Exit code 0 = every profile's recording matches the screen; 1 = at least one does not (or the recorder never started).
 */
import { chromium } from 'playwright-core'
import http from 'node:http'
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import os, { tmpdir } from 'node:os'
import { join, resolve, extname, normalize } from 'node:path'

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : d }
const flag = (k) => process.argv.includes(`--${k}`)
const DIST = resolve(arg('dist', 'dist'))
const SECS = +arg('secs', 30)
/** How long a run may be stretched while it still waits for the DOM layer (a slow or busy machine). */
const MAX_SECS = Math.max(SECS, +arg('max-secs', 150))
const OUT = resolve(arg('out', join(tmpdir(), `poki-rec-probe-${Date.now()}`)))
const PLAY = !flag('no-play')
/** full = the real recorder; nohtml = the recorder without its DOM snapshots; none = no recorder (fps baseline) */
const MODE = arg('mode', 'full')
/** --stage <flags>: comma list of GolfScene ui flags held on after 10 s (feverBanner, bossWarn, bossWon, spoils, levels, options, breach, achToast) so Poki's
 *  DOM snapshot films the real banners and modals, not only the table. 'rating' shows the star card. Needs the production build's component instance. */
const STAGE = arg('stage', '')
/** --url http://host:port : probe an already running server (a dev server, which --stage needs: production builds hide the component state) */
const URL_ARG = arg('url', '')
/** --cpu N: throttle the main thread N x (a weak playtester PC is 3-6 x slower than a dev machine) */
const CPU = +arg('cpu', 1)
const SNAP_MS = 2500
/** Since 2026-12-17 the game paints its own DOM into the recording canvas (src/utils/recPainter.ts) and asks the SDK for no
 *  html-to-image snapshots: a frame without the SDK's DOM layer is correct. `--expect-html-layer` restores the old check. */
const EXPECT_HTML = flag('expect-html-layer')
/** Worst 12 px cell a recorded frame may differ from the screen by (0..1). The DOM layer is up to ~2 s older than the canvas
 *  layer, so moving pieces differ a little; a layer covering the playfield, or a black hole, differs by far more. */
const WORST_CELL = +arg('worst-cell', 0.3)
const PROFILES = {
  desktop: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.25, isMobile: false, hasTouch: false },
  phone: {
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
  }
}
const which = arg('profile', 'all')
const profiles = which === 'all' ? Object.keys(PROFILES) : [which]

// ── the recorder-worker patch ────────────────────────────────────────────────
const WORKER_PRELUDE = `
self.WebSocket = class { constructor () { this.OPEN = 1; this.CLOSED = 3; this.readyState = 0; this.l = {}; setTimeout(() => { this.readyState = 1; (this.l.open || []).forEach(f => f({})) }, 10) }
  addEventListener (t, f) { (this.l[t] = this.l[t] || []).push(f) } removeEventListener () {} send () { self.__sent = (self.__sent || 0) + 1 } close () { this.readyState = 3 } };
self.VideoEncoder = class { static async isConfigSupported (c) { return { supported: true, config: c } } constructor () {} configure () {} encode () { self.__encoded = (self.__encoded || 0) + 1 } async flush () {} close () {} };
`
const WORKER_POSTLUDE = `
;drawClick = function () {}; setInterval(() => { showMouseCursor = false }, 50); // the recorder's own pointer overlay: not the game, and not on a screenshot
setInterval(async () => { try { if (!canvas || !started) return; const b = await canvas.convertToBlob({ type: 'image/png' });
  postMessage({ type: '__probeSnap', at: Date.now(), w: canvas.width, h: canvas.height, html: !!htmlBitmap, htmlSize: htmlBitmap ? htmlBitmap.width + 'x' + htmlBitmap.height : '', served: htmlSequence, sources: latestFrames.filter(Boolean).length, encoded: self.__encoded || 0, png: await b.arrayBuffer() })
} catch (e) { postMessage({ type: '__probeErr', e: String(e) }) } }, ${SNAP_MS});
`
const INIT = `(() => {
  window.__poki_no_ads = true // the SDK's no-ads mode: init() resolves at once and, with ?playtest=2&game_id, starts the recorder
  const R = window.__probe = { snaps: [], errs: [], sources: [], workerPatched: false, ft: [] }
  // the game's own frame rate while it is being recorded (the SDK's DOM snapshots run on the main thread)
  const tick = (t) => { R.ft.push(t); if (R.ft.length > 20000) R.ft.splice(0, 10000); requestAnimationFrame(tick) }
  requestAnimationFrame(tick)
  R.lt = []
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) R.lt.push([e.startTime, e.duration]) }).observe({ type: 'longtask', buffered: true }) } catch {}
  R.fps = (fromMs = 10000) => {
    const f = R.ft.filter((t) => t > fromMs)
    if (f.length < 2) return { avg: 0, worstMs: 0, over100ms: 0 }
    let worst = 0, over = 0
    for (let i = 1; i < f.length; i++) { const d = f[i] - f[i - 1]; worst = Math.max(worst, d); if (d > 100) over++ }
    const span = (f[f.length - 1] - f[0]) / 1000
    const lt = R.lt.filter(([s]) => s > fromMs).reduce((a, [, d]) => a + d, 0)
    return { avg: +((f.length - 1) / span).toFixed(1), worstMs: Math.round(worst), over100ms: over, longTaskMsPerSec: Math.round(lt / span) }
  }
  const OW = window.Worker
  function W (url, opts) {
    try {
      if (String(url).startsWith('blob:')) {
        const x = new XMLHttpRequest(); x.open('GET', url, false); x.send()
        const src = x.responseText
        if (src.includes('playtest-recorder.poki.io')) {
          R.workerPatched = true
          const u = URL.createObjectURL(new Blob([${JSON.stringify(WORKER_PRELUDE)} + src + ${JSON.stringify(WORKER_POSTLUDE)}], { type: 'text/javascript' }))
          const w = new OW(u, opts)
          w.addEventListener('message', (e) => { const d = e.data; if (d && d.type === '__probeSnap') R.snaps.push(d); else if (d && d.type === '__probeErr') R.errs.push(d.e) })
          return w
        }
      }
    } catch (e) { R.errs.push('worker patch: ' + e) }
    return new OW(url, opts)
  }
  W.prototype = OW.prototype
  window.Worker = W
  if (${JSON.stringify(MODE)} === 'nohtml') {
    // the SDK object is replaced when the core loads: neuter the DOM-snapshot call on every PokiSDK that is installed
    // (patched on every read: the loader shim assigns its methods only after the object is installed)
    let cur
    const noop = () => {}
    Object.defineProperty(window, 'PokiSDK', { configurable: true, get: () => { try { if (cur && cur.playtestCaptureHtmlOnce !== noop) cur.playtestCaptureHtmlOnce = noop } catch {} return cur }, set: (v) => { cur = v } })
  }
  const cs = HTMLCanvasElement.prototype.captureStream
  HTMLCanvasElement.prototype.captureStream = function (...a) {
    const r = this.getBoundingClientRect()
    R.sources.push({ cls: this.className, id: this.id, w: this.width, h: this.height, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] })
    return cs.apply(this, a)
  }
})()`

// ── static server for the build (random port; the title is checked so a stale server can't answer for us) ───────
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' }
const serve = () => new Promise((ok) => {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0])
    if (p.endsWith('/')) p += 'index.html'
    const f = normalize(join(DIST, p))
    if (!f.startsWith(DIST) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'content-type': TYPES[extname(f).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' })
    createReadStream(f).pipe(res)
  })
  srv.listen(0, '127.0.0.1', () => ok(srv))
})

/** In-page: score a recorder frame against a page screenshot (both PNG bytes) on 64 px-wide thumbnails. */
const SCORE = async ([recB64, shotB64]) => {
  const bm = async (b64) => createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
  const rec = await bm(recB64), shot = await bm(shotB64)
  const W = 96, H = Math.max(8, Math.round(96 * shot.height / shot.width))
  const px = (b) => { const c = new OffscreenCanvas(W, H), g = c.getContext('2d'); g.drawImage(b, 0, 0, W, H); return g.getImageData(0, 0, W, H).data }
  const a = px(rec), s = px(shot)
  // also per cell of a 12 px grid: a whole-frame mean forgives a covered playfield on a dark page, the worst cell does not
  const C = 12, cols = Math.ceil(W / C), rows = Math.ceil(H / C), cell = new Float64Array(cols * rows), cellN = new Float64Array(cols * rows)
  let diff = 0, dark = 0, shotDark = 0
  for (let i = 0; i < a.length; i += 4) {
    const d = (Math.abs(a[i] - s[i]) + Math.abs(a[i + 1] - s[i + 1]) + Math.abs(a[i + 2] - s[i + 2])) / 3
    diff += d
    const p = i / 4, k = Math.floor((p / W) / C) * cols + Math.floor((p % W) / C)
    cell[k] += d; cellN[k]++
    if (a[i] + a[i + 1] + a[i + 2] < 24) dark++
    if (s[i] + s[i + 1] + s[i + 2] < 24) shotDark++
  }
  const n = a.length / 4
  let worst = 0
  for (let k = 0; k < cell.length; k++) if (cellN[k]) worst = Math.max(worst, cell[k] / cellN[k] / 255)
  return { diff: +(diff / n / 255).toFixed(3), worstCell: +worst.toFixed(3), dark: +(dark / n).toFixed(3), shotDark: +(shotDark / n).toFixed(3) }
}

const run = async (name, srv) => {
  const prof = PROFILES[name]
  const dir = join(OUT, name); mkdirSync(dir, { recursive: true })
  const userDataDir = mkdtempSync(join(tmpdir(), 'poki-rec-'))
  const ctx = await chromium.launchPersistentContext(userDataDir, {
    executablePath: CHROME, headless: true, ...prof,
    // --gpu: the machine's real GPU (fps numbers like a player's); default: SwiftShader, which runs on any CI box
    args: ['--autoplay-policy=no-user-gesture-required', ...(flag('gpu') ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-gl=angle', '--enable-unsafe-swiftshader'])]
  })
  const result = { profile: name, ok: false, frames: [], sources: [], notes: [] }
  try {
    const page = ctx.pages()[0] || await ctx.newPage()
    await page.addInitScript(INIT)
    if (CPU > 1) { const t = await ctx.newCDPSession(page); await t.send('Emulation.setCPUThrottlingRate', { rate: CPU }) }
    const navAt = Date.now()
    page.on('console', (m) => { const t = m.text(); if (/PLAYTEST/i.test(t)) result.notes.push(`[${((Date.now() - navAt) / 1000).toFixed(1)}s] ${t.slice(0, 200)}`) })
    const port = srv ? srv.address().port : 0
    await page.goto(`${URL_ARG || `http://127.0.0.1:${port}`}/${MODE === 'none' ? '' : '?playtest=2&game_id=probe&game_version_id=probe'}`, { waitUntil: 'load' })
    const title = await page.title()
    if (!/Merge Legions/i.test(title)) throw new Error(`served page is "${title}", not this game`)
    if (STAGE) {
      await page.waitForTimeout(URL_ARG ? 25000 : 10000)
      await page.evaluate((flags) => {
        const vm = document.querySelector('.legion-scene')?.__vueParentComponent
        const st = vm && vm.setupState
        if (!st) { window.__stageErr = 'no setupState'; return }
        setInterval(() => {
          for (const f of flags.split(',')) {
            if (f === 'rating') { st.rating.live = true; st.rating.on = true; st.rating.stars = 2; st.rating.ms = 45000; st.rating.points = 20; continue }
            if (f === 'achToast') { st.ui.achToast = 'merge1'; continue }
            st.ui[f] = true
          }
        }, 200)
      }, STAGE)
      const se = await page.evaluate(() => window.__stageErr || '')
      if (se) result.notes.push('stage: ' + se)
    }
    const t0 = Date.now()
    const W = prof.viewport.width, H = prof.viewport.height
    const tap = async (x, y) => { if (prof.hasTouch) await page.touchscreen.tap(x, y); else { await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(60); await page.mouse.up() } }
    const drag = async (x1, y1, x2, y2) => { await page.mouse.move(x1, y1); await page.mouse.down(); for (let i = 1; i <= 14; i++) { await page.mouse.move(x1 + (x2 - x1) * i / 14, y1 + (y2 - y1) * i / 14); await page.waitForTimeout(16) } await page.waitForTimeout(250); await page.mouse.up() }
    let seen = 0
    // --cpuprofile: a V8 profile of the main thread from 12 s on, summarised by self time (where a snapshot's cost goes)
    const cdp = flag('cpuprofile') ? await ctx.newCDPSession(page) : null
    let profiling = false
    // On a starved machine SECS of wall-clock can end before the SDK has delivered a single DOM snapshot (one frame, no layer: a FAIL that
    // says nothing about the build). So the recording runs on, up to MAX_SECS, until its last TAIL frames carry the layer. The verdict is
    // unchanged: a build whose layer never arrives still fails, only later.
    const settledLayer = () => !EXPECT_HTML || MODE !== 'full' || CPU > 1 || (result.frames.length >= 2 && result.frames.slice(-2).every((f) => f.htmlLayer))
    const elapsed = () => Date.now() - t0
    while (elapsed() < SECS * 1000 || (!settledLayer() && elapsed() < MAX_SECS * 1000)) {
      if (cdp && !profiling && Date.now() - t0 > 12000) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); profiling = true }
      if (PLAY && Date.now() - t0 > 6000) {
        await tap(W / 2, H * 0.55)
        await drag(W / 2, H * 0.72, W / 2 + (Math.random() - 0.5) * 60, H * 0.9)
      }
      await page.waitForTimeout(400)
      if (MODE === 'none') { // same screenshot load as a recorded run, so the fps numbers compare
        if (Date.now() - (run.lastShot || 0) > SNAP_MS) { run.lastShot = Date.now(); await page.screenshot({ type: 'png' }) }
        continue
      }
      const snaps = await page.evaluate(() => window.__probe.snaps.length)
      if (snaps > seen) {
        // the newest recorder frame and the screen right now
        const shot = (await page.screenshot({ type: 'png' })).toString('base64')
        const rec = await page.evaluate(async () => {
          const s = window.__probe.snaps[window.__probe.snaps.length - 1]
          const u8 = new Uint8Array(s.png); let bin = ''; for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000))
          return { b64: btoa(bin), w: s.w, h: s.h, html: s.html, htmlSize: s.htmlSize, sources: s.sources, encoded: s.encoded }
        })
        seen = snaps
        const score = await page.evaluate(SCORE, [rec.b64, shot])
        const i = result.frames.length
        writeFileSync(join(dir, `rec-${String(i).padStart(2, '0')}.png`), Buffer.from(rec.b64, 'base64'))
        writeFileSync(join(dir, `screen-${String(i).padStart(2, '0')}.png`), Buffer.from(shot, 'base64'))
        result.frames.push({ t: +((Date.now() - t0) / 1000).toFixed(1), video: `${rec.w}x${rec.h}`, htmlLayer: rec.html, htmlSize: rec.htmlSize, canvasSources: rec.sources, ...score })
      }
    }
    if (profiling) {
      const { profile } = await cdp.send('Profiler.stop')
      writeFileSync(join(dir, 'main.cpuprofile'), JSON.stringify(profile))
      const dt = new Map()
      for (let i = 0; i < profile.samples.length; i++) dt.set(profile.samples[i], (dt.get(profile.samples[i]) || 0) + (profile.timeDeltas[i] || 0))
      const self = new Map()
      for (const n of profile.nodes) {
        const cf = n.callFrame, key = `${cf.functionName || '(anon)'}  ${(cf.url || '').split('/').pop().slice(0, 40)}:${cf.lineNumber}:${cf.columnNumber}`
        self.set(key, (self.get(key) || 0) + (dt.get(n.id) || 0))
      }
      const total = [...self.values()].reduce((a, b) => a + b, 0)
      result.cpu = [...self].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, us]) => `${(us / 1000).toFixed(0).padStart(6)} ms  ${(100 * us / total).toFixed(1).padStart(5)}%  ${k}`)
    }
    if (flag('trace')) { // per second: rAF frames and long-task ms (where the main thread was busy, from page load)
      const tr = await page.evaluate(() => { const P = window.__probe, o = []; for (let s = 0; s < 40; s++) o.push([s, P.ft.filter((t) => t >= s * 1000 && t < (s + 1) * 1000).length, Math.round(P.lt.filter(([t]) => t >= s * 1000 && t < (s + 1) * 1000).reduce((a, [, d]) => a + d, 0))]); return o })
      console.log(['  second: frames / long-task ms', ...tr.map(([s, f, l]) => `    ${String(s).padStart(2)}s  ${String(f).padStart(3)} fr  ${String(l).padStart(5)} ms`)].join('\n'))
    }
    const probe = await page.evaluate(() => ({ patched: window.__probe.workerPatched, errs: window.__probe.errs, sources: window.__probe.sources }))
    result.sources = probe.sources
    result.calibMs = await page.evaluate(() => window.__pokiRecCalibMs ?? null)
    if (!probe.patched) result.notes.push('the recorder worker never started (no PLAYTEST worker was created)')
    if (probe.errs.length) result.notes.push(...probe.errs.map(e => 'worker: ' + e))
    // judged on the frames after the game is up (the first ~8 s are the loader)
    if (MODE === 'none') { result.fps = await page.evaluate(() => window.__probe.fps()); result.ok = true; return result }
    const judged = result.frames.filter(f => f.t > 10)
    // a black recording of this (dark-themed) game only differs from the screen by ~0.16, so the bar is the black share: a
    // recorded frame may not be more than 4 points blacker than the screen it records (the phone build missing its toolbar: +14)
    const blackish = (f) => f.dark > f.shotDark + 0.04
    const off = (f) => f.diff > 0.09 || f.worstCell > WORST_CELL
    // A black or blank recording fails outright. The DOM layer is a ~1 fps snapshot that costs 0.5-3 s to take, so at a SCREEN CHANGE (a story card closing,
    // the duel opening) the video lags the screen for about one snapshot: that is inherent in the SDK's recorder, not a defect. So the frames that differ
    // from the screen may be at most STALE_SHARE of the settled ones, and the last TAIL must match (the steady state is what a reviewer watches).
    // A scripted run changes screens every few seconds (story cards, the duel opening, round banners) and a snapshot costs up to ~3 s on this software-GL harness plus the
    // SDK's own 1 s tick, so with only 3-5 frames a single transition used to fail the run on one machine load and pass it on the next. Staleness is therefore judged only
    // from STALE_FROM s on (the hand-over from loader and story to the duel is settled), at most half of those frames may lag, and the last TAIL frames must match.
    // The black check still covers every judged frame: a black or layer-less recording fails however the timing falls.
    const STALE_SHARE = +arg('stale-share', 0.5)
    const STALE_FROM = +arg('stale-from', 15)
    const TAIL = +arg('tail', 2)
    const settled = judged.filter(f => f.t > STALE_FROM)
    const tail = judged.slice(-TAIL)
    const staleN = settled.filter(off).length
    const bad = [...judged.filter(blackish), ...tail.filter(off), ...(staleN > STALE_SHARE * settled.length ? settled.filter(off) : [])]
    if (staleN > 0 && !bad.length) result.notes.push(`${staleN} of ${settled.length} frame(s) lag the screen at a screen change (the DOM snapshot catching up)`)
    const fps = await page.evaluate(() => {
      const P = window.__probe, f = P.fps(), s = P.snaps
      // DOM snapshots the SDK delivered between the first worker frame after 10 s and the last one, and the main-thread
      // long-task time in that same window (worker stamps are epoch ms; long tasks are page time)
      const base = s.find((x) => x.at - performance.timeOrigin >= 10000), last = s[s.length - 1]
      if (!base || last === base) return f
      const a = base.at - performance.timeOrigin, b = last.at - performance.timeOrigin
      const lt = P.lt.filter(([st]) => st >= a && st <= b).reduce((m, [, d]) => m + d, 0)
      const n = (last.served || 0) - (base.served || 0)
      return { ...f, snapshots: n, msPerSnapshot: n > 0 ? Math.round(lt / n) : 0 }
    })
    result.fps = fps
    // the DOM (HUD, toolbar, modals) reaches the video only as the SDK's HTML-capture layer: it must be there once the game runs
    // The FIRST snapshot is a series of 1-3 s main-thread tasks that all queue behind the game's own start-up on this software-GL harness, so it lands anywhere
    // between ~8 s and ~28 s (a phone's 3x layer: sooner). Frames before it are warm-up, however late; what must hold is that the layer DOES arrive (the last frames
    // carry it) and, once it has, never disappears.
    const firstHtml = judged.findIndex(f => f.htmlLayer)
    const noHtml = !EXPECT_HTML || MODE === 'nohtml' || CPU > 1 ? [] : [...new Set([...(firstHtml < 0 ? judged.filter(f => f.t > 15) : judged.slice(firstHtml).filter(f => !f.htmlLayer)), ...tail.filter(f => !f.htmlLayer)])]
    if (noHtml.length) result.notes.push(`${noHtml.length} frame(s) without the DOM layer once it was due (HUD/toolbar missing from the video)`)
    else if (firstHtml > 0) result.notes.push(`the DOM layer arrived with the ${firstHtml + 1}. frame (t=${judged[firstHtml].t} s): warm-up, not judged`)
    result.ok = probe.patched && judged.length > 0 && bad.length === 0 && noHtml.length === 0
    if (!judged.length) result.notes.push('no recorder frame after 10 s')
  } catch (e) {
    result.notes.push('probe error: ' + (e && e.message || e))
  } finally {
    await ctx.close().catch(() => {})
    try { rmSync(userDataDir, { recursive: true, force: true }) } catch { /* locked profile files: harmless */ }
  }
  return result
}

/** Share of the machine's CPU that was busy over `ms` (0..1), from the OS counters. */
const cpuBusy = async (ms = 1000) => {
  const read = () => os.cpus().reduce((a, c) => { const t = Object.values(c.times).reduce((x, y) => x + y, 0); return [a[0] + t, a[1] + c.times.idle] }, [0, 0])
  const [t0, i0] = read()
  await new Promise((r) => setTimeout(r, ms))
  const [t1, i1] = read()
  return t1 > t0 ? 1 - (i1 - i0) / (t1 - t0) : 0
}
/**
 * The probe measures the SDK's recorder on a software-GL Chrome, so it is only as good as the CPU it gets: next to a dev server, a second browser or an encode
 * the game falls to 2 fps and each DOM snapshot to 8 s, and the layer check then fails on the machine, not the build. So before every run wait (up to
 * SETTLE_MAX s) until the machine has been quiet for three samples in a row.
 */
const SETTLE_MAX = +arg('settle-max', 120)
const settle = async (what) => {
  const t0 = Date.now()
  let calm = 0, said = false
  while (calm < 3 && Date.now() - t0 < SETTLE_MAX * 1000) {
    const busy = await cpuBusy(1000)
    calm = busy < 0.35 ? calm + 1 : 0
    if (calm < 3 && !said && Date.now() - t0 > 2500) { said = true; console.log(`(${what}: the machine is busy (${Math.round(busy * 100)} % CPU), waiting for it to settle before recording)`) }
  }
}
/** A run the machine starved: the game under 8 fps, or a DOM snapshot over 5 s (alone: ~20-28 fps and 1-2 s). Its verdict says nothing about the build. */
const starved = (r) => !!r.fps && (r.fps.avg < 8 || r.fps.msPerSnapshot > 5000)
const TRIES = +arg('tries', 3)

const main = async () => {
  if (!URL_ARG && !existsSync(join(DIST, 'index.html'))) { console.error(`no build at ${DIST} (run: vite build --mode poki --base=./)`); process.exit(2) }
  mkdirSync(OUT, { recursive: true })
  const srv = URL_ARG ? null : await serve()
  const results = []
  try {
    for (const p of profiles) {
      let r
      for (let k = 1; k <= TRIES; k++) {
        await settle(p)
        r = await run(p, srv)
        if (r.ok) break
        // the SDK's support check gives its probe worker 1 s; on a loaded machine that times out ("not supported in this browser")
        const why = r.notes.some(n => /not supported in this browser/.test(n)) ? 'recorder support check timed out' : starved(r) ? `the machine starved the game (${r.fps.avg} fps, ${r.fps.msPerSnapshot} ms per DOM snapshot)` : ''
        if (!why || k === TRIES) break
        console.log(`(${p}: ${why}, trying again ${k + 1}/${TRIES})`)
      }
      if (!r.ok && starved(r)) r.notes.push(`the machine starved this run (${r.fps.avg} fps, ${r.fps.msPerSnapshot} ms per DOM snapshot, still after ${TRIES} tries): close the dev servers and browsers and run it again`)
      results.push(r)
    }
  } finally { srv?.close() }
  writeFileSync(join(OUT, 'report.json'), JSON.stringify(results, null, 2))
  for (const r of results) {
    console.log(`\n${r.ok ? 'PASS' : 'FAIL'}  ${r.profile}  — recorder canvas sources: ${r.sources.map(s => `${s.cls || s.id || 'canvas'} ${s.rect.slice(2).join('x')}`).join(', ') || 'none (HTML capture only)'}`)
    for (const f of r.frames) console.log(`  t=${String(f.t).padStart(5)}s  video ${f.video}  html-layer ${f.htmlLayer ? f.htmlSize : 'no '}  diff ${f.diff}  worst cell ${f.worstCell}  black ${f.dark} (screen ${f.shotDark})`)
    if (r.calibMs != null) console.log(`  snapshot calibration: ${r.calibMs.toFixed(1)} ms`)
    if (r.fps) console.log(`  game while recorded: ${r.fps.avg} fps, worst frame ${r.fps.worstMs} ms, ${r.fps.over100ms} frames over 100 ms, long tasks ${r.fps.longTaskMsPerSec} ms/s${r.fps.snapshots ? `, ${r.fps.snapshots} DOM snapshots ≈ ${r.fps.msPerSnapshot} ms each` : ''}`)
    for (const n of r.notes.filter(n => !n.includes('playtestCaptureHtmlOnce(')).slice(0, 12)) console.log('  · ' + n)
    if (r.cpu) { console.log('  main-thread self time (top 25):'); for (const l of r.cpu) console.log('    ' + l) }
  }
  console.log(`\nframes + report: ${OUT}`)
  process.exit(results.every(r => r.ok) ? 0 : 1)
}
main()
