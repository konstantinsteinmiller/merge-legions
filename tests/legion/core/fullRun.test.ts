/**
 * Whole-run simulations with the REAL battle sim + tuner: a seeded, plausible
 * player policy (`policy.ts`) plays complete runs through the pure API.
 *
 * Pins the first-run promises of GDD §8 on the player's ACTUAL lines:
 *   - rounds 1 and 2 are wins,
 *   - round 3 is a loss that costs no heart (the forgiven near miss) — or, for
 *     the other half of the A/B `r3` (`r3Variant`), a narrow win,
 *   - the round-5 boss is won on ≥ 70 % of seeds,
 * and prints a small table of run-1 outcomes for the balance log.
 *
 * Slow on purpose (dozens of tuning sims per scripted round) — hence the
 * generous timeout.
 */
import { describe, expect, it } from 'vitest'
import { playRun, type RunLog } from './policy'
import { defaultProfile } from '@/game/legion/profile'
import { WINS_TO_CROWN } from '@/game/legion/constants'
import { BANDS, r3Variant } from '@/game/legion/bots'

const SEEDS = 60
const TIMEOUT = 600_000

const seedOf = (i: number): number => 0x5eed + i * 7919
let firstRuns: RunLog[] | null = null
const runOnes = (): RunLog[] => {
  if (!firstRuns) {
    firstRuns = []
    for (let i = 0; i < SEEDS; i++) firstRuns.push(playRun({ seed: seedOf(i), profile: defaultProfile() }))
  }
  return firstRuns
}

const pct = (n: number, d: number): string => `${Math.round((100 * n) / Math.max(1, d))}%`

describe('run 1 (the scripted first run) over many seeds', () => {
  it('the show-off prologue: the lone Ember wins with some drama, inside its band', () => {
    const logs = runOnes()
    const hp = logs.map((l) => l.showOff!.winnerHp)
    for (const log of logs) expect(log.showOff).toMatchObject({ round: 1, source: 'scripted', outcome: 'win', lifeLost: false })
    const inBand = hp.filter((h) => h >= BANDS.showOff.hpBand[0] - 0.05 && h <= BANDS.showOff.hpBand[1] + 0.05).length
    expect(inBand / logs.length).toBeGreaterThanOrEqual(0.8)
    console.info('[show-off] winner hp: min', Math.min(...hp).toFixed(2), 'max', Math.max(...hp).toFixed(2), 'mean', (hp.reduce((a, b) => a + b, 0) / hp.length).toFixed(2))
  }, TIMEOUT)

  it('rounds 1 and 2 are wins, inside their bands', () => {
    const logs = runOnes()
    for (const log of logs) {
      const [r1, r2] = log.rounds
      expect(r1).toMatchObject({ round: 1, source: 'scripted', outcome: 'win' })
      expect(r2).toMatchObject({ round: 2, source: 'scripted', outcome: 'win' })
    }
    const in1 = logs.filter((l) => l.rounds[0]!.winnerHp >= BANDS.ftue1.hpBand[0] - 0.05).length
    const in2 = logs.filter((l) => l.rounds[1]!.winnerHp >= BANDS.ftue2.hpBand[0] - 0.05 && l.rounds[1]!.winnerHp <= BANDS.ftue2.hpBand[1] + 0.05).length
    expect(in1 / logs.length).toBeGreaterThanOrEqual(0.9)
    expect(in2 / logs.length).toBeGreaterThanOrEqual(0.8)
  }, TIMEOUT)

  it('round 3, A/B r3: a near-miss loss that costs no heart (forgiven), or a narrow win', () => {
    const logs = runOnes()
    const lossArm = logs.filter((_, i) => r3Variant(seedOf(i)) === 'loss')
    const winArm = logs.filter((_, i) => r3Variant(seedOf(i)) === 'win')
    // Both arms are well populated by the seed hash.
    expect(lossArm.length).toBeGreaterThanOrEqual(SEEDS * 0.3)
    expect(winArm.length).toBeGreaterThanOrEqual(SEEDS * 0.3)
    for (const log of lossArm) {
      expect(log.rounds[2]!).toMatchObject({ round: 3, source: 'scripted', outcome: 'loss', lifeLost: false, forgiven: true })
    }
    const near = lossArm.filter((l) => l.rounds[2]!.winnerHp <= BANDS.ftue3.hpBand[1] + 0.05).length
    expect(near / lossArm.length).toBeGreaterThanOrEqual(0.8)
    for (const log of winArm) expect(log.rounds[2]!).toMatchObject({ round: 3, source: 'scripted', lifeLost: false })
    const won = winArm.filter((l) => l.rounds[2]!.outcome === 'win')
    expect(won.length / winArm.length).toBeGreaterThanOrEqual(0.9)
    const narrow = won.filter((l) => l.rounds[2]!.winnerHp <= BANDS.ftue3win.hpBand[1] + 0.05).length
    expect(narrow / Math.max(1, won.length)).toBeGreaterThanOrEqual(0.8)
  }, TIMEOUT)

  it('the round-5 boss (Slime Tower) is won on ≥ 70 % of seeds', () => {
    const logs = runOnes()
    const r5 = logs.map((l) => l.rounds.find((r) => r.round === 5)!)
    for (const r of r5) expect(r).toMatchObject({ source: 'boss', boss: true, lifeLost: false })
    const won = r5.filter((r) => r.outcome === 'win').length
    expect(won / logs.length).toBeGreaterThanOrEqual(0.7)
  }, TIMEOUT)

  it('every run finishes, and the outcome table is printed', () => {
    const logs = runOnes()
    const rows = logs.map((l, i) => {
      const hearts = l.rounds.filter((r) => r.lifeLost).length
      return {
        seed: i,
        rounds: l.run.end?.rounds ?? l.rounds.length,
        wins: l.run.wins,
        crowned: l.run.end?.crowned ?? false,
        heartsLost: hearts,
        r4: l.rounds[3]?.outcome ?? '-',
        boss5: l.rounds.find((r) => r.round === 5)?.outcome ?? '-',
        boss10: l.rounds.find((r) => r.round === 10)?.outcome ?? '-',
        trophies: l.profile.trophies
      }
    })
    for (const l of logs) {
      expect(l.run.phase).toBe('ended')
      expect(l.run.end!.crowned).toBe(l.run.wins >= WINS_TO_CROWN)
    }
    const n = rows.length
    const avg = (f: (r: typeof rows[number]) => number) => (rows.reduce((s, r) => s + f(r), 0) / n).toFixed(1)
    const hist = new Map<number, number>()
    for (const r of rows) hist.set(r.wins, (hist.get(r.wins) ?? 0) + 1)
    const lines = [
      '',
      `Run 1 — ${n} seeded runs of the policy player (no ghosts)`,
      'seed | rounds | wins | crown | hearts lost | R4   | boss5 | boss10 | trophies',
      ...rows.slice(0, 20).map((r) =>
        `${String(r.seed).padStart(4)} | ${String(r.rounds).padStart(6)} | ${String(r.wins).padStart(4)} | ${r.crowned ? '  👑 ' : '     '} | ${String(r.heartsLost).padStart(11)} | ${r.r4.padEnd(4)} | ${r.boss5.padEnd(5)} | ${r.boss10.padEnd(6)} | ${r.trophies}`),
      n > 20 ? `… (${n - 20} more)` : '',
      `avg rounds ${avg((r) => r.rounds)} · avg wins ${avg((r) => r.wins)} · crowns ${pct(rows.filter((r) => r.crowned).length, n)}` +
        ` · R4 won ${pct(rows.filter((r) => r.r4 === 'win').length, n)} · boss5 won ${pct(rows.filter((r) => r.boss5 === 'win').length, n)}` +
        ` · boss10 won ${pct(rows.filter((r) => r.boss10 === 'win').length, rows.filter((r) => r.boss10 !== '-').length)}`,
      `wins histogram: ${[...hist.entries()].sort((a, b) => a[0] - b[0]).map(([w, c]) => `${w}:${c}`).join('  ')}`
    ]
    console.log(lines.join('\n'))
  }, TIMEOUT)
})

