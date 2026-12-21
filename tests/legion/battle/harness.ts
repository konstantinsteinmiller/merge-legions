/**
 * Balance harness for the Merge Legions battle sim — ONE implementation of
 * every measurement, shared by the Vitest balance suite (assertions on a
 * sample) and `scripts/legion/balance.mjs` (the full printed report). PURE and
 * type-strip-safe (plain TS, `import type` for types) so plain Node can load it.
 *
 * Every number is measured with seeded random lines, never by feel:
 * - field    — per family, the win rate of lines that contain it against
 *              equal-budget lines (same rank multiset, distinct families, so no
 *              traits blur it), plus the average fight length.
 * - merge    — rank r+1 vs the rank-r pair of the same family (the pair carries
 *              the 2-trait!) — the merge must win.
 * - trait    — a line with a family pair (2-trait) vs the same line whose
 *              second copy is a different family of the same rank.
 * - relic    — equal-budget random matchups with and without a relic on one
 *              side: the swing in win rate.
 */
import type { BattleSideSpec, BattleUnitSpec, BossId, FamilyId, RelicId } from '@/game/legion/types'
import { FAMILIES, FAMILY_ORDER } from '@/game/legion/families'
import { createRng, hashSeed, type Rng } from '@/game/legion/rng'
import { simulateBattle, type BattleInit } from '@/game/legion/battle'

export const fighter = (family: FamilyId, rank: number): BattleUnitSpec => ({ kind: 'fighter', family, rank })

const ROLE_ORDER: Record<string, number> = {
  tank: 0, bruiser: 1, skirmisher: 2, healer: 3, controller: 4, caster: 5, striker: 6, artillery: 7
}

/** Front → back the way a sane player / bot arranges: melee first, longest range last. */
export const arrange = (units: BattleUnitSpec[]): BattleUnitSpec[] =>
  units.slice().sort((a, b) => {
    const ra = a.kind === 'fighter' ? ROLE_ORDER[FAMILIES[a.family].role]! : 0
    const rb = b.kind === 'fighter' ? ROLE_ORDER[FAMILIES[b.family].role]! : 0
    return ra - rb
  })

export const side = (units: (BattleUnitSpec | null)[], relics: RelicId[] = [], power?: number): BattleSideSpec =>
  power === undefined ? { units, relics } : { units, relics, power }

/** Random distinct families for the given ranks (a line with NO traits). */
export const randomLine = (rng: Rng, ranks: readonly number[], exclude: readonly FamilyId[] = []): BattleUnitSpec[] => {
  const pool = FAMILY_ORDER.filter((f) => !exclude.includes(f))
  rng.shuffle(pool)
  return arrange(ranks.map((r, i) => fighter(pool[i % pool.length]!, r)))
}

export interface Tally { wins: number; losses: number; draws: number; n: number; dur: number; hpWin: number }
export const tally = (): Tally => ({ wins: 0, losses: 0, draws: 0, n: 0, dur: 0, hpWin: 0 })
export const rate = (t: Tally): number => (t.n ? (t.wins + t.draws * 0.5) / t.n : 0)

const add = (t: Tally, init: BattleInit): ReturnType<typeof simulateBattle> => {
  const r = simulateBattle(init)
  t.n++
  t.dur += r.duration
  if (r.outcome === 'win') { t.wins++; t.hpWin += r.hpFrac.player } else if (r.outcome === 'loss') t.losses++
  else t.draws++
  return r
}

/** Rank multisets used for "equal budget" matchups. */
export const RANK_SETS: readonly (readonly number[])[] = [
  [1, 1, 1, 1, 1], [2, 1, 1, 1, 1], [2, 2, 1, 1, 1], [2, 2, 2, 1, 1], [3, 2, 1, 1, 1],
  [2, 2, 2, 2, 2], [3, 2, 2, 2, 1], [3, 3, 2, 2, 2], [3, 3, 3, 2, 2], [4, 3, 3, 2, 2],
  [3, 3, 3, 3, 3], [4, 4, 3, 3, 3], [4, 4, 4, 4, 4], [5, 4, 4, 4, 3], [5, 5, 5, 5, 5],
  [2, 2, 1], [3, 2, 2, 1], [4, 3, 3]
]

export interface FieldRow { family: FamilyId; rate: number; n: number; avgDur: number }

