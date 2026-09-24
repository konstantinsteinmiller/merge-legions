#!/usr/bin/env node
// Render out/legions-theme.mid → a mastered, seamlessly looping soundtrack.
//
//   SoundFont stems   every MIDI track is rendered on its own spessasynth_core
//                     processor (MuseScore_General.sf2, hermite interpolation,
//                     built-in effects OFF) for loop + 6 s, cached by content hash
//   Synth layers      "FX …" tracks are cues for dsp.mjs voices (taiko ensemble,
//                     impacts, cymbal swells, riser, sub pulse, sparkle pad)
//   Loop fold         each stem's post-loop ring-out is summed onto its head,
//                     so releases that cross the loop point are already there
//   Mix               per-stem EQ, orchestral seating (width, constant-power pan,
//                     inter-channel delay), distance (darkening + more room),
//                     level set from each stem's measured active loudness
//   Space             two generated stereo IRs — stage early reflections and a
//                     3.6 s hall — applied as CIRCULAR convolutions (the tail of
//                     bar 38 rings into bar 1)
//   Master            HPF 30 Hz (24 dB/oct), low-mid clean-up, air shelf, glue
//                     compressor, parallel saturation, loudness to −16 LUFS,
//                     4×-oversampled true-peak limiter at −1.5 dBTP — every
//                     stateful stage warmed on the loop's own end
//   Output            out/legions-theme-master.wav (24-bit) → OGG Vorbis →
//                     public/audio/music/legions-theme.ogg
//
//   node render.mjs [--no-cache] [--no-encode]

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, statSync, readdirSync, unlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { BasicMIDI, SoundBankLoader, SpessaSynthProcessor, InterpolationTypes } from 'spessasynth_core'
import * as D from './dsp.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..', '..')
const OUT = join(HERE, 'out')
const CACHE = join(HERE, '.cache', 'stems')
const SF2 = join(HERE, '.cache', 'MuseScore_General.sf2')
const SR = 44100
const TAIL_S = 6
const RENDER_VERSION = 3
const args = new Set(process.argv.slice(2))
const usedCache = new Set()
mkdirSync(OUT, { recursive: true }); mkdirSync(CACHE, { recursive: true })
const t0 = Date.now()
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a)

