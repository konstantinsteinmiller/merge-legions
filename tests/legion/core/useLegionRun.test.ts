import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import type { LegionEvent } from '@/game/legion/events'
import type { BattleResult, LegionProfile, RunState } from '@/game/legion/types'
import { goldForRound } from '@/game/legion/constants'

// The composable is a module singleton that boots from the persisted blob:
// every test imports a FRESH module graph (vi.resetModules) over a fresh
// localStorage (tests/save/setup.ts). `tunePower` is stubbed so these tests
// exercise the run plumbing, not battle numbers (the real-sim suites are
// `bots.test.ts` / `fullRun.test.ts`).
vi.mock('@/game/legion/tuning', () => ({ tunePower: () => 1 }))

const STATE_KEY = 'merge-legions_state'

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
})

/** Boot the composable exactly as a page load does (the first run: on its show-off prologue). */
const boot = async () => {
  const events: LegionEvent[] = []
  const bus = await import('@/game/legion/events')
  bus.onLegionEvent((e) => events.push(e))
  const mod = await import('@/use/useLegionRun')
  const epic = await import('@/use/useEpicState')
  const save = await import('@/use/useSaveStatus')
  const keys = await import('@/keys')
  const api = mod.default()
  await Promise.resolve() // boot announcements are queued in a microtask
  return { api, events, epic, save, keys, mod, types: (t: LegionEvent['type']) => events.filter((e) => e.type === t) }
}

const result = (outcome: BattleResult['outcome']): BattleResult => ({
  outcome, duration: 12, steps: 360,
  hpFrac: { player: outcome === 'win' ? 0.6 : 0, enemy: outcome === 'win' ? 0 : 0.2 },
  survivors: { player: 1, enemy: 0 },
  damageDealt: { player: 100, enemy: 50 }, healed: { player: 0, enemy: 0 }, shieldAbsorbed: { player: 0, enemy: 0 },
  mvp: { player: null, enemy: null }, traits: { player: [], enemy: [] }, suddenDeath: false
})

/** Boot, and play a fresh first run's show-off prologue out (win it, close its recap): round 1's
 *  shop, 0.1.0's opening, with the events cleared. A seeded run boots as it was saved. */
const load = async () => {
  const ctx = await boot()
  if (ctx.api.battleFirst.value) {
    expect(await ctx.api.fight()).toBe(true)
    ctx.api.finishBattle(result('win'))
    ctx.api.closeRecap()
    ctx.events.length = 0
  }
  return ctx
}

/** Persist a blob as if a previous session (or the cloud) had written it. */
const seedBlob = (blob: Record<string, unknown>) => localStorage.setItem(STATE_KEY, JSON.stringify(blob))

describe('boot', () => {
  it('the prologue free card (#16): merging it clears prologueCard and the Mote ranks up', async () => {
    const { api } = await boot()
    expect(api.prologueCard.value).toBe(true)
    expect(api.buy(0, undefined, 'tap')).toBe(true)
    expect(api.line.value[0]).toMatchObject({ family: 'ember', rank: 2 })
    expect(api.prologueCard.value).toBe(false)
    expect(api.battleFirst.value).toBe(true)
  })

  it('a fresh profile boots into the show-off prologue: one T1 Ember, its free twin card; FIGHT still fights it unmerged', async () => {
    const { api, types } = await boot()
    expect(api.phase.value).toBe('shop')
    expect(api.battleFirst.value).toBe(true)
    expect(api.gold.value).toBe(0)
    expect(api.offers.value.map((o) => ({ unit: o.unit, cost: o.cost, sold: o.sold }))).toEqual([{ unit: { family: 'ember', rank: 1 }, cost: 0, sold: false }])
    expect(api.prologueCard.value).toBe(true)
    expect(api.line.value[0]).toMatchObject({ family: 'ember', rank: 1 })
    // a guest: not entered in the codex
    expect(api.profile.value.discovered).toEqual([])
    expect(types('runStart')).toEqual([{ type: 'runStart', runIndex: 1, resumed: false }])
    expect(await api.fight()).toBe(true)
    api.finishBattle(result('win'))
    // the prologue counts nothing: no win, no trophy, no battle stat
    expect(api.wins.value).toBe(0)
    expect(api.profile.value.trophies).toBe(0)
    expect(api.stats.value.battles).toBe(0)
    api.closeRecap()
    // the Mote stays on the line: the first-run gift
    expect(api.line.value[0]).toMatchObject({ family: 'ember', rank: 1 })
    expect(api.line.value.slice(1).every((u) => u === null)).toBe(true)
    expect(api.battleFirst.value).toBe(false)
  })

  it('…then run 1, round 1 shop: two Magma Motes + a Frost, the gift Mote on the line', async () => {
    const { api } = await load()
    expect(api.phase.value).toBe('shop')
    expect(api.round.value).toBe(1)
    expect(api.isFirstRun.value).toBe(true)
    expect(api.gold.value).toBe(goldForRound(1))
    expect(api.offers.value.map((o) => o.unit)).toEqual([
      { family: 'ember', rank: 1 }, { family: 'ember', rank: 1 }, { family: 'frost', rank: 1 }
    ])
    expect(api.line.value[0]).toMatchObject({ family: 'ember', rank: 1 })
    expect(api.profile.value.runsStarted).toBe(1)
  })

  it('persists the run and profile into the single blob', async () => {
    const { api, epic, keys } = await load()
    expect(epic.getState(keys.LEGION_RUN_KEY)).toEqual(api.run.value)
    expect((epic.getState(keys.LEGION_PROFILE_KEY) as LegionProfile).runsStarted).toBe(1)
  })
})