/** Per-family win rate of lines containing it vs equal-budget lines. */
export function fieldReport(matches: number, seed = 1): { rows: FieldRow[]; avgDur: number; durations: number[] } {
  const rng = createRng(hashSeed(seed, 'field'))
  const t: Record<string, Tally> = {}
  for (const f of FAMILY_ORDER) t[f] = tally()
  const durations: number[] = []
  for (let m = 0; m < matches; m++) {
    const ranks = RANK_SETS[m % RANK_SETS.length]!
    const a = randomLine(rng, ranks)
    const b = randomLine(rng, ranks)
    const r = simulateBattle({ seed: hashSeed(seed, m), round: 6, player: side(a), enemy: side(b) })
    durations.push(r.duration)
    const score = r.outcome === 'win' ? 1 : r.outcome === 'draw' ? 0.5 : 0
    for (const u of a) if (u?.kind === 'fighter') { const x = t[u.family]!; x.n++; x.wins += score; x.dur += r.duration }
    for (const u of b) if (u?.kind === 'fighter') { const x = t[u.family]!; x.n++; x.wins += 1 - score; x.dur += r.duration }
  }
  const rows = FAMILY_ORDER.map((family) => {
    const x = t[family]!
    return { family, rate: x.n ? x.wins / x.n : 0, n: x.n, avgDur: x.n ? x.dur / x.n : 0 }
  })
  return { rows, avgDur: durations.reduce((s, d) => s + d, 0) / Math.max(1, durations.length), durations }
}

/** Rank r+1 vs 2× rank r of the same family, across seeds. */
export function mergeReport(family: FamilyId, rank: number, seeds: number): Tally {
  const t = tally()
  for (let s = 0; s < seeds; s++) {
    add(t, {
      seed: hashSeed('merge', s), round: 4,
      player: side([fighter(family, rank + 1)]),
      enemy: side([fighter(family, rank), fighter(family, rank)])
    })
  }
  return t
}

/** A line with a pair of `family` (2-trait) vs the same line with the second copy swapped for another family. */
export function traitReport(family: FamilyId, matches: number, seed = 1): Tally {
  const rng = createRng(hashSeed(seed, 'trait', family))
  const t = tally()
  const sets: number[][] = [[1, 1, 1, 1, 1], [2, 2, 1, 1, 1], [2, 2, 2, 2, 2], [3, 3, 2, 2, 2], [3, 3, 3, 3, 3], [4, 4, 3, 3, 3]]
  for (let m = 0; m < matches; m++) {
    const ranks = sets[m % sets.length]!
    const pairRank = ranks[0]!
    const others = FAMILY_ORDER.filter((f) => f !== family)
    rng.shuffle(others)
    const rest = ranks.slice(2).map((r, i) => fighter(others[i]!, r))
    const swap = others[3 + (m % (others.length - 3))]!
    const a = arrange([fighter(family, pairRank), fighter(family, ranks[1]!), ...rest])
    const b = arrange([fighter(family, pairRank), fighter(swap, ranks[1]!), ...rest])
    // Both orientations so side order can't bias it; the tally is from A's view.
    add(t, { seed: hashSeed(seed, family, m), round: 6, player: side(a), enemy: side(b) })
    addFlipped(t, { seed: hashSeed(seed, family, m, 'f'), round: 6, player: side(b), enemy: side(a) })
  }
  return t
}

/**
 * Four of a family (4-trait, which includes the 2-trait) + one other vs an
 * equal-budget line of five distinct families (no traits), both orientations.
 */
export function trait4Report(family: FamilyId, matches: number, seed = 1): Tally {
  const rng = createRng(hashSeed(seed, 'trait4', family))
  const t = tally()
  const sets: number[][] = [[1, 1, 1, 1, 1], [2, 2, 1, 1, 1], [2, 2, 2, 2, 2], [3, 3, 2, 2, 2], [3, 3, 3, 3, 3], [4, 4, 3, 3, 3]]
  for (let m = 0; m < matches; m++) {
    const ranks = sets[m % sets.length]!
    const others = FAMILY_ORDER.filter((f) => f !== family)
    rng.shuffle(others)
    const a = arrange([...ranks.slice(0, 4).map((r) => fighter(family, r)), fighter(others[0]!, ranks[4]!)])
    const b = randomLine(rng, ranks)
    add(t, { seed: hashSeed(seed, 't4', family, m), round: 8, player: side(a), enemy: side(b) })
    addFlipped(t, { seed: hashSeed(seed, 't4', family, m, 'f'), round: 8, player: side(b), enemy: side(a) })
  }
  return t
}

/** Like `add`, but the tally is kept from the ENEMY side's point of view. */
const addFlipped = (t: Tally, init: BattleInit): void => {
  const r = simulateBattle(init)
  t.n++
  t.dur += r.duration
  if (r.outcome === 'loss') { t.wins++; t.hpWin += r.hpFrac.enemy } else if (r.outcome === 'win') t.losses++
  else t.draws++
}

