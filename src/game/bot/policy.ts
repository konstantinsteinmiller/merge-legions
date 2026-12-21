/**
 * The trained bot's SHOP POLICY (/trained-bot, 2026-12-16): one move at a time,
 * decided from the CURRENT run state only — so switching the bot on mid-shop,
 * after a reload or a cloud hydration simply continues from what is there.
 *
 * Pure and deterministic: no Vue, no DOM, no `Math.random` (the human slip
 * takes a seeded `rand`). The live director turns each move into the same
 * drag / tap a player makes; the headless harness (tests/bot) applies it
 * through the run reducers. Both see the same moves.
 *
 * Order of business each call:
 *   1. merge any twins on the board (into the line when one twin stands there),
 *   2. buy (a relic when it is time, else the best-scoring card; sell the
 *      weakest bench unit for a clearly better card on a full board),
 *   3. reroll a shop with nothing worth building on,
 *   4. arrange the line (strongest five, trait-aware, melee in front),
 *   5. FIGHT.
 */
import {
  canFight,
  isValidLoc,
  ownedWithLoc,
  sameLoc,
  unitAt
} from '@/game/legion/run'
import { canMergePair, crossMergeResult } from '@/game/legion/shop'
import { FAMILIES } from '@/game/legion/families'
import { lineTraits, unitPower } from '@/game/legion/stats'
import { RELIC_SLOTS, REROLL_COST } from '@/game/legion/constants'
import type { FamilyId, LegionUnit, RunState, UnitLoc, UnitRef } from '@/game/legion/types'

/** The tuning knobs. Trained in tests/bot/legionBot.test.ts (BOT_TRAIN=1): the bot crowns
 *  84 % of runs over 4-run careers vs 69 % for the suite's plausible player. */
export const POLICY = {
  /** A twin buy's worth: merged power − twin power + this × the card's own power. */
  mergeCardShare: 0.35,
  /** Bonus for a card of the family the army leans into (most total power). */
  lean: 0.2,
  /** Bonus for a card that lifts a line family from 1 → 2 or 3 → 4 (a trait). */
  traitStep: 0.25,
  /** A non-twin card is worth this much less per occupied bench slot (crowding).
   *  Trained 2026-12-16: 0.06 → 0.09 (16 seeds × 4-run careers 18.48 → 18.67; held out,
   *  seeds 100–139: 81 % → 84 % crowns). Every other knob was already at its local best. */
  benchCrowd: 0.09,
  /** Sell the weakest bench unit for a card worth at least this × its power. */
  sellRatio: 1.35,
  /** Buy relics from this round on, or as soon as the line is full. */
  relicFromRound: 5,
  /** Reroll at most this many times per shop … */
  maxRerolls: 2,
  /** … and only while this much gold stays for the cards it finds (2 since cards
   *  cost their rank's worth, 2026-12-20: a rank-1 or rank-2 card). */
  rerollKeep: 2,
  /** A shop "has value" when some card scores at least this × the weakest line unit. */
  rerollValue: 0.9,
  /** Trait-aware line pick: a bench unit that completes a trait may replace a
   *  line unit when it has at least this × its power. */
  traitSwap: 0.6,
  /** Human slip: chance of taking the second-best buy when it scores within 20 %. */
  slip: 0.12
}
export type Policy = typeof POLICY

/** Features the player has (progressive reveal): a hidden button is a locked button. */
export interface PolicyGates { sell: boolean; reroll: boolean; relics: boolean }
export const ALL_GATES: PolicyGates = { sell: true, reroll: true, relics: true }

export type BotMove =
  | { kind: 'buy'; offer: number; to: UnitLoc; why: string }
  | { kind: 'relic'; offer: number }
  | { kind: 'move'; from: UnitLoc; to: UnitLoc; why: string }
  | { kind: 'sell'; from: UnitLoc }
  | { kind: 'reroll' }
  | { kind: 'fight' }

export interface MoveOpts {
  gates?: PolicyGates
  policy?: Policy
  /** Seeded [0, 1) for the human slip; omit for best play. */
  rand?: () => number
  /** Moves the live director already saw fail this shop (skipped). */
  avoid?: (m: BotMove) => boolean
}

const L = (index: number): UnitLoc => ({ zone: 'line', index })
const B = (index: number): UnitLoc => ({ zone: 'bench', index })

