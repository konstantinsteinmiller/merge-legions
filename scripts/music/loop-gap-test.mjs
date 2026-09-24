#!/usr/bin/env node
// Measure the loop seam as a BROWSER plays it (headless system Chrome, CDP).
//
// For each playback path the page starts the track 1.5 s before its end, taps
// the output with an AudioWorklet recorder and records ~3.5 s across the loop
// point. The recording is then aligned (normalised cross-correlation) against
// the file's last and first 4096 samples, decoded by the same context:
//
//     gap = pos(first 4096) − (pos(last 4096) + 4096)      [samples]
//
// 0 = sample-accurate loop; > 0 = the browser inserted that much audio
// (silence) at the seam; < 0 = it skipped samples.
//
// Paths:  html  — <audio loop> through a MediaElementAudioSourceNode
//         webaudio — AudioBufferSourceNode.loop on a buffer decoded at the
//                    file's own 44.1 kHz by an OfflineAudioContext
// each at context rates 44 100 and 48 000 Hz.
//
//   node loop-gap-test.mjs [path/to/file.ogg]
//
// Uses its own Chrome on a private --user-data-dir and a random port (never the
// MCP browser profile), and checks the served page title before trusting it.

import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const FILE = process.argv[2] || join(HERE, '..', '..', 'public', 'audio', 'music', 'legions-theme.ogg')
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const TITLE = 'legions-loop-gap-test'

const PAGE = `<!doctype html><title>${TITLE}</title><script>
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const REC = 'class R extends AudioWorkletProcessor{constructor(){super();this.on=false;this.port.onmessage=(e)=>{this.on=e.data}}process(i){if(this.on&&i[0]&&i[0][0])this.port.postMessage(i[0][0].slice(0));return true}}registerProcessor("rec",R)'
function locate (rec, seg) {
  // best normalised correlation of seg inside rec
  const n = seg.length; let segE = 0; for (let i = 0; i < n; i++) segE += seg[i] * seg[i]
  let best = -2; let pos = -1
  for (let p = 0; p + n <= rec.length; p++) {
    let d = 0; let e = 0
    for (let i = 0; i < n; i += 2) { const v = rec[p + i]; d += v * seg[i]; e += v * v }
    const c = d / Math.sqrt(e * segE / 2 + 1e-12)
    if (c > best) { best = c; pos = p }
  }
  // refine at full resolution around pos
  let b2 = -2; let p2 = pos
  for (let p = Math.max(0, pos - 4); p <= Math.min(rec.length - n, pos + 4); p++) {
    let d = 0; let e = 0
    for (let i = 0; i < n; i++) { const v = rec[p + i]; d += v * seg[i]; e += v * v }
    const c = d / Math.sqrt(e * segE + 1e-12)
    if (c > b2) { b2 = c; p2 = p }
  }
  return { pos: p2, corr: b2 }
}
async function run (mode, rate) {
  const ctx = new AudioContext({ sampleRate: rate })
  await ctx.resume()
  const ab = await (await fetch('track.ogg')).arrayBuffer()
  const ref = await ctx.decodeAudioData(ab.slice(0)) // at the context rate, for alignment
  await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([REC], { type: 'application/javascript' })))
  const rec = new AudioWorkletNode(ctx, 'rec', { numberOfInputs: 1, numberOfOutputs: 1 })
  const sink = ctx.createGain(); sink.gain.value = 0; rec.connect(sink).connect(ctx.destination)
  const chunks = []; rec.port.onmessage = (e) => chunks.push(e.data)
  let stop
  if (mode === 'html') {
    const el = new Audio(); el.src = 'track.ogg'; el.loop = true; el.preload = 'auto'
    await new Promise((r) => { el.addEventListener('canplaythrough', r, { once: true }); el.load() })
    ctx.createMediaElementSource(el).connect(rec)
    el.currentTime = Math.max(0, el.duration - 1.5)
    await new Promise((r) => el.addEventListener('seeked', r, { once: true }))
    rec.port.postMessage(true)
    await el.play()
    stop = () => el.pause()
  } else {
    const off = new OfflineAudioContext(2, 1, 44100)
    const buf = await off.decodeAudioData(ab.slice(0))
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(rec)
    rec.port.postMessage(true)
    src.start(0, buf.duration - 1.5)
    stop = () => src.stop()
  }
  await sleep(3600)
  rec.port.postMessage(false); stop()
  await sleep(100)
  const total = chunks.reduce((a, c) => a + c.length, 0)
  const r = new Float32Array(total); let o = 0; for (const c of chunks) { r.set(c, o); o += c.length }
  const ch = ref.getChannelData(0); const W = 4096
  const endSeg = ch.slice(ch.length - W); const startSeg = ch.slice(0, W)
  const a = locate(r, endSeg); const b = locate(r, startSeg)
  const res = { mode, rate, ctxRate: ctx.sampleRate, state: ctx.state, recorded: total, refLength: ch.length,
    endAt: a.pos, endCorr: +a.corr.toFixed(4), startAt: b.pos, startCorr: +b.corr.toFixed(4), gapSamples: b.pos - (a.pos + W) }
  res.gapMs = +(res.gapSamples / rate * 1000).toFixed(2)
  await ctx.close()
  return res
}
window.runAll = async () => {
  const out = []
  for (const [m, r] of [['html', 44100], ['html', 48000], ['webaudio', 44100], ['webaudio', 48000]]) {
    try { out.push(await run(m, r)) } catch (e) { out.push({ mode: m, rate: r, error: String(e) }) }
  }
  return JSON.stringify(out)
}
</script>`

