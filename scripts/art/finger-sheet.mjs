/**
 * Pack the painted finger-tap frames (reports/smash-b/kit18-finger.mjs, cut to
 * art-sheets/painted/finger/frame-N.webp) into ONE horizontal sprite sheet the
 * game steps through: public/images/legion/ui/tap-finger.webp.
 *
 * Every frame is placed so its WRIST CUFF (the top opaque rows, centred) lands
 * on the same spot of its cell — top centre — scaled to CELL_W, the cut-off
 * sleeve faded out at the top — so the hand stays put while the
 * finger cocks and straightens (aligned on the fingertip instead, the curled
 * cock-back frame dropped the whole wrist). One scale for all frames (they
 * were painted at one size). Prints where frame 1's fingertip sits: the
 * component anchors on it.
 *
 *   node scripts/art/finger-sheet.mjs
 *
 * Node has no image codec here, so (like cut-magenta) the work runs in Chrome.
 */
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
// Take 2 (rune-finger-tap-2): point, cocked, press — painted three to a row, each the image's
// full height (take 1's 2×2 hands were ~170 px wide: soft at phone 3×, blur-probe 0.128).
const FRAMES = ['b1', 'b2', 'b3'].map((n) => join(ROOT, 'art-sheets/painted/finger', `frame-${n}.webp`))
/** Cell width in the sheet: ≥ the hand's widest draw in device px (≈ 82 css × 3 on phones). */
const CELL_W = 300
/** The sleeve runs off the painting's top edge: fade the top of every cell out over this share. */
const FADE = 0.16
const OUT = join(ROOT, 'public/images/legion/ui/tap-finger.webp')
const { chromium } = createRequire(join(ROOT, 'package.json'))('playwright-core')

const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] })
const page = await browser.newPage()
await page.setContent('<html><body></body></html>')
const srcs = FRAMES.map((f) => 'data:image/webp;base64,' + readFileSync(f).toString('base64'))

const res = await page.evaluate(async ({ srcs, cellW, fade }) => {
  const imgs = await Promise.all(srcs.map(async (s) => { const i = new Image(); i.src = s; await i.decode(); return i }))
  const info = imgs.map((img) => {
    const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight)
    const x = c.getContext('2d')
    x.drawImage(img, 0, 0)
    const d = x.getImageData(0, 0, c.width, c.height).data
    const op = (i, y) => d[(y * c.width + i) * 4 + 3] > 160
    let top = -1
    for (let y = 0; y < c.height && top < 0; y++) for (let i = 0; i < c.width; i++) if (op(i, y)) { top = y; break }
    let low = -1
    for (let y = c.height - 1; y >= 0 && low < 0; y--) for (let i = 0; i < c.width; i++) if (op(i, y)) { low = y; break }
    // the cuff's centre: mean x of the opaque pixels in the top 24 rows; the tip's: the bottom 10
    const meanX = (y0, y1) => { let s = 0, n = 0; for (let y = y0; y <= y1; y++) for (let i = 0; i < c.width; i++) if (op(i, y)) { s += i; n++ } return s / Math.max(1, n) }
    return { cx: meanX(top, top + 24), top, tipX: meanX(low - 10, low), tipY: low, w: c.width, h: c.height }
  })
  const PAD = 6
  const half = Math.ceil(Math.max(...info.map((t) => Math.max(t.cx, t.w - t.cx)))) + PAD
  const rawH = Math.ceil(Math.max(...info.map((t) => t.h - t.top))) + PAD
  const k0 = cellW / (half * 2)
  const cw = cellW
  const ch = Math.round(rawH * k0)
  const sheet = new OffscreenCanvas(cw * imgs.length, ch)
  const sx = sheet.getContext('2d')
  sx.imageSmoothingQuality = 'high'
  const at = info.map((t) => ({ x: (half - t.cx) * k0, y: -t.top * k0 }))
  imgs.forEach((img, k) => sx.drawImage(img, k * cw + at[k].x, at[k].y, img.naturalWidth * k0, img.naturalHeight * k0))
  // fade the cut-off sleeve: alpha ramps from 0 at the top to 1 at FADE of the height
  sx.globalCompositeOperation = 'destination-in'
  const g = sx.createLinearGradient(0, 0, 0, ch * fade)
  g.addColorStop(0, 'rgba(0,0,0,0)')
  g.addColorStop(1, 'rgba(0,0,0,1)')
  sx.fillStyle = g
  sx.fillRect(0, 0, sheet.width, ch) // destination-in is unbounded: cover it all (opaque past the ramp)
  sx.globalCompositeOperation = 'source-over'
  const tips = info.map((t, k) => ({ x: t.tipX * k0 + at[k].x, y: Math.round(t.tipY * k0 + at[k].y), w: t.w, h: t.h }))
  const blob = await sheet.convertToBlob({ type: 'image/webp', quality: 0.9 })
  const buf = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i])
  return { b64: btoa(bin), cw, ch, frames: imgs.length, tips }
}, { srcs, cellW: CELL_W, fade: FADE })

writeFileSync(OUT, Buffer.from(res.b64, 'base64'))
console.log(`✓ tap-finger.webp  ${res.frames} × ${res.cw}×${res.ch}`)
for (const [i, t] of res.tips.entries()) console.log(`  cell ${i}: tip at (${t.x.toFixed(1)}, ${t.y}) = ${(100 * t.x / res.cw).toFixed(1)} % × ${(100 * t.y / res.ch).toFixed(1)} %`)
await browser.close()
