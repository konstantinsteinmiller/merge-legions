#!/usr/bin/env node
/**
 * build-logo.mjs — the Merge Legions logo + favicon builder.
 *
 * Two ways in, one way out:
 *
 *   node scripts/logo/build-logo.mjs
 *       COMPOSE. Rebuilds the logo from the predecessor's painted emblem
 *       ("Merge Idle War", read straight out of git at BASE_REV so the source
 *       survives this script overwriting logo.png). The painted "Merge"
 *       wordmark, shield, ice shards and flames are kept; everything that
 *       said "Idle War" is cut away and replaced by a dark-steel plaque with
 *       a gold rim carrying "Legions" (ice → violet → fire lettering, thick
 *       dark outline, 3D extrusion, facets, inner rim light, gloss). The
 *       painted swoosh under "Merge" is lifted back on top of the plaque so
 *       it still reads as one piece.
 *
 *   node scripts/logo/build-logo.mjs --master art-sheets/painted/logo-legions.png
 *       PAINTED MASTER. Takes a painted return (see
 *       art-sheets/PROMPT-LEGIONS-LOGO.md), keys out the #FF00FF ground,
 *       trims, fits it into 1024x1024 and writes every size from it.
 *
 * Either way it writes, at their existing names:
 *   src/assets/art/logo/logo.png (1024), logo_1024x1024.png, logo_512x512.png,
 *   logo_256x256.webp, logo_256x256.jpg (flattened on the splash's #0d2a18),
 *   logo_192x192.png, favicon.ico
 *   public/images/logo/logo_512x512.png, logo_256x256.webp, logo_192x192.png
 *   public/favicon.ico
 *
 * The favicon is NOT a shrunken logo — a wordmark is mush at 16 px. It is a
 * simplified crest (hex shield split ice | fire, gold "M"), drawn natively at
 * 16/32/48/64 and packed into a PNG-entry ICO here in Node.
 *
 * Options:
 *   --master <file>   painted master instead of composing
 *   --base <file>     compose over this file instead of git BASE_REV's logo.png
 *   --out <dir>       write everything flat into <dir> (preview) instead of the repo
 *   --font <ttf>      lettering font (default: Almendra Bold from Google Fonts,
 *                     OFL, cached in the OS temp dir; falls back to the game's
 *                     Angry font when offline)
 *   --fighters l,r    flank the stone tip with two fighter portraits
 *                     (public/images/units/fighter-<n>.webp; the right one is
 *                     mirrored). Default: none — tried, it read as a collage.
 *   --no-favicon      leave the .ico files alone
 *
 * Needs only what the repo already has: playwright-core + the system Chrome
 * (CHROME_PATH overrides). Runs Chrome headless on a throwaway profile, so it
 * never touches a browser you have open. WebP/JPEG are encoded by Chrome.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const require = createRequire(path.join(ROOT, 'package.json'))
const { chromium } = require('playwright-core')

// The last commit whose logo.png is still the Merge Idle War emblem.
const BASE_REV = 'a60a87b'
const BASE_PATH = 'src/assets/art/logo/logo.png'
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const SPLASH_BG = '#0d2a18'

const argv = process.argv.slice(2)
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined }
const flag = (name) => argv.includes(name)

const TARGETS = [
  ['src/assets/art/logo/logo.png', 1024, 'png'],
  ['src/assets/art/logo/logo_1024x1024.png', 1024, 'png'],
  ['src/assets/art/logo/logo_512x512.png', 512, 'png'],
  ['src/assets/art/logo/logo_256x256.webp', 256, 'webp'],
  ['src/assets/art/logo/logo_256x256.jpg', 256, 'jpg'],
  ['src/assets/art/logo/logo_192x192.png', 192, 'png'],
  ['public/images/logo/logo_512x512.png', 512, 'png'],
  ['public/images/logo/logo_256x256.webp', 256, 'webp'],
  ['public/images/logo/logo_192x192.png', 192, 'png']
]
const ICO_TARGETS = ['public/favicon.ico', 'src/assets/art/logo/favicon.ico']
const ICO_SIZES = [16, 32, 48, 64]

// ─── inputs ────────────────────────────────────────────────────────────────

function readBase () {
  const p = opt('--base')
  if (p) return fs.readFileSync(path.resolve(p))
  return execFileSync('git', ['show', `${BASE_REV}:${BASE_PATH}`], { cwd: ROOT, maxBuffer: 64 << 20 })
}

async function readFont () {
  const p = opt('--font')
  if (p) return fs.readFileSync(path.resolve(p))
  const cache = path.join(os.tmpdir(), 'merge-legions-logo-Almendra-700.ttf')
  if (fs.existsSync(cache)) return fs.readFileSync(cache)
  try {
    // An old-browser UA makes the css2 API answer with a plain TTF url.
    const css = await (await fetch('https://fonts.googleapis.com/css2?family=Almendra:wght@700', { headers: { 'user-agent': 'curl/8' } })).text()
    const url = css.match(/url\(([^)]+)\)/)?.[1]
    if (!url) throw new Error('no font url in css')
    const buf = Buffer.from(await (await fetch(url)).arrayBuffer())
    fs.writeFileSync(cache, buf)
    return buf
  } catch (e) {
    console.warn(`  ! Almendra unavailable (${e.message}) — falling back to the game's Angry font`)
    return fs.readFileSync(path.join(ROOT, 'src/assets/css/font/angrybirds-regular.ttf'))
  }
}

// ─── the page side (runs inside headless Chrome) ───────────────────────────

/* eslint-disable no-undef */
function pageLib () {
  const mk = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
  const loadImg = async (src) => { const i = new Image(); i.src = src; await i.decode(); return i }
  const loadFont = async (family, b64) => {
    const f = new FontFace(family, `url(data:font/ttf;base64,${b64})`)
    await f.load(); document.fonts.add(f)
  }
  const rng = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }

  // Downscale by repeated halving (then one final high-quality step) — a
  // single 2048 → 64 drawImage aliases badly.
  function resize (src, w, h = w) {
    let cur = src
    while (cur.width / 2 >= w && cur.height / 2 >= h) {
      const n = mk(Math.round(cur.width / 2), Math.round(cur.height / 2))
      const g = n.getContext('2d'); g.imageSmoothingQuality = 'high'
      g.drawImage(cur, 0, 0, n.width, n.height); cur = n
    }
    const out = mk(w, h); const g = out.getContext('2d'); g.imageSmoothingQuality = 'high'
    g.drawImage(cur, 0, 0, w, h)
    return out
  }

  function alphaBBox (c, thr = 10) {
    const { width: W, height: H } = c
    const d = c.getContext('2d').getImageData(0, 0, W, H).data
    let x0 = W, y0 = H, x1 = -1, y1 = -1
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (d[(y * W + x) * 4 + 3] > thr) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
      }
    }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
  }

  // Exact Euclidean distance to the nearest opaque pixel (Felzenszwalb).
  function distanceField (c, thr = 128) {
    const { width: W, height: H } = c
    const d = c.getContext('2d').getImageData(0, 0, W, H).data
    const BIG = 1e10
    const f = new Float64Array(W * H)
    for (let i = 0; i < W * H; i++) f[i] = d[i * 4 + 3] >= thr ? 0 : BIG
    const n = Math.max(W, H)
    const line = new Float64Array(n); const out = new Float64Array(n)
    const v = new Int32Array(n); const z = new Float64Array(n + 1)
    const pass = (len) => {
      let k = 0; v[0] = 0; z[0] = -BIG; z[1] = BIG
      for (let q = 1; q < len; q++) {
        let s = ((line[q] + q * q) - (line[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
        while (s <= z[k]) { k--; s = ((line[q] + q * q) - (line[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]) }
        k++; v[k] = q; z[k] = s; z[k + 1] = BIG
      }
      k = 0
      for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; out[q] = (q - v[k]) * (q - v[k]) + line[v[k]] }
    }
    for (let x = 0; x < W; x++) {
      for (let y = 0; y < H; y++) line[y] = f[y * W + x]
      pass(H); for (let y = 0; y < H; y++) f[y * W + x] = out[y]
    }
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) line[x] = f[y * W + x]
      pass(W); for (let x = 0; x < W; x++) f[y * W + x] = Math.sqrt(out[x])
    }
    return f
  }

  // Solid anti-aliased halo of radius r around everything opaque in `c`.
  function halo (c, r, color) {
    const { width: W, height: H } = c
    const dist = distanceField(c)
    const out = mk(W, H); const g = out.getContext('2d')
    const id = g.createImageData(W, H); const d = id.data
    const [cr, cg, cb] = color
    for (let i = 0; i < W * H; i++) {
      const a = Math.max(0, Math.min(1, r + 0.5 - dist[i]))
      if (a > 0) { d[i * 4] = cr; d[i * 4 + 1] = cg; d[i * 4 + 2] = cb; d[i * 4 + 3] = Math.round(a * 255) }
    }
    g.putImageData(id, 0, 0)
    return out
  }

  // Polygon offset with mitred corners; d > 0 insets (for a clockwise-in-
  // screen-space polygon, i.e. top edge left→right first).
  function inset (pts, d) {
    const n = pts.length; const res = []
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n]
      const e1 = [p1[0] - p0[0], p1[1] - p0[1]], e2 = [p2[0] - p1[0], p2[1] - p1[1]]
      const l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1
      const n1 = [-e1[1] / l1, e1[0] / l1], n2 = [-e2[1] / l2, e2[0] / l2]
      let bx = n1[0] + n2[0], by = n1[1] + n2[1]; const bl = Math.hypot(bx, by) || 1
      bx /= bl; by /= bl
      const cos = bx * n1[0] + by * n1[1]
      const m = d / Math.max(0.35, cos)
      res.push([p1[0] + bx * m, p1[1] + by * m])
    }
    return res
  }
  const poly = (g, pts) => { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath() }

  // ── COMPOSE ────────────────────────────────────────────────────────────
  async function compose (a) {
    const o = a.opts
    const K = 2; const PAD = 170 // work at 2x, in the old master's 1024 space ± PAD
    const SZ = (1024 + 2 * PAD) * K
    const T = (g) => g.setTransform(K, 0, 0, K, PAD * K, PAD * K)
    // The old master's outer edge carries a white matte fringe; its border is
    // solid black, so every semi-transparent pixel is really black.
    const base = mk(1024); {
      const img = await loadImg(a.base)
      const g = base.getContext('2d'); g.drawImage(img, 0, 0, 1024, 1024)
      const id = g.getImageData(0, 0, 1024, 1024); const d = id.data
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 255) { d[i] = d[i + 1] = d[i + 2] = 0 }
      g.putImageData(id, 0, 0)
    }
    await loadFont('LogoFace', a.fontB64)
    const R = rng(o.seed)

    // Plaque geometry (old-master coordinates).
    const u = (x) => (x - 512) / 512
    const yTop = (x) => o.top + o.arch * u(x) * u(x)
    const yBot = (x) => o.bottom + o.arch * u(x) * u(x)
    const slope = (x) => o.arch * 2 * u(x) / 512
    const xL = o.left, xR = o.right, c = o.chamfer
    const plaque = () => {
      const pts = []
      for (let x = xL + c; x <= xR - c + 0.1; x += 8) pts.push([x, yTop(x)])
      pts.push([xR - c, yTop(xR - c)], [xR, yTop(xR) + c], [xR, yBot(xR) - c])
      for (let x = xR - c; x >= xL + c - 0.1; x -= 8) pts.push([x, yBot(x)])
      pts.push([xL + c, yBot(xL + c)], [xL, yBot(xL) - c], [xL, yTop(xL) + c])
      return pts
    }
    const P = plaque()
    const midY = (x) => (yTop(x) + yBot(x)) / 2

    // 1. What survives of the old emblem: everything above the plaque, and
    //    the shield's stone point below it.
    const Lbase = mk(SZ); { const g = Lbase.getContext('2d'); T(g)
      g.save(); g.beginPath()
      g.moveTo(-PAD, -PAD); g.lineTo(1024 + PAD, -PAD)
      for (let x = 1024 + PAD; x >= -PAD; x -= 8) g.lineTo(x, yTop(x) + o.overlap)
      g.closePath()
      g.moveTo(o.tipLeft, yBot(o.tipLeft) - o.overlap)
      for (let x = o.tipLeft; x <= o.tipRight; x += 8) g.lineTo(x, yBot(x) - o.overlap)
      g.lineTo(o.tipRight, 1024 + PAD); g.lineTo(o.tipLeft, 1024 + PAD); g.closePath()
      g.clip(); g.drawImage(base, 0, 0, 1024, 1024); g.restore() }

    // 2. The swoosh under "Merge" dips below the plaque's top edge — lift it
    //    back on top. Flood the warm (gold / brown-outline) pixels from its
    //    gold body; the "Idle War" letters and the navy shield are cool, so
    //    the flood stops at them.
    const swoosh = mk(1024); {
      const bc = mk(1024); const bg = bc.getContext('2d'); bg.drawImage(base, 0, 0)
      const d = bg.getImageData(0, 0, 1024, 1024).data
      const inR = (x, y) => x >= o.swoosh.x0 && x <= o.swoosh.x1 && y >= yTop(x) - 30 && y <= o.swoosh.y1
      const warm = (i) => d[i + 3] > 40 && d[i] >= d[i + 2] + 6 && d[i] > 28
      const strong = (i) => d[i] > 150 && d[i] > d[i + 2] + 70
      const m = new Uint8Array(1024 * 1024); const st = []
      for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) {
        const k = y * 1024 + x
        if (inR(x, y) && strong(k * 4)) { m[k] = 1; st.push(k) }
      }
      while (st.length) {
        const k = st.pop(); const x = k % 1024, y = (k / 1024) | 0
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
          if (nx < 0 || ny < 0 || nx > 1023 || ny > 1023) continue
          const nk = ny * 1024 + nx
          if (m[nk] || !inR(nx, ny) || !warm(nk * 4)) continue
          m[nk] = 1; st.push(nk)
        }
      }
      const mc = mk(1024); const mg = mc.getContext('2d'); const id = mg.createImageData(1024, 1024)
      for (let k = 0; k < m.length; k++) if (m[k]) id.data[k * 4 + 3] = 255
      mg.putImageData(id, 0, 0)
      const sg = swoosh.getContext('2d')
      sg.filter = 'blur(0.6px)'; sg.drawImage(halo(mc, 1.2, [0, 0, 0]), 0, 0); sg.filter = 'none'
      sg.globalCompositeOperation = 'source-in'; sg.drawImage(base, 0, 0)
    }

    // 3. The plaque: dark outline, gold rim, dark inner line, steel.
    const Lplaque = mk(SZ); { const g = Lplaque.getContext('2d'); T(g)
      const ymin = Math.min(yTop(512), yTop(xL)), ymax = Math.max(yBot(xL), yBot(512))
      poly(g, inset(P, -o.outline)); g.fillStyle = o.ink; g.fill()
      const gold = g.createLinearGradient(0, ymin, 0, ymax)
      gold.addColorStop(0, '#fff3a8'); gold.addColorStop(0.18, '#ffd24a'); gold.addColorStop(0.5, '#eea52c')
      gold.addColorStop(0.82, '#c0701a'); gold.addColorStop(1, '#7c3e0e')
      poly(g, P); g.fillStyle = gold; g.fill()
      // rim light along the upper half of the gold
      g.save(); poly(g, P); g.clip()
      const rl = g.createLinearGradient(0, ymin, 0, ymax)
      rl.addColorStop(0, 'rgba(255,250,215,0.9)'); rl.addColorStop(0.45, 'rgba(255,250,215,0.25)'); rl.addColorStop(0.6, 'rgba(255,250,215,0)')
      g.lineWidth = 4; g.strokeStyle = rl; poly(g, inset(P, 3.5)); g.stroke()
      g.restore()
      const Pin = inset(P, o.rim)
      poly(g, Pin); g.fillStyle = '#120c08'; g.fill()
      const Ps = inset(P, o.rim + 3.5)
      const steel = g.createLinearGradient(0, ymin, 0, ymax)
      steel.addColorStop(0, '#5a6479'); steel.addColorStop(0.12, '#3c4459'); steel.addColorStop(0.55, '#262b3b'); steel.addColorStop(1, '#151823')
      poly(g, Ps); g.fillStyle = steel; g.fill()
      g.save(); poly(g, Ps); g.clip()
      // ice glow left, ember glow right — the plaque sits between the two
      for (const [x, col] of [[xL + 90, '70,170,255'], [xR - 90, '255,110,40']]) {
        const rg = g.createRadialGradient(x, midY(x), 10, x, midY(x), 380)
        rg.addColorStop(0, `rgba(${col},0.42)`); rg.addColorStop(1, `rgba(${col},0)`)
        g.fillStyle = rg; g.fillRect(-PAD, -PAD, 1024 + 2 * PAD, 1024 + 2 * PAD)
      }
      // brushed metal
      for (let i = 0; i < 700; i++) {
        const x = xL + R() * (xR - xL), y = ymin + R() * (ymax - ymin), len = 20 + R() * 160
        g.strokeStyle = R() < 0.5 ? `rgba(255,255,255,${0.02 + R() * 0.05})` : `rgba(0,0,0,${0.04 + R() * 0.08})`
        g.lineWidth = 0.8 + R() * 1.6
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y + slope(x) * len); g.stroke()
      }
      // top sheen band + bottom bevel shade
      const sheen = g.createLinearGradient(0, ymin, 0, ymax)
      sheen.addColorStop(0, 'rgba(255,255,255,0.20)'); sheen.addColorStop(0.2, 'rgba(255,255,255,0.0)')
      sheen.addColorStop(0.8, 'rgba(0,0,0,0)'); sheen.addColorStop(1, 'rgba(0,0,0,0.35)')
      g.fillStyle = sheen; g.fillRect(-PAD, -PAD, 1024 + 2 * PAD, 1024 + 2 * PAD)
      // engraved inner panel line
      const Pe = inset(P, o.rim + 18)
      g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.45)'; poly(g, Pe); g.stroke()
      g.lineWidth = 2; g.strokeStyle = 'rgba(190,210,255,0.16)'; poly(g, inset(P, o.rim + 20.5)); g.stroke()
      g.restore()
      // rivets
      for (const x of [xL + o.rim + 34, xR - o.rim - 34]) {
        for (const y of [midY(x) - 62, midY(x) + 62]) {
          g.beginPath(); g.arc(x, y, 12, 0, 7); g.fillStyle = o.ink; g.fill()
          const rg = g.createRadialGradient(x - 3, y - 4, 1, x, y, 10)
          rg.addColorStop(0, '#fff6c0'); rg.addColorStop(0.35, '#f2b53a'); rg.addColorStop(1, '#8a4a12')
          g.beginPath(); g.arc(x, y, 8.5, 0, 7); g.fillStyle = rg; g.fill()
        }
      }
    }

    // 4. "Legions".
    const text = o.text
    const mg = mk(8).getContext('2d'); mg.font = '100px LogoFace'
    // Size by cap height, then shrink if the word would overrun the plaque.
    let F = o.capHeight / mg.measureText('L').actualBoundingBoxAscent * 100
    mg.font = `${F}px LogoFace`
    const w0 = mg.measureText(text).width + (text.length - 1) * o.tracking * F
    if (w0 > o.maxTextWidth) { F *= o.maxTextWidth / w0; mg.font = `${F}px LogoFace` }
    const font = `${F}px LogoFace`
    const tr = o.tracking * F
    const adv = [...text].map((_, i) => mg.measureText(text.slice(0, i)).width + i * tr)
    const widths = [...text].map(ch => mg.measureText(ch).width)
    const total = adv[text.length - 1] + widths[text.length - 1]
    const x0 = 512 + o.textDx - total / 2
    const letters = [...text].map((ch, i) => {
      const cx = x0 + adv[i] + widths[i] / 2
      return { ch, cx, w: widths[i], by: yBot(cx) - o.baseline, rot: Math.atan(slope(cx)) * o.rotFactor, col: o.colors[i] }
    })
    const capH = mg.measureText('L').actualBoundingBoxAscent
    const desc = mg.measureText('g').actualBoundingBoxDescent
    const ex = o.extrude; const exLen = Math.hypot(ex[0], ex[1]); const exSteps = Math.ceil(exLen * K)
    const each = (g, fn, ox = 0, oy = 0) => {
      for (const L of letters) {
        T(g); g.translate(L.cx + ox, L.by + oy); g.rotate(L.rot)
        g.font = font; g.textBaseline = 'alphabetic'; g.textAlign = 'center'
        fn(g, L)
      }
    }

    const Ltext = mk(SZ); { const g = Ltext.getContext('2d')
      g.lineJoin = 'round'; g.miterLimit = 2
      // outline around face + extrusion
      for (let s = 0; s <= exSteps; s++) {
        const t = s / exSteps
        each(g, (g, L) => { g.lineJoin = 'round'; g.lineWidth = o.outline * 2; g.strokeStyle = o.ink; g.strokeText(L.ch, 0, 0); g.fillStyle = o.ink; g.fillText(L.ch, 0, 0) }, ex[0] * t, ex[1] * t)
      }
      // extrusion body
      for (let s = exSteps; s >= 1; s--) {
        const t = s / exSteps
        each(g, (g, L) => {
          const eg = g.createLinearGradient(0, -capH, 0, desc)
          eg.addColorStop(0, L.col[2]); eg.addColorStop(1, L.col[3])
          g.fillStyle = eg; g.fillText(L.ch, 0, 0)
        }, ex[0] * t, ex[1] * t)
      }
      // thin dark seam between face and extrusion
      each(g, (g, L) => { g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = 'rgba(8,8,16,0.9)'; g.strokeText(L.ch, 0, 0) })
    }

    const Lface = mk(SZ); { const g = Lface.getContext('2d')
      each(g, (g, L) => {
        const fg = g.createLinearGradient(0, -capH * 1.02, 0, desc * 0.6)
        fg.addColorStop(0, L.col[0]); fg.addColorStop(0.55, L.col[1]); fg.addColorStop(1, L.col[4] || L.col[1])
        g.fillStyle = fg; g.fillText(L.ch, 0, 0)
      })
      g.globalCompositeOperation = 'source-atop'
      // painted facets: long flat shards, a little lighter or darker
      T(g)
      const tx0 = x0 - 20, tx1 = x0 + total + 20, ty0 = yTop(512) - 20, ty1 = yBot(512) + 60
      for (let i = 0; i < o.facets; i++) {
        const cx = tx0 + R() * (tx1 - tx0), cy = ty0 + R() * (ty1 - ty0)
        const ang = (R() - 0.5) * 1.4 + (R() < 0.5 ? 0.9 : -0.9), len = 50 + R() * 120, wid = 18 + R() * 44
        const ca = Math.cos(ang), sa = Math.sin(ang)
        g.beginPath()
        g.moveTo(cx - ca * len / 2, cy - sa * len / 2)
        g.lineTo(cx - sa * wid / 2 + ca * R() * 10, cy + ca * wid / 2)
        g.lineTo(cx + ca * len / 2, cy + sa * len / 2)
        g.lineTo(cx + sa * wid / 2 * R(), cy - ca * wid / 2)
        g.closePath()
        g.fillStyle = R() < 0.55 ? `rgba(255,255,255,${0.05 + R() * 0.10})` : `rgba(10,20,60,${0.05 + R() * 0.09})`
        g.fill()
      }
      // gloss: a soft light cap over the upper third of every letter
      each(g, (g, L) => {
        const gl = g.createLinearGradient(0, -capH, 0, -capH * 0.35)
        gl.addColorStop(0, 'rgba(255,255,255,0.30)'); gl.addColorStop(1, 'rgba(255,255,255,0)')
        g.fillStyle = gl; g.fillRect(-L.w, -capH * 1.3, L.w * 2, capH)
        // and a darker foot
        const ft = g.createLinearGradient(0, -capH * 0.2, 0, desc)
        ft.addColorStop(0, 'rgba(0,0,30,0)'); ft.addColorStop(1, 'rgba(0,0,30,0.30)')
        g.fillStyle = ft; g.fillRect(-L.w, -capH * 0.2, L.w * 2, capH)
      })
      // inner rim light (the pale line just inside every painted letter)
      each(g, (g, L) => { g.lineJoin = 'round'; g.lineWidth = o.rimLight * 2; g.strokeStyle = L.col[5]; g.strokeText(L.ch, 0, 0) })
      g.globalCompositeOperation = 'source-over'
    }

    // 5. Letter + swoosh shadows onto the steel.
    const Lshadow = mk(SZ); { const g = Lshadow.getContext('2d')
      const sil = mk(SZ); const sg = sil.getContext('2d')
      sg.drawImage(Ltext, 0, 0); sg.drawImage(swoosh, 0, 0, 1024, 1024, PAD * K, PAD * K, 1024 * K, 1024 * K)
      sg.globalCompositeOperation = 'source-in'; sg.fillStyle = '#000'; sg.fillRect(0, 0, SZ, SZ)
      g.filter = `blur(${7 * K}px)`; g.globalAlpha = 0.6
      g.drawImage(sil, o.shadow[0] * K, o.shadow[1] * K)
      g.filter = 'none'; g.globalAlpha = 1
      g.globalCompositeOperation = 'destination-in'; T(g); poly(g, inset(P, o.rim)); g.fill()
    }

    // 5b. Optional rival fighters flanking the stone tip (portraits face
    //     right; the right-hand one is mirrored so the two face off).
    const Lfight = mk(SZ); { const g = Lfight.getContext('2d')
      for (const f of (a.fighters || [])) {
        const img = await loadImg(f.src)
        T(g); g.translate(f.x, f.y); if (f.flip) g.scale(-1, 1)
        g.drawImage(img, -f.size / 2, -f.size / 2, f.size, f.size)
      }
    }

    // 6. Stack it.
    const out = mk(SZ); const g = out.getContext('2d')
    g.drawImage(Lbase, 0, 0)
    g.drawImage(Lplaque, 0, 0)
    g.drawImage(Lshadow, 0, 0)
    g.drawImage(Ltext, 0, 0)
    g.drawImage(Lface, 0, 0)
    g.drawImage(swoosh, 0, 0, 1024, 1024, PAD * K, PAD * K, 1024 * K, 1024 * K)
    g.drawImage(Lfight, 0, 0)

    // 7. Sticker border: the old emblem already wears one; give the new parts
    //    the same black edge, and close the seams where old meets new.
    const newParts = mk(SZ); { const ng = newParts.getContext('2d')
      ng.drawImage(Lplaque, 0, 0); ng.drawImage(Ltext, 0, 0); ng.drawImage(Lfight, 0, 0)
      T(ng); ng.fillStyle = '#000'
      for (const side of [-1, 1]) {
        const xe = side < 0 ? xL : xR, xi = side < 0 ? xL + c + 40 : xR - c - 40
        ng.beginPath(); ng.moveTo(xe, yTop(xe) + c); ng.lineTo(xi, yTop(xi)); ng.lineTo(xe + side * 6, yTop(xe) - 14); ng.closePath(); ng.fill()
      }
    }
    const b1 = halo(newParts, o.sticker * K, [0, 0, 0])
    const b2 = halo(out, 3 * K, [0, 0, 0])
    g.globalCompositeOperation = 'destination-over'
    g.drawImage(b1, 0, 0); g.drawImage(b2, 0, 0)
    g.globalCompositeOperation = 'source-over'

    return out
  }

  // Trim to the alpha bbox and centre in a square of `size` with `margin`.
  function fitSquare (c, size, margin) {
    const bb = alphaBBox(c, 4)
    const s = Math.min((size - 2 * margin) / bb.w, (size - 2 * margin) / bb.h)
    const crop = mk(bb.w, bb.h); crop.getContext('2d').drawImage(c, -bb.x, -bb.y)
    const w = Math.round(bb.w * s), h = Math.round(bb.h * s)
    const scaled = resize(crop, w, h)
    const out = mk(size); out.getContext('2d').drawImage(scaled, Math.round((size - w) / 2), Math.round((size - h) / 2))
    return out
  }

  // ── PAINTED MASTER: key the #FF00FF ground ────────────────────────────
  async function keyMaster (src) {
    const img = await loadImg(src)
    const c = mk(img.naturalWidth, img.naturalHeight); const g = c.getContext('2d', { willReadFrequently: true })
    g.drawImage(img, 0, 0)
    const W = c.width, H = c.height
    const id = g.getImageData(0, 0, W, H); const d = id.data
    const bg = new Uint8Array(W * H); let keyed = 0
    for (let k = 0; k < W * H; k++) {
      const i = k * 4
      if (d[i + 1] < 70 && d[i] > 190 && d[i + 2] > 190) { bg[k] = 1; d[i + 3] = 0; keyed++ }
    }
    if (keyed > W * H * 0.03) {
      // near = within 3 px of keyed ground: only there is magenta spill
      // treated as ground. The lettering's violet must survive elsewhere.
      const near = new Uint8Array(W * H)
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (!bg[y * W + x]) continue
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
          const xx = x + dx, yy = y + dy
          if (xx >= 0 && yy >= 0 && xx < W && yy < H) near[yy * W + xx] = 1
        }
      }
      for (let k = 0; k < W * H; k++) {
        if (bg[k] || !near[k]) continue
        const i = k * 4
        const dist = Math.abs(d[i] - 255) + d[i + 1] + Math.abs(d[i + 2] - 255)
        if (dist < 210) {
          const a2 = Math.max(0, (dist - 60) / 150)
          const un = (v, b) => Math.max(0, Math.min(255, Math.round((v - (1 - a2) * b) / Math.max(a2, 0.01))))
          if (a2 <= 0) { d[i + 3] = 0; continue }
          d[i] = un(d[i], 255); d[i + 1] = un(d[i + 1], 0); d[i + 2] = un(d[i + 2], 255); d[i + 3] = Math.round(d[i + 3] * a2)
        }
        const spill = Math.min(d[i], d[i + 2]) - d[i + 1]
        if (spill > 0) { d[i] -= Math.round(spill * 0.9); d[i + 2] -= Math.round(spill * 0.9) }
      }
    }
    g.putImageData(id, 0, 0)
    return c
  }

  // ── FAVICON: hex shield split ice | fire, gold M ───────────────────────
  // Drawn natively per size (no downscaling), and the M is a polygon rather
  // than a glyph so its stems land on whole pixels at 16 px.
  function favicon (S, o) {
    const c = mk(S); const g = c.getContext('2d')
    const lw = o.outline[S] ?? Math.max(1, S / 16)
    const sh = o.shield.map(([x, y]) => [x * S, y * S])
    poly(g, sh); g.fillStyle = o.ink; g.fill()
    let body = inset(sh, lw)
    if (S >= 32) { // gold rim + a dark line inside it on the larger sizes
      const rim = S / 20
      poly(g, body); g.fillStyle = '#f5bd3e'; g.fill()
      body = inset(body, rim); poly(g, body); g.fillStyle = o.ink; g.fill()
      body = inset(body, Math.max(0.75, S / 64))
    }
    g.save(); poly(g, body); g.clip()
    const ice = g.createLinearGradient(0, 0, 0, S)
    ice.addColorStop(0, '#52c4f8'); ice.addColorStop(0.55, '#1f72d8'); ice.addColorStop(1, '#123a8e')
    g.fillStyle = ice; g.fillRect(0, 0, S / 2, S)
    const fire = g.createLinearGradient(0, 0, 0, S)
    fire.addColorStop(0, '#ffa040'); fire.addColorStop(0.55, '#ea4a1e'); fire.addColorStop(1, '#921c10')
    g.fillStyle = fire; g.fillRect(S / 2, 0, S / 2, S)
    if (S >= 32) { // top sheen
      const sh2 = g.createLinearGradient(0, 0, 0, S * 0.5)
      sh2.addColorStop(0, 'rgba(255,255,255,0.25)'); sh2.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = sh2; g.fillRect(0, 0, S, S * 0.5)
    }
    g.restore()
    // M, centred in the shield's body
    const [bw, bh] = o.m.box
    const w = S * bw, h = S * bh, x0 = (S - w) / 2, y0 = S * o.m.top
    const M = o.m.pts.map(([x, y]) => [x0 + x * w, y0 + y * h])
    g.lineJoin = 'miter'; g.miterLimit = 3
    g.lineWidth = lw * 2; g.strokeStyle = o.ink; poly(g, M); g.stroke()
    const gold = g.createLinearGradient(0, y0, 0, y0 + h)
    gold.addColorStop(0, '#fff4b0'); gold.addColorStop(0.4, '#ffd040'); gold.addColorStop(1, '#e08818')
    g.fillStyle = gold; poly(g, M); g.fill()
    return c
  }

  function encode (c, type, bgColor) {
    if (type === 'png') return c.toDataURL('image/png')
    if (type === 'webp') return c.toDataURL('image/webp', 0.9)
    const f = mk(c.width, c.height); const g = f.getContext('2d')
    g.fillStyle = bgColor; g.fillRect(0, 0, f.width, f.height); g.drawImage(c, 0, 0)
    return f.toDataURL('image/jpeg', 0.92)
  }

  window.LOGO = {
    compose, keyMaster, fitSquare, resize, favicon, encode, alphaBBox, loadFont, mk
  }
}
/* eslint-enable no-undef */

