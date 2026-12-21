import { describe, expect, it } from 'vitest'
import {
  AD_REROLLS_PER_RUN,
  adRerollEligible,
  applyBattleResult,
  battleInitFor,
  battleSeed,
  beginBattle,
  buy,
  buyRelic,
  canFight,
  closeRecap,
  endRun,
  grantSecondChance,
  lineTraitCounts,
  mergeTargetKeys,
  moveUnit,
  newRun,
  isBattleFirst,
  parseLocKey,
  playerSide,
  recordInput,
  reroll,
  sanitizeRun,
  sell,
  soulPact,
  soulPactDonor,
  toggleFreeze,
  trailingStreak,
  SHOW_OFF_HP_SCALE,
  SHOW_OFF_OFFER
} from '@/game/legion/run'
import { BENCH_SIZE, goldForRound, unitCost, LINE_BASE, LINE_SIZE, RELIC_SLOTS, REROLL_COST, START_LIVES, WINS_TO_CROWN } from '@/game/legion/constants'
import { hashSeed } from '@/game/legion/rng'
import type { OpponentInfo, RunState } from '@/game/legion/types'
import { STARTER_CTX, deepFreeze, freshRun, relicCard, u, unitCard, withBoard } from './helpers'

const OPP: OpponentInfo = {
  source: 'bot', name: 'Varn 12', trophies: 3,
  side: { units: [{ kind: 'walker', walker: 'slime', level: 1 }], relics: [] },
  banner: { kind: 'walker', walker: 'slime' }
}
const BOSS_OPP: OpponentInfo = {
  source: 'boss', name: 'legionData.bosses.slime-tower', nameIsKey: true, trophies: 0,
  side: { units: [{ kind: 'boss', boss: 'slime-tower', level: 5 }], relics: [] },
  banner: { kind: 'boss', boss: 'slime-tower' }
}

/** Put a run into the battle phase of `round` with a unit in the line. */
const inBattle = (base: RunState, round: number, opp: OpponentInfo = OPP): RunState => {
  const s = withBoard({ ...base, round }, { line: [u('ember', 2)] })
  const r = beginBattle(s, opp)
  if (!r.ok) throw new Error('beginBattle failed: ' + r.reason)
  return r.state
}

const fightAndApply = (s: RunState, outcome: 'win' | 'loss' | 'draw', opp: OpponentInfo = OPP) => {
  const b = beginBattle(withBoard(s, { line: s.line.some(Boolean) ? s.line : [u('ember', 1)] }), opp)
  if (!b.ok) throw new Error(b.reason)
  const r = applyBattleResult(b.state, { outcome }, STARTER_CTX)
  if (!r.ok) throw new Error(r.reason)
  return r
}

