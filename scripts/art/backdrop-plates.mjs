#!/usr/bin/env node
/**
 * Render the block-in PLATES for the backdrops painted from words.
 *
 *   node --import ./scripts/art/ts-resolve.mjs scripts/art/backdrop-plates.mjs
 *   node --import ./scripts/art/ts-resolve.mjs scripts/art/backdrop-plates.mjs legion-arena-ember
 *
 * For every drawable in `src/game/artSheet.ts` that carries a `backdrop`
 * brief (the `legion-*` backgrounds), writes:
 *
 *   art-sheets/<id>.png       the plate — attached to Gemini LAST, it fixes the
 *                             canvas shape (the return follows the attached
 *                             image's aspect, not the words) and the light/dark
 *                             plan; it is the drawable's reference, so the
 *                             slicer's receipt and PAINT-STATUS revision it
 *   art-sheets/<id>-key.png   the same plate with the zones the game covers
 *                             (UI, units, crops) drawn and labelled — the
 *                             operator's check sheet, never sent to the model
 *
 * The SVG comes from the manifest (`plateSvg`, pure string work); this only
 * rasterises it, in a private headless Chrome on its own profile and port —
 * the same dependency-free route the slicer uses.
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = join(ROOT, 'art-sheets')
const only = process.argv.slice(2).filter((a) => !a.startsWith('-'))

const manifest = await import(pathToFileURL(join(ROOT, 'src', 'game', 'artSheet.ts')).href)
const jobs = manifest.ART_DRAWABLES
  .filter((d) => d.backdrop && (!only.length || only.includes(d.id)))
  .flatMap((d) => {
    const { w, h } = manifest.referenceSize(d)
    return [
      { file: manifest.referenceFile(d), svg: manifest.plateSvg(d, false), w, h },
      { file: `${d.id}-key.png`, svg: manifest.plateSvg(d, true), w, h }
    ]
  })
if (!jobs.length) {
  console.error(only.length ? `no backdrop drawable named ${only.join(', ')}` : 'no backdrop drawables in the manifest')
  process.exit(1)
}

const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium'
].find((p) => existsSync(p))
if (!CHROME) { console.error('No Chrome found.'); process.exit(1) }

const PORT = 9500 + Math.floor(Math.random() * 400)
const PROFILE = mkdtempSync(join(tmpdir(), 'ml-plates-'))
const chrome = spawn(CHROME, [
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${PROFILE}`,
  '--headless=new',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-extensions',
  'about:blank'
], { stdio: 'ignore' })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ws = null
let seq = 0
const pending = new Map()
const send = (method, params = {}) => new Promise((res, rej) => {
  const id = ++seq
  pending.set(id, { res, rej })
  ws.send(JSON.stringify({ id, method, params }))
})
const shutdown = (code) => {
  try { ws?.close() } catch {}
  try { chrome.kill() } catch {}
  setTimeout(() => {
    try { rmSync(PROFILE, { recursive: true, force: true }) } catch {}
    process.exit(code)
  }, 400)
}

try {
  let page = null
  for (let i = 0; i < 60 && !page; i++) {
    try {
      page = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page')
    } catch {}
    if (!page) await sleep(250)
  }
  if (!page) throw new Error('Chrome did not expose a debugging target')
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true })
    ws.addEventListener('error', () => rej(new Error('could not attach to Chrome')), { once: true })
  })
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data))
    const p = msg.id && pending.get(msg.id)
    if (!p) return
    pending.delete(msg.id)
    if (msg.error) p.rej(new Error(msg.error.message))
    else p.res(msg.result)
  })

  mkdirSync(OUT, { recursive: true })
  for (const job of jobs) {
    const b64 = Buffer.from(job.svg, 'utf-8').toString('base64')
    const r = await send('Runtime.evaluate', {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async () => {
        const img = new Image();
        img.src = 'data:image/svg+xml;base64,${b64}';
        await img.decode();
        const c = document.createElement('canvas');
        c.width = ${job.w}; c.height = ${job.h};
        c.getContext('2d').drawImage(img, 0, 0, ${job.w}, ${job.h});
        return c.toDataURL('image/png');
      })()`
    })
    if (r.exceptionDetails) throw new Error(`${job.file}: ${r.exceptionDetails.exception?.description ?? 'render failed'}`)
    const png = Buffer.from(String(r.result.value).replace(/^data:image\/png;base64,/, ''), 'base64')
    writeFileSync(join(OUT, job.file), png)
    console.log(`  ✓ art-sheets/${job.file}  ${job.w}x${job.h}  ${(png.length / 1024).toFixed(0)} kB`)
  }
  console.log(`\n${jobs.length} files. Attach the plate LAST in Gemini; the -key.png is for you.`)
  shutdown(0)
} catch (e) {
  console.error(`✗ ${e.message}`)
  shutdown(1)
}