const meleeRank = (u: UnitRef): number => {
  const f = FAMILIES[u.family]
  return f.ranged ? 3 : f.role === 'tank' ? 0 : f.role === 'bruiser' ? 1 : 2
}

const leanFamily = (units: readonly UnitRef[]): FamilyId | null => {
  const sum = new Map<FamilyId, number>()
  for (const u of units) sum.set(u.family, (sum.get(u.family) ?? 0) + unitPower(u))
  let best: FamilyId | null = null
  for (const [f, v] of sum) if (best === null || v > sum.get(best)!) best = f
  return best
}

// ─── 1. Merges ──────────────────────────────────────────────────────────────

/** Twins on the board: move the bench one onto the line one (the line keeps its
 *  slot), else the later bench slot onto the earlier. */
const mergeMove = (s: RunState): BotMove | null => {
  const all = ownedWithLoc(s)
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i]!
      const b = all[j]!
      if (!canMergePair(a.unit, b.unit)) continue
      const [from, to] = b.loc.zone === 'line' && a.loc.zone !== 'line' ? [a.loc, b.loc]
        : a.loc.zone === 'line' && b.loc.zone !== 'line' ? [b.loc, a.loc]
          : [b.loc, a.loc]
      return { kind: 'move', from, to, why: 'merge' }
    }
  }
  // Round 5+: a cross-family pair fuses one rank up (twins first, as on a drop).
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i]!
      const b = all[j]!
      if (!crossMergeResult(a.unit, b.unit, s.round)) continue
      const [from, to] = a.loc.zone === 'line' && b.loc.zone !== 'line' ? [b.loc, a.loc] : [a.loc, b.loc]
      return { kind: 'move', from, to, why: 'merge' }
    }
  }
  return null
}

// ─── 2. Buying ──────────────────────────────────────────────────────────────

const cardScore = (s: RunState, unit: UnitRef, p: Policy): { score: number; twin: UnitLoc | null } => {
  const owned = ownedWithLoc(s)
  const twin = owned.find((o) => canMergePair(o.unit, unit))
  if (twin) {
    const merged = unitPower({ family: unit.family, rank: unit.rank + 1 })
    let score = merged - unitPower(twin.unit) + p.mergeCardShare * unitPower(unit)
    // a cascade: the merged form has a twin of its own
    if (owned.some((o) => o !== twin && canMergePair(o.unit, { family: unit.family, rank: unit.rank + 1 }))) score *= 1.4
    return { score, twin: twin.loc }
  }
  let score = unitPower(unit)
  const lean = leanFamily(owned.map((o) => o.unit))
  if (lean && unit.family === lean) score *= 1 + p.lean
  const count = lineTraits(s.line).find((t) => t.family === unit.family)?.count ?? 0
  if (count === 1 || count === 3) score *= 1 + p.traitStep
  const benchUsed = s.bench.filter(Boolean).length
  score *= Math.max(0.2, 1 - p.benchCrowd * benchUsed)
  return { score, twin: null }
}

/** Where a non-merging buy lands: an empty line slot first (it fights), else the bench. */
const landingFor = (s: RunState): UnitLoc | null => {
  const li = s.line.findIndex((u) => !u)
  if (li >= 0) return L(li)
  const bi = s.bench.findIndex((u) => !u)
  return bi >= 0 ? B(bi) : null
}

const weakestBench = (s: RunState): { unit: LegionUnit; loc: UnitLoc } | null => {
  let best: { unit: LegionUnit; loc: UnitLoc } | null = null
  s.bench.forEach((u, i) => {
    if (!u) return
    // never sell half of a pair that could still merge with a card in the shop
    if (s.shop.offers.some((o) => !o.sold && o.unit && canMergePair(u, o.unit))) return
    if (!best || unitPower(u) < unitPower(best.unit)) best = { unit: u, loc: B(i) }
  })
  return best
}

const weakestLinePower = (s: RunState): number => {
  let min = Infinity
  for (const u of s.line) if (u) min = Math.min(min, unitPower(u))
  return Number.isFinite(min) ? min : 0
}

