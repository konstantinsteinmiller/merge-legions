#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════════════
//  MERGE LEGIONS — "Legions Theme"            (original composition, 2026)
//  One seamless 38-bar loop · 4/4 · 104 BPM · D major with a B-minor rise
// ════════════════════════════════════════════════════════════════════════════
//
// This file IS the score. It builds every voice note by note — pitches,
// velocities, articulations, CC2 dynamics, humanised timing — and writes a
// Standard MIDI File (format 1, 480 PPQ) plus a JSON score for the checker.
// `render.mjs` turns the MIDI into audio; nothing musical lives anywhere else.
//
// FORM (bar numbers are loop bars; the loop wraps from bar 38 back to bar 1)
//   Intro  1–2    D     the 3-3-2 string pulse starts, horns breathe, timpani roll
//   A      3–10   D     HERO THEME: horns alone (3–6), violins join an octave up (7–10)
//   B      11–18  D→    "planning": pizzicato, marimba, harp; the theme's head
//                       passed between clarinet, flute and oboe in counterpoint
//   C      19–26  Bm    the rise: spiccato ostinato 8ths→16ths, taiko, trombone
//                       stabs, the theme turned minor, choir; the bass climbs
//                       A–A#–B, then bVI–bVII (Bb–C) lift into …
//   D      27–34  D     the final statement: full orchestra + choir, theme in
//                       three octaves, cello/bassoon countermelody
//                       (FINAL_LIFT = 2 renders it a whole step up, in E)
//   Tail   35–38  →D    subito p; Gmaj7, the theme's head echoed on celesta,
//                       Bm7 – Em7 – A7sus4 A7 → back to D
//
// THE MOTIF — rhythm "♩ ♩ ♪ ♩." / "♩. ♪ ♩ ♩": an upward reach 1–5–6–3′ (the
// high 3rd lands on the off-beat and is held — the "push"), answered by a
// falling 2′–1′–6–5. The consequent climbs to the 6th (B5) before settling.
// It is recoloured in every section: major (A), on IV in the woodwinds (B),
// minor with a flattened 6th (C), tutti in three octaves (D), and as a
// celesta echo over Gmaj7 / Bm7 (tail).
//
// Run:  node compose.mjs         → out/legions-theme.mid + out/legions-theme.score.json
// ════════════════════════════════════════════════════════════════════════════

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = join(HERE, 'out')

// ─── Time ────────────────────────────────────────────────────────────────────
export const BPM = 104
export const PPQ = 480
export const LOOP_BARS = 38
export const LOOP_BEATS = LOOP_BARS * 4
/** Absolute beat of (1-based bar, beat offset 0..4). */
const B = (bar, beat = 0) => (bar - 1) * 4 + beat
const msToBeats = (ms) => (ms / 1000) * (BPM / 60)

