/**
 * ─── The seeded board, for the builds that can never gain a player ──────────
 *
 * Poki forbids every external runtime request, Yandex rejects third-party
 * storage URLs at moderation, and the Playgama archive is also the YouTube
 * Playables submission, which allows no external server calls. Those builds
 * ship `VITE_LEADERBOARD_URL` empty: they cannot READ the live board and, more
 * to the point, they can never WRITE to it. Their baked copy is not a stale
 * snapshot of a living board — it is the whole board, for the life of the
 * build, and nobody playing it will ever appear on it.
 *
 * Seeding it from the live board would not work either: a live board is a
 * record of everyone who ever opened the game once — a survivorship sample,
 * frozen with whatever skew it had on build day. So this generates the board
 * from a stated RETENTION CURVE instead (in trophies — Merge Legions' score). It is modelled data, and it says so in
 * the file it writes (`source: 'seeded:retention-curve'`).
 *
 * NO NAMES. This game shows the player a rank and a population — "#1,130 of
 * 15,876" — and never a list, so the seeded board publishes no rows at all.
 * Nobody invented is ever shown as a real player.
 *
 * ── Determinism is the point ──
 *
 * There is no randomness in here at all, and the timestamps are fixed, so
 * re-running this produces a byte-identical file. A board that churned on every
 * run would move every player's rank for no reason, and a rank that moves
 * without the player doing anything is worse than no rank.
 *
 *     pnpm leaderboard:seed
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SEED_FILE = resolve(
  fileURLToPath(new URL('../data/leaderboard-seed.json', import.meta.url))
)

/** How many players the board claims. */
const TOTAL = 15_876

/**
 * The two players at the very top, placed by hand: the best holds 1,480
 * trophies, the runner-up 1,210 — both well into Singularity (900+). Real tops of
 * a board are outliers — far past where any smooth curve would put them — so
 * they are stated, not interpolated. The curve below models the other
 * `TOTAL - TOP.length` players, and its own best must stay below the runner-up
 * (asserted in `buildSeed`).
 */
const TOP = [1480, 1210]
/** When this curve was stated. Fixed, so the file is reproducible. */
const STATED_AT = Date.UTC(2026, 8, 23)
/**
 * The retention curve for everyone below the top two, in Merge Legions' score —
 * BEST TROPHIES (`profile.bestTrophies`):
 * `best trophies → fraction whose best is ≥ it`.
 *
 * Trophies are +1 per round win and +5 per crown (−2 for a run that ends with
 * fewer than 3 wins, never below the league floor). The population is the one
 * the live board would hold — players with at least one trophy (the client posts
 * nothing before its first win), so it starts at 1.
 *
 *     trophies  1-4    ~46 %   left inside run 1 — rounds 1-2 are guaranteed
 *                              wins, so almost everyone scores; the biggest
 *                              quit point is the first loss (round 3, at 2)
 *     trophies  5-13   ~27 %   played most of run 1; ~14 is a crowned first run
 *     trophies 14-29   ~14 %   runs 2-3, Bronze
 *     trophies 30-79    9 %    Silver — the committed casuals
 *     trophies 80-149  2.9 %   Gold
 *     trophies 150-399 1.3 %   Platinum, Diamond
 *     trophies 400+    0.1 %   Master and up — the curve's own best lands in
 *                              the high 800s, below the top two
 *
 * The anchors past 10 trophies are derived from a per-trophy quit rate that only
 * ever DECLINES (7 % → 0.76 %): a rate that rose between two anchors would bump
 * the histogram there, which the seed test rejects. Between anchors the curve is
 * a monotone cubic through log(S) — continuous in slope.
 */
const SURVIVAL = [
  [1, 1.0],
  [2, 0.86],
  [3, 0.7],
  [4, 0.61],
  [5, 0.54],
  [6, 0.49],
  [8, 0.42],
  [10, 0.36],
  [12, 0.313],
  [14, 0.275],
  [18, 0.216],
  [24, 0.165],
  [30, 0.134],
  [45, 0.0879],
  [60, 0.0632],
  [80, 0.0432],
  [110, 0.0259],
  [150, 0.014],
  [200, 0.00747],
  [250, 0.00431],
  [320, 0.00222],
  [400, 0.00108],
  [500, 0.000495],
  [600, 0.000227],
  [750, 7.14e-05],
  [900, 2.28e-05],
  [1000, 1.07e-05]
]

// ─── Monotone cubic interpolation of log(S) (Fritsch–Carlson) ───────────────

const xs = SURVIVAL.map(([w]) => w)
const ys = SURVIVAL.map(([, s]) => Math.log(s))
const N = xs.length