describe('shop actions + events', () => {
  it('the FTUE opening: buy, buy, merge → discovery reveal of the ember rank-2 form', async () => {
    const { api, events, types } = await load()
    events.length = 0
    expect(api.buy(0)).toBe(true)
    expect(api.buy(1)).toBe(true)
    expect(types('buy')).toHaveLength(2)
    // two on the bench + the gift Mote on the line: all three twins
    expect(api.mergeTargets.value).toEqual(new Set(['bench-0', 'bench-1', 'line-0']))
    // Buying a rank-1 marks the codex silently.
    expect(types('discover')).toHaveLength(0)
    expect(api.profile.value.discovered).toEqual([101])

    expect(api.moveUnit({ zone: 'bench', index: 0 }, { zone: 'bench', index: 1 })).toBe('merged')
    expect(api.bench.value[1]).toMatchObject({ family: 'ember', rank: 2 })
    expect(types('merge')).toEqual([{ type: 'merge', result: { family: 'ember', rank: 2 }, at: { zone: 'bench', index: 1 }, discovered: true }])
    expect(types('discover')).toEqual([{ type: 'discover', tier: 102 }])
    expect(api.profile.value.discovered).toEqual([101, 102])
    // merge before discover
    const order = events.map((e) => e.type)
    expect(order.indexOf('merge')).toBeLessThan(order.indexOf('discover'))
  })

  it('a second merge into a known form is not a discovery', async () => {
    const { api, types } = await load()
    api.buy(0); api.buy(1)
    api.moveUnit({ zone: 'bench', index: 0 }, { zone: 'bench', index: 1 })
    // the third card (a Frost) twins nothing; then the bench rank-2 can't take the gift's rank-1
    api.buy(2)
    expect(types('merge')).toHaveLength(1)
    expect(types('discover')).toHaveLength(1)
  })

  it('bench → line emits move + place; two of a family in the line → traitActive', async () => {
    const { api, events, types } = await load()
    api.buy(0); api.buy(1)
    events.length = 0
    expect(api.moveUnit({ zone: 'bench', index: 0 }, { zone: 'line', index: 1 })).toBe('moved')
    expect(types('move')).toEqual([{ type: 'move', from: { zone: 'bench', index: 0 }, to: { zone: 'line', index: 1 }, swapped: false }])
    expect(types('place')).toEqual([{ type: 'place', unit: { family: 'ember', rank: 1 }, to: { zone: 'line', index: 1 } }])
    // with the gift Mote: two Embers in the line → the Ember 2-trait
    expect(types('traitActive')).toEqual([{ type: 'traitActive', family: 'ember', level: 2 }])
    expect(api.canFight.value).toBe(true)
    // The Frost straight into the line: a place, no new trait.
    expect(api.buy(2, { zone: 'line', index: 2 })).toBe(true)
    expect(types('traitActive')).toHaveLength(1)
    expect(api.lineTraits.value).toContainEqual({ family: 'ember', count: 2, level: 2 })
  })

  const runWith = (over: Record<string, unknown>) => ({
    v: 1, runId: 'b', runIndex: 2, seed: 3, round: 4, wins: 1, lives: 5, maxLives: 5, gold: 10, phase: 'shop',
    bench: Array(8).fill(null), line: Array(5).fill(null), relics: [],
    shop: { offers: [{ id: 1, kind: 'unit', unit: { family: 'sky', rank: 1 }, cost: 3, frozen: false, sold: false }], rerolls: 0, adRerollUsed: false },
    opponent: null, battleInputs: [], history: [], nextUid: 100, forgivenLoss: false, secondChanceUsed: false, end: null,
    ...over
  })

  it('a buy with bench AND line full → false + buyBlocked { reason: full }', async () => {
    const full = (n: number, base: number) => Array.from({ length: n }, (_, i) => ({ family: 'stone', rank: 1 + (i % 3), uid: base + i }))
    seedBlob({ legion_run: runWith({ bench: full(8, 1), line: full(5, 20) }), legion_profile: { runsStarted: 2 } })
    const { api, types } = await load()
    expect(api.benchFull.value).toBe(true)
    expect(api.buy(0)).toBe(false)
    expect(types('buyBlocked')).toEqual([{ type: 'buyBlocked', reason: 'full' }])
    expect(types('buy')).toHaveLength(0)
  })

  it('a buy without the gold → false + buyBlocked { reason: gold }; a sold card is silent', async () => {
    seedBlob({ legion_run: runWith({ gold: 2 }), legion_profile: { runsStarted: 2 } })
    const { api, types } = await load()
    expect(api.buy(0)).toBe(false)
    expect(types('buyBlocked')).toEqual([{ type: 'buyBlocked', reason: 'gold' }])
    expect(api.gold.value).toBe(2)
  })

  it('a sold card refuses silently (no buyBlocked — nothing to teach)', async () => {
    const { api, types } = await load()
    api.buy(0)
    expect(api.buy(0)).toBe(false)
    expect(types('buyBlocked')).toHaveLength(0)
  })

  it('sell / reroll / freeze emit their events and count stats', async () => {
    const { api, types } = await load()
    api.buy(0)
    expect(api.sell({ zone: 'bench', index: 0 })).toBe(true)
    expect(types('sell')).toEqual([{ type: 'sell', unit: { family: 'ember', rank: 1 }, gold: 1 }])
    expect(api.reroll()).toBe(true)
    expect(types('reroll')).toEqual([{ type: 'reroll', paidWith: 'gold' }])
    expect(api.toggleFreeze(0)).toBe(true)
    expect(types('freeze')).toEqual([{ type: 'freeze', offerIndex: 0, frozen: true }])
    const stats = (await import('@/use/useLegionRun')).default().stats.value
    expect(stats).toMatchObject({ bought: 1, sold: 1, rerolls: 1 })
  })
})

