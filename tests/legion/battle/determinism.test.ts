// @vitest-environment node
/**
 * The battle sim's hard guarantees: bit-identical replay (the ghost Worker and
 * reload-mid-battle depend on it), the meteor input round-trip, finite numbers
 * everywhere, bounded length, stable entity identity for the renderer, and no
 * side bias.
 */
import { describe, expect, it } from 'vitest'
import type { BattleEvent, BattleUnitSpec, RelicId } from '@/game/legion/types'
import { BATTLE_MAX_SECS } from '@/game/legion/constants'
import { createBattle, simulateBattle, MAX_STEPS, MAX_STEPS_PER_CALL, type Battle, type BattleInit } from '@/game/legion/battle'
import { createRng, hashSeed } from '@/game/legion/rng'
import { ALL_BOSSES, ALL_WALKERS } from '@/game/legion/enemies'
import { BATTLE_RELICS } from '@/game/legion/relics'
import { arrange, fighter, randomLine, RANK_SETS, side } from './harness'

const LINE_A = arrange([fighter('stone', 2), fighter('ember', 2), fighter('frost', 2), fighter('sky', 1), fighter('void', 2)])
const LINE_B = arrange([fighter('wild', 2), fighter('ember', 1), fighter('curio', 2), fighter('tide', 2), fighter('sky', 2)])

const initOf = (seed: number, pRelics: RelicId[] = ['meteor', 'warcry'], eRelics: RelicId[] = ['meteor', 'heal']): BattleInit => ({
  seed, round: 7, player: side(LINE_A, pRelics), enemy: side(LINE_B, eRelics)
})

/** Drive a live battle frame by frame; `onStep` may tap the meteor. */
const runLive = (b: Battle, dts: number[], onFrame?: (b: Battle, frame: number) => void): BattleEvent[] => {
  const events = b.drainEvents()
  let i = 0
  while (!b.over && i < 100000) {
    onFrame?.(b, i)
    b.step(dts[i % dts.length]!)
    events.push(...b.drainEvents())
    i++
  }
  return events
}

const json = (v: unknown): string => JSON.stringify(v)

describe('battle determinism', () => {
  it('same init → identical result and event stream, whatever the frame pacing', () => {
    const a = createBattle(initOf(11))
    const ea = runLive(a, [1 / 30])
    const b = createBattle(initOf(11))
    // Ragged frames: tiny, big, and one far over the per-call cap.
    const eb = runLive(b, [0.016, 0.05, 0.001, 0.2, 1 / 60, 0.033])
    expect(a.result).not.toBeNull()
    expect(json(b.result)).toBe(json(a.result))
    expect(json(eb)).toBe(json(ea))
    expect(b.stepIndex).toBe(a.stepIndex)
  })

  it('simulateBattle (no events) returns exactly the live result', () => {
    for (const seed of [1, 2, 3]) {
      const live = createBattle(initOf(seed))
      runLive(live, [1 / 30])
      expect(json(simulateBattle(initOf(seed)))).toBe(json(live.result))
    }
  })

  it('a different seed can change the fight', () => {
    const results = new Set<string>()
    for (let seed = 1; seed <= 8; seed++) results.add(json(simulateBattle(initOf(seed))))
    expect(results.size).toBeGreaterThan(1)
  })

  it('replays a mid-fight meteor tap bit for bit', () => {
    const live = createBattle(initOf(5))
    let tapped = false
    const liveEvents = runLive(live, [1 / 30], (b) => {
      if (!tapped && b.stepIndex >= 75) {
        expect(b.meteor.ready).toBe(true)
        expect(b.castMeteor()).toBe(true)
        expect(b.castMeteor()).toBe(false) // one salvo per battle
        expect(b.meteor.cast).toBe(true)
        tapped = true
      }
    })
    expect(live.inputs).toEqual([{ step: 75, action: 'meteor' }])

    const replay = createBattle(initOf(5), live.inputs)
    expect(replay.meteor.ready).toBe(false) // the recorded tap decides — no second cast in a replay
    const replayEvents = runLive(replay, [0.02, 0.05])
    expect(json(replay.result)).toBe(json(live.result))
    expect(json(replayEvents)).toBe(json(liveEvents))
    expect(json(simulateBattle(initOf(5), live.inputs))).toBe(json(live.result))

    // Without the tap the salvo auto-casts at 6 s instead — a different fight.
    const auto = createBattle(initOf(5))
    const autoEvents = runLive(auto, [1 / 30])
    expect(json(autoEvents)).not.toBe(json(liveEvents))
  })

  it('meteor: not before it charges, not without the relic, auto-casts at 6 s', () => {
    const noRelic = createBattle(initOf(2, []))
    noRelic.step(3)
    expect(noRelic.meteor.owned).toBe(false)
    expect(noRelic.castMeteor()).toBe(false)

    const early = createBattle(initOf(2))
    expect(early.meteor.owned).toBe(true)
    expect(early.meteor.ready).toBe(false)
    expect(early.castMeteor()).toBe(false)
    expect(early.inputs.length).toBe(0)

    const auto = createBattle(initOf(2))
    const events = runLive(auto, [1 / 30])
    const playerCast = events.findIndex((e) => e.type === 'relic' && e.relic === 'meteor' && e.side === 'player')
    expect(playerCast).toBeGreaterThan(-1)
    // Find the step of the cast by replaying step by step.
    const probe = createBattle(initOf(2))
    probe.drainEvents()
    let castStep = -1
    let enemyStep = -1
    while (!probe.over && (castStep < 0 || enemyStep < 0)) {
      const k = probe.stepIndex
      probe.step(1 / 30)
      for (const e of probe.drainEvents()) {
        if (e.type === 'relic' && e.relic === 'meteor') {
          if (e.side === 'player') castStep = k
          else enemyStep = k
        }
      }
    }
    expect(castStep).toBe(180) // 6 s × 30 Hz
    expect(enemyStep).toBeGreaterThanOrEqual(90)
    expect(enemyStep).toBeLessThanOrEqual(150)
    expect(auto.meteor.cast).toBe(true)
  })

  it('a forged early input in a replay is ignored exactly like a live tap would be', () => {
    const forged = simulateBattle(initOf(8), [{ step: 3, action: 'meteor' }])
    const autoOnly = simulateBattle(initOf(8))
    expect(json(forged)).toBe(json(autoOnly))
  })
})

