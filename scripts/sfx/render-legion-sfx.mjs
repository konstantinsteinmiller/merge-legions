/**
 * ─── Render + master the Merge Legions SFX set ──────────────────────────────
 *
 *     pnpm sfx:legion                       # every file in legion-sfx-manifest.mjs
 *     pnpm sfx:legion hit-fire merge-pop    # just these (a prefix takes its variants)
 *     pnpm sfx:legion --dry                 # render + measure, write nothing
 *
 * For each sound: render its graph (`legion-sfx.html`) in a PRIVATE headless
 * Chrome (own temp profile + port — never a browser someone has open), then
 *
 *   1. trim   — leading silence cut to the first sample within 48 dB of the
 *               peak, a 0.5 ms raised-cosine fade-in, then 1.5 ms of silence
 *               in front: Vorbis smears a transient that starts on sample 0
 *               backwards into a click (measured: |x0| up to 0.05), and the pad
 *               gives that pre-echo somewhere quiet to land. The tail is cut
 *               10 ms after the last sample within 66 dB of the peak, with a cos²
 *               fade over its last 12 ms. No clicks, no dead air (lead ≈ 2 ms).
 *   2. level  — gain to the category's `event` loudness target (loudness.mjs),
 *   3. limit  — look-ahead peak limiter, ceiling −1.8 dBFS sample peak,
 *   4. encode — Vorbis q4, 44.1 kHz mono, bit-exact headers,
 *   5. verify — decode the .ogg, re-measure; nudge the gain until the file is
 *               within ±0.3 LU of target AND ≤ −1.0 dBTP (ffmpeg, 4× oversampled).
 *
 * `node scripts/sfx/sfx-qa.mjs` then checks the shipped set end to end.
 * Needs Chrome (`CHROME=…`) and ffmpeg with libvorbis (`FFMPEG=…`, else the
 * `ffmpeg-static` binary in node_modules). Build-time only.
 */

import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
// Prefer the pinned ffmpeg-static binary when nothing else is configured.
if (!process.env.FFMPEG) {
  try { process.env.FFMPEG = createRequire(import.meta.url)('ffmpeg-static') } catch { /* fall back to PATH */ }
}
const { decodeMono, loudness } = await import('./sfx-stats.mjs')
const { encode, renderPcm, wavFloat32, withChrome } = await import('./sfx-master.mjs')
const { measure } = await import('./loudness.mjs')
const { SET, TARGETS, TRUE_PEAK_CEILING } = await import('./legion-sfx-manifest.mjs')

const SYNTH = join(HERE, 'legion-sfx.html')
const OUT_DIR = resolve(HERE, '../../public/audio/sfx')
const SR = 44100
/** Deepest limiter gain reduction (dB) the master may use to reach a target. */
const MAX_GR = 6

// ─── Trim ───────────────────────────────────────────────────────────────────
const trim = (pcm, sr) => {
  let peak = 0
  for (let i = 0; i < pcm.length; i++) peak = Math.max(peak, Math.abs(pcm[i]))
  const headThr = peak * Math.pow(10, -48 / 20)
  const tailThr = peak * Math.pow(10, -66 / 20)
  let a = 0
  while (a < pcm.length && Math.abs(pcm[a]) < headThr) a++
  let z = pcm.length - 1
  while (z > a && Math.abs(pcm[z]) < tailThr) z--
  z = Math.min(pcm.length, z + Math.round(0.01 * sr))
  const pad = Math.round(0.0015 * sr)
  const out = new Float32Array(pad + (z - a))
  out.set(pcm.subarray(a, z), pad)
  const fin = Math.min(out.length - pad, Math.round(0.0005 * sr))
  for (let i = 0; i < fin; i++) out[pad + i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fin)
  const fout = Math.min(out.length, Math.round(0.012 * sr))
  for (let i = 0; i < fout; i++) out[out.length - 1 - i] *= Math.sin((Math.PI / 2) * (i / fout)) ** 2
  // DC: the kit's 32 Hz high-pass already removes it; subtract any residue.
  let mean = 0
  for (let i = 0; i < out.length; i++) mean += out[i]
  mean /= out.length || 1
  if (Math.abs(mean) > 1e-5) for (let i = pad; i < out.length; i++) out[i] -= mean * Math.min(1, (i - pad) / fin || 1) * Math.min(1, (out.length - 1 - i) / fout || 1)
  return { pcm: out, leadCutMs: (a / sr) * 1000 }
}

