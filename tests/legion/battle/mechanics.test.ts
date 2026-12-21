// @vitest-environment node
/**
 * Data tables and the visible mechanics the renderer depends on: stats and
 * traits by the rules, relic definitions, and that every signature, trait,
 * relic and boss special actually shows up in the event stream.
 */
import { describe, expect, it } from 'vitest'
import type { BattleEvent, BattleUnitSpec, FamilyId } from '@/game/legion/types'
import { FAMILIES, FAMILY_ORDER, maxRank } from '@/game/legion/families'
import { createBattle, type Battle, type BattleInit, type SimEntity } from '@/game/legion/battle'
import { lineTraits, MELEE_RANGE, RANK_GROWTH, unitPower, unitStats } from '@/game/legion/stats'
import { TRAIT_DEFS } from '@/game/legion/traits'
import { ALL_RELICS, BATTLE_RELICS, RELIC_DEFS, RELIC_NUMBERS } from '@/game/legion/relics'
import { ALL_BOSSES, ALL_WALKERS, BOSS_DEFS, bossLevelForRound, bossStats, walkerStats } from '@/game/legion/enemies'
import { ART_PATHS } from '@/game/artCatalogue'
import en from '@/i18n/locales/en'
import { arrange, fighter, side } from './harness'

const run = (init: BattleInit): { b: Battle; events: BattleEvent[]; frames: SimEntity[][] } => {
  const b = createBattle(init)
  const events = b.drainEvents()
  const frames: SimEntity[][] = []
  while (!b.over) {
    b.step(1 / 30)
    events.push(...b.drainEvents())
    frames.push(b.entities.map((e) => ({ ...e })))
  }
  return { b, events, frames }
}
const LINE = arrange([fighter('stone', 2), fighter('ember', 2), fighter('frost', 1), fighter('sky', 2), fighter('void', 1)])
const vs = (enemy: (BattleUnitSpec | null)[], player: (BattleUnitSpec | null)[] = LINE, extra: Partial<BattleInit> = {}): BattleInit =>
  ({ seed: 3, round: 5, player: side(player), enemy: side(enemy), ...extra })
const count = (events: BattleEvent[], pred: (e: BattleEvent) => boolean): number => events.filter(pred).length

describe('stats', () => {
  it('HP and ATK grow ≈ ×2.1 per rank; ranged follows the family', () => {
    for (const f of FAMILY_ORDER) {
      for (let r = 1; r < maxRank(f); r++) {
        const a = unitStats({ family: f, rank: r })
        const b = unitStats({ family: f, rank: r + 1 })
        expect(b.hp / a.hp).toBeCloseTo(RANK_GROWTH, 1)
        expect(b.atk / a.atk).toBeCloseTo(RANK_GROWTH, 1)
        expect(b.ranged).toBe(FAMILIES[f].ranged)
      }
    }
    // Role shape: the tank has the most HP, the bruiser hits hardest in melee.
    const r1 = (f: FamilyId) => unitStats({ family: f, rank: 1 })
    for (const f of FAMILY_ORDER) if (f !== 'stone') expect(r1('stone').hp).toBeGreaterThan(r1(f).hp)
    expect(r1('ember').atk).toBeGreaterThan(r1('stone').atk)
    expect(r1('sky').critChance).toBeGreaterThan(r1('ember').critChance)
    expect(r1('void').range).toBeGreaterThan(r1('frost').range)
  })

  it('unitPower is strictly increasing in rank for every family', () => {
    for (const f of FAMILY_ORDER) {
      let last = 0
      for (let r = 1; r <= maxRank(f); r++) {
        const p = unitPower({ family: f, rank: r })
        expect(Number.isFinite(p)).toBe(true)
        expect(p).toBeGreaterThan(last)
        last = p
      }
    }
  })

  it('lineTraits counts the line only, per family, levels 0 / 2 / 4', () => {
    const t = lineTraits([
      { family: 'ember', rank: 1 }, null, { family: 'ember', rank: 3 }, { family: 'frost', rank: 1 },
      { family: 'ember', rank: 2 }, { family: 'ember', rank: 1 }
    ])
    expect(t).toEqual([
      { family: 'ember', count: 4, level: 4 },
      { family: 'frost', count: 1, level: 0 }
    ])
    expect(lineTraits([{ family: 'sky', rank: 1 }, { family: 'sky', rank: 5 }, { family: 'tide', rank: 2 }]))
      .toEqual([{ family: 'sky', count: 2, level: 2 }, { family: 'tide', count: 1, level: 0 }])
    expect(lineTraits([null, null])).toEqual([])
  })

  it('walkers and bosses scale by level, fractional levels in between', () => {
    for (const w of ALL_WALKERS) {
      expect(walkerStats(w, 2).hp / walkerStats(w, 1).hp).toBeCloseTo(RANK_GROWTH, 1)
      const mid = walkerStats(w, 1.5).hp
      expect(mid).toBeGreaterThan(walkerStats(w, 1).hp)
      expect(mid).toBeLessThan(walkerStats(w, 2).hp)
    }
    for (const b of ALL_BOSSES) {
      expect(bossStats(b, 3).atk).toBeGreaterThan(bossStats(b, 2).atk)
      expect(BOSS_DEFS[b].scale).toBeGreaterThanOrEqual(1.9)
    }
    expect(bossLevelForRound(5)).toBe(1)
    expect(bossLevelForRound(10)).toBeGreaterThan(bossLevelForRound(5))
    expect(bossLevelForRound(15)).toBeGreaterThan(bossLevelForRound(10))
  })
})

