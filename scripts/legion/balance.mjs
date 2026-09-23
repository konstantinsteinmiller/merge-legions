/**
 * Merge Legions — battle balance report.
 *
 *   node --import ./scripts/art/ts-resolve.mjs scripts/legion/balance.mjs [--quick]
 *
 * Runs the seeded measurements from `tests/legion/battle/harness.ts` (the same
 * code the Vitest balance suite asserts on) at full sample size and prints the
 * tables the numbers in stats.ts / traits.ts / relics.ts / enemies.ts were
 * tuned against: family win rate vs the field, merge value, trait value, relic
 * swing, fight length per rank, boss round 5, and sim throughput.
 *
 * Deterministic: the same code gives the same table on every run.
 */
import { FAMILY_ORDER } from '../../src/game/legion/families.ts'
import { ALL_BOSSES, bossLevelForRound } from '../../src/game/legion/enemies.ts'
import { BATTLE_RELICS } from '../../src/game/legion/relics.ts'
import { simulateBattle } from '../../src/game/legion/battle.ts'
import { maxRank } from '../../src/game/legion/families.ts'
import { unitPower } from '../../src/game/legion/stats.ts'
import {
  fieldReport, mergeReport, traitReport, trait4Report, relicReport, relicPowerReport, relicMirror,
  durationReport, bossReport, rate, median, quantile, side, randomLine
} from '../../tests/legion/battle/harness.ts'
import { createRng } from '../../src/game/legion/rng.ts'

const quick = process.argv.includes('--quick')
const N = quick ? 0.25 : 1
const pct = (x) => `${(x * 100).toFixed(0).padStart(3)}%`
const num = (x, d = 1) => x.toFixed(d)
const t0 = performance.now()

console.log('\n── Family vs the field (equal-budget random lines, no traits) ──')
const field = fieldReport(Math.round(2400 * N))
console.log('family   win%   n     avg s')
for (const r of field.rows) console.log(`${r.family.padEnd(8)} ${pct(r.rate)}  ${String(r.n).padStart(4)}  ${num(r.avgDur)}`)
const fd = field.durations
console.log(`all fights: median ${num(median(fd))} s · p10 ${num(quantile(fd, 0.1))} · p90 ${num(quantile(fd, 0.9))}`)

console.log('\n── Fight length, 5v5 all rank r (seconds) ──')
for (let r = 1; r <= 5; r++) {
  const d = durationReport(r, Math.round(120 * N))
  console.log(`rank ${r}: median ${num(median(d))} · p10 ${num(quantile(d, 0.1))} · p90 ${num(quantile(d, 0.9))}`)
}

console.log('\n── Merge: rank r+1 vs 2× rank r, same family (win% of the merged unit · its HP left) ──')
console.log('family   ' + [1, 2, 3, 4].map((r) => `r${r + 1}v2×r${r}`.padEnd(14)).join(''))
for (const f of FAMILY_ORDER) {
  let row = f.padEnd(9)
  for (let r = 1; r <= 4; r++) {
    if (r + 1 > maxRank(f)) { row += '-'.padEnd(14); continue }
    const t = mergeReport(f, r, Math.round(20 * N) || 4)
    row += `${pct(rate(t))} ${num(t.wins ? t.hpWin / t.wins : 0, 2)}`.padEnd(14)
  }
  console.log(row)
}

console.log('\n── Traits: pair (2-trait) vs the pair split · four (4-trait) vs an equal-budget diverse line ──')
for (const f of FAMILY_ORDER) {
  const t = traitReport(f, Math.round(120 * N))
  const t4 = trait4Report(f, Math.round(60 * N))
  console.log(`${f.padEnd(8)} pair ${pct(rate(t))} · four ${pct(rate(t4))}  (n ${t.n} / ${t4.n})`)
}

// The sim is deterministic enough that any consistent edge flips every close
// matchup — so a relic's swing is read against what a flat power bonus swings.
console.log('\n── Yardstick: the swing of a flat +x% power on the same matchups ──')
const baseline = relicReport('heal', Math.round(360 * N)).without
for (const p of [1.03, 1.05, 1.1]) {
  const t = relicPowerReport(p, Math.round(360 * N))
  console.log(`+${Math.round((p - 1) * 100)}% power: swing ${((rate(t) - rate(baseline)) * 100).toFixed(1)}%`)
}

console.log('\n── Relics: win% with vs without on equal-budget random matchups · vs exact mirror ──')
for (const id of BATTLE_RELICS) {
  const r = relicReport(id, Math.round(360 * N))
  const m = relicMirror(id, Math.round(120 * N))
  const swing = rate(r.withRelic) - rate(r.without)
  console.log(`${id.padEnd(17)} with ${pct(rate(r.withRelic))} · without ${pct(rate(r.without))} · swing ${(swing * 100).toFixed(1).padStart(5)}% · mirror ${pct(rate(m))}`)
}

console.log(`\n── Boss round 5 (level ${bossLevelForRound(5)}) vs 6 reasonable rank-1/2 lines ──`)
for (const b of ALL_BOSSES) {
  const t = bossReport(b, bossLevelForRound(5), quick ? 2 : 4)
  console.log(`${b.padEnd(14)} player win ${pct(rate(t))} · avg ${num(t.dur / t.n)} s · player HP left ${num(t.wins ? t.hpWin / t.wins : 0, 2)}`)
}

console.log('\n── unitPower by rank ──')
for (const f of FAMILY_ORDER) {
  const ps = []
  for (let r = 1; r <= maxRank(f); r++) ps.push(unitPower({ family: f, rank: r }).toFixed(0))
  console.log(`${f.padEnd(8)} ${ps.join(' → ')}`)
}

console.log('\n── Throughput: 200 × simulateBattle, 5v5 rank-4 lines ──')
const rng = createRng(7)
const inits = []
for (let i = 0; i < 200; i++) {
  inits.push({ seed: i, round: 9, player: side(randomLine(rng, [4, 4, 4, 4, 4])), enemy: side(randomLine(rng, [4, 4, 4, 4, 4])) })
}
simulateBattle(inits[0]) // warm-up
const p0 = performance.now()
for (const init of inits) simulateBattle(init)
console.log(`${(performance.now() - p0).toFixed(0)} ms`)
console.log(`\n(report took ${((performance.now() - t0) / 1000).toFixed(1)} s)`)

