// Small, dependency-free DSP toolkit for the soundtrack renderer.
//
// Everything here works on Float32Array buffers at one sample rate and is
// written for LOOPS: filters and dynamics can be run "circularly" (warmed up on
// the loop's own end so the state at sample 0 is the state the loop really
// arrives with), and convolution folds its tail back onto the head.

import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'

// ─── Deterministic noise ────────────────────────────────────────────────────
export function rng (seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
/** Gaussian-ish white noise source (Box–Muller). */
export function gauss (seed) {
  const r = rng(seed)
  return () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r())
}
export const dbToGain = (db) => Math.pow(10, db / 20)
export const gainToDb = (g) => 20 * Math.log10(Math.max(1e-12, g))
export const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12)

// ─── FFT (iterative radix-2, in place) ──────────────────────────────────────
const twiddles = new Map()
function tw (n) {
  if (twiddles.has(n)) return twiddles.get(n)
  const c = new Float64Array(n / 2); const s = new Float64Array(n / 2)
  for (let i = 0; i < n / 2; i++) { c[i] = Math.cos((2 * Math.PI * i) / n); s[i] = -Math.sin((2 * Math.PI * i) / n) }
  const t = { c, s }; twiddles.set(n, t); return t
}
export function fft (re, im, inverse = false) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t }
  }
  const { c, s } = tw(n)
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1; const step = n / len
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const wr = c[k * step]; const wi = inverse ? -s[k * step] : s[k * step]
        const ar = re[i + k + half]; const ai = im[i + k + half]
        const xr = ar * wr - ai * wi; const xi = ar * wi + ai * wr
        re[i + k + half] = re[i + k] - xr; im[i + k + half] = im[i + k] - xi
        re[i + k] += xr; im[i + k] += xi
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n }
}
const nextPow2 = (n) => { let p = 1; while (p < n) p <<= 1; return p }

/**
 * CIRCULAR convolution of a loop x (length L) with impulse response h:
 * FFT overlap-add, then the part that runs past L is folded onto the head —
 * the end of the loop's reverb rings into its start, exactly as it will when
 * the file repeats.
 */
export function convolveCircular (x, h) {
  const L = x.length; const M = h.length
  const N = Math.max(1 << 16, nextPow2(2 * M))
  const block = N - M + 1
  const Hr = new Float64Array(N); const Hi = new Float64Array(N)
  Hr.set(h); fft(Hr, Hi)
  const y = new Float64Array(L + M)
  const re = new Float64Array(N); const im = new Float64Array(N)
  for (let off = 0; off < L; off += block) {
    re.fill(0); im.fill(0)
    const n = Math.min(block, L - off)
    for (let i = 0; i < n; i++) re[i] = x[off + i]
    fft(re, im)
    for (let i = 0; i < N; i++) {
      const a = re[i]; const b = im[i]
      re[i] = a * Hr[i] - b * Hi[i]; im[i] = a * Hi[i] + b * Hr[i]
    }
    fft(re, im, true)
    const lim = Math.min(N, y.length - off)
    for (let i = 0; i < lim; i++) y[off + i] += re[i]
  }
  const out = new Float32Array(L)
  for (let i = 0; i < L; i++) out[i] = y[i]
  for (let i = L; i < y.length; i++) out[(i - L) % L] += y[i]
  return out
}