// ─── Mix plan ────────────────────────────────────────────────────────────────
// target: level (dB) relative to the lead, measured over the stem's active span.
// pan/width/depth place it on an orchestral stage (audience view: violins left,
// celli/basses right, winds centre, brass + percussion at the back).
// eq: extra per-instrument corrections on top of the high-pass.
export const MIX = {
  'Violins I': { target: -1.5, pan: -0.55, width: 0.6, depth: 0.12, hpf: 190, eq: [{ type: 'peak', f: 2900, q: 1.1, g: -2 }, { type: 'highshelf', f: 9000, g: 3 }] },
  'Violins I spicc': { target: -10, pan: -0.55, width: 0.6, depth: 0.12, hpf: 200, eq: [{ type: 'peak', f: 2900, q: 1.1, g: -2 }] },
  'Violins I trem': { target: -9, pan: -0.55, width: 0.6, depth: 0.15, hpf: 220, eq: [{ type: 'peak', f: 3000, q: 1, g: -2 }] },
  'Violins II': { target: -8, pan: -0.28, width: 0.55, depth: 0.15, hpf: 180, eq: [{ type: 'peak', f: 3000, q: 1, g: -1.5 }] },
  'Violins II spicc': { target: -8, pan: -0.28, width: 0.55, depth: 0.15, hpf: 190, eq: [{ type: 'peak', f: 3000, q: 1, g: -2 }] },
  Violas: { target: -8, pan: 0.16, width: 0.5, depth: 0.18, hpf: 120, eq: [{ type: 'peak', f: 400, q: 1, g: -1.5 }] },
  'Violas spicc': { target: -8, pan: 0.16, width: 0.5, depth: 0.18, hpf: 130, eq: [{ type: 'peak', f: 400, q: 1, g: -1.5 }] },
  Celli: { target: -5, pan: 0.42, width: 0.5, depth: 0.2, hpf: 50, eq: [{ type: 'peak', f: 260, q: 0.9, g: -2 }] },
  'Celli spicc': { target: -8, pan: 0.42, width: 0.5, depth: 0.2, hpf: 55, eq: [{ type: 'peak', f: 260, q: 0.9, g: -2 }] },
  Basses: { target: -11, pan: 0.58, width: 0.35, depth: 0.28, hpf: 32, eq: [{ type: 'peak', f: 180, q: 0.9, g: -2.5 }] },
  'Basses spicc': { target: -12, pan: 0.58, width: 0.35, depth: 0.28, hpf: 34, eq: [{ type: 'peak', f: 180, q: 0.9, g: -2.5 }] },
  'Violins pizz': { target: -9, pan: -0.45, width: 0.55, depth: 0.15, hpf: 180 },
  'Celli pizz': { target: -10, pan: 0.42, width: 0.45, depth: 0.2, hpf: 80 },
  'Basses pizz': { target: -14, pan: 0.58, width: 0.35, depth: 0.28, hpf: 45 },
  'Horns (theme)': { target: 0, pan: -0.3, width: 0.5, depth: 0.5, hpf: 60, eq: [{ type: 'peak', f: 380, q: 0.8, g: 1 }, { type: 'peak', f: 2600, q: 1.2, g: -1.5 }] },
  'Horns (harmony)': { target: -8, pan: -0.4, width: 0.5, depth: 0.55, hpf: 60, eq: [{ type: 'peak', f: 2600, q: 1.2, g: -1.5 }] },
  Trumpets: { target: -2, pan: 0.12, width: 0.3, depth: 0.6, hpf: 160, eq: [{ type: 'peak', f: 3200, q: 1.3, g: -3 }, { type: 'highshelf', f: 8000, g: -2 }] },
  Trombones: { target: -6, pan: 0.34, width: 0.4, depth: 0.62, hpf: 60, eq: [{ type: 'peak', f: 300, q: 0.9, g: -1.5 }, { type: 'peak', f: 2800, q: 1.2, g: -1.5 }] },
  Tuba: { target: -12, pan: 0.46, width: 0.3, depth: 0.65, hpf: 30, eq: [{ type: 'peak', f: 150, q: 0.9, g: -2 }] },
  Flute: { target: -5, pan: -0.12, width: 0.35, depth: 0.35, hpf: 260 },
  Oboe: { target: -7, pan: 0.08, width: 0.35, depth: 0.35, hpf: 230, eq: [{ type: 'peak', f: 1500, q: 1, g: -1 }] },
  Clarinet: { target: -4, pan: -0.04, width: 0.35, depth: 0.35, hpf: 140 },
  Bassoon: { target: -8, pan: 0.14, width: 0.35, depth: 0.38, hpf: 50 },
  Harp: { target: -9, pan: -0.62, width: 0.6, depth: 0.3, hpf: 60 },
  Celesta: { target: -4, pan: -0.35, width: 0.5, depth: 0.32, hpf: 320 },
  Glockenspiel: { target: -12, pan: 0.28, width: 0.4, depth: 0.6, hpf: 700 },
  Marimba: { target: -10, pan: -0.18, width: 0.5, depth: 0.32, hpf: 150 },
  Choir: { target: -9, pan: 0, width: 1, depth: 0.75, hpf: 180, eq: [{ type: 'peak', f: 2500, q: 1, g: -1.5 }, { type: 'highshelf', f: 8000, g: 2 }] },
  Timpani: { target: -7, pan: -0.1, width: 0.5, depth: 0.7, hpf: 45 },
  'Orchestral percussion': { target: -8, pan: 0.12, width: 0.8, depth: 0.7, hpf: 35 },
  'FX Taiko ensemble': { target: -8, pan: 0, width: 1, depth: 0.5, hpf: 50 },
  'FX Impact': { target: -11, pan: 0, width: 1, depth: 0.3, hpf: 30 },
  'FX Cymbal swell': { target: -11, pan: 0, width: 1, depth: 0.5, hpf: 1800 },
  'FX Riser': { target: -14, pan: 0, width: 1, depth: 0.5, hpf: 200 },
  'FX Sub pulse': { target: -14, pan: 0, width: 0, depth: 0, hpf: 28, lpf: 140, noRoom: true },
  'FX Sparkle pad': { target: -15, pan: 0, width: 1, depth: 0.6, hpf: 1400 }
}
const SECTIONS = [['Intro', 1, 3], ['A', 3, 11], ['B', 11, 19], ['C', 19, 27], ['D', 27, 35], ['Tail', 35, 39]]
// Global room: send = base + k·depth, wet return levels.
const ROOM = { erWetDb: -8, hallWetDb: -9, erSend: [0.35, 0.65], hallSend: [0.3, 0.7], hallHpf: 200, hallLpf: 9000 }
const MASTER = {
  hpf: 32,
  eq: [{ type: 'lowshelf', f: 70, q: 0.7, g: -1.5 }, { type: 'peak', f: 280, q: 0.9, g: -2.5 }, { type: 'peak', f: 450, q: 1, g: -1.5 }, { type: 'peak', f: 4000, q: 0.7, g: 1.5 }, { type: 'highshelf', f: 10000, g: 3 }],
  // Glue: ~2.5 dB on the tutti, near nothing on B/tail — the climax sits a
  // little closer to the bed so the game's stingers still read over it.
  comp: { threshDb: -22, ratio: 2.2, kneeDb: 8, attackMs: 35, releaseMs: 320 },
  sat: { drive: 1.5, mix: 0.2 },
  exciter: { hpA: 3000, hpB: 6500, drive: 5, mixDb: -1 },
  targetLufs: -16,
  ceilingDbTP: -1.5
}

