#!/usr/bin/env node
/**
 * ─── art:promotion — the store-page side of the art pipeline ────────────────
 *
 *   pnpm art:promotion                 # the whole trip: plates → paint what is
 *                                      #   missing → cut every size
 *   pnpm art:promotion --plates        # (re)build the plates and the prompt
 *                                      #   document, paint nothing, stop
 *   pnpm art:promotion --no-generate   # cut from what is on disk
 *   pnpm art:promotion --only 1x1,16x9 # …just these aspect families
 *   pnpm art:promotion --force         # re-roll every master, painted or not
 *   pnpm art:promotion --check         # CI: is PROMPTS-PROMOTION.md current?
 *   pnpm art:promotion --keep-window   # leave the Gemini window open afterwards
 *
 * A SIDE STEP of the pipeline, sharing its manifest discipline and its painter
 * and none of its plumbing: a cover is never a drawable, so there is no drop-in
 * path, no fit normalisation and no magenta key. Plates live in
 * `art-sheets/promotion/`, masters in `art-sheets/promotion/painted/` — ONE
 * FOLDER DOWN from the sheets the Art Desk scans, so the desk never turns a
 * cover into a job for the slicer. Deliverables land in `src/assets/promotion/`.
 *
 * Every image operation runs in headless Chrome, for the same reason the
 * slicer's do: this project ships to eight portals and keeps its art tools free
 * of native dependencies (`sharp`). Chrome composites the plates on a canvas and
 * encodes the jpg/webp deliverables.
 *
 * If `scripts/compress-images.mjs` exists (the compress-images-pipeline skill)
 * the fresh deliverables are handed to it with `--fresh --only`; until then
 * they ship at q0.92 as written.
 *
 * Run through the ts hook, which is what lets it read the game's manifest:
 *   node --import ./scripts/art/ts-resolve.mjs scripts/art/art-promotion.mjs
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, extname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const PUBLIC = join(ROOT, 'public')
const SHEETS = join(ROOT, 'art-sheets', 'promotion')
const PAINTED = join(SHEETS, 'painted')
const OUT = join(ROOT, 'src', 'assets', 'promotion')
const DOC = join(SHEETS, 'PROMPTS-PROMOTION.md')
const RECEIPT = join(PAINTED, '.painted.json')
const RENDERED = join(SHEETS, '.rendered.json')
const STATUS = join(SHEETS, 'PROMOTION-STATUS.md')
const COMPRESSOR = join(ROOT, 'scripts', 'compress-images.mjs')

const { values: opt } = parseArgs({
  options: {
    plates: { type: 'boolean', default: false },
    // `parseArgs` has no `--no-x` form — the negation is its own flag.
    'no-generate': { type: 'boolean', default: false },
    only: { type: 'string' },
    force: { type: 'boolean', default: false },
    check: { type: 'boolean', default: false },
    'keep-window': { type: 'boolean', default: false },
    help: { type: 'boolean', default: false }
  }
})
const generate = !opt['no-generate']

if (opt.help) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf-8')
    .split('*/')[0].split('\n').slice(3, 13).map((l) => l.replace(/^ \* ?/, '')).join('\n'))
  process.exit(0)
}

const manifest = await import(pathToFileURL(join(ROOT, 'src', 'game', 'promotionSheet.ts')).href)
const { COVER_ASPECTS, COVER_FORMATS, coverDeliverables, coverFile, plateStem, promotionPromptDoc, promptForCover } = manifest

const rel = (f) => relative(ROOT, f).split('\\').join('/')
const rev = (buf) => createHash('sha1').update(buf).digest('hex').slice(0, 12)
const revOfFile = (f) => (existsSync(f) ? rev(readFileSync(f)) : null)
const readJson = (f, fallback) => {
  try { return JSON.parse(readFileSync(f, 'utf-8')) } catch { return fallback }
}
const writeJson = (f, v) => {
  mkdirSync(dirname(f), { recursive: true })
  writeFileSync(f, `${JSON.stringify(v, null, 2)}\n`, 'utf-8')
}
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }
const dataUrl = (file) => `data:${MIME[extname(file).toLowerCase()] ?? 'image/png'};base64,${readFileSync(file).toString('base64')}`