// ─── composition parameters (old-master 1024 coordinates) ──────────────────
const COMPOSE = {
  seed: 7,
  // plaque
  top: 500, bottom: 848, arch: 38, left: -22, right: 1046, chamfer: 44,
  rim: 17, outline: 11, overlap: 12, sticker: 20, ink: '#0b0c16',
  tipLeft: 214, tipRight: 814,
  swoosh: { x0: 250, x1: 772, y1: 598 },
  // lettering
  text: 'Legions', capHeight: 215, maxTextWidth: 940, tracking: -0.02, textDx: 0, baseline: 86, rotFactor: 1,
  extrude: [-5, 15], rimLight: 4, facets: 240, shadow: [5, 12],
  // per letter: [faceTop, faceMid, extrudeTop, extrudeBottom, faceBottom, rimLight]
  colors: [
    ['#96f2ff', '#30b4f4', '#17509e', '#0b2458', '#1f7fe0', 'rgba(222,250,255,0.92)'],
    ['#8cecff', '#2ca6f2', '#164a9a', '#0b2256', '#1f72de', 'rgba(222,250,255,0.92)'],
    ['#84dfff', '#2c8cee', '#173f96', '#0c2052', '#2560da', 'rgba(218,244,255,0.92)'],
    ['#dac8ff', '#8a5cf2', '#361e8e', '#1a0c50', '#5f36d8', 'rgba(240,230,255,0.92)'],
    ['#ffd468', '#ff8a26', '#8e3010', '#521606', '#ec5220', 'rgba(255,240,200,0.92)'],
    ['#ffc858', '#ff7222', '#88280e', '#4e1206', '#e24020', 'rgba(255,236,196,0.92)'],
    ['#ffbc4e', '#ff5e22', '#80200e', '#4a0e06', '#d62c1e', 'rgba(255,232,192,0.92)']
  ]
}
const FAVICON = {
  ink: '#0b0c16',
  outline: { 16: 1, 32: 1.5, 48: 2, 64: 2.5 },
  // hex shield with a pointed top and bottom, like the logo's stone shield
  shield: [[0.5, 0.01], [0.97, 0.21], [0.97, 0.69], [0.5, 0.99], [0.03, 0.69], [0.03, 0.21]],
  // a bold M with flared tops (unit box), and where the box sits
  m: {
    box: [0.58, 0.44], top: 0.285,
    pts: [[-0.03, 1], [0.03, 0], [0.29, 0], [0.5, 0.4], [0.71, 0], [0.97, 0], [1.03, 1], [0.72, 1], [0.72, 0.5], [0.5, 0.84], [0.28, 0.5], [0.28, 1]]
  }
}