const buyMove = (s: RunState, gates: PolicyGates, p: Policy, rand: (() => number) | undefined, avoid: (m: BotMove) => boolean): BotMove | null => {
  const lineFull = s.line.every(Boolean)
  // Relic first when it is time (a relic costs about two units: early it loses fights).
  if (gates.relics && s.relics.length < RELIC_SLOTS && (s.round >= p.relicFromRound || lineFull)) {
    const ri = s.shop.offers.findIndex((o) => o.kind === 'relic' && !o.sold && o.relic && o.relic !== 'soulPact' && !s.relics.includes(o.relic) && o.cost <= s.gold)
    if (ri >= 0) {
      const m: BotMove = { kind: 'relic', offer: ri }
      if (!avoid(m)) return m
    }
  }
  // Ranked by value per gold (cards cost 1, 2, 4, 8, 16 since 2026-12-20); the raw
  // score still decides whether a card is worth selling a bench unit for.
  const cands: { offer: number; score: number; perGold: number; to: UnitLoc | null; twin: boolean }[] = []
  s.shop.offers.forEach((o, i) => {
    if (o.kind !== 'unit' || !o.unit || o.sold || o.cost > s.gold) return
    const { score, twin } = cardScore(s, o.unit, p)
    cands.push({ offer: i, score, perGold: score / Math.max(1, o.cost), to: twin ?? landingFor(s), twin: !!twin })
  })
  cands.sort((a, b) => b.perGold - a.perGold || a.offer - b.offer)
  let pick = cands[0]
  if (pick && rand && cands[1] && cands[1].perGold >= pick.perGold * 0.8 && rand() < p.slip) pick = cands[1]
  for (const c of pick ? [pick, ...cands.filter((x) => x !== pick)] : []) {
    if (c.to) {
      const m: BotMove = { kind: 'buy', offer: c.offer, to: c.to, why: c.twin ? 'twin' : 'unit' }
      if (!avoid(m)) return m
      continue
    }
    // Board full and no merge: sell the weakest bench unit for a clearly better card.
    if (!gates.sell) continue
    const w = weakestBench(s)
    if (w && c.score >= unitPower(w.unit) * p.sellRatio) {
      const m: BotMove = { kind: 'sell', from: w.loc }
      if (!avoid(m)) return m
    }
  }
  return null
}

const rerollMove = (s: RunState, gates: PolicyGates, p: Policy): BotMove | null => {
  if (!gates.reroll || s.shop.rerolls >= p.maxRerolls) return null
  if (s.gold - REROLL_COST < p.rerollKeep) return null
  const floor = weakestLinePower(s) * p.rerollValue
  const worth = s.shop.offers.some((o) => {
    if (o.sold || o.kind !== 'unit' || !o.unit) return false
    const { score, twin } = cardScore(s, o.unit, p)
    return !!twin || score >= floor
  })
  return worth ? null : { kind: 'reroll' }
}

// ─── 4. The line ────────────────────────────────────────────────────────────

/** The line to field (5, or 6 once a run was won), in order: strongest, trait-aware, melee in front. */
export const desiredLine = (s: RunState, p: Policy = POLICY): LegionUnit[] => {
  const lineSize = s.line.length
  const owned = ownedWithLoc(s).map((o) => o.unit)
  const byPower = owned.slice().sort((a, b) => unitPower(b) - unitPower(a) || a.uid - b.uid)
  let chosen = byPower.slice(0, lineSize)
  let rest = byPower.slice(lineSize)
  for (let pass = 0; pass < 2 && rest.length && chosen.length === lineSize; pass++) {
    const counts = lineTraits(chosen)
    const countOf = (f: FamilyId): number => counts.find((t) => t.family === f)?.count ?? 0
    const cand = rest.find((u) => countOf(u.family) === 1 || countOf(u.family) === 3)
    if (!cand) break
    let drop = -1
    for (let i = chosen.length - 1; i >= 0; i--) {
      const f = chosen[i]!.family
      if (f !== cand.family && countOf(f) % 2 === 1) { drop = i; break }
    }
    if (drop < 0 || unitPower(cand) < unitPower(chosen[drop]!) * p.traitSwap) break
    const out = chosen[drop]!
    chosen = chosen.map((u, i) => (i === drop ? cand : u))
    rest = rest.filter((u) => u !== cand).concat([out])
  }
  // Melee in front by role; within a role a unit keeps the slot it holds (a
  // person swaps only what is out of place), newcomers strongest first.
  const slotOf = (u: LegionUnit): number => {
    const i = s.line.findIndex((x) => x?.uid === u.uid)
    return i >= 0 ? i : lineSize + 1 / (1 + unitPower(u))
  }
  return chosen.sort((a, b) => meleeRank(a) - meleeRank(b) || slotOf(a) - slotOf(b) || a.uid - b.uid)
}

