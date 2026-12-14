#!/usr/bin/env node
/**
 * ─── pnpm cinematic-trailer (roadmap #X1) ───────────────────────────────────
 *
 *   pnpm cinematic-trailer                      record both cuts + mix →
 *                                               trailer/merge-legions-cinematic-trailer.mp4
 *                                               trailer/merge-legions-cinematic-trailer-portrait.mp4
 *   pnpm cinematic-trailer -- --mix-only        re-mix the sound onto the last takes
 *   pnpm cinematic-trailer -- --orientations landscape --fps 15 --landscape 960x540 --dpr 1 --quality balanced --out preview-videos-draft
 *                                               a draft (any record.mjs flag passes through)
 *   pnpm cinematic-trailer -- --voice brian     another narrator (trailer-voice.mjs VOICES)
 *
 * 1. The narration: `trailer-voice.mjs` speaks any line not yet on disk
 *    (ElevenLabs, cached per text + voice).
 * 2. The take: the preview recorder plays scenarios/trailer.mjs, 34 bars of
 *    legions-theme, clean feed. The take also logs every sound the game made on
 *    camera with its video time, plus the trailer's own cues (trailer/work/).
 * 3. The mix, built sample by sample: the theme from bar 1, ducked under the
 *    narrator; the game's own SFX on their logged times (thinned so a fight is
 *    not a wall of hits); a low boom on every cut; the voice lines on the bar
 *    grid. Mastered with two-pass loudnorm to −14 LUFS integrated, ≤ −1 dBTP.
 * 4. Mux: H.264 picture copied, AAC 320k, faststart.
 *
 * Only the game's own audio and the narration are used.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LINES, ms, DURATION_MS } from './scenarios/_trailer-script.mjs'
import { DEFAULT_VOICE, VOICES, voiceDir } from './trailer-voice.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const require = createRequire(join(ROOT, 'package.json'))
const FFMPEG = process.env.FFMPEG || require('ffmpeg-static')

const OUT_DIR = join(ROOT, 'trailer')
const OUT_NAME = 'merge-legions-cinematic-trailer'
const MUSIC = join(ROOT, 'public/audio/music/legions-theme.ogg')
const SFX_DIR = join(ROOT, 'public/audio/sfx')
const SR = 48_000
const LUFS = -14

// Levels (dB, relative; the master normalises the sum).
const MUSIC_DB = -2
const MUSIC_UNDER_VOICE_DB = -9
const VOICE_DB = 2
const GAME_SFX_DB = -9
const GAME_SFX_UNDER_VOICE_DB = -9
/** Per-line voice lift, where the shot under it is busy (the boss montage). */
const VOICE_LIFT_DB = { bosses: 4 }
const FADE_OUT_MS = 900

// pnpm forwards its own `--` separator; record.mjs refuses it.
const argv = process.argv.slice(2).filter((a) => a !== '--')
const take = (flag) => { const i = argv.indexOf(flag); if (i < 0) return null; const v = argv[i + 1]; argv.splice(i, 2); return v }
const mixOnly = argv.includes('--mix-only')
if (mixOnly) argv.splice(argv.indexOf('--mix-only'), 1)
const voice = take('--voice') ?? DEFAULT_VOICE
if (!VOICES[voice]) throw new Error(`unknown voice ${voice}`)
const outIdx = argv.indexOf('--out')
const takesDir = resolve(ROOT, outIdx >= 0 ? argv[outIdx + 1] : 'preview-videos')

const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: opts.capture ? 'pipe' : 'inherit', encoding: opts.binary ? 'buffer' : 'utf-8', maxBuffer: 1 << 30 })
  if (r.status !== 0) throw new Error(`${basename(cmd)} exited ${r.status}${opts.capture ? `: ${String(r.stderr).slice(-800)}` : ''}`)
  return r
}

// ── 1. Narration ────────────────────────────────────────────────────────────
run(process.execPath, [join(HERE, 'trailer-voice.mjs'), '--voice', voice])

// ── 2. The take ─────────────────────────────────────────────────────────────
if (!mixOnly) {
  run(process.execPath, [join(HERE, 'record.mjs'), '--formats', 'trailer', '--scenarios', 'trailer', ...argv])
}

/** The newest take per orientation under the takes folder. */
const findTakes = () => {
  const found = new Map()
  const walk = (dir) => {
    if (!existsSync(dir)) return
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      if (statSync(p).isDirectory()) { if (name !== 'frames') walk(p); continue }
      const m = /^trailer-trailer-(landscape|portrait)-\d+x\d+\.mp4$/.exec(name)
      if (!m) continue
      const prev = found.get(m[1])
      if (!prev || statSync(p).mtimeMs > statSync(prev).mtimeMs) found.set(m[1], p)
    }
  }
  walk(takesDir)
  return found
}

