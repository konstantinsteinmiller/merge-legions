// @vitest-environment node
// (The seed script resolves its output path from `import.meta.url`, which is
// only a `file:` URL under node — and nothing here needs a DOM.)
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
// @ts-expect-error — a plain .mjs build script, no type declarations.
import { buildSeed } from '../../scripts/leaderboard-seed.mjs'

/**
 * ─── The seeded board is a stated curve, not a pile of numbers ──────────────
 *
 * Poki, Yandex and Playgama (the YouTube Playables archive) cannot post a
 * score, so their baked board is the whole board for the life of the build and
 * nobody playing it will ever join it. It is generated from a best-TROPHIES
 * retention curve (Merge Legions' score) plus two hand-placed top players, rather than copied from the
 * live board, because a live board is a survivorship sample frozen on build day.
 *
 * The curve is a design decision with numbers in it, so the numbers are pinned
 * here. Regenerate with `pnpm leaderboard:seed` after changing it, and expect
 * this file to be what tells you the shape moved.
 */

interface Seed {
  source: string
  fetchedAt: number
  updatedAt: number
  total: number
  entries: { rank: number; name: string; score: number; flair: number }[]
  dist: [number, number][]
}

const SEED_PATH = resolve(__dirname, '../../data/leaderboard-seed.json')
const seed = JSON.parse(readFileSync(SEED_PATH, 'utf-8')) as Seed

const band = (lo: number, hi: number): number =>
  seed.dist.filter(([s]) => s >= lo && s <= hi).reduce((a, [, n]) => a + n, 0)
const share = (n: number): number => n / seed.total
const above = (x: number): number =>
  seed.dist.filter(([s]) => s > x).reduce((a, [, n]) => a + n, 0)
const at = (wave: number): number => seed.dist.find(([s]) => s === wave)?.[1] ?? 0

describe('the seeded board matches the population it claims', () => {
  it('says out loud that it is modelled', () => {
    // The one guard against this file being mistaken for telemetry later.
    expect(seed.source).toBe('seeded:retention-curve')
  })

  it('invents nobody — no published rows, no names', () => {
    // The game shows a rank and a population and never a list, so a seeded
    // name could only ever be a fabricated player waiting for a future screen.
    expect(seed.entries).toEqual([])
  })

  it('is the file the script produces, byte for byte', () => {
    // A board that churned between builds would move every player's rank for
    // no reason they could see.
    expect(JSON.stringify(buildSeed(), null, 2) + '\n').toBe(
      readFileSync(SEED_PATH, 'utf-8').replace(/\r\n/g, '\n')
    )
  })

  it('holds exactly 15,876 players', () => {
    expect(seed.total).toBe(15_876)
    expect(seed.dist.reduce((a, [, n]) => a + n, 0)).toBe(15_876)
  })

  it('has the stated top two — 1,480 then 1,210 trophies — each alone', () => {
    expect(seed.dist[0]).toEqual([1480, 1])
    expect(seed.dist[1]).toEqual([1210, 1])
    // …and the curve's own best stays a believable step below the runner-up.
    const third = seed.dist[2]![0]
    expect(third).toBeLessThan(1210)
    expect(third).toBeGreaterThan(700)
  })

  it('puts the mass where the curve says players stop', () => {
    // Half a point per band: tight enough to catch a reshaped curve.
    expect(share(band(1, 4))).toBeCloseTo(0.46, 2)      // left inside run 1
    expect(share(band(5, 13))).toBeCloseTo(0.265, 2)    // most of run 1
    expect(share(band(14, 29))).toBeCloseTo(0.141, 2)   // runs 2-3, Bronze
    expect(share(band(30, 79))).toBeCloseTo(0.091, 2)   // Silver
    expect(share(band(80, 149))).toBeCloseTo(0.029, 2)  // Gold
    expect(share(band(150, 399))).toBeCloseTo(0.013, 2) // Platinum, Diamond
    expect(share(above(399))).toBeCloseTo(0.001, 2)     // Master and up
  })

  it('peaks at 2 trophies — the first loss (round 3 of run 1) is the biggest quit point', () => {
    // Rounds 1-2 of the first run are guaranteed wins, so the quit histogram
    // climbs from 1 into 2 and falls from there.
    expect(at(1)).toBeLessThan(at(2))
    const byScore = [...seed.dist].sort((a, b) => a[0] - b[0])
    const peak = byScore.reduce((p, c) => (c[1] > p[1] ? c : p))
    expect(peak[0]).toBe(2)
  })

  it('falls away without a kink once past the peak', () => {
    // A rise past the peak is the tell that the interpolation broke between two
    // anchors (a step in the drop-off rate is a step here) — allowed only as
    // integer rounding out in the tail, where buckets hold a handful of players.
    const byScore = [...seed.dist].sort((a, b) => a[0] - b[0]).filter(([w]) => w >= 2 && w < 1210)
    for (let i = 1; i < byScore.length; i++) {
      const [score, n] = byScore[i]!
      const prev = byScore[i - 1]![1]
      expect(n, `${score} trophies kept more players than the count before it`)
        .toBeLessThanOrEqual(Math.max(prev * 1.02, prev + 1))
    }
  })

  it('holds the same population the live board does — best trophies 1 and up', () => {
    // The client never posts before the first round win.
    for (const [score, n] of seed.dist) {
      expect(score).toBeGreaterThanOrEqual(1)
      expect(n).toBeGreaterThan(0)
    }
  })

  it('is ordered score-DESC, which every rank walk depends on', () => {
    for (let i = 1; i < seed.dist.length; i++) {
      expect(seed.dist[i]![0]).toBeLessThan(seed.dist[i - 1]![0])
    }
  })
})
