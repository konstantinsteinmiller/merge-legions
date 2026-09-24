#!/usr/bin/env node
// Measure the rendered loop — the "ears" of the critique loop.
//
//  • loudness: my BS.1770 meter (circular) AND ffmpeg ebur128 (independent),
//    true peak, LRA — on the WAV master and on the decoded OGG
//  • the OGG decodes to EXACTLY the loop length (no encoder padding)
//  • seam: click (2nd difference), RMS step, spectral step and ambience step
//    across sample L-1 → 0, each ranked against the same measure at every
//    other point of the track (a seam is fine when it is not an outlier)
//  • section table: short-term loudness and spectral balance per section
//  • images: full spectrogram, loudness-over-time, and a spectrogram zoom
//    across the loop point (last 4 s + first 4 s, as the player hears it)
//
//   node analyze.mjs

import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, statSync, existsSync, mkdirSync, copyFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as D from './dsp.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..', '..')
const OUT = join(HERE, 'out')
const ffmpeg = createRequire(join(ROOT, 'package.json'))('ffmpeg-static')
const SR = 44100
const BPM = 104; const SPB = 60 / BPM
const SECTIONS = [['Intro', 1, 3], ['A theme', 3, 11], ['B planning', 11, 19], ['C rise (Bm)', 19, 27], ['D final statement', 27, 35], ['Tail', 35, 39]]
const barS = (bar) => (bar - 1) * 4 * SPB

function decode (file) {
  const raw = execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', file, '-f', 'f32le', '-acodec', 'pcm_f32le', '-ac', '2', '-ar', String(SR), '-'], { maxBuffer: 1 << 30 })
  const f = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)
  const n = f.length / 2; const L = new Float32Array(n); const R = new Float32Array(n)
  for (let i = 0; i < n; i++) { L[i] = f[2 * i]; R[i] = f[2 * i + 1] }
  return [L, R]
}
function ebur128Summary (file) {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'])
  const txt = r.stderr.toString()
  const sm = txt.slice(txt.lastIndexOf('Summary'))
  const num = (re) => { const m = re.exec(sm); return m ? Number(m[1]) : null }
  return { I: num(/I:\s+(-?[\d.]+) LUFS/), LRA: num(/LRA:\s+([\d.]+) LU/), TP: num(/Peak:\s+(-?[\d.]+) dBFS/) }
}


// ─── percentile helpers ─────────────────────────────────────────────────────
const rank = (arr, v) => { let c = 0; for (const a of arr) if (a < v) c++; return (100 * c) / arr.length }