// ─── Biquads (RBJ cookbook) ─────────────────────────────────────────────────
export function biquad (type, sr, f0, q = 0.7071, gainDb = 0) {
  const A = Math.pow(10, gainDb / 40)
  const w = (2 * Math.PI * f0) / sr; const cw = Math.cos(w); const sw = Math.sin(w)
  const alpha = sw / (2 * q)
  let b0, b1, b2, a0, a1, a2
  switch (type) {
    case 'lp': b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = (1 - cw) / 2; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break
    case 'hp': b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = (1 + cw) / 2; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break
    case 'bp': b0 = alpha; b1 = 0; b2 = -alpha; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break
    case 'peak': b0 = 1 + alpha * A; b1 = -2 * cw; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cw; a2 = 1 - alpha / A; break
    case 'lowshelf': {
      const s = 2 * Math.sqrt(A) * alpha
      b0 = A * ((A + 1) - (A - 1) * cw + s); b1 = 2 * A * ((A - 1) - (A + 1) * cw); b2 = A * ((A + 1) - (A - 1) * cw - s)
      a0 = (A + 1) + (A - 1) * cw + s; a1 = -2 * ((A - 1) + (A + 1) * cw); a2 = (A + 1) + (A - 1) * cw - s; break
    }
    case 'highshelf': {
      const s = 2 * Math.sqrt(A) * alpha
      b0 = A * ((A + 1) + (A - 1) * cw + s); b1 = -2 * A * ((A - 1) + (A + 1) * cw); b2 = A * ((A + 1) + (A - 1) * cw - s)
      a0 = (A + 1) - (A - 1) * cw + s; a1 = 2 * ((A - 1) - (A + 1) * cw); a2 = (A + 1) - (A - 1) * cw - s; break
    }
    default: throw new Error(type)
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0, z1: 0, z2: 0 }
}
/** Process in place (transposed direct form II), state kept on the filter. */
export function runBiquad (f, x, from = 0, to = x.length, write = true) {
  let { z1, z2 } = f
  const { b0, b1, b2, a1, a2 } = f
  for (let i = from; i < to; i++) {
    const v = x[i]
    const y = b0 * v + z1
    z1 = b1 * v - a1 * y + z2
    z2 = b2 * v - a2 * y
    if (write) x[i] = y
  }
  f.z1 = z1; f.z2 = z2
}
/** Filter a loop so its state at sample 0 is the one the loop arrives with. */
export function biquadCircular (spec, sr, x, warm = Math.round(1.5 * sr)) {
  const f = biquad(spec.type, sr, spec.f, spec.q ?? 0.7071, spec.g ?? 0)
  const buf = x.subarray(Math.max(0, x.length - warm))
  runBiquad(f, Float32Array.from(buf), 0, buf.length, false) // warm-up, output discarded
  runBiquad(f, x)
}
/** 4th-order Butterworth high/low-pass as two biquads. */
export const butter4 = (type, f) => [{ type, f, q: 0.5412 }, { type, f, q: 1.3066 }]

// ─── Stereo helpers ─────────────────────────────────────────────────────────
/**
 * Seat a (stereo) source on the stage: width scales its side signal, pan
 * moves it with a constant-power law, and the far ear hears it up to
 * `itdMs` later (a small inter-channel delay reads as real placement,
 * not just a level balance). Circular, so the delay wraps at the loop point.
 */
export function place (L, R, { pan = 0, width = 1, itdMs = 0.28 }, sr) {
  const n = L.length
  for (let i = 0; i < n; i++) {
    const mid = (L[i] + R[i]) * 0.5; const side = (L[i] - R[i]) * 0.5 * width
    L[i] = mid + side; R[i] = mid - side
  }
  const a = ((pan + 1) / 2) * (Math.PI / 2)
  const gl = Math.cos(a) * Math.SQRT2; const gr = Math.sin(a) * Math.SQRT2
  // Balance for stereo material: attenuate the far side, fold a little across.
  const cross = Math.abs(pan) * 0.35
  const oL = new Float32Array(n); const oR = new Float32Array(n)
  const d = Math.round((Math.abs(pan) * itdMs * sr) / 1000)
  for (let i = 0; i < n; i++) {
    let l = L[i]; let r = R[i]
    if (pan > 0) { r += l * cross; l *= 1 - cross } else if (pan < 0) { l += r * cross; r *= 1 - cross }
    oL[i] = l * gl; oR[i] = r * gr
  }
  if (d > 0) {
    const far = pan > 0 ? oL : oR
    const copy = Float32Array.from(far)
    for (let i = 0; i < n; i++) far[i] = copy[(i - d + n) % n]
  }
  L.set(oL); R.set(oR)
}

// ─── Reverb impulse responses (generated, stereo) ───────────────────────────
/**
 * Early reflections of a medium concert stage: ~28 discrete taps between 4 and
 * 95 ms, alternating sides, each smeared by a sub-millisecond diffusion burst.
 */
