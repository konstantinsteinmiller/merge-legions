# Legions Theme: the Merge Legions soundtrack, composed in code

One seamless **87.69 s** loop (38 bars of 4/4 at **104 BPM**) in **D major with a B-minor
rise**, orchestral-hybrid, for `public/audio/music/legions-theme.ogg`. Everything is
reproducible from source. `compose.mjs` *is* the score, `render.mjs` turns it into audio with a
commercially licensed SoundFont plus hand-written DSP, and `analyze.mjs` measures the result.

```
pnpm music:setup        # once: install spessasynth_core here, download + verify the SoundFont
pnpm music:render       # compose → check the score → render/mix/master/encode → analyse
pnpm music:loop-test    # measure the loop seam as headless Chrome actually plays it
```

`music:render` writes `out/legions-theme.mid`, the 24-bit master `out/legions-theme-master.wav`,
the OGG (also copied to `public/audio/music/legions-theme.ogg`), measurements
(`out/analysis.json`, `out/render-stats.json`) and the review images (`out/*.png`, small copies
in `docs/`). A full render takes about 1 minute on a warm stem cache. `out/` and `.cache/` are
gitignored, and nothing in this folder ships with the game.

| knob | where | what it does |
|---|---|---|
| `FINAL_LIFT` | `compose.mjs` | `0` (shipped): the final statement is in D, arrived at via bVI–bVII. `2`: the classic whole-step lift to E |
| `MIX`, `ROOM`, `MASTER` | `render.mjs` | per-stem level, seating and EQ; reverb sends; the mastering chain and targets |
| `VORBIS_Q` env | `render.mjs` | OGG quality (default 4.3, see *Mastering*) |

---

## 1. The composition

### Form

| section | bars | time | key | what happens |
|---|---|---|---|---|
| **Intro** | 1–2 | 0.00–4.62 s | D | the 3-3-2 string pulse starts over a tonic pedal (IV/I, V/I), horns breathe open fifths, harp arpeggio, a timpani roll and a cymbal swell into the theme |
| **A: hero theme** | 3–10 | 4.62–23.08 s | D | horns alone on the theme over the pulse and harp (antecedent, half cadence on V); violins join at pitch for the consequent (perfect cadence), with flute an octave up on the climb. Celli, trombones, tuba and taiko enter at bar 7 |
| **B: planning** | 11–18 | 23.08–41.54 s | D → V/vi | the lighter shop mood. Celli pizz on 1 and 3, violin pizz on the 3-3-2 off-accents, a soft marimba thinking figure, celesta sparkles. The theme's head is passed between clarinet (on IV), flute and oboe+flute in counterpoint. Drums drop out; the strings creep back in for the F#7 suspension |
| **C: the rise** | 19–26 | 41.54–60.00 s | **B minor** | spiccato ostinato 8ths → 16ths, taiko groove, trombone marcato stabs on 3-3-2, the theme **turned minor** (♭6) in horns and then horns + violins 8va, choir from bar 23, sub pulse. The bass climbs A–A♯–B, then **B♭–C (♭VI–♭VII)** lifts into … |
| **D: final statement** | 27–34 | 60.00–78.46 s | D | full orchestra + choir: theme in three octaves (horns, trumpets, violins + flute 8va), cello/bassoon **countermelody** that moves when the theme holds, 16th arpeggios, harp glissandi, cymbals. Everyone lands a button on bar 34 beat 3 |
| **Tail** | 35–38 | 78.46–87.69 s | → D | subito *p*: Gmaj7 with the theme's head echoed on celesta (harp an octave below), then Bm7 – Em7 – A7sus4 → A7, a horn suspension, timpani roll, cymbal swell and harp glissando back into bar 1 |

The loop wraps from bar 38 (A7) into bar 1 (D): the last cadence of the loop is its first
downbeat.

### Key plan and harmony

D major throughout, with one real excursion: **B minor** (vi) for the tension section. The
game's merge chimes (D E F♯ A B D E by rank), stingers and fanfares are tuned to D, so the
shipped version never leaves D/Bm for long. The only sustained non-D colours are the ♭VI–♭VII
climb (B♭, C) in bar 26 and a D7 (V/IV) in bar 10. **No sustained C-natural pad sits in any
D section.** `FINAL_LIFT = 2` restores a whole-step lift to E for the final statement (B7 as its
dominant). It is brighter, but for 18 s the chimes' D and A would rub against E major's D♯ and G♯.

