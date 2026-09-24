/**
 * ─── ITU-R BS.1770 loudness for one-shots, in plain JS ──────────────────────
 *
 * ffmpeg's `ebur128` prints a short-term (3 s) value only once 3 s of audio have
 * passed, so every one-shot shorter than that reads "S: −120.7" — no number at
 * all. This module runs the same K-weighting (libebur128's coefficients, exact
 * at any sample rate) on decoded PCM and reports:
 *
 *   integrated   gated (−70 LUFS absolute, −10 LU relative), 400 ms blocks,
 *                75 % overlap; a clip shorter than one block is zero-padded
 *   momentary    max over 400 ms windows
 *   shortTerm    max over 3 s windows (zero-padded — the standard reading)
 *   event        THE MASTERING METRIC for one-shots: short-term loudness over a
 *                window fitted to the sound — its "body" (onset → the last
 *                100 ms within 20 dB of its loudest 100 ms), clamped to
 *                [200 ms, 3 s]. For a 2.5 s fanfare it is the short-term
 *                reading of the whole fanfare; for a 300 ms hit it is a 300 ms
 *                reading. So a tap and a fanfare at the same `event` number
 *                sound equally loud *as events*.
 *
 *                Why the 200 ms floor and not BS.1770's 400 ms momentary: the
 *                ear integrates energy over roughly 200 ms, so a 400 ms window
 *                under-reads a 100 ms tap by up to 3 dB against how loud it
 *                sounds — mastering taps to a 400 ms number makes them too loud
 *                and drives the limiter into their transients.
 *
 * Mono only (every SFX here is mono). Build-time only.
 */

/** libebur128 `ebur128_init_filter` → two biquads (pre-filter shelf, RLB high-pass). */
const kFilters = (sr) => {
  let f0 = 1681.974450955533
  const G = 3.999843853973347
  let Q = 0.7071752369554196
  let K = Math.tan((Math.PI * f0) / sr)
  const Vh = Math.pow(10, G / 20)
  const Vb = Math.pow(Vh, 0.4996667741545416)
  const a0 = 1 + K / Q + K * K
  const shelf = {
    b: [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0],
    a: [(2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0]
  }
  f0 = 38.13547087602444
  Q = 0.5003270373238773
  K = Math.tan((Math.PI * f0) / sr)
  const d = 1 + K / Q + K * K
  const hp = { b: [1, -2, 1], a: [(2 * (K * K - 1)) / d, (1 - K / Q + K * K) / d] }
  return [shelf, hp]
}

const biquad = (x, { b, a }) => {
  const y = new Float64Array(x.length)
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i = 0; i < x.length; i++) {
    const v = x[i]
    const o = b[0] * v + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2
    x2 = x1; x1 = v; y2 = y1; y1 = o
    y[i] = o
  }
  return y
}

const LUFS = (meanSquare) => (meanSquare > 0 ? -0.691 + 10 * Math.log10(meanSquare) : -Infinity)

/** Prefix sums of the K-weighted power, padded with `padS` seconds of silence. */
const powerPrefix = (pcm, sr, padS) => {
  const [shelf, hp] = kFilters(sr)
  const pad = Math.ceil(padS * sr)
  const x = new Float64Array(pcm.length + pad)
  x.set(pcm)
  const z = biquad(biquad(x, shelf), hp)
  const P = new Float64Array(z.length + 1)
  for (let i = 0; i < z.length; i++) P[i + 1] = P[i] + z[i] * z[i]
  return P
}

/** Max loudness over windows of `winS`, hop `hopS`, starting at 0. */
const maxWindow = (P, sr, winS, hopS = 0.01) => {
  const w = Math.max(1, Math.round(winS * sr))
  const h = Math.max(1, Math.round(hopS * sr))
  const n = P.length - 1
  let best = -Infinity
  for (let s = 0; s + w <= n; s += h) best = Math.max(best, LUFS((P[s + w] - P[s]) / w))
  return best
}

/** RMS frames (dBFS) of the raw signal. */
const frames = (pcm, sr, sec) => {
  const n = Math.round(sec * sr)
  const out = []
  for (let i = 0; i < pcm.length; i += n) {
    let s = 0
    const e = Math.min(pcm.length, i + n)
    for (let j = i; j < e; j++) s += pcm[j] * pcm[j]
    out.push(s > 0 ? 10 * Math.log10(s / (e - i)) : -Infinity)
  }
  return out
}

/** The sound's body in seconds: onset → end of the last 50 ms frame within 20 dB of the loudest. */
export const bodySeconds = (pcm, sr) => {
  const f = frames(pcm, sr, 0.05)
  const top = Math.max(...f)
  let last = 0
  f.forEach((v, i) => { if (v >= top - 20) last = i })
  return (last + 1) * 0.05
}

/** Every number the QA and the mastering loop need, from mono PCM. */
export const measure = (pcm, sr) => {
  const P = powerPrefix(pcm, sr, 3)
  const n = pcm.length
  // Integrated: 400 ms blocks every 100 ms across the clip (+ the padding a
  // clip shorter than one block needs).
  const block = Math.round(0.4 * sr)
  const hop = Math.round(0.1 * sr)
  const blocks = []
  for (let s = 0; s + block <= Math.max(n, block); s += hop) blocks.push((P[s + block] - P[s]) / block)
  const abs = blocks.filter((z) => LUFS(z) > -70)
  const ungated = abs.length ? abs.reduce((a, b) => a + b, 0) / abs.length : 0
  const rel = LUFS(ungated) - 10
  const gated = abs.filter((z) => LUFS(z) > rel)
  const integrated = gated.length ? LUFS(gated.reduce((a, b) => a + b, 0) / gated.length) : -Infinity
  const body = Math.min(3, Math.max(0.2, bodySeconds(pcm, sr)))
  let peak = 0
  let sum = 0
  for (let i = 0; i < n; i++) { const a = Math.abs(pcm[i]); if (a > peak) peak = a; sum += pcm[i] }
  return {
    duration: n / sr,
    body,
    integrated,
    momentary: maxWindow(P, sr, 0.4),
    shortTerm: maxWindow(P, sr, 3, 0.05),
    event: maxWindow(P, sr, body),
    samplePeak: peak > 0 ? 20 * Math.log10(peak) : -Infinity,
    dc: n ? sum / n : 0
  }
}

/** Milliseconds before the signal first reaches −48 dB re its own peak. */
export const leadingSilenceMs = (pcm, sr) => {
  let peak = 0
  for (let i = 0; i < pcm.length; i++) peak = Math.max(peak, Math.abs(pcm[i]))
  const thr = peak * Math.pow(10, -48 / 20)
  for (let i = 0; i < pcm.length; i++) if (Math.abs(pcm[i]) >= thr) return (i / sr) * 1000
  return (pcm.length / sr) * 1000
}

/** RMS (dBFS) of the first / last `ms` milliseconds. */
export const edgeRms = (pcm, sr, ms = 5) => {
  const n = Math.max(1, Math.round((ms / 1000) * sr))
  const rms = (a, b) => {
    let s = 0
    for (let i = a; i < b; i++) s += pcm[i] * pcm[i]
    return s > 0 ? 10 * Math.log10(s / (b - a)) : -Infinity
  }
  return { head: rms(0, Math.min(n, pcm.length)), tail: rms(Math.max(0, pcm.length - n), pcm.length) }
}
