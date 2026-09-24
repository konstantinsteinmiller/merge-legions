/**
 * ─── QA for every sound Merge Legions can trigger — measured, not by ear ─────
 *
 *     pnpm sfx:qa            # table + checks; exits 1 on any violation
 *     pnpm sfx:qa --md       # the same table as markdown (for sound-todo.md)
 *
 * The set is every name the game calls (read from the source by
 * `legion-sfx-calls.mjs`) plus every file in `legion-sfx-manifest.mjs`. Per file:
 *
 *   loudness    `event` (loudness.mjs) within ±1 LU of its category target
 *               (kept files: max-momentary within ±1 LU of their own target)
 *   true peak   ≤ −1.0 dBTP (ffmpeg ebur128, 4× oversampled)
 *   lead        < 5 ms before the signal reaches −48 dB re its peak (kept files
 *               with a `softStart` swell pinned to a visual are reported, not failed)
 *   DC          |mean| < 0.001
 *   edges       first sample |x| < 0.01, last 5 ms RMS < −50 dBFS (no clicks)
 *   format      Vorbis, 44.1 kHz, mono
 *   size        ≤ 20 kB (≤ 36 kB for sounds longer than 1.5 s)
 *   shipped     the file exists, no SFX_FALLBACKS placeholder covers it, and no
 *               two names ship byte-identical files
 *
 * The mix, at the real call-site gains (E = event + 20·log10(gain)):
 *   • merge-pop ≥ every frequent combat sound + 3 dB   (a merge is never buried)
 *   • new-tier-reveal ≥ merge-pop + 2 dB (max momentary — the reveal lands bigger)
 *   • the fanfares/stingers ≥ every frequent combat sound + 3 dB
 *   • the shop's hands (tap, move, land, buy, tick) ≤ merge-pop − 3 dB
 *
 * Distinguishable: the frequent sounds' spectral shapes + envelopes are compared
 * pairwise; two different families may not be near-twins (similarity > 0.95),
 * and a family's variants may not be clones (> 0.995).
 */

import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

if (!process.env.FFMPEG) {
  try { process.env.FFMPEG = createRequire(import.meta.url)('ffmpeg-static') } catch { /* PATH */ }
}
const { FFMPEG, decodeMono, loudness } = await import('./sfx-stats.mjs')
const { measure, leadingSilenceMs, edgeRms } = await import('./loudness.mjs')
const { SET, KEPT, TOLERANCE, TRUE_PEAK_CEILING, targetFor } = await import('./legion-sfx-manifest.mjs')
const { legionNames, ROOT } = await import('./legion-sfx-calls.mjs')

const HERE = dirname(fileURLToPath(import.meta.url))
const DIR = resolve(HERE, '../../public/audio/sfx')
const SR = 44100
const md = process.argv.includes('--md')

// ─── Which names ────────────────────────────────────────────────────────────
const called = legionNames()
const names = [...new Set([...called.keys(), ...Object.keys(SET), ...Object.keys(KEPT)])].sort()
const fallbackSrc = readFileSync(join(ROOT, 'src/use/useSound.ts'), 'utf-8')
const fbBlock = /export const SFX_FALLBACKS[^{]*\{([\s\S]*?)\n\}/.exec(fallbackSrc)?.[1] ?? ''
const FALLBACKS = new Set([...fbBlock.matchAll(/'([a-z0-9-]+)':\s*'[a-z0-9-]+'/g)].map((m) => m[1]))

const failures = []
const fail = (name, what) => failures.push(`${name}: ${what}`)

// ─── Per-file measurements ──────────────────────────────────────────────────
const streamInfo = (file) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', file], { encoding: 'utf-8' })
  return /Audio:\s*([^\n]+)/.exec(r.stderr)?.[1] ?? ''
}

