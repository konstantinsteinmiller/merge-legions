import { describe, expect, it } from 'vitest'
import {
  BANDS,
  BOSS_LEAGUE_BONUS_MAX,
  BOSS_LEVEL_BONUS,
  BOT_NAME_STEMS,
  bannerFor,
  bossFor,
  bossLevel,
  bossOpponent,
  bossSide,
  botArmy,
  botName,
  botSide,
  scriptedBand,
  r3Variant,
  scriptedSide,
  skillPower,
  tuneSide
} from '@/game/legion/bots'
import { STARTER_FAMILIES, FAMILY_ORDER, FAMILIES } from '@/game/legion/families'
import { ENEMY_FUSION_FROM_ROUND } from '@/game/legion/shop'
import { LINE_BASE, RELIC_SLOTS } from '@/game/legion/constants'
import { lineTraits, unitPower } from '@/game/legion/stats'
import { ALL_BOSSES, bossLevelForRound } from '@/game/legion/enemies'
import { ALL_RELICS } from '@/game/legion/relics'
import { ALL_RELIC_IDS, STARTER_RELICS } from '@/game/legion/profile'
import { simulateBattle } from '@/game/legion/battle'
import type { BattleSideSpec, BattleUnitSpec, FamilyId, UnitRef } from '@/game/legion/types'

const fighters = (side: BattleSideSpec): UnitRef[] =>
  side.units.filter((u): u is Extract<BattleUnitSpec, { kind: 'fighter' }> => u?.kind === 'fighter').map((u) => ({ family: u.family, rank: u.rank }))

const linePower = (line: (UnitRef | null)[]): number => line.reduce((s, u) => s + (u ? unitPower(u) : 0), 0)

describe('bot names', () => {
  it('are short, deterministic and varied', () => {
    expect(botName(1)).toBe(botName(1))
    const names = new Set<string>()
    for (let s = 0; s < 200; s++) {
      const n = botName(s)
      expect(n).toMatch(/^[A-Z][a-z]+ \d{2,4}$/)
      expect(BOT_NAME_STEMS).toContain(n.split(' ')[0])
      names.add(n)
    }
    expect(names.size).toBeGreaterThan(180)
  })
})

describe('the virtual player (botArmy / botSide)', () => {
  it('is deterministic in its arguments', () => {
    const a = { seed: 9, round: 8, skill: 0.5, families: STARTER_FAMILIES, relicPool: STARTER_RELICS }
    expect(botArmy(a)).toEqual(botArmy(a))
    expect(JSON.stringify(botArmy({ ...a, seed: 10 }))).not.toBe(JSON.stringify(botArmy(a)))
  })

  it('fields a legal army: ≤ 5 line units from its families, ≤ 3 relics, no Soul Pact', () => {
    for (let seed = 0; seed < 40; seed++) {
      for (const round of [1, 4, 9, 14]) {
        const army = botArmy({ seed, round, skill: (seed % 5) / 4, families: STARTER_FAMILIES, relicPool: [...STARTER_RELICS, 'soulPact'] })
        expect(army.line).toHaveLength(LINE_BASE) // bots keep the 5-slot line
        expect(army.line.filter(Boolean).length).toBeGreaterThan(0)
        // its own families, or (round 5+) a fusion of two of them
        const fusionOk = (f: FamilyId): boolean => !!FAMILIES[f].parents && FAMILIES[f].parents!.every((q) => STARTER_FAMILIES.includes(q)) && round >= ENEMY_FUSION_FROM_ROUND
        for (const u of [...army.line, ...army.bench]) if (u && !fusionOk(u.family)) expect(STARTER_FAMILIES).toContain(u.family)
        expect(army.relics.length).toBeLessThanOrEqual(RELIC_SLOTS)
        expect(army.relics).not.toContain('soulPact')
        expect(new Set(army.relics).size).toBe(army.relics.length)
        // Never two mergeable twins left unmerged (greedy merges).
        const all = [...army.line, ...army.bench].filter(Boolean) as UnitRef[]
        const keys = all.filter((u) => u.rank < 5).map((u) => `${u.family}${u.rank}`)
        expect(new Set(keys).size).toBe(keys.length)
      }
    }
  })

  it('grows stronger with rounds and with skill (on average)', () => {
    const avg = (round: number, skill: number) => {
      let sum = 0
      for (let seed = 0; seed < 60; seed++) sum += linePower(botArmy({ seed, round, skill, families: STARTER_FAMILIES }).line)
      return sum / 60
    }
    expect(avg(8, 0.5)).toBeGreaterThan(avg(4, 0.5))
    expect(avg(12, 0.5)).toBeGreaterThan(avg(8, 0.5))
    expect(avg(10, 0.9)).toBeGreaterThan(avg(10, 0.1))
  })

  it('sharp bots lean into line traits more than sloppy ones', () => {
    const traitsOn = (skill: number) => {
      let n = 0
      for (let seed = 0; seed < 80; seed++) {
        n += lineTraits(botArmy({ seed, round: 10, skill, families: STARTER_FAMILIES }).line).filter((t) => t.level > 0).length
      }
      return n / 80
    }
    expect(traitsOn(0.95)).toBeGreaterThan(traitsOn(0.05))
  })

  it('botSide renders the line as corrupted fighters, power = skillPower(skill)', () => {
    const side = botSide({ seed: 3, round: 6, skill: 0.4, families: STARTER_FAMILIES })
    expect(side.power).toBe(skillPower(0.4))
    for (const u of side.units) if (u) expect(u).toMatchObject({ kind: 'fighter', corrupted: true })
  })

  it('skillPower is a small monotone stat dial: 0.92 … 1.08', () => {
    expect(skillPower(0)).toBe(0.92)
    expect(skillPower(0.5)).toBe(1)
    expect(skillPower(1)).toBe(1.08)
    expect(skillPower(-3)).toBe(0.92)
    expect(skillPower(0.7)).toBeGreaterThan(skillPower(0.6))
  })

  it('fights a comparable player army roughly evenly (sanity of the sim pairing)', () => {
    // A bot vs another bot of the same skill: neither side should win ~always.
    let wins = 0
    const N = 40
    for (let seed = 0; seed < N; seed++) {
      const p = botArmy({ seed: seed + 1000, round: 7, skill: 0.5, families: STARTER_FAMILIES })
      const player: BattleSideSpec = { units: p.line.map((u) => (u ? { kind: 'fighter', family: u.family, rank: u.rank } : null)), relics: p.relics }
      const enemy = botSide({ seed, round: 7, skill: 0.5, families: STARTER_FAMILIES })
      if (simulateBattle({ seed, round: 7, player, enemy }).outcome === 'win') wins++
    }
    expect(wins / N).toBeGreaterThan(0.2)
    expect(wins / N).toBeLessThan(0.8)
  })
})

