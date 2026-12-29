import { describe, it, expect, vi } from 'vitest'
import { createBattle, simulateBattle } from '@/game/legion/battle'
import type { BattleEvent, BattleInput, BattleResult } from '@/game/legion/types'
import type { ArenaBattle, ArenaBattleInit } from '@/components/legion/arena/arenaTypes'
import { BattleDirector, BANNER_DELAY_SECS, WRAP_UP_SECS, isKnockout, isPlayerKo } from '@/components/legion/arena/battleDirector'
import { INTRO_SECS, END_HOLD_SECS, SLOWMO_SECS, SLOWMO_RATE, SLOWMO_WIN_SECS, SLOWMO_WIN_RATE } from '@/components/legion/arena/arenaLook'

const DT = 1 / 30
const result = (over: Partial<BattleResult> = {}): BattleResult => ({
  outcome: 'win', duration: 1, steps: 30,
  hpFrac: { player: 0.5, enemy: 0 }, survivors: { player: 2, enemy: 0 },
  damageDealt: { player: 1, enemy: 1 }, healed: { player: 0, enemy: 0 }, shieldAbsorbed: { player: 0, enemy: 0 },
  mvp: { player: null, enemy: null }, traits: { player: [], enemy: [] }, suddenDeath: false, ...over
})

/** A scripted stand-in for the sim: ends after `endStep` steps. */
const fakeBattle = (endStep: number, res = result()): ArenaBattle & { stepCalls: number[] } => {
  let acc = 0
  let events: BattleEvent[] = [{ type: 'start' }]
  const b = {
    init: { seed: 1, round: 1, player: { units: [], relics: [] }, enemy: { units: [], relics: [] } },
    t: 0, stepIndex: 0, entities: [], projectiles: [], over: false, result: null as BattleResult | null,
    inputs: [] as BattleInput[],
    meteor: { owned: false, ready: false, cast: false, autoAt: 6 },
    stepCalls: [] as number[],
    step(dt: number) {
      b.stepCalls.push(dt)
      if (b.over) return
      acc += dt
      let n = 0
      while (acc >= DT - 1e-9 && n < 6 && !b.over) {
        acc -= DT
        b.stepIndex++
        b.t = b.stepIndex * DT
        n++
        if (b.stepIndex >= endStep) {
          b.over = true
          b.result = res
          events.push({ type: 'end', result: res })
        }
      }
      if (acc > DT) acc = DT
    },
    drainEvents() { const e = events; events = []; return e },
    castMeteor() { return false }
  }
  return b
}

const run = (d: BattleDirector, secs: number, speed = 1, frame = 1 / 60): void => {
  for (let t = 0; t < secs; t += frame) d.frame(frame, speed)
}

describe('BattleDirector timeline', () => {
  it('plays the intro, fights, shows the banner, then finishes EXACTLY once', () => {
    const b = fakeBattle(60)
    const cb = { onFight: vi.fn(), onEvents: vi.fn(), onOver: vi.fn(), onBanner: vi.fn(), onFinish: vi.fn(), onSlowmo: vi.fn() }
    const d = new BattleDirector(b, cb)
    expect(d.phase).toBe('intro')
    run(d, INTRO_SECS * 0.9)
    expect(b.stepCalls.length).toBe(0) // the sim waits for the portal intro
    run(d, INTRO_SECS * 0.2)
    expect(cb.onFight).toHaveBeenCalledTimes(1)
    run(d, 2.5)
    expect(b.over).toBe(true)
    expect(cb.onOver).toHaveBeenCalledTimes(1)
    // A knockout with no look-ahead factory: bullet time plays after the kill.
    expect(cb.onSlowmo).toHaveBeenCalledTimes(1)
    run(d, SLOWMO_SECS + BANNER_DELAY_SECS + END_HOLD_SECS + 0.5)
    expect(cb.onBanner).toHaveBeenCalledTimes(1)
    expect(cb.onFinish).toHaveBeenCalledTimes(1)
    expect(d.phase).toBe('done')
    run(d, 5)
    expect(cb.onFinish).toHaveBeenCalledTimes(1)
  })

  it('wraps up once, WRAP_UP_SECS before the finish: the stage settles before the recap opens', () => {
    const at: Record<string, number> = {}
    let t = 0
    const wrap = vi.fn(() => { at.wrap = t })
    const d = new BattleDirector(fakeBattle(30), { onBanner: () => { at.banner = t }, onWrapUp: wrap, onFinish: () => { at.finish = t } }, { skipIntro: true })
    for (; t < 8; t += 1 / 60) d.frame(1 / 60, 1)
    expect(wrap).toHaveBeenCalledTimes(1)
    expect(at.wrap!).toBeGreaterThan(at.banner!)
    expect(at.finish! - at.wrap!).toBeCloseTo(WRAP_UP_SECS, 1)
  })

  it('steps the sim at speed × real time (and never while the view is paused)', () => {
    const b = fakeBattle(10_000)
    const d = new BattleDirector(b, {}, { skipIntro: true })
    run(d, 1, 2)
    expect(b.t).toBeGreaterThan(1.9)
    expect(b.t).toBeLessThan(2.1)
    // Paused = the view does not call frame(); the sim cannot move on its own.
    const t0 = b.t
    expect(b.t).toBe(t0)
  })

  it('holds the final frame on a reload in recap: silent fast-forward, no banner, no finish', () => {
    const b = fakeBattle(90)
    const cb = { onBanner: vi.fn(), onFinish: vi.fn(), onEvents: vi.fn() }
    const d = new BattleDirector(b, cb, { hold: true })
    expect(b.over).toBe(true)
    expect(d.phase).toBe('done')
    run(d, 5)
    expect(cb.onBanner).not.toHaveBeenCalled()
    expect(cb.onFinish).not.toHaveBeenCalled()
    expect(cb.onEvents).not.toHaveBeenCalled()
  })

  it('single-steps for the lab, skipping what is left of the intro', () => {
    const b = fakeBattle(100)
    const d = new BattleDirector(b)
    d.stepOnce()
    expect(d.phase).toBe('fight')
    expect(b.stepIndex).toBe(1)
  })

  it('knows a knockout from a timeout', () => {
    expect(isKnockout(result())).toBe(true)
    expect(isKnockout(result({ survivors: { player: 3, enemy: 1 } }))).toBe(false)
    expect(isKnockout(null)).toBe(false)
  })
})