describe('relic and trait tables', () => {
  it('RELIC_DEFS: the eight relics, their art keys, meteor activatable, soul pact shop-only', () => {
    expect(ALL_RELICS.length).toBe(8)
    expect(RELIC_DEFS.meteor.artKey).toBe('meteor-button')
    expect(RELIC_DEFS.heal.artKey).toBe('spell-heal')
    expect(RELIC_DEFS.reviveGuard.artKey).toBe('spell-revive')
    expect(RELIC_DEFS.shieldCrest.artKey).toBe('spell-defender')
    expect(RELIC_DEFS.warcry.artKey).toBe('spell-warcry')
    expect(RELIC_DEFS.legionCall.artKey).toBe('spell-legion')
    expect(RELIC_DEFS.executionersMark.artKey).toBe('spell-execute')
    expect(RELIC_DEFS.soulPact.artKey).toBe('spell-pact')
    for (const id of ALL_RELICS) {
      expect(RELIC_DEFS[id].id).toBe(id)
      expect(ART_PATHS[RELIC_DEFS[id].artKey]).toBeTruthy()
      expect(RELIC_DEFS[id].activatable).toBe(id === 'meteor')
      expect(RELIC_DEFS[id].shopOnly).toBe(id === 'soulPact')
    }
    expect(BATTLE_RELICS).not.toContain('soulPact')
  })

  it('every family has a 2- and a 4-trait', () => {
    for (const f of FAMILY_ORDER) {
      expect(TRAIT_DEFS[f].l2).toBeTruthy()
      expect(TRAIT_DEFS[f].l4).toBeTruthy()
    }
  })

  it('legionData i18n covers families, roles, traits, relics, bosses and walkers', () => {
    const d = (en as unknown as { legionData: Record<string, Record<string, unknown>> }).legionData
    for (const f of FAMILY_ORDER) {
      expect(typeof d.families![f]).toBe('string')
      expect(typeof d.roles![FAMILIES[f].role]).toBe('string')
      const t = d.traits![f] as { l2: string; l4: string }
      expect(t.l2.length).toBeGreaterThan(3)
      expect(t.l4.length).toBeGreaterThan(3)
    }
    for (const r of ALL_RELICS) {
      const x = d.relics![r] as { name: string; desc: string }
      expect(x.name.length).toBeGreaterThan(2)
      expect(x.desc.length).toBeGreaterThan(10)
    }
    for (const b of ALL_BOSSES) expect(typeof d.bosses![b]).toBe('string')
    for (const w of ALL_WALKERS) expect(typeof d.walkers![w]).toBe('string')
  })

  it('the English copy quotes the numbers the sim actually uses', () => {
    const d = (en as unknown as { legionData: { relics: Record<string, { desc: string }>; traits: Record<string, { l2: string; l4: string }> } }).legionData
    const p = (x: number): string => `${Math.round(x * 100)}%`
    const R = RELIC_NUMBERS
    expect(d.relics.meteor!.desc).toContain(`${R.meteor.count} meteors`)
    expect(d.relics.meteor!.desc).toContain(`${R.meteor.autoAt} s`)
    expect(d.relics.heal!.desc).toContain(p(R.heal.healFrac))
    expect(d.relics.reviveGuard!.desc).toContain(p(R.reviveGuard.hpFrac))
    expect(d.relics.warcry!.desc).toContain(p(R.warcry.dmgBonus))
    expect(d.relics.warcry!.desc).toContain(`${R.warcry.secs} s`)
    expect(d.relics.legionCall!.desc).toContain(`${R.legionCall.at} s, ${R.legionCall.count}`)
    expect(d.relics.executionersMark!.desc).toContain(p(R.executionersMark.dmgTaken - 1))
    expect(d.relics.executionersMark!.desc).toContain(p(R.executionersMark.executeBelow))
    expect(d.traits.sky!.l2).toContain(p(TRAIT_DEFS.sky.l2.critBonus))
    expect(d.traits.frost!.l4).toContain(`${TRAIT_DEFS.frost.l4.at} s`)
    expect(d.traits.void!.l4).toContain(`${TRAIT_DEFS.void.l4.every} s`)
    expect(d.traits.curio!.l2).toContain(`${TRAIT_DEFS.curio.l2.every}nd`)
  })
})

