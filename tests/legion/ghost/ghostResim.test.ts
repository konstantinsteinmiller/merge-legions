// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { createD1, type FakeD1 } from './d1Sqlite'
import worker from '../../../worker/src/index'
import { __resetGhostCooldowns } from '../../../worker/src/ghosts'
import { resimulate } from '../../../worker/src/ghostSim'
import { createBattle, simulateBattle, type BattleInit } from '@/game/legion/battle'
import { FAMILY_ORDER, maxRank } from '@/game/legion/families'
import { BATTLE_RELICS } from '@/game/legion/relics'
import { createRng } from '@/game/legion/rng'
import { sanitizeGhost } from '@/game/legion/opponents'
import type { BattleInput, BattleSideSpec, BattleUnitSpec, OpponentInfo } from '@/game/legion/types'

/**
 * ─── The re-simulation the Garrison credit rests on ─────────────────────────
 *
 * The Worker credits a ghost's owner with the outcome IT computes, by replaying
 * the reported battle with the game's own sim (bundled from `@/game/legion/battle`
 * through the wrangler alias). That is only sound if
 *
 *   1. the client's way of running a battle — the arena's `createBattle` +
 *      `step(frameDt)` with whatever frame times the device produced, plus the
 *      player's meteor tap — lands on the SAME outcome as the Worker's headless
 *      `simulateBattle(init, inputs)`; and
 *   2. the whole route, through the real Worker entry and its lazily imported
 *      sim, reproduces it end to end.
 *
 * Both are pinned here with the REAL sim — nothing about the battle is mocked.
 */

const rng = createRng(0xc0ffee)

const randomSide = (units: number, relics: number, round: number): BattleSideSpec => {
  const cap = Math.min(8, 1 + Math.floor(round / 3))
  const line: (BattleUnitSpec | null)[] = Array.from({ length: 5 }, () => null)
  const slots = rng.shuffle([0, 1, 2, 3, 4]).slice(0, units)
  for (const i of slots) {
    const family = rng.pick(FAMILY_ORDER)!
    line[i] = { kind: 'fighter', family, rank: 1 + rng.int(Math.min(cap, maxRank(family))) }
  }
  return { units: line, relics: rng.shuffle([...BATTLE_RELICS]).slice(0, relics) }
}

/** The arena's loop: uneven frame times (a phone's 60 Hz with hitches), a
 *  meteor tapped the first frame it is ready after `tapAt` seconds. */
const playLikeTheArena = (init: BattleInit, tapAt: number | null): { outcome: string; inputs: BattleInput[] } => {
  const b = createBattle(init)
  const frames = [1 / 60, 1 / 60, 1 / 58, 1 / 61, 1 / 30, 1 / 60, 0.1, 1 / 144]
  let f = 0
  let guard = 0
  while (!b.over && guard++ < 100_000) {
    if (tapAt !== null && b.meteor.ready && !b.meteor.cast && b.t >= tapAt) b.castMeteor()
    b.step(frames[f++ % frames.length]!)
    b.drainEvents()
  }
  expect(b.over).toBe(true)
  return { outcome: b.result!.outcome, inputs: [...b.inputs] }
}