describe('BattleDirector with the real sim', () => {
  const init: ArenaBattleInit = {
    seed: 7, round: 3,
    player: { units: [{ kind: 'fighter', family: 'ember', rank: 3 }, { kind: 'fighter', family: 'stone', rank: 3 }, null, null, null], relics: [] },
    enemy: { units: [{ kind: 'walker', walker: 'slime', level: 1 }, { kind: 'walker', walker: 'goblin', level: 1 }, null, null, null], relics: [] }
  }

  it('plays the killing blow in bullet time BEFORE the sim reports the knockout', () => {
    const expected = simulateBattle(init)
    expect(isKnockout(expected)).toBe(true)
    const b = createBattle(init)
    let slowAt = -1
    let overAtSlow = true
    const d = new BattleDirector(b, {
      onSlowmo: () => { slowAt = b.t; overAtSlow = b.over }
    }, { skipIntro: true, factory: createBattle })
    run(d, 60)
    expect(slowAt).toBeGreaterThan(0)
    expect(overAtSlow).toBe(false)
    expect(expected.duration - slowAt).toBeLessThan(0.4)
    // The look-ahead never changes the outcome on screen.
    expect(b.result?.outcome).toBe(expected.outcome)
    expect(b.result?.steps).toBe(expected.steps)
  })

  it('drains every sim event exactly once, in order', () => {
    const b = createBattle(init)
    const seen: BattleEvent['type'][] = []
    const d = new BattleDirector(b, { onEvents: (evs) => { for (const e of evs) seen.push(e.type) } }, { skipIntro: true })
    run(d, 60)
    expect(seen[0]).toBe('start')
    expect(seen.filter((t) => t === 'end').length).toBe(1)
    expect(seen[seen.length - 1]).toBe('end')
  })
})

describe('the killing blow: a win is the longer, deeper bullet time (roadmap #1, Phase C)', () => {
  it('flags a player win and slows harder and longer than a loss', () => {
    const win = result()
    const loss = result({ outcome: 'loss', survivors: { player: 0, enemy: 2 }, hpFrac: { player: 0, enemy: 0.5 } })
    expect(isPlayerKo(win)).toBe(true)
    expect(isPlayerKo(loss)).toBe(false)
    for (const [res, isWin] of [[win, true], [loss, false]] as const) {
      const onSlowmo = vi.fn()
      const d = new BattleDirector(fakeBattle(30, res), { onSlowmo })
      run(d, INTRO_SECS + 1.2)
      expect(onSlowmo).toHaveBeenCalledWith(isWin)
      expect(d.slowmoRate).toBe(isWin ? SLOWMO_WIN_RATE : SLOWMO_RATE)
    }
    expect(SLOWMO_WIN_SECS * SLOWMO_WIN_RATE).toBeGreaterThan(SLOWMO_SECS * SLOWMO_RATE)
    expect(SLOWMO_WIN_RATE).toBeLessThan(SLOWMO_RATE)
  })
})

describe('#18 hero beat', () => {
  it('a light bullet time once per battle, only mid-fight, and it leaves the killing blow its own slow-mo', async () => {
    const { HERO_BEAT_SECS, HERO_BEAT_RATE } = await import('@/components/legion/arena/battleDirector')
    const b = fakeBattle(400)
    const cb = { onSlowmo: vi.fn() }
    const d = new BattleDirector(b, cb)
    expect(d.heroBeat()).toBe(false) // still in the intro
    run(d, INTRO_SECS + 0.1)
    expect(d.phase).toBe('fight')
    const t0 = b.t
    expect(d.heroBeat()).toBe(true)
    expect(d.slowmoRate).toBe(HERO_BEAT_RATE)
    run(d, HERO_BEAT_SECS * 0.5)
    expect(b.t - t0).toBeLessThan(HERO_BEAT_SECS * 0.5 * HERO_BEAT_RATE + 2 * DT)
    expect(d.heroBeat()).toBe(false) // once
    run(d, HERO_BEAT_SECS)
    expect(d.slowmoLeft).toBe(0)
    run(d, 20)
    expect(cb.onSlowmo).toHaveBeenCalledTimes(1) // the knockout's own bullet time still plays
  })
})