// ─── MIDI ────────────────────────────────────────────────────────────────────
const midBuf = readFileSync(join(OUT, 'legions-theme.mid'))
const midi = BasicMIDI.fromArrayBuffer(midBuf.buffer.slice(midBuf.byteOffset, midBuf.byteOffset + midBuf.byteLength), 'legions-theme.mid')
const PPQ = midi.timeDivision
const bpm = midi.tempoChanges.find((t) => t.ticks === 0 && t.tempo !== 120)?.tempo ?? midi.tempoChanges[midi.tempoChanges.length - 1].tempo
if (midi.tempoChanges.some((t) => t.ticks > 0)) throw new Error('renderer assumes one tempo')
const spb = 60 / bpm
const tickToSample = (t) => Math.round(((t / PPQ) * spb) * SR)
let loopEndTick = null
for (const tr of midi.tracks) for (const e of tr.events) if (e.statusByte === 0x06 && new TextDecoder().decode(e.data) === 'loopEnd') loopEndTick = e.ticks
if (loopEndTick == null) throw new Error('no loopEnd marker in the MIDI')
const L = tickToSample(loopEndTick)
const TOTAL = L + TAIL_S * SR
log(`MIDI: ${midi.tracks.length} tracks, ${bpm} BPM, loop = ${L} samples (${(L / SR).toFixed(3)} s)`)

const tracks = midi.tracks.map((tr, index) => {
  const events = tr.events.filter((e) => e.statusByte >= 0x80 && e.statusByte < 0xf0).map((e) => ({ s: tickToSample(e.ticks), st: e.statusByte, d: Array.from(e.data) }))
  return { index, name: tr.name, events }
}).filter((t) => t.events.some((e) => (e.st & 0xf0) === 0x90))

// ─── SoundFont stems ────────────────────────────────────────────────────────
const sfHash = readFileSync(join(HERE, 'soundfont.sha256'), 'utf8').split(/\s+/)[0]
let bank = null
const loadBank = () => {
  if (bank) return bank
  const b = readFileSync(SF2)
  bank = SoundBankLoader.fromArrayBuffer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
  return bank
}
async function renderSf (tr) {
  const synth = new SpessaSynthProcessor(SR, { effectsEnabled: false, maxBufferSize: 128, eventsEnabled: false })
  synth.soundBankManager.addSoundBank(loadBank(), 'main')
  await synth.processorInitialized
  synth.setSystemParameter('interpolationType', InterpolationTypes.hermite)
  synth.setSystemParameter('voiceCap', 600)
  synth.setSystemParameter('autoAllocateVoices', true)
  const outL = new Float32Array(TOTAL); const outR = new Float32Array(TOTAL)
  const ev = tr.events
  let ei = 0; let pos = 0; let preset = null
  while (pos < TOTAL) {
    while (ei < ev.length && ev[ei].s <= pos) {
      const { st, d } = ev[ei++]
      const ch = st & 0x0f
      switch (st & 0xf0) {
        case 0x90: d[1] > 0 ? synth.noteOn(ch, d[0], d[1]) : synth.noteOff(ch, d[0]); break
        case 0x80: synth.noteOff(ch, d[0]); break
        case 0xb0: synth.controllerChange(ch, d[0], d[1]); break
        case 0xc0: synth.programChange(ch, d[0]); preset = synth.midiChannels[ch].preset?.name; break
        case 0xe0: synth.pitchWheel(ch, d[0] | (d[1] << 7)); break
      }
    }
    const next = ei < ev.length ? ev[ei].s : TOTAL
    const n = Math.max(1, Math.min(128, next - pos, TOTAL - pos))
    synth.process(outL, outR, pos, n)
    pos += n
  }
  return { L: outL, R: outR, preset }
}

