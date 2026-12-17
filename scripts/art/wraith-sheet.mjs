/**
 * Pack the painted rival-wraith frames (reports/smash-b/kit23-wraith.mjs, cut to art-sheets/painted/wraith/frame-N.webp)
 * into ONE horizontal sprite sheet the shop's "unknown rival" stand-ins step through:
 * public/images/legion/ui/rival-wraith.webp.
 *
 * Every frame is placed so its HOOD (the top opaque rows, centred) lands on the same spot of its cell, so the figure
 * stays put while its smoke swirls; one scale for all frames (painted at one size). Cell height = the tallest frame,
 * sized for the stand-in's largest draw on a phone at 3x (~130 css px tall). Prints the cell size.
 *
 *   node scripts/art/wraith-sheet.mjs
 *
 * Node has no image codec here, so (like cut-magenta) the work runs in Chrome.
 */
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const FRAMES = [1, 2, 3].map((n) => join(ROOT, 'art-sheets/painted/wraith', `frame-${n}.webp`))
/** Cell height in the sheet: ≥ the stand-in's tallest draw in device px (≈ 130 css × 3). */
const CELL_H = 400
const OUT = join(ROOT, 'public/images/legion/ui/rival-wraith.webp')
const { chromium } = createRequire(join(ROOT, 'package.json'))('playwright-core')

const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] })
const page = await browser.newPage()
await page.setContent('<html><body></body></html>')
const srcs = FRAMES.map((f) => 'data:image/webp;base64,' + readFileSync(f).toString('base64'))

const res = await page.evaluate(async ({ srcs, cellH }) => {
  const imgs = await Promise.all(srcs.map(async (s) => { const i = new Image(); i.src = s; await i.decode(); return i }))
  const info = imgs.map((img) => {
    const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight)
    const x = c.getContext('2d')
    x.drawImage(img, 0, 0)
    const d = x.getImageData(0, 0, c.width, c.height).data
    const op = (i, y) => d[(y * c.width + i) * 4 + 3] > 160
    let top = -1
    for (let y = 0; y < c.height && top < 0; y++) for (let i = 0; i < c.width; i++) if (op(i, y)) { top = y; break }
    // the hood's centre: mean x of the opaque pixels in the top 60 rows
    let s = 0, n = 0
    for (let y = top; y < top + 60; y++) for (let i = 0; i < c.width; i++) if (op(i, y)) { s += i; n++ }
    return { cx: s / Math.max(1, n), top, w: c.width, h: c.height }
  })
  const PAD = 6
  const half = Math.ceil(Math.max(...info.map((t) => Math.max(t.cx, t.w - t.cx)))) + PAD
  const rawH = Math.ceil(Math.max(...info.map((t) => t.h - t.top))) + PAD
  const k0 = cellH / rawH
  const cw = Math.round(half * 2 * k0)
  const ch = cellH
  const sheet = new OffscreenCanvas(cw * imgs.length, ch)
  const sx = sheet.getContext('2d')
  sx.imageSmoothingQuality = 'high'
  imgs.forEach((img, k) => {
    const t = info[k]
    sx.drawImage(img, k * cw + (half - t.cx) * k0, (PAD / 2 - t.top) * k0, img.naturalWidth * k0, img.naturalHeight * k0)
  })
  const blob = await sheet.convertToBlob({ type: 'image/webp', quality: 0.9 })
  const buf = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i])
  return { b64: btoa(bin), cw, ch, frames: imgs.length }
}, { srcs, cellH: CELL_H })

writeFileSync(OUT, Buffer.from(res.b64, 'base64'))
console.log(`✓ ${OUT}  ${res.frames} frames of ${res.cw}×${res.ch} (aspect ${(res.cw / res.ch).toFixed(3)})`)
await browser.close()
