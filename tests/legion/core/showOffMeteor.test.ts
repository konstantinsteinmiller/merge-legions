import { describe, expect, it } from 'vitest'
import { battleInitFor, buy, newRun, SHOW_OFF_METEOR_HP, SHOW_OFF_HP_SCALE } from '@/game/legion/run'
import { resolveBotOpponent } from '@/game/legion/opponents'
import { createBattle, simulateBattle } from '@/game/legion/battle'
import { RELIC_NUMBERS } from '@/game/legion/relics'
import { BATTLE_HZ } from '@/game/legion/constants'
import { STARTER_FAMILIES } from '@/game/legion/families'
import { defaultProfile } from '@/game/legion/profile'
import type { BattleInit, RunState } from '@/game/legion/types'

/**
 * The show-off prologue (owner, 2026-12-16; idea 2 of the 0.6.1 analysis, 2026-12-21: a legion of
 * a Mote + two lent Stones vs six walkers out of the rift).
 *  - never tapped, the meteor never fires and the legion wins with 1–5 % HP — always, within 8 sim s;
 *  - tapped when the coach's hand taps it (the meteor's ready second): a ~35 % win within 6 sim s
 *    (owner, 2026-12-17: max 10 s on screen); later taps still win, nearer the knife edge.
 */
const SEEDS = Array.from({ length: 40 }, (_, i) => 1000 + i * 7919)
const ctx = { families: [...STARTER_FAMILIES], relicPool: [] }

const prologueInit = (seed: number, merged = false): BattleInit => {
  let run = newRun({ runIndex: 1, seed, runId: `r${seed}`, ctx })
  // #16: the normal prologue merges its free card first (the line holds a rank-2 Mote)
  if (merged) { const r = buy(run, 0); if (!r.ok) throw new Error('prologue buy failed'); run = r.state }
  const opp = resolveBotOpponent(run, defaultProfile())
  const battle: RunState = { ...run, phase: 'battle', opponent: opp }
  return battleInitFor(battle)!
}

/** Play the live battle and tap the meteor at sim second `t` (as the arena does). */
const playTapAt = (init: BattleInit, t: number) => {
  const b = createBattle(init)
  let cast = false
  while (!b.over) {
    if (!cast && b.t >= t && b.meteor.ready) cast = b.castMeteor()
    b.step(1 / BATTLE_HZ)
    b.drainEvents()
  }
  return { result: b.result!, cast, inputs: b.inputs.slice() }
}

describe('show-off prologue meteor', () => {
  it('without the tap: a knife-edge win (1–5 % HP), and the meteor never auto-casts', () => {
    for (const seed of SEEDS) {
      const init = prologueInit(seed)
      expect(init.player.meteorAim).toBe(SHOW_OFF_METEOR_HP)
      const b = createBattle(init)
      let relicCast = false
      while (!b.over) {
        b.step(1 / BATTLE_HZ)
        for (const e of b.drainEvents()) if (e.type === 'relic') relicCast = true
      }
      expect(relicCast).toBe(false)
      expect(b.result!.outcome).toBe('win')
      expect(b.result!.hpFrac.player).toBeGreaterThanOrEqual(0.01)
      expect(b.result!.hpFrac.player).toBeLessThanOrEqual(0.05)
    }
  })

  it('tapped early, mid or late: a win with about 35 % HP left, and a replay reproduces it', () => {
    const misses: number[] = []
    for (const seed of SEEDS) {
      const init = prologueInit(seed)
      const free = simulateBattle(init)
      const end = free.duration
      for (const frac of [0, 0.35, 0.7]) {
        const t = RELIC_NUMBERS.meteor.readyAt + (end - RELIC_NUMBERS.meteor.readyAt) * frac
        const { result, cast, inputs } = playTapAt(init, t)
        if (!cast) continue // the fight was already over
        expect(result.outcome).toBe('win')
        if (frac === 0) misses.push(Math.abs(result.hpFrac.player - SHOW_OFF_METEOR_HP))
        // the stored input (with its scale) replays bit-for-bit
        const again = simulateBattle(init, inputs)
        expect(again.outcome).toBe(result.outcome)
        expect(again.hpFrac.player).toBeCloseTo(result.hpFrac.player, 9)
      }
    }
    misses.sort((a, b) => a - b)
    // the coached tap (the moment it is ready) lands within ±10 points; later taps (HP already below the aim) may miss
    expect(misses[Math.floor(misses.length * 0.6)]!).toBeLessThan(0.1)
  })

  it('is short: the coached tap ends it within 6 sim seconds, the untapped horde within 8 (SHOW_OFF_HP_SCALE)', () => {
    for (const seed of SEEDS) {
      const init = prologueInit(seed)
      expect(init.player.hpScale).toBe(SHOW_OFF_HP_SCALE)
      expect(simulateBattle(init).duration).toBeLessThanOrEqual(8)
      for (const t of [1, 2.5, 4]) {
        const { result } = playTapAt(init, t)
        expect(result.outcome).toBe('win')
        expect(result.hpFrac.player).toBeGreaterThanOrEqual(0.01)
        expect(result.duration).toBeLessThanOrEqual(t <= RELIC_NUMBERS.meteor.readyAt ? 6 : 8)
      }
    }
  })

  it('normal blows: every hit is the size it is in any other fight, only the HP is lower (owner, 2026-12-18)', () => {
    const firstHits = (init: BattleInit): number[] => {
      const b = createBattle(init)
      const hits: number[] = []
      while (!b.over && hits.length < 4) {
        b.step(1 / BATTLE_HZ)
        for (const e of b.drainEvents()) if (e.type === 'hit' && e.kind === 'attack' && hits.length < 4) hits.push(e.amount + e.blocked)
      }
      return hits
    }
    for (const seed of SEEDS.slice(0, 8)) {
      const init = prologueInit(seed, true)
      const plain: BattleInit = { ...init, player: { ...init.player, hpScale: undefined } }
      const a = firstHits(init)
      expect(a.length).toBeGreaterThan(0)
      expect(a).toEqual(firstHits(plain).slice(0, a.length))
    }
  })

  it('#16 merged line (rank-2 Mote): the same guarantees — knife-edge untapped, ~35 % tapped, short', () => {
    const misses: number[] = []
    for (const seed of SEEDS) {
      const init = prologueInit(seed, true)
      expect(init.player.units[0]).toMatchObject({ family: 'ember', rank: 2 })
      expect(init.player.units.filter(Boolean)).toHaveLength(3)
      const free = simulateBattle(init)
      expect(free.outcome).toBe('win')
      expect(free.hpFrac.player).toBeGreaterThanOrEqual(0.01)
      expect(free.hpFrac.player).toBeLessThanOrEqual(0.05)
      expect(free.duration).toBeLessThanOrEqual(8)
      for (const t of [RELIC_NUMBERS.meteor.readyAt, 2.5]) {
        const { result, cast } = playTapAt(init, t)
        if (!cast) continue
        expect(result.outcome).toBe('win')
        expect(result.hpFrac.player).toBeGreaterThanOrEqual(0.01)
        expect(result.duration).toBeLessThanOrEqual(t <= RELIC_NUMBERS.meteor.readyAt ? 6 : 8)
        if (t <= RELIC_NUMBERS.meteor.readyAt) misses.push(Math.abs(result.hpFrac.player - SHOW_OFF_METEOR_HP))
      }
    }
    misses.sort((a, b) => a - b)
    expect(misses[Math.floor(misses.length * 0.6)]!).toBeLessThan(0.1)
  })
})