describe('client battle loop ≡ Worker re-simulation', () => {
  it('60 random matchups: stepping with frame jitter + a meteor tap reproduces simulateBattle(init, inputs)', () => {
    const outcomes = new Set<string>()
    for (let i = 0; i < 60; i++) {
      const round = 6 + (i % 12)
      const player = randomSide(1 + rng.int(5), rng.int(4), round)
      const enemy = { ...randomSide(1 + rng.int(5), rng.int(4), round), power: 1 }
      const init: BattleInit = { seed: rng.int(0xffffffff), round, player, enemy }
      const tapAt = player.relics.includes('meteor') ? 1 + rng.int(4) : null
      const client = playLikeTheArena(init, tapAt)
      const replay = simulateBattle(init, client.inputs)
      expect(replay.outcome, `matchup ${i}`).toBe(client.outcome)
      // And the Worker's adapter is exactly that call, twice over (determinism).
      expect(resimulate(JSON.parse(JSON.stringify(init)), client.inputs)).toBe(client.outcome)
      outcomes.add(client.outcome)
    }
    // The sample exercises both sides winning, not one degenerate branch.
    expect(outcomes.has('win')).toBe(true)
    expect(outcomes.has('loss')).toBe(true)
  })

  it('the recorded meteor input matters to the replay and is honoured', () => {
    // Find a matchup where tapping the meteor early changes the result vs the
    // auto-cast — proof the inputs array actually reaches the re-sim.
    let found = false
    for (let i = 0; i < 400 && !found; i++) {
      const round = 8
      const player: BattleSideSpec = { ...randomSide(2 + rng.int(3), 0, round), relics: ['meteor'] }
      const enemy = { ...randomSide(2 + rng.int(3), rng.int(3), round), power: 1 }
      const init: BattleInit = { seed: rng.int(0xffffffff), round, player, enemy }
      const tapped = playLikeTheArena(init, 1)
      const untapped = simulateBattle(init, [])
      if (tapped.inputs.length && tapped.outcome !== untapped.outcome) {
        expect(simulateBattle(init, tapped.inputs).outcome).toBe(tapped.outcome)
        found = true
      }
    }
    expect(found).toBe(true)
  })

  it('costs a bounded amount of CPU (the Workers free plan allows 10 ms per request)', () => {
    const heavy: BattleInit = {
      seed: 0x1234abcd,
      round: 16,
      player: {
        units: [
          { kind: 'fighter', family: 'stone', rank: 7 }, { kind: 'fighter', family: 'wild', rank: 6 },
          { kind: 'fighter', family: 'tide', rank: 6 }, { kind: 'fighter', family: 'void', rank: 8 },
          { kind: 'fighter', family: 'curio', rank: 8 }
        ],
        relics: ['legionCall', 'reviveGuard', 'heal']
      },
      enemy: {
        units: [
          { kind: 'fighter', family: 'stone', rank: 7 }, { kind: 'fighter', family: 'ember', rank: 5 },
          { kind: 'fighter', family: 'frost', rank: 5 }, { kind: 'fighter', family: 'void', rank: 8 },
          { kind: 'fighter', family: 'tide', rank: 6 }
        ],
        relics: ['legionCall', 'shieldCrest', 'heal'],
        power: 1
      }
    }
    const t0 = performance.now()
    const first = simulateBattle(heavy)
    const cold = performance.now() - t0
    const runs = 30
    const t1 = performance.now()
    for (let i = 0; i < runs; i++) simulateBattle({ ...heavy, seed: heavy.seed + i })
    const warm = (performance.now() - t1) / runs
    // Recorded for SETUP.md; the bound is a sanity ceiling, not the Worker budget.
    console.info(`[ghost re-sim] heavy battle: ${first.steps} steps, cold ${cold.toFixed(1)} ms, warm ${warm.toFixed(2)} ms/battle`)
    expect(warm).toBeLessThan(50)
  })
})

// ─── End to end through the real Worker entry ──────────────────────────────

const BASE = 'https://ghosts.example.test'
const OWNER = 'player-owner-01'
const RIVAL = 'player-rival-02'
let d1: FakeD1

