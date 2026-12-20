/**
 * Cut a painting made from a WRITTEN layout (no reference lattice) into its
 * elements: key the magenta ground to alpha, find the separate blobs, order
 * them in reading order and write each to `public/<target>.webp`.
 *
 *   node scripts/art/cut-magenta.mjs <jobs.mjs> [--only id,id] [--dry]
 *
 * A job's `cut` = { count, maxPx, targets[], square? }. The painting is the
 * newest `<outDir>/<id>.(png|jpg|webp)`. It REFUSES when it finds a different
 * number of elements than `count` (a merged pair or a stray blob would ship
 * the wrong picture under a name). A target that already exists is copied to
 * art-sheets/painted/replaced/ first — painted art is never dropped.
 * Targets named `*_NNNxNNN` are padded to that square, feet at the bottom;
 * so are targets matching a `cut.squareTo` pattern, to its size.
 * `cut.clearRects` paints bands magenta first (divider lines between cells).
 * `cut.keepEnclosed` keeps magenta-ish colour INSIDE a silhouette (a violet galaxy
 * in a crystal shell was keyed to holes): only ground reachable from the sheet's
 * edge — or near-pure magenta — goes transparent.
 * `cut.ground` ([r, g, b]): a return painted on an off-magenta ground (a dull
 * #CC33BB keyed to a 25 % film): pixels within ~70 of it become pure magenta first.
 *
 * Node has no image codec here (no sharp), so like the slicer it uses Chrome.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const { values: opt, positionals } = parseArgs({ allowPositionals: true, options: { only: { type: 'string' }, dry: { type: 'boolean' }, debug: { type: 'boolean' } } })
const mod = await import(pathToFileURL(resolve(ROOT, positionals[0])).href)
const only = opt.only ? new Set(opt.only.split(',')) : null
const paintedDir = resolve(ROOT, mod.outDir)
const { chromium } = createRequire(join(ROOT, 'package.json'))('playwright-core')

const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] })
const page = await browser.newPage()
await page.setContent('<html><body></body></html>')

let failed = 0
for (const job of mod.jobs) {
  if (!job.cut || (only && !only.has(job.id))) continue
  const file = existsSync(paintedDir) && readdirSync(paintedDir).find((f) => f.replace(/\.[^.]+$/, '') === job.id)
  if (!file) { console.log(`· ${job.id}: not painted yet`); continue }
  const bytes = readFileSync(join(paintedDir, file))
  const mime = file.endsWith('.png') ? 'image/png' : file.endsWith('.webp') ? 'image/webp' : 'image/jpeg'
  // `cut.squareTo` ([[regex, px], …]): targets the art manifest ships as
  // squares (a lattice the bench and the tests check) are padded to it too.
  const squareTo = (job.cut.squareTo ?? []).map(([re, px]) => [new RegExp(re), px])
  const squares = job.cut.targets.map((t) => {
    const m = t && /_(\d+)x(\d+)$/.exec(t)
    if (m) return +m[1]
    const hit = t && squareTo.find(([re]) => re.test(t))
    return hit ? hit[1] : 0
  })
  const res = await page.evaluate(async ({ src, count, maxPx, squares, dilate, dropText, joinRects, clearRects, keepEnclosed, ground }) => {
    const img = new Image()
    img.src = src
    await img.decode()
    const W = img.naturalWidth, H = img.naturalHeight
    const c = new OffscreenCanvas(W, H)
    const g = c.getContext('2d')
    g.drawImage(img, 0, 0)
    // `cut.clearRects` ([x0, y0, x1, y1] …): bands painted ground before keying —
    // divider lines a return drew between its cells.
    g.fillStyle = '#ff00ff'
    for (const [x0, y0, x1, y1] of clearRects) g.fillRect(x0, y0, x1 - x0, y1 - y0)
    const id = g.getImageData(0, 0, W, H)
    const d = id.data
    if (ground) {
      for (let i = 0; i < d.length; i += 4) {
        if (Math.hypot(d[i] - ground[0], d[i + 1] - ground[1], d[i + 2] - ground[2]) < 70) { d[i] = 255; d[i + 1] = 0; d[i + 2] = 255 }
      }
    }
    const orig = keepEnclosed ? new Uint8ClampedArray(d) : null
    // Key: distance from pure magenta; JPEG returns smear it, so a soft ramp.
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], gg = d[i + 1], b = d[i + 2]
      const dist = Math.hypot(255 - r, gg, 255 - b)
      let a = Math.max(0, Math.min(1, (dist - 70) / 90))
      // magenta-ish pixels (r and b both far above g) are ground or fringe
      const spill = Math.min(r, b) - gg
      if (spill > 90 && r > 150 && b > 150) a = Math.min(a, 0.25)
      if (spill > 0 && a < 1) {
        const k = spill * (1 - a)
        d[i] = Math.max(0, r - k); d[i + 2] = Math.max(0, b - k)
      }
      d[i + 3] = Math.round(a * 255)
    }
    if (orig) {
      // Flood the ground from the sheet's edge through keyed pixels; a keyed
      // pixel the flood never reaches is colour inside a silhouette — restore it
      // unless it is near-pure magenta (a real enclosed gap of ground).
      const out = new Uint8Array(W * H)
      const stack = []
      const low = (i) => d[i * 4 + 3] < 200
      for (let x = 0; x < W; x++) { stack.push(x, (H - 1) * W + x) }
      for (let y = 0; y < H; y++) { stack.push(y * W, y * W + W - 1) }
      while (stack.length) {
        const i = stack.pop()
        if (out[i] || !low(i)) continue
        out[i] = 1
        const x = i % W, y = (i - x) / W
        if (x > 0) stack.push(i - 1); if (x < W - 1) stack.push(i + 1)
        if (y > 0) stack.push(i - W); if (y < H - 1) stack.push(i + W)
      }
      // Judge each enclosed REGION as a whole, not pixel by pixel: a pocket of
      // ground shut in by wings and lightning arcs is mostly near-magenta with a
      // pink JPEG halo, and a per-pixel test restored that halo as opaque pink
      // (the sky line, 2026-12-13). A galaxy inside a shell is dark and
      // blue-heavy on average, far from the ground colour, and is restored.
      const seen = new Uint8Array(W * H)
      for (let s0 = 0; s0 < W * H; s0++) {
        if (out[s0] || seen[s0] || !low(s0)) continue
        const reg = [], st = [s0]; seen[s0] = 1
        let sum = 0
        while (st.length) {
          const i = st.pop(); reg.push(i)
          const k = i * 4
          sum += Math.hypot(255 - orig[k], orig[k + 1], 255 - orig[k + 2])
          const x = i % W, y = (i - x) / W
          for (const q of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
            if (q < 0 || seen[q] || out[q] || !low(q)) continue
            seen[q] = 1; st.push(q)
          }
        }
        // measured: ground pockets average 56–109 from magenta, galaxies 120–138
        if (sum / reg.length < 115) continue
        for (const i of reg) {
          const k = i * 4, r = orig[k], gg = orig[k + 1], b = orig[k + 2]
          if (Math.hypot(255 - r, gg, 255 - b) < 60) continue
          d[k] = r; d[k + 1] = gg; d[k + 2] = b; d[k + 3] = 255
        }
      }
    }
    // Edge despill: the JPEG return bleeds the magenta into the OPAQUE ink
    // outline too (a violet rim on every part). Every pixel within 3 px of
    // the transparent ground loses its magenta excess (min(r, b) above g).
    {
      const R = 3, clear = new Uint8Array(W * H)
      for (let i = 0; i < W * H; i++) clear[i] = d[i * 4 + 3] < 30 ? 1 : 0
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x
        if (clear[i]) continue
        let near = false
        for (let dy = -R; dy <= R && !near; dy++) {
          const yy = y + dy
          if (yy < 0 || yy >= H) { near = true; break }
          for (let dx = -R; dx <= R; dx++) {
            const xx = x + dx
            if (xx < 0 || xx >= W || clear[yy * W + xx]) { near = true; break }
          }
        }
        if (!near) continue
        const k = i * 4, ex = Math.min(d[k], d[k + 2]) - d[k + 1]
        if (ex > 0) { d[k] -= ex; d[k + 2] -= ex }
      }
    }
    g.putImageData(id, 0, 0)
    // Blobs on a coarse grid (4 px blocks), dilated so a thin gap inside one
    // element does not split it (`cut.dilate` blocks; 2 by default — raise it
    // for an element painted in pieces, like two arrows forming one ring).
    const S = 4, gw = Math.ceil(W / S), gh = Math.ceil(H / S)
    const m = new Uint8Array(gw * gh)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 140) m[((y / S) | 0) * gw + ((x / S) | 0)] = 1
    // `cut.dropText` (px): the painter captioned the parts despite the prompt.
    // Undilated shapes shorter than this are single letters: erase them from
    // the mask and the picture before the parts are found.
    if (dropText) {
      const seen = new Uint8Array(gw * gh)
      for (let s0 = 0; s0 < gw * gh; s0++) {
        if (!m[s0] || seen[s0]) continue
        const cells = [], st = [s0]; seen[s0] = 1
        let y0 = 1e9, y1 = -1
        while (st.length) {
          const p = st.pop(), x = p % gw, y = (p / gw) | 0
          cells.push(p); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
          for (const q of [p - 1, p + 1, p - gw, p + gw]) {
            if (q < 0 || q >= gw * gh || seen[q] || !m[q]) continue
            if ((q === p - 1 && x === 0) || (q === p + 1 && x === gw - 1)) continue
            seen[q] = 1; st.push(q)
          }
        }
        if ((y1 - y0 + 1) * S >= dropText) continue
        for (const p of cells) {
          m[p] = 0
          const bx = (p % gw) * S, by = ((p / gw) | 0) * S
          g.clearRect(bx, by, S, S)
        }
      }
    }
    const dil = new Uint8Array(gw * gh)
    const R = dilate
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (m[y * gw + x]) {
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const yy = y + dy, xx = x + dx
        if (yy >= 0 && yy < gh && xx >= 0 && xx < gw) dil[yy * gw + xx] = 1
      }
    }
    const lab = new Int32Array(gw * gh)
    let boxes = []
    for (let s = 0; s < gw * gh; s++) {
      if (!dil[s] || lab[s]) continue
      const n = boxes.length + 1
      const box = { x0: 1e9, y0: 1e9, x1: -1, y1: -1, solid: 0, ids: [n] }
      const st = [s]; lab[s] = n
      while (st.length) {
        const p = st.pop(), x = p % gw, y = (p / gw) | 0
        if (m[p]) { box.solid++; box.x0 = Math.min(box.x0, x); box.y0 = Math.min(box.y0, y); box.x1 = Math.max(box.x1, x); box.y1 = Math.max(box.y1, y) }
        for (const q of [p - 1, p + 1, p - gw, p + gw]) {
          if (q < 0 || q >= gw * gh || lab[q] || !dil[q]) continue
          if ((q === p - 1 && x === 0) || (q === p + 1 && x === gw - 1)) continue
          lab[q] = n; st.push(q)
        }
      }
      boxes.push(box)
    }
    const total = gw * gh
    // `cut.joinRects` ([x0, y0, x1, y1] in sheet px): one element painted in
    // pieces (a laurel over its podium) — every blob centred inside a rect
    // becomes one element. Explicit, so no neighbour is bridged by accident.
    for (const [rx0, ry0, rx1, ry1] of joinRects) {
      const inside = boxes.filter((b) => {
        const cx = ((b.x0 + b.x1 + 1) / 2) * S, cy = ((b.y0 + b.y1 + 1) / 2) * S
        return cx >= rx0 && cx <= rx1 && cy >= ry0 && cy <= ry1
      })
      if (inside.length < 2) continue
      const u = { x0: Math.min(...inside.map((b) => b.x0)), y0: Math.min(...inside.map((b) => b.y0)), x1: Math.max(...inside.map((b) => b.x1)), y1: Math.max(...inside.map((b) => b.y1)), solid: inside.reduce((n, b) => n + b.solid, 0), ids: inside.flatMap((b) => b.ids) }
      boxes = boxes.filter((b) => !inside.includes(b)).concat(u)
    }
    // Noise filter AFTER the joins: a small piece of an element (a floating
    // runestone) joined into its element counts with it, not as noise.
    boxes = boxes.filter((b) => b.solid > total * 0.002)
    const found = boxes.length
    if (found !== count) return { error: `found ${found} elements, expected ${count}`, found, boxes: boxes.map((b) => [b.x0 * S, b.y0 * S, (b.x1 + 1) * S, (b.y1 + 1) * S]) }
    // Reading order: rows by centre y, then x.
    boxes.forEach((b) => { b.cx = (b.x0 + b.x1) / 2; b.cy = (b.y0 + b.y1) / 2; b.h = b.y1 - b.y0 })
    boxes.sort((a, b) => a.cy - b.cy)
    const rows = []
    for (const b of boxes) {
      const row = rows.find((r) => Math.abs(r[0].cy - b.cy) < Math.max(r[0].h, b.h) * 0.5)
      if (row) row.push(b); else rows.push([b])
    }
    const ordered = rows.flatMap((r) => r.sort((a, b) => a.cx - b.cx))
    const out = []
    for (const [i, b] of ordered.entries()) {
      const pad = 2
      const x0 = Math.max(0, b.x0 * S - pad), y0 = Math.max(0, b.y0 * S - pad)
      const x1 = Math.min(W, (b.x1 + 1) * S + pad), y1 = Math.min(H, (b.y1 + 1) * S + pad)
      const w = x1 - x0, h = y1 - y0
      const sq = squares[i]
      let ow, oh, dx, dy, dw, dh
      if (sq) {
        const k = Math.min((sq * 0.96) / w, (sq * 0.96) / h)
        dw = Math.round(w * k); dh = Math.round(h * k); ow = oh = sq
        dx = Math.round((sq - dw) / 2); dy = Math.round(sq - dh - sq * 0.02)
      } else {
        const k = Math.min(1, maxPx / Math.max(w, h))
        ow = dw = Math.round(w * k); oh = dh = Math.round(h * k); dx = dy = 0
      }
      // Only this element's own blobs: the box of an element whose halo or
      // crown reaches up can hold the foot of the element above, which shipped
      // as a sliver at the top edge (tide T10, 2026-12-13).
      const own = new OffscreenCanvas(w, h)
      const ownG = own.getContext('2d')
      ownG.drawImage(c, x0, y0, w, h, 0, 0, w, h)
      const ids = new Set(b.ids)
      for (let yy = Math.floor(y0 / S); yy * S < y1; yy++) for (let xx = Math.floor(x0 / S); xx * S < x1; xx++) {
        const l = lab[yy * gw + xx]
        if (l && !ids.has(l)) ownG.clearRect(xx * S - x0, yy * S - y0, S, S)
      }
      const o = new OffscreenCanvas(ow, oh)
      const og = o.getContext('2d')
      og.imageSmoothingQuality = 'high'
      og.drawImage(own, 0, 0, w, h, dx, dy, dw, dh)
      const blob = await o.convertToBlob({ type: 'image/webp', quality: 0.9 })
      const buf = new Uint8Array(await blob.arrayBuffer())
      let bin = ''
      for (let k = 0; k < buf.length; k += 0x8000) bin += String.fromCharCode(...buf.subarray(k, k + 0x8000))
      out.push({ w: ow, h: oh, src: [x0, y0, w, h], b64: btoa(bin) })
    }
    return { out }
  }, { src: `data:${mime};base64,${bytes.toString('base64')}`, count: job.cut.count, maxPx: job.cut.maxPx, squares, dilate: job.cut.dilate ?? 2, dropText: job.cut.dropText ?? 0, joinRects: job.cut.joinRects ?? [], clearRects: job.cut.clearRects ?? [], keepEnclosed: !!(job.cut.keepEnclosed || process.env.KEEP_ENCLOSED), ground: job.cut.ground ?? null })
  if (res.error) {
    console.log(`! ${job.id}: ${res.error} — not cut`)
    // --debug: where the elements are (sheet px), to place `clearRects` / `joinRects`
    if (opt.debug && res.boxes) console.log(`    elements: ${res.boxes.map((b) => `[${b.join(",")}]`).join(" ")}`)
    failed++; continue
  }
  console.log(`✓ ${job.id} (${file})`)
  for (const [i, o] of res.out.entries()) {
    // A `null` target is an element the painter repeated: counted, not shipped.
    if (job.cut.targets[i] === null) { console.log(`    · element ${i + 1} skipped (duplicate)`); continue }
    const target = join(ROOT, 'public', `${job.cut.targets[i]}.webp`)
    console.log(`    → public/${job.cut.targets[i]}.webp  ${o.w}×${o.h}  from ${o.src.join(',')}`)
    if (opt.dry) continue
    if (existsSync(target)) {
      const keep = join(ROOT, 'art-sheets', 'painted', 'replaced', `${job.cut.targets[i].replace(/[\\/]/g, '__')}.${Date.now()}.webp`)
      mkdirSync(dirname(keep), { recursive: true })
      copyFileSync(target, keep)
    }
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, Buffer.from(o.b64, 'base64'))
  }
}
await browser.close()
process.exit(failed ? 1 : 0)