| bars | chords |
|---|---|
| 1–2 | D · G/D – A/D |
| 3–10 | D · Bm7 · G – A · **E7/G♯** (V/V) – A · D – D/C♯ · Bm7 – Bm/A · Gmaj7 – A7sus4 A7 · D – **D7** (V/IV) |
| 11–18 | Gmaj7 · D/F♯ · Em7 · A7sus4 – A7 · Gmaj7 · A/G · F♯m7 · F♯7sus4 – **F♯7** (V/vi) |
| 19–26 | Bm – G · A – Em · Bm – Bm/A · C♯m7♭5/G – F♯7 · Bm – G · A – F♯/A♯ · Bm – G · **B♭ – C** |
| 27–34 | the bars 3–10 progression again (in D; transposed by `FINAL_LIFT`) |
| 35–38 | Gmaj7 · Bm7 · Em7 · A7sus4 – A7 |

Secondary dominants (V/V, V/IV, V/vi, ii∅–V in Bm), suspensions (the theme's own
E-over-Bm7 appoggiatura, sus4 → 3 in bars 9, 14, 18, 38), a chromatic bass climb and the ♭VI–♭VII
lift: real voice leading, not a four-chord loop. Pads are voiced by a small voice-leading
search: every voice moves as little as possible, common tones are **tied** across chord changes,
and seconds inside a section voicing are avoided.

### The hero motif

```
T1  D4  A4  B4 F#5~~~ |  T2  E5~~ D5 B4  A4     (♩ ♩ ♪ ♩.  |  ♩. ♪ ♩ ♩)
T3  D4  A4 C#5 A5~~~  |  T4 G#5~~ F#5 E5~~~~    antecedent → half cadence
T5  D4  A4  B4 F#5~~~ |  T6  E5~~ D5 B4 F#5
T7  B5~~ A5 G5  E5    |  T8 F#5~~ E5 D5~~~~     consequent → the peak (B5) → home
```

An upward **reach 1–5–6–3′** whose top note lands on the off-beat and is held (the "push"),
answered by a falling 2′–1′–6–5; the rhythm cell ♩ ♩ ♪ ♩. / ♩. ♪ ♩ ♩ is the fingerprint.
It is recoloured in every section so dozens of repeats don't wear it out:
horns (A), on IV in the woodwinds (B), minor with a flattened 6th (C), tutti in three
octaves (D), a celesta echo over IV (tail). **The melody sits out**: the intro, most of B and
bars 21–22 of C carry no theme statement at all. The 3-3-2 accent grid (8th positions 0, 3, 6) is
the second motif: string pulse, pizzicato, taiko and brass stabs all share it.

Original material. The theme was written for this game and deliberately avoids the
bugle-call 1–5–8 shape and the well-known film-theme openings.

### Instrumentation

MuseScore_General presets (bank/program). "Expr." presets take dynamics from **CC2**, which the
score writes as a continuous curve from section energy, explicit hairpins and a slow two-bar
"breath".

| family | tracks (preset) |
|---|---|
| strings | Violins I (Violins Fast Expr. 21/48) · Violins I tremolo (21/44) · Violins II (26/49) + spiccato (25/48) · Violas (31/49) + spiccato (30/48) · Celli (41/49) + spiccato (40/48) · Basses (51/49) + spiccato (50/48) · pizzicato violins/celli/basses (20/45, 40/45, 50/45) |
| brass | Horns ×2 (theme / harmony, 17/60) · Trumpets (17/56) · Trombones (17/57) · Tuba (17/58) |
| woodwinds | Flute (17/73) · Oboe (17/68) · Clarinet (17/71) · Bassoon (17/70) |
| colour | Harp (0/46) · Celesta (0/8) · Glockenspiel (0/9) · Marimba (0/12) · Choir Aahs Expr. (17/52) |
| percussion | Timpani (0/47) · Orchestra Kit (drum program 48: concert bass drum, orchestral snare rolls, crash cymbals, triangle, bell tree, taiko hits) |
| synthesised (`dsp.mjs`) | **taiko ensemble** (three players, pitched membranes with inharmonic modes and pitch drop, skin slap), **impacts** (sub drop + body + noise bloom), **cymbal swells** (shimmering cymbal-band noise with a natural 2 s bloom), a **riser** (sweeping band-passed noise + rising tone), a **sub pulse** on the 3-3-2 accents, a **sparkle pad** (detuned sines + random bell glints) |

Short strings get CC73 = 0 / CC72 = 28 (fast attack, short release) for a spiccato
articulation; the melodic violins use the faster-speaking "Fast Expr." preset. Timing is
humanised with a seeded RNG (strings ±7 ms, brass ±9 ms plus 6 ms late for low brass, winds
±6 ms, plucks ±4 ms, percussion ±3 ms) and velocities ±4, so every render is bit-identical.

