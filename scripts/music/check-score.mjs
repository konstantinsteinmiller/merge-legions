#!/usr/bin/env node
// Score checker — the part of the critique loop that needs no ears.
//
//  1. The MIDI parses as a standard SMF (spessasynth's own parser) and its
//     note count matches the JSON score.
//  2. Every note sits inside its instrument's real range.
//  3. Melody vs harmony: on the strong beats (1 and 3) no melodic note may sit
//     a minor second (or minor 9th) against a chord tone unless it IS a chord
//     tone — i.e. no unintended semitone rubs. Suspensions a whole step away
//     (sus4 → 3, 9ths) are allowed by construction.
//  4. Vertical scan: any two pitched notes sounding together on a strong beat
//     a semitone apart (mod 12) where at least one is NOT a chord tone.
//
//   node check-score.mjs            report; exit 1 on range errors or clashes

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BasicMIDI } from 'spessasynth_core'

const HERE = dirname(fileURLToPath(import.meta.url))
const score = JSON.parse(readFileSync(join(HERE, 'out/legions-theme.score.json'), 'utf8'))
const midBuf = readFileSync(join(HERE, 'out/legions-theme.mid'))
const midi = BasicMIDI.fromArrayBuffer(midBuf.buffer.slice(midBuf.byteOffset, midBuf.byteOffset + midBuf.byteLength), 'legions-theme.mid')

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const pname = (p) => `${NAMES[p % 12]}${Math.floor(p / 12) - 1}`
const PC = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11, Bb: 10, Eb: 3 }
const m = (s) => { const r = /^([A-G](?:#|b)?)(-?\d)$/.exec(s); return 12 * (Number(r[2]) + 1) + PC[r[1]] }
const where = (beat) => `bar ${Math.floor(beat / 4) + 1} beat ${(beat % 4 + 1).toFixed(2)}`

// 1. SMF sanity
let midiNotes = 0
for (const t of midi.tracks) for (const e of t.events) if ((e.statusByte & 0xf0) === 0x90 && e.data[1] > 0) midiNotes++
const problems = []
if (midiNotes !== score.notes.length) problems.push(`MIDI has ${midiNotes} note-ons, score has ${score.notes.length}`)
console.log(`SMF: format ${midi.format ?? 1}, ${midi.tracks.length} tracks, ${midi.timeDivision} PPQ, ${midiNotes} notes, ${midi.duration.toFixed(2)} s`)

// 2. ranges
const tracks = Object.fromEntries(score.tracks.map((t) => [t.id, t]))
let rangeErr = 0
for (const n of score.notes) {
  const r = tracks[n.track].range
  if (!r) continue
  if (n.pitch < m(r[0]) || n.pitch > m(r[1])) { rangeErr++; problems.push(`range: ${n.track} ${pname(n.pitch)} @ ${where(n.start)}`) }
}
const span = {}
for (const n of score.notes) {
  if (!tracks[n.track].range) continue
  const s = (span[n.track] ||= [127, 0]); s[0] = Math.min(s[0], n.pitch); s[1] = Math.max(s[1], n.pitch)
}
console.log('Ranges used: ' + Object.entries(span).map(([k, [a, b]]) => `${k} ${pname(a)}–${pname(b)} (${tracks[k].range.join('–')})`).join(', '))

// Harmony lookup
const H = score.harmony
const chordAt = (beat) => { let c = H[0]; for (const h of H) { if (h.beat <= beat + 1e-6) c = h; else break } return c }
const isSemi = (a, b) => { const d = ((a - b) % 12 + 12) % 12; return d === 1 || d === 11 }

// 3. melody vs harmony on strong beats
const MELODIC = new Set(['hn', 'vln1', 'fl', 'tpt', 'cl', 'ob', 'cel', 'bsn', 'vc'])
const pitched = score.notes.filter((n) => !tracks[n.track].drum && !tracks[n.track].synth && n.track !== 'timp')
const soundingAt = (beat) => pitched.filter((n) => n.start <= beat + 0.06 && n.start + n.dur > beat + 0.1)
const strong = []
for (let b = 0; b < score.loopBeats; b += 2) strong.push(b)
const melodic = []
for (const b of strong) {
  const ch = chordAt(b)
  for (const n of soundingAt(b)) {
    if (!MELODIC.has(n.track)) continue
    const pc = n.pitch % 12
    if (ch.pcs.includes(pc)) continue
    const rub = ch.pcs.find((c) => isSemi(pc, c))
    if (rub != null) melodic.push(`${n.track} ${pname(n.pitch)} vs ${ch.sym} (${NAMES[rub]}) @ ${where(b)}`)
  }
}

// 4. vertical semitone scan on strong beats (anything pitched)
const vertical = []
for (const b of strong) {
  const ch = chordAt(b)
  const s = soundingAt(b)
  for (let i = 0; i < s.length; i++) {
    for (let j = i + 1; j < s.length; j++) {
      const a = s[i]; const c = s[j]
      if (!isSemi(a.pitch, c.pitch)) continue
      const aIn = ch.pcs.includes(a.pitch % 12); const cIn = ch.pcs.includes(c.pitch % 12)
      if (aIn && cIn) continue // e.g. the maj7 against the root: written into the chord
      vertical.push(`${a.track} ${pname(a.pitch)} × ${c.track} ${pname(c.pitch)} over ${ch.sym} @ ${where(b)}`)
    }
  }
}
const uniq = (a) => [...new Set(a)]
console.log(`Melody-vs-harmony semitone rubs on strong beats: ${uniq(melodic).length}`)
for (const x of uniq(melodic)) console.log('  ' + x)
console.log(`Vertical semitone clashes on strong beats (non-chord tones involved): ${uniq(vertical).length}`)
for (const x of uniq(vertical)) console.log('  ' + x)
if (problems.length) console.log(problems.join('\n'))
if (rangeErr || uniq(melodic).length || uniq(vertical).length) process.exitCode = 1