const rows = []
const pcmOf = new Map()
const hashes = new Map()
for (const name of names) {
  const file = join(DIR, `${name}.ogg`)
  if (!existsSync(file)) { fail(name, 'no file ships'); continue }
  if (FALLBACKS.has(name)) fail(name, 'still listed in SFX_FALLBACKS (plays a placeholder until probed)')
  const bytes = readFileSync(file)
  const h = createHash('md5').update(bytes).digest('hex')
  if (hashes.has(h)) fail(name, `byte-identical to ${hashes.get(h)}`)
  else hashes.set(h, name)
  const pcm = decodeMono(file, SR)
  pcmOf.set(name, pcm)
  const m = measure(pcm, SR)
  const tp = loudness(file).truePeak
  const lead = leadingSilenceMs(pcm, SR)
  const edge = edgeRms(pcm, SR, 5)
  const info = streamInfo(file)
  const size = statSync(file).size
  const t = targetFor(name)
  const value = t ? (t.metric === 'momentary' ? m.momentary : m.event) : m.event
  const row = { name, cat: KEPT[name] ? 'kept' : SET[name] ?? '?', dur: m.duration, integrated: m.integrated, event: m.event, momentary: m.momentary, tp, lead, dc: m.dc, x0: Math.abs(pcm[0] ?? 0), tail: edge.tail, size, target: t, value, info }
  rows.push(row)

  if (!t) fail(name, 'called by the game but not in legion-sfx-manifest.mjs')
  else if (Math.abs(value - t.value) > TOLERANCE) fail(name, `${t.metric} ${value.toFixed(1)} LUFS, target ${t.value} ±${TOLERANCE}`)
  if (!(tp <= TRUE_PEAK_CEILING)) fail(name, `true peak ${tp} dBTP > ${TRUE_PEAK_CEILING}`)
  if (!(lead < 5) && !KEPT[name]?.softStart) fail(name, `leading silence ${lead.toFixed(1)} ms`)
  if (Math.abs(m.dc) >= 0.001) fail(name, `DC offset ${m.dc.toExponential(1)}`)
  if (row.x0 >= 0.01) fail(name, `starts on a step (|x0| = ${row.x0.toFixed(3)}) — a click`)
  if (!(edge.tail < -50)) fail(name, `ends on ${edge.tail.toFixed(1)} dBFS (last 5 ms) — a click`)
  if (!/vorbis/.test(info) || !/44100 Hz/.test(info) || !/mono/.test(info)) fail(name, `format ${info}`)
  const cap = m.duration > 1.5 ? 36 * 1024 : 20 * 1024
  if (size > cap) fail(name, `${(size / 1024).toFixed(1)} kB > ${cap / 1024} kB`)
}

// ─── Mix hierarchy at the call-site gains ───────────────────────────────────
const byName = new Map(rows.map((r) => [r.name, r]))
const gainDb = (n) => 20 * Math.log10(called.get(n)?.gain || 1e-9)
const E = (n) => (byName.get(n)?.event ?? -Infinity) + gainDb(n)
const EM = (n) => (byName.get(n)?.momentary ?? -Infinity) + gainDb(n)
const frequentCombat = [...called.keys()].filter((n) => /^(hit-|clash-|unit-shot-)/.test(n) || ['crit', 'stun', 'enemy-death', 'fighter-death', 'chain-zap', 'heal-tick', 'shield-up'].includes(n))
const stingers = ['victory', 'defeat', 'crown-fanfare', 'fight-horn', 'boss-incoming', 'league-up']
const hands = ['ui-tap', 'unit-move', 'unit-spawn', 'deploy-land', 'combo-tick', 'ui-buy']
const maxOf = (list, f) => list.reduce((best, n) => (f(n) > best.v ? { n, v: f(n) } : best), { n: null, v: -Infinity })
const minOf = (list, f) => list.reduce((best, n) => (f(n) < best.v ? { n, v: f(n) } : best), { n: null, v: Infinity })
const loudHit = maxOf(frequentCombat, E)
const rules = [
  { rule: 'merge-pop ≥ loudest frequent combat sound + 3 dB', ok: E('merge-pop') >= loudHit.v + 3, detail: `merge-pop ${E('merge-pop').toFixed(1)} vs ${loudHit.n} ${loudHit.v.toFixed(1)}` },
  { rule: 'new-tier-reveal ≥ merge-pop + 2 dB (max momentary)', ok: EM('new-tier-reveal') >= EM('merge-pop') + 2, detail: `reveal ${EM('new-tier-reveal').toFixed(1)} vs merge ${EM('merge-pop').toFixed(1)}` },
  (() => { const q = minOf(stingers, E); return { rule: 'every fanfare/stinger ≥ loudest frequent combat sound + 3 dB', ok: q.v >= loudHit.v + 3, detail: `quietest ${q.n} ${q.v.toFixed(1)} vs ${loudHit.n} ${loudHit.v.toFixed(1)}` } })(),
  (() => { const q = maxOf(hands, E); return { rule: "the shop's hands ≤ merge-pop − 3 dB", ok: q.v <= E('merge-pop') - 3, detail: `loudest ${q.n} ${q.v.toFixed(1)} vs merge-pop ${E('merge-pop').toFixed(1)}` } })()
]
for (const r of rules) if (!r.ok) fail('mix', `${r.rule} — ${r.detail}`)