describe('newRun / openShop', () => {
  it('starts in round 1 shop with full gold, 5 hearts and empty board', () => {
    const s = freshRun()
    expect(s.phase).toBe('shop')
    expect(s.round).toBe(1)
    expect(s.gold).toBe(goldForRound(1))
    expect(s.lives).toBe(START_LIVES)
    expect(s.bench).toHaveLength(BENCH_SIZE)
    expect(s.line).toHaveLength(LINE_BASE) // the 6th slot opens after the first won run
    expect(s.bench.every((x) => x === null)).toBe(true)
    expect(s.shop.offers).toHaveLength(3)
    expect(s.adRerolls).toBe(0)
  })

  it('the prologue free card (#16): a tap, a bench drop or a drop on the twin all merge it into the line Mote', () => {
    const s = newRun({ runIndex: 1, seed: 99, runId: 'r1', ctx: STARTER_CTX })
    for (const to of [undefined, { zone: 'bench' as const, index: 2 }, { zone: 'line' as const, index: 0 }]) {
      const r = buy(s, 0, to)
      expect(r.ok).toBe(true)
      if (!r.ok) continue
      expect(r.merged?.at).toEqual({ zone: 'line', index: 0 })
      expect(r.state.line[0]).toMatchObject({ family: 'ember', rank: 2 })
      expect(r.state.bench.every((u) => u === null)).toBe(true)
      expect(r.state.gold).toBe(0)
      expect(r.state.shop.offers[0]!.sold).toBe(true)
      expect(canFight(r.state)).toBe(true)
    }
    // an empty line slot is still a legal drop (the fight is then two T1 Motes beside the lent Stones)
    const placed = buy(s, 0, { zone: 'line', index: 3 })
    expect(placed.ok && placed.merged).toBe(null)
  })

  it('the first run opens on the show-off prologue: a T1 Ember + two lent Stones, one free twin card, no gold — then round 1 with only the Mote kept as a gift', () => {
    const s = newRun({ runIndex: 1, seed: 99, runId: 'r1', ctx: STARTER_CTX })
    expect(s.phase).toBe('shop')
    expect(s.round).toBe(1)
    expect(s.gold).toBe(0)
    expect(s.showOff).toBe(true)
    expect(s.shop.offers).toEqual([SHOW_OFF_OFFER])
    expect(s.line.map((u) => (u ? { family: u.family, rank: u.rank } : null))).toEqual([
      { family: 'ember', rank: 1 }, { family: 'stone', rank: 1 }, { family: 'stone', rank: 2 }, null, null
    ])
    expect(s.bench.every((x) => x === null)).toBe(true)
    expect(isBattleFirst(s)).toBe(true)
    // Won: no win, no heart; closing the recap opens round 1 (two Motes + a Frost) with the gift Mote still on the line.
    const won = applyBattleResult(inBattle(s, 1), { outcome: 'win' }, STARTER_CTX)
    expect(won.ok && won.state.wins).toBe(0)
    const c = won.ok ? closeRecap(won.state, STARTER_CTX) : null
    expect(c?.ok).toBe(true)
    if (!c?.ok) return
    expect(c.state).toMatchObject({ round: 1, wins: 0, lives: START_LIVES, phase: 'shop', history: [] })
    expect(c.state.showOff).toBeUndefined()
    expect(c.state.shop.offers.map((o) => o.unit)).toEqual([{ family: 'ember', rank: 1 }, { family: 'ember', rank: 1 }, { family: 'frost', rank: 1 }])
    // idea 2 (0.6.1): the lent Stones go home, the Mote stays
    expect(c.state.line).toEqual(won.ok ? [won.state.line[0], null, null, null, null] : null)
    expect(s.line.map((u) => (u ? { family: u.family, rank: u.rank } : null))).toEqual([
      { family: 'ember', rank: 1 }, { family: 'stone', rank: 1 }, { family: 'stone', rank: 2 }, null, null
    ])
    expect(c.state.bench.every((u) => u === null)).toBe(true)
    // The prologue lends its meteor only to itself.
    expect(playerSide(s)).toMatchObject({ relics: ['meteor'], meteorAim: 0.35, hpScale: SHOW_OFF_HP_SCALE })
    expect(playerSide(c.state).relics).toEqual([])
    expect(playerSide(c.state).meteorAim).toBeUndefined()
    expect(isBattleFirst(c.state)).toBe(false)
    // Even a lost show-off costs nothing.
    const lost = applyBattleResult(inBattle(s, 1), { outcome: 'loss' }, STARTER_CTX)
    expect(lost).toMatchObject({ ok: true, lifeLost: false, forgiven: false })
    expect(lost.state.forgivenLoss).toBe(false)
    expect(isBattleFirst(freshRun())).toBe(false)
  })

  it('unspent gold carries into the next shop, on top of its income', () => {
    let s = inBattle(withBoard(freshRun(), { gold: 7 }), 1)
    const a = applyBattleResult(s, { outcome: 'win' }, STARTER_CTX)
    expect(a.ok).toBe(true)
    s = a.state
    const c = closeRecap(s, STARTER_CTX)
    expect(c.ok && c.state.gold).toBe(7 + goldForRound(2))
    expect(c.ok && c.state.round).toBe(2)
  })
})