export function earlyReflectionsIR (sr, seed = 7) {
  const r = rng(seed); const g = gauss(seed + 1)
  const len = Math.round(0.11 * sr)
  const L = new Float32Array(len); const R = new Float32Array(len)
  const taps = 28
  for (let k = 0; k < taps; k++) {
    const tMs = 4 + 91 * Math.pow((k + r() * 0.8) / taps, 1.35)
    const amp = 0.9 * Math.exp(-tMs / 38) * (0.6 + 0.4 * r())
    const side = k % 2 ? 1 : -1
    const pos = Math.round((tMs / 1000) * sr)
    const smear = 6 + Math.floor(r() * 18)
    for (let j = 0; j < smear && pos + j < len; j++) {
      const v = amp * g() * Math.exp(-j / (smear / 3)) * 0.5
      if (side > 0) { R[pos + j] += v; L[pos + j] += v * 0.35 } else { L[pos + j] += v; R[pos + j] += v * 0.35 }
    }
  }
  for (const ch of [L, R]) { const f = biquad('lp', sr, 6500, 0.6); runBiquad(f, ch); const h = biquad('hp', sr, 150, 0.6); runBiquad(h, ch) }
  return normalizeIR(L, R)
}
/**
 * Late hall tail: decorrelated gaussian noise split into four bands, each with
 * its own RT60 (lows ring longest, the air dies first — a wooden hall, not a
 * plate), a smooth build-up and a pre-delay.
 */
export function hallIR (sr, { rt = [2.5, 2.2, 1.35, 0.75], preDelayMs = 24, lenS = 3.6, seed = 11 } = {}) {
  const len = Math.round(lenS * sr)
  const pre = Math.round((preDelayMs / 1000) * sr)
  const chans = []
  for (let c = 0; c < 2; c++) {
    const g = gauss(seed + c * 101)
    const noise = new Float32Array(len)
    for (let i = 0; i < len; i++) noise[i] = g()
    const bands = [
      [{ type: 'lp', f: 250, q: 0.7 }],
      [{ type: 'hp', f: 250, q: 0.7 }, { type: 'lp', f: 2800, q: 0.7 }],
      [{ type: 'hp', f: 2800, q: 0.7 }, { type: 'lp', f: 7500, q: 0.7 }],
      [{ type: 'hp', f: 7500, q: 0.7 }]
    ]
    const out = new Float32Array(len)
    bands.forEach((chain, bi) => {
      const b = Float32Array.from(noise)
      for (const s of chain) runBiquad(biquad(s.type, sr, s.f, s.q), b)
      const k = 6.91 / rt[bi]
      for (let i = pre; i < len; i++) {
        const t = (i - pre) / sr
        const build = 1 - Math.exp(-t / 0.045)
        out[i] += b[i - pre] * Math.exp(-k * t) * build
      }
    })
    // fade the last 200 ms so truncation never clicks
    const fade = Math.round(0.2 * sr)
    for (let i = 0; i < fade; i++) out[len - 1 - i] *= i / fade
    chans.push(out)
  }
  // 15% shared component so a centred source keeps a centred tail.
  const [L, R] = chans
  for (let i = 0; i < len; i++) { const s = (L[i] + R[i]) * 0.5; L[i] = L[i] * 0.85 + s * 0.15; R[i] = R[i] * 0.85 + s * 0.15 }
  return normalizeIR(L, R)
}
function normalizeIR (L, R) {
  let e = 0
  for (let i = 0; i < L.length; i++) e += L[i] * L[i] + R[i] * R[i]
  const k = 1 / Math.sqrt(e / 2)
  for (let i = 0; i < L.length; i++) { L[i] *= k; R[i] *= k }
  return [L, R]
}

// ─── Synthesised layers ─────────────────────────────────────────────────────
// Each voice ADDS into stereo buffers at a sample offset.
const add = (buf, i, v) => { if (i >= 0 && i < buf.length) buf[i] += v }