// ── 3. The mix ──────────────────────────────────────────────────────────────
/** Decode any audio file to interleaved stereo float32 at SR. */
const cache = new Map()
const decode = (file) => {
  if (cache.has(file)) return cache.get(file)
  const r = run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', file, '-f', 'f32le', '-ac', '2', '-ar', String(SR), 'pipe:1'], { capture: true, binary: true })
  const buf = r.stdout
  const pcm = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 4)).slice()
  cache.set(file, pcm)
  return pcm
}
const db = (d) => Math.pow(10, d / 20)

/** A cinematic low boom: a falling sine with a click of noise, ~0.9 s. */
const boom = (() => {
  const n = Math.round(0.9 * SR)
  const out = new Float32Array(n * 2)
  let phase = 0
  let seed = 12345
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1
  for (let i = 0; i < n; i++) {
    const t = i / SR
    phase += (2 * Math.PI * (42 + 70 * Math.exp(-t * 9))) / SR
    const v = (0.9 * Math.sin(phase) + 0.25 * rnd() * Math.exp(-t * 40)) * Math.exp(-t * 4.2) * 0.8
    out[i * 2] = v
    out[i * 2 + 1] = v
  }
  return out
})()

const addAt = (bus, src, atMs, gain) => {
  const off = Math.round((atMs / 1000) * SR) * 2
  const len = Math.min(src.length, bus.length - off)
  for (let i = Math.max(0, -off); i < len; i++) bus[off + i] += src[i] * gain
}

/**
 * Thin the game's own sound log: a fight fires dozens of hits a second.
 * Keep one of a name per 90 ms and at most 5 sounds in any 500 ms window
 * (the loudest), so the music and the narrator stay on top.
 */
const thin = (sounds) => {
  const lastByName = new Map()
  const kept = []
  for (const s of [...sounds].sort((a, b) => a.t - b.t)) {
    if (s.t < 0) continue
    const last = lastByName.get(s.name)
    if (last !== undefined && s.t - last < 90) continue
    lastByName.set(s.name, s.t)
    kept.push(s)
  }
  const out = []
  for (let w = 0; w < DURATION_MS; w += 500) {
    const win = kept.filter((s) => s.t >= w && s.t < w + 500).sort((a, b) => b.ratio - a.ratio).slice(0, 5)
    out.push(...win)
  }
  return out.sort((a, b) => a.t - b.t)
}

const mixFor = (cuesFile) => {
  const sheet = JSON.parse(readFileSync(cuesFile, 'utf-8'))
  const n = Math.round((DURATION_MS / 1000) * SR)
  const music = new Float32Array(n * 2)
  const sfx = new Float32Array(n * 2)
  const vox = new Float32Array(n * 2)

  // The theme from bar 1, faded out on the last bar's button.
  const theme = decode(MUSIC)
  for (let i = 0; i < Math.min(theme.length, music.length); i++) music[i] = theme[i]

  // Voice lines on the bar grid; the duck envelope follows them.
  const voiceActive = new Uint8Array(n)
  const vdir = voiceDir(voice)
  for (const [bar, id] of LINES) {
    const pcm = decode(join(vdir, `${id}.mp3`))
    const atMs = ms(bar)
    addAt(vox, pcm, atMs, db(VOICE_DB + (VOICE_LIFT_DB[id] ?? 0)))
    const s0 = Math.round((atMs / 1000) * SR)
    for (let i = s0; i < Math.min(n, s0 + pcm.length / 2); i++) voiceActive[i] = 1
  }

  // Game sounds + trailer cues.
  let skipped = 0
  const sounds = thin(sheet.sounds ?? [])
  for (const s of sounds) {
    const file = join(SFX_DIR, `${s.name}.ogg`)
    if (!existsSync(file)) { skipped++; continue }
    const g = Math.min(db(4), Math.max(db(-14), (s.ratio ?? 0.03) / 0.04))
    addAt(sfx, decode(file), s.t, g * db(GAME_SFX_DB))
  }
  for (const c of sheet.cues ?? []) {
    if (c.name === '@boom') { addAt(sfx, boom, c.t, db(c.gainDb ?? 0)); continue }
    const file = join(SFX_DIR, `${c.name}.ogg`)
    if (!existsSync(file)) { skipped++; continue }
    addAt(sfx, decode(file), c.t, db((c.gainDb ?? 0) - 2))
  }

  // Duck envelope: 120 ms attack, 380 ms release.
  const att = Math.exp(-1 / (0.12 * SR))
  const rel = Math.exp(-1 / (0.38 * SR))
  let env = 0
  const fadeStart = n - Math.round((FADE_OUT_MS / 1000) * SR)
  const mix = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    const target = voiceActive[i] ? 1 : 0
    env = target > env ? target + (env - target) * att : target + (env - target) * rel
    const fade = i < fadeStart ? 1 : Math.max(0, 1 - (i - fadeStart) / (n - fadeStart))
    const gm = db(MUSIC_DB + env * MUSIC_UNDER_VOICE_DB) * fade
    const gs = db(env * GAME_SFX_UNDER_VOICE_DB) * fade
    for (let ch = 0; ch < 2; ch++) {
      const k = i * 2 + ch
      mix[k] = music[k] * gm + sfx[k] * gs + vox[k]
    }
  }
  // The narrator must sit clearly over the bed: report voice vs bed per line.
  const rms = (buf, a, b) => { let e = 0; for (let i = a * 2; i < b * 2; i++) e += buf[i] * buf[i]; return 10 * Math.log10(e / Math.max(1, (b - a) * 2) + 1e-12) }
  const bed = new Float32Array(n * 2)
  for (let i = 0; i < n * 2; i++) bed[i] = mix[i] - vox[i]
  const rows = LINES.map(([bar, id]) => {
    const a = Math.round((ms(bar) / 1000) * SR)
    let b = a
    while (b < n && voiceActive[b]) b++
    return `${id} ${(rms(vox, a, b) - rms(bed, a, b)).toFixed(1)}`
  })
  console.log(`  voice over bed (dB): ${rows.join(' · ')}`)
  console.log(`  ${sounds.length} game sounds (of ${(sheet.sounds ?? []).length} logged) · ${(sheet.cues ?? []).length} trailer cues` +
    `${skipped ? ` · ${skipped} skipped (no file)` : ''}`)
  return mix
}