describe('buy', () => {
  it('lands on the first empty bench slot, spends the cost, marks the card sold', () => {
    const s = deepFreeze(freshRun())
    const r = buy(s, 0)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.to).toEqual({ zone: 'bench', index: 0 })
    expect(r.state.bench[0]).toMatchObject(s.shop.offers[0]!.unit!)
    expect(r.state.gold).toBe(goldForRound(1) - unitCost(s.shop.offers[0]!.unit!.rank))
    expect(r.state.shop.offers[0]!.sold).toBe(true)
    // The card row keeps its shape (positions never jump).
    expect(r.state.shop.offers).toHaveLength(s.shop.offers.length)
    expect(r.merged).toBeNull()
  })

  it('falls back to the first empty line slot when the bench is full', () => {
    const bench = Array.from({ length: BENCH_SIZE }, (_, i) => u(i % 2 ? 'frost' : 'stone', 1 + (i % 3)))
    const s = deepFreeze(withBoard(freshRun(), { bench, line: [u('sky', 1)] }))
    const r = buy(s, 0)
    expect(r.ok && r.to).toEqual({ zone: 'line', index: 1 })
  })

  it('is blocked with "full" when bench and line are full, and "gold" when short', () => {
    const bench = Array.from({ length: BENCH_SIZE }, () => u('stone', 2))
    const line = Array.from({ length: LINE_SIZE }, () => u('frost', 2))
    const full = deepFreeze(withBoard(freshRun(), { bench, line }))
    const r = buy(full, 0)
    expect(r).toMatchObject({ ok: false, reason: 'full' })
    expect(r.state).toBe(full)
    const poor = deepFreeze(withBoard(freshRun(), { gold: 0 }))
    expect(buy(poor, 0)).toMatchObject({ ok: false, reason: 'gold' })
  })

  it('an explicit drop onto an identical unit buys AND merges into that slot', () => {
    const s = deepFreeze(withBoard(freshRun(), { line: [u('ember', 1)], offers: [unitCard(1, 'ember', 1)] }))
    const r = buy(s, 0, { zone: 'line', index: 0 })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.merged?.result).toMatchObject({ family: 'ember', rank: 2 })
    expect(r.merged?.at).toEqual({ zone: 'line', index: 0 })
    expect(r.state.line[0]).toMatchObject({ family: 'ember', rank: 2 })
    expect(r.state.bench.every((x) => x === null)).toBe(true)
    // Fresh uid for the new form.
    expect(r.state.line[0]!.uid).not.toBe(s.line[0]!.uid)
  })

  it('an explicit drop onto an empty slot places there; onto a different unit is refused', () => {
    const s = deepFreeze(withBoard(freshRun(), { bench: [u('frost', 1)], offers: [unitCard(1, 'ember', 1)] }))
    expect(buy(s, 0, { zone: 'line', index: 3 })).toMatchObject({ ok: true, to: { zone: 'line', index: 3 } })
    expect(buy(s, 0, { zone: 'bench', index: 0 })).toMatchObject({ ok: false, reason: 'mismatch' })
  })

  it('refuses a buy-merge onto a capstone twin', () => {
    const s = withBoard(freshRun(), { line: [u('ember', 10)], offers: [unitCard(1, 'ember', 10)] })
    expect(buy(s, 0, { zone: 'line', index: 0 })).toMatchObject({ ok: false, reason: 'maxRank' })
  })

  it('refuses sold cards, relic cards and out-of-range indices', () => {
    const s = withBoard(freshRun(), { offers: [unitCard(1, 'ember', 1, { sold: true }), relicCard(2, 'meteor')] })
    expect(buy(s, 0)).toMatchObject({ ok: false, reason: 'sold' })
    expect(buy(s, 1)).toMatchObject({ ok: false, reason: 'badOffer' })
    expect(buy(s, 9)).toMatchObject({ ok: false, reason: 'badOffer' })
    expect(buy(s, -1)).toMatchObject({ ok: false, reason: 'badOffer' })
  })

  it('only in the shop phase', () => {
    const s = inBattle(freshRun(), 1)
    expect(buy(s, 0)).toMatchObject({ ok: false, reason: 'phase' })
  })
})

describe('buyRelic', () => {
  it('buys into the relic strip for RELIC_COST', () => {
    const s = deepFreeze(withBoard(freshRun(), { gold: 10, offers: [relicCard(1, 'meteor')] }))
    const r = buyRelic(s, 0)
    expect(r).toMatchObject({ ok: true, relic: 'meteor' })
    expect(r.state.relics).toEqual(['meteor'])
    expect(r.state.gold).toBe(s.gold - 5)
  })

  it('blocks owned relics, full slots, short gold and Soul Pact', () => {
    const base = freshRun()
    expect(buyRelic(withBoard(base, { relics: ['meteor'], offers: [relicCard(1, 'meteor')] }), 0)).toMatchObject({ reason: 'owned' })
    expect(buyRelic(withBoard(base, { relics: ['heal', 'warcry', 'shieldCrest'], offers: [relicCard(1, 'meteor')] }), 0)).toMatchObject({ reason: 'relicSlots' })
    expect(buyRelic(withBoard(base, { gold: 4, offers: [relicCard(1, 'meteor')] }), 0)).toMatchObject({ reason: 'gold' })
    expect(buyRelic(withBoard(base, { offers: [relicCard(1, 'soulPact')] }), 0)).toMatchObject({ reason: 'badOffer' })
    expect(RELIC_SLOTS).toBe(3)
  })
})

