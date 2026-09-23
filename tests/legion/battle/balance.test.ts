// @vitest-environment node
/**
 * Balance by measurement (plan §5 battle row): seeded samples of the same
 * measurements `scripts/legion/balance.mjs` prints at full size. Each assertion
 * is a design rule, not a snapshot:
 * - a merge is always worth more than the pair it ate,
 * - a full rank-1 line always beats the FTUE's two slimes,
 * - no family dominates or drowns in the field,
 * - traits are a noticeable, never mandatory edge; relics nudge, never decide,
 * - even fights last 12–30 s at every rank,
 * - the round-5 boss floor is beatable by a sane small line,
 * - the sim is cheap enough for tuning (200 5v5 rank-4 fights < 1 s).
 */
import { describe, expect, it } from 'vitest'
import type { BattleUnitSpec } from '@/game/legion/types'
import { FAMILY_ORDER, maxRank } from '@/game/legion/families'
import { simulateBattle, type BattleInit } from '@/game/legion/battle'
import { createRng, hashSeed } from '@/game/legion/rng'
import { ALL_BOSSES, bossLevelForRound } from '@/game/legion/enemies'
import { BATTLE_RELICS } from '@/game/legion/relics'
import {
  arrange, bossReport, durationReport, fieldReport, fighter, median, mergeReport, randomLine, rate,
  relicReport, side, trait4Report, traitReport
} from './harness'

const pct = (x: number): string => `${Math.round(x * 100)}%`
const table: string[] = []

describe('battle balance', () => {
  it('rank r+1 beats 2× rank r of the same family (the pair even carries the 2-trait)', () => {
    const rows: string[] = []
    for (const f of FAMILY_ORDER) {
      const cells: string[] = []
      for (let r = 1; r <= 4; r++) {
        if (r + 1 > maxRank(f)) continue
        const t = mergeReport(f, r, 10)
        cells.push(pct(rate(t)))
        expect(rate(t), `${f} r${r + 1} vs 2×r${r}`).toBeGreaterThanOrEqual(0.6)
      }
      rows.push(`${f.padEnd(7)} ${cells.join(' ')}`)
    }
    table.push('merge r2v2×r1 … r5v2×r4', ...rows)
  })

  it('a full rank-1 line always beats 2 level-1 slimes', () => {
    const rng = createRng(hashSeed('ftue-slimes'))
    const slimes: BattleUnitSpec[] = [{ kind: 'walker', walker: 'slime', level: 1 }, { kind: 'walker', walker: 'slime', level: 1 }]
    for (let i = 0; i < 24; i++) {
      // Any five rank-1 units, duplicates allowed.
      const line = arrange(Array.from({ length: 5 }, () => fighter(FAMILY_ORDER[rng.int(FAMILY_ORDER.length)]!, 1)))
      for (const seed of [1, 2]) {
        const r = simulateBattle({ seed: hashSeed(i, seed), round: 1, player: side(line), enemy: side(slimes) })
        expect(r.outcome, JSON.stringify(line)).toBe('win')
      }
    }
    // Even a lone rank-1 of any family survives them more often than not is NOT required;
    // but the lone FTUE Phoenix (ember rank 2) must.
    expect(simulateBattle({ seed: 1, round: 1, player: side([fighter('ember', 2)]), enemy: side(slimes) }).outcome).toBe('win')
  })

  it('no family dominates the field (equal-budget random lines)', () => {
    const f = fieldReport(640)
    table.push('field win% · avg s', ...f.rows.map((r) => `${r.family.padEnd(7)} ${pct(r.rate)} · ${r.avgDur.toFixed(1)}s`))
    for (const r of f.rows) {
      expect(r.rate, r.family).toBeGreaterThan(0.4)
      expect(r.rate, r.family).toBeLessThan(0.63)
    }
  }, 60_000)

  it('2-traits are a noticeable, not mandatory edge; 4-traits a real commitment', () => {
    const rows: string[] = []
    for (const f of FAMILY_ORDER) {
      const t2 = rate(traitReport(f, 120))
      const t4 = rate(trait4Report(f, 60))
      rows.push(`${f.padEnd(7)} pair ${pct(t2)} · four ${pct(t4)}`)
      // Target +10–25 % win rate (60–75 %); the band leaves room for sample noise.
      expect(t2, `${f} 2-trait`).toBeGreaterThanOrEqual(0.55)
      expect(t2, `${f} 2-trait`).toBeLessThanOrEqual(0.82)
      expect(t4, `${f} 4-trait`).toBeGreaterThanOrEqual(0.5)
      expect(t4, `${f} 4-trait`).toBeLessThanOrEqual(0.93)
    }
    table.push('trait (vs split / vs diverse line)', ...rows)
  }, 90_000)

  it('no single relic swings an equal matchup by more than ~25 %', () => {
    const rows: string[] = []
    for (const id of BATTLE_RELICS) {
      const r = relicReport(id, 120)
      const swing = rate(r.withRelic) - rate(r.without)
      rows.push(`${id.padEnd(16)} swing ${(swing * 100).toFixed(1)}%`)
      expect(swing, id).toBeGreaterThan(0.03) // it does something
      expect(swing, id).toBeLessThanOrEqual(0.28)
    }
    table.push('relic swing (with − without)', ...rows)
  }, 90_000)

  it('even fights last 12–30 s at every rank', () => {
    const rows: string[] = []
    for (let r = 1; r <= 5; r++) {
      const d = durationReport(r, 40)
      const m = median(d)
      rows.push(`rank ${r}: median ${m.toFixed(1)}s`)
      expect(m, `rank ${r}`).toBeGreaterThanOrEqual(12)
      expect(m, `rank ${r}`).toBeLessThanOrEqual(30)
    }
    table.push('even-fight length', ...rows)
  }, 60_000)

  it('the round-5 boss floor is beatable by a sane 3–5 unit rank-1/2 line', () => {
    const level = bossLevelForRound(5)
    const rows: string[] = []
    for (const b of ALL_BOSSES) {
      const t = bossReport(b, level, 3)
      rows.push(`${b.padEnd(14)} ${pct(rate(t))} · HP left ${(t.wins ? t.hpWin / t.wins : 0).toFixed(2)}`)
      expect(rate(t), b).toBeGreaterThanOrEqual(0.9)
      // …and it is a fight, not a stroll: the line takes real damage.
      expect(t.hpWin / Math.max(1, t.wins), b).toBeLessThan(0.85)
    }
    table.push(`boss @ level ${level} vs rank-1/2 lines`, ...rows)
  }, 60_000)

  it('is cheap: 200 simulateBattle calls of 5v5 rank-4 lines finish in < 1 s', () => {
    const rng = createRng(7)
    const inits: BattleInit[] = []
    for (let i = 0; i < 200; i++) {
      inits.push({ seed: i, round: 9, player: side(randomLine(rng, [4, 4, 4, 4, 4])), enemy: side(randomLine(rng, [4, 4, 4, 4, 4])) })
    }
    simulateBattle(inits[0]!) // warm the JIT like a real session would be
    const t0 = performance.now()
    for (const init of inits) simulateBattle(init)
    const ms = performance.now() - t0
    table.push(`perf: 200 × 5v5 rank-4 = ${ms.toFixed(0)} ms`)
    expect(ms).toBeLessThan(1000)
    // The compact balance table (full-size version: scripts/legion/balance.mjs).
    console.log(`\n── battle balance ──\n${table.join('\n')}\n`)
  }, 30_000)
})