/** One taiko drum: pitched membrane (inharmonic modes, pitch drop) + skin slap. */
function taikoDrum (L, R, at, sr, { f0, decay, slapHz, level, pan, seed }) {
  const g = gauss(seed); const r = rng(seed + 3)
  const n = Math.round(decay * 7 * sr)
  const modes = [[1, 1], [1.593, 0.32], [2.135, 0.16], [2.653, 0.08]]
  const ph = modes.map(() => r() * 0.2)
  const slap = biquad('bp', sr, slapHz, 1.1)
  const gl = Math.cos(((pan + 1) / 2) * Math.PI / 2); const gr = Math.sin(((pan + 1) / 2) * Math.PI / 2)
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const env = (1 - Math.exp(-t / 0.0015)) * Math.exp(-t / decay)
    const bend = 1 + 0.55 * Math.exp(-t / 0.03)
    let body = 0
    modes.forEach(([mul, amp], k) => {
      ph[k] += (2 * Math.PI * f0 * mul * bend) / sr
      body += Math.sin(ph[k]) * amp * Math.exp(-t * mul * 1.6 / decay)
    })
    let s = body * env
    const sn = g() * Math.exp(-t / 0.012)
    const sl = slap.b0 * sn + slap.z1
    slap.z1 = slap.b1 * sn - slap.a1 * sl + slap.z2; slap.z2 = slap.b2 * sn - slap.a2 * sl
    s += sl * 0.9
    s = Math.tanh(s * 1.4) / 1.4
    add(L, at + i, s * level * gl); add(R, at + i, s * level * gr)
  }
}
/** A taiko ENSEMBLE hit: three players, slightly apart in time, tuning and space. */
export function taiko (L, R, at, sr, pitch, vel, seed) {
  const r = rng(seed)
  const kinds = {
    36: { f0: 58, decay: 0.34, slapHz: 700 }, // big o-daiko
    38: { f0: 92, decay: 0.2, slapHz: 1100 }, // nagado
    41: { f0: 200, decay: 0.09, slapHz: 2600 } // shime / okedo
  }
  const k = kinds[pitch] || kinds[38]
  const level = Math.pow(vel / 127, 1.6) * 0.9
  const players = [[-0.45, 0], [0.05, 4 + r() * 6], [0.5, 9 + r() * 7]]
  players.forEach(([pan, ms], i) => {
    taikoDrum(L, R, at + Math.round((ms / 1000) * sr), sr, {
      f0: k.f0 * (1 + (r() - 0.5) * 0.07), decay: k.decay * (0.9 + r() * 0.2), slapHz: k.slapHz * (0.85 + r() * 0.3),
      level: level * (i === 0 ? 0.55 : 0.4), pan, seed: seed + i * 17
    })
  })
}
/** Cinematic impact: a sub drop, a body thump and a dark noise bloom. */
export function boom (L, R, at, sr, vel, durBeats, spb, seed) {
  const g = gauss(seed)
  const dur = Math.max(1, durBeats * spb)
  const n = Math.round(dur * sr)
  const lp = biquad('lp', sr, 1800, 0.7)
  let ph = 0; let ph2 = 0
  const level = Math.pow(vel / 127, 1.5) * 0.85
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const f = 34 + 52 * Math.exp(-t / 0.09)
    ph += (2 * Math.PI * f) / sr; ph2 += (2 * Math.PI * 118) / sr
    const env = (1 - Math.exp(-t / 0.002)) * Math.exp(-t / (dur * 0.28))
    const nz = g(); const nzl = lp.b0 * nz + lp.z1
    lp.z1 = lp.b1 * nz - lp.a1 * nzl + lp.z2; lp.z2 = lp.b2 * nz - lp.a2 * nzl
    const s = Math.sin(ph) * env + Math.sin(ph2) * 0.35 * Math.exp(-t / 0.06) + nzl * 0.5 * Math.exp(-t / 0.18)
    add(L, at + i, s * level); add(R, at + i, s * level)
  }
}
/**
 * Cymbal swell (a suspended cymbal rolled with soft mallets): decorrelated
 * noise shaped into a cymbal band, shimmered, rising to its peak — then a
 * short natural bloom so it hands over to the downbeat instead of stopping.
 */