describe('soulPact', () => {
  it('turns the weakest other unit (bench first) into a copy of the target with a new uid', () => {
    const target = u('void', 4)
    const weakBench = u('frost', 1)
    const weakLine = u('stone', 1)
    const s = deepFreeze(withBoard(freshRun(), {
      gold: 10,
      bench: [u('sky', 2), weakBench],
      line: [target, weakLine],
      offers: [relicCard(1, 'soulPact')]
    }))
    const r = soulPact(s, 0, { zone: 'line', index: 0 })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.replaced).toEqual(weakBench)
    expect(r.at).toEqual({ zone: 'bench', index: 1 })
    expect(r.state.bench[1]).toMatchObject({ family: 'void', rank: 4 })
    expect(r.state.bench[1]!.uid).not.toBe(weakBench.uid)
    expect(r.state.bench[1]!.uid).not.toBe(target.uid)
    expect(r.state.gold).toBe(s.gold - 5)
    expect(r.state.relics).toEqual([]) // instant, never takes a slot
    expect(r.state.shop.offers[0]!.sold).toBe(true)
  })

  it('takes the line from the back when the bench has nothing weaker', () => {
    const s = withBoard(freshRun(), { line: [u('ember', 3), u('frost', 1), u('stone', 1)], offers: [relicCard(1, 'soulPact')] })
    expect(soulPactDonor(s, { zone: 'line', index: 0 })?.loc).toEqual({ zone: 'line', index: 2 })
  })

  it('skips units that already are the target\'s twin, and never downgrades', () => {
    const s = withBoard(freshRun(), { gold: 10, bench: [u('ember', 2), u('frost', 3)], line: [u('ember', 2)], offers: [relicCard(1, 'soulPact')] })
    // Weakest non-twin of the ember r2 is the frost r3 — a downgrade → refused.
    expect(soulPact(s, 0, { zone: 'line', index: 0 })).toMatchObject({ ok: false, reason: 'noDonor' })
    // Onto the frost r3: the ember r2 (weakest) becomes a frost r3.
    const r = soulPact(s, 0, { zone: 'bench', index: 1 })
    expect(r.ok && r.at).toEqual({ zone: 'bench', index: 0 })
  })

  it('needs a target unit, a donor, gold and the Soul Pact card', () => {
    const lone = withBoard(freshRun(), { gold: 10, line: [u('ember', 2)], offers: [relicCard(1, 'soulPact'), relicCard(2, 'meteor')] })
    expect(soulPact(lone, 0, { zone: 'line', index: 0 })).toMatchObject({ reason: 'noDonor' })
    expect(soulPact(lone, 0, { zone: 'bench', index: 0 })).toMatchObject({ reason: 'badLoc' })
    expect(soulPact(lone, 1, { zone: 'line', index: 0 })).toMatchObject({ reason: 'badOffer' })
    const poor = withBoard(freshRun(), { gold: 1, line: [u('ember', 2), u('frost', 1)], offers: [relicCard(1, 'soulPact')] })
    expect(soulPact(poor, 0, { zone: 'line', index: 0 })).toMatchObject({ reason: 'gold' })
  })
})

describe('moveUnit', () => {
  it('moves to an empty slot (bench → line = a placement)', () => {
    const a = u('ember', 1)
    const s = deepFreeze(withBoard(freshRun(), { bench: [a] }))
    const r = moveUnit(s, { zone: 'bench', index: 0 }, { zone: 'line', index: 0 })
    expect(r).toMatchObject({ ok: true, kind: 'moved' })
    expect(r.state.line[0]).toEqual(a)
    expect(r.state.bench[0]).toBeNull()
  })

  it('merges identical units into the TARGET location', () => {
    const s = deepFreeze(withBoard(freshRun(), { bench: [u('frost', 2)], line: [null, u('frost', 2)] }))
    const r = moveUnit(s, { zone: 'bench', index: 0 }, { zone: 'line', index: 1 })
    expect(r).toMatchObject({ ok: true, kind: 'merged' })
    if (!r.ok) return
    expect(r.state.line[1]).toMatchObject({ family: 'frost', rank: 3 })
    expect(r.state.bench[0]).toBeNull()
    expect(r.merged?.at).toEqual({ zone: 'line', index: 1 })
  })

  it('refuses a capstone merge', () => {
    const s = withBoard(freshRun(), { bench: [u('sky', 10), u('sky', 10)] })
    expect(moveUnit(s, { zone: 'bench', index: 0 }, { zone: 'bench', index: 1 })).toMatchObject({ ok: false, reason: 'maxRank' })
  })

  it('swaps different units: line ↔ line and bench ↔ line', () => {
    const a = u('stone', 2)
    const b = u('frost', 1)
    const c = u('sky', 1)
    const s = deepFreeze(withBoard(freshRun(), { bench: [c], line: [a, b] }))
    const r1 = moveUnit(s, { zone: 'line', index: 0 }, { zone: 'line', index: 1 })
    expect(r1).toMatchObject({ ok: true, kind: 'swapped', displaced: b })
    expect(r1.state.line[0]).toEqual(b)
    expect(r1.state.line[1]).toEqual(a)
    const r2 = moveUnit(s, { zone: 'bench', index: 0 }, { zone: 'line', index: 0 })
    expect(r2).toMatchObject({ ok: true, kind: 'swapped' })
    expect(r2.state.line[0]).toEqual(c)
    expect(r2.state.bench[0]).toEqual(a)
  })

  it('the 6th line slot: padlocked on a 5-slot run, open once a run was won (lineSlots 6)', () => {
    const five = withBoard(freshRun(), { bench: [u('ember', 1)] })
    expect(five.line).toHaveLength(LINE_BASE)
    expect(moveUnit(five, { zone: 'bench', index: 0 }, { zone: 'line', index: 5 })).toMatchObject({ reason: 'badLoc' })
    const six = newRun({ runIndex: 3, seed: 7, runId: 'six', ctx: STARTER_CTX, lineSlots: 6 })
    expect(six.line).toHaveLength(LINE_SIZE)
    const s6 = withBoard(six, { bench: [u('ember', 1)] })
    const moved = moveUnit(s6, { zone: 'bench', index: 0 }, { zone: 'line', index: 5 })
    expect(moved.ok).toBe(true)
    // a save keeps its 6 slots; an old 5-slot save stays 5
    expect(sanitizeRun(JSON.parse(JSON.stringify(moved.state)))!.line).toHaveLength(LINE_SIZE)
    expect(sanitizeRun(JSON.parse(JSON.stringify(five)))!.line).toHaveLength(LINE_BASE)
    // lineSlots is clamped to 5..6
    expect(newRun({ runIndex: 3, seed: 7, runId: 'x', ctx: STARTER_CTX, lineSlots: 9 }).line).toHaveLength(LINE_SIZE)
  })

  it('refuses empty sources, same-slot drops and out-of-range slots', () => {
    const s = withBoard(freshRun(), { bench: [u('ember', 1)] })
    expect(moveUnit(s, { zone: 'bench', index: 1 }, { zone: 'bench', index: 2 })).toMatchObject({ reason: 'badLoc' })
    expect(moveUnit(s, { zone: 'bench', index: 0 }, { zone: 'bench', index: 0 })).toMatchObject({ reason: 'badLoc' })
    expect(moveUnit(s, { zone: 'bench', index: 0 }, { zone: 'line', index: LINE_SIZE })).toMatchObject({ reason: 'badLoc' })
  })
})