describe('first-run script', () => {
  it('R1 two slimes, R2 slime + caterpillar + goblin', () => {
    expect(scriptedSide(1, 1, STARTER_FAMILIES)!.units).toEqual([
      { kind: 'walker', walker: 'slime', level: 1 }, { kind: 'walker', walker: 'slime', level: 1 }
    ])
    expect(scriptedSide(2, 1, STARTER_FAMILIES)!.units.map((u) => u && u.kind === 'walker' && u.walker)).toEqual(['slime', 'caterpillar', 'goblin'])
  })

  it('R3 is a corrupted Stone front line WITH the Stone trait', () => {
    const side = scriptedSide(3, 1, STARTER_FAMILIES)!
    expect(side.units[0]).toEqual({ kind: 'fighter', family: 'stone', rank: 2, corrupted: true })
    expect(lineTraits(fighters(side))).toContainEqual({ family: 'stone', count: 2, level: 2 })
    expect(side.units.every((u) => !u || (u.kind === 'fighter' && u.corrupted))).toBe(true)
  })

  it('R4 is a (sloppy) bot army; rounds ≥ 5 are not scripted', () => {
    const side = scriptedSide(4, 1, STARTER_FAMILIES)!
    expect(side.units.some((u) => u?.kind === 'fighter')).toBe(true)
    expect(scriptedSide(5, 1, STARTER_FAMILIES)).toBeNull()
    expect(scriptedBand(3)).toEqual(BANDS.ftue3)
    expect(scriptedBand(3, 'loss')).toEqual(BANDS.ftue3)
    expect(scriptedBand(3, 'win')).toEqual(BANDS.ftue3win)
    expect(scriptedBand(2, 'win')).toEqual(BANDS.ftue2) // the variant only touches round 3
    expect(scriptedBand(5)).toBeNull()
  })

  it('bands: R1/R2/R4 wins, R3 and the first boss near-miss losses — every fight ends close (owner 2026-12-21)', () => {
    expect(BANDS.ftue1.want).toBe('win')
    expect(BANDS.ftue2.want).toBe('win')
    expect(BANDS.ftue3).toEqual({ want: 'loss', hpBand: [0.03, 0.12] })
    expect(BANDS.ftue4.want).toBe('win')
    expect(BANDS.firstBoss).toEqual({ want: 'loss', hpBand: [0.03, 0.12] })
    // the winner keeps at most ~15 % HP (round 1 a touch looser: the very first fight)
    for (const k of ['ftue2', 'ftue3', 'ftue4', 'firstBoss', 'warmup', 'mercy'] as const) expect(BANDS[k].hpBand[1]).toBeLessThanOrEqual(0.15)
    expect(BANDS.ftue1.hpBand[1]).toBeLessThanOrEqual(0.2)
  })
})