export function swell (L, R, at, sr, lenS, vel, seed) {
  const n = Math.round(lenS * sr); const tailN = Math.round(2.2 * sr)
  const level = Math.pow(vel / 127, 1.3) * 0.32
  const chans = [L, R].map((buf, c) => ({ buf, g: gauss(seed + c * 7), hp: biquad('hp', sr, 2600, 0.7), pk: biquad('peak', sr, 7200, 0.9, 5), lp: biquad('lp', sr, 13000, 0.7) }))
  const r = rng(seed + 99); let lfoPh = r() * 6
  for (let i = 0; i < n + tailN; i++) {
    const t = i / sr
    const rise = i < n ? Math.pow(i / n, 2.6) : Math.exp(-(i - n) / sr / 0.33) * Math.min(1, (n + tailN - i) / (0.3 * sr))
    lfoPh += (2 * Math.PI * 5.3) / sr
    const shimmer = 1 + 0.12 * Math.sin(lfoPh)
    for (const c of chans) {
      let v = c.g()
      for (const f of [c.hp, c.pk, c.lp]) { const y = f.b0 * v + f.z1; f.z1 = f.b1 * v - f.a1 * y + f.z2; f.z2 = f.b2 * v - f.a2 * y; v = y }
      add(c.buf, at + i, v * rise * shimmer * level)
    }
    void t
  }
}
/** Riser: band-passed noise sweeping 250 Hz → 7 kHz plus a faint rising tone. */
export function riser (L, R, at, sr, lenS, vel, seed) {
  const n = Math.round(lenS * sr)
  const level = Math.pow(vel / 127, 1.3) * 0.22
  const gs = [gauss(seed), gauss(seed + 1)]
  const st = [{ z1: 0, z2: 0 }, { z1: 0, z2: 0 }]
  let ph = 0
  for (let i = 0; i < n; i++) {
    const f = i / n
    const fc = 250 * Math.pow(7000 / 250, Math.pow(f, 1.4))
    const bp = biquad('bp', sr, fc, 2.2)
    const env = Math.pow(f, 2.2)
    ph += (2 * Math.PI * (110 * Math.pow(2, f * 2))) / sr
    const tone = Math.sin(ph) * 0.18 * env
    for (let c = 0; c < 2; c++) {
      const x = gs[c](); const s = st[c]
      const y = bp.b0 * x + s.z1; s.z1 = bp.b1 * x - bp.a1 * y + s.z2; s.z2 = bp.b2 * x - bp.a2 * y
      add(c ? R : L, at + i, (y * env + tone) * level)
    }
  }
}
/** Sub pulse: a sine at the bass root with a 2nd-harmonic hint for small speakers. */
export function sub (L, R, at, sr, pitch, vel, lenS) {
  const f = mtof(pitch); const n = Math.round((lenS + 0.4) * sr)
  const level = Math.pow(vel / 127, 1.4) * 0.5
  let ph = 0
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const env = (1 - Math.exp(-t / 0.006)) * Math.exp(-t / Math.max(0.12, lenS * 0.45))
    ph += (2 * Math.PI * f) / sr
    const s = (Math.sin(ph) + 0.12 * Math.sin(2 * ph)) * env * level
    add(L, at + i, s); add(R, at + i, s)
  }
}
/**
 * Sparkle pad: a detuned, slowly breathing sine choir on the note plus
 * random bell-like glints an octave up — the "magic dust" over quiet sections.
 */
export function sparkle (L, R, at, sr, pitch, vel, lenS, seed) {
  const r = rng(seed)
  const n = Math.round((lenS + 1.2) * sr)
  const level = Math.pow(vel / 127, 1.2) * 0.07
  const f = mtof(pitch)
  const det = [-7, 0, 6].map((c) => f * Math.pow(2, c / 1200))
  const ph = det.map(() => r() * 6.28)
  const fadeIn = 0.9 * sr; const fadeOut = 1.2 * sr
  for (let i = 0; i < n; i++) {
    const env = Math.min(1, i / fadeIn) * Math.min(1, (n - i) / fadeOut)
    const t = i / sr
    let sL = 0; let sR = 0
    det.forEach((fr, k) => { ph[k] += (2 * Math.PI * fr) / sr; const v = Math.sin(ph[k]); if (k === 0) sL += v; else if (k === 2) sR += v; else { sL += v * 0.6; sR += v * 0.6 } })
    const breathe = 0.75 + 0.25 * Math.sin(2 * Math.PI * 0.23 * t + seed)
    add(L, at + i, sL * env * breathe * level); add(R, at + i, sR * env * breathe * level)
  }
  // glints
  const count = Math.round(lenS * 3)
  for (let k = 0; k < count; k++) {
    const gAt = at + Math.round(r() * lenS * sr)
    let gf = f * 2 * (r() < 0.5 ? 1 : 1.5)
    while (gf * 2.76 > 18000) gf /= 2 // keep the inharmonic partial below 18 kHz (no aliasing)
    const pan = r() * 2 - 1
    const gl = Math.cos(((pan + 1) / 2) * Math.PI / 2); const gr = Math.sin(((pan + 1) / 2) * Math.PI / 2)
    const gn = Math.round(0.6 * sr); let p = 0
    for (let i = 0; i < gn; i++) {
      p += (2 * Math.PI * gf) / sr
      const e = (1 - Math.exp(-i / sr / 0.002)) * Math.exp(-i / sr / 0.16)
      const v = (Math.sin(p) + 0.3 * Math.sin(2.76 * p)) * e * level * 0.9
      add(L, gAt + i, v * gl); add(R, gAt + i, v * gr)
    }
  }
}