describe('sell', () => {
  it('refunds sellValue(rank) and frees the slot', () => {
    const s = deepFreeze(withBoard(freshRun(), { gold: 0, line: [u('void', 3)] }))
    const r = sell(s, { zone: 'line', index: 0 })
    expect(r).toMatchObject({ ok: true, gold: 3 })
    expect(r.state.gold).toBe(3)
    expect(r.state.line[0]).toBeNull()
    expect(sell(s, { zone: 'bench', index: 0 })).toMatchObject({ ok: false, reason: 'badLoc' })
  })
})

describe('reroll', () => {
  it('costs REROLL_COST, rolls a new deterministic shop and counts the reroll', () => {
    const s = deepFreeze(freshRun())
    const r = reroll(s, STARTER_CTX)
    expect(r).toMatchObject({ ok: true, paidWith: 'gold' })
    expect(r.state.gold).toBe(goldForRound(1) - REROLL_COST)
    expect(r.state.shop.rerolls).toBe(1)
    expect(r.state.shop.offers.map((o) => o.id)).not.toEqual(s.shop.offers.map((o) => o.id))
    // Deterministic: the same state rerolls the same way.
    expect(reroll(s, STARTER_CTX).state.shop).toEqual(r.state.shop)
  })

  it('keeps frozen cards through a reroll', () => {
    const f = toggleFreeze(freshRun(), 1)
    expect(f).toMatchObject({ ok: true, frozen: true })
    const r = reroll(f.state, STARTER_CTX)
    expect(r.state.shop.offers[1]).toEqual(f.state.shop.offers[1])
  })

  it('is blocked without gold', () => {
    expect(reroll(withBoard(freshRun(), { gold: 0 }), STARTER_CTX)).toMatchObject({ ok: false, reason: 'gold' })
  })

  it('ad reroll: free, once per shop, AD_REROLLS_PER_RUN per run', () => {
    let s = withBoard(freshRun(), { gold: 0 })
    expect(adRerollEligible(s)).toBe(true)
    const a = reroll(s, STARTER_CTX, { ad: true })
    expect(a).toMatchObject({ ok: true, paidWith: 'ad' })
    expect(a.state.gold).toBe(0)
    expect(a.state.shop.adRerollUsed).toBe(true)
    expect(adRerollEligible(a.state)).toBe(false)
    expect(reroll(a.state, STARTER_CTX, { ad: true })).toMatchObject({ ok: false, reason: 'adUsed' })
    // Next shops: one each until the per-run cap.
    s = a.state
    for (let i = 1; i < AD_REROLLS_PER_RUN; i++) {
      s = { ...s, shop: { ...s.shop, adRerollUsed: false } }
      const r = reroll(s, STARTER_CTX, { ad: true })
      expect(r.ok).toBe(true)
      s = r.state
    }
    expect(s.adRerolls).toBe(AD_REROLLS_PER_RUN)
    expect(reroll({ ...s, shop: { ...s.shop, adRerollUsed: false } }, STARTER_CTX, { ad: true })).toMatchObject({ ok: false, reason: 'adCap' })
  })

  it('ad reroll eligibility requires gold below the reroll price', () => {
    expect(adRerollEligible(freshRun())).toBe(false)
  })
})