// ─── Synth stems ────────────────────────────────────────────────────────────
function renderFx (tr) {
  const outL = new Float32Array(TOTAL); const outR = new Float32Array(TOTAL)
  const notes = []
  for (const e of tr.events) {
    const type = e.st & 0xf0
    if (type === 0x90 && e.d[1] > 0) notes.push({ pitch: e.d[0], vel: e.d[1], s: e.s, end: null })
    else if (type === 0x80 || (type === 0x90 && e.d[1] === 0)) {
      const n = notes.find((x) => x.pitch === e.d[0] && x.end == null)
      if (n) n.end = e.s
    }
  }
  const kind = tr.name.replace(/^FX /, '')
  notes.forEach((n, i) => {
    const lenS = ((n.end ?? n.s + SR) - n.s) / SR
    const seed = 1000 + i * 31 + tr.index * 7
    if (kind.startsWith('Taiko')) D.taiko(outL, outR, n.s, SR, n.pitch, n.vel, seed)
    else if (kind.startsWith('Impact')) D.boom(outL, outR, n.s, SR, n.vel, lenS / spb, spb, seed)
    else if (kind.startsWith('Cymbal swell')) D.swell(outL, outR, n.s, SR, lenS, n.vel, seed)
    else if (kind.startsWith('Riser')) D.riser(outL, outR, n.s, SR, lenS, n.vel, seed)
    else if (kind.startsWith('Sub')) D.sub(outL, outR, n.s, SR, n.pitch, n.vel, lenS)
    else if (kind.startsWith('Sparkle')) D.sparkle(outL, outR, n.s, SR, n.pitch, n.vel, lenS, seed)
    else throw new Error('unknown FX track ' + tr.name)
  })
  return { L: outL, R: outR, preset: `synth:${kind}` }
}

async function stem (tr) {
  const isFx = tr.name.startsWith('FX ')
  const key = createHash('sha1').update(JSON.stringify({ v: RENDER_VERSION, sfHash, SR, L, TAIL_S, name: tr.name, ev: tr.events, fx: isFx ? readFileSync(join(HERE, 'dsp.mjs')) .toString() : '' })).digest('hex').slice(0, 16)
  const file = join(CACHE, `${tr.name.replace(/[^a-z0-9]+/gi, '_')}.${key}.f32`)
  usedCache.add(file); usedCache.add(file + '.json')
  if (existsSync(file) && !args.has('--no-cache')) {
    const b = readFileSync(file)
    const f = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4)
    const meta = JSON.parse(readFileSync(file + '.json', 'utf8'))
    return { L: f.slice(0, TOTAL), R: f.slice(TOTAL, 2 * TOTAL), preset: meta.preset, cached: true, key }
  }
  const r = isFx ? renderFx(tr) : await renderSf(tr)
  const both = new Float32Array(2 * TOTAL); both.set(r.L, 0); both.set(r.R, TOTAL)
  writeFileSync(file, Buffer.from(both.buffer)); writeFileSync(file + '.json', JSON.stringify({ preset: r.preset }))
  return { ...r, key }
}