// ─── Dynamics ───────────────────────────────────────────────────────────────
/**
 * Stereo-linked feed-forward bus compressor ("glue"). RMS detector, soft knee,
 * program-style attack/release. Circular: the detector is warmed on the loop's
 * end so the gain at sample 0 is continuous with the gain at sample L-1.
 * Returns the gain-reduction trace (dB, one value per 10 ms) for reporting.
 */
export function compress (L, R, sr, { threshDb = -18, ratio = 2, kneeDb = 6, attackMs = 25, releaseMs = 250, rmsMs = 12, makeupDb = 0 }) {
  const n = L.length
  const aR = Math.exp(-1 / ((rmsMs / 1000) * sr))
  const aA = Math.exp(-1 / ((attackMs / 1000) * sr)); const aRl = Math.exp(-1 / ((releaseMs / 1000) * sr))
  let ms = 0; let gr = 0
  const warm = Math.round(3 * sr)
  const trace = []
  const makeup = dbToGain(makeupDb)
  const step = (i, write) => {
    const l = L[i]; const r = R[i]
    ms = aR * ms + (1 - aR) * Math.max(l * l, r * r)
    const lev = 10 * Math.log10(ms + 1e-12)
    const over = lev - threshDb
    let target = 0
    if (over > kneeDb / 2) target = over * (1 - 1 / ratio)
    else if (over > -kneeDb / 2) target = ((over + kneeDb / 2) ** 2 / (2 * kneeDb)) * (1 - 1 / ratio)
    gr = target > gr ? aA * gr + (1 - aA) * target : aRl * gr + (1 - aRl) * target
    if (write) {
      const g = dbToGain(-gr) * makeup
      L[i] = l * g; R[i] = r * g
      if (i % Math.round(sr / 100) === 0) trace.push(gr)
    }
  }
  for (let i = n - warm; i < n; i++) step(i, false)
  for (let i = 0; i < n; i++) step(i, true)
  return trace
}

/**
 * "Air" exciter: saturate the band above hpA, keep ONLY the generated
 * harmonics (saturated minus clean), high-pass them above hpB and blend them
 * in. Adds sheen where sample libraries are dull without boosting harshness
 * in the presence band. Circular (filters warmed on the loop's end).
 */
export function exciter (L, R, sr, { hpA = 3000, hpB = 6500, drive = 5, mixDb = -8 }) {
  const k = dbToGain(mixDb)
  for (const ch of [L, R]) {
    const band = Float32Array.from(ch)
    for (const sp of butter4('hp', hpA)) biquadCircular(sp, sr, band)
    const peak = band.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9)
    for (let i = 0; i < band.length; i++) { const x = band[i] / peak; band[i] = (Math.tanh(x * drive) / drive) * peak - band[i] }
    for (const sp of butter4('hp', hpB)) biquadCircular(sp, sr, band)
    for (let i = 0; i < ch.length; i++) ch[i] += band[i] * k
  }
}

/** Gentle symmetric saturation, blended in parallel (adds glue harmonics). */
export function saturate (L, R, { drive = 1.6, mix = 0.25 }) {
  const k = Math.tanh(drive)
  for (const ch of [L, R]) for (let i = 0; i < ch.length; i++) { const x = ch[i]; ch[i] = x * (1 - mix) + (Math.tanh(x * drive) / k) * mix }
}

// Polyphase 4× interpolator for true-peak estimation (windowed sinc, 12 taps/phase).
const TP_PHASES = 4; const TP_TAPS = 12
const tpKernel = (() => {
  const k = []
  for (let p = 0; p < TP_PHASES; p++) {
    const row = new Float64Array(TP_TAPS)
    for (let j = 0; j < TP_TAPS; j++) {
      const x = j - TP_TAPS / 2 + 1 - p / TP_PHASES
      const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)
      const w = 0.42 + 0.5 * Math.cos((Math.PI * x) / (TP_TAPS / 2)) + 0.08 * Math.cos((2 * Math.PI * x) / (TP_TAPS / 2))
      row[j] = sinc * Math.max(0, w)
    }
    k.push(row)
  }
  return k
})()
/** Per-sample true-peak envelope (max |x| over the 4 sub-sample positions), circular. */
export function truePeakEnvelope (x) {
  const n = x.length; const out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let pk = Math.abs(x[i])
    for (let p = 1; p < TP_PHASES; p++) {
      const row = tpKernel[p]; let s = 0
      for (let j = 0; j < TP_TAPS; j++) s += row[j] * x[(i + j - TP_TAPS / 2 + 1 + n) % n]
      if (Math.abs(s) > pk) pk = Math.abs(s)
    }
    out[i] = pk
  }
  return out
}
/**
 * Look-ahead true-peak limiter. Gain = sliding-window minimum of the required
 * gain, box-smoothed over the same window (so it is already down when the
 * peak arrives), with an exponential release. Circular. Returns stats.
 */