describe('toggleFreeze', () => {
  it('toggles unsold cards only', () => {
    const s = deepFreeze(freshRun())
    const on = toggleFreeze(s, 0)
    expect(on).toMatchObject({ ok: true, frozen: true })
    const off = toggleFreeze(on.state, 0)
    expect(off).toMatchObject({ ok: true, frozen: false })
    const sold = buy(s, 0)
    expect(toggleFreeze(sold.state, 0)).toMatchObject({ ok: false, reason: 'sold' })
  })

  it('frozen cards carry into the next round in place', () => {
    let s = toggleFreeze(freshRun(), 2).state
    const frozenCard = s.shop.offers[2]
    s = withBoard(s, { line: [u('ember', 1)] })
    s = beginBattle(s, OPP).state
    s = applyBattleResult(s, { outcome: 'win' }, STARTER_CTX).state
    const next = closeRecap(s, STARTER_CTX)
    expect(next.ok && next.state.shop.offers[2]).toEqual(frozenCard)
  })
})

describe('fight prep', () => {
  it('needs at least one unit in the line (bench units do not fight)', () => {
    const s = withBoard(freshRun(), { bench: [u('ember', 1)] })
    expect(canFight(s)).toBe(false)
    expect(beginBattle(s, OPP)).toMatchObject({ ok: false, reason: 'emptyLine' })
    const t = withBoard(s, { line: [null, null, u('frost', 1)] })
    expect(canFight(t)).toBe(true)
    const b = beginBattle(deepFreeze(t), OPP)
    expect(b.ok && b.state.phase).toBe('battle')
    expect(b.state.opponent).toEqual(OPP)
  })

  it('builds the battle init from the line + relics, seeded by hashSeed(seed, round, "battle")', () => {
    const s = beginBattle(withBoard(freshRun(), { line: [u('ember', 2), null, u('frost', 1)], relics: ['meteor'] }), OPP).state
    const init = battleInitFor(s)!
    expect(init.seed).toBe(hashSeed(s.seed, s.round, 'battle'))
    expect(init.seed).toBe(battleSeed(s))
    expect(init.round).toBe(1)
    expect(init.player).toEqual(playerSide(s))
    expect(init.player.units).toEqual([{ kind: 'fighter', family: 'ember', rank: 2 }, null, { kind: 'fighter', family: 'frost', rank: 1 }, null, null])
    expect(init.player.relics).toEqual(['meteor'])
    expect(init.enemy).toBe(OPP.side)
  })

  it('records meteor inputs only during a battle', () => {
    const s = inBattle(freshRun(), 1)
    const r = recordInput(s, { step: 45, action: 'meteor' })
    expect(r.ok && r.state.battleInputs).toEqual([{ step: 45, action: 'meteor' }])
    expect(recordInput(freshRun(), { step: 1, action: 'meteor' }).ok).toBe(false)
  })
})