// ─── Limiter (look-ahead, reports its deepest gain reduction) ───────────────
const limit = (pcm, sr, ceilingDb, lookaheadMs = 3, releaseMs = 80) => {
  const c = Math.pow(10, ceilingDb / 20)
  const n = pcm.length
  const L = Math.max(1, Math.round((sr * lookaheadMs) / 1000))
  const need = new Float32Array(n)
  for (let i = 0; i < n; i++) need[i] = Math.min(1, c / Math.max(1e-9, Math.abs(pcm[i])))
  // Sliding-window minimum of `need` over [i, i + L) (monotonic deque).
  const hold = new Float32Array(n)
  const dq = new Int32Array(n)
  let h = 0, t = 0
  for (let i = n - 1; i >= 0; i--) {
    while (t > h && need[dq[t - 1]] >= need[i]) t--
    dq[t++] = i
    while (dq[h] >= i + L) h++
    hold[i] = need[dq[h]]
  }
  const out = new Float32Array(n)
  const rc = Math.exp(-1 / ((releaseMs / 1000) * sr))
  let sum = 0
  let g = 1
  let minG = 1
  for (let i = 0; i < n; i++) {
    sum += hold[i]
    if (i >= L) sum -= hold[i - L]
    const avg = sum / Math.min(i + 1, L)
    g = Math.min(avg, 1 - (1 - g) * rc)
    if (g < minG) minG = g
    out[i] = pcm[i] * g
  }
  // Belt and braces: the box average can undershoot on a lone spike.
  for (let i = 0; i < n; i++) if (Math.abs(out[i]) > c) out[i] = Math.sign(out[i]) * c
  return { out, grDb: -20 * Math.log10(minG) }
}

const scale = (pcm, db) => {
  const k = Math.pow(10, db / 20)
  const o = new Float32Array(pcm.length)
  for (let i = 0; i < pcm.length; i++) o[i] = pcm[i] * k
  return o
}

// ─── Master one sound ───────────────────────────────────────────────────────
const masterOne = (name, pcmRaw, work, dry) => {
  const target = TARGETS[SET[name]]
  const { pcm, leadCutMs } = trim(pcmRaw, SR)
  const raw = measure(pcm, SR)
  let gainDb = target - raw.event
  let ceiling = -1.8
  const out = dry ? join(work, `${name}.ogg`) : join(OUT_DIR, `${name}.ogg`)
  let last = null
  for (let attempt = 0; attempt < 7; attempt++) {
    let lim = limit(scale(pcm, gainDb), SR, ceiling)
    // Never buy loudness with a crushed transient: past MAX_GR the sound's
    // crest factor is a DESIGN problem — keep the file honest and let the QA fail.
    while (lim.grDb > MAX_GR) {
      gainDb -= lim.grDb - MAX_GR
      lim = limit(scale(pcm, gainDb), SR, ceiling)
    }
    const wav = join(work, 'm.wav')
    writeFileSync(wav, wavFloat32(lim.out, SR))
    encode(wav, out)
    const dec = measure(decodeMono(out, SR), SR)
    const tp = loudness(out).truePeak
    last = { dec, tp, gr: lim.grDb }
    const off = dec.event - target
    const tpOver = tp - TRUE_PEAK_CEILING
    if (Math.abs(off) <= 0.3 && tpOver <= 0) break
    if (tpOver > 0) ceiling -= tpOver + 0.15
    gainDb -= off
  }
  return { name, target, raw, crest: raw.samplePeak - raw.event, gainDb, leadCutMs, ...last, bytes: statSync(out).size }
}

// ─── Main ───────────────────────────────────────────────────────────────────
const args = process.argv.slice(2)
const dry = args.includes('--dry')
const asked = args.filter((a) => !a.startsWith('--'))
const all = Object.keys(SET)
const names = asked.length ? all.filter((n) => asked.some((a) => n === a || n.startsWith(`${a}-`))) : all
if (!names.length) throw new Error(`nothing matches ${asked.join(' ')}`)

const work = mkdtempSync(join(tmpdir(), 'legion-sfx-'))
const renders = await withChrome(SYNTH, async (evaluate) => {
  const have = new Set(await evaluate('window.SFX_NAMES'))
  const missing = names.filter((n) => !have.has(n))
  if (missing.length) throw new Error(`no recipe in legion-sfx.html for: ${missing.join(', ')}`)
  const out = {}
  for (const n of names) out[n] = await renderPcm(evaluate, { name: n })
  return out
})

const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : '-')
console.log(`${'name'.padEnd(18)} ${'cat'.padEnd(8)} ${'target'.padStart(6)} ${'raw'.padStart(6)} ${'crest'.padStart(6)} ${'gain'.padStart(6)} ${'GR dB'.padStart(6)} ${'event'.padStart(6)} ${'M'.padStart(6)} ${'TP'.padStart(5)} ${'dur'.padStart(5)} ${'kB'.padStart(5)}`)
for (const n of names) {
  const r = masterOne(n, renders[n].pcm, work, dry)
  console.log(`${n.padEnd(18)} ${SET[n].padEnd(8)} ${f1(r.target).padStart(6)} ${f1(r.raw.event).padStart(6)} ${f1(r.crest).padStart(6)} ${f1(r.gainDb).padStart(6)} ${f1(r.gr).padStart(6)} ${f1(r.dec.event).padStart(6)} ${f1(r.dec.momentary).padStart(6)} ${f1(r.tp).padStart(5)} ${r.dec.duration.toFixed(2).padStart(5)} ${(r.bytes / 1024).toFixed(1).padStart(5)}`)
}
try { rmSync(work, { recursive: true, force: true }) } catch { /* temp */ }
if (!dry) console.log(`[sfx] wrote ${names.length} files to ${OUT_DIR} — now run: node scripts/sfx/sfx-qa.mjs`)