export function limitTruePeak (L, R, sr, { ceilingDb = -1.5, lookMs = 1.5, releaseMs = 90 }) {
  const n = L.length; const ceil = dbToGain(ceilingDb)
  const W = Math.max(8, Math.round((lookMs / 1000) * sr))
  const tpL = truePeakEnvelope(L); const tpR = truePeakEnvelope(R)
  const req = new Float32Array(n)
  for (let i = 0; i < n; i++) { const p = Math.max(tpL[i], tpR[i]); req[i] = p > ceil ? ceil / p : 1 }
  // sliding-window min over [i, i+W) (circular) via monotone deque
  const mn = new Float32Array(n)
  const dq = new Int32Array(n + W); let h = 0; let t = 0
  for (let k = 0; k < n + W; k++) {
    const v = req[k % n]
    while (t > h && req[dq[t - 1] % n] >= v) t--
    dq[t++] = k
    const start = k - W + 1
    if (start >= 0) { while (dq[h] < start) h++; if (start < n) mn[start] = req[dq[h] % n] }
  }
  // box smoothing over the previous W values (circular), then release
  const g = new Float32Array(n)
  let acc = 0
  for (let k = n - W; k < n; k++) acc += mn[k]
  for (let i = 0; i < n; i++) { acc += mn[i] - mn[(i - W + n) % n]; g[i] = acc / W }
  const rel = Math.exp(-1 / ((releaseMs / 1000) * sr))
  let cur = 1; let minG = 1; let limited = 0
  for (let pass = 0; pass < 2; pass++) { // pass 0 warms the release state on the loop's end
    for (let i = 0; i < n; i++) {
      const target = g[i]
      cur = target < cur ? target : rel * cur + (1 - rel) * target
      if (pass === 1) {
        L[i] *= cur; R[i] *= cur
        if (cur < minG) minG = cur
        if (cur < 0.999) limited++
      }
    }
  }
  return { maxReductionDb: -gainToDb(minG), limitedPct: (100 * limited) / n }
}

// ─── Loudness (ITU-R BS.1770-4 / EBU R128) ─────────────────────────────────
function kWeight (x, sr) {
  // Coefficients per libebur128 (valid at any sample rate).
  let f0 = 1681.974450955533; let G = 3.999843853973347; let Q = 0.7071752369554196
  let K = Math.tan((Math.PI * f0) / sr)
  const Vh = Math.pow(10, G / 20); const Vb = Math.pow(Vh, 0.4996667741545416)
  let a0 = 1 + K / Q + K * K
  const s1 = { b0: (Vh + (Vb * K) / Q + K * K) / a0, b1: (2 * (K * K - Vh)) / a0, b2: (Vh - (Vb * K) / Q + K * K) / a0, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q + K * K) / a0, z1: 0, z2: 0 }
  f0 = 38.13547087602444; Q = 0.5003270373238773; K = Math.tan((Math.PI * f0) / sr)
  a0 = 1 + K / Q + K * K
  const s2 = { b0: 1, b1: -2, b2: 1, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q + K * K) / a0, z1: 0, z2: 0 }
  const y = Float32Array.from(x)
  // circular warm-up: both stages see the loop's last second first
  const warm = Float32Array.from(y.subarray(Math.max(0, y.length - sr)))
  runBiquad(s1, warm); runBiquad(s2, warm)
  runBiquad(s1, y); runBiquad(s2, y)
  return y
}
/**
 * Loudness of a LOOP: integrated (gated), plus momentary (400 ms) and
 * short-term (3 s) curves at 100 ms hops. Blocks wrap around the loop point.
 */