describe('applyBattleResult', () => {
  it('a win adds a win, no heart change, a history record, → recap', () => {
    const s = deepFreeze(inBattle(freshRun(), 2))
    const r = applyBattleResult(s, { outcome: 'win' }, STARTER_CTX)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.state.wins).toBe(1)
    expect(r.state.lives).toBe(START_LIVES)
    expect(r.state.phase).toBe('recap')
    expect(r.record).toEqual({ round: 2, outcome: 'win', opponent: { source: 'bot', name: 'Varn 12', trophies: 3 }, lifeLost: false, bossRound: false })
    expect(r.state.history).toEqual([r.record])
  })

  it('a loss costs a heart; a draw costs nothing and wins nothing', () => {
    const loss = applyBattleResult(inBattle(freshRun(), 2), { outcome: 'loss' }, STARTER_CTX)
    expect(loss).toMatchObject({ ok: true, lifeLost: true, forgiven: false })
    expect(loss.state.lives).toBe(START_LIVES - 1)
    const draw = applyBattleResult(inBattle(freshRun(), 2), { outcome: 'draw' }, STARTER_CTX)
    expect(draw.state.lives).toBe(START_LIVES)
    expect(draw.state.wins).toBe(0)
  })

  it('FIRST RUN: the first loss is forgiven once, the second one costs a heart', () => {
    const run1 = { ...newRun({ runIndex: 1, seed: 5, runId: 'r1', ctx: STARTER_CTX }), showOff: false }
    const first = applyBattleResult(inBattle(run1, 3), { outcome: 'loss' }, STARTER_CTX)
    expect(first).toMatchObject({ ok: true, forgiven: true, lifeLost: false })
    expect(first.state.lives).toBe(START_LIVES)
    expect(first.state.forgivenLoss).toBe(true)
    const next = closeRecap(first.state, STARTER_CTX).state
    const second = applyBattleResult(inBattle(next, 4), { outcome: 'loss' }, STARTER_CTX)
    expect(second).toMatchObject({ ok: true, forgiven: false, lifeLost: true })
    expect(second.state.lives).toBe(START_LIVES - 1)
  })

  it('a boss-round loss costs nothing — and does not use up the first-run forgiveness', () => {
    const run1 = { ...newRun({ runIndex: 1, seed: 5, runId: 'r1', ctx: STARTER_CTX }), showOff: false }
    const r = applyBattleResult(inBattle(run1, 5, BOSS_OPP), { outcome: 'loss' }, STARTER_CTX)
    expect(r).toMatchObject({ ok: true, lifeLost: false, forgiven: false })
    expect(r.state.forgivenLoss).toBe(false)
    expect(r.ok && r.record.bossRound).toBe(true)
    const run2 = applyBattleResult(inBattle(freshRun(), 10, BOSS_OPP), { outcome: 'loss' }, STARTER_CTX)
    expect(run2.state.lives).toBe(START_LIVES)
  })

  it('a boss-round win is a win AND a free relic (deterministic, unlocked, unowned)', () => {
    const s = inBattle(withBoard(freshRun(), { relics: ['meteor'] }), 5, BOSS_OPP)
    const s2 = { ...s, relics: ['meteor' as const] }
    const r = applyBattleResult(s2, { outcome: 'win' }, STARTER_CTX)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.state.wins).toBe(1)
    expect(r.relicReward).not.toBeNull()
    expect(r.relicReward).not.toBe('meteor')
    expect(STARTER_CTX.relicPool).toContain(r.relicReward)
    expect(r.state.relics).toEqual(['meteor', r.relicReward])
    expect(r.record.relicReward).toBe(r.relicReward)
    // Same state → same relic.
    expect(applyBattleResult(s2, { outcome: 'win' }, STARTER_CTX)).toMatchObject({ relicReward: r.relicReward })
  })

  it('a boss win with full relic slots grants no relic', () => {
    const s = { ...inBattle(freshRun(), 5, BOSS_OPP), relics: ['meteor', 'heal', 'warcry'] as RunState['relics'] }
    const r = applyBattleResult(s, { outcome: 'win' }, STARTER_CTX)
    expect(r).toMatchObject({ ok: true, relicReward: null })
    expect(r.state.relics).toHaveLength(3)
  })

  it('only in the battle phase', () => {
    expect(applyBattleResult(freshRun(), { outcome: 'win' }, STARTER_CTX)).toMatchObject({ ok: false, reason: 'phase' })
  })
})

describe('closeRecap / crown / hearts / second chance', () => {
  it('opens the next round\'s shop', () => {
    const s = applyBattleResult(inBattle(freshRun(), 3), { outcome: 'win' }, STARTER_CTX).state
    const r = closeRecap(deepFreeze(s), STARTER_CTX)
    expect(r).toMatchObject({ ok: true, ended: false })
    expect(r.state.phase).toBe('shop')
    expect(r.state.round).toBe(4)
    expect(r.state.opponent).toBeNull()
    expect(r.state.shop.rerolls).toBe(0)
  })

  it('ends with the crown at WINS_TO_CROWN wins', () => {
    const s = applyBattleResult(inBattle({ ...freshRun(), wins: WINS_TO_CROWN - 1 }, 12), { outcome: 'win' }, STARTER_CTX).state
    const r = closeRecap(s, STARTER_CTX)
    expect(r).toMatchObject({ ok: true, ended: true })
    expect(r.state.phase).toBe('ended')
    expect(r.state.end).toEqual({ crowned: true, wins: WINS_TO_CROWN, rounds: 1 })
  })

  it('ends at 0 hearts unless a Second Chance is granted (once per run)', () => {
    const s = applyBattleResult(inBattle({ ...freshRun(), lives: 1, wins: 4 }, 9), { outcome: 'loss' }, STARTER_CTX).state
    expect(s.lives).toBe(0)
    const sc = grantSecondChance(deepFreeze(s))
    expect(sc.ok).toBe(true)
    expect(sc.state.lives).toBe(1)
    expect(sc.state.secondChanceUsed).toBe(true)
    expect(closeRecap(sc.state, STARTER_CTX)).toMatchObject({ ok: true, ended: false })
    // Used: the next 0-heart recap ends the run.
    let t = closeRecap(sc.state, STARTER_CTX).state
    t = applyBattleResult(inBattle(t, 10 + 1), { outcome: 'loss' }, STARTER_CTX).state
    expect(grantSecondChance(t)).toMatchObject({ ok: false, reason: 'used' })
    const end = closeRecap(t, STARTER_CTX)
    expect(end).toMatchObject({ ok: true, ended: true })
    expect(end.state.end).toMatchObject({ crowned: false, wins: 4 })
  })

  it('Second Chance only at 0 hearts on the recap', () => {
    const s = applyBattleResult(inBattle(freshRun(), 2), { outcome: 'loss' }, STARTER_CTX).state
    expect(grantSecondChance(s)).toMatchObject({ ok: false, reason: 'notDown' })
    expect(grantSecondChance(freshRun())).toMatchObject({ ok: false, reason: 'phase' })
  })

  it('endRun records the end and is idempotent', () => {
    const s = endRun(deepFreeze(freshRun()))
    expect(s.phase).toBe('ended')
    expect(s.end).toEqual({ crowned: false, wins: 0, rounds: 0 })
    expect(endRun(s)).toBe(s)
  })
})