const wanted = opt.only ? new Set(opt.only.split(',').map((s) => s.trim()).filter(Boolean)) : null
const unknown = wanted ? [...wanted].filter((id) => !COVER_ASPECTS.some((a) => a.id === id)) : []
if (unknown.length) {
  console.error(`--only ${unknown.join(', ')}: no such aspect. Known: ${COVER_ASPECTS.map((a) => a.id).join(', ')}`)
  process.exit(2)
}
const aspects = COVER_ASPECTS.filter((a) => !wanted || wanted.has(a.id))

// ─── 1. The prompt document ─────────────────────────────────────────────────
//
// The manifest owns the TEXT: the prompt pasted by hand and the prompt this
// tool sends have to be one string.

const doc = promotionPromptDoc()
const docCurrent = existsSync(DOC) && readFileSync(DOC, 'utf-8') === doc
if (opt.check) {
  if (docCurrent) {
    console.log(`  = ${rel(DOC)}  unchanged`)
    process.exit(0)
  }
  console.error(`  ! ${rel(DOC)} is out of date — run pnpm art:promotion --plates`)
  process.exit(1)
}
mkdirSync(SHEETS, { recursive: true })
if (docCurrent) {
  console.log(`  = ${rel(DOC)}  unchanged`)
} else {
  writeFileSync(DOC, doc, 'utf-8')
  console.log(`  ✓ ${rel(DOC)}  ${(doc.length / 1024).toFixed(0)} kB`)
}

// ─── Headless Chrome, for every pixel operation ─────────────────────────────

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium'
]
let browser = null
let canvasPage = null
const canvas = async () => {
  if (canvasPage) return canvasPage
  const { chromium } = createRequire(join(ROOT, 'package.json'))('playwright-core')
  const executablePath = process.env.CHROME_PATH ?? CHROME_CANDIDATES.find((p) => existsSync(p))
  if (!executablePath) throw new Error('No Chrome found — set CHROME_PATH')
  // Its own throwaway profile: never the Art Desk's signed-in Gemini window.
  browser = await chromium.launch({ executablePath, headless: true })
  canvasPage = await browser.newPage()
  return canvasPage
}
const closeCanvas = async () => { await browser?.close().catch(() => {}) }

// ─── 2. The plates ──────────────────────────────────────────────────────────
//
// The game's own backdrop, cover-fitted; a glow pooled at the focus; the cast
// back to front; a vignette. Half the cast deliberately hangs off an edge —
// a cover whose subjects all sit politely inside the frame reads as a product
// shot — and a canvas clips that for free.