// Rival fighters, opt-in: `--fighters 41,1` (or `--fighters default`; left
// faces right, right is mirrored). Off by default — at splash size they read
// as stickers pasted under the plaque rather than part of the emblem.
const FIGHTERS = { left: 41, right: 1, size: 230, left_xy: [150, 900], right_xy: [874, 900] }
function fighters () {
  const spec = opt('--fighters')
  if (!spec || spec === 'none') return []
  const [l, r] = spec === 'default' ? [FIGHTERS.left, FIGHTERS.right] : spec.split(',').map(Number)
  const src = (n) => `data:image/webp;base64,${fs.readFileSync(path.join(ROOT, `public/images/units/fighter-${n}.webp`)).toString('base64')}`
  return [
    { src: src(l), x: FIGHTERS.left_xy[0], y: FIGHTERS.left_xy[1], size: FIGHTERS.size, flip: false },
    { src: src(r), x: FIGHTERS.right_xy[0], y: FIGHTERS.right_xy[1], size: FIGHTERS.size, flip: true }
  ]
}

// ─── ICO container (PNG entries) ───────────────────────────────────────────
function buildIco (entries) {
  const head = Buffer.alloc(6); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(entries.length, 4)
  const dir = Buffer.alloc(16 * entries.length)
  let offset = 6 + dir.length
  entries.forEach(({ size, png }, i) => {
    const o = i * 16
    dir.writeUInt8(size >= 256 ? 0 : size, o); dir.writeUInt8(size >= 256 ? 0 : size, o + 1)
    dir.writeUInt8(0, o + 2); dir.writeUInt8(0, o + 3)
    dir.writeUInt16LE(1, o + 4); dir.writeUInt16LE(32, o + 6)
    dir.writeUInt32LE(png.length, o + 8); dir.writeUInt32LE(offset, o + 12)
    offset += png.length
  })
  return Buffer.concat([head, dir, ...entries.map(e => e.png)])
}