describe('derived helpers', () => {
  it('mergeTargets marks every unit that has a mergeable twin', () => {
    const s = withBoard(freshRun(), {
      bench: [u('ember', 1), u('frost', 1), u('sky', 10), u('sky', 10)],
      line: [u('ember', 1), u('stone', 2)]
    })
    expect([...mergeTargetKeys(s)].sort()).toEqual(['bench-0', 'line-0'])
  })

  it('lineTraitCounts counts only the line and levels at 2 / 4 / 5', () => {
    expect(lineTraitCounts([
      { family: 'frost', rank: 1 }, { family: 'frost', rank: 2 }, { family: 'ember', rank: 1 }, null, { family: 'frost', rank: 1 }
    ])).toEqual([
      { family: 'ember', count: 1, level: 0 },
      { family: 'frost', count: 3, level: 2 }
    ])
    expect(lineTraitCounts(Array.from({ length: 4 }, () => ({ family: 'stone' as const, rank: 1 })))).toEqual([{ family: 'stone', count: 4, level: 4 }])
    // five of one family: the level-5 trait (owner 2026-12-20)
    expect(lineTraitCounts(Array.from({ length: 5 }, () => ({ family: 'stone' as const, rank: 1 })))).toEqual([{ family: 'stone', count: 5, level: 5 }])
  })

  it('parseLocKey round-trips drop keys', () => {
    expect(parseLocKey('bench-7')).toEqual({ zone: 'bench', index: 7 })
    expect(parseLocKey('line-0')).toEqual({ zone: 'line', index: 0 })
    expect(parseLocKey('bench-8')).toBeNull()
    expect(parseLocKey('shop-1')).toBeNull()
  })

  it('trailingStreak reads the end of the history', () => {
    const rec = (outcome: 'win' | 'loss' | 'draw') => ({ round: 1, outcome, opponent: { source: 'bot' as const, name: '', trophies: 0 }, lifeLost: false, bossRound: false })
    expect(trailingStreak([])).toEqual({ outcome: null, length: 0 })
    expect(trailingStreak([rec('win'), rec('loss'), rec('loss')])).toEqual({ outcome: 'loss', length: 2 })
    expect(trailingStreak([rec('loss'), rec('win'), rec('win'), rec('win')])).toEqual({ outcome: 'win', length: 3 })
  })
})

describe('sanitizeRun', () => {
  it('round-trips a real run through JSON unchanged', () => {
    let s = freshRun()
    s = buy(s, 0).state
    s = buy(s, 1).state
    s = toggleFreeze(s, 2).state
    const back = sanitizeRun(JSON.parse(JSON.stringify(s)))
    expect(back).toEqual(s)
  })

  it('rejects garbage and repairs bad units / duplicate uids', () => {
    expect(sanitizeRun(null)).toBeNull()
    expect(sanitizeRun({ v: 2 })).toBeNull()
    const s = freshRun()
    const raw = JSON.parse(JSON.stringify(s))
    raw.bench[0] = { family: 'ember', rank: 1, uid: 7 }
    raw.bench[1] = { family: 'ember', rank: 1, uid: 7 }
    raw.bench[2] = { family: 'nope', rank: 1, uid: 8 }
    raw.bench[3] = { family: 'ember', rank: 99, uid: 9 }
    raw.relics = ['meteor', 'meteor', 'bogus', 'soulPact']
    const back = sanitizeRun(raw)!
    expect(back.bench[0]!.uid).toBe(7)
    expect(back.bench[1]!.uid).not.toBe(7)
    expect(back.bench[2]).toBeNull()
    expect(back.bench[3]).toBeNull()
    expect(back.relics).toEqual(['meteor'])
    expect(back.nextUid).toBeGreaterThan(back.bench[1]!.uid)
  })

  it('a battle without an opponent falls back to the shop of the same round', () => {
    const raw = JSON.parse(JSON.stringify({ ...freshRun(), phase: 'battle', opponent: null }))
    expect(sanitizeRun(raw)!.phase).toBe('shop')
  })
})