const buildPlate = async (aspect) => {
  const missing = []
  const src = (p) => {
    const f = join(PUBLIC, p)
    if (!existsSync(f)) { missing.push(p); return null }
    return dataUrl(f)
  }
  const backdrop = src(aspect.backdrop)
  if (!backdrop) throw new Error(`the cover backdrop ${aspect.backdrop} is missing`)
  const layers = aspect.layers.map((l) => ({ ...l, url: src(l.src) })).filter((l) => l.url)
  const page = await canvas()
  const b64 = await page.evaluate(async ({ W, H, backdrop, layers, focus }) => {
    const load = async (url) => { const im = new Image(); im.src = url; await im.decode(); return im }
    const c = document.createElement('canvas')
    c.width = W; c.height = H
    const g = c.getContext('2d')
    g.imageSmoothingQuality = 'high'
    const bg = await load(backdrop)
    const s = Math.max(W / bg.width, H / bg.height)
    g.drawImage(bg, (W - bg.width * s) / 2, (H - bg.height * s) / 2, bg.width * s, bg.height * s)
    const fx = focus.x * W, fy = focus.y * H, R = Math.hypot(W, H)
    const glow = g.createRadialGradient(fx, fy, 0, fx, fy, R * 0.4)
    glow.addColorStop(0, 'rgba(255,214,140,0.55)')
    glow.addColorStop(0.55, 'rgba(255,150,70,0.16)')
    glow.addColorStop(1, 'rgba(255,150,70,0)')
    g.fillStyle = glow
    g.fillRect(0, 0, W, H)
    const short = Math.min(W, H)
    for (const l of layers) {
      const im = await load(l.url)
      const w = l.size * short, h = w * im.height / im.width
      g.save()
      g.globalAlpha = l.opacity ?? 1
      g.translate(l.cx * W, l.cy * H)
      g.rotate(((l.rotate ?? 0) * Math.PI) / 180)
      if (l.flip) g.scale(-1, 1)
      g.drawImage(im, -w / 2, -h / 2, w, h)
      g.restore()
    }
    const vig = g.createRadialGradient(fx, fy, R * 0.22, fx, fy, R * 0.62)
    vig.addColorStop(0, 'rgba(12,10,30,0)')
    vig.addColorStop(1, 'rgba(12,10,30,0.6)')
    g.fillStyle = vig
    g.fillRect(0, 0, W, H)
    return c.toDataURL('image/png').split(',')[1]
  }, { W: aspect.plate.w, H: aspect.plate.h, backdrop, layers, focus: aspect.focus })
  return { png: Buffer.from(b64, 'base64'), missing }
}

const plateFile = (aspect) => join(SHEETS, `${plateStem(aspect)}.png`)

console.log('\nplates')
const plates = new Map()
for (const aspect of aspects) {
  const file = plateFile(aspect)
  const { png, missing } = await buildPlate(aspect)
  const before = existsSync(file) ? readFileSync(file) : null
  // A byte-identical plate keeps its file: the plate's revision decides whether
  // a painting is stale, and rewriting it would mark every cover for a repaint.
  if (!before?.equals(png)) writeFileSync(file, png)
  plates.set(aspect.id, { file, rev: rev(png) })
  const note = missing.length ? `  (${missing.length} sprite(s) missing: ${missing.join(', ')})` : ''
  console.log(`  ${before?.equals(png) ? '=' : '✓'} ${rel(file)}  ${aspect.plate.w}x${aspect.plate.h}${note}`)
}

if (opt.plates) {
  await closeCanvas()
  console.log('\n--plates: stopping before the painter.')
  process.exit(0)
}

// ─── 3. The masters ─────────────────────────────────────────────────────────
//
// One generation per aspect family, through the Art Desk's own Gemini window,
// throttle and shared allowance ledger. The receipt records the PLATE revision
// a master was painted against and the master's own hash.

const receipt = readJson(RECEIPT, { files: {} })
receipt.files ??= {}

const masterOf = (aspect) => {
  const stem = plateStem(aspect)
  if (!existsSync(PAINTED)) return null
  const f = readdirSync(PAINTED).find((n) => /\.(png|jpe?g|webp)$/i.test(n) && n.replace(/\.[^.]+$/, '') === stem)
  return f ? join(PAINTED, f) : null
}

/** `paint` · `stale` · `ok` — what each family needs before anything is cut. */
const needs = (aspect) => {
  const master = masterOf(aspect)
  if (!master) return { state: 'paint', why: 'nothing painted yet', master: null }
  const line = receipt.files[basename(master)]
  const own = revOfFile(master)
  if (line?.painting && line.painting !== own) return { state: 'ok', why: 're-rolled by hand', master }
  const plateRev = plates.get(aspect.id)?.rev
  if (line?.plate && plateRev && line.plate !== plateRev) {
    return { state: 'stale', why: `the plate changed (${line.plate} → ${plateRev})`, master }
  }
  return { state: 'ok', why: 'painted', master }
}