// ─── main ──────────────────────────────────────────────────────────────────
const fromDataUrl = (u) => Buffer.from(u.slice(u.indexOf(',') + 1), 'base64')
const mimeOf = (p) => ({ '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' })[path.extname(p).toLowerCase()] || 'image/png'

// Chrome writes PNGs at a middling zlib level. Re-pack them LOSSLESSLY with
// Pillow when a python with PIL is around (the repo's art:measure already
// needs one) — ~25-30% smaller; skipped silently-ish when it is not.
function repackPngs (files) {
  if (!files.length) return
  const code = [
    'import io, sys',
    'from PIL import Image',
    'for p in sys.argv[1:]:',
    '    im = Image.open(p); im.load()',
    '    b = io.BytesIO(); im.save(b, "PNG", optimize=True)',
    '    old = open(p, "rb").read()',
    '    if len(b.getvalue()) < len(old): open(p, "wb").write(b.getvalue())'
  ].join('\n')
  const r = spawnSync(process.env.PYTHON || 'python', ['-c', code, ...files], { encoding: 'utf8' })
  if (r.status !== 0) console.warn('  (PNG re-pack skipped: python + Pillow not available)')
}

async function main () {
  const master = opt('--master')
  const outDir = opt('--out') ? path.resolve(opt('--out')) : null
  const withFavicon = !flag('--no-favicon')
  const fontBuf = await readFont()

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-logo-chrome-'))
  const ctx = await chromium.launchPersistentContext(profile, {
    executablePath: CHROME, headless: true, args: ['--no-first-run', '--no-default-browser-check']
  })
  const written = []
  const write = (rel, buf) => {
    const dest = outDir ? path.join(outDir, rel.replace(/[\\/]/g, '__')) : path.join(ROOT, rel)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, buf)
    written.push(dest)
  }
  let previewPath
  try {
    const page = ctx.pages()[0] || await ctx.newPage()
    page.on('pageerror', e => console.error('[page]', e.message))
    await page.setContent('<!doctype html><html><body></body></html>')
    await page.addScriptTag({ content: `(${pageLib.toString()})()` })

    const res = await page.evaluate(async ({ master, base, fighters, fontB64, opts, targets, fav, icoSizes, splash, withFavicon }) => {
      const L = window.LOGO
      await L.loadFont('LogoFace', fontB64)
      let src
      if (master) src = await L.keyMaster(master)
      else src = await L.compose({ base, fontB64, opts, fighters })
      const full = L.fitSquare(src, 1024, 10)
      const out = {}
      const cache = {}
      for (const [rel, size, type] of targets) {
        cache[size] ??= size === 1024 ? full : L.resize(full, size)
        out[rel] = L.encode(cache[size], type, splash)
      }
      const ico = withFavicon ? icoSizes.map(S => ({ size: S, png: L.favicon(S, fav).toDataURL('image/png') })) : []
      // previews for eyeballing
      const prev = L.mk(1024 + 450, 1024); const g = prev.getContext('2d')
      g.fillStyle = splash; g.fillRect(0, 0, prev.width, prev.height)
      g.drawImage(full, 0, 0)
      g.drawImage(cache[256] ?? L.resize(full, 256), 1034, 0)
      g.drawImage(L.resize(full, 64), 1034, 270)
      g.drawImage(L.resize(full, 128), 1110, 270)
      if (withFavicon) {
        g.fillStyle = '#f1f3f4'; g.fillRect(1034, 410, 250, 70)
        g.fillStyle = '#202124'; g.fillRect(1034, 480, 250, 70)
        let x = 1040
        for (const S of icoSizes) { const f = L.favicon(S, fav); g.drawImage(f, x, 413); g.drawImage(f, x, 483); x += S + 6 }
        g.imageSmoothingEnabled = false
        g.drawImage(L.favicon(16, fav), 1034, 560, 128, 128)
        g.drawImage(L.favicon(32, fav), 1170, 560, 128, 128)
        g.drawImage(L.favicon(48, fav), 1306, 560, 144, 144)
        g.drawImage(L.favicon(64, fav), 1034, 710, 256, 256)
        g.imageSmoothingEnabled = true
      }
      return { out, ico, preview: prev.toDataURL('image/png') }
    }, {
      master: master ? `data:${mimeOf(master)};base64,${fs.readFileSync(path.resolve(master)).toString('base64')}` : null,
      base: master ? null : `data:image/png;base64,${readBase().toString('base64')}`,
      fighters: master ? [] : fighters(),
      fontB64: fontBuf.toString('base64'),
      opts: COMPOSE,
      targets: TARGETS,
      fav: FAVICON,
      icoSizes: ICO_SIZES,
      splash: SPLASH_BG,
      withFavicon
    })

    for (const [rel] of TARGETS) write(rel, fromDataUrl(res.out[rel]))
    if (withFavicon) {
      const ico = buildIco(res.ico.map(e => ({ size: e.size, png: fromDataUrl(e.png) })))
      for (const rel of ICO_TARGETS) write(rel, ico)
    }
    previewPath = outDir ? path.join(outDir, 'preview.png') : path.join(os.tmpdir(), 'merge-legions-logo-preview.png')
    fs.writeFileSync(previewPath, fromDataUrl(res.preview))
    if (outDir) res.ico.forEach(e => fs.writeFileSync(path.join(outDir, `favicon-${e.size}.png`), fromDataUrl(e.png)))
  } finally {
    await ctx.close()
    try { fs.rmSync(profile, { recursive: true, force: true }) } catch {}
  }
  repackPngs(written.filter(p => p.endsWith('.png')))
  for (const p of written) console.log(`  ${path.relative(ROOT, p)}  ${(fs.statSync(p).size / 1024).toFixed(1)} KB`)
  console.log(`  preview (logo at 1024/256/128/64 + favicon sizes): ${previewPath}`)
}

main().catch(e => { console.error(e); process.exit(1) })