describe('relic / soul pact / gesture events', () => {
  const shopRun = (over: Record<string, unknown>) => ({
    v: 1, runId: 'e', runIndex: 4, seed: 5, round: 7, wins: 3, lives: 4, maxLives: 5, gold: 10, phase: 'shop',
    bench: Array(8).fill(null), line: Array(5).fill(null), relics: [],
    shop: { offers: [], rerolls: 0, adRerollUsed: false },
    opponent: null, battleInputs: [], history: [], nextUid: 50, forgivenLoss: false, secondChanceUsed: false, end: null,
    ...over
  })

  it('relicBuy and soulPact emit their events; the pact never takes a slot', async () => {
    seedBlob({
      legion_run: shopRun({
        line: [{ family: 'void', rank: 3, uid: 1 }, { family: 'frost', rank: 1, uid: 2 }, null, null, null],
        shop: { offers: [
          { id: 1, kind: 'relic', relic: 'warcry', cost: 5, frozen: false, sold: false },
          { id: 2, kind: 'relic', relic: 'soulPact', cost: 5, frozen: false, sold: false }
        ], rerolls: 0, adRerollUsed: false }
      }),
      legion_profile: { runsStarted: 4, discovered: [7, 8, 19, 2] }
    })
    const { api, types } = await load()
    expect(api.buyRelic(1)).toBe(false) // Soul Pact is not a slot relic
    expect(api.buyRelic(0)).toBe(true)
    expect(types('relicBuy')).toEqual([{ type: 'relicBuy', relic: 'warcry' }])
    expect(api.relics.value).toEqual(['warcry'])
    // 5 gold left — exactly the pact's price. The weakest other unit (the
    // Frost r1) becomes a copy of the Void r3.
    expect(api.soulPact(1, { zone: 'line', index: 0 })).toBe(true)
    expect(types('soulPact')).toEqual([{ type: 'soulPact', copied: { family: 'void', rank: 3 }, replaced: { family: 'frost', rank: 1 } }])
    expect(api.line.value[1]).toMatchObject({ family: 'void', rank: 3 })
    expect(api.relics.value).toEqual(['warcry'])
    expect(api.gold.value).toBe(0)
    // Two Void in the line now → the Void 2-trait lights up.
    expect(types('traitActive')).toEqual([{ type: 'traitActive', family: 'void', level: 2 }])
    expect(api.mergeTargets.value).toEqual(new Set(['line-0', 'line-1']))
  })

  it('a card dropped on its twin buys AND merges in one gesture', async () => {
    seedBlob({
      legion_run: shopRun({
        line: [{ family: 'sky', rank: 2, uid: 1 }, null, null, null, null],
        shop: { offers: [{ id: 1, kind: 'unit', unit: { family: 'sky', rank: 2 }, cost: 3, frozen: false, sold: false }], rerolls: 0, adRerollUsed: false }
      }),
      legion_profile: { runsStarted: 4, discovered: [9, 12] }
    })
    const { api, types } = await load()
    expect(api.buy(0, { zone: 'line', index: 0 })).toBe(true)
    expect(types('buy')).toEqual([{ type: 'buy', unit: { family: 'sky', rank: 2 }, to: { zone: 'line', index: 0 }, offerIndex: 0 }])
    expect(types('merge')).toEqual([{ type: 'merge', result: { family: 'sky', rank: 3 }, at: { zone: 'line', index: 0 }, discovered: true }])
    expect(types('discover')).toEqual([{ type: 'discover', tier: 143 }])
    expect(types('place')).toHaveLength(0) // a merge, not a placement
    expect(api.line.value[0]).toMatchObject({ family: 'sky', rank: 3 })
  })

  it('a line → bench swap places the bench unit (place event on the line slot)', async () => {
    seedBlob({
      legion_run: shopRun({
        bench: [{ family: 'frost', rank: 1, uid: 3 }, null, null, null, null, null, null, null],
        line: [{ family: 'stone', rank: 2, uid: 1 }, null, null, null, null]
      }),
      legion_profile: { runsStarted: 4 }
    })
    const { api, types } = await load()
    expect(api.moveUnit({ zone: 'line', index: 0 }, { zone: 'bench', index: 0 })).toBe('swapped')
    expect(types('move')).toEqual([{ type: 'move', from: { zone: 'line', index: 0 }, to: { zone: 'bench', index: 0 }, swapped: true }])
    expect(types('place')).toEqual([{ type: 'place', unit: { family: 'frost', rank: 1 }, to: { zone: 'line', index: 0 } }])
  })
})

