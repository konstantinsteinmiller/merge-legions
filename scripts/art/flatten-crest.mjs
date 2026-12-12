// The painted window frame (`modal.webp`, kit3 sheet `rune-kit-modal`) has a
// crest notch at its top centre. As a 9-slice border-image that crest sits in
// the stretched top edge and smears into a wide wedge, so the frame the kit
// uses gets a FLAT top edge: the crest columns are replaced by a plain stretch
// of the same edge. The painted original is kept as `modal-crest.webp`, never
// lost.  Run after every re-cut of the sheet:
//
//   node scripts/art/flatten-crest.mjs
import { readFileSync, writeFileSync, existsSync, copyFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const { chromium } = createRequire(join(ROOT, 'package.json'))('playwright-core')
const dir = join(ROOT, 'public', 'images', 'legion', 'ui')
const src = join(dir, 'modal.webp')
const keep = join(dir, 'modal-crest.webp')
// Re-cut since the last run? (the crest keeper is older than the frame)
if (!existsSync(keep) || readFileSync(src).length !== readFileSync(keep).length) copyFileSync(src, keep)

const b64 = readFileSync(keep).toString('base64')
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
const out = await page.evaluate(async (b64) => {
  const img = new Image()
  img.src = `data:image/webp;base64,${b64}`
  await img.decode()
  const W = img.naturalWidth, H = img.naturalHeight
  const c = new OffscreenCanvas(W, H)
  const g = c.getContext('2d')
  g.drawImage(img, 0, 0)
  // Find the crest: the columns whose topmost opaque pixel sits well above
  // the frame's own top edge (the edge is measured at 25 % of the width).
  const d = g.getImageData(0, 0, W, H).data
  const top = (x) => { for (let y = 0; y < H; y++) if (d[(y * W + x) * 4 + 3] > 140) return y; return H }
  const edge = top(Math.round(W * 0.25))
  let x0 = -1, x1 = -1
  for (let x = Math.round(W * 0.3); x < W * 0.7; x++) if (top(x) < edge - 3) { if (x0 < 0) x0 = x; x1 = x }
  if (x0 < 0) return { skipped: true }
  // The crest also reaches DOWN into the panel: patch the full rim depth.
  const pad = Math.round(W * 0.02)
  x0 -= pad; x1 += pad
  const depth = Math.round(H * 0.2)
  const plainX = Math.round(W * 0.2)
  g.clearRect(x0, 0, x1 - x0 + 1, depth)
  for (let x = x0; x <= x1; x++) g.drawImage(c, plainX, 0, 1, depth, x, 0, 1, depth)
  const blob = await c.convertToBlob({ type: 'image/webp', quality: 0.9 })
  const buf = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (let k = 0; k < buf.length; k += 0x8000) bin += String.fromCharCode(...buf.subarray(k, k + 0x8000))
  return { b64: btoa(bin), x0, x1, edge }
}, b64)
await browser.close()
if (out.skipped) { console.log('no crest found — modal.webp left as it is'); process.exit(0) }
writeFileSync(src, Buffer.from(out.b64, 'base64'))
console.log(`✓ modal.webp: crest columns ${out.x0}–${out.x1} flattened (edge at y=${out.edge}); original kept as modal-crest.webp`)