/** Endpoint-limited tangents: the classic Fritsch–Carlson construction, which
 *  keeps the interpolant monotone (a survival curve never rises). */
const tangents = (() => {
  const d = []
  for (let i = 0; i < N - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]))
  const m = new Array(N)
  m[0] = d[0]
  m[N - 1] = d[N - 2]
  for (let i = 1; i < N - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2
  for (let i = 0; i < N - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue }
    const a = m[i] / d[i]
    const b = m[i + 1] / d[i]
    const s = a * a + b * b
    if (s > 9) {
      const t = 3 / Math.sqrt(s)
      m[i] = t * a * d[i]
      m[i + 1] = t * b * d[i]
    }
  }
  return m
})()

/** Fraction of the curve's players whose best trophy count is at least `wave`. */
export const survival = (wave) => {
  if (wave <= xs[0]) return 1
  if (wave >= xs[N - 1]) return 0
  let i = 0
  while (wave > xs[i + 1]) i++
  const h = xs[i + 1] - xs[i]
  const t = (wave - xs[i]) / h
  const h00 = 2 * t ** 3 - 3 * t ** 2 + 1
  const h10 = t ** 3 - 2 * t ** 2 + t
  const h01 = -2 * t ** 3 + 3 * t ** 2
  const h11 = t ** 3 - t ** 2
  return Math.exp(h00 * ys[i] + h10 * h * tangents[i] + h01 * ys[i + 1] + h11 * h * tangents[i + 1])
}

// ─── Build ──────────────────────────────────────────────────────────────────

export const buildSeed = () => {
  const rest = TOTAL - TOP.length

  // Per-wave counts from the ROUNDED CUMULATIVE curve, not rounded per wave.
  // `n(w) = round(rest·S(w)) − round(rest·S(w+1))` telescopes to exactly
  // `rest` players in total, and — the reason for it — places the sparse deep
  // tail at its true quantiles. Rounding each wave on its own rounds every
  // wave that expects 0.2 players down to nobody, which quietly shaved the top
  // of the old board off.
  const cumulative = (w) => Math.round(rest * survival(w))
  const counts = []
  for (let wave = xs[0]; wave <= xs[N - 1]; wave++) {
    const n = cumulative(wave) - cumulative(wave + 1)
    if (n > 0) counts.push([wave, n])
  }

  const curveBest = counts.reduce((best, [w]) => Math.max(best, w), 0)
  if (curveBest >= Math.min(...TOP)) {
    throw new Error(`the curve's best (${curveBest}) reaches the hand-placed top (${TOP.join(', ')})`)
  }

  // The hand-placed top, then score-DESC — the order every rank walk relies on.
  const dist = [...counts, ...TOP.map((w) => [w, 1])].sort((a, b) => b[0] - a[0])

  return {
    source: 'seeded:retention-curve',
    fetchedAt: STATED_AT,
    updatedAt: STATED_AT,
    total: dist.reduce((a, [, n]) => a + n, 0),
    // No published rows — see the header. The rank badge reads `dist` + `total`.
    entries: [],
    dist
  }
}

// ─── CLI ────────────────────────────────────────────────────────────────────

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const seed = buildSeed()
  mkdirSync(dirname(SEED_FILE), { recursive: true })
  writeFileSync(SEED_FILE, JSON.stringify(seed, null, 2) + '\n', 'utf-8')

  const band = (lo, hi) => seed.dist.filter(([s]) => s >= lo && s <= hi).reduce((a, [, n]) => a + n, 0)
  const above = (x) => seed.dist.filter(([s]) => s > x).reduce((a, [, n]) => a + n, 0)
  const pct = (n) => `${((100 * n) / seed.total).toFixed(1)}%`.padStart(6)
  const row = (label, n) => console.log(`[seed]   ${label.padEnd(16)} ${String(n).padStart(6)} ${pct(n)}`)
  console.log(`[seed] ${seed.total} players, top trophies ${seed.dist.slice(0, 5).map(([w]) => w).join(', ')}`)
  row('trophies 1-4', band(1, 4))
  row('trophies 5-13', band(5, 13))
  row('trophies 14-29', band(14, 29))
  row('trophies 30-79', band(30, 79))
  row('trophies 80-149', band(80, 149))
  row('trophies 150-399', band(150, 399))
  row('400+', above(399))
  for (const w of [5, 14, 30, 80, 150, 250, 400, 900]) {
    console.log(`[seed]   a best of ${String(w).padStart(3)} ranks #${above(w) + 1} of ${seed.total}`)
  }
  console.log(`[seed] wrote ${SEED_FILE}`)
}