---

## 2. Render and master chain

1. **Score → SMF.** `compose.mjs` writes a format-1 Standard MIDI File (480 PPQ, 37 tracks across
   three ports, markers for every section plus `loopStart` / `loopEnd`) and a JSON score.
2. **Score check.** `check-score.mjs` parses the SMF with spessasynth's own parser, checks every
   note against its instrument's real range, and scans the strong beats for semitone rubs
   (melody vs. chord tones, and any two sounding notes).
3. **Stems.** `render.mjs` renders every MIDI track on its own `spessasynth_core` processor
   (hermite interpolation, built-in reverb/chorus OFF, sample-accurate event timing) for the
   loop plus 6 s. `FX …` tracks are cues for the `dsp.mjs` voices. Stems are cached by content
   hash in `.cache/stems/`, and unused entries are pruned.
4. **Loop fold.** Each stem's ring-out past the loop end is **summed onto its head**, so the
   releases of bar 38 are already sounding under bar 1.
5. **Mix.** Per stem: 24 dB/oct high-pass plus corrective EQ, orchestral seating (width, constant-power
   pan, up to 0.28 ms inter-channel delay: violins left, celli/basses right, winds centre, brass
   and percussion back), distance (high-shelf darkening + more room for back-row instruments),
   and a level set from the stem's measured *active* loudness against a per-role target. The
   render prints a section × stem balance matrix.
6. **Room.** Two generated stereo impulse responses: stage **early reflections** (28 taps,
   4–95 ms, smeared) and a 3.6 s **hall** (four bands with their own RT60: 2.5 / 2.2 / 1.35 /
   0.75 s, 24 ms pre-delay, decorrelated L/R). Sends are high-passed at 200 Hz (no reverb mud).
   Both run as **circular convolutions** (FFT overlap-add, tail folded onto the head), so the hall
   of bar 38 rings into bar 1.
7. **Master.** HPF 32 Hz (24 dB/oct) · low shelf −1.5 dB @ 70 Hz · −2.5 dB @ 280 Hz · −1.5 dB @ 450 Hz ·
   +1.5 dB @ 4 kHz · +3 dB shelf @ 10 kHz · RMS glue compressor (−22 dB, 2.2:1, 35/320 ms) ·
   parallel saturation · an "air" exciter (harmonics only, above 6.5 kHz) · loudness to
   **−16 LUFS** · 4×-oversampled look-ahead **true-peak limiter at −1.5 dBTP**. Every stateful
   stage (filters, compressor, limiter release, K-weighting) is **warmed on the loop's own end**,
   so its state at sample 0 is the one the loop arrives with.
8. **Encode.** 24-bit WAV master → OGG Vorbis **q4.3**. q5 would be 1.73 MB and q4.5 lands at
   exactly 1.60 MB, so 4.3 (≈141 kb/s) keeps headroom under the 1.6 MB budget.

## 3. Measured results (final render)

| | target | measured |
|---|---|---|
| duration | 75–90 s | **87.692 s** = 3 867 230 samples, 44.1 kHz stereo |
| OGG decodes to exactly the loop length | yes | **yes** (3 867 230 samples) |
| integrated loudness | ≈ −16 LUFS | **−16.0 LUFS** (ffmpeg ebur128, OGG) |
| true peak | ≤ −1 dBTP | **−2.4 dBTP** (OGG), −2.6 dBTP (master); limiter never engaged |
| loudness range | "sections that breathe" | **7.9 LU** |
| glue compression | gentle | 0.6 dB median, 4.1 dB p95 (the tutti) |
| energy below 32 Hz | nothing | −51 dB (25–32 Hz), −65 dB (< 25 Hz) of the total |
| file size | < 1.6 MB | **1.544 MB** (141 kb/s) |
| reverb returns vs. dry (RMS) | | early reflections −8.7 dB, hall −9.3 dB |

**Seam** (from sample L−1 into sample 0, measured on the decoded OGG; every measure is ranked
against the same measure at every other point of the track, since a good seam is not an outlier):

| measure | at the seam | track median | percentile |
|---|---|---|---|
| click: 2nd difference vs. local 99th pct (±20 ms) | 0.84 × | — | below local p99 |
| RMS step, adjacent 20 ms windows | 0.02 dB | 0.66 dB | **1.5th** |
| spectral step, 1/3-oct bands, 2048-sample frames | 4.0 dB | 2.8 dB | 87th (the downbeat of bar 1) |
| ambience (side-signal) step, 100 ms | 1.0 dB | 1.0 dB | 52nd |