/** Seam metrics for a loop [L, R]; every metric is ranked against the whole track. */
function seamMetrics ([Lc, Rc]) {
  const n = Lc.length
  const out = {}
  // 1) click: |2nd difference| at the two samples around the seam vs everywhere
  const d2 = (x, i) => Math.abs(x[(i + 1) % n] - 2 * x[i] + x[(i - 1 + n) % n])
  const all = new Float32Array(n)
  for (let i = 0; i < n; i++) all[i] = Math.max(d2(Lc, i), d2(Rc, i))
  const seamD2 = Math.max(all[n - 1], all[0])
  // local context: 99th percentile of |d2| within ±20 ms (excluding the seam)
  const ctx = []; const w = Math.round(0.02 * SR)
  for (let k = -w; k <= w; k++) if (Math.abs(k) > 2) ctx.push(all[(k + n) % n])
  ctx.sort((a, b) => a - b)
  const sorted = Float32Array.from(all).sort()
  out.click = {
    seamSecondDiff: +seamD2.toExponential(3),
    localP99: +ctx[Math.floor(ctx.length * 0.99)].toExponential(3),
    ratioToLocalP99: +(seamD2 / ctx[Math.floor(ctx.length * 0.99)]).toFixed(3),
    globalPercentile: +((100 * lowerBound(sorted, seamD2)) / n).toFixed(2)
  }
  // 2) RMS step between adjacent 20 ms windows
  const win = Math.round(0.02 * SR)
  const rms = (s) => { let e = 0; for (let i = 0; i < win; i++) { const j = (s + i + n) % n; e += Lc[j] * Lc[j] + Rc[j] * Rc[j] } return Math.sqrt(e / (2 * win)) }
  const steps = []
  for (let s = win; s + win <= n; s += win) steps.push(Math.abs(D.gainToDb(rms(s)) - D.gainToDb(rms(s - win))))
  const seamStep = Math.abs(D.gainToDb(rms(0)) - D.gainToDb(rms(-win)))
  out.rmsStep20ms = { seamDb: +seamStep.toFixed(3), trackMedianDb: +median(steps).toFixed(3), trackP95Db: +pct(steps, 95).toFixed(3), percentile: +rank(steps, seamStep).toFixed(1) }
  // 3) spectral step: mean |Δ dB| over 1/3-octave bands (60 Hz–16 kHz), 2048-sample frames
  const N = 2048
  const bands = []; for (let f = 63; f < 16000; f *= Math.pow(2, 1 / 3)) bands.push(f)
  const hann = new Float64Array(N); for (let i = 0; i < N; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)
  const spec = (start) => {
    const re = new Float64Array(N); const im = new Float64Array(N)
    for (let i = 0; i < N; i++) { const j = (start + i + n) % n; re[i] = (Lc[j] + Rc[j]) * 0.5 * hann[i] }
    D.fft(re, im)
    return bands.map((f) => {
      const lo = Math.floor((f / Math.pow(2, 1 / 6) / SR) * N); const hi = Math.max(lo + 1, Math.ceil((f * Math.pow(2, 1 / 6) / SR) * N))
      let e = 0; for (let k = lo; k < hi; k++) e += re[k] * re[k] + im[k] * im[k]
      return 10 * Math.log10(e / (hi - lo) + 1e-20)
    })
  }
  const diff = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length
  const sSteps = []
  let prev = spec(0)
  for (let s = N; s + N <= n; s += N) { const cur = spec(s); sSteps.push(diff(prev, cur)); prev = cur }
  const seamSpec = diff(spec(-N), spec(0))
  out.spectralStep = { seamDb: +seamSpec.toFixed(3), trackMedianDb: +median(sSteps).toFixed(3), trackP95Db: +pct(sSteps, 95).toFixed(3), percentile: +rank(sSteps, seamSpec).toFixed(1) }
  // 4) ambience: side-signal (L−R) level step between adjacent 100 ms windows
  const aw = Math.round(0.1 * SR)
  const side = (s) => { let e = 0; for (let i = 0; i < aw; i++) { const j = (s + i + n) % n; const d = Lc[j] - Rc[j]; e += d * d } return Math.sqrt(e / aw) }
  const aSteps = []
  for (let s = aw; s + aw <= n; s += aw) aSteps.push(Math.abs(D.gainToDb(side(s)) - D.gainToDb(side(s - aw))))
  const seamAmb = Math.abs(D.gainToDb(side(0)) - D.gainToDb(side(-aw)))
  out.ambienceStep100ms = { seamDb: +seamAmb.toFixed(3), trackMedianDb: +median(aSteps).toFixed(3), percentile: +rank(aSteps, seamAmb).toFixed(1) }
  out.pass = out.click.ratioToLocalP99 < 1.5 && out.rmsStep20ms.percentile < 95 && out.spectralStep.percentile < 95 && out.ambienceStep100ms.percentile < 95
  return out
}
function lowerBound (sorted, v) { let lo = 0; let hi = sorted.length; while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < v) lo = m + 1; else hi = m } return lo }
const median = (a) => pct(a, 50)
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] }