describe('battle flow', () => {
  const readyToFight = async () => {
    const ctx = await load()
    ctx.api.buy(0); ctx.api.buy(1)
    ctx.api.moveUnit({ zone: 'bench', index: 0 }, { zone: 'bench', index: 1 })
    ctx.api.moveUnit({ zone: 'bench', index: 1 }, { zone: 'line', index: 0 })
    return ctx
  }

  it('fight → battle with a scripted opponent, a stable battleInit, meteor inputs recorded', async () => {
    const { api, types } = await readyToFight()
    expect(await api.fight()).toBe(true)
    expect(api.phase.value).toBe('battle')
    expect(api.run.value.opponent?.source).toBe('scripted')
    expect(api.run.value.opponent?.side.units.filter(Boolean)).toHaveLength(2) // two slimes
    expect(types('fight')).toEqual([{ type: 'fight', round: 1, opponent: 'scripted' }])
    const init = api.battleInit.value
    expect(init).not.toBeNull()
    expect(init!.player.units[0]).toEqual({ kind: 'fighter', family: 'ember', rank: 2 })
    api.recordMeteor({ step: 40, action: 'meteor' })
    expect(api.run.value.battleInputs).toEqual([{ step: 40, action: 'meteor' }])
    expect(types('meteorCast')).toHaveLength(1)
    expect(api.battleInit.value).toBe(init) // same object: the arena must not restart
    // Shop actions are refused mid-battle.
    expect(api.buy(2)).toBe(false)
    expect(api.moveUnit({ zone: 'line', index: 0 }, { zone: 'line', index: 1 })).toBe('invalid')
  })

  it('finishBattle(win) → recap, +1 trophy, battleEnd; closeRecap → round 2 shop', async () => {
    const { api, types } = await readyToFight()
    await api.fight()
    const rec = api.finishBattle(result('win'))
    expect(rec).toMatchObject({ round: 1, outcome: 'win', lifeLost: false, bossRound: false })
    expect(api.phase.value).toBe('recap')
    expect(api.lastRound.value).toEqual(rec)
    expect(api.lastResult.value?.outcome).toBe('win')
    expect(api.profile.value.trophies).toBe(1)
    expect(types('battleEnd')).toEqual([{ type: 'battleEnd', round: 1, outcome: 'win', boss: false }])
    // Idempotent second report.
    expect(api.finishBattle(result('loss'))).toEqual(rec)
    expect(api.wins.value).toBe(1)
    const saved = api.gold.value
    api.closeRecap()
    expect(types('recapClosed')).toEqual([{ type: 'recapClosed', round: 1 }])
    expect(api.phase.value).toBe('shop')
    expect(api.round.value).toBe(2)
    expect(api.gold.value).toBe(saved + goldForRound(2)) // unspent gold carries over
    expect(api.offers.value.map((o) => o.unit?.family)).toEqual(['frost', 'frost', 'ember'])
    expect(types('shopOpen').at(-1)).toEqual({ type: 'shopOpen', round: 2 })
    expect(api.stats.value).toMatchObject({ battles: 1, wins: 1, winStreak: 1, bestWinStreak: 1 })
  })

  it('prepareRecap: the recap is known before the battle is reported, and the run stays untouched', async () => {
    for (const outcome of ['win', 'loss', 'draw'] as const) {
      localStorage.clear()
      vi.resetModules()
      const { api, events } = await readyToFight()
      expect(api.prepareRecap(result(outcome))).toBe(false) // no battle, nothing to work out
      await api.fight()
      const before = JSON.stringify([api.run.value, api.profile.value, api.stats.value, localStorage.getItem(STATE_KEY)])
      const heard = events.length
      expect(api.prepareRecap(result(outcome))).toBe(true)
      expect(JSON.stringify([api.run.value, api.profile.value, api.stats.value, localStorage.getItem(STATE_KEY)])).toBe(before)
      expect(events.length).toBe(heard)
      expect(api.phase.value).toBe('battle')
      expect(api.recapRun.value.phase).toBe('recap')
      const early = JSON.stringify([api.recapRun.value, api.recapProfile.value, api.recapResult.value])
      api.finishBattle(result(outcome))
      expect(JSON.stringify([api.recapRun.value, api.recapProfile.value, api.recapResult.value])).toBe(early)
      expect(api.recapRun.value).toBe(api.run.value)
      api.closeRecap()
      expect(api.recapRun.value.phase).toBe('shop')
    }
  })

  it('FIGHT and round end hit localStorage immediately (flushPersist, no debounce wait)', async () => {
    const { api } = await readyToFight()
    const stored = () => JSON.parse(localStorage.getItem(STATE_KEY) ?? '{}') as { legion_run?: RunState; legion_profile?: LegionProfile; legion_stats?: Record<string, number> }
    await api.fight()
    expect(stored().legion_run?.phase).toBe('battle')
    expect(stored().legion_run?.opponent?.source).toBe('scripted')
    api.finishBattle(result('win'))
    expect(stored().legion_run?.phase).toBe('recap')
    expect(stored().legion_profile?.trophies).toBe(1)
    expect(stored().legion_stats?.wins).toBe(1)
    api.closeRecap()
    expect(stored().legion_run?.round).toBe(2)
  })

  it('first run: the first loss is forgiven (lossForgiven, no lifeLost)', async () => {
    const { api, types } = await readyToFight()
    await api.fight()
    api.finishBattle(result('loss'))
    expect(types('lossForgiven')).toHaveLength(1)
    expect(types('lifeLost')).toHaveLength(0)
    expect(api.lives.value).toBe(5)
    expect(api.stats.value).toMatchObject({ losses: 1, winStreak: 0 })
  })

  it('round ≥ 6: a ghost from the provider; the shop is locked while it is fetched', async () => {
    const run = {
      v: 1, runId: 'g', runIndex: 2, seed: 11, round: 6, wins: 4, lives: 4, maxLives: 5, gold: 10, phase: 'shop',
      bench: [{ family: 'frost', rank: 1, uid: 2 }, null, null, null, null, null, null, null],
      line: [{ family: 'stone', rank: 3, uid: 1 }, null, null, null, null], relics: [],
      shop: { offers: [{ id: 1, kind: 'unit', unit: { family: 'sky', rank: 1 }, cost: 3, frozen: false, sold: false }], rerolls: 0, adRerollUsed: false },
      opponent: null, battleInputs: [], history: [], nextUid: 3, forgivenLoss: false, secondChanceUsed: false, end: null
    }
    seedBlob({ legion_run: run, legion_profile: { runsStarted: 2, trophies: 7 } })
    const { api, types } = await load()
    const opp = await import('@/game/legion/opponents')
    let release: (() => void) | null = null
    const queries: unknown[] = []
    opp.setGhostProvider((q) => {
      queries.push(q)
      return new Promise((resolve) => {
        release = () => resolve({
          source: 'ghost', name: 'Real Person', trophies: 9, ghostId: 'row-1',
          side: { units: [{ kind: 'fighter', family: 'void', rank: 2 }], relics: ['heal'] },
          banner: { kind: 'fighter', tier: 8 }
        })
      })
    })
    const pending = api.fight()
    expect(api.fightPending.value).toBe(true)
    expect(api.canFight.value).toBe(false)
    expect(api.buy(0)).toBe(false)
    expect(api.moveUnit({ zone: 'bench', index: 0 }, { zone: 'line', index: 1 })).toBe('invalid')
    await Promise.resolve()
    release!()
    expect(await pending).toBe(true)
    expect(api.fightPending.value).toBe(false)
    expect(queries[0]).toMatchObject({ round: 6, trophies: 7, wins: 4, lives: 4, runIndex: 2 })
    expect(api.run.value.opponent).toMatchObject({ source: 'ghost', name: 'Real Person', ghostId: 'row-1' })
    // the ghost's line as sent — only its power may be scaled by the director (a close fight, owner 2026-12-21)
    expect(api.run.value.opponent!.side.units).toEqual([{ kind: 'fighter', family: 'void', rank: 2 }])
    expect(api.run.value.opponent!.side.power).toBeGreaterThan(0)
    expect(types('fight')).toEqual([{ type: 'fight', round: 6, opponent: 'ghost' }])
    opp.setGhostProvider(null)
  })

  it('fight is refused with an empty line', async () => {
    const { api } = await load()
    // round 1 starts with the gift Mote on the line: move it to the bench
    expect(api.canFight.value).toBe(true)
    api.moveUnit({ zone: 'line', index: 0 }, { zone: 'bench', index: 0 })
    expect(api.canFight.value).toBe(false)
    expect(await api.fight()).toBe(false)
  })
})

