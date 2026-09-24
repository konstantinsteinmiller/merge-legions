/**
 * Musical playback rates for the Legions SFX that the game transposes.
 *
 * The soundtrack is D major / B minor. `playSound(name, gain, pitch)` shifts a
 * sample by `playbackRate`, so an arbitrary rate (the old `0.85 + rank * 0.07`)
 * lands between the notes and clashes with the music. These ladders climb in
 * semitones instead, on the D-major pentatonic, and the files are built for it
 * (scripts/sfx/legion-sfx.html):
 *
 *   merge-pop, win-pip   tuned on A with only A and E in them (a fifth), so every
 *                        step of the ladder below is a fifth dyad inside D major
 *                        (D-A, E-B, F#-C#, A-E, B-F#, …)
 *   trait-ignite         a D-major chord; the 4-trait plays it a FOURTH up (G major)
 *   freeze               the unfreeze plays it a fourth down
 */

/** Playback rate for a shift of `semitones`. */
export const semis = (semitones: number): number => Math.pow(2, semitones / 12)

export const FOURTH_UP = semis(5)
export const FOURTH_DOWN = semis(-5)

/**
 * Semitones from the file's A, by merge-result rank: rank 2 (the first merge)
 * sounds D, then E F# A B D E — the D-major pentatonic, up to rank 8 (the
 * deepest capstone). Rank 1 never results from a merge; it shares rank 2's step.
 */
const MERGE_LADDER = [-7, -7, -7, -5, -3, 0, 2, 5, 7] as const

/** Playback rate for the merge pop of a unit that just became `rank`. */
export const mergePitch = (rank: number): number =>
  semis(MERGE_LADDER[Math.max(0, Math.min(MERGE_LADDER.length - 1, Math.round(rank)))]!)

/** The ten win pips climb the same pentatonic, D5 → B6 (the tenth is the crown's). */
const PIP_LADDER = [-7, -5, -3, 0, 2, 5, 7, 9, 12, 14] as const

/** Playback rate for the win pip at index `i` (0-based). */
export const pipPitch = (i: number): number =>
  semis(PIP_LADDER[Math.max(0, Math.min(PIP_LADDER.length - 1, Math.round(i)))]!)