const fetchWorker = async (method: string, path: string, body?: unknown) => {
  const res = await worker.fetch(
    new Request(new URL(path, BASE), {
      method,
      headers: { 'content-type': 'text/plain;charset=UTF-8', origin: 'https://game.example' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    }),
    { DB: d1.db, ALLOWED_ORIGINS: '' } as never
  )
  return { status: res.status, body: (await res.json()) as Record<string, any>, res }
}

describe('POST /ghosts/result through worker/src/index.ts (real lazily-loaded sim)', () => {
  beforeEach(() => {
    d1 = createD1()
    __resetGhostCooldowns()
  })

  const ownerLine = {
    units: [{ family: 'stone', rank: 3 }, { family: 'ember', rank: 3 }, null, { family: 'frost', rank: 2 }, null],
    relics: ['shieldCrest']
  }

  /** The rival's client: sample → sanitizeGhost (what opponents.ts does) →
   *  battleInit → play it like the arena. */
  const fightTheGhost = async (playerSide: BattleSideSpec, seed: number) => {
    const sampled = await fetchWorker('GET', `/ghosts/sample?round=9&bracket=2&exclude=${RIVAL}`)
    const g = sampled.body.ghost
    const opp = sanitizeGhost({
      source: 'ghost', name: g.name, trophies: g.trophies, ghostId: g.id,
      side: { units: g.units.map((u: any) => (u ? { kind: 'fighter', ...u } : null)), relics: g.relics }
    }) as OpponentInfo
    const init: BattleInit = { seed, round: 9, player: playerSide, enemy: opp.side }
    return { ghostId: g.id as string, init, ...playLikeTheArena(init, playerSide.relics.includes('meteor') ? 2 : null) }
  }

  const report = (f: Awaited<ReturnType<typeof fightTheGhost>>, outcome: string, id = RIVAL) =>
    fetchWorker('POST', '/ghosts/result', {
      id, ghost: f.ghostId, outcome, seed: f.init.seed, round: f.init.round,
      player: f.init.player, enemy: f.init.enemy, inputs: f.inputs
    })

  it('an honest report is verified and agreed; the owner is credited with that exact outcome', async () => {
    expect((await fetchWorker('POST', '/ghosts', { id: OWNER, name: 'Owner', round: 9, trophies: 55, wins: 5, lives: 3, ...ownerLine })).status).toBe(200)
    const fight = await fightTheGhost({
      units: [{ kind: 'fighter', family: 'sky', rank: 3 }, null, { kind: 'fighter', family: 'void', rank: 3 }, null, null],
      relics: ['meteor', 'warcry']
    }, 0xdecafbad)
    const res = await report(fight, fight.outcome)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ ok: true, outcome: fight.outcome, verified: true, agreed: true })
    const row = d1.raw.prepare('SELECT defended, won FROM ghost_garrison WHERE player_id = ?').get(OWNER) as { defended: number; won: number }
    expect(row).toEqual({ defended: 1, won: fight.outcome === 'loss' ? 1 : 0 })
  })

  it('a forged "I lost" against a ghost the reporter actually beat credits no win', async () => {
    expect((await fetchWorker('POST', '/ghosts', { id: OWNER, name: 'Owner', round: 9, trophies: 55, wins: 5, lives: 3, ...ownerLine })).status).toBe(200)
    // A line that crushes the owner's.
    const fight = await fightTheGhost({
      units: [
        { kind: 'fighter', family: 'stone', rank: 7 }, { kind: 'fighter', family: 'void', rank: 8 },
        { kind: 'fighter', family: 'curio', rank: 8 }, { kind: 'fighter', family: 'tide', rank: 6 },
        { kind: 'fighter', family: 'wild', rank: 6 }
      ],
      relics: ['heal']
    }, 42)
    expect(fight.outcome).toBe('win')
    const res = await report(fight, 'loss')
    expect(res.body).toMatchObject({ outcome: 'win', verified: true, agreed: false })
    const row = d1.raw.prepare('SELECT defended, won FROM ghost_garrison WHERE player_id = ?').get(OWNER) as { defended: number; won: number }
    expect(row).toEqual({ defended: 1, won: 0 })
  })

  it('still 404s unknown paths and answers preflights through the entry', async () => {
    expect((await fetchWorker('GET', '/nope')).status).toBe(404)
    const pre = await worker.fetch(new Request(new URL('/ghosts', BASE), { method: 'OPTIONS', headers: { origin: 'https://game.example' } }), { DB: d1.db } as never)
    expect(pre.status).toBe(204)
    expect(pre.headers.get('access-control-allow-origin')).toBe('https://game.example')
  })
})