/** Per-section loudness + spectral balance (share of energy per band, dB). */
function sectionTable ([Lc, Rc], st, hopS) {
  const N = 4096
  const edges = [[20, 60, 'sub'], [60, 150, 'low'], [150, 500, 'low-mid'], [500, 2000, 'mid'], [2000, 6000, 'presence'], [6000, 20000, 'air']]
  const hann = new Float64Array(N); for (let i = 0; i < N; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)
  return SECTIONS.map(([name, b0, b1]) => {
    const s0 = Math.round(barS(b0) * SR); const s1 = Math.round(barS(b1) * SR)
    const e = edges.map(() => 0)
    for (let s = s0; s + N <= s1; s += N) {
      const re = new Float64Array(N); const im = new Float64Array(N)
      for (let i = 0; i < N; i++) re[i] = (Lc[s + i] + Rc[s + i]) * 0.5 * hann[i]
      D.fft(re, im)
      for (let k = 1; k < N / 2; k++) {
        const f = (k * SR) / N; const p = re[k] * re[k] + im[k] * im[k]
        const bi = edges.findIndex(([a, b]) => f >= a && f < b); if (bi >= 0) e[bi] += p
      }
    }
    const tot = e.reduce((a, b) => a + b, 0)
    const stv = st.slice(Math.floor(barS(b0) / hopS), Math.floor(barS(b1) / hopS))
    const row = { section: name, bars: `${b0}–${b1 - 1}`, time: `${barS(b0).toFixed(1)}–${barS(b1).toFixed(1)} s`, shortTermLufs: +(stv.reduce((a, b) => a + b, 0) / stv.length).toFixed(1) }
    edges.forEach(([, , lab], i) => { row[lab] = +(10 * Math.log10(e[i] / tot)).toFixed(1) })
    return row
  })
}