describe('a career: runs 1–6 with the profile carried over (balance log)', () => {
  it('every run ends, trophies stay sane, unlocks arrive; prints per-run outcomes', () => {
    const CAREERS = 30
    const RUNS = 6
    const perRun = Array.from({ length: RUNS }, () => ({ wins: 0, crowns: 0, rounds: 0, trophies: 0, families: 0 }))
    for (let c = 0; c < CAREERS; c++) {
      let profile = defaultProfile()
      for (let r = 0; r < RUNS; r++) {
        const log = playRun({ seed: 0xca7ee7 + c * 104729 + r * 7, profile })
        expect(log.run.phase).toBe('ended')
        expect(log.run.runIndex).toBe(r + 1)
        profile = log.profile
        expect(profile.trophies).toBeGreaterThanOrEqual(0)
        expect(profile.runsFinished).toBe(r + 1)
        const row = perRun[r]!
        row.wins += log.run.wins
        row.crowns += log.run.end!.crowned ? 1 : 0
        row.rounds += log.run.end!.rounds
        row.trophies += profile.trophies
        row.families += profile.unlockedFamilies.length
      }
      // Void always joins after the first finished run.
      expect(profile.unlockedFamilies).toContain('void')
    }
    const lines = [
      '',
      `Careers — ${CAREERS} policy players × ${RUNS} runs (profile carried; no ghosts)`,
      'run | avg wins | crowns | avg rounds | avg trophies after | avg families',
      ...perRun.map((r, i) =>
        `${String(i + 1).padStart(3)} | ${(r.wins / CAREERS).toFixed(1).padStart(8)} | ${pct(r.crowns, CAREERS).padStart(6)} | ${(r.rounds / CAREERS).toFixed(1).padStart(10)} | ${(r.trophies / CAREERS).toFixed(1).padStart(18)} | ${(r.families / CAREERS).toFixed(1)}`)
    ]
    console.log(lines.join('\n'))
  }, TIMEOUT)
})

describe('run 2 warm-up', () => {
  it('rounds 1–4 of a later run are won most of the time (gentle bots)', () => {
    let wins = 0
    let fights = 0
    const after = playRun({ seed: 99, profile: defaultProfile() }).profile
    for (let i = 0; i < 20; i++) {
      const log = playRun({ seed: 1000 + i, profile: after, maxRounds: 4 })
      expect(log.run.runIndex).toBe(2)
      for (const r of log.rounds.slice(0, 4)) { fights++; if (r.outcome === 'win') wins++ }
      expect(log.rounds[0]!.source).toBe('bot')
    }
    expect(wins / fights).toBeGreaterThanOrEqual(0.85)
  }, TIMEOUT)
})
