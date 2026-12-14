/**
 * ─── The cinematic trailer's script (roadmap #X1) ─────────────────────────
 *
 * The bar grid, the shot list and the narration, in one place: the take
 * (`trailer.mjs`) cuts on SHOTS, the voice step (`trailer-voice.mjs`) speaks
 * LINES, the mixer (`cinematic-trailer.mjs`) lays both on the music.
 *
 * Music: public/audio/music/legions-theme.ogg — 104 BPM, 38 bars of 4/4, from
 * bar 1. Its form carries the story (scripts/music/README.md):
 *
 *   music bars   section            trailer
 *    1–2         intro swell        HOOK: the Fire Dragon breathes over a full line
 *    3–10        A: hero theme      draft three cards, the merge ladder rank 1 → 5
 *    11–18       B: planning        five family traits, three relics
 *    19–26       C: the rise (Bm)   a close fight won on the last hit, a heart lost,
 *                                   the boss montage, the Silver Dragon winding up
 *    27–34       D: final statement a boss goes down, the tenth win and the crown,
 *                                   the logo and "Play free" (the button lands on bar 34)
 *
 * Bars below are counted from 0 (bar 0 = music bar 1).
 */

export const BPM = 104
export const BAR = (60_000 / BPM) * 4 // 2307.7 ms
export const BARS = 34
export const DURATION_MS = Math.round(BARS * BAR) // 78 462

/** [startBar, endBar, shotId] */
export const SHOTS = [
  [0, 2, 'hook'],
  [2, 4, 'draft'],
  [4, 5.5, 'merge1'],
  [5.5, 7, 'merge2'],
  [7, 8.5, 'merge3'],
  [8.5, 10, 'merge4'],
  [10, 11, 'traitEmber'],
  [11, 12, 'traitFrost'],
  [12, 13, 'traitSky'],
  [13, 14, 'traitVoid'],
  [14, 15, 'traitCurio'],
  [15, 16, 'relicMeteor'],
  [16, 17, 'relicWarcry'],
  [17, 18, 'relicRevive'],
  [18, 20.5, 'pvp'],
  [20.5, 22, 'loss'],
  [22, 22.5, 'bossSlime'],
  [22.5, 23, 'bossOrc'],
  [23, 23.5, 'bossDragon'],
  [23.5, 24, 'bossTroll'],
  [24, 24.5, 'bossWorm'],
  [24.5, 26, 'bossSilver'],
  [26, 30, 'finale'],
  [30, 32.5, 'crown'],
  [32.5, 34, 'end']
]

/** The narrator (English, emphatic): [bar, id, text]. Short lines that sell. */
export const LINES = [
  [0.25, 'rift', 'The Rift has opened.'],
  [2.1, 'draft', 'Draft your legion.'],
  [4.2, 'merge', 'Merge two of a kind, and watch them grow stronger!'],
  [10.1, 'traits', 'Line them up, and their powers awaken.'],
  [15.1, 'relics', 'Relics turn the tide.'],
  [18.15, 'players', "Outfight other players' armies!"],
  [22.05, 'bosses', 'Face the bosses.'],
  [26.2, 'down', 'Bring them down!'],
  [30.15, 'crown', 'Ten wins. One crown.'],
  [32.6, 'cta', 'Merge Legions. Play free now!']
]

export const ms = (bars) => Math.round(bars * BAR)
