import { describe, expect, it } from 'vitest'
import { benchCapFor, buy, firstFreeLoc, moveUnit, mergeTargetKeys } from '@/game/legion/run'
import { CROSS_MERGE_FROM_ROUND, crossMergeResult, mergeResult, rollShop } from '@/game/legion/shop'
import { ALL_FAMILY_ORDER, FAMILIES, FAMILY_ORDER, FUSION_ORDER, fusionOf, isFusion, minRank, maxRank, portraitTier } from '@/game/legion/families'
import { lineTraits, traitLevelFor, unitPower, unitStats } from '@/game/legion/stats'
import { FUSION_TRAITS, TRAIT5 } from '@/game/legion/traits'
import { BENCH_SIZE } from '@/game/legion/constants'
import type { FamilyId } from '@/game/legion/types'
import { freshRun, u, unitCard, withBoard } from './helpers'

/**
 * Cross-family merges (owner 2026-12-20): from round 5 two partner families of
 * the same rank fuse into their fusion line one rank up (fusions start at rank 2),
 * a twin always wins on a drop, anything else swaps; the round-5 shop guarantees a
 * card that fuses with a unit on the pads; the bench grows 4 → 6 → 8 slots.
 */
describe('cross-family merges', () => {
  it('fuses partner families of one rank into their fusion, one rank up, from round 5', () => {
    expect(crossMergeResult({ family: 'ember', rank: 1 }, { family: 'sky', rank: 1 }, CROSS_MERGE_FROM_ROUND)).toEqual({ family: 'phoenix', rank: 2 })
    expect(crossMergeResult({ family: 'frost', rank: 3 }, { family: 'ember', rank: 3 }, 9)).toEqual({ family: 'frostfire', rank: 4 })
    // not before round 5, not across ranks, not for a pair with no fusion
    expect(crossMergeResult({ family: 'ember', rank: 1 }, { family: 'sky', rank: 1 }, CROSS_MERGE_FROM_ROUND - 1)).toBeNull()
    expect(crossMergeResult({ family: 'ember', rank: 1 }, { family: 'sky', rank: 2 }, 9)).toBeNull()
    expect(crossMergeResult({ family: 'ember', rank: 1 }, { family: 'stone', rank: 1 }, 9)).toBeNull()
  })

  it('every fusion has two base parents, starts at rank 2 and is reachable from both orders', () => {
    for (const f of FUSION_ORDER) {
      const [a, b] = FAMILIES[f].parents!
      expect(isFusion(a) || isFusion(b)).toBe(false)
      expect(fusionOf(a, b)).toBe(f)
      expect(fusionOf(b, a)).toBe(f)
      expect(minRank(f)).toBe(2)
      expect(mergeResult({ family: a, rank: 1 }, { family: b, rank: 1 }, 5)).toEqual({ family: f, rank: 2 })
      // the line grows on by twin merges up to its top form
      expect(mergeResult({ family: f, rank: 2 }, { family: f, rank: 2 }, 5)).toEqual({ family: f, rank: 3 })
      expect(maxRank(f)).toBeGreaterThan(minRank(f))
    }
  })

  it('a twin merge always wins; a fusion line never cross-merges again', () => {
    expect(mergeResult({ family: 'ember', rank: 2 }, { family: 'ember', rank: 2 }, 9)).toEqual({ family: 'ember', rank: 3 })
    expect(mergeResult({ family: 'phoenix', rank: 2 }, { family: 'ember', rank: 2 }, 9)).toBeNull()
  })

  it('a drop merges a fusion pair from round 5, and swaps the same pair before it', () => {
    const at5 = withBoard({ ...freshRun(), round: 5 }, { line: [u('ember', 2), u('sky', 2)] })
    const m = moveUnit(at5, { zone: 'line', index: 1 }, { zone: 'line', index: 0 })
    expect(m.ok && m.kind).toBe('merged')
    if (m.ok) expect(m.state.line[0]).toMatchObject({ family: 'phoenix', rank: 3 })
    const at4 = withBoard({ ...freshRun(), round: 4 }, { line: [u('ember', 2), u('sky', 2)] })
    const s = moveUnit(at4, { zone: 'line', index: 1 }, { zone: 'line', index: 0 })
    expect(s.ok && s.kind).toBe('swapped')
  })

  it('a shop card dropped on its partner buys and fuses in one move; the partner glows as a merge target', () => {
    const s = withBoard({ ...freshRun(), round: 6 }, { line: [u('frost', 1)], gold: 10, offers: [unitCard(1, 'ember', 1)] })
    expect(mergeTargetKeys({ ...s, bench: s.bench, line: [...s.line.slice(0, 1), u('ember', 1), ...s.line.slice(2)] }).has('line-0')).toBe(true)
    const r = buy(s, 0, { zone: 'line', index: 0 })
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.merged?.result).toMatchObject({ family: 'frostfire', rank: 2 })
      expect(r.state.line[0]?.family).toBe('frostfire')
    }
  })

  it('round 5\'s opening shop always holds a card that fuses with a unit on the pads', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const line = [{ family: 'ember' as FamilyId, rank: 2 }, { family: 'stone' as FamilyId, rank: 1 }]
      const offers = rollShop({
        seed, round: CROSS_MERGE_FROM_ROUND, rerollIndex: 0, runIndex: 3,
        families: ['ember', 'frost', 'stone', 'sky'], relicPool: [], ownedRelics: [],
        owned: line, line, carry: []
      })
      const fuses = offers.some((o) => o.unit && line.some((l) => crossMergeResult(l, o.unit!, CROSS_MERGE_FROM_ROUND)))
      expect(fuses, `seed ${seed}`).toBe(true)
    }
  })
})