describe('persistence', () => {
  it('a reload resumes the run exactly (runStart resumed: true)', async () => {
    const first = await load()
    first.api.buy(0); first.api.buy(1)
    first.api.moveUnit({ zone: 'bench', index: 0 }, { zone: 'line', index: 2 })
    first.epic.flushPersist()
    const snapshot = JSON.parse(JSON.stringify(first.api.run.value)) as RunState
    vi.resetModules()
    const second = await load()
    expect(second.api.run.value).toEqual(snapshot)
    expect(second.types('runStart')).toEqual([{ type: 'runStart', runIndex: 1, resumed: true }])
    expect(second.api.profile.value.runsStarted).toBe(1)
    expect(second.api.profile.value.discovered).toEqual([101])
  })

  it('a reload mid-battle stays in battle with the same opponent and EMPTY inputs', async () => {
    const first = await load()
    first.api.buy(0)
    first.api.moveUnit({ zone: 'bench', index: 0 }, { zone: 'line', index: 0 })
    await first.api.fight()
    first.api.recordMeteor({ step: 12, action: 'meteor' })
    const init = JSON.parse(JSON.stringify(first.api.battleInit.value))
    first.epic.flushPersist()
    vi.resetModules()
    const second = await load()
    expect(second.api.phase.value).toBe('battle')
    expect(second.api.run.value.battleInputs).toEqual([])
    expect(second.api.battleInit.value).toEqual(init)
    expect(second.types('shopOpen')).toHaveLength(0)
  })
})