// ─── Distinguishable ────────────────────────────────────────────────────────
const fft = (re, im) => {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]] }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(a * k), s = Math.sin(a * k)
        const ur = re[i + k], ui = im[i + k]
        const vr = re[i + k + len / 2] * c - im[i + k + len / 2] * s
        const vi = re[i + k + len / 2] * s + im[i + k + len / 2] * c
        re[i + k] = ur + vr; im[i + k] = ui + vi
        re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi
      }
    }
  }
}
const N = 2048
const MEL = 40
const mel = (f) => 2595 * Math.log10(1 + f / 700)
const melEdges = Array.from({ length: MEL + 2 }, (_, i) => { const m = mel(50) + ((mel(16000) - mel(50)) * i) / (MEL + 1); return 700 * (Math.pow(10, m / 2595) - 1) })
const features = (pcm) => {
  const spec = new Float64Array(MEL)
  let wsum = 0
  for (let s = 0; s + N <= Math.max(pcm.length, N); s += 512) {
    const re = new Float64Array(N)
    const im = new Float64Array(N)
    let e = 0
    for (let i = 0; i < N; i++) { const v = (pcm[s + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1))); re[i] = v; e += v * v }
    if (e < 1e-7) continue
    fft(re, im)
    for (let b = 0; b < MEL; b++) {
      let acc = 0
      for (let k = Math.floor((melEdges[b] * N) / SR); k <= Math.ceil((melEdges[b + 2] * N) / SR) && k < N / 2; k++) acc += re[k] * re[k] + im[k] * im[k]
      spec[b] += e * 10 * Math.log10(acc + 1e-12)
    }
    wsum += e
  }
  const sh = Array.from(spec, (v) => v / (wsum || 1))
  const env = []
  const w = Math.round(0.01 * SR)
  let peak = 1e-12
  for (let i = 0; i < 40; i++) { let a = 0; for (let j = i * w; j < (i + 1) * w; j++) a += (pcm[j] ?? 0) ** 2; env.push(a); peak = Math.max(peak, a) }
  return { sh, env: env.map((a) => Math.max(-40, 10 * Math.log10(a / peak + 1e-12))) }
}
const corr = (a, b) => {
  const ma = a.reduce((x, y) => x + y, 0) / a.length
  const mb = b.reduce((x, y) => x + y, 0) / b.length
  let n = 0, da = 0, db = 0
  for (let i = 0; i < a.length; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2 }
  return n / Math.sqrt(da * db || 1)
}
const similarity = (x, y) => 0.7 * corr(x.sh, y.sh) + 0.3 * corr(x.env, y.env)
const family = (n) => n.replace(/-\d+$/, '')
const frequent = ['ui-tap', 'ui-buy', 'ui-deny', 'unit-move', 'unit-spawn', 'deploy-land', 'combo-tick', 'reward-continue', 'merge-pop', 'win-pip', 'crit', 'stun', 'enemy-death', 'fighter-death', 'heal-tick', 'chain-zap', 'shield-up', 'clash-1', 'unit-shot-1', ...['fire', 'ice', 'stone', 'wind', 'water', 'cosmic', 'shadow', 'nature'].map((e) => `hit-${e}-1`)].filter((n) => pcmOf.has(n))
const feat = new Map([...pcmOf.entries()].filter(([n]) => frequent.includes(n) || /^(hit-|clash-|unit-shot-)/.test(n)).map(([n, p]) => [n, features(p)]))
const nearest = []
for (const a of frequent) {
  let best = { b: null, s: -Infinity }
  for (const b of frequent) {
    if (a === b || family(a) === family(b)) continue
    const s = similarity(feat.get(a), feat.get(b))
    if (s > best.s) best = { b, s }
  }
  nearest.push({ a, ...best })
  if (best.s > 0.95) fail('distinct', `${a} ≈ ${best.b} (similarity ${best.s.toFixed(3)})`)
}
const variantSims = []
for (const fam of new Set([...feat.keys()].filter((n) => /-\d+$/.test(n)).map(family))) {
  const vs = [...feat.keys()].filter((n) => family(n) === fam)
  let worst = -Infinity
  for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) worst = Math.max(worst, similarity(feat.get(vs[i]), feat.get(vs[j])))
  variantSims.push({ fam, n: vs.length, worst })
  if (worst > 0.995) fail('variants', `${fam}-* variants are near-clones (${worst.toFixed(4)})`)
}