**In the browser** (`loop-gap-test.mjs`, headless Chrome, recording the output across the wrap):

| playback | 44.1 kHz context | 48 kHz context |
|---|---|---|
| `<audio loop>` | **282 samples (6.4 ms) inserted** | **447 samples (9.3 ms)** |
| `AudioBufferSourceNode.loop` (shipped) | **0 samples** | **1 sample** (0.02 ms, resampler) |

Per section (short-term loudness and share of energy per band, dB):

| section | LUFS | sub <60 | low | low-mid | mid | presence | air >6k |
|---|---|---|---|---|---|---|---|
| Intro | −21.1 | −23.2 | −9.6 | −2.9 | −5.3 | −13.4 | −14.1 |
| A | −17.9 | −19.7 | −11.3 | −4.9 | −2.7 | −13.5 | −25.3 |
| B | −18.0 | −21.5 | −12.5 | −8.2 | −2.1 | −7.8 | −24.0 |
| C | −16.0 | −17.8 | −10.5 | −6.7 | −2.5 | −9.9 | −20.3 |
| D | −13.4 | −19.2 | −12.8 | −6.7 | −2.3 | −9.1 | −20.4 |
| Tail | −20.6 | −27.9 | −16.5 | −7.2 | −1.6 | −10.5 | −19.0 |

Images: `docs/loudness.png` (EBU R128 momentary + short-term over the loop, sections shaded),
`docs/spectrogram.jpg` (whole loop, log frequency), `docs/seam-spectrogram.jpg` (the OGG's last
4 s + first 4 s, the way the player hears the wrap), `docs/pianoroll.png` (the score by family).

![loudness](docs/loudness.png)
![score](docs/pianoroll.png)

## 4. The critique loop (what changed, and why)

The only "ears" here are measurements and pictures, so each pass changed only what they
showed.

- **Pass 0 (first full render).** Integrated −16 LUFS, LRA 8.3, seam passing. Problems: bottom-heavy
  (sub band only 15–17 dB under the total, basses 4 dB under the A-section horn melody), the
  B "planning" section carried a heavy pizzicato low end and the marimba was its loudest
  element; the air band sat 23–30 dB down (dull), and the score check flagged harp glissandi
  ringing their passing tones into the downbeats.
  *Fixes:* chord-glissando pedalling (only chord tones or a pentatonic that cannot rub),
  glissandi damped at the landing; roll durations tied to the harmony; the pizzicato
  "fifth" made a real chord tone on slash chords.
- **Pass 1.** Probed the presets' attack/release (the "Fast" string patches still take about 75–120 ms to
  speak) and found CC72/CC73 control release/attack: spiccato channels got CC73 = 0 /
  CC72 = 28 and 16th notes 0.75 duration, and the melodic violins moved to "Violins Fast Expr.".
  Rebalanced the low end (basses −4 dB, pizzicato −3/−4 dB with higher high-pass, tuba −3, sub
  pulse −4, taiko HPF 50 Hz), marimba −4 dB, woodwinds +1/+2, master low-shelf/low-mid cuts, violin and
  choir air shelves. Result: sub −3 to −5 dB in every section.
- **Pass 2.** The seam zoom showed the cymbal-swell bloom stopping on a visible edge about 0.9 s after
  each peak, so it got a natural 2 s decay with a fade. The balance matrix showed the B woodwind leads level
  with their own pads, and the C oboe/clarinet pad too high: CC2 hairpins changed (leads
  +8–12, pads −6–12). Added the air exciter.
- **Pass 3.** The piano roll showed the A-section harp rolls sitting exactly in the horn theme's
  register and the tuba holding E1 in the tutti. Harp moved up an octave (D4–A5), tuba doubles
  the line in octave 2. The long-term spectrum showed a boxy 400–600 Hz build-up and a 2.5–4 kHz
  dip, so the master got −1.5 dB @ 450 Hz and +1.5 dB @ 4 kHz.
- **Pass 4 (game fit, after the SFX pass).** The SFX tuning is D major with merge chimes on
  D E F♯ A B, so the tail's Cmaj7 (a sustained C pad) became **Gmaj7**, and the final statement
  moved from E (a whole-step lift) back to **D**, reached through a ♭VI–♭VII climb.
  `FINAL_LIFT` keeps the E version one constant away. The RMS step at the seam dropped to the 1.5th
  percentile. Glue compression tightened slightly (LRA 9.0 → 7.9) so the climax sits closer
  to the bed under the game's stingers.

## 5. In the game