describe('cloud hydration', () => {
  /** Simulate the SaveManager landing a cloud blob: localStorage patched,
   *  blob reloaded, saveDataVersion bumped. */
  const hydrate = async (ctx: Awaited<ReturnType<typeof load>>, blob: Record<string, unknown>) => {
    seedBlob(blob)
    ctx.epic.reloadEpicState()
    ctx.save.saveDataVersion.value++
    await nextTick()
  }

  it('an OLDER snapshot never clobbers a more advanced local run', async () => {
    const ctx = await load()
    const old = JSON.parse(JSON.stringify({ run: ctx.api.run.value, profile: ctx.api.profile.value }))
    ctx.api.buy(0)
    ctx.api.moveUnit({ zone: 'bench', index: 0 }, { zone: 'line', index: 0 })
    await ctx.api.fight()
    ctx.api.finishBattle(result('win'))
    ctx.api.closeRecap() // now round 2
    await hydrate(ctx, { legion_run: old.run, legion_profile: old.profile })
    expect(ctx.api.round.value).toBe(2)
    expect(ctx.api.wins.value).toBe(1)
    // …and the blob holds the live run again (so the next cloud push is right).
    expect((ctx.epic.getState('legion_run') as RunState).round).toBe(2)
  })

  it('a MORE advanced snapshot is adopted (and its battle inputs cleared)', async () => {
    const ctx = await load()
    ctx.api.buy(0)
    const ahead: RunState = {
      ...JSON.parse(JSON.stringify(ctx.api.run.value)),
      round: 7, wins: 5, lives: 3,
      history: Array.from({ length: 6 }, (_, i) => ({ round: i + 1, outcome: 'win', opponent: { source: 'bot', name: 'x', trophies: 0 }, lifeLost: false, bossRound: false }))
    }
    const profile = { ...ctx.api.profile.value, trophies: 12, bestTrophies: 12, discovered: [1, 2, 3] }
    await hydrate(ctx, { legion_run: ahead, legion_profile: profile })
    expect(ctx.api.round.value).toBe(7)
    expect(ctx.api.wins.value).toBe(5)
    expect(ctx.api.profile.value.trophies).toBe(12)
    expect(ctx.api.profile.value.discovered).toEqual([101, 111, 121])
  })

  it('a pristine auto-started run yields to the player\'s real cloud run of equal progress', async () => {
    const ctx = await boot() // untouched: still on its show-off prologue
    const cloudRun: RunState = { ...JSON.parse(JSON.stringify(ctx.api.run.value)), runId: 'cloud-run', gold: 4 }
    cloudRun.bench[0] = { family: 'ember', rank: 2, uid: 1 }
    cloudRun.nextUid = 2
    await hydrate(ctx, { legion_run: cloudRun, legion_profile: ctx.api.profile.value })
    expect(ctx.api.run.value.runId).toBe('cloud-run')
    expect(ctx.api.bench.value[0]).toMatchObject({ family: 'ember', rank: 2 })
  })

  it('a touched run of equal progress is kept, but the codex is unioned', async () => {
    const ctx = await load()
    ctx.api.buy(0)
    const other: RunState = { ...JSON.parse(JSON.stringify(ctx.api.run.value)), runId: 'other' }
    const prof = { ...ctx.api.profile.value, discovered: [1, 4] }
    await hydrate(ctx, { legion_run: other, legion_profile: prof })
    expect(ctx.api.run.value.runId).not.toBe('other')
    expect(ctx.api.profile.value.discovered).toEqual([101, 112])
  })

  it('a snapshot without any legion keys leaves the run alone and restores the keys', async () => {
    const ctx = await load()
    ctx.api.buy(0)
    const runId = ctx.api.run.value.runId
    await hydrate(ctx, { epic_coins: 5 })
    expect(ctx.api.run.value.runId).toBe(runId)
    expect((ctx.epic.getState('legion_run') as RunState).runId).toBe(runId)
  })

  it('stats merge by per-field maximum', async () => {
    const ctx = await load()
    ctx.api.buy(0)
    await hydrate(ctx, { legion_run: ctx.api.run.value, legion_profile: ctx.api.profile.value, legion_stats: { bought: 0, crowns: 3, battles: 40 } })
    expect(ctx.api.stats.value).toMatchObject({ bought: 1, crowns: 3, battles: 40 })
  })
})