const locOfUid = (s: RunState, uid: number): UnitLoc | null => {
  const hit = ownedWithLoc(s).find((o) => o.unit.uid === uid)
  return hit ? hit.loc : null
}

/**
 * One move toward `desiredLine`, the way a person does it: first a bench unit
 * that belongs in the line goes straight onto the slot it takes over (an empty
 * one, else the one whose unit leaves); then the order is fixed with at most
 * one in-line swap per slot. (Placing each wanted unit at its index from the
 * bench pushed the displaced units along the whole line: five swaps in a row
 * for one new unit — owner's live check, 2026-12-16.)
 */
const arrangeMove = (s: RunState, p: Policy): BotMove | null => {
  const want = desiredLine(s, p)
  const wanted = new Set(want.map((u) => u.uid))
  const incoming = want.find((u) => locOfUid(s, u.uid)?.zone === 'bench')
  if (incoming) {
    const empty = s.line.findIndex((u) => !u)
    const leaving = s.line.findIndex((u) => !!u && !wanted.has(u.uid))
    const slot = empty >= 0 ? empty : leaving
    if (slot >= 0) return { kind: 'move', from: locOfUid(s, incoming.uid)!, to: L(slot), why: 'field' }
  }
  for (let i = 0; i < want.length; i++) {
    const here = s.line[i]
    if (here && here.uid === want[i]!.uid) continue
    const from = locOfUid(s, want[i]!.uid)
    if (!from || from.zone !== 'line' || sameLoc(from, L(i))) continue
    return { kind: 'move', from, to: L(i), why: 'order' }
  }
  return null
}

// ─── The policy ─────────────────────────────────────────────────────────────

/** The next shop move for state `s`, or null when it is not the shop. */
export const nextMove = (s: RunState, opts: MoveOpts = {}): BotMove | null => {
  if (s.phase !== 'shop') return null
  const p = opts.policy ?? POLICY
  const gates = opts.gates ?? ALL_GATES
  const avoid = opts.avoid ?? (() => false)
  // The show-off prologue (#16): merge its free card onto the line's twin; then only FIGHT
  // (in the game the merge starts the fight by itself).
  if (s.showOff) {
    const i = s.shop.offers.findIndex((o) => o.kind === 'unit' && !o.sold && o.cost <= s.gold)
    const twin = i < 0 ? -1 : s.line.findIndex((u) => !!u && u.family === s.shop.offers[i]!.unit!.family && u.rank === s.shop.offers[i]!.unit!.rank)
    if (twin >= 0) return { kind: 'buy', offer: i, to: { zone: 'line', index: twin }, why: 'twin' }
    return canFight(s) ? { kind: 'fight' } : null
  }
  const merge = mergeMove(s)
  if (merge && !avoid(merge)) return merge
  const buy = buyMove(s, gates, p, opts.rand, avoid)
  if (buy) return buy
  const reroll = rerollMove(s, gates, p)
  if (reroll && !avoid(reroll)) return reroll
  const arrange = arrangeMove(s, p)
  if (arrange && !avoid(arrange)) return arrange
  return canFight(s) ? { kind: 'fight' } : null
}

/** Sanity for a move's locations (the director refuses anything else). */
export const moveIsWellFormed = (s: RunState, m: BotMove): boolean => {
  switch (m.kind) {
    case 'buy': return isValidLoc(m.to)
    case 'move': return isValidLoc(m.from) && isValidLoc(m.to) && !!unitAt(s, m.from)
    case 'sell': return isValidLoc(m.from) && !!unitAt(s, m.from)
    default: return true
  }
}

/** Stable text for logs and the avoid-list. */
export const moveKey = (m: BotMove): string => {
  switch (m.kind) {
    case 'buy': return `buy:${m.offer}>${m.to.zone}-${m.to.index}`
    case 'relic': return `relic:${m.offer}`
    case 'move': return `move:${m.from.zone}-${m.from.index}>${m.to.zone}-${m.to.index}`
    case 'sell': return `sell:${m.from.zone}-${m.from.index}`
    default: return m.kind
  }
}