// ─── Images ─────────────────────────────────────────────────────────────────
const FONT = 'C\\:/Windows/Fonts/arial.ttf'
const esc = (t) => t.replace(/:/g, '\\:').replace(/'/g, '')
function label (pngIn, pngOut, texts) {
  const filters = texts.map(([t, x, y, size = 16, color = 'white']) => `drawtext=fontfile='${FONT}':text='${esc(t)}':x=${x}:y=${y}:fontsize=${size}:fontcolor=${color}`).join(',')
  execFileSync(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', '-i', pngIn, '-vf', filters, pngOut])
}
function loudnessPlot (stats, file) {
  const W = 1600; const H = 520; const padL = 70; const padR = 20; const padT = 50; const padB = 60
  const c = D.canvas(W, H)
  const dur = stats.durationS
  const x = (t) => padL + ((W - padL - padR) * t) / dur
  const yMin = -40; const yMax = -6
  const y = (v) => padT + ((H - padT - padB) * (yMax - Math.max(yMin, Math.min(yMax, v)))) / (yMax - yMin)
  const cols = [[40, 52, 80], [34, 46, 72]]
  SECTIONS.forEach(([, b0, b1], i) => c.rect(x(barS(b0)), padT, x(barS(b1)), H - padB, cols[i % 2]))
  for (let v = yMin; v <= yMax; v += 2) c.lineTo(padL, y(v), W - padR, y(v), v % 10 === 0 ? [80, 90, 120] : [52, 62, 92])
  for (let b = 1; b <= 39; b++) c.lineTo(x(barS(b)), H - padB, x(barS(b)), H - padB + (b % 4 === 1 ? 8 : 4), [150, 160, 190])
  c.lineTo(padL, y(-16), W - padR, y(-16), [240, 200, 80], 2)
  const hop = stats.hopS
  const plot = (arr, col, th) => { for (let i = 1; i < arr.length; i++) c.lineTo(x((i - 1) * hop), y(arr[i - 1]), x(i * hop), y(arr[i]), col, th) }
  plot(stats.momentary, [110, 150, 220], 1)
  plot(stats.shortTerm, [120, 230, 140], 3)
  const tmp = file.replace(/\.png$/, '.raw.png')
  c.png(tmp)
  const texts = [
    ['Legions Theme - loudness over the loop (EBU R128)', padL, 14, 20],
    [`integrated ${stats.integratedLufs} LUFS   LRA ${stats.lra} LU   true peak ${stats.truePeakDbtp} dBTP`, W - 640, 16, 16, '#f0c850'],
    ['short-term 3 s', padL + 10, H - 26, 15, '#78e68c'], ['momentary 400 ms', padL + 150, H - 26, 15, '#6e96dc'], ['-16 LUFS target', padL + 330, H - 26, 15, '#f0c850'],
    ['time (bars, 104 BPM)', W - 220, H - 26, 15, '#a0a8c0']
  ]
  for (let v = yMin; v <= yMax; v += 10 - (v % 10 === 0 ? 0 : v % 10)) texts.push([`${v}`, 20, y(v) - 8, 14, '#a0a8c0'])
  SECTIONS.forEach(([name, b0]) => texts.push([name, x(barS(b0)) + 6, padT + 6, 15, '#dfe6ff']))
  for (const b of [1, 5, 9, 13, 17, 21, 25, 29, 33, 37]) texts.push([String(b), x(barS(b)) - 4, H - padB + 12, 12, '#a0a8c0'])
  label(tmp, file, texts)
}
/** Piano roll of the whole score, coloured by section of the orchestra. */
function pianoRoll (file) {
  const score = JSON.parse(readFileSync(join(OUT, 'legions-theme.score.json'), 'utf8'))
  const W = 1800; const H = 760; const padL = 60; const padR = 20; const padT = 44; const padB = 40
  const c = D.canvas(W, H, [14, 17, 28])
  const beats = score.loopBeats
  const x = (b) => padL + ((W - padL - padR) * b) / beats
  const lo = 24; const hi = 108
  const y = (p) => padT + ((H - padT - padB) * (hi - p)) / (hi - lo)
  const fam = (id) => /^(vln|vla)/.test(id) ? [120, 200, 255] : /^(vc|cb)/.test(id) ? [70, 140, 220] : /^pizz/.test(id) ? [150, 220, 255]
    : /^(hn|tpt|tbn|tba)/.test(id) ? [255, 170, 60] : /^(fl|ob|cl|bsn)/.test(id) ? [120, 230, 140] : /^(harp|cel|glk|mar)/.test(id) ? [230, 140, 240]
      : id === 'choir' ? [240, 240, 170] : id === 'timp' ? [240, 90, 90] : [150, 150, 150]
  const cols = [[30, 38, 60], [24, 30, 50]]
  SECTIONS.forEach(([, b0, b1], i) => c.rect(x((b0 - 1) * 4), padT, x((b1 - 1) * 4), H - padB, cols[i % 2]))
  for (let p = lo; p <= hi; p += 12) c.lineTo(padL, y(p), W - padR, y(p), [60, 70, 100])
  const tr = Object.fromEntries(score.tracks.map((t) => [t.id, t]))
  for (const n of score.notes) {
    if (tr[n.track].drum || tr[n.track].synth) continue
    const col = fam(n.track)
    const a = Math.min(1, 0.35 + n.vel / 160)
    c.rect(x(n.start), y(n.pitch) - 2, Math.max(x(n.start) + 2, x(n.start + n.dur)), y(n.pitch) + 2, col, a)
  }
  const tmp = file.replace(/\.png$/, '.raw.png'); c.png(tmp)
  const texts = [['Legions Theme - score overview (pitch vs time)', padL, 10, 20],
    ['strings', W - 760, 12, 15, '#78c8ff'], ['low strings', W - 690, 12, 15, '#468cdc'], ['brass', W - 590, 12, 15, '#ffaa3c'],
    ['woodwinds', W - 530, 12, 15, '#78e68c'], ['harp/keys/mallets', W - 440, 12, 15, '#e68cf0'], ['choir', W - 300, 12, 15, '#f0f0aa'], ['timpani', W - 245, 12, 15, '#f05a5a']]
  for (let p = lo; p <= hi; p += 12) texts.push([`C${p / 12 - 1}`, 18, y(p) - 8, 13, '#a0a8c0'])
  SECTIONS.forEach(([name, b0]) => texts.push([name, x((b0 - 1) * 4) + 6, H - padB + 10, 14, '#dfe6ff']))
  label(tmp, file, texts)
}

function spectrogram (wav, file, { start = 0, dur = null, title }) {
  const args = ['-y', '-hide_banner', '-loglevel', 'error']
  if (start) args.push('-ss', String(start))
  if (dur) args.push('-t', String(dur))
  args.push('-i', wav, '-lavfi', `showspectrumpic=s=1400x640:mode=combined:scale=log:fscale=log:color=magma:legend=1:drange=90:gain=1.2`, file)
  execFileSync(ffmpeg, args)
  if (title) label(file, file.replace(/\.png$/, '.labelled.png'), [[title, 20, 8, 22]])
}

// ─── Run ────────────────────────────────────────────────────────────────────
const stats = JSON.parse(readFileSync(join(OUT, 'render-stats.json'), 'utf8'))
const masterWav = join(OUT, 'legions-theme-master.wav')
const ogg = join(ROOT, 'public', 'audio', 'music', 'legions-theme.ogg')
const report = { master: {}, ogg: {} }

const master = decode(masterWav)
report.master.samples = master[0].length
report.master.ffmpeg = ebur128Summary(masterWav)
report.master.meter = { integrated: stats.integratedLufs, lra: stats.lra, truePeak: stats.truePeakDbtp }
report.master.seam = seamMetrics(master)

if (existsSync(ogg)) {
  const o = decode(ogg)
  report.ogg.bytes = statSync(ogg).size
  report.ogg.kbps = +((report.ogg.bytes * 8) / (o[0].length / SR) / 1000).toFixed(1)
  report.ogg.samples = o[0].length
  report.ogg.exactLoopLength = o[0].length === master[0].length
  report.ogg.ffmpeg = ebur128Summary(ogg)
  const lo = D.loudness(o[0], o[1], SR)
  let tp = 0; for (const ch of o) { const e = D.truePeakEnvelope(ch); for (let i = 0; i < e.length; i++) tp = Math.max(tp, e[i]) }
  report.ogg.meter = { integrated: +lo.integrated.toFixed(2), truePeak: +D.gainToDb(tp).toFixed(2) }
  report.ogg.seam = seamMetrics(o)
  // A loop-join wav (last 4 s + first 4 s) for the seam spectrogram.
  const n = o[0].length; const k = 4 * SR
  const jl = new Float32Array(2 * k); const jr = new Float32Array(2 * k)
  for (let i = 0; i < 2 * k; i++) { const j = (n - k + i) % n; jl[i] = o[0][j]; jr[i] = o[1][j] }
  D.writeWavF32(join(OUT, 'seam-join.wav'), jl, jr, SR)
}
report.sections = sectionTable(master, stats.shortTerm, stats.hopS)
writeFileSync(join(OUT, 'analysis.json'), JSON.stringify(report, null, 1))

loudnessPlot(stats, join(OUT, 'loudness.png'))
pianoRoll(join(OUT, 'pianoroll.png'))
spectrogram(masterWav, join(OUT, 'spectrogram.png'), { title: 'Legions Theme - full loop (log frequency)' })
if (existsSync(join(OUT, 'seam-join.wav'))) spectrogram(join(OUT, 'seam-join.wav'), join(OUT, 'seam-spectrogram.png'), { title: 'Loop seam from the OGG: last 4 s + first 4 s (seam at centre)' })

// Small copies for the README (docs/ is meant to be committed; out/ is not).
const DOCS = join(HERE, 'docs')
mkdirSync(DOCS, { recursive: true })
copyFileSync(join(OUT, 'loudness.png'), join(DOCS, 'loudness.png'))
copyFileSync(join(OUT, 'pianoroll.png'), join(DOCS, 'pianoroll.png'))
for (const n of ['spectrogram', 'seam-spectrogram']) {
  const src = join(OUT, n + '.labelled.png')
  if (existsSync(src)) execFileSync(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', '-i', src, '-q:v', '5', join(DOCS, n + '.jpg')])
}
writeFileSync(join(DOCS, 'analysis.json'), JSON.stringify({ master: report.master, ogg: report.ogg, sections: report.sections }, null, 1))

console.log(JSON.stringify({ master: report.master, ogg: { ...report.ogg } }, null, 1))
console.table(report.sections)