/**
 * Line A with vs without a relic against line B (equal-budget random lines),
 * both orientations (A as player and A as enemy) so side and draw order cancel;
 * tallies are from A's view. The swing is rate(withRelic) − rate(without).
 */
export function relicReport(relic: RelicId, matches: number, seed = 1): { withRelic: Tally; without: Tally } {
  const rng = createRng(hashSeed(seed, 'relic'))
  const withRelic = tally()
  const without = tally()
  for (let m = 0; m < matches; m++) {
    const ranks = RANK_SETS[m % RANK_SETS.length]!
    const a = randomLine(rng, ranks)
    const b = randomLine(rng, ranks)
    const s = hashSeed(seed, 'r', m)
    add(without, { seed: s, round: 6, player: side(a), enemy: side(b) })
    add(withRelic, { seed: s, round: 6, player: side(a, [relic]), enemy: side(b) })
    addFlipped(without, { seed: s, round: 6, player: side(b), enemy: side(a) })
    addFlipped(withRelic, { seed: s, round: 6, player: side(b), enemy: side(a, [relic]) })
  }
  return { withRelic, without }
}

/** The yardstick for relic swings: line A at `power` (no relic) vs B, the same matchups as `relicReport`. */
export function relicPowerReport(power: number, matches: number, seed = 1): Tally {
  const rng = createRng(hashSeed(seed, 'relic'))
  const t = tally()
  for (let m = 0; m < matches; m++) {
    const ranks = RANK_SETS[m % RANK_SETS.length]!
    const a = randomLine(rng, ranks)
    const b = randomLine(rng, ranks)
    const s = hashSeed(seed, 'r', m)
    add(t, { seed: s, round: 6, player: side(a, [], power), enemy: side(b) })
    addFlipped(t, { seed: s, round: 6, player: side(b), enemy: side(a, [], power) })
  }
  return t
}

/** Relic vs an exact mirror (identical lines) — how often the relic side wins. */
export function relicMirror(relic: RelicId, matches: number, seed = 1): Tally {
  const rng = createRng(hashSeed(seed, 'mirror'))
  const t = tally()
  for (let m = 0; m < matches; m++) {
    const a = randomLine(rng, RANK_SETS[m % RANK_SETS.length]!)
    add(t, { seed: hashSeed(seed, 'm', m), round: 6, player: side(a, [relic]), enemy: side(a) })
  }
  return t
}

/** Even fights (every unit the same rank) — durations. */
export function durationReport(rank: number, matches: number, seed = 1): number[] {
  const rng = createRng(hashSeed(seed, 'dur', rank))
  const out: number[] = []
  for (let m = 0; m < matches; m++) {
    const a = randomLine(rng, [rank, rank, rank, rank, rank])
    const b = randomLine(rng, [rank, rank, rank, rank, rank])
    out.push(simulateBattle({ seed: hashSeed(seed, rank, m), round: 6, player: side(a), enemy: side(b) }).duration)
  }
  return out
}

/** "Reasonable" round-5 lines: 3–5 units, ranks 1–2, arranged. */
export const ROUND5_LINES: readonly BattleUnitSpec[][] = [
  arrange([fighter('stone', 2), fighter('ember', 2), fighter('frost', 1), fighter('sky', 1)]),
  arrange([fighter('ember', 2), fighter('stone', 1), fighter('sky', 2)]),
  arrange([fighter('stone', 2), fighter('ember', 1), fighter('ember', 1), fighter('frost', 2), fighter('sky', 1)]),
  arrange([fighter('ember', 2), fighter('ember', 2), fighter('frost', 1)]),
  arrange([fighter('stone', 1), fighter('stone', 1), fighter('sky', 2), fighter('frost', 2)]),
  arrange([fighter('ember', 1), fighter('stone', 2), fighter('frost', 1), fighter('frost', 1), fighter('sky', 2)])
]

export function bossReport(boss: BossId, level: number, seeds = 4): Tally {
  const t = tally()
  ROUND5_LINES.forEach((line, i) => {
    for (let s = 0; s < seeds; s++) {
      add(t, {
        seed: hashSeed('boss', boss, i, s), round: 5,
        player: side(line),
        enemy: side([{ kind: 'boss', boss, level }])
      })
    }
  })
  return t
}

export const median = (xs: number[]): number => {
  const s = xs.slice().sort((a, b) => a - b)
  return s.length ? s[Math.floor(s.length / 2)]! : 0
}
export const quantile = (xs: number[], q: number): number => {
  const s = xs.slice().sort((a, b) => a - b)
  return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))]! : 0
}
