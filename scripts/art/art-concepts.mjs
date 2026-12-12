/**
 * Paint concept mock-ups (look-direction reports) through the Art Desk's
 * Gemini window and allowance ledger. Not part of the sprite pipeline: the
 * returns land in the job file's `outDir` (a report folder), never in
 * art-sheets/painted/ or public/.
 *
 *   node scripts/art/art-concepts.mjs <jobs.mjs> [--only a,b] [--force] [--keep-window]
 *
 * A jobs module exports `outDir` and `jobs: [{ id, ref, prompt, styleRefs? }]`.
 * A job whose painting is already on disk is skipped unless --force.
 */
import { existsSync, mkdirSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: { only: { type: 'string' }, force: { type: 'boolean' }, 'keep-window': { type: 'boolean' } }
})
if (!positionals[0]) {
  console.log('usage: node scripts/art/art-concepts.mjs <jobs.mjs> [--only a,b] [--force] [--keep-window]')
  process.exit(1)
}
const mod = await import(pathToFileURL(resolve(ROOT, positionals[0])).href)
const out = resolve(ROOT, mod.outDir)
mkdirSync(out, { recursive: true })

const only = opt.only ? new Set(opt.only.split(',')) : null
const painted = (id) => readdirSync(out).find((f) => f.replace(/\.[^.]+$/, '') === id)
const queue = mod.jobs.filter((j) => (!only || only.has(j.id)) && (opt.force || !painted(j.id)))
if (!queue.length) {
  console.log('nothing to paint')
  process.exit(0)
}

const { loadConfig } = await import(pathToFileURL(join(ROOT, 'scripts', 'art', 'art-desk', 'config.mjs')).href)
const { Gemini } = await import(pathToFileURL(join(ROOT, 'scripts', 'art', 'art-desk', 'gemini.mjs')).href)
const { countGeneration, usedToday } = await import(pathToFileURL(join(ROOT, 'scripts', 'art', 'art-desk', 'usage.mjs')).href)
const g = loadConfig(ROOT).gemini
const painter = new Gemini({
  root: ROOT, profileDir: g.profileDir, url: g.url, chrome: g.chrome, chromeArgs: g.chromeArgs,
  log: (line, level) => console.log(`    ${level === 'err' ? '! ' : ''}${line}`)
})
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

console.log(`painting ${queue.length} concept(s)  (${usedToday()} generations today, cap ${g.dailyCap})`)
let failures = 0
for (const [i, job] of queue.entries()) {
  if (usedToday() >= g.dailyCap) { console.log(`daily cap reached (${usedToday()}/${g.dailyCap})`); break }
  if (i > 0) {
    const gap = Math.round(g.gapSeconds + Math.random() * g.jitterSeconds)
    console.log(`  … waiting ${gap} s`)
    await sleep(gap * 1000)
  }
  console.log(`  → ${job.id}`)
  let last = ''
  try {
    countGeneration()
    const files = job.textOnly ? [] : [...(job.styleRefs ?? []), job.ref].map((f) => resolve(ROOT, f))
    const { bytes } = await painter.paint({
      files,
      textOnly: !!job.textOnly,
      prompt: job.prompt,
      timeoutMs: g.timeoutSeconds * 1000,
      onPhase: (phase, quiet) => { if (quiet && phase === last) return; last = phase; console.log(`    ${phase}`) }
    })
    const type = bytes.subarray(0, 4).toString('hex') === '89504e47' ? 'png'
      : bytes.subarray(0, 2).toString('hex') === 'ffd8' ? 'jpg' : 'webp'
    const old = painted(job.id)
    if (old) {
      mkdirSync(join(out, 'replaced'), { recursive: true })
      renameSync(join(out, old), join(out, 'replaced', `${job.id}.${Date.now()}${extname(old)}`))
    }
    writeFileSync(join(out, `${job.id}.${type}`), bytes)
    console.log(`    ✓ ${job.id}.${type}  ${(bytes.length / 1024).toFixed(0)} kB`)
    failures = 0
  } catch (e) {
    failures++
    console.log(`    ! ${job.id} failed: ${e.code ?? ''} ${e.message}`)
    if (['QUOTA', 'SIGNED_OUT', 'CONSENT', 'BROWSER'].includes(e.code) || failures >= g.maxConsecutiveFailures) break
  }
}
if (!opt['keep-window']) await painter.closeWindow().catch(() => {})
console.log('done')