const paintQueue = aspects
  .map((aspect) => ({ aspect, ...needs(aspect) }))
  .filter((j) => opt.force || j.state !== 'ok')

let painterError = null
let painted = 0

if (generate && paintQueue.length) {
  const { loadConfig } = await import(pathToFileURL(join(ROOT, 'scripts', 'art', 'art-desk', 'config.mjs')).href)
  const { Gemini } = await import(pathToFileURL(join(ROOT, 'scripts', 'art', 'art-desk', 'gemini.mjs')).href)
  const { countGeneration, usedOnAccount, usedToday } = await import(pathToFileURL(join(ROOT, 'scripts', 'art', 'art-desk', 'usage.mjs')).href)
  const cfg = loadConfig(ROOT)
  const g = cfg.gemini
  const accountCap = g.accountCap ?? Infinity
  const painter = new Gemini({
    root: ROOT, profileDir: g.profileDir, url: g.url, chrome: g.chrome, chromeArgs: g.chromeArgs,
    log: (line, level) => console.log(`    ${level === 'err' ? '! ' : ''}${line}`)
  })

  console.log(`\npainting ${paintQueue.length} cover${paintQueue.length === 1 ? '' : 's'}`
    + `  (${usedToday()} generations today, cap ${g.dailyCap})`)

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  let consecutive = 0
  for (const [i, job] of paintQueue.entries()) {
    if (usedOnAccount() >= accountCap) {
      painterError = `this account has had ${usedOnAccount()} generations (cap ${accountCap}) — switch accounts in the Art Desk, then run this again`
      break
    }
    if (usedToday() >= g.dailyCap) {
      painterError = `daily cap reached (${usedToday()}/${g.dailyCap})`
      break
    }
    if (i > 0) {
      const gap = Math.round(g.gapSeconds + Math.random() * g.jitterSeconds)
      console.log(`  … waiting ${gap} s before the next generation`)
      await sleep(gap * 1000)
    }
    const plate = plates.get(job.aspect.id)
    console.log(`  → ${job.aspect.id} (${job.why})`)
    let last = ''
    try {
      countGeneration()
      const { bytes } = await painter.paint({
        refFile: plate.file,
        prompt: promptForCover(job.aspect),
        timeoutMs: g.timeoutSeconds * 1000,
        onPhase: (phase, quiet) => {
          if (quiet && phase === last) return
          last = phase
          console.log(`    ${phase}`)
        }
      })
      mkdirSync(PAINTED, { recursive: true })
      const type = bytes.subarray(0, 4).toString('hex') === '89504e47' ? 'png'
        : bytes.subarray(0, 2).toString('hex') === 'ffd8' ? 'jpg' : 'webp'
      const dest = join(PAINTED, `${plateStem(job.aspect)}.${type}`)
      // A replaced master is archived, never dropped: the one that came back
      // worse is the one you want back.
      for (const old of readdirSync(PAINTED)) {
        if (/\.(png|jpe?g|webp)$/i.test(old) && old.replace(/\.[^.]+$/, '') === plateStem(job.aspect)) {
          const to = join(PAINTED, 'replaced', `${old.replace(/\.[^.]+$/, '')}.${Date.now()}${extname(old)}`)
          mkdirSync(dirname(to), { recursive: true })
          renameSync(join(PAINTED, old), to)
          delete receipt.files[old]
        }
      }
      writeFileSync(dest, bytes)
      receipt.files[basename(dest)] = { plate: plate.rev, painting: rev(bytes), at: new Date().toISOString() }
      writeJson(RECEIPT, receipt)
      console.log(`    ✓ ${rel(dest)}  ${type}, ${(bytes.length / 1024).toFixed(0)} kB`)
      painted++
      consecutive = 0
    } catch (e) {
      consecutive++
      console.log(`    ! ${job.aspect.id} failed: ${e.message}`)
      if (['QUOTA', 'SIGNED_OUT', 'CONSENT', 'BROWSER'].includes(e.code)) {
        painterError = `${e.code}: ${e.message}`
        break
      }
      if (consecutive >= g.maxConsecutiveFailures) {
        painterError = `${consecutive} failures in a row — stopping rather than spending the allowance on the same problem`
        break
      }
    }
  }
  if (!opt['keep-window']) await painter.closeWindow().catch(() => {})
} else if (paintQueue.length) {
  console.log(`\n${paintQueue.length} cover(s) have no current painting; --no-generate, so the plate is used instead.`)
}