// ─── Render every stem, fold its ring-out onto the loop head ────────────────
const stems = []
for (const tr of tracks) {
  const t = Date.now()
  const s = await stem(tr)
  const fl = new Float32Array(L); const fr = new Float32Array(L)
  fl.set(s.L.subarray(0, L)); fr.set(s.R.subarray(0, L))
  for (let i = L; i < TOTAL; i++) { fl[(i - L) % L] += s.L[i]; fr[(i - L) % L] += s.R[i] }
  let pk = 0; for (let i = 0; i < L; i++) pk = Math.max(pk, Math.abs(fl[i]), Math.abs(fr[i]))
  stems.push({ name: tr.name, L: fl, R: fr, preset: s.preset, key: s.key })
  log(`${s.cached ? 'cached ' : 'rendered'} ${tr.name.padEnd(24)} ${String(s.preset).padEnd(24)} peak ${D.gainToDb(pk).toFixed(1)} dBFS  ${s.cached ? '' : (Date.now() - t) + ' ms'}`)
}

// ─── Per-stem processing + level from measured active loudness ──────────────
/** Mean-square level (dB) over the 100 ms windows where the stem is really playing. */
function activeLevel (Lc, Rc) {
  const w = Math.round(0.1 * SR); const lv = []
  for (let s = 0; s + w <= Lc.length; s += w) {
    let e = 0; for (let i = s; i < s + w; i++) e += Lc[i] * Lc[i] + Rc[i] * Rc[i]
    lv.push(e / (2 * w))
  }
  const mx = Math.max(...lv)
  const act = lv.filter((v) => v > mx * 1e-3) // within 30 dB of its loudest moment
  return 10 * Math.log10(act.reduce((a, b) => a + b, 0) / act.length + 1e-15)
}
const dry = [new Float32Array(L), new Float32Array(L)]
const erBus = [new Float32Array(L), new Float32Array(L)]
const hallBus = [new Float32Array(L), new Float32Array(L)]
const report = []
for (const s of stems) {
  const mx = MIX[s.name]
  if (!mx) throw new Error(`no MIX entry for "${s.name}"`)
  // EQ (circular) + seating — cached per (stem, settings) so mix passes are quick
  const chain = [...D.butter4('hp', mx.hpf), ...(mx.lpf ? D.butter4('lp', mx.lpf) : []), ...(mx.eq || [])]
  if (mx.depth > 0) chain.push({ type: 'highshelf', f: 5000, g: -3 * mx.depth })
  const pkey = createHash('sha1').update(JSON.stringify({ k: s.key, chain, pan: mx.pan, width: mx.width, v: 1 })).digest('hex').slice(0, 16)
  const pfile = join(CACHE, `proc.${pkey}.f32`)
  usedCache.add(pfile)
  if (existsSync(pfile) && !args.has('--no-cache')) {
    const b = readFileSync(pfile); const f = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4)
    s.L = f.slice(0, L); s.R = f.slice(L, 2 * L)
  } else {
    for (const spec of chain) for (const ch of [s.L, s.R]) D.biquadCircular(spec, SR, ch)
    D.place(s.L, s.R, { pan: mx.pan, width: mx.width }, SR)
    const both = new Float32Array(2 * L); both.set(s.L, 0); both.set(s.R, L)
    writeFileSync(pfile, Buffer.from(both.buffer))
  }
  const level = activeLevel(s.L, s.R)
  const gain = D.dbToGain(mx.target - level - 18) // lead sits at −18 dBFS RMS pre-master
  const dryG = gain * (1 - 0.25 * mx.depth)
  const erG = mx.noRoom ? 0 : gain * (ROOM.erSend[0] + ROOM.erSend[1] * mx.depth)
  const hallG = mx.noRoom ? 0 : gain * (ROOM.hallSend[0] + ROOM.hallSend[1] * mx.depth)
  for (let c = 0; c < 2; c++) {
    const x = c ? s.R : s.L
    for (let i = 0; i < L; i++) { const v = x[i]; dry[c][i] += v * dryG; erBus[c][i] += v * erG; hallBus[c][i] += v * hallG }
  }
  // Balance matrix: this stem's dry level (dB, after gain) in every section,
  // plus its low-end (<120 Hz) share — what the critique loop reads.
  const sec = {}
  const lowL = Float32Array.from(s.L); const lowR = Float32Array.from(s.R)
  for (const sp of D.butter4('lp', 120)) for (const ch of [lowL, lowR]) D.biquadCircular(sp, SR, ch)
  for (const [nm, b0, b1] of SECTIONS) {
    const a = Math.round((b0 - 1) * 4 * spb * SR); const b = Math.round((b1 - 1) * 4 * spb * SR)
    let e = 0; let el = 0
    for (let i = a; i < b; i++) { e += s.L[i] ** 2 + s.R[i] ** 2; el += lowL[i] ** 2 + lowR[i] ** 2 }
    const db = 10 * Math.log10((e * dryG * dryG) / (2 * (b - a)) + 1e-15)
    const dbl = 10 * Math.log10((el * dryG * dryG) / (2 * (b - a)) + 1e-15)
    sec[nm] = db > -80 ? { db: +db.toFixed(1), lowDb: +dbl.toFixed(1) } : null
  }
  report.push({ name: s.name, preset: s.preset, activeDb: +level.toFixed(1), gainDb: +D.gainToDb(gain).toFixed(1), target: mx.target, sections: sec })
  s.L = null; s.R = null
}
log('mixed', stems.length, 'stems')