const ogg = readFileSync(FILE)
const server = createServer((req, res) => {
  if (req.url === '/' || req.url.startsWith('/?')) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGE) }
  if (req.url.startsWith('/track.ogg')) {
    // Honour Range requests like a real static host — media elements use them.
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '')
    if (range) {
      const s = Number(range[1]); const e = range[2] ? Number(range[2]) : ogg.length - 1
      res.writeHead(206, { 'content-type': 'audio/ogg', 'accept-ranges': 'bytes', 'content-range': `bytes ${s}-${e}/${ogg.length}`, 'content-length': e - s + 1 })
      return res.end(ogg.subarray(s, e + 1))
    }
    res.writeHead(200, { 'content-type': 'audio/ogg', 'accept-ranges': 'bytes', 'content-length': ogg.length })
    return res.end(ogg)
  }
  res.writeHead(404); res.end()
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const port = server.address().port
const page = await (await fetch(`http://127.0.0.1:${port}/`)).text()
if (!page.includes(`<title>${TITLE}</title>`)) throw new Error('served page is not ours — port collision?')

const profile = mkdtempSync(join(tmpdir(), 'legions-loopgap-'))
const dbgPort = 20000 + Math.floor(Math.random() * 20000)
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${dbgPort}`, `--user-data-dir=${profile}`,
  '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' })
const cleanup = () => { try { chrome.kill() } catch {} server.close(); setTimeout(() => { try { rmSync(profile, { recursive: true, force: true }) } catch {} }, 500) }

try {
  let targets
  for (let i = 0; i < 50; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json(); if (targets.some((t) => t.type === 'page')) break } catch {}
    await new Promise((r) => setTimeout(r, 200))
  }
  const target = targets.find((t) => t.type === 'page')
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((r) => ws.addEventListener('open', r, { once: true }))
  let id = 0; const pending = new Map()
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) } })
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
  await send('Page.enable')
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/` })
  await new Promise((r) => setTimeout(r, 1500))
  const t = await send('Runtime.evaluate', { expression: 'document.title', returnByValue: true })
  if (t.result.result.value !== TITLE) throw new Error(`unexpected page title ${t.result.result.value}`)
  const r = await send('Runtime.evaluate', { expression: 'runAll()', awaitPromise: true, returnByValue: true, timeout: 120000 })
  if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails))
  const results = JSON.parse(r.result.result.value)
  console.table(results)
  ws.close()
} finally {
  cleanup()
}