// ─── 4. The deliverables ────────────────────────────────────────────────────
//
// Every size cut from its OWN family's master (or, failing that, its plate),
// `cover`-fitted: the plate is already at the deliverable's aspect, so the crop
// only absorbs a return that came back 1376x768 when 16:9 was asked for. A big
// downscale is stepped in halves — one bilinear pass from 2048 to 512 aliases.

const rendered = readJson(RENDERED, { files: {} })
rendered.files ??= {}

const sourceFor = (aspect) => {
  const master = masterOf(aspect)
  return master
    ? { file: master, from: 'painted', rev: revOfFile(master) }
    : { file: plateFile(aspect), from: 'plate', rev: plates.get(aspect.id)?.rev ?? revOfFile(plateFile(aspect)) }
}

const cutCover = async (srcFile, w, h, format) => {
  const page = await canvas()
  const b64 = await page.evaluate(async ({ url, w, h, mime }) => {
    const im = new Image(); im.src = url; await im.decode()
    // The centred crop of the source at the target's aspect.
    const s = Math.min(im.width / w, im.height / h)
    const cw = w * s, ch = h * s
    let src = im, sx = (im.width - cw) / 2, sy = (im.height - ch) / 2, sw = cw, sh = ch
    while (sw / 2 >= w && sh / 2 >= h) {
      const step = document.createElement('canvas')
      step.width = Math.round(sw / 2); step.height = Math.round(sh / 2)
      const sg = step.getContext('2d')
      sg.imageSmoothingQuality = 'high'
      sg.drawImage(src, sx, sy, sw, sh, 0, 0, step.width, step.height)
      src = step; sx = 0; sy = 0; sw = step.width; sh = step.height
    }
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    const g = c.getContext('2d')
    g.imageSmoothingQuality = 'high'
    g.fillStyle = '#0c0a1e'
    g.fillRect(0, 0, w, h)
    g.drawImage(src, sx, sy, sw, sh, 0, 0, w, h)
    return c.toDataURL(mime, 0.92).split(',')[1]
  }, { url: dataUrl(srcFile), w, h, mime: format === 'jpg' ? 'image/jpeg' : 'image/webp' })
  return Buffer.from(b64, 'base64')
}

mkdirSync(OUT, { recursive: true })
console.log('\ncovers')
const pending = []
let cut = 0
const sources = new Map()
for (const { aspect, size } of coverDeliverables()) {
  if (wanted && !wanted.has(aspect.id)) continue
  const src = sources.get(aspect.id) ?? sourceFor(aspect)
  sources.set(aspect.id, src)
  for (const format of COVER_FORMATS) {
    const name = coverFile(size, format)
    const file = join(OUT, name)
    const stamp = `${src.rev}:${size.w}x${size.h}:${format}`
    const seen = rendered.files[name]
    if (!opt.force && existsSync(file) && seen?.stamp === stamp) {
      console.log(`  = ${name}  unchanged (${src.from})`)
      if (!seen.packed) pending.push(file)
      continue
    }
    const buf = await cutCover(src.file, size.w, size.h, format)
    writeFileSync(file, buf)
    rendered.files[name] = { stamp, packed: false }
    pending.push(file)
    cut++
    console.log(`  ✓ ${name}  ${(buf.length / 1024).toFixed(0)} kB  (${src.from})`)
  }
}
await closeCanvas()
writeJson(RENDERED, rendered)