// ─── Room: circular convolution with generated IRs ──────────────────────────
const erIR = D.earlyReflectionsIR(SR)
const hallIR = D.hallIR(SR)
for (const ch of hallBus) { for (const sp of [...D.butter4('hp', ROOM.hallHpf), { type: 'lp', f: ROOM.hallLpf, q: 0.7 }]) D.biquadCircular(sp, SR, ch) }
const er = [D.convolveCircular(erBus[0], erIR[0]), D.convolveCircular(erBus[1], erIR[1])]
const hall = [D.convolveCircular(hallBus[0], hallIR[0]), D.convolveCircular(hallBus[1], hallIR[1])]
log('reverb done')
const erW = D.dbToGain(ROOM.erWetDb); const hallW = D.dbToGain(ROOM.hallWetDb)
const rmsDb = (a, b, k = 1) => { let e = 0; for (let i = 0; i < L; i++) e += a[i] * a[i] + b[i] * b[i]; return 10 * Math.log10((e * k * k) / (2 * L)) }
const roomReport = { dryDb: +rmsDb(...dry).toFixed(1), erDb: +rmsDb(...er, erW).toFixed(1), hallDb: +rmsDb(...hall, hallW).toFixed(1) }
log(`room: dry ${roomReport.dryDb} dB, early reflections ${roomReport.erDb} dB, hall ${roomReport.hallDb} dB (RMS)`)
const mix = [new Float32Array(L), new Float32Array(L)]
for (let c = 0; c < 2; c++) for (let i = 0; i < L; i++) mix[c][i] = dry[c][i] + er[c][i] * erW + hall[c][i] * hallW

// Keep a pre-master copy for analysis (reverb-to-dry, section balance).
D.writeWavF32(join(OUT, 'legions-theme-premaster.wav'), mix[0], mix[1], SR)