- `public/audio/music/legions-theme.ogg` is the track id **`legions`**, the new
  `DEFAULT_MUSIC_TRACK` (`src/use/useUser.ts`). `battle` and `cozy` remain options. The label
  is `options.musicTracks.legions` ("Legions Theme") in all 21 locales.
- **Gapless playback:** `src/use/musicLoop.ts` plays the music through an
  `AudioBufferSourceNode` with `loop = true` on the shared AudioContext, decoded at the file's
  own 44.1 kHz. It duck-types the `<audio>` element that `useSound.useMusic` and the
  suspend registry drive, so the ad hard-stop, the pause gate, the platform mute and the mobile
  mute apply unchanged. `pause()` stops the source rather than freezing it, and `loop = true`
  keeps `killOneShotSfx()` off it. Where Web Audio is missing it falls back to `<audio loop>`.
  The fetch starts on an idle callback, after first paint. Cost: about 31 MB of decoded PCM
  while the track is loaded (only the current track is kept).
- **Level:** the music is a bed under the SFX. At the default slider the effective level is
  **−47 LUFS integrated**, 5 dB under the SFX pass's ≈ −42 LUFS stingers. The loudest 3 s
  (the D climax) reach −43.3 LUFS. The slider top is ≈ −42.6 LUFS (never above the SFX) and every
  track is loudness-matched through `MUSIC_TRACK_LUFS`, so switching tracks never jumps. See
  `musicLevel()` in `useSound.ts`. Re-measure a replaced file with
  `ffmpeg -i file.ogg -af ebur128 -f null -` and update `MUSIC_TRACK_LUFS`.
- Tests: `tests/platforms/musicLoop.test.ts` pins the element's guarantees through the real
  registry, plus the level maths.

## 6. Licences

- **SoundFont: MuseScore_General.sf2 v0.2** (13 May 2020), from
  `https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/`, sha256 pinned in
  `soundfont.sha256`. **MIT licence** (the licence text is downloaded next to it into `.cache/`).
  Samples without other attribution come from FluidR3Mono; the others are Public Domain / CC0 /
  MIT per the bank's `MuseScore_General_Sample_Sources.csv`. The bank is used only as a
  rendering tool and is never distributed. Its licence asks that these acknowledgements travel
  with derivative works, so they are reproduced here (and belong in the game credits if it has a
  credits page):
  - FluidR3 (original version) by Frank Wen, Copyright (c) 2000-02
  - Mono conversion (FluidR3Mono) by Michael Cowgill, Copyright (c) 2014-17
  - Adaptation for MuseScore_General.sf2 by S. Christian Collins, Copyright (c) 2018-19
  - Temple Blocks instrument provided by Ethan Winer, Copyright (c) 2002
  - Drumline Cymbals provided by Michael Schorsch, Copyright (c) 2016
- **spessasynth_core 4.3.22**: Apache-2.0, build-time tooling only (own `package.json` and
  lockfile here, like `worker/`), never bundled.
- The composition, the arrangement, the synthesised layers and the DSP are original to this
  project.

## 7. How close is this to "AAA"?

Honest assessment: the **writing** (form, harmony, voice leading, orchestration, loop design)
and the **engineering** (seamless loop, loudness, true peak, gapless playback, in-game level)
are at a professional standard. The **sound** is not. General-MIDI-class samples (FluidR3
lineage) have one velocity layer and no true legato, spiccato or brass articulations. Strings speak slowly,
horns and trumpets are static, the choir is a looped "aah". With CC2 dynamics, articulation CCs,
humanisation, seating and a real room it lands roughly at *good indie / mid-tier mobile*.
A trained ear will still hear "sample library", especially the exposed horn theme in A and
the violin line in D. It was also never auditioned by a human ear: every judgement above came
from measurements, spectrograms and a piano roll.

To close the gap, in order of payoff:
1. **Re-render the same MIDI with premium libraries** (e.g. Spitfire BBC SO, Cinematic Studio
   Strings/Brass, Berlin Series, CinePerc/Damage for the taiko) in a DAW, using the CC2 curves
   already in the file as the mod-wheel lane. The arrangement needs no changes.
2. **A live session for the leads**: a horn section for the theme and a string section for the
   D statement, layered over the samples. That is the single biggest realism jump.
3. **A human mix/master pass** on the stems (a listening engineer will catch masking, harshness and
   pumping that numbers miss), plus a real hall/stage reverb (Altiverb, Cinematic Rooms).
4. A human listening pass on the composition itself: phrasing, the B section's woodwind
   hand-offs, and the length of the tail on the 30th repeat.