const writeWav = (file, pcm) => {
  const data = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength)
  const h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8)
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(2, 22)
  h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 8, 28); h.writeUInt16LE(8, 32); h.writeUInt16LE(32, 34)
  h.write('data', 36); h.writeUInt32LE(data.length, 40)
  writeFileSync(file, Buffer.concat([h, data]))
}

const takes = findTakes()
if (!takes.size) throw new Error(`no trailer take found under ${takesDir}`)
mkdirSync(join(OUT_DIR, 'work'), { recursive: true })
for (const [orientation, video] of takes) {
  const stem = basename(video, '.mp4')
  const cuesFile = join(OUT_DIR, 'work', `${stem}.cues.json`)
  if (!existsSync(cuesFile)) throw new Error(`no cue sheet for ${stem} (${cuesFile}) — record it again`)
  console.log(`\nmixing ${orientation}: ${video}`)
  const wav = join(OUT_DIR, 'work', `${stem}.mix.wav`)
  writeWav(wav, mixFor(cuesFile))

  // Two-pass loudnorm: measure, then a linear gain to the target.
  const probe = run(FFMPEG, ['-hide_banner', '-i', wav, '-af', `loudnorm=I=${LUFS}:TP=-1.0:LRA=11:print_format=json`, '-f', 'null', '-'], { capture: true })
  const m = JSON.parse(String(probe.stderr).slice(String(probe.stderr).lastIndexOf('{')))
  const norm = `loudnorm=I=${LUFS}:TP=-1.0:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:` +
    `measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`

  const outFile = join(OUT_DIR, `${OUT_NAME}${orientation === 'portrait' ? '-portrait' : ''}.mp4`)
  run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-i', video, '-i', wav,
    // The limiter holds the true peak under −1 dBTP. ffmpeg's own AAC encoder overshoots a
    // limited mix by up to 3 dB at 192–256k (measured); at 320k it keeps the source's peak.
    '-filter_complex', `[1:a]${norm},aresample=${SR},alimiter=limit=0.75:attack=4:release=60:level=false[a]`,
    '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '320k', '-ar', String(SR),
    '-t', (DURATION_MS / 1000).toFixed(3), '-movflags', '+faststart', outFile])

  const meter = run(FFMPEG, ['-hide_banner', '-i', outFile, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { capture: true })
  const tail = String(meter.stderr).slice(String(meter.stderr).lastIndexOf('Summary:'))
  const I = /I:\s+(-?[\d.]+) LUFS/.exec(tail)?.[1]
  const TP = /Peak:\s+(-?[\d.]+) dBFS/.exec(tail)?.[1]
  if (Number(TP) > -1) console.warn(`  ! true peak ${TP} dBFS is over the −1 dBTP target`)
  console.log(`✓ ${outFile}  (${(statSync(outFile).size / 1048576).toFixed(1)} MB) · ${I} LUFS integrated · true peak ${TP} dBFS · voice ${voice}`)
}