describe('run end + next run', () => {
  it('crown → runEnd, profile closed out (runsFinished, crown, unlocks), then startNextRun', async () => {
    const run = {
      v: 1, runId: 'x', runIndex: 1, seed: 42, round: 12, wins: 9, lives: 2, maxLives: 5, gold: 10, phase: 'shop',
      bench: Array(8).fill(null), line: [{ family: 'ember', rank: 3, uid: 1 }, null, null, null, null], relics: [],
      shop: { offers: [], rerolls: 0, adRerollUsed: false }, opponent: null, battleInputs: [], history: [],
      nextUid: 2, forgivenLoss: true, secondChanceUsed: false, end: null
    }
    const profile = { v: 1, runsStarted: 1, runsFinished: 0, crowns: 0, trophies: 9, bestTrophies: 9, bestWins: 0, unlockedFamilies: ['ember', 'frost', 'stone', 'sky'], unlockedRelics: ['meteor', 'heal', 'shieldCrest', 'warcry'], discovered: [1] }
    seedBlob({ legion_run: run, legion_profile: profile })
    const { api, types } = await load()
    expect(api.round.value).toBe(12)
    await api.fight()
    api.finishBattle(result('win'))
    api.closeRecap()
    expect(api.phase.value).toBe('ended')
    expect(types('runEnd')).toEqual([{ type: 'runEnd', crowned: true, wins: 10, rounds: 1 }])
    expect(api.profile.value).toMatchObject({ runsFinished: 1, crowns: 1, trophies: 15, bestWins: 10 })
    expect(api.profile.value.unlockedFamilies).toContain('void')
    expect(api.lastRunEnd.value).toMatchObject({ crowned: true, trophyDelta: 5, newFamilies: ['void'] })
    expect(api.stats.value.crowns).toBe(1)
    api.startNextRun()
    expect(api.run.value.runIndex).toBe(2)
    expect(api.phase.value).toBe('shop')
    expect(api.profile.value.runsStarted).toBe(2)
    expect(types('runStart').at(-1)).toEqual({ type: 'runStart', runIndex: 2, resumed: false })
  })

  it('0 hearts → second chance keeps the run alive once', async () => {
    const run = {
      v: 1, runId: 'y', runIndex: 3, seed: 7, round: 8, wins: 4, lives: 1, maxLives: 5, gold: 10, phase: 'shop',
      bench: Array(8).fill(null), line: [{ family: 'stone', rank: 2, uid: 1 }, null, null, null, null], relics: [],
      shop: { offers: [], rerolls: 0, adRerollUsed: false }, opponent: null, battleInputs: [], history: [],
      nextUid: 2, forgivenLoss: false, secondChanceUsed: false, end: null
    }
    seedBlob({ legion_run: run, legion_profile: { runsStarted: 3 } })
    const { api, types } = await load()
    await api.fight()
    api.finishBattle(result('loss'))
    expect(types('lifeLost')).toEqual([{ type: 'lifeLost', lives: 0 }])
    expect(api.grantSecondChance()).toBe(true)
    expect(api.lives.value).toBe(1)
    expect(api.grantSecondChance()).toBe(false)
    api.closeRecap()
    expect(api.phase.value).toBe('shop')
  })

  it('unlockFamily / unlockRelic passthroughs', async () => {
    const { api } = await load()
    expect(api.unlockFamily('tide')).toBe(true)
    expect(api.unlockFamily('tide')).toBe(false)
    expect(api.profile.value.unlockedFamilies).toContain('tide')
    expect(api.unlockRelic('soulPact')).toBe(true)
    expect(api.profile.value.unlockedRelics).toContain('soulPact')
  })
})