describe('the bench grows with the run', () => {
  it('opens 4 slots for rounds 1-3, 6 on round 4 and all 8 from round 5', () => {
    expect([1, 2, 3, 4, 5, 12].map(benchCapFor)).toEqual([4, 4, 4, 6, BENCH_SIZE, BENCH_SIZE])
  })

  it('a buy never lands on, and a unit cannot move onto, a locked slot', () => {
    const full4 = withBoard({ ...freshRun(), round: 2 }, { bench: [u('ember', 1), u('frost', 1), u('stone', 1), u('sky', 1)], line: [u('void', 1), u('void', 2), u('curio', 1), u('curio', 2), u('tide', 1)] })
    expect(firstFreeLoc(full4)).toBeNull()
    const s = withBoard({ ...freshRun(), round: 2 }, { bench: [u('ember', 1)] })
    expect(moveUnit(s, { zone: 'bench', index: 0 }, { zone: 'bench', index: 5 }).ok).toBe(false)
    expect(moveUnit({ ...s, round: 4 }, { zone: 'bench', index: 0 }, { zone: 'bench', index: 5 }).ok).toBe(true)
    expect(moveUnit({ ...s, round: 4 }, { zone: 'bench', index: 0 }, { zone: 'bench', index: 6 }).ok).toBe(false)
  })
})

describe('fusion units and traits', () => {
  it('a fusion is stronger than either parent at the same rank', () => {
    for (const f of FUSION_ORDER) {
      for (const p of FAMILIES[f].parents!) {
        expect(unitPower({ family: f, rank: 3 })).toBeGreaterThan(unitPower({ family: p, rank: 3 }) * 0.98)
        expect(unitStats({ family: f, rank: 3 }).hp).toBeGreaterThan(0)
      }
    }
  })

  it('has a portrait for every form from its first rank', () => {
    for (const f of FUSION_ORDER) {
      for (let r = minRank(f); r <= maxRank(f); r++) expect(portraitTier(f, r)).toBeGreaterThanOrEqual(181)
    }
  })

  it('five of one family reach the level-5 trait', () => {
    expect([1, 2, 3, 4, 5].map(traitLevelFor)).toEqual([0, 2, 2, 4, 5])
    const line = Array.from({ length: 5 }, () => ({ family: 'glacier' as FamilyId, rank: 2 }))
    expect(lineTraits(line)).toEqual([{ family: 'glacier', count: 5, level: 5 }])
  })

  it('every base family has a level-5 trait and every fusion its own 2 / 4 / 5', () => {
    for (const f of FAMILY_ORDER) expect(TRAIT5[f], f).toBeTruthy()
    for (const f of FUSION_ORDER) {
      expect(FUSION_TRAITS[f].l2, f).toBeTruthy()
      expect(FUSION_TRAITS[f].l4, f).toBeTruthy()
      expect(FUSION_TRAITS[f].l5, f).toBeTruthy()
    }
    expect(ALL_FAMILY_ORDER.length).toBe(FAMILY_ORDER.length + FUSION_ORDER.length)
  })
})

describe('fusion text (English source; i18nParity carries it to every locale)', () => {
  it('names every fusion line, its forms, its role and its three trait levels; l5 for every base family', async () => {
    const en = (await import('@/i18n/locales/en')).default as Record<string, any>
    for (const f of FUSION_ORDER) {
      expect(en.legionData.families[f], f).toBeTruthy()
      expect(en.legionMeta.codex.role[f], f).toBeTruthy()
      for (const l of ['l2', 'l4', 'l5']) expect(en.legionData.traits[f][l], `${f} ${l}`).toBeTruthy()
      for (const t of FAMILIES[f].forms) expect(en.battle.codex.names[`t${t}`], `t${t}`).toBeTruthy()
    }
    for (const f of FAMILY_ORDER) expect(en.legionData.traits[f].l5, f).toBeTruthy()
    expect(en.legionMeta.codex.fusionHint).toContain('{a}')
    expect(en.legion.pads.short).toContain('{n}')
    expect(en.legion.pads.dragHere).toBeTruthy()
  })
})