export function loudness (L, R, sr) {
  const kl = kWeight(L, sr); const kr = kWeight(R, sr)
  const n = L.length
  const hop = Math.round(0.1 * sr)
  // prefix sums of the channel-summed mean square (circular via doubling)
  const pre = new Float64Array(2 * n + 1)
  for (let i = 0; i < 2 * n; i++) { const j = i % n; pre[i + 1] = pre[i] + kl[j] * kl[j] + kr[j] * kr[j] }
  const msOver = (start, len) => (pre[start + len] - pre[start]) / len
  const toLufs = (ms) => -0.691 + 10 * Math.log10(ms + 1e-15)
  const blockLen = Math.round(0.4 * sr); const stLen = Math.round(3 * sr)
  const blocks = []; const momentary = []; const shortTerm = []
  for (let s = 0; s < n; s += hop) {
    const ms = msOver(s, blockLen)
    blocks.push(ms)
    momentary.push(toLufs(ms))
    shortTerm.push(toLufs(msOver(s, stLen)))
  }
  // gating (blocks at 100 ms hop = 75% overlap)
  const abs = blocks.filter((z) => toLufs(z) > -70)
  const rel = toLufs(abs.reduce((a, b) => a + b, 0) / abs.length) - 10
  const gated = abs.filter((z) => toLufs(z) > rel)
  const integrated = toLufs(gated.reduce((a, b) => a + b, 0) / gated.length)
  // loudness range (EBU Tech 3342): 10th→95th percentile of gated short-term
  const st = shortTerm.filter((v) => v > -70)
  const stRelGate = toLufs(st.map((v) => Math.pow(10, (v + 0.691) / 10)).reduce((a, b) => a + b, 0) / st.length) - 20
  const stg = st.filter((v) => v > stRelGate).sort((a, b) => a - b)
  const pct = (p) => stg[Math.min(stg.length - 1, Math.floor((p / 100) * stg.length))]
  return { integrated, lra: pct(95) - pct(10), momentary, shortTerm, hopS: hop / sr }
}

// ─── File I/O ───────────────────────────────────────────────────────────────
/** 24-bit PCM stereo WAV with TPDF dither. */
export function writeWav24 (path, L, R, sr) {
  const n = L.length; const data = Buffer.alloc(n * 6)
  const r = rng(24)
  let o = 0
  for (let i = 0; i < n; i++) {
    for (const ch of [L, R]) {
      const d = (r() - r()) / 8388608
      let v = Math.round((ch[i] + d) * 8388607)
      v = Math.max(-8388608, Math.min(8388607, v))
      data.writeIntLE(v, o, 3); o += 3
    }
  }
  const h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8)
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22)
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 6, 28); h.writeUInt16LE(6, 32); h.writeUInt16LE(24, 34)
  h.write('data', 36); h.writeUInt32LE(data.length, 40)
  writeFileSync(path, Buffer.concat([h, data]))
}
/** 32-bit float stereo WAV (for intermediate stems). */
export function writeWavF32 (path, L, R, sr) {
  const n = L.length; const data = Buffer.alloc(n * 8)
  for (let i = 0; i < n; i++) { data.writeFloatLE(L[i], i * 8); data.writeFloatLE(R[i], i * 8 + 4) }
  const h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8)
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(2, 22)
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 8, 28); h.writeUInt16LE(8, 32); h.writeUInt16LE(32, 34)
  h.write('data', 36); h.writeUInt32LE(data.length, 40)
  writeFileSync(path, Buffer.concat([h, data]))
}

// ─── Minimal PNG writer + raster helpers (for plots) ───────────────────────
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 } return t })()
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
export function canvas (w, h, bg = [16, 20, 32]) {
  const px = new Uint8Array(w * h * 3)
  for (let i = 0; i < w * h; i++) px.set(bg, i * 3)
  const set = (x, y, c, a = 1) => {
    x |= 0; y |= 0
    if (x < 0 || y < 0 || x >= w || y >= h) return
    const o = (y * w + x) * 3
    for (let k = 0; k < 3; k++) px[o + k] = Math.round(px[o + k] * (1 - a) + c[k] * a)
  }
  const rect = (x0, y0, x1, y1, c, a = 1) => { for (let y = Math.max(0, y0 | 0); y < Math.min(h, y1); y++) for (let x = Math.max(0, x0 | 0); x < Math.min(w, x1); x++) set(x, y, c, a) }
  const lineTo = (x0, y0, x1, y1, c, thick = 1) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1)
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n; const y = y0 + ((y1 - y0) * i) / n
      for (let dx = -thick / 2; dx < thick / 2; dx++) for (let dy = -thick / 2; dy < thick / 2; dy++) set(x + dx, y + dy, c)
    }
  }
  const png = (path) => {
    const raw = Buffer.alloc((w * 3 + 1) * h)
    for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; Buffer.from(px.buffer, y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1) }
    const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, c]) }
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
    writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]))
  }
  return { w, h, set, rect, lineTo, png }
}