describe('signatures, traits and relics show up in the fight', () => {
  it('starts with a start event, active traits and shields', () => {
    const { events, b } = run(vs([fighter('ember', 2)], arrange([fighter('stone', 2), fighter('stone', 1), fighter('sky', 1), fighter('sky', 1)])))
    expect(events[0]).toEqual({ type: 'start' })
    expect(events.filter((e) => e.type === 'trait')).toEqual([
      { type: 'trait', side: 'player', family: 'stone', level: 2 },
      { type: 'trait', side: 'player', family: 'sky', level: 2 }
    ])
    expect(b.result!.traits.player).toEqual([{ family: 'stone', level: 2 }, { family: 'sky', level: 2 }])
    expect(count(events, (e) => e.type === 'shield')).toBeGreaterThanOrEqual(2)
    expect(b.result!.shieldAbsorbed.player).toBeGreaterThan(0)
  })

  it('each family signature leaves its mark', () => {
    const sig = (f: FamilyId, rank: number, pred: (e: BattleEvent) => boolean): void => {
      const { events } = run(vs([{ kind: 'walker', walker: 'ogre', level: rank + 1 }, { kind: 'walker', walker: 'slime', level: rank }, { kind: 'walker', walker: 'slime', level: rank }], [fighter('stone', rank), fighter(f, rank)]))
      expect(count(events, pred), `${f} r${rank}`).toBeGreaterThan(0)
    }
    sig('ember', 1, (e) => e.type === 'hit' && e.kind === 'burn')
    sig('ember', 3, (e) => e.type === 'hit' && e.kind === 'splash')
    sig('frost', 1, (e) => e.type === 'status' && e.status === 'slow')
    sig('frost', 3, (e) => e.type === 'nova' && e.element === 'ice')
    sig('stone', 1, (e) => e.type === 'knockback')
    sig('sky', 2, (e) => e.type === 'hit' && e.crit)
    sig('void', 1, (e) => e.type === 'hit' && e.kind === 'splash')
    sig('void', 5, (e) => e.type === 'blackHole')
    sig('curio', 1, (e) => e.type === 'chain')
    sig('tide', 1, (e) => e.type === 'heal')
    sig('tide', 3, (e) => e.type === 'hit' && e.kind === 'poison')
    sig('wild', 1, (e) => e.type === 'heal')
  })

  it('ranged units shoot homing projectiles that land as hits; melee lunges', () => {
    const { events, frames } = run(vs([fighter('stone', 1)], [fighter('stone', 1), fighter('sky', 1)]))
    const shots = events.filter((e): e is Extract<BattleEvent, { type: 'shot' }> => e.type === 'shot')
    expect(shots.length).toBeGreaterThan(3)
    expect(shots.every((s) => s.element === FAMILIES.sky.element)).toBe(true)
    expect(count(events, (e) => e.type === 'melee')).toBeGreaterThan(3)
    expect(frames.some((f) => f.some((e) => e.lunge === 1))).toBe(true)
  })

  it('front line forms: melee meets in the middle, ranged holds behind', () => {
    // tank in the front row's centre, artillery in the back row (straight rows since 2026-12-21)
    const rows = [fighter('stone', 3), null, null, null, null, fighter('void', 3)]
    const b = createBattle(vs(rows, rows))
    b.step(0.2)
    for (let i = 0; i < 40; i++) b.step(0.1) // ≈ 4 s in
    const [pTank, pArt, eTank, eArt] = b.entities
    // (the front centre starts at 43 since 2026-12-21: a stone shove can push it back a few points)
    expect(pTank!.x).toBeGreaterThan(36)
    expect(eTank!.x).toBeLessThan(64)
    expect(eTank!.x - pTank!.x).toBeLessThan(MELEE_RANGE + 6) // engaged: a step apart since 2026-12-20, plus a stone shove
    expect(pArt!.x).toBeLessThan(pTank!.x - 8) // artillery stays well behind its tank (even a shoved one)
    expect(eArt!.x).toBeGreaterThan(eTank!.x + 10)
  })

  it('relics: shield crest taunts, warcry roars, legion call summons 3, meteors fall, heal fires', () => {
    const init = vs([fighter('wild', 2), fighter('ember', 2), fighter('curio', 2), fighter('tide', 1), fighter('sky', 2)], LINE)
    init.player.relics = ['shieldCrest', 'warcry', 'legionCall']
    init.enemy.relics = ['meteor', 'heal', 'executionersMark']
    const { events, b } = run(init)
    const relic = (id: string, s: string) => count(events, (e) => e.type === 'relic' && e.relic === id && e.side === s)
    expect(relic('shieldCrest', 'player')).toBe(1)
    expect(count(events, (e) => e.type === 'status' && e.status === 'taunt')).toBe(1)
    expect(b.entities[0]!.status.taunt).toBe(true)
    expect(relic('warcry', 'player')).toBe(1)
    expect(relic('legionCall', 'player')).toBe(1)
    const summon = events.find((e): e is Extract<BattleEvent, { type: 'summon' }> => e.type === 'summon')!
    expect(summon.ids.length).toBe(3)
    for (const id of summon.ids) {
      const e = b.entities.find((x) => x.id === id)!
      expect(e.summoned).toBe(true)
      expect(e.slot).toBe(-1)
    }
    expect(relic('meteor', 'enemy')).toBe(1)
    expect(count(events, (e) => e.type === 'meteor' && e.side === 'enemy')).toBe(5)
    expect(count(events, (e) => e.type === 'hit' && e.kind === 'meteor')).toBeGreaterThan(0)
    expect(relic('heal', 'enemy')).toBe(1)
    expect(relic('executionersMark', 'enemy')).toBe(1)
    expect(count(events, (e) => e.type === 'status' && e.status === 'marked')).toBe(1)
  })

  it('revive guard: the first fallen rises with no death event', () => {
    const init = vs([fighter('ember', 3), fighter('ember', 3)], [fighter('stone', 1), fighter('sky', 1)])
    init.player.relics = ['reviveGuard']
    const { events } = run(init)
    const rev = events.find((e): e is Extract<BattleEvent, { type: 'revive' }> => e.type === 'revive')!
    expect(rev).toBeTruthy()
    const deathsBefore = events.slice(0, events.indexOf(rev)).filter((e) => e.type === 'death' && e.target === rev.target)
    expect(deathsBefore.length).toBe(0)
    expect(count(events, (e) => e.type === 'revive')).toBe(1)
  })

  it('wild 4-trait: the first fallen Wild dies, then sprouts back', () => {
    const wilds = [fighter('wild', 1), fighter('wild', 1), fighter('wild', 1), fighter('wild', 1)]
    const { events } = run(vs([fighter('ember', 3), fighter('ember', 3), fighter('sky', 3)], wilds))
    const rev = events.find((e): e is Extract<BattleEvent, { type: 'revive' }> => e.type === 'revive')!
    expect(rev).toBeTruthy()
    const before = events.slice(0, events.indexOf(rev))
    expect(before.some((e) => e.type === 'death' && e.target === rev.target)).toBe(true)
  })

  it('executioner’s mark executes below its threshold (once, on the marked unit)', () => {
    // Even ranks and many small hits, so a blow lands the mark inside the window
    // (a huge hit can overshoot it straight to 0 — that's a plain kill).
    let executes = 0
    const lines = [
      [fighter('wild', 1), fighter('sky', 1), fighter('sky', 1)],
      [fighter('stone', 1), fighter('wild', 1), fighter('curio', 1), fighter('sky', 1)],
      [fighter('wild', 2), fighter('frost', 1), fighter('tide', 1)]
    ]
    for (const line of lines) {
      for (const seed of [1, 2, 3]) {
        const init = vs([fighter('stone', 1), fighter('ember', 1)], arrange(line), { seed })
        init.player.relics = ['executionersMark']
        const { events } = run(init)
        const marked = events.find((e): e is Extract<BattleEvent, { type: 'status' }> => e.type === 'status' && e.status === 'marked')!
        const ex = events.filter((e): e is Extract<BattleEvent, { type: 'execute' }> => e.type === 'execute')
        expect(ex.length).toBeLessThanOrEqual(1)
        for (const e of ex) expect(e.target).toBe(marked.target)
        executes += ex.length
      }
    }
    expect(executes).toBeGreaterThan(0)
  })

  it('ember 4-trait: burning enemies explode', () => {
    const embers = [fighter('ember', 2), fighter('ember', 2), fighter('ember', 2), fighter('ember', 2)]
    const { events } = run(vs([fighter('stone', 1), fighter('frost', 1), fighter('sky', 1), fighter('tide', 1), fighter('curio', 1)], embers))
    expect(count(events, (e) => e.type === 'hit' && e.kind === 'explode')).toBeGreaterThan(0)
  })

  it('frost 4-trait: a freeze nova at 3 s; void 2-trait: an opening black hole', () => {
    const frosts = arrange([fighter('stone', 2), fighter('frost', 2), fighter('frost', 2), fighter('frost', 2), fighter('frost', 2)])
    const f = run(vs([fighter('stone', 2), fighter('ember', 2), fighter('sky', 2)], frosts))
    expect(count(f.events, (e) => e.type === 'status' && e.status === 'frozen')).toBeGreaterThan(0)
    const voids = arrange([fighter('stone', 2), fighter('void', 2), fighter('void', 2)])
    const v = run(vs([fighter('stone', 2), fighter('ember', 2), fighter('sky', 2)], voids))
    expect(count(v.events, (e) => e.type === 'blackHole' && e.side === 'player')).toBe(1)
  })

  it('sudden death is announced once and ramps', () => {
    const { events, b } = run(vs([fighter('stone', 7)], [fighter('stone', 7)]))
    expect(count(events, (e) => e.type === 'suddenDeath')).toBe(1)
    expect(b.result!.suddenDeath).toBe(true)
    expect(b.result!.duration).toBeGreaterThan(30)
  })

  it('the end event carries the result; mvp names the top damage dealer', () => {
    const { events, b } = run(vs([fighter('ember', 1), fighter('sky', 1)]))
    const end = events[events.length - 1]!
    expect(end).toEqual({ type: 'end', result: b.result })
    const mvp = b.result!.mvp.player!
    const top = b.entities.filter((e) => e.side === 'player')
    expect(top.some((e) => e.id === mvp.entityId)).toBe(true)
    expect(mvp.damage).toBeGreaterThan(0)
  })
})