// ─── Deterministic randomness (humanisation must re-render identically) ─────
function mulberry32 (seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rnd = mulberry32(0x1e61075)
/** Roughly gaussian in [-1, 1] (sum of three uniforms). */
const jitter = () => (rnd() + rnd() + rnd() - 1.5) / 1.5

// ─── Pitch ───────────────────────────────────────────────────────────────────
const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 }
/** 'F#5' → 78 (C4 = 60). */
export const m = (name) => {
  const r = /^([A-G](?:#|b)?)(-?\d)$/.exec(name)
  if (!r) throw new Error(`bad pitch ${name}`)
  return 12 * (Number(r[2]) + 1) + PC[r[1]]
}
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
export const pname = (p) => `${NAMES[p % 12]}${Math.floor(p / 12) - 1}`

// ─── Chords ──────────────────────────────────────────────────────────────────
const QUAL = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  7: [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  sus4: [0, 5, 7],
  '7sus4': [0, 5, 7, 10],
  add9: [0, 4, 7, 2],
  m7b5: [0, 3, 6, 10],
  m9: [0, 3, 7, 10, 2]
}
export function parseChord (sym) {
  const [main, slash] = sym.split('/')
  const r = /^([A-G](?:#|b)?)(.*)$/.exec(main)
  const q = QUAL[r[2]]
  if (!q) throw new Error(`unknown chord quality in ${sym}`)
  const root = PC[r[1]]
  const pcs = q.map((i) => (root + i) % 12)
  const bass = slash ? PC[slash] : root
  // Tones a voicing must not drop: the third (or the suspension) and a 7th.
  const essential = [pcs[1]]
  if (q.length >= 4 && (q[3] === 10 || q[3] === 11)) essential.push(pcs[3])
  if (!pcs.includes(bass)) pcs.push(bass)
  return { sym, root, pcs, bass, third: pcs[1], essential }
}

// ─── The final statement's key ──────────────────────────────────────────────
// 0 — D major, reached through a bVI–bVII (Bb–C) whole-step climb out of the
//     B-minor rise. The shipped version: the game's merge chimes, stingers and
//     fanfares are tuned to D, and they fire at any moment of the loop.
// 2 — the classic whole-step lift to E major (the theme a tone higher, B7 as
//     its dominant). Brighter, but the chimes' D and A rub against E major's
//     D# and G# for those 18 s. One constant; everything below follows it.
export const FINAL_LIFT = 0

/** Transpose a chord symbol ('F#7/A#', 'Bm7', 'Gmaj7' …) by k semitones. */
function transposeChord (sym, k) {
  if (!k) return sym
  const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  return sym.replace(/[A-G](?:#|b)?/g, (n) => SHARP[(PC[n] + k + 12) % 12])
}

// The hero theme's progression (bars 3–10); section D restates it.
const A_PROGRESSION = [
  [3, 0, 'D'], [4, 0, 'Bm7'], [5, 0, 'G'], [5, 2, 'A'], [6, 0, 'E7/G#'], [6, 2, 'A'],
  [7, 0, 'D'], [7, 2, 'D/C#'], [8, 0, 'Bm7'], [8, 2, 'Bm/A'], [9, 0, 'Gmaj7'], [9, 2, 'A7sus4'], [9, 3, 'A7'],
  [10, 0, 'D']
]

// ─── Harmony (the whole loop) ───────────────────────────────────────────────
// [bar, beat, chord]. Each chord lasts until the next entry.
export const HARMONY = [
  // Intro — tonic pedal, IV/I and V/I colour the pulse
  [1, 0, 'D'], [2, 0, 'G/D'], [2, 2, 'A/D'],
  // A — hero theme, antecedent (half cadence on V) + consequent (PAC)
  ...A_PROGRESSION,
  [10, 2, 'D7'], // D7 = V/IV, tips into B's Gmaj7
  // B — planning: descending diatonic 7ths, then A/G lifts to F#7 (V of Bm)
  [11, 0, 'Gmaj7'], [12, 0, 'D/F#'], [13, 0, 'Em7'], [14, 0, 'A7sus4'], [14, 2, 'A7'],
  [15, 0, 'Gmaj7'], [16, 0, 'A/G'], [17, 0, 'F#m7'], [18, 0, 'F#7sus4'], [18, 2, 'F#7'],
  // C — B minor rise: i–VI | VII–iv | i | iiø–V, then the bass climbs A–A#–B …
  [19, 0, 'Bm'], [19, 2, 'G'], [20, 0, 'A'], [20, 2, 'Em'], [21, 0, 'Bm'], [21, 2, 'Bm/A'],
  [22, 0, 'C#m7b5/G'], [22, 2, 'F#7'], [23, 0, 'Bm'], [23, 2, 'G'], [24, 0, 'A'], [24, 2, 'F#/A#'],
  // … and turns toward the final statement:
  //   FINAL_LIFT 0: i–VI, then bVI–bVII (Bb–C) climbing whole steps into D
  //   FINAL_LIFT 2: i–N (Neapolitan C), B7 = V of the new key, E
  ...(FINAL_LIFT === 2
    ? [[25, 0, 'Bm'], [25, 2, 'Cmaj7'], [26, 0, 'B7sus4'], [26, 2, 'B7']]
    : [[25, 0, 'Bm'], [25, 2, 'G'], [26, 0, 'Bb'], [26, 2, 'C']]),
  // D — the final statement: the A progression (bars 3–10) in the lifted key
  ...A_PROGRESSION.map(([bar, beat, sym]) => [bar + 24, beat, transposeChord(sym, FINAL_LIFT)]),
  // Tail — the tonic slips to Gmaj7 (E→G chromatic mediant when lifted; plain IV
  // in D), then IV–vi–ii–V home. No sustained C-natural: the merge chimes climb
  // D E F# A B, and a C pad would rub against every one of them.
  [35, 0, 'Gmaj7'], [36, 0, 'Bm7'], [37, 0, 'Em7'], [38, 0, 'A7sus4'], [38, 2, 'A7']
].map(([bar, beat, sym]) => ({ beat: B(bar, beat), sym, chord: parseChord(sym) }))

export function chordAt (beat) {
  let c = HARMONY[0]
  for (const h of HARMONY) { if (h.beat <= beat + 1e-9) c = h; else break }
  return c.chord
}
/** Harmony segments overlapping [from, to). */
function segments (from, to) {
  const out = []
  for (let i = 0; i < HARMONY.length; i++) {
    const s = HARMONY[i].beat
    const e = i + 1 < HARMONY.length ? HARMONY[i + 1].beat : LOOP_BEATS
    const a = Math.max(s, from); const b = Math.min(e, to)
    if (b > a + 1e-9) out.push({ start: a, end: b, chord: HARMONY[i].chord })
  }
  return out
}

// ─── Energy (0..1 per bar): drives CC2 dynamics and helper velocities ───────
//                 1     2     3     4     5     6     7     8     9    10
const ENERGY = [0, 0.40, 0.52, 0.68, 0.70, 0.72, 0.74, 0.76, 0.78, 0.82, 0.70,
  //               11    12    13    14    15    16    17    18
  0.40, 0.40, 0.42, 0.44, 0.46, 0.48, 0.54, 0.62,
  //               19    20    21    22    23    24    25    26
  0.64, 0.66, 0.70, 0.74, 0.80, 0.84, 0.90, 0.96,
  //               27    28    29    30    31    32    33    34
  1.00, 0.95, 0.96, 0.96, 1.00, 0.97, 1.00, 0.92,
  //               35    36    37    38
  0.36, 0.34, 0.36, 0.46]
/** Energy interpolated inside a bar toward the next bar (natural hairpins). */
export function energyAt (beat) {
  const barF = beat / 4
  const i = Math.min(LOOP_BARS - 1, Math.floor(barF))
  const f = barF - i
  const a = ENERGY[i + 1]
  const b = i + 2 <= LOOP_BARS ? ENERGY[i + 2] : ENERGY[1]
  // Hold most of the bar, lean toward the next bar only in its last half.
  const t = Math.max(0, (f - 0.5) * 2)
  return a + (b - a) * t * t
}

// ─── Instruments ────────────────────────────────────────────────────────────
// bank/prog = MuseScore_General presets ("Expr." presets take their dynamics
// from CC2). range = the instrument's real sounding range (checked by
// check-score.mjs). dyn = CC2 span mapped from energy 0..1. seat = orchestral
// placement used by render.mjs for pan and depth.
export const TRACKS = [
  // Strings — sectional samples, sustain (Expr.) + short (Fast) per section.
  // Violins I carry melody (8ths), so they use the quicker-speaking "Fast Expr.";
  // the short channels get CC72/CC73 (release/attack) pulled down → spiccato.
  { id: 'vln1', name: 'Violins I', bank: 21, prog: 48, expr: true, range: ['G3', 'E7'], dyn: [40, 118] },
  { id: 'vln1s', name: 'Violins I spicc', bank: 20, prog: 48, short: true, range: ['G3', 'C7'] },
  { id: 'vln1t', name: 'Violins I trem', bank: 21, prog: 44, expr: true, range: ['G3', 'C7'], dyn: [30, 100] },
  { id: 'vln2', name: 'Violins II', bank: 26, prog: 49, expr: true, range: ['G3', 'C7'], dyn: [36, 108] },
  { id: 'vln2s', name: 'Violins II spicc', bank: 25, prog: 48, short: true, range: ['G3', 'C7'] },
  { id: 'vla', name: 'Violas', bank: 31, prog: 49, expr: true, range: ['C3', 'E6'], dyn: [36, 108] },
  { id: 'vlas', name: 'Violas spicc', bank: 30, prog: 48, short: true, range: ['C3', 'E6'] },
  { id: 'vc', name: 'Celli', bank: 41, prog: 49, expr: true, range: ['C2', 'A5'], dyn: [40, 115] },
  { id: 'vcs', name: 'Celli spicc', bank: 40, prog: 48, short: true, range: ['C2', 'A5'] },
  { id: 'cb', name: 'Basses', bank: 51, prog: 49, expr: true, range: ['E1', 'G3'], dyn: [40, 110] },
  { id: 'cbs', name: 'Basses spicc', bank: 50, prog: 48, short: true, range: ['E1', 'G3'] },
  { id: 'pizzV', name: 'Violins pizz', bank: 20, prog: 45, range: ['G3', 'C7'] },
  { id: 'pizzC', name: 'Celli pizz', bank: 40, prog: 45, range: ['C2', 'A5'] },
  { id: 'pizzB', name: 'Basses pizz', bank: 50, prog: 45, range: ['E1', 'G3'] },
  // Brass
  { id: 'hn', name: 'Horns (theme)', bank: 17, prog: 60, expr: true, range: ['B1', 'F5'], dyn: [44, 120] },
  { id: 'hn2', name: 'Horns (harmony)', bank: 17, prog: 60, expr: true, range: ['B1', 'F5'], dyn: [34, 100] },
  { id: 'tpt', name: 'Trumpets', bank: 17, prog: 56, expr: true, range: ['F#3', 'B5'], dyn: [50, 118] },
  { id: 'tbn', name: 'Trombones', bank: 17, prog: 57, expr: true, range: ['E2', 'F5'], dyn: [40, 112] },
  { id: 'tba', name: 'Tuba', bank: 17, prog: 58, expr: true, range: ['D1', 'F4'], dyn: [40, 104] },
  // Woodwinds
  { id: 'fl', name: 'Flute', bank: 17, prog: 73, expr: true, range: ['C4', 'D7'], dyn: [44, 110] },
  { id: 'ob', name: 'Oboe', bank: 17, prog: 68, expr: true, range: ['A#3', 'A6'], dyn: [44, 104] },
  { id: 'cl', name: 'Clarinet', bank: 17, prog: 71, expr: true, range: ['D3', 'A#6'], dyn: [44, 104] },
  { id: 'bsn', name: 'Bassoon', bank: 17, prog: 70, expr: true, range: ['A#1', 'E5'], dyn: [44, 100] },
  // Keyboards, plucked, mallets, voices
  { id: 'harp', name: 'Harp', bank: 0, prog: 46, range: ['C1', 'G#7'] },
  { id: 'cel', name: 'Celesta', bank: 0, prog: 8, range: ['C4', 'C8'] },
  { id: 'glk', name: 'Glockenspiel', bank: 0, prog: 9, range: ['G5', 'C8'] },
  { id: 'mar', name: 'Marimba', bank: 0, prog: 12, range: ['C2', 'C7'] },
  { id: 'choir', name: 'Choir', bank: 17, prog: 52, expr: true, range: ['C3', 'A5'], dyn: [36, 104] },
  // Percussion
  { id: 'timp', name: 'Timpani', bank: 0, prog: 47, range: ['D2', 'A3'] },
  { id: 'perc', name: 'Orchestral percussion', bank: 0, prog: 48, drum: true },
  // Synthesised layers — rendered by render.mjs's DSP, not the SoundFont.
  // Their notes are cues: pitch/velocity/duration parameterise the synth.
  { id: 'fxTaiko', name: 'FX Taiko ensemble', synth: 'taiko' },
  { id: 'fxBoom', name: 'FX Impact', synth: 'boom' },
  { id: 'fxSwell', name: 'FX Cymbal swell', synth: 'swell' },
  { id: 'fxRiser', name: 'FX Riser', synth: 'riser' },
  { id: 'fxSub', name: 'FX Sub pulse', synth: 'sub' },
  { id: 'fxSparkle', name: 'FX Sparkle pad', synth: 'sparkle' }
]
const TRACK = Object.fromEntries(TRACKS.map((t) => [t.id, t]))
for (const t of TRACKS) if (t.range) t.lo = m(t.range[0]), t.hi = m(t.range[1])

// Percussion map (MuseScore_General "Orchestra Kit", drum program 48)
const KIT = { bd: 36, bd2: 35, snare: 38, crash: 57, crash2: 59, tri: 81, bellTree: 84, taikoS: 86, taikoL: 87 }
// Synth taiko voices (fxTaiko pitches)
const TK = { big: 36, mid: 38, small: 41 }

// ─── Event store ─────────────────────────────────────────────────────────────
/** @type {{track:string,pitch:number,start:number,dur:number,vel:number,tag?:string,human?:number}[]} */
const NOTES = []
/** CC2 dynamic overrides: track → [{from,to,v0,v1}] (else energy mapping). */
const HAIRPINS = {}

/** vel null on an expressive track = "take it from the CC2 curve" (resolved
 *  after the whole score exists, so later hairpins count). */
function note (track, pitch, start, dur, vel, opts = {}) {
  if (!TRACK[track]) throw new Error(`no track ${track}`)
  if (typeof pitch === 'string') pitch = m(pitch)
  NOTES.push({ track, pitch, start, dur, vel: vel == null ? null : Math.round(vel), tag: opts.tag, human: opts.human, accent: opts.accent || 0 })
}
/** CC2 hairpin on an expressive track over [from, to). */
function hairpin (track, from, to, v0, v1) {
  (HAIRPINS[track] ||= []).push({ from, to, v0, v1 })
}

// ─── Melody notation ─────────────────────────────────────────────────────────
// "D4:q A4:q B4:e F#5:q." — durations w h q e s (t = 32nd), '.' dotted,
// '3' triplet, '+' ties ("F#5:h+e"), 'r' rest. Suffix '^' accent, '~' tenuto.
const DUR = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25, t: 0.125 }
function parseDur (s) {
  return s.split('+').reduce((sum, part) => {
    const r = /^([whqest])(\.?)(3?)$/.exec(part)
    if (!r) throw new Error(`bad duration ${part}`)
    let d = DUR[r[1]]
    if (r[2]) d *= 1.5
    if (r[3]) d *= 2 / 3
    return sum + d
  }, 0)
}
export function mel (str) {
  return str.trim().split(/\s+/).map((tok) => {
    const accent = tok.endsWith('^'); const tenuto = tok.endsWith('~')
    const t = tok.replace(/[\^~]$/, '')
    const [p, d] = t.split(':')
    return { pitch: p === 'r' ? null : m(p), dur: parseDur(d), accent, tenuto }
  })
}
/**
 * Place a melodic line. opts: transpose, vel (for non-expr tracks), legato
 * (overlap in beats), accentBoost, len (duration factor), tag.
 */
function line (track, start, str, opts = {}) {
  const { transpose = 0, legato = 0.04, len = 1, vel, accentBoost = 10, tag } = opts
  let t = start
  const notes = typeof str === 'string' ? mel(str) : str
  const expr = TRACK[track].expr && vel == null
  for (const n of notes) {
    if (n.pitch !== null) {
      const acc = (n.accent ? accentBoost : 0) + (n.tenuto ? 4 : 0)
      if (expr) note(track, n.pitch + transpose, t, n.dur * len + legato, null, { tag, accent: acc })
      else note(track, n.pitch + transpose, t, n.dur * len + legato, (vel ?? velFor(track, t)) + acc, { tag })
    }
    t += n.dur
  }
  return t
}
function velFor (track, beat) {
  if (TRACK[track].expr) return null
  return 50 + 50 * energyAt(beat)
}

// ─── Voicing & voice leading ────────────────────────────────────────────────
/** Pick n chord tones in [lo, hi] that cover the chord and move least from prev. */
function voiceChord (chord, n, lo, hi, prev, opts = {}) {
  const cands = []
  for (let p = lo; p <= hi; p++) if (chord.pcs.includes(p % 12)) cands.push(p)
  const centre = opts.centre ?? (lo + hi) / 2
  let best = null; let bestCost = Infinity
  const combo = []
  const evaluate = () => {
    const v = combo
    let cost = 0
    const set = new Set(v.map((p) => p % 12))
    if (!opts.open) for (const e of chord.essential) if (!set.has(e)) cost += n >= 2 ? 9 : 0
    if (n >= 3 && !set.has(chord.root) && !opts.rootless) cost += 3
    if (opts.avoidBass && n >= 3 && v[0] % 12 === chord.bass && chord.bass !== chord.root) cost += 2
    const count = {}
    for (const p of v) count[p % 12] = (count[p % 12] || 0) + 1
    if ((count[chord.third] || 0) > 1) cost += 3
    for (let i = 1; i < v.length; i++) {
      const d = v[i] - v[i - 1]
      if (d > 12) cost += (d - 12) * 0.8
      if (d === 1) cost += 7 // no minor seconds inside a section voicing
      if (d === 2) cost += opts.clusterOk ? 0 : 1.2
    }
    if (prev && prev.length === n) {
      for (let i = 0; i < n; i++) cost += Math.abs(v[i] - prev[i])
    } else {
      cost += Math.abs(v.reduce((a, b) => a + b, 0) / n - centre) * 0.6
    }
    if (opts.top != null) cost += Math.abs(v[n - 1] - opts.top) * 0.7
    if (cost < bestCost) { bestCost = cost; best = v.slice() }
  }
  const rec = (s) => {
    if (combo.length === n) return evaluate()
    for (let i = s; i < cands.length; i++) { combo.push(cands[i]); rec(i + 1); combo.pop() }
  }
  rec(0)
  if (!best) throw new Error(`no voicing for ${chord.sym} n=${n} in ${pname(lo)}–${pname(hi)}`)
  return best
}
/** The chord's bass note inside [lo, hi], nearest to prev. */
function bassOf (chord, lo, hi, prev) {
  let best = null
  for (let p = lo; p <= hi; p++) {
    if (p % 12 !== chord.bass) continue
    const cost = prev == null ? Math.abs(p - (lo + hi) / 2) : Math.abs(p - prev)
    if (best == null || cost < best.cost) best = { p, cost }
  }
  return best.p
}

/**
 * Sustained, voice-led chord pad. Common tones are tied across chord changes
 * (a held note, not a re-attack) — how a real section plays it.
 */
function pad (track, from, to, n, lo, hi, opts = {}) {
  const { vel, legato = 0.05, tie = true, prev: prev0 = null, stop } = opts
  let prev = prev0
  const open = new Map() // pitch → note
  for (const seg of segments(from, to)) {
    const v = voiceChord(seg.chord, n, m(lo), m(hi), prev, opts)
    const keep = new Set()
    for (const p of v) {
      if (tie && open.has(p)) { keep.add(p); continue }
      const v0 = vel ?? velFor(track, seg.start)
      const nt = { track, pitch: p, start: seg.start, dur: 0, vel: v0 == null ? null : Math.round(v0), accent: 0 }
      NOTES.push(nt); open.set(p, nt); keep.add(p)
    }
    for (const [p, nt] of open) {
      if (!keep.has(p)) { nt.dur = seg.start - nt.start + legato; open.delete(p) }
    }
    prev = v
  }
  const end = stop ?? to
  for (const nt of open.values()) nt.dur = end - nt.start
  return prev
}

/** Sustained bass line: the chord's bass note (slash chords respected), repeated
 *  bass notes tied, octave chosen for the smoothest line inside [lo, hi]. */
function bassPad (track, from, to, lo, hi, opts = {}) {
  const { legato = 0.06, stop, vel } = opts
  let prev = opts.prev ?? null; let cur = null
  for (const seg of segments(from, to)) {
    const p = bassOf(seg.chord, m(lo), m(hi), prev)
    if (cur && cur.pitch === p) { prev = p; continue }
    if (cur) cur.dur = seg.start - cur.start + legato
    const v0 = vel ?? velFor(track, seg.start)
    cur = { track, pitch: p, start: seg.start, dur: 0, vel: v0 == null ? null : Math.round(v0), accent: 0 }
    NOTES.push(cur); prev = p
  }
  if (cur) cur.dur = (stop ?? to) - cur.start
  return prev
}

/**
 * Rhythmic ostinato over the harmony. Accents sit on the 3-3-2 grid of 8ths
 * (positions 0, 3, 6 — the score's rhythmic fingerprint).
 *  kind 'pulse' : 2 chord tones, the upper one on the accents ("DUM-da-da-DUM-da-da-DUM-da")
 *  kind 'arp'   : 3 chord tones in 16ths, low-mid-high-mid
 *  kind 'bass'  : the chord's bass note
 * all=false keeps only the accented steps.
 */
function ostinato (track, from, to, opts) {
  const { step = 0.5, kind = 'pulse', lo, hi, accents = [0, 3, 6], all = true,
    vAcc = 84, vOff = 62, len = 0.5, centre, top } = opts
  let prev = null; let chordSym = null; let voicing = null
  const perBar = Math.round(4 / step)
  for (let i = Math.round(from / step); i * step < to - 1e-9; i++) {
    const t = i * step
    const pos = i % perBar
    // Position on the bar's 8th grid (16ths: only the 8th-aligned ones can accent).
    const eighth = step === 0.25 ? (pos % 2 === 0 ? pos / 2 : -1) : pos
    const isAcc = accents.includes(eighth)
    if (!all && !isAcc) continue
    const ch = chordAt(t)
    const vScale = 0.72 + 0.34 * energyAt(t)
    let pitch
    if (kind === 'bass') {
      pitch = bassOf(ch, m(lo), m(hi), prev)
      prev = pitch
    } else {
      if (ch.sym !== chordSym) {
        voicing = voiceChord(ch, kind === 'arp' ? 3 : 2, m(lo), m(hi), prev,
          { centre: centre ? m(centre) : undefined, top: top ? m(top) : undefined, open: kind === 'pulse' })
        prev = voicing; chordSym = ch.sym
      }
      pitch = kind === 'pulse' ? (isAcc ? voicing[1] : voicing[0]) : voicing[[0, 1, 2, 1][pos % 4]]
    }
    note(track, pitch, t, step * len, (isAcc ? vAcc : vOff) * vScale, { human: 0.6 })
  }
}

/** Harp/celesta rolled chord (bottom→top). */
function roll (track, start, pitches, vel, spread = 0.035, dur = 2) {
  pitches.map((p) => (typeof p === 'string' ? m(p) : p)).sort((a, b) => a - b).forEach((p, i) => {
    note(track, p, start + i * spread, dur - i * spread, vel - i * 2, { human: 0.2 })
  })
}
/** Harp glissando across a pitch-class set (the "scale" the pedals are set to). */
function gliss (track, start, dur, from, to, pcs, v0, v1) {
  const a = m(from); const b = m(to)
  const ps = []
  if (b > a) { for (let p = a; p <= b; p++) if (pcs.includes(p % 12)) ps.push(p) } else { for (let p = a; p >= b; p--) if (pcs.includes(p % 12)) ps.push(p) }
  ps.forEach((p, i) => {
    const f = i / Math.max(1, ps.length - 1)
    const t = start + (dur * i) / ps.length
    note(track, p, t, start + dur + 0.08 - t, v0 + (v1 - v0) * f, { human: 0 })
  })
}
// Harp pedal settings for glissandi: chord tones only (a "chord glissando"),
// or a pentatonic that cannot rub against the arrival chord.
const GLISS_A_OVER_D = [9, 1, 4, 2] // A C# E + D
const GLISS_A7 = [9, 1, 4, 7] // A C# E G
/** Timpani / snare roll: strokes every 1/8 beat, crescendo v0→v1. */
function drumRoll (track, pitch, start, dur, v0, v1, rate = 0.125) {
  const n = Math.round(dur / rate)
  for (let i = 0; i < n; i++) {
    const f = i / Math.max(1, n - 1)
    const v = v0 + (v1 - v0) * f * f * (i % 2 ? 0.93 : 1)
    note(track, pitch, start + i * rate, rate * 1.6, v, { human: 0.25 })
  }
}
/** Rhythm from 8th-grid positions: [[pos, value], ...] placed in one bar. */
function hits (bar, grid, fn) { for (const [pos, ...rest] of grid) fn(B(bar, pos * 0.5), ...rest) }

// ════════════════════════════════════════════════════════════════════════════
//  THE THEME
// ════════════════════════════════════════════════════════════════════════════
// Written at its "violin" octave (D4–B5); horns play it an octave lower.
const THEME = [
  /* T1 D      */ 'D4:q A4:q B4:e F#5:q.^',
  /* T2 Bm7    */ 'E5:q. D5:e B4:q A4:q',
  /* T3 G  A   */ 'D4:q A4:q C#5:e A5:q.^',
  /* T4 E7 A   */ 'G#5:q. F#5:e E5:h',
  /* T5 D  D/C#*/ 'D4:q A4:q B4:e F#5:q.^',
  /* T6 Bm7 /A */ 'E5:q. D5:e B4:q F#5:q',
  /* T7 G  A7  */ 'B5:q.^ A5:e G5:q E5:q',
  /* T8 D  D7  */ 'F#5:q. E5:e D5:h'
]
const themeBars = (from, to) => THEME.slice(from - 1, to).join(' ')

// ════════════════════════════════════════════════════════════════════════════
//  INTRO  (bars 1–2)
// ════════════════════════════════════════════════════════════════════════════
function intro () {
  // The 3-3-2 heartbeat: celli + basses on the accents, violas pulse all 8ths.
  ostinato('cbs', B(1), B(3), { kind: 'bass', lo: 'D2', hi: 'D2', all: false, vAcc: 78 })
  ostinato('vcs', B(1), B(3), { kind: 'bass', lo: 'D3', hi: 'D3', all: false, vAcc: 74 })
  ostinato('vlas', B(1), B(3), { kind: 'pulse', lo: 'A3', hi: 'E4', centre: 'C4', top: 'D4', vAcc: 80, vOff: 56 })
  ostinato('vln2s', B(2), B(3), { kind: 'pulse', lo: 'F#4', hi: 'D5', top: 'C#5', vAcc: 72, vOff: 50 })
  bassPad('cb', B(1), B(3), 'D2', 'D2')
  hairpin('cb', B(1), B(3), 34, 58)
  // Horns breathe open fifths, then IV and V over the pedal.
  pad('hn2', B(1), B(3), 2, 'D3', 'E4', { top: m('A3'), open: true })
  hairpin('hn2', B(1), B(2, 2), 38, 56); hairpin('hn2', B(2, 2), B(3), 56, 74)
  // Harp: rising arpeggio, then a glissando up into the theme.
  const arp = ['D3', 'A3', 'D4', 'F#4', 'A4', 'D5', 'F#5', 'A5']
  arp.forEach((p, i) => note('harp', p, B(1, i * 0.25), 1.5, 60 + i * 2))
  ;['A5', 'F#5', 'D5', 'A4'].forEach((p, i) => note('harp', p, B(1, 2 + i * 0.5), 1, 56 - i * 3))
  ;['G3', 'B3', 'D4', 'G4'].forEach((p, i) => note('harp', p, B(2, i * 0.25), 1.2, 58))
  gliss('harp', B(2, 3), 0.95, 'A3', 'E6', GLISS_A_OVER_D, 50, 84)
  // Timpani: tonic stroke, then a roll on A that swells into the theme.
  note('timp', 'D2', B(1), 1.5, 82)
  drumRoll('timp', m('A2'), B(2, 2), 2, 36, 96)
  note('perc', KIT.bd, B(1), 1, 62)
  note('fxSwell', 60, B(2, 1), 3, 70) // cymbal swell peaking on the theme's downbeat
}

// ════════════════════════════════════════════════════════════════════════════
//  A — HERO THEME  (bars 3–10)
// ════════════════════════════════════════════════════════════════════════════
function sectionA () {
  // Melody: horns an octave down (D3–B4), legato, the syncopated highs pushed.
  line('hn', B(3), themeBars(1, 8), { transpose: -12, legato: 0.06 })
  // Phrase shaping on the theme horns: swell into each reach, breathe at ends.
  hairpin('hn', B(3), B(4), 78, 92); hairpin('hn', B(4), B(5), 90, 80)
  hairpin('hn', B(5), B(6), 82, 98); hairpin('hn', B(6), B(7), 96, 82)
  hairpin('hn', B(7), B(8), 84, 96); hairpin('hn', B(8), B(9), 94, 88)
  hairpin('hn', B(9), B(10), 92, 108); hairpin('hn', B(10), B(11), 102, 70)
  // Violins I: a high descant (3–6), then the theme at pitch (7–10).
  pad('vln1', B(3), B(7), 1, 'D5', 'A5', { top: m('F#5'), legato: 0.08 })
  hairpin('vln1', B(3), B(7), 58, 72)
  line('vln1', B(7), themeBars(5, 8), { legato: 0.05 })
  hairpin('vln1', B(7), B(9), 76, 90); hairpin('vln1', B(9), B(10), 90, 104); hairpin('vln1', B(10), B(11), 100, 64)
  // Flute adds shine an octave up on the climax phrase only.
  line('fl', B(9), themeBars(7, 8), { transpose: 12, legato: 0.04 })
  hairpin('fl', B(9), B(10, 2), 70, 86); hairpin('fl', B(10, 2), B(11), 84, 50)

  // The pulse keeps running under the theme.
  ostinato('vlas', B(3), B(10, 2), { kind: 'pulse', lo: 'A3', hi: 'E4', centre: 'C#4', top: 'D4', vAcc: 80, vOff: 54 })
  ostinato('vln2s', B(3), B(10, 2), { kind: 'pulse', lo: 'F#4', hi: 'D5', top: 'B4', vAcc: 72, vOff: 50 })
  ostinato('vcs', B(3), B(10, 2), { kind: 'bass', lo: 'C#3', hi: 'C4', all: false, vAcc: 80 })
  ostinato('cbs', B(3), B(10, 2), { kind: 'bass', lo: 'E2', hi: 'D3', all: false, vAcc: 70 })
  // Bars 10: the pulse thins to a single tick as B approaches.
  ostinato('vlas', B(10, 2), B(11), { kind: 'pulse', lo: 'A3', hi: 'E4', top: 'D4', vAcc: 58, vOff: 42 })
  // Basses sustain the harmony's bass line.
  bassPad('cb', B(3), B(10, 2), 'F#1', 'F#2', { legato: 0.08 })
  // Celli sing the bass an octave up in the consequent.
  bassPad('vc', B(7), B(10, 2), 'F#2', 'F#3', { legato: 0.08 })
  hairpin('vc', B(7), B(10, 2), 60, 78)
  // Trombones + tuba warm the consequent (mp).
  pad('tbn', B(7), B(10, 2), 3, 'A2', 'D4', { top: m('A3') })
  hairpin('tbn', B(7), B(10, 2), 46, 62)
  bassPad('tba', B(7), B(10, 2), 'C2', 'B2') // tuba doubles the line an octave above the basses
  hairpin('tba', B(7), B(10, 2), 42, 56)

  // Harp: rolled chords on every harmony change, a falling arpeggio into B.
  let prevH = null
  for (const s of segments(B(3), B(10, 2))) {
    prevH = voiceChord(s.chord, 4, m('D4'), m('A5'), prevH) // above the horn theme, not on it
    roll('harp', s.start, prevH, 62, 0.035, s.end - s.start)
  }
  ;['C5', 'A4', 'F#4', 'D4', 'C4', 'A3'].forEach((p, i) => note('harp', p, B(10, 2 + i * 0.33), B(11) - B(10, 2 + i * 0.33) - 0.02, 60 - i * 3))
  // Glockenspiel glints on the theme's high points.
  note('glk', 'F#6', B(3, 2.5), 0.5, 58); note('glk', 'A6', B(5, 2.5), 0.5, 60)
  note('glk', 'F#6', B(7, 2.5), 0.5, 60); note('glk', 'B6', B(9), 0.5, 66)

  // Timpani on the harmonic arrivals; a short roll into the cadence.
  note('timp', 'D2', B(3), 1.5, 92)
  note('timp', 'G2', B(5), 1, 76); note('timp', 'A2', B(5, 2), 1, 72)
  note('timp', 'D2', B(7), 1.5, 84)
  note('timp', 'G2', B(9), 1, 78); drumRoll('timp', m('A2'), B(9, 2), 2, 50, 84)
  note('timp', 'D2', B(10), 2, 86)
  note('perc', KIT.crash, B(3), 3, 70); note('perc', KIT.bd, B(3), 1, 86)
  note('perc', KIT.bd, B(7), 1, 72); note('perc', KIT.bd, B(10), 1, 70)
  // Taiko enters with the consequent, light: boom . . ta . . boom .
  for (const bar of [7, 8, 9]) hits(bar, [[0, TK.big, 78], [3, TK.small, 44], [6, TK.mid, 60]], (t, p, v) => note('fxTaiko', p, t, 0.5, v))
  hits(10, [[0, TK.big, 80]], (t, p, v) => note('fxTaiko', p, t, 0.5, v))
}

// ════════════════════════════════════════════════════════════════════════════
//  B — PLANNING  (bars 11–18)
// ════════════════════════════════════════════════════════════════════════════
function sectionB () {
  // Plucked bed: celli pizz on beats 1 & 3 (with a walking pickup), violins
  // pizz answer on the 3-3-2 off-accents — the main pulse, now on tiptoe.
  for (let bar = 11; bar <= 18; bar++) {
    const ch = chordAt(B(bar))
    const bass = bassOf(ch, m('E2'), m('D#3'), null)
    note('pizzC', bass, B(bar), 0.5, 72)
    let upper = bass + 7
    for (const iv of [7, 5, 8, 9, 4, 3]) {
      const pc = (bass + iv) % 12
      if (pc === ch.root || pc === (ch.root + 7) % 12) { upper = bass + iv; break }
    }
    note('pizzC', upper, B(bar, 2), 0.5, 62)
    note('pizzB', bass - 12, B(bar), 0.5, 66)
    if (bar % 2 === 0 && bar < 18) {
      const nxt = bassOf(chordAt(B(bar + 1)), m('E2'), m('D#3'), bass)
      note('pizzC', nxt + (nxt > bass ? -2 : 2), B(bar, 3.5), 0.4, 58)
    }
    const v2 = voiceChord(chordAt(B(bar, 1.5)), 2, m('F#4'), m('D5'), null, { centre: m('A4') })
    for (const pos of [3, 6]) {
      const c = chordAt(B(bar, pos * 0.5))
      const vv = voiceChord(c, 2, m('F#4'), m('D5'), v2)
      vv.forEach((p) => note('pizzV', p, B(bar, pos * 0.5), 0.4, 56))
    }
  }
  // Marimba: a soft thinking-figure in 8ths (low, 3rd voice, 2nd, top).
  let mv = null
  for (let t = B(11); t < B(17); t += 0.5) {
    const ch = chordAt(t)
    if (t === B(11) || HARMONY.some((h) => h.beat === t)) mv = voiceChord(ch, 4, m('D4'), m('E5'), mv)
    const idx = [0, 2, 1, 3][((t * 2) | 0) % 4]
    note('mar', mv[idx], t, 0.45, (((t * 2) | 0) % 4 === 0 ? 60 : 48) * (0.9 + 0.2 * energyAt(t)), { human: 0.5 })
  }
  // The theme's head passed around the woodwinds (in counterpoint with the plucks).
  line('cl', B(11), 'G4:q D5:q E5:e B5:q.^ A5:q. G5:e F#5:q D5:q', { legato: 0.04 })
  hairpin('cl', B(11), B(12), 72, 84); hairpin('cl', B(12), B(13), 82, 64)
  line('fl', B(13), 'E4:q B4:q D5:e G5:q.^ G5:q. F#5:e E5:q C#5:q', { legato: 0.04 })
  hairpin('fl', B(13), B(14), 72, 84); hairpin('fl', B(14), B(15), 82, 70)
  line('ob', B(15), 'D4:q A4:q B4:e F#5:q.^ E5:q. D5:e B4:q A4:q', { legato: 0.04 })
  line('fl', B(15), 'D5:q A5:q B5:e F#6:q.^ E6:q. D6:e B5:q A5:q', { legato: 0.04 })
  hairpin('ob', B(15), B(17), 70, 80); hairpin('fl', B(15), B(17), 64, 76)
  // 17–18: flute + clarinet in thirds lean on the F#7 suspension (V of Bm).
  line('fl', B(17), 'C#6:h B5:q A5:q B5:h A#5:h', { legato: 0.05 })
  line('cl', B(17), 'A4:h B4:q C#5:q E5:h C#5:h', { legato: 0.05 })
  hairpin('fl', B(17), B(19), 70, 88); hairpin('cl', B(17), B(19), 64, 84)
  // Celesta sparkles close each two-bar thought.
  ;['D6', 'F#6', 'A6', 'D7'].forEach((p, i) => note('cel', p, B(12, 2 + i * 0.5), 0.6, 56 - i * 2))
  ;['C#6', 'E6', 'G6', 'A6'].forEach((p, i) => note('cel', p, B(14, 2 + i * 0.5), 0.6, 54 - i * 2))
  ;['C#6', 'E6', 'A6', 'C#7'].forEach((p, i) => note('cel', p, B(16, 2 + i * 0.5), 0.6, 56 - i * 2))
  // Harp: soft rolled chords every other bar.
  let hv = null
  for (const bar of [11, 13, 15, 17]) { hv = voiceChord(chordAt(B(bar)), 4, m('G3'), m('D5'), hv); roll('harp', B(bar), hv, 52, 0.05) }
  // Strings creep back in: a warm pad from 15, celli + basses under the build.
  pad('vla', B(15), B(19), 2, 'A3', 'E4', { stop: B(18, 3.9) })
  hairpin('vla', B(15), B(17), 30, 42); hairpin('vla', B(17), B(19), 42, 70)
  pad('vln2', B(15), B(19), 1, 'F#4', 'D5', { top: m('B4'), stop: B(18, 3.9) })
  hairpin('vln2', B(15), B(17), 28, 40); hairpin('vln2', B(17), B(19), 40, 68)
  bassPad('vc', B(17), B(19), 'F#2', 'F#3', { stop: B(18, 3.9) })
  hairpin('vc', B(17), B(19), 44, 84)
  bassPad('cb', B(18), B(19), 'F#1', 'F#1', { stop: B(18, 3.9) })
  hairpin('cb', B(18), B(19), 40, 86)
  // Horns join for the lift into C.
  pad('hn2', B(17), B(19), 2, 'F#3', 'E4', { stop: B(18, 3.9) })
  hairpin('hn2', B(17), B(19), 40, 82)
  // Percussion: almost nothing — a triangle to open, a roll to leave.
  note('perc', KIT.tri, B(11), 2, 50)
  drumRoll('timp', m('F#2'), B(18), 4, 24, 84)
  drumRoll('perc', KIT.snare, B(18, 1), 3, 18, 78, 0.0833)
  note('fxSwell', 60, B(18), 4, 76)
  note('fxSparkle', m('B6'), B(11), 8, 40); note('fxSparkle', m('F#7'), B(11), 8, 36)
  note('fxSparkle', m('A6'), B(15), 4, 40); note('fxSparkle', m('E7'), B(15), 4, 34)
}

// ════════════════════════════════════════════════════════════════════════════
//  C — THE RISE, B MINOR  (bars 19–26)
// ════════════════════════════════════════════════════════════════════════════
function sectionC () {
  // Theme in minor (flattened 6th): horns 19–20, a rising answer 22.
  line('hn', B(19), 'B3:q F#4:q G4:e D5:q.^ C#5:q. B4:e G4:q B4:q', { legato: 0.06 })
  line('hn', B(22), 'E4:q G4:q A#4:h', { legato: 0.06 })
  hairpin('hn', B(19), B(21), 86, 98); hairpin('hn', B(22), B(23), 84, 104)
  // 23–26: horns + violins (8va) restate it, trumpets take the climb at 25.
  // Bar 26 is the turn: B7sus4→B7 into E (lift 2), or Bb | C into D (lift 0).
  const lifted = FINAL_LIFT === 2
  line('hn', B(23), 'B3:q F#4:q G4:e D5:q.^ C#5:q. B4:e A#4:q F#4:q B3:q D4:q E4:e G4:q.^ ' +
    (lifted ? 'F#4:q E4:q D#4:h' : 'F4:q D4:q E4:h'), { legato: 0.06 })
  hairpin('hn', B(23), B(25), 100, 112); hairpin('hn', B(25), B(27), 108, 122)
  line('vln1', B(23), 'B4:q F#5:q G5:e D6:q.^ C#6:q. B5:e A#5:q F#5:q B5:q D6:q E6:e G6:q.^ ' +
    (lifted ? 'F#6:h D#6:h' : 'F6:h E6:h'), { legato: 0.05 })
  hairpin('vln1', B(23), B(25), 92, 104); hairpin('vln1', B(25), B(27), 104, 118)
  line('fl', B(23), 'B5:q F#6:q G6:e D6:q.^ C#6:q. B5:e A#5:q F#5:q', { legato: 0.04 })
  hairpin('fl', B(23), B(25), 76, 88)
  line('tpt', B(25), 'B4:q D5:q E5:e G5:q.^ ' + (lifted ? 'F#5:q E5:q D#5:h' : 'F5:q D5:q E5:h'), { legato: 0.05 })
  hairpin('tpt', B(25), B(27), 92, 118)
  // Violins I tremolo shimmer holds the tension in 19–22.
  pad('vln1t', B(19), B(23), 1, 'D5', 'A5', { top: m('F#5') })
  hairpin('vln1t', B(19), B(21), 40, 58); hairpin('vln1t', B(21), B(23), 58, 84)

  // Ostinato: 8ths (19–22) → 16ths (23–26) in violins II; violas pulse;
  // celli/basses drive every 8th on the bass line.
  ostinato('vln2s', B(19), B(23), { kind: 'pulse', lo: 'F#4', hi: 'E5', top: 'D5', vAcc: 82, vOff: 60 })
  ostinato('vln2s', B(23), B(26, 2), { kind: 'arp', step: 0.25, lo: 'F#4', hi: 'F#5', top: 'D5', vAcc: 88, vOff: 64, len: 0.75 })
  ostinato('vlas', B(19), B(26, 2), { kind: 'pulse', lo: 'D3', hi: 'B3', top: 'B3', vAcc: 84, vOff: 60 })
  ostinato('vcs', B(19), B(26, 2), { kind: 'bass', lo: 'E2', hi: 'D#3', vAcc: 90, vOff: 66 })
  ostinato('cbs', B(19), B(26, 2), { kind: 'bass', lo: 'E1', hi: 'D#2', all: false, vAcc: 86 })
  bassPad('cb', B(19), B(27), 'E1', 'D#2', { stop: B(26, 3.95) })
  hairpin('cb', B(19), B(23), 70, 84); hairpin('cb', B(23), B(27), 84, 104)
  // 26: violins II + violas rip up the scale into the final statement.
  // (Played on the short-articulation patches; velocity carries the crescendo.)
  mel(lifted ? 'D#4:s E4:s F#4:s G#4:s A4:s B4:s C#5:s D#5:s' : 'C4:s D4:s E4:s F4:s G4:s A4:s B4:s C5:s').forEach((n, i) => {
    note('vln2s', n.pitch, B(26, 2 + i * 0.25), 0.3, 84 + i * 5)
    note('vlas', n.pitch - 12, B(26, 2 + i * 0.25), 0.3, 80 + i * 5)
  })

  // Brass: low warm chords (19–20), then marcato 3-3-2 stabs.
  pad('tbn', B(19), B(21), 3, 'F#2', 'D4', { top: m('B3') })
  hairpin('tbn', B(19), B(21), 56, 70)
  let tv = null
  for (const bar of [21, 22, 23, 24]) {
    for (const pos of [0, 3, 6]) {
      const t = B(bar, pos * 0.5)
      tv = voiceChord(chordAt(t), 3, m('A2'), m('F#4'), tv)
      tv.forEach((p) => note('tbn', p, t, 0.42, 0, { tag: 'stab' }))
      if (bar >= 23) voiceChord(chordAt(t), 2, m('F#4'), m('D5'), null, { top: m('D5') }).forEach((p) => note('tpt', p, t, 0.36, 0, { tag: 'stab' }))
    }
  }
  hairpin('tbn', B(21), B(25), 88, 104)
  hairpin('tpt', B(23), B(25), 84, 96)
  pad('tbn', B(25), B(27), 3, 'B2', 'F#4', { stop: B(26, 3.9) })
  hairpin('tbn', B(25), B(27), 90, 116)
  bassPad('tba', B(19), B(27), 'C2', 'B2', { stop: B(26, 3.9) })
  hairpin('tba', B(19), B(23), 58, 72); hairpin('tba', B(23), B(27), 72, 96)
  // Horns 2 hold the harmony in 21 (the theme horns rest).
  pad('hn2', B(21), B(22), 2, 'D3', 'D4')
  hairpin('hn2', B(21), B(22), 70, 84)
  // Choir enters for the second half.
  pad('choir', B(23), B(27), 4, 'B3', 'F#5', { top: m('D5'), stop: B(26, 3.9) })
  hairpin('choir', B(23), B(25), 56, 72); hairpin('choir', B(25), B(27), 72, 100)
  // Woodwinds hold the inner harmony when the choir is in.
  pad('ob', B(23), B(27), 1, 'F#4', 'D5', { top: m('B4'), stop: B(26, 3.9) })
  pad('cl', B(23), B(27), 1, 'B3', 'G4', { stop: B(26, 3.9) })
  hairpin('ob', B(23), B(27), 48, 70); hairpin('cl', B(23), B(27), 46, 68)

  // Percussion: taiko groove (half-bar 3-3-2), timpani on the bass, crescendo.
  for (let bar = 19; bar <= 22; bar++) {
    hits(bar, [[0, TK.big, 92], [3, TK.mid, 64], [6, TK.big, 80]], (t, p, v) => note('fxTaiko', p, t, 0.5, v))
    if (bar % 2 === 0) hits(bar, [[7, TK.small, 52]], (t, p, v) => note('fxTaiko', p, t, 0.5, v))
  }
  for (let bar = 23; bar <= 25; bar++) {
    hits(bar, [[0, TK.big, 102], [2, TK.small, 46], [3, TK.mid, 76], [5, TK.small, 48], [6, TK.big, 92], [7, TK.small, 58]],
      (t, p, v) => note('fxTaiko', p, t, 0.5, v))
    hits(bar, [[0, KIT.taikoL, 80], [6, KIT.taikoS, 64]], (t, p, v) => note('perc', p, t, 0.5, v))
  }
  hits(26, [[0, TK.big, 104], [3, TK.mid, 82], [4, TK.mid, 86], [5, TK.mid, 90], [6, TK.big, 100], [7, TK.big, 108]],
    (t, p, v) => note('fxTaiko', p, t, 0.5, v))
  const timpC = [[19, 0, 'B2'], [19, 2, 'G2'], [20, 0, 'A2'], [20, 2, 'E2'], [21, 0, 'B2'], [21, 2, 'A2'], [22, 0, 'G2'], [22, 2, 'F#2']]
  for (const [bar, beat, p] of timpC) note('timp', p, B(bar, beat), 1, bar === 19 && beat === 0 ? 96 : 80)
  for (let bar = 23; bar <= 25; bar++) {
    for (const pos of [0, 3, 6]) {
      const t = B(bar, pos * 0.5)
      note('timp', bassOf(chordAt(t), m('D2'), m('A3'), 47), t, 0.6, pos === 0 ? 100 : 82)
    }
  }
  drumRoll('timp', m(lifted ? 'F#2' : 'C3'), B(26), 4, 60, 112)
  note('perc', KIT.bd, B(19), 1, 96); note('perc', KIT.crash, B(19), 3, 78)
  note('perc', KIT.bd, B(23), 1, 104); note('perc', KIT.crash2, B(23), 3, 84)
  drumRoll('perc', KIT.snare, B(26), 4, 30, 104, 0.0833)
  note('fxBoom', 24, B(19), 3, 70)
  note('fxSwell', 60, B(22, 2), 2, 64)
  note('fxSwell', 60, B(26), 4, 104)
  note('fxRiser', 60, B(25), 8, 90)
  // Sub pulse under the second half, locked to the 3-3-2 accents.
  for (let bar = 23; bar <= 26; bar++) {
    for (const pos of [0, 3, 6]) {
      const t = B(bar, pos * 0.5)
      note('fxSub', bassOf(chordAt(t), m('D1'), m('C#2'), null), t, pos === 6 ? 0.9 : 1.2, 88)
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  D — THE FINAL STATEMENT  (bars 27–34; key = D + FINAL_LIFT)
// ════════════════════════════════════════════════════════════════════════════
function sectionD () {
  const K = FINAL_LIFT
  const at = (name) => pname(m(name) + K) // a D-major pitch, in the final key
  const tonic = (oct) => pname(m(`D${oct}`) + K)
  const theme = themeBars(1, 8)
  line('vln1', B(27), theme, { transpose: 12 + K, legato: 0.05 }) // D5–B6 (E5–C#7 lifted)
  line('fl', B(27), theme, { transpose: 12 + K, legato: 0.04 })
  line('hn', B(27), theme, { transpose: -12 + K, legato: 0.06 }) // D3–B4 (E3–C#5)
  // Trumpets at pitch. Lifted, the bar-33 peak (C#6) is above the section's
  // range, so there they take the harmony a third below instead.
  const tpt = K === 2 ? [...THEME.slice(0, 6), 'G5:q.^ F#5:e E5:q C#5:q', 'F#5:q. E5:e D5:h'] : THEME
  line('tpt', B(27), tpt.join(' '), { transpose: K, legato: 0.05 })
  for (const tr of ['vln1', 'fl', 'hn', 'tpt']) {
    hairpin(tr, B(27), B(29), tr === 'fl' ? 90 : 108, tr === 'fl' ? 96 : 116)
    hairpin(tr, B(29), B(31), tr === 'fl' ? 94 : 112, tr === 'fl' ? 98 : 120)
    hairpin(tr, B(31), B(33), tr === 'fl' ? 94 : 110, tr === 'fl' ? 100 : 120)
    hairpin(tr, B(33), B(34, 2), tr === 'fl' ? 100 : 118, tr === 'fl' ? 104 : 124)
    hairpin(tr, B(34, 2), B(35), tr === 'fl' ? 96 : 116, 60)
  }
  // Glockenspiel doubles the peaks two octaves up.
  for (const [bar, beat, p] of [[27, 2.5, 'F#6'], [29, 2.5, 'A6'], [31, 2.5, 'F#6'], [33, 0, 'B6'], [34, 2, 'D7']]) note('glk', at(p), B(bar, beat), 0.8, 72)

  // Countermelody: celli + bassoon in the tenor, moving when the theme holds
  // (written in D; transposed with the final key).
  const counter = 'F#3:h A3:q B3:e C#4:e D4:q. C#4:e B3:h G3:h A3:h B3:h A3:h ' +
    'D4:q C#4:q B3:q A3:q B3:h A3:h G3:q B3:q D4:q C#4:q A3:h F#3:q r:q'
  line('vc', B(27), counter, { transpose: K, legato: 0.06 })
  line('bsn', B(27), counter, { transpose: K, legato: 0.05 })
  hairpin('vc', B(27), B(34, 2), 96, 112); hairpin('vc', B(34, 2), B(35), 100, 60)
  hairpin('bsn', B(27), B(34, 2), 76, 88)

  // Harmony: violas + horns 2 + trombones + choir; basses/tuba on the bass.
  pad('vla', B(27), B(35), 2, at('F#3'), at('D4'), { stop: B(34, 3.5) })
  hairpin('vla', B(27), B(34, 2), 88, 100); hairpin('vla', B(34, 2), B(35), 96, 50)
  pad('tbn', B(27), B(35), 3, at('F#2'), at('D4'), { top: m(at('A3')), stop: B(34, 3.5) })
  hairpin('tbn', B(27), B(34, 2), 90, 106); hairpin('tbn', B(34, 2), B(35), 104, 50)
  pad('choir', B(27), B(35), 4, at('A3'), at('F#5'), { top: m(at('D5')), stop: B(34, 3.5) })
  hairpin('choir', B(27), B(34, 2), 92, 104); hairpin('choir', B(34, 2), B(35), 100, 44)
  bassPad('cb', B(27), B(35), 'E1', 'D#2', { stop: B(34, 3.6) })
  hairpin('cb', B(27), B(34, 2), 98, 108); hairpin('cb', B(34, 2), B(35), 104, 50)
  bassPad('tba', B(27), B(35), 'C2', 'B2', { stop: B(34, 3.5) })
  hairpin('tba', B(27), B(34, 2), 86, 98); hairpin('tba', B(34, 2), B(35), 96, 44)
  // Drive: violins II 16th arpeggios, celli/basses 3-3-2 hits.
  ostinato('vln2s', B(27), B(34), { kind: 'arp', step: 0.25, lo: at('F#4'), hi: at('F#5'), top: at('D5'), vAcc: 90, vOff: 66, len: 0.75 })
  ostinato('vlas', B(27), B(34), { kind: 'pulse', lo: at('A3'), hi: at('F#4'), top: at('D4'), vAcc: 86, vOff: 62 })
  ostinato('vcs', B(27), B(34), { kind: 'bass', lo: 'E2', hi: 'D#3', all: false, vAcc: 96 })
  ostinato('cbs', B(27), B(34), { kind: 'bass', lo: 'E1', hi: 'D#2', all: false, vAcc: 92 })
  // Final button, bar 34: everyone lands the tonic chord on beat 3.
  const home = parseChord(transposeChord('D', K))
  for (const tr of ['vlas', 'vln2s']) voiceChord(home, 3, m(at(tr === 'vlas' ? 'A3' : 'F#4')), m(at(tr === 'vlas' ? 'F#4' : 'D5')), null).forEach((p) => note(tr, p, B(34, 2), 0.9, 104))
  note('vcs', tonic(3), B(34), 0.4, 96); note('vcs', tonic(3), B(34, 2), 0.9, 106)
  note('cbs', tonic(2), B(34), 0.4, 94); note('cbs', tonic(2), B(34, 2), 0.9, 104)

  // Harp glissandi open each half (pentatonic pedalling: nothing to rub).
  const pent = [0, 2, 4, 7, 9].map((i) => (PC.D + K + i) % 12)
  gliss('harp', B(27), 0.9, tonic(3), tonic(6), pent, 60, 96)
  gliss('harp', B(31), 0.9, tonic(3), tonic(6), pent, 60, 96)
  // Timpani, cymbals, taiko, sub — big but not busy.
  const timpD = [[27, 0, 'D2', 112], [28, 0, 'B2', 90], [29, 0, 'G2', 92], [29, 2, 'A2', 92], [31, 0, 'D2', 108],
    [32, 0, 'B2', 88], [33, 0, 'G2', 94], [34, 0, 'D2', 100], [34, 2, 'D2', 116]]
  for (const [bar, beat, p, v] of timpD) note('timp', at(p), B(bar, beat), 1.5, v)
  drumRoll('timp', m(at('A2')), B(30, 2), 2, 60, 104)
  drumRoll('timp', m(at('A2')), B(33, 2), 2, 64, 110)
  note('perc', KIT.crash, B(27), 4, 112); note('perc', KIT.bd, B(27), 1, 118)
  note('perc', KIT.bd, B(29), 1, 96)
  note('perc', KIT.crash2, B(31), 3, 96); note('perc', KIT.bd, B(31), 1, 110)
  note('perc', KIT.bd, B(33), 1, 96)
  note('perc', KIT.crash, B(34, 2), 3, 108); note('perc', KIT.bd, B(34, 2), 1, 116)
  note('perc', KIT.tri, B(29), 1, 60); note('perc', KIT.tri, B(33), 1, 60)
  for (let bar = 27; bar <= 33; bar++) {
    hits(bar, [[0, TK.big, 98], [3, TK.mid, 62], [4, TK.mid, 72], [6, TK.big, 84]], (t, p, v) => note('fxTaiko', p, t, 0.5, v))
    if (bar === 30 || bar === 33) hits(bar, [[7, TK.mid, 80]], (t, p, v) => note('fxTaiko', p, t, 0.5, v))
    for (const beat of [0, 2]) note('fxSub', bassOf(chordAt(B(bar, beat)), m('D1'), m('C#2'), null), B(bar, beat), 1.4, 84)
  }
  hits(34, [[0, TK.big, 96], [4, TK.big, 112]], (t, p, v) => note('fxTaiko', p, t, 0.5, v))
  note('fxSub', tonic(1), B(34), 1.4, 84); note('fxSub', tonic(1), B(34, 2), 1.8, 92)
  note('fxBoom', 24, B(27), 4, 110)
  note('fxBoom', 24, B(34, 2), 3, 80)
  note('fxSwell', 60, B(30, 2), 2, 70)
  note('fxSwell', 60, B(33, 3), 1, 74)
}

// ════════════════════════════════════════════════════════════════════════════
//  TAIL  (bars 35–38) — hush, echo, and the turn home to D
// ════════════════════════════════════════════════════════════════════════════
function tail () {
  // Celesta (with harp an octave down) echoes the theme's head on IV: the
  // reach G–D–E–B over Gmaj7, the fall A–G–E–D over Bm7.
  const echo = 'G5:q D6:q E6:e B6:q.^ A6:q. G6:e E6:q D6:q'
  line('cel', B(35), echo, { vel: 64, legato: 0.02 })
  line('harp', B(35), echo, { vel: 50, transpose: -12, legato: 0.3 })
  // A soft string choir under it, then the horns lean on the A7 suspension.
  pad('vln2', B(35), B(39), 1, 'E4', 'C#5', { top: m('A4'), stop: B(38, 3.95) })
  pad('vla', B(35), B(39), 2, 'G3', 'E4', { stop: B(38, 3.95) })
  bassPad('vc', B(35), B(39), 'G2', 'E3', { stop: B(38, 3.95) })
  bassPad('cb', B(35), B(39), 'E1', 'C#2', { stop: B(38, 3.95) })
  for (const tr of ['vln2', 'vla', 'vc', 'cb']) { hairpin(tr, B(35), B(37), 42, 36); hairpin(tr, B(37), B(39), 36, 64) }
  line('fl', B(37), 'B5:h. A5:q D6:h C#6:h', { legato: 0.05 })
  hairpin('fl', B(37), B(38), 48, 54); hairpin('fl', B(38), B(39), 54, 70)
  line('hn2', B(38), 'A3:w', { legato: 0 }); line('hn2', B(38), 'D4:h C#4:h', { legato: 0.04 })
  hairpin('hn2', B(38), B(39), 40, 78)
  // Magic: bell tree + sparkle pad, then the turn: timpani roll, swell, gliss.
  note('perc', KIT.bellTree, B(35), 3, 58)
  // (D, F#, A: chord tones or clean extensions of Gmaj7, Bm7 and Em7 alike)
  note('fxSparkle', m('D7'), B(35), 7, 42); note('fxSparkle', m('F#7'), B(35), 7, 36); note('fxSparkle', m('A6'), B(35), 7, 36)
  drumRoll('timp', m('A2'), B(38), 4, 22, 78)
  note('fxSwell', 60, B(38, 1), 3, 62)
  gliss('harp', B(38, 3), 0.95, 'A3', 'C#6', GLISS_A7, 44, 74)
}

// ════════════════════════════════════════════════════════════════════════════
//  BUILD
// ════════════════════════════════════════════════════════════════════════════
intro(); sectionA(); sectionB(); sectionC(); sectionD(); tail()

// ─── Dynamics: CC2 = hairpin override, else energy mapped to the track span ──
export function cc2At (track, beat) {
  const tr = TRACK[track]
  const pins = HAIRPINS[track]
  if (pins) {
    for (let i = pins.length - 1; i >= 0; i--) {
      const h = pins[i]
      if (beat >= h.from - 1e-9 && beat < h.to) {
        const f = (beat - h.from) / (h.to - h.from)
        return Math.round(h.v0 + (h.v1 - h.v0) * f)
      }
    }
  }
  const [lo, hi] = tr.dyn || [40, 110]
  // A slow two-bar "breath" so held chords never sit perfectly still.
  const breath = 3 * Math.sin((Math.PI * (beat % 8)) / 8)
  return Math.round(lo + (hi - lo) * energyAt(beat) + breath)
}

// Stabs on expressive brass take their loudness from velocity AND a CC2 kick:
// give them the hairpin value as velocity (+ accent) now that CC2 exists.
for (const n of NOTES) {
  const tr = TRACK[n.track]
  if (tr.expr && (n.vel === 0 || n.tag === 'stab')) n.vel = cc2At(n.track, n.start) + 8
  if (n.vel == null) n.vel = cc2At(n.track, n.start) + (n.accent || 0)
}

// ─── Humanise (seeded), clamp to the loop, resolve same-pitch overlaps ──────
const HUMAN_MS = { strings: 7, brass: 9, winds: 6, pluck: 4, perc: 3, fx: 0 }
const FAMILY = (id) => /^(vln|vla|vc|cb)/.test(id) ? 'strings'
  : /^(hn|tpt|tbn|tba)/.test(id) ? 'brass'
    : /^(fl|ob|cl|bsn|choir)/.test(id) ? 'winds'
      : /^(pizz|harp|cel|glk|mar)/.test(id) ? 'pluck'
        : /^fx/.test(id) ? 'fx' : 'perc'
for (const n of NOTES) {
  const fam = FAMILY(n.track)
  const ms = HUMAN_MS[fam] * (n.human ?? 1)
  let dt = msToBeats(jitter() * ms)
  if (fam === 'brass' && TRACK[n.track].id !== 'tpt') dt += msToBeats(6) // low brass speaks late
  n.start = Math.max(0, n.start + dt)
  if (fam !== 'fx') n.vel = Math.round(n.vel + jitter() * 4)
  n.vel = Math.max(1, Math.min(127, n.vel))
  const end = Math.min(LOOP_BEATS - 0.02, n.start + n.dur)
  n.dur = Math.max(0.03, end - n.start)
}
NOTES.sort((a, b) => a.start - b.start || a.pitch - b.pitch)
for (let i = NOTES.length - 1; i > 0; i--) {
  const a = NOTES[i]
  for (let j = i - 1; j >= 0 && NOTES[j].start > a.start - 0.02; j--) {
    const b = NOTES[j]
    if (b.track === a.track && b.pitch === a.pitch) { b.vel = Math.max(a.vel, b.vel); b.dur = Math.max(a.dur, b.dur); NOTES.splice(i, 1); break }
  }
}

// Range guard — the score must stay playable.
const rangeErrors = []
for (const n of NOTES) {
  const tr = TRACK[n.track]
  if (tr.lo != null && (n.pitch < tr.lo || n.pitch > tr.hi)) rangeErrors.push(`${n.track} ${pname(n.pitch)} @${(n.start / 4 + 1).toFixed(2)}`)
}

// ─── Standard MIDI File writer (format 1) ───────────────────────────────────
const vlq = (n) => { const out = [n & 0x7f]; while ((n >>>= 7)) out.unshift((n & 0x7f) | 0x80); return out }
const str = (s) => [...Buffer.from(s, 'latin1')]
const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const u16 = (n) => [(n >>> 8) & 255, n & 255]
const tick = (beat) => Math.round(beat * PPQ)

function chunk (events) {
  // Order at equal ticks: meta, program/bank, CC, note-off, note-on.
  events.sort((a, b) => a.tick - b.tick || a.pri - b.pri)
  const out = []; let last = 0
  for (const e of events) { out.push(...vlq(e.tick - last), ...e.data); last = e.tick }
  out.push(0, 0xff, 0x2f, 0)
  return [...str('MTrk'), ...u32(out.length), ...out]
}
const meta = (t, type, bytes) => ({ tick: t, pri: 0, data: [0xff, type, ...vlq(bytes.length), ...bytes] })

// Channel allocation: 15 melodic channels per port (channel 10 is drums).
let slot = 0
for (const tr of TRACKS) {
  if (tr.drum) { tr.port = 0; tr.channel = 9; continue }
  let ch = slot % 15; if (ch >= 9) ch += 1
  tr.port = Math.floor(slot / 15); tr.channel = ch; slot++
}

const conductor = [
  meta(0, 0x03, str('Legions Theme')),
  meta(0, 0x02, str('(c) 2026 Merge Legions. Original composition.')),
  meta(0, 0x51, [(Math.round(60e6 / BPM) >> 16) & 255, (Math.round(60e6 / BPM) >> 8) & 255, Math.round(60e6 / BPM) & 255]),
  meta(0, 0x58, [4, 2, 24, 8]),
  meta(0, 0x59, [2, 0]), // key signature: D major
  meta(0, 0x06, str('loopStart')),
  meta(tick(B(1)), 0x06, str('Intro')), meta(tick(B(3)), 0x06, str('A: hero theme')),
  meta(tick(B(11)), 0x06, str('B: planning')), meta(tick(B(19)), 0x06, str('C: B minor rise')),
  meta(tick(B(27)), 0x06, str('D: E major lift')), meta(tick(B(35)), 0x06, str('Tail')),
  meta(tick(LOOP_BEATS), 0x06, str('loopEnd'))
]
const chunks = [chunk(conductor)]
for (const tr of TRACKS) {
  const ev = [meta(0, 0x03, str(tr.name)), meta(0, 0x21, [tr.port])]
  const c = tr.channel
  const cc = (t, num, val, pri = 2) => ev.push({ tick: t, pri, data: [0xb0 | c, num, Math.max(0, Math.min(127, val))] })
  cc(0, 0, tr.drum ? 0 : tr.bank, 1); cc(0, 32, 0, 1)
  ev.push({ tick: 0, pri: 1, data: [0xc0 | c, tr.prog] })
  cc(0, 7, 100); cc(0, 10, 64); cc(0, 11, 127); cc(0, 91, 0); cc(0, 93, 0)
  if (tr.short) { cc(0, 73, 0); cc(0, 72, 28) } // spiccato: fastest attack, short release
  if (tr.expr) {
    let last = -1
    for (let b = 0; b < LOOP_BEATS; b += 0.25) {
      const v = Math.max(1, Math.min(127, cc2At(tr.id, b)))
      if (v !== last) { cc(tick(b), 2, v); last = v }
    }
  }
  // Notes; a re-attack of a still-sounding pitch first releases the old one.
  const mine = NOTES.filter((n) => n.track === tr.id).sort((a, b) => a.start - b.start)
  const openUntil = new Map()
  const offs = []
  for (const n of mine) {
    const on = tick(n.start); let off = tick(n.start + n.dur)
    const prevOff = openUntil.get(n.pitch)
    if (prevOff && prevOff.tick > on) prevOff.tick = on // release before the re-attack
    const offEv = { tick: Math.max(on + 1, off), pri: 3, data: [0x80 | c, n.pitch, 0] }
    offs.push(offEv); openUntil.set(n.pitch, offEv)
    ev.push({ tick: on, pri: 4, data: [0x90 | c, n.pitch, n.vel] })
  }
  ev.push(...offs)
  chunks.push(chunk(ev))
}
const header = [...str('MThd'), ...u32(6), ...u16(1), ...u16(chunks.length), ...u16(PPQ)]
const smf = Buffer.from([...header, ...chunks.flat()])

mkdirSync(OUT, { recursive: true })
writeFileSync(join(OUT, 'legions-theme.mid'), smf)
writeFileSync(join(OUT, 'legions-theme.score.json'), JSON.stringify({
  bpm: BPM,
  loopBeats: LOOP_BEATS,
  harmony: HARMONY.map((h) => ({ beat: h.beat, sym: h.sym, pcs: h.chord.pcs, bass: h.chord.bass })),
  tracks: TRACKS.map(({ id, name, range, expr, synth, drum, port, channel }) => ({ id, name, range, expr: !!expr, synth: synth || null, drum: !!drum, port, channel })),
  notes: NOTES.map((n) => ({ track: n.track, pitch: n.pitch, start: +n.start.toFixed(4), dur: +n.dur.toFixed(4), vel: n.vel }))
}))

const perTrack = {}
for (const n of NOTES) perTrack[n.track] = (perTrack[n.track] || 0) + 1
console.log(`Legions Theme — ${LOOP_BARS} bars @ ${BPM} BPM = ${(LOOP_BEATS * 60 / BPM).toFixed(2)} s, ${NOTES.length} notes, ${TRACKS.length} tracks`)
console.log(Object.entries(perTrack).map(([k, v]) => `${k}:${v}`).join(' '))
if (rangeErrors.length) {
  console.error(`RANGE ERRORS (${rangeErrors.length}):\n  ` + rangeErrors.slice(0, 40).join('\n  '))
  process.exitCode = 1
}