describe('battle invariants', () => {
  const finiteDeep = (v: unknown, path: string, bad: string[]): void => {
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) bad.push(`${path}=${v}`)
    } else if (Array.isArray(v)) v.forEach((x, i) => finiteDeep(x, `${path}[${i}]`, bad))
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        // Internal back-references (side state / targets) are checked through their own entries.
        if (k === 'ss' || k === 'target' || k === 'swing' || k === 'parent' || k === 'burnSrc' || k === 'poisonSrc' || k === 'special' || k === 'ab') continue
        finiteDeep(x, `${path}.${k}`, bad)
      }
    }
  }

  const varietyInits = (): BattleInit[] => {
    const rng = createRng(hashSeed('variety'))
    const out: BattleInit[] = []
    for (let i = 0; i < 48; i++) {
      const ranks = RANK_SETS[i % RANK_SETS.length]!
      const pr = rng.shuffle(BATTLE_RELICS.slice()).slice(0, 3)
      const er = rng.shuffle(BATTLE_RELICS.slice()).slice(0, i % 4)
      let enemy: BattleUnitSpec[]
      if (i % 6 === 0) enemy = [{ kind: 'boss', boss: ALL_BOSSES[(i / 6) % ALL_BOSSES.length]!, level: 1 + (i % 3) }, { kind: 'walker', walker: 'slime', level: 1 }]
      else if (i % 6 === 1) enemy = ALL_WALKERS.slice(1).map((w) => ({ kind: 'walker', walker: w, level: 1 + (i % 4) * 0.5 }))
      else if (i % 6 === 2) {
        // Mono-family lines: every 4-trait gets exercised.
        const fam = (['ember', 'frost', 'stone', 'sky', 'void', 'curio', 'tide', 'wild'] as const)[(i / 6) % 8 | 0]!
        enemy = arrange([fighter(fam, 2), fighter(fam, 2), fighter(fam, 1), fighter(fam, 1), fighter('stone', 2)])
      } else enemy = randomLine(rng, ranks)
      const player = i % 5 === 0
        ? arrange([fighter('wild', 2), fighter('wild', 2), fighter('wild', 1), fighter('wild', 1), fighter('tide', 2)])
        : randomLine(rng, ranks)
      out.push({ seed: i, round: 1 + (i % 15), player: side(player, pr), enemy: side(enemy, er, i % 7 === 0 ? 1.7 : undefined) })
    }
    return out
  }

  it('never produces NaN / Infinity in entities, projectiles, events or results', () => {
    for (const init of varietyInits()) {
      const b = createBattle(init)
      const bad: string[] = []
      finiteDeep(b.drainEvents(), 'events', bad)
      let frame = 0
      while (!b.over) {
        b.step(1 / 30)
        if (frame++ % 5 === 0) {
          finiteDeep(b.entities, 'entities', bad)
          finiteDeep(b.projectiles, 'projectiles', bad)
        }
        finiteDeep(b.drainEvents(), 'events', bad)
        if (bad.length) break
      }
      finiteDeep(b.result, 'result', bad)
      expect(bad, `seed ${init.seed}: ${bad.slice(0, 5).join(', ')}`).toEqual([])
      for (const e of b.entities) {
        expect(e.hp).toBeGreaterThanOrEqual(0)
        expect(e.hp).toBeLessThanOrEqual(e.maxHp + 1e-6)
        expect(e.x).toBeGreaterThanOrEqual(0)
        expect(e.x).toBeLessThanOrEqual(100)
        expect(e.y).toBeGreaterThanOrEqual(0)
        expect(e.y).toBeLessThanOrEqual(100)
        expect(e.lunge).toBeGreaterThanOrEqual(0)
        expect(e.lunge).toBeLessThanOrEqual(1)
      }
    }
  })

  it('every battle ends by BATTLE_MAX_SECS with a fully filled result', () => {
    for (const init of varietyInits()) {
      const r = simulateBattle(init)
      expect(r.duration).toBeLessThanOrEqual(BATTLE_MAX_SECS)
      expect(r.steps).toBeLessThanOrEqual(MAX_STEPS)
      expect(['win', 'loss', 'draw']).toContain(r.outcome)
      for (const s of ['player', 'enemy'] as const) {
        expect(r.hpFrac[s]).toBeGreaterThanOrEqual(0)
        expect(r.hpFrac[s]).toBeLessThanOrEqual(1)
        expect(r.damageDealt[s]).toBeGreaterThanOrEqual(0)
        expect(r.healed[s]).toBeGreaterThanOrEqual(0)
        expect(r.shieldAbsorbed[s]).toBeGreaterThanOrEqual(0)
        expect(Array.isArray(r.traits[s])).toBe(true)
      }
      expect(r.mvp.player === null || r.mvp.player.damage > 0).toBe(true)
    }
  })

  it('keeps entity identity for the whole battle; summons are appended, the dead stay', () => {
    const b = createBattle({ seed: 4, round: 6, player: side(LINE_A, ['legionCall']), enemy: side([{ kind: 'boss', boss: 'slime-tower', level: 1 }]) })
    const first = b.entities.slice()
    const ids = first.map((e) => e.id)
    runLive(b, [1 / 30])
    expect(b.entities.length).toBeGreaterThan(first.length) // legion call + slime births
    first.forEach((e, i) => expect(b.entities[i]).toBe(e))
    const all = b.entities.map((e) => e.id)
    expect(new Set(all).size).toBe(all.length)
    expect(all.slice(0, ids.length)).toEqual(ids)
    for (let i = 1; i < all.length; i++) expect(all[i]!).toBeGreaterThan(all[i - 1]!)
    expect(b.entities.some((e) => !e.alive)).toBe(true)
    expect(b.entities.filter((e) => e.summoned).every((e) => e.slot === -1)).toBe(true)
  })

  it('runs at most MAX_STEPS_PER_CALL steps per step() call', () => {
    const b = createBattle(initOf(1))
    b.step(10)
    expect(b.stepIndex).toBe(MAX_STEPS_PER_CALL)
    b.step(0)
    b.step(Number.NaN)
    b.step(-1)
    expect(b.stepIndex).toBe(MAX_STEPS_PER_CALL)
    expect(b.t).toBeCloseTo(MAX_STEPS_PER_CALL / 30, 10)
  })

  it('an empty side loses at once; two empty sides draw', () => {
    expect(simulateBattle({ seed: 1, round: 1, player: side([]), enemy: side([]) })).toMatchObject({ outcome: 'draw', steps: 0 })
    expect(simulateBattle({ seed: 1, round: 1, player: side([]), enemy: side(LINE_B) }).outcome).toBe('loss')
    expect(simulateBattle({ seed: 1, round: 1, player: side(LINE_A), enemy: side([]) }).outcome).toBe('win')
    // Null slots are empty slots.
    const holes = simulateBattle({ seed: 1, round: 1, player: { units: [null, fighter('ember', 3), null], relics: [] }, enemy: side([fighter('ember', 1)]) })
    expect(holes.outcome).toBe('win')
  })

  it('hard stop at BATTLE_MAX_SECS: higher HP fraction wins, an exact tie draws', () => {
    const endWith = (pFrac: number, eFrac: number): string => {
      const b = createBattle({ seed: 3, round: 2, player: side([fighter('stone', 3)]), enemy: side([fighter('stone', 3)]) })
      while (!b.over) {
        // Pin both sides' HP and hold everyone frozen, so the bell decides.
        for (const e of b.entities) {
          e.hp = e.maxHp * (e.side === 'player' ? pFrac : eFrac)
          e.shield = 0
          e.status.frozen = 1
        }
        b.step(1 / 30)
      }
      expect(b.result!.duration).toBe(BATTLE_MAX_SECS)
      expect(b.result!.suddenDeath).toBe(true)
      return b.result!.outcome
    }
    expect(endWith(0.6, 0.5)).toBe('win')
    expect(endWith(0.4, 0.5)).toBe('loss')
    expect(endWith(0.5, 0.5)).toBe('draw')
  })

  it('has no side bias: exact mirrors split evenly across seeds', () => {
    const rng = createRng(hashSeed('mirror-bias'))
    let wins = 0
    let losses = 0
    for (let m = 0; m < 240; m++) {
      const line = randomLine(rng, RANK_SETS[m % RANK_SETS.length]!)
      const r = simulateBattle({ seed: m, round: 6, player: side(line), enemy: side(line) })
      if (r.outcome === 'win') wins++
      else if (r.outcome === 'loss') losses++
    }
    const share = wins / Math.max(1, wins + losses)
    expect(share).toBeGreaterThan(0.4)
    expect(share).toBeLessThan(0.6)
  })
})