// ─── 5. Compress, when this project has the compressor ─────────────────────
//
// `--fresh --only <what was just written>`: these are NEW originals, so any
// backup they have is from an older cut and compressing FROM it would ship the
// old cover. Two facts per file (source stamp + `packed`), so a run that skipped
// compression re-queues the file instead of booking it as done forever.

const run = (argv) => new Promise((res) => {
  const [cmd, ...args] = argv
  const child = spawn(cmd === 'node' ? process.execPath : cmd, args, { cwd: ROOT, stdio: 'inherit' })
  child.on('close', (code) => res(code))
  child.on('error', () => res(-1))
})

let compressed = 0
if (pending.length && existsSync(COMPRESSOR)) {
  console.log(`\ncompressing ${pending.length} file(s)`)
  const code = await run([
    'node', rel(COMPRESSOR), 'src/assets/promotion', '--max-effort',
    '--backup-dir', 'src/assets/promotion-backup', '--fresh', '--only', pending.map(rel).join(',')
  ])
  if (code !== 0) {
    console.error(`\nthe compressor failed (exit ${code}) — the deliverables are written but not compressed`)
    process.exit(1)
  }
  for (const f of pending) rendered.files[basename(f)].packed = true
  writeJson(RENDERED, rendered)
  compressed = pending.length
} else if (pending.length) {
  console.log(`\n${pending.length} file(s) not compressed — no scripts/compress-images.mjs in this project (they ship at q0.92)`)
}

// ─── 6. What stands ─────────────────────────────────────────────────────────

const MARKS = { ok: '✓', stale: '!', paint: '·' }
const rows = COVER_ASPECTS.map((a) => {
  if (!plates.has(a.id)) plates.set(a.id, { file: plateFile(a), rev: revOfFile(plateFile(a)) })
  const n = needs(a)
  const src = sources.get(a.id) ?? sourceFor(a)
  return {
    id: a.id,
    label: a.label,
    mark: MARKS[n.state],
    state: n.state === 'ok' ? n.why : `${n.why} — the ${src.from} is shipping`,
    from: src.from,
    sizes: a.sizes.map((s) => `${s.w}x${s.h}`).join(', ')
  }
})
const tally = rows.reduce((t, r) => ({ ...t, [r.mark]: (t[r.mark] ?? 0) + 1 }), {})

writeFileSync(STATUS, [
  '# Promotion status — generated by `pnpm art:promotion`',
  '',
  `**${tally['✓'] ?? 0} painted · ${tally['!'] ?? 0} need a repaint · ${tally['·'] ?? 0} still the plate**`,
  '',
  '| | Aspect | Cuts | Shipping | State |',
  '| --- | --- | --- | --- | --- |',
  ...rows.map((r) => `| ${r.mark} | **${r.id}** ${r.label} | \`${r.sizes}\` | ${r.from} | ${r.state} |`),
  '',
  '* **✓** painted from the plate that is on disk now.',
  '* **!** painted from a plate that has since been rebuilt — `pnpm art:promotion` re-rolls it.',
  '* **·** nothing painted; the deliverables are cut from the plate.',
  '',
  'Every cover is painted without text, logo or interface — see `src/game/promotionSheet.ts`.',
  ''
].join('\n'), 'utf-8')

console.log('')
for (const r of rows) console.log(`  ${r.mark} ${r.id.padEnd(5)} ${r.sizes.padEnd(28)} ${r.from.padEnd(7)} ${r.state}`)
console.log(`\n${painted} painted, ${cut} cut, ${compressed} compressed — ${rel(STATUS)} written`)

if (painterError) {
  console.error(`\nthe painter stopped: ${painterError}`)
  process.exit(1)
}