// ─── Master ─────────────────────────────────────────────────────────────────
const [ML, MR] = mix
for (const spec of [...D.butter4('hp', MASTER.hpf), ...MASTER.eq]) for (const ch of [ML, MR]) D.biquadCircular(spec, SR, ch)
// Pre-gain so the compressor sees a consistent level (−18 LUFS going in).
let lu = D.loudness(ML, MR, SR).integrated
let g = D.dbToGain(-18 - lu)
for (let i = 0; i < L; i++) { ML[i] *= g; MR[i] *= g }
const grTrace = D.compress(ML, MR, SR, MASTER.comp)
D.saturate(ML, MR, MASTER.sat)
D.exciter(ML, MR, SR, MASTER.exciter)
// Loudness → limiter, iterated so the LIMITED loop lands on the target.
let pre = 0; let lim = null; let finalL = null; let finalR = null; let meas = null
for (let it = 0; it < 6; it++) {
  lu = D.loudness(ML, MR, SR).integrated
  const gain = D.dbToGain(MASTER.targetLufs - lu + pre)
  finalL = new Float32Array(L); finalR = new Float32Array(L)
  for (let i = 0; i < L; i++) { finalL[i] = ML[i] * gain; finalR[i] = MR[i] * gain }
  lim = D.limitTruePeak(finalL, finalR, SR, { ceilingDb: MASTER.ceilingDbTP, lookMs: 1.5, releaseMs: 90 })
  meas = D.loudness(finalL, finalR, SR)
  const err = MASTER.targetLufs - meas.integrated
  log(`master pass ${it + 1}: pre ${pre.toFixed(2)} dB → ${meas.integrated.toFixed(2)} LUFS, limiter max ${lim.maxReductionDb.toFixed(2)} dB on ${lim.limitedPct.toFixed(2)}% of samples`)
  if (Math.abs(err) < 0.05) break
  pre += err
}
const tpEnv = [D.truePeakEnvelope(finalL), D.truePeakEnvelope(finalR)]
let tp = 0; for (const e of tpEnv) for (let i = 0; i < L; i++) tp = Math.max(tp, e[i])
const gr = [...grTrace].sort((a, b) => a - b)
const stats = {
  sectionsDef: SECTIONS,
  room: roomReport,
  durationS: L / SR,
  samples: L,
  integratedLufs: +meas.integrated.toFixed(2),
  lra: +meas.lra.toFixed(2),
  truePeakDbtp: +D.gainToDb(tp).toFixed(2),
  compressorGrDb: { median: +gr[Math.floor(gr.length / 2)].toFixed(2), p95: +gr[Math.floor(gr.length * 0.95)].toFixed(2), max: +gr[gr.length - 1].toFixed(2) },
  limiter: { maxReductionDb: +lim.maxReductionDb.toFixed(2), limitedPct: +lim.limitedPct.toFixed(3) },
  stems: report
}
D.writeWav24(join(OUT, 'legions-theme-master.wav'), finalL, finalR, SR)
writeFileSync(join(OUT, 'render-stats.json'), JSON.stringify({ ...stats, shortTerm: meas.shortTerm.map((v) => +v.toFixed(2)), momentary: meas.momentary.map((v) => +v.toFixed(2)), hopS: meas.hopS }, null, 1))
log(`master: ${stats.durationS.toFixed(3)} s, ${stats.integratedLufs} LUFS, LRA ${stats.lra} LU, TP ${stats.truePeakDbtp} dBTP, comp GR median ${stats.compressorGrDb.median} / p95 ${stats.compressorGrDb.p95} dB`)
console.table(report.map(({ sections, ...r }) => r))
// Balance matrix (dry dB after gain; '·' = silent). Low-end column = <120 Hz part.
const hdr = SECTIONS.map(([n]) => n.padStart(11)).join('')
console.log('stem'.padEnd(24) + hdr)
for (const r of report) console.log(r.name.padEnd(24) + SECTIONS.map(([n]) => { const v = r.sections[n]; return (v ? `${v.db.toFixed(0)}/${v.lowDb.toFixed(0)}` : '·').padStart(11) }).join(''))

// Prune cache entries this render did not use (older takes of changed stems).
for (const f of readdirSync(CACHE)) { const p = join(CACHE, f); if (!usedCache.has(p)) { try { unlinkSync(p) } catch {} } }

// ─── Encode ─────────────────────────────────────────────────────────────────
if (!args.has('--no-encode')) {
  const req = createRequire(join(ROOT, 'package.json'))
  const ffmpeg = req('ffmpeg-static')
  const ogg = join(OUT, 'legions-theme.ogg')
  const q = process.env.VORBIS_Q || '4.3' // q5 lands at ~1.73 MB, q4.5 right at 1.60 MB; 4.3 ≈ 141 kb/s leaves headroom under the 1.6 MB budget
  execFileSync(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', '-i', join(OUT, 'legions-theme-master.wav'),
    '-c:a', 'libvorbis', '-q:a', q, '-metadata', 'title=Legions Theme', '-metadata', 'artist=Merge Legions',
    '-metadata', 'LOOPSTART=0', '-metadata', `LOOPLENGTH=${L}`, ogg])
  const size = statSync(ogg).size
  log(`OGG Vorbis q${q}: ${(size / 1e6).toFixed(3)} MB (${((size * 8) / (L / SR) / 1000).toFixed(0)} kb/s)`)
  const dest = join(ROOT, 'public', 'audio', 'music', 'legions-theme.ogg')
  copyFileSync(ogg, dest)
  log('→', dest)
}