// ─── Report ─────────────────────────────────────────────────────────────────
const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : '-')
const gainOf = (n) => called.get(n)?.gain
const cols = ['name', 'cat', 'dur s', 'I', 'event', 'M max', 'target', 'TP', 'lead ms', 'kB', 'gain', 'E']
const cell = (r) => [r.name, r.cat, r.dur.toFixed(2), f1(r.integrated), f1(r.event), f1(r.momentary), r.target ? `${r.target.metric === 'momentary' ? 'M ' : ''}${r.target.value}` : '-', f1(r.tp), r.lead.toFixed(1), (r.size / 1024).toFixed(1), gainOf(r.name) ?? '-', gainOf(r.name) ? f1(E(r.name)) : '-']
if (md) {
  console.log(`| ${cols.join(' | ')} |`)
  console.log(`|${cols.map(() => ':--').join('|')}|`)
  for (const r of rows) console.log(`| ${cell(r).join(' | ')} |`)
} else {
  const widths = [18, 8, 5, 6, 6, 6, 8, 5, 7, 5, 6, 6]
  console.log(cols.map((c, i) => (i ? c.padStart(widths[i]) : c.padEnd(widths[i]))).join(' '))
  for (const r of rows) console.log(cell(r).map((c, i) => (i ? String(c).padStart(widths[i]) : String(c).padEnd(widths[i]))).join(' '))
}
const total = rows.reduce((a, r) => a + r.size, 0)
console.log(`\n${rows.length} files · ${(total / 1024).toFixed(1)} kB · largest ${(Math.max(...rows.map((r) => r.size)) / 1024).toFixed(1)} kB · median ${(rows.map((r) => r.size).sort((a, b) => a - b)[rows.length >> 1] / 1024).toFixed(1)} kB`)
console.log('\nMix (E = event loudness + call-site gain, dB):')
for (const r of rules) console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.rule}   [${r.detail}]`)
console.log('\nDistinguishable (nearest other family among the frequent sounds; fail > 0.95):')
for (const x of nearest.sort((p, q) => q.s - p.s).slice(0, 8)) console.log(`  ${x.a.padEnd(16)} ≈ ${String(x.b).padEnd(16)} ${x.s.toFixed(3)}`)
console.log(`  variants (fail > 0.995): ${variantSims.map((v) => `${v.fam}×${v.n} ${v.worst.toFixed(3)}`).join(' · ')}`)
if (failures.length) {
  console.log(`\nFAIL — ${failures.length} violation(s):`)
  for (const f of failures) console.log(`  ✗ ${f}`)
  process.exit(1)
}
console.log('\nPASS — every check held.')
