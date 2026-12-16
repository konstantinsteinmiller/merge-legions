import { describe, expect, it } from 'vitest'
import { battleInitFor, newRun, SHOW_OFF_METEOR_HP } from '@/game/legion/run'
import { resolveBotOpponent } from '@/game/legion/opponents'
import { createBattle, simulateBattle } from '@/game/legion/battle'
import { RELIC_NUMBERS } from '@/game/legion/relics'
import { BATTLE_HZ } from '@/game/legion/constants'
import { STARTER_FAMILIES } from '@/game/legion/families'
import { defaultProfile } from '@/game/legion/profile'
import type { BattleInit, RunState } from '@/game/legion/types'

/**
 * The show-off prologue (owner, 2026-12-16): one T1 Mote vs two T1 walkers.
 *  - never tapped, the meteor never fires and the Mote wins with 1–5 % HP — always;
 *  - tapped, whenever in the window, the aimed salvo makes it a ~35 % win.
 */
const SEEDS = Array.from({ length: 40 }, (_, i) => 1000 + i * 7919)
const ctx = { families: [...STARTER_FAMILIES], relicPool: [] }

const prologueInit = (seed: number): BattleInit => {
  const run = newRun({ runIndex: 1, seed, runId: `r${seed}`, ctx })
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
        misses.push(Math.abs(result.hpFrac.player - SHOW_OFF_METEOR_HP))
        // the stored input (with its scale) replays bit-for-bit
        const again = simulateBattle(init, inputs)
        expect(again.outcome).toBe(result.outcome)
        expect(again.hpFrac.player).toBeCloseTo(result.hpFrac.player, 9)
      }
    }
    misses.sort((a, b) => a - b)
    // early and mid taps land within ±10 points; only a very late tap (HP already below the aim) may miss
    expect(misses[Math.floor(misses.length * 0.6)]!).toBeLessThan(0.1)
  })
})