describe('bosses and walkers', () => {
  const boss = (id: (typeof ALL_BOSSES)[number]): BattleUnitSpec[] => [{ kind: 'boss', boss: id, level: 1 }]

  it('a lone boss stands at BOSS_POS with its render scale', () => {
    const b = createBattle(vs(boss('orc')))
    const e = b.entities.find((x) => x.side === 'enemy')!
    expect(e.x).toBe(76)
    expect(e.y).toBe(52)
    expect(e.scale).toBe(2)
    expect(e.look).toEqual({ kind: 'boss', boss: 'orc' })
  })

  it('slime tower births slimes (max 3 alive)', () => {
    const { events, frames } = run(vs(boss('slime-tower')))
    expect(count(events, (e) => e.type === 'summon' && e.side === 'enemy')).toBeGreaterThanOrEqual(2)
    for (const f of frames) expect(f.filter((e) => e.look.kind === 'walker' && e.alive).length).toBeLessThanOrEqual(3)
    expect(frames.some((f) => f.some((e) => e.look.kind === 'boss' && e.tell > 0))).toBe(true)
  })

  it('orc slams with a tell: stone nova, stuns and knockback', () => {
    const { events, frames } = run(vs(boss('orc')))
    expect(frames.some((f) => f.some((e) => e.look.kind === 'boss' && e.tell > 0.5))).toBe(true)
    expect(count(events, (e) => e.type === 'nova' && e.element === 'stone' && e.side === 'enemy')).toBeGreaterThan(0)
    expect(count(events, (e) => e.type === 'status' && e.status === 'stunned')).toBeGreaterThan(0)
  })

  it('fire dragon breathes a burning cone; silver dragon a slowing one', () => {
    const fire = run(vs(boss('fire-dragon')))
    expect(count(fire.events, (e) => e.type === 'nova' && e.element === 'fire' && e.side === 'enemy')).toBeGreaterThan(0)
    expect(count(fire.events, (e) => e.type === 'hit' && e.kind === 'splash' && e.element === 'fire')).toBeGreaterThan(0)
    const ice = run(vs(boss('silver-dragon')))
    expect(count(ice.events, (e) => e.type === 'nova' && e.element === 'ice' && e.side === 'enemy')).toBeGreaterThan(0)
  })

  it('troll regenerates (heal events on the troll)', () => {
    const { events, b } = run(vs(boss('troll')))
    const trollId = b.entities.find((e) => e.look.kind === 'boss')!.id
    expect(count(events, (e) => e.type === 'heal' && e.target === trollId)).toBeGreaterThan(2)
  })

  it('worm burrows (untargetable) and erupts somewhere else', () => {
    const { events, frames } = run(vs(boss('worm')))
    const burrowFrames = frames.filter((f) => f.some((e) => e.look.kind === 'boss' && e.burrowed))
    expect(burrowFrames.length).toBeGreaterThan(20)
    const before = burrowFrames[0]!.find((e) => e.look.kind === 'boss')!
    const lastBurrow = frames.indexOf(burrowFrames[burrowFrames.length - 1]!)
    const after = frames[lastBurrow + 1]?.find((e) => e.look.kind === 'boss')
    expect(after && Math.abs(after.x - before.x) + Math.abs(after.y - before.y)).toBeGreaterThan(2)
    expect(count(events, (e) => e.type === 'nova' && e.element === 'stone' && e.side === 'enemy')).toBeGreaterThan(0)
  })

  it('dryad heals its friends; walkers render as walkers', () => {
    // the dryad in the back row, behind its brute (straight rows since 2026-12-21)
    const { events, b } = run(vs([{ kind: 'walker', walker: 'ogre', level: 1 }, null, null, { kind: 'walker', walker: 'dryad', level: 1 }]))
    expect(count(events, (e) => e.type === 'nova' && e.element === 'water')).toBeGreaterThan(0)
    expect(b.entities.filter((e) => e.side === 'enemy').every((e) => e.look.kind === 'walker')).toBe(true)
  })
})