describe('boss rounds', () => {
  it('run 1 meets slime-tower, orc, fire-dragon; later runs rotate through all six', () => {
    expect([5, 10, 15].map((r) => bossFor(1, r))).toEqual(['slime-tower', 'orc', 'fire-dragon'])
    expect([5, 10, 15].map((r) => bossFor(2, r))).toEqual(['troll', 'worm', 'silver-dragon'])
    const seen = new Set([1, 2].flatMap((run) => [5, 10, 15].map((r) => bossFor(run, r))))
    expect([...seen].sort()).toEqual([...ALL_BOSSES].sort())
  })

  it('a boss + a light walker escort in front, levelled by round and league', () => {
    const s5 = bossSide({ runIndex: 1, round: 5, leagueIndex: 0 })
    expect(s5.units).toHaveLength(2)
    expect(s5.units[0]).toMatchObject({ kind: 'walker', walker: 'slime' })
    expect(s5.units[1]).toEqual({ kind: 'boss', boss: 'slime-tower', level: bossLevel(5, 0) })
    // On top of the battle workstream's floor: the measured per-boss bonus.
    expect(bossLevel(5, 0)).toBeCloseTo(bossLevelForRound(5) + BOSS_LEVEL_BONUS[0]!, 6)
    expect(bossLevel(10, 0)).toBeCloseTo(bossLevelForRound(10) + BOSS_LEVEL_BONUS[1]!, 6)
    // The league bump is small and capped.
    expect(bossLevel(10, 7) - bossLevel(10, 0)).toBeCloseTo(BOSS_LEAGUE_BONUS_MAX, 6)
    // Escorts trail the boss by a level (never below 1).
    expect(s5.units[0]).toMatchObject({ level: Math.max(1, bossLevel(5, 0) - 1) })
    const s10 = bossSide({ runIndex: 1, round: 10, leagueIndex: 2 })
    expect(s10.units.filter((u) => u?.kind === 'walker')).toHaveLength(2)
    expect(s10.units.at(-1)).toMatchObject({ kind: 'boss', boss: 'orc', level: bossLevel(10, 2) })
    expect(bossLevel(10, 2)).toBeGreaterThan(bossLevel(10, 0))
    expect(bossLevel(15, 0)).toBeGreaterThan(bossLevel(10, 0))
  })

  it('boss opponents carry an i18n name key and a boss banner', () => {
    const o = bossOpponent(bossSide({ runIndex: 1, round: 5, leagueIndex: 0 }))
    expect(o).toMatchObject({ source: 'boss', name: 'legionData.bosses.slime-tower', nameIsKey: true, trophies: 0, banner: { kind: 'boss', boss: 'slime-tower' } })
  })
})

describe('banners', () => {
  it('boss > strongest fighter > first walker', () => {
    expect(bannerFor({ units: [{ kind: 'walker', walker: 'goblin', level: 1 }], relics: [] })).toEqual({ kind: 'walker', walker: 'goblin' })
    expect(bannerFor({ units: [{ kind: 'fighter', family: 'ember', rank: 1 }, { kind: 'fighter', family: 'stone', rank: 3 }], relics: [] })).toEqual({ kind: 'fighter', tier: 123 })
  })
})

describe('relic ids', () => {
  it('core\'s relic list matches the battle workstream\'s', () => {
    expect([...ALL_RELIC_IDS].sort()).toEqual([...ALL_RELICS].sort())
    expect(FAMILY_ORDER).toHaveLength(8)
  })
})

describe('tuneSide', () => {
  it('returns a new side with a positive power and leaves the input untouched', () => {
    const side = scriptedSide(1, 1, STARTER_FAMILIES)!
    const copy = JSON.parse(JSON.stringify(side))
    const init = { seed: 5, round: 1, player: { units: [{ kind: 'fighter' as const, family: 'ember' as const, rank: 2 }], relics: [] } }
    const tuned = tuneSide(init, side, BANDS.ftue1)
    expect(side).toEqual(copy)
    expect(tuned.power).toBeGreaterThan(0)
    expect(tuned.units).toEqual(side.units)
  })
})

describe('r3 (round 3: the planned near-miss loss — the A/B ended 2026-12-21)', () => {
  it('is always the loss variant', () => {
    for (let seed = 0; seed < 50; seed++) expect(r3Variant(seed)).toBe('loss')
  })
})
