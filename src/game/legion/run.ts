/**
 * The Merge Legions run model (GDD.md §2): a pure state machine over
 * `RunState`.
 *
 *   shop ──fight──► battle ──result──► recap ──close──► shop (next round)
 *                                            └────────► ended (crown / 0 hearts)
 *
 * PURE and IMMUTABLE: every action takes a state and returns a NEW state plus
 * an outcome (`ok` + what happened, or `ok: false` + a `reason`). The input is
 * never mutated — `useLegionRun` swaps the ref, diffs before/after for events,
 * and the tests deep-freeze inputs to prove it. Blocked actions return the
 * input state unchanged, so a caller can always do `state = result.state`.
 *
 * Nothing here reads a clock or `Math.random`: shop rolls come from `shop.ts`
 * (seeded by run seed + round + reroll index), the boss relic reward from the
 * run seed. The same run + the same taps = the same run, everywhere.
 *
 * Rules that live here (and not in the UI), so a scene bug can never break
 * the economy:
 *  - gold: `goldForRound(round)` added per shop, unspent gold carried over; unit / relic /
 *    reroll prices come from the offer / constants;
 *  - a buy lands on the first empty bench slot, else the first empty line
 *    slot; an explicit drop onto an identical unit buys AND merges in one go;
 *  - moves: empty → move, identical & mergeable → merge into the TARGET,
 *    anything else → swap (bench ↔ line, line ↔ line, bench ↔ bench);
 *  - capstones (max rank) never merge;
 *  - Soul Pact: the weakest OTHER unit that is not already a twin of the
 *    target (lowest rank; bench before line, the line from the back) becomes a
 *    copy of the target with a fresh uid — never a downgrade;
 *  - hearts: −1 per loss; the first run's first loss is forgiven once; a boss
 *    round never costs a heart; a draw is neither a win nor a heart;
 *  - a boss win also grants a free relic into a free relic slot.
 */
import { isFamilyId, maxRank, portraitTier, type FamilyId } from '@/game/legion/families'
import { lineTraits } from '@/game/legion/stats'
import {
  BENCH_SIZE,
  goldForRound,
  LINE_BASE,
  LINE_SIZE,
  MIN_UNIT_COST,
  RELIC_SLOTS,
  REROLL_COST,
  freeRerollRound,
  START_LIVES,
  WINS_TO_CROWN,
  isBossRound,
  sellValue
} from '@/game/legion/constants'
import { createRng, hashSeed } from '@/game/legion/rng'
import { canMergePair, isTwin, mergeResult, rollShop } from '@/game/legion/shop'
import { isRelicId } from '@/game/legion/profile'
import type {
  BattleInput,
  BattleResult,
  BattleSideSpec,
  LegionUnit,
  OpponentInfo,
  RelicId,
  RoundRecord,
  RunPhase,
  RunState,
  ShopOffer,
  UnitLoc,
  UnitRef
} from '@/game/legion/types'
import type { BattleInit } from '@/game/legion/battle'

/** Rewarded free rerolls per run (GDD §10) — at most one per shop phase. */
export const AD_REROLLS_PER_RUN = 3

/** What a shop roll needs from the profile. */
export interface ShopContext {
  families: readonly FamilyId[]
  relicPool: readonly RelicId[]
  /** A relic the player has unlocked but never used (Soul Pact): offered on the first relic card of each run. */
  featureRelic?: RelicId
}

export type BlockReason =
  | 'phase'      // wrong phase for this action
  | 'gold'       // not enough gold
  | 'full'       // no free bench / line slot
  | 'badOffer'   // no such offer, or wrong kind
  | 'sold'       // the offer was already bought
  | 'badLoc'     // location out of range / empty source / same slot
  | 'maxRank'    // twins at the capstone rank don't merge
  | 'mismatch'   // dropped onto a different unit where only a merge is allowed
  | 'relicSlots' // relic strip full
  | 'owned'      // relic already owned
  | 'noDonor'    // Soul Pact has no weaker non-twin unit to convert
  | 'adUsed'     // rewarded reroll already used in this shop
  | 'adCap'      // rewarded rerolls exhausted for this run
  | 'emptyLine'  // FIGHT with nobody in the line
  | 'notDown'    // second chance only at 0 hearts
  | 'used'       // second chance already used this run

export type Blocked = { ok: false; state: RunState; reason: BlockReason }
export interface MergeInfo { result: LegionUnit; at: UnitLoc }

export type BuyResult = { ok: true; state: RunState; unit: LegionUnit; to: UnitLoc; merged: MergeInfo | null } | Blocked
export type RelicBuyResult = { ok: true; state: RunState; relic: RelicId } | Blocked
export type SoulPactResult =
  | { ok: true; state: RunState; target: LegionUnit; replaced: LegionUnit; copy: LegionUnit; at: UnitLoc }
  | Blocked
export type MoveKind = 'moved' | 'swapped' | 'merged'
export type MoveResult =
  | { ok: true; state: RunState; kind: MoveKind; from: UnitLoc; to: UnitLoc; unit: LegionUnit; displaced: LegionUnit | null; merged: MergeInfo | null }
  | Blocked
export type SellResult = { ok: true; state: RunState; unit: LegionUnit; gold: number } | Blocked
export type RerollResult = { ok: true; state: RunState; paidWith: 'gold' | 'ad' | 'free' } | Blocked
export type FreezeResult = { ok: true; state: RunState; frozen: boolean } | Blocked
export type SimpleResult = { ok: true; state: RunState } | Blocked
export type BattleApplied =
  | { ok: true; state: RunState; record: RoundRecord; lifeLost: boolean; forgiven: boolean; relicReward: RelicId | null }
  | Blocked
export type RecapClosed = { ok: true; state: RunState; ended: boolean } | Blocked

const blocked = (state: RunState, reason: BlockReason): Blocked => ({ ok: false, state, reason })

// ─── Locations ──────────────────────────────────────────────────────────────

/** Slots of a zone: the bench's 8; the line's `s.line.length` (5, or 6 once a run was won), LINE_SIZE without a run. */
export const zoneSize = (zone: UnitLoc['zone'], s?: Pick<RunState, 'line'>): number =>
  (zone === 'bench' ? BENCH_SIZE : Math.min(LINE_SIZE, s?.line.length ?? LINE_SIZE))

export const isValidLoc = (loc: UnitLoc | null | undefined, s?: Pick<RunState, 'line'>): loc is UnitLoc =>
  !!loc && (loc.zone === 'bench' || loc.zone === 'line') &&
  Number.isInteger(loc.index) && loc.index >= 0 && loc.index < zoneSize(loc.zone, s)

export const sameLoc = (a: UnitLoc, b: UnitLoc): boolean => a.zone === b.zone && a.index === b.index

/** The drop key the DOM carries (`bench-3`, `line-0`). */
export const locKey = (loc: UnitLoc): string => `${loc.zone}-${loc.index}`

/** Parse a `bench-<i>` / `line-<i>` drop key; null for anything else. */
export const parseLocKey = (key: string): UnitLoc | null => {
  const m = /^(bench|line)-(\d+)$/.exec(key)
  if (!m) return null
  const loc = { zone: m[1] as UnitLoc['zone'], index: Number(m[2]) } as UnitLoc
  return isValidLoc(loc) ? loc : null
}

export const unitAt = (s: RunState, loc: UnitLoc): LegionUnit | null =>
  isValidLoc(loc, s) ? ((loc.zone === 'bench' ? s.bench : s.line)[loc.index] ?? null) : null

/** Every owned unit with its location: bench first (index order), then line. */
export const ownedWithLoc = (s: RunState): { unit: LegionUnit; loc: UnitLoc }[] => {
  const out: { unit: LegionUnit; loc: UnitLoc }[] = []
  s.bench.forEach((u, index) => { if (u) out.push({ unit: u, loc: { zone: 'bench', index } }) })
  s.line.forEach((u, index) => { if (u) out.push({ unit: u, loc: { zone: 'line', index } }) })
  return out
}

export const ownedUnits = (s: RunState): LegionUnit[] => ownedWithLoc(s).map((x) => x.unit)

/**
 * Open bench slots by round (owner, 2026-12-20): 4 in rounds 1–3, 6 in round 4, all 8 from round 5. The rest of the
 * bench is drawn locked. A unit already sitting in a locked slot (a save from before) stays usable.
 */
export const benchCapFor = (round: number): number => (round <= 3 ? 4 : round === 4 ? 6 : BENCH_SIZE)

/** Can a unit be put on this bench slot now? (Line slots are always open.) */
export const slotOpen = (s: Pick<RunState, 'round' | 'bench'>, loc: UnitLoc): boolean =>
  loc.zone !== 'bench' || loc.index < benchCapFor(s.round) || !!s.bench[loc.index]

/** Default landing spot of a bought unit: first empty bench slot, else line. */
export const firstFreeLoc = (s: RunState): UnitLoc | null => {
  const cap = benchCapFor(s.round)
  const b = s.bench.findIndex((u, i) => !u && i < cap)
  if (b >= 0) return { zone: 'bench', index: b }
  const l = s.line.findIndex((u) => !u)
  if (l >= 0) return { zone: 'line', index: l }
  return null
}

/** Bench AND line have no empty slot. */
export const isBoardFull = (s: RunState): boolean => firstFreeLoc(s) === null

/** Drop keys of units that have an identical, mergeable twin somewhere owned. */
export const mergeTargetKeys = (s: RunState): Set<string> => {
  const all = ownedWithLoc(s)
  const out = new Set<string>()
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      if (mergeResult(all[i]!.unit, all[j]!.unit, s.round)) {
        out.add(locKey(all[i]!.loc))
        out.add(locKey(all[j]!.loc))
      }
    }
  }
  return out
}

export type LineTrait = ReturnType<typeof lineTraits>[number]

/** Family counts in the LINE (bench units don't count) → trait level 0/2/4:
 *  one entry per family present, codex order. Delegates to the battle
 *  workstream's `stats.lineTraits` so the HUD chips, the lessons and the sim
 *  can never disagree on what is active. */
export const lineTraitCounts = (line: readonly (UnitRef | null)[]): LineTrait[] => lineTraits(line)

// ─── Drafting (copy-on-write) ───────────────────────────────────────────────

type Draft = RunState
/** Shallow copy with fresh arrays for everything an action may touch. Unit /
 *  offer objects are shared and only ever REPLACED, never mutated. */
const draft = (s: RunState): Draft => ({
  ...s,
  bench: s.bench.slice(),
  line: s.line.slice(),
  relics: s.relics.slice(),
  shop: { ...s.shop, offers: s.shop.offers.slice() },
  battleInputs: s.battleInputs.slice(),
  history: s.history.slice()
})

const put = (d: Draft, loc: UnitLoc, u: LegionUnit | null): void => {
  if (loc.zone === 'bench') d.bench[loc.index] = u
  else d.line[loc.index] = u
}

const mint = (d: Draft, ref: UnitRef): LegionUnit => {
  const unit: LegionUnit = { family: ref.family, rank: ref.rank, uid: d.nextUid }
  d.nextUid += 1
  return unit
}

// ─── Run lifecycle ──────────────────────────────────────────────────────────

export interface NewRunArgs {
  /** 1-based: the profile's `runsStarted` after this run is counted. */
  runIndex: number
  seed: number
  runId: string
  ctx: ShopContext
  /** Line slots (`lineSlotsFor(profile.crowns)`): 5, or 6 once a run was won. Default 5. */
  lineSlots?: number
}

/**
 * The first run opens on a SHOW-OFF fight (owner, 2026-12-15): a single Ember on
 * the line — a T1 Magma Mote since 2026-12-16, so the first thing the player sees
 * is the unit the shop then sells — no shop, FIGHT starts it, against two T1 enemies,
 * with a one-time meteor (`SHOW_OFF_METEOR_HP`). It is a prologue, not a round: no win,
 * no heart. Closing its recap opens round 1's shop with the Mote STAYING on the line
 * as a gift (owner, 2026-12-16, event analysis 0.3.4 item A: round 1's shop lost a
 * quarter of its players before FIGHT) — one bought Mote dropped on it is the first
 * merge. Round 1's shop is balanced around it (`scriptedUnits` in shop.ts).
 * (0.2.6 handed over a merged Ember + a Sky that stayed and the early rounds were won
 * without the shop; a single T1 is one card's worth, and the rounds are tuned.)
 */
export const SHOW_OFF_LINE: readonly { slot: number; unit: UnitRef; lent?: true }[] = [
  { slot: 0, unit: { family: 'ember', rank: 1 } },
  // Idea 2 (0.6.1 analysis, owner 2026-12-21, an "unsure" experiment): "a prologue that is a
  // legion, not a lesson" — two Stones fight beside the Mote (their trait shields the front),
  // against a horde from the rift. They are LENT: closing the prologue keeps only the Mote's
  // family on the line, so round 1 is balanced exactly as before.
  { slot: 1, unit: { family: 'stone', rank: 1 }, lent: true },
  { slot: 2, unit: { family: 'stone', rank: 2 }, lent: true }
]
/** Families the prologue lends (dropped when it closes). */
const SHOW_OFF_LENT: ReadonlySet<string> = new Set(SHOW_OFF_LINE.filter((e) => e.lent).map((e) => e.unit.family))

/**
 * #16 (owner, 2026-12-17; event analysis 0.4.6 hook 1): the prologue's first input is the core
 * verb. Its shop holds ONE free Magma Mote — the twin of the line's Mote — and dropping it on
 * the Mote (or simply tapping it) buys and merges it; the fight then starts by itself.
 */
export const SHOW_OFF_OFFER: ShopOffer = { id: 1, kind: 'unit', unit: { family: 'ember', rank: 1 }, cost: 0, frozen: false, sold: false }

/** The show-off meteor aims the win at this much of the Mote's HP left (owner, 2026-12-16: ~35 %). */
export const SHOW_OFF_METEOR_HP = 0.35

/**
 * The show-off fight's length (owner, 2026-12-17, event analysis 0.4.6: the prologue fight took
 * 15–30 s of watching before the first decision; "max 10 seconds"). Until 2026-12-18 every hit
 * dealt 3.4× its damage, which read as a sped-up fight ("131!" from a T1, units gone in two
 * swings). Owner, 2026-12-18: keep the normal pace and lower the stats instead — every unit on
 * both sides starts with this fraction of its HP, so blows, damage numbers and animations are
 * the ordinary ones and the tuned knife-edge win (and the aimed meteor) still lands in ~6 sim s.
 * Idea 2 (0.6.1, 2026-12-21): 0.3 → 0.12 for the 3-unit legion against six walkers — the coached
 * meteor tap (at its ready second) wins at ~35 % in 3–5 sim s; never tapped, the horde's knife-edge
 * fight runs up to ~8 sim s (a fallback: the painted hand taps the meteor the moment it is ready).
 */
export const SHOW_OFF_HP_SCALE = 0.12

/** The show-off fight is waiting for its tap (the prologue's shop phase: no shop, only the fight). */
export const isBattleFirst = (s: Pick<RunState, 'phase' | 'showOff'>): boolean =>
  !!s.showOff && s.phase === 'shop'

/** A fresh run, already standing in round 1's shop (the first run: the show-off fight in front, `SHOW_OFF_LINE`). */
export const newRun = (a: NewRunArgs): RunState => {
  const s: RunState = {
    v: 1,
    runId: a.runId,
    runIndex: Math.max(1, Math.floor(a.runIndex)),
    seed: a.seed >>> 0,
    round: 1,
    wins: 0,
    lives: START_LIVES,
    maxLives: START_LIVES,
    gold: 0,
    phase: 'shop',
    bench: Array.from({ length: BENCH_SIZE }, () => null),
    line: Array.from({ length: Math.max(LINE_BASE, Math.min(LINE_SIZE, Math.floor(a.lineSlots ?? LINE_BASE))) }, () => null),
    relics: [],
    shop: { offers: [], rerolls: 0, adRerollUsed: false },
    opponent: null,
    battleInputs: [],
    history: [],
    nextUid: 1,
    forgivenLoss: false,
    secondChanceUsed: false,
    adRerolls: 0,
    end: null
  }
  if (s.runIndex !== 1) return openShop(s, a.ctx)
  s.showOff = true
  for (const { slot, unit } of SHOW_OFF_LINE) s.line[slot] = mint(s, unit)
  s.shop = { ...s.shop, offers: [{ ...SHOW_OFF_OFFER, unit: { ...SHOW_OFF_OFFER.unit! } }] }
  return s
}

/** Open the shop of `s.round`: fresh gold, a new roll (frozen cards carried). */
export const openShop = (s: RunState, ctx: ShopContext): RunState => {
  const d = draft(s)
  d.phase = 'shop'
  // Income on top of what the player saved (carry-over since 2026-12-20).
  d.gold = (d.gold > 0 ? d.gold : 0) + goldForRound(d.round)
  d.opponent = null
  delete d.mergedThisShop
  d.battleInputs = []
  d.shop = {
    offers: rollShop({
      seed: d.seed,
      round: d.round,
      rerollIndex: 0,
      runIndex: d.runIndex,
      families: ctx.families,
      relicPool: ctx.relicPool,
      featureRelic: ctx.featureRelic,
      ownedRelics: d.relics,
      owned: ownedUnits(d),
      line: d.line.filter((u): u is LegionUnit => !!u),
      carry: s.shop.offers
    }),
    rerolls: 0,
    adRerollUsed: false
  }
  return d
}

// ─── Shop actions ───────────────────────────────────────────────────────────

const offerAt = (s: RunState, i: number): ShopOffer | null =>
  Number.isInteger(i) && i >= 0 && i < s.shop.offers.length ? s.shop.offers[i]! : null

const markSold = (d: Draft, i: number): void => {
  d.shop.offers[i] = { ...d.shop.offers[i]!, sold: true, frozen: false }
}

/**
 * Buy unit offer `offerIndex`. Without `to` it lands on the first empty bench
 * slot, else the first empty line slot. With `to`: an empty slot → placed
 * there; an identical, mergeable unit → bought and merged into `to` in one
 * gesture (the bought unit never occupies a slot).
 */
export const buy = (s: RunState, offerIndex: number, to?: UnitLoc): BuyResult => {
  if (s.phase !== 'shop') return blocked(s, 'phase')
  const offer = offerAt(s, offerIndex)
  if (!offer || offer.kind !== 'unit' || !offer.unit) return blocked(s, 'badOffer')
  if (offer.sold) return blocked(s, 'sold')
  if (s.gold < offer.cost) return blocked(s, 'gold')

  let target: UnitLoc | null
  let occupant: LegionUnit | null = null
  // The prologue (#16): its bench is folded away, so a tap on the free card, or a drop on the
  // bench, lands on the card's twin on the line — the merge is the one thing it teaches.
  if (s.showOff && (to === undefined || to.zone === 'bench')) {
    const twin = s.line.findIndex((u) => !!u && isTwin(u, offer.unit!) && canMergePair(u, offer.unit!))
    if (twin >= 0) to = { zone: 'line', index: twin }
  }
  let mergedRef: UnitRef | null = null
  if (to !== undefined) {
    if (!isValidLoc(to, s) || !slotOpen(s, to)) return blocked(s, 'badLoc')
    target = to
    occupant = unitAt(s, to)
    if (occupant) {
      mergedRef = mergeResult(occupant, offer.unit, s.round)
      if (!mergedRef) return blocked(s, isTwin(occupant, offer.unit) ? 'maxRank' : 'mismatch')
    }
  } else {
    target = firstFreeLoc(s)
    if (!target) return blocked(s, 'full')
  }

  const d = draft(s)
  d.gold -= offer.cost
  markSold(d, offerIndex)
  const unit = mint(d, offer.unit)
  let merged: MergeInfo | null = null
  if (occupant && mergedRef) {
    const result = mint(d, mergedRef)
    put(d, target, result)
    merged = { result, at: target }
    d.mergedThisShop = [...(d.mergedThisShop ?? []), result.uid]
  } else {
    put(d, target, unit)
  }
  return { ok: true, state: d, unit, to: target, merged }
}

/** Buy a slot relic (anything but Soul Pact, which is used via `soulPact`). */
export const buyRelic = (s: RunState, offerIndex: number): RelicBuyResult => {
  if (s.phase !== 'shop') return blocked(s, 'phase')
  const offer = offerAt(s, offerIndex)
  if (!offer || offer.kind !== 'relic' || !offer.relic || offer.relic === 'soulPact') return blocked(s, 'badOffer')
  if (offer.sold) return blocked(s, 'sold')
  if (s.relics.includes(offer.relic)) return blocked(s, 'owned')
  if (s.relics.length >= RELIC_SLOTS) return blocked(s, 'relicSlots')
  if (s.gold < offer.cost) return blocked(s, 'gold')
  const d = draft(s)
  d.gold -= offer.cost
  markSold(d, offerIndex)
  d.relics.push(offer.relic)
  return { ok: true, state: d, relic: offer.relic }
}

/**
 * The unit Soul Pact would convert for `target`: the weakest other unit that
 * is not already its twin — lowest rank, bench (index order) before line
 * (back to front: the front slot is the one the player built around).
 * Null when there is none, or when it would be a downgrade.
 */
export const soulPactDonor = (s: RunState, target: UnitLoc): { unit: LegionUnit; loc: UnitLoc } | null => {
  const t = unitAt(s, target)
  if (!t) return null
  const candidates: { unit: LegionUnit; loc: UnitLoc }[] = []
  s.bench.forEach((u, index) => { if (u) candidates.push({ unit: u, loc: { zone: 'bench', index } }) })
  for (let index = s.line.length - 1; index >= 0; index--) {
    const u = s.line[index]
    if (u) candidates.push({ unit: u, loc: { zone: 'line', index } })
  }
  let best: { unit: LegionUnit; loc: UnitLoc } | null = null
  for (const c of candidates) {
    if (sameLoc(c.loc, target) || isTwin(c.unit, t)) continue
    if (!best || c.unit.rank < best.unit.rank) best = c
  }
  if (!best || best.unit.rank > t.rank) return null
  return best
}

/** Use the Soul Pact offer on `target`: its weakest other unit becomes a copy. */
export const soulPact = (s: RunState, offerIndex: number, target: UnitLoc): SoulPactResult => {
  if (s.phase !== 'shop') return blocked(s, 'phase')
  const offer = offerAt(s, offerIndex)
  if (!offer || offer.kind !== 'relic' || offer.relic !== 'soulPact') return blocked(s, 'badOffer')
  if (offer.sold) return blocked(s, 'sold')
  if (!isValidLoc(target, s)) return blocked(s, 'badLoc')
  const t = unitAt(s, target)
  if (!t) return blocked(s, 'badLoc')
  if (s.gold < offer.cost) return blocked(s, 'gold')
  const donor = soulPactDonor(s, target)
  if (!donor) return blocked(s, 'noDonor')
  const d = draft(s)
  d.gold -= offer.cost
  markSold(d, offerIndex)
  const copy = mint(d, t)
  put(d, donor.loc, copy)
  return { ok: true, state: d, target: t, replaced: donor.unit, copy, at: donor.loc }
}

/**
 * Drag an owned unit from `from` to `to`: empty → move; identical & below the
 * capstone → merge into `to`; anything else → swap.
 */
export const moveUnit = (s: RunState, from: UnitLoc, to: UnitLoc): MoveResult => {
  if (s.phase !== 'shop') return blocked(s, 'phase')
  if (!isValidLoc(from, s) || !isValidLoc(to, s) || sameLoc(from, to) || !slotOpen(s, to)) return blocked(s, 'badLoc')
  const unit = unitAt(s, from)
  if (!unit) return blocked(s, 'badLoc')
  const other = unitAt(s, to)
  const d = draft(s)
  if (!other) {
    put(d, from, null)
    put(d, to, unit)
    return { ok: true, state: d, kind: 'moved', from, to, unit, displaced: null, merged: null }
  }
  // A twin (or, from round 5, a fusion pair at the same rank) merges into `to`; anything else swaps.
  const mergedRef = mergeResult(unit, other, s.round)
  if (mergedRef || isTwin(unit, other)) {
    if (!mergedRef) return blocked(s, 'maxRank')
    const result = mint(d, mergedRef)
    put(d, from, null)
    put(d, to, result)
    d.mergedThisShop = [...(d.mergedThisShop ?? []), result.uid]
    return { ok: true, state: d, kind: 'merged', from, to, unit, displaced: other, merged: { result, at: to } }
  }
  put(d, from, other)
  put(d, to, unit)
  return { ok: true, state: d, kind: 'swapped', from, to, unit, displaced: other, merged: null }
}

/** Sell an owned unit for `sellValue(rank)` gold. */
export const sell = (s: RunState, from: UnitLoc): SellResult => {
  if (s.phase !== 'shop') return blocked(s, 'phase')
  if (!isValidLoc(from, s)) return blocked(s, 'badLoc')
  const unit = unitAt(s, from)
  if (!unit) return blocked(s, 'badLoc')
  const d = draft(s)
  const gold = sellValue(unit.rank)
  put(d, from, null)
  d.gold += gold
  return { ok: true, state: d, unit, gold }
}

/** Can the rewarded free reroll be offered right now (GDD §10)? The UI also
 *  requires the `reroll` feature to be revealed. */
export const adRerollEligible = (s: RunState): boolean =>
  s.phase === 'shop' && s.gold < REROLL_COST && !s.shop.adRerollUsed && (s.adRerolls ?? 0) < AD_REROLLS_PER_RUN && !freeRerollReady(s)

/**
 * Idea 4 of the 0.6.1 event analysis (owner 2026-12-21, an "unsure" experiment): no dead shop in
 * the first run. In rounds EMPTY_SHOP_FREE_ROUNDS, once a shop's unit cards are all sold and gold
 * is left (≥ 1, a card's price), its next reroll is free — the button turns "Free" and glows.
 * (R02: 24 % of the players spent nothing, 63 % about a fifth of their gold.)
 */
export const EMPTY_SHOP_FREE_ROUNDS: readonly [number, number] = [2, 3]
export const emptyShopFreeReroll = (s: Pick<RunState, 'phase' | 'round' | 'shop'> & Partial<Pick<RunState, 'runIndex' | 'gold' | 'showOff'>>): boolean =>
  s.phase === 'shop' && s.runIndex === 1 && !s.showOff &&
  s.round >= EMPTY_SHOP_FREE_ROUNDS[0] && s.round <= EMPTY_SHOP_FREE_ROUNDS[1] &&
  (s.gold ?? 0) >= MIN_UNIT_COST &&
  s.shop.offers.some((o) => o.kind === 'unit') && s.shop.offers.every((o) => o.kind !== 'unit' || o.sold)

/** This shop's free reroll (every FREE_REROLL_EVERY rounds, or a first-run empty shop) is still unused. */
export const freeRerollReady = (s: Pick<RunState, 'phase' | 'round' | 'shop'> & Partial<Pick<RunState, 'runIndex' | 'gold' | 'showOff'>>): boolean =>
  s.phase === 'shop' && !s.shop.freeRerollUsed && (freeRerollRound(s.round) || emptyShopFreeReroll(s))

/** Reroll every non-frozen card: free on an every-5th-round shop's first reroll,
 *  else `REROLL_COST` gold, or `ad: true` (the rewarded free reroll — once per
 *  shop, `AD_REROLLS_PER_RUN` per run). */
export const reroll = (s: RunState, ctx: ShopContext, opts: { ad?: boolean } = {}): RerollResult => {
  if (s.phase !== 'shop') return blocked(s, 'phase')
  const ad = !!opts.ad
  const free = !ad && freeRerollReady(s)
  if (free) {
    // no price
  } else if (ad) {
    if (s.shop.adRerollUsed) return blocked(s, 'adUsed')
    if ((s.adRerolls ?? 0) >= AD_REROLLS_PER_RUN) return blocked(s, 'adCap')
  } else if (s.gold < REROLL_COST) {
    return blocked(s, 'gold')
  }
  const d = draft(s)
  const rerollIndex = s.shop.rerolls + 1
  if (ad) d.adRerolls = (s.adRerolls ?? 0) + 1
  else if (!free) d.gold -= REROLL_COST
  d.shop = {
    offers: rollShop({
      seed: d.seed,
      round: d.round,
      rerollIndex,
      runIndex: d.runIndex,
      families: ctx.families,
      relicPool: ctx.relicPool,
      featureRelic: ctx.featureRelic,
      ownedRelics: d.relics,
      owned: ownedUnits(d),
      line: d.line.filter((u): u is LegionUnit => !!u),
      carry: s.shop.offers
    }),
    rerolls: rerollIndex,
    adRerollUsed: s.shop.adRerollUsed || ad,
    ...(free || s.shop.freeRerollUsed ? { freeRerollUsed: true } : {})
  }
  return { ok: true, state: d, paidWith: ad ? 'ad' : free ? 'free' : 'gold' }
}

/** Freeze / unfreeze an unsold card: a frozen card survives rerolls and the
 *  next shop, in its position. */
export const toggleFreeze = (s: RunState, offerIndex: number): FreezeResult => {
  if (s.phase !== 'shop') return blocked(s, 'phase')
  const offer = offerAt(s, offerIndex)
  if (!offer) return blocked(s, 'badOffer')
  if (offer.sold) return blocked(s, 'sold')
  const d = draft(s)
  const frozen = !offer.frozen
  d.shop.offers[offerIndex] = { ...offer, frozen }
  return { ok: true, state: d, frozen }
}

// ─── Battle flow ────────────────────────────────────────────────────────────

/** FIGHT is allowed: shop phase and at least one unit in the line. */
export const canFight = (s: RunState): boolean => s.phase === 'shop' && s.line.some((u) => !!u)

/** The seed of the current round's battle. */
export const battleSeed = (s: Pick<RunState, 'seed' | 'round'>): number => hashSeed(s.seed, s.round, 'battle')

/** The player's battle side: the line as fighters + the slot relics. */
export const playerSide = (s: Pick<RunState, 'line' | 'relics' | 'showOff'>): BattleSideSpec => ({
  units: s.line.map((u) => (u ? { kind: 'fighter' as const, family: u.family, rank: u.rank } : null)),
  // The show-off prologue lends its one-time meteor (never auto-cast, aimed at SHOW_OFF_METEOR_HP).
  ...(s.showOff
    ? { relics: ['meteor' as const], meteorAim: SHOW_OFF_METEOR_HP, hpScale: SHOW_OFF_HP_SCALE }
    : { relics: s.relics.filter((r) => r !== 'soulPact') })
})

/** The deterministic battle of the current round (needs the opponent). */
export const battleInitFor = (s: RunState): BattleInit | null =>
  s.opponent ? { seed: battleSeed(s), round: s.round, player: playerSide(s), enemy: s.opponent.side } : null

/** FIGHT: lock the rolled opponent in and enter the battle phase. */
export const beginBattle = (s: RunState, opponent: OpponentInfo): SimpleResult => {
  if (s.phase !== 'shop') return blocked(s, 'phase')
  if (!canFight(s)) return blocked(s, 'emptyLine')
  const d = draft(s)
  d.phase = 'battle'
  d.opponent = opponent
  d.battleInputs = []
  return { ok: true, state: d }
}

/** A stored input: whole step, and the aimed salvo's scale only when it is a real number. */
const cleanInput = (i: BattleInput): BattleInput => {
  const out: BattleInput = { step: Math.max(0, Math.floor(i.step)), action: 'meteor' }
  if (typeof i.scale === 'number' && Number.isFinite(i.scale) && i.scale >= 0) out.scale = i.scale
  return out
}

/** Record a live battle input (meteor tap) so a re-sim reproduces the fight. */
export const recordInput = (s: RunState, input: BattleInput): SimpleResult => {
  if (s.phase !== 'battle') return blocked(s, 'phase')
  if (!input || !Number.isFinite(input.step) || input.action !== 'meteor') return blocked(s, 'badLoc')
  const d = draft(s)
  d.battleInputs.push(cleanInput(input))
  return { ok: true, state: d }
}

/** The relic a boss win grants: deterministic from the run seed + round, an
 *  unlocked relic the player doesn't own (never Soul Pact — it's shop-only). */
export const bossRewardRelic = (s: RunState, relicPool: readonly RelicId[]): RelicId | null => {
  if (s.relics.length >= RELIC_SLOTS) return null
  const pool = relicPool.filter((r) => r !== 'soulPact' && !s.relics.includes(r))
  if (!pool.length) return null
  return createRng(hashSeed(s.seed, s.round, 'bossRelic')).pick(pool) ?? null
}

/** Apply the finished battle → recap. */
export const applyBattleResult = (s: RunState, result: Pick<BattleResult, 'outcome'>, ctx: ShopContext): BattleApplied => {
  if (s.phase !== 'battle') return blocked(s, 'phase')
  const d = draft(s)
  const boss = isBossRound(s.round)
  let lifeLost = false
  let forgiven = false
  let relicReward: RelicId | null = null
  if (s.showOff) {
    // the prologue: no win, no heart
  } else if (result.outcome === 'win') {
    d.wins += 1
    if (boss) {
      relicReward = bossRewardRelic(s, ctx.relicPool)
      if (relicReward) d.relics.push(relicReward)
    }
  } else if (result.outcome === 'loss' && !boss) {
    if (s.runIndex === 1 && !s.forgivenLoss) {
      forgiven = true
      d.forgivenLoss = true
    } else {
      lifeLost = true
      d.lives = Math.max(0, s.lives - 1)
    }
  }
  const opp = s.opponent
  const record: RoundRecord = {
    round: s.round,
    outcome: result.outcome,
    opponent: {
      source: opp?.source ?? 'bot',
      name: opp?.name ?? '',
      ...(opp?.nameIsKey ? { nameIsKey: true } : {}),
      trophies: opp?.trophies ?? 0
    },
    lifeLost,
    bossRound: boss,
    ...(relicReward ? { relicReward } : {}),
    ...(opp?.director ? { director: opp.director } : {})
  }
  d.history.push(record)
  d.phase = 'recap'
  return { ok: true, state: d, record, lifeLost, forgiven, relicReward }
}

/** The run is decided: crowned, or out of hearts. */
export const isRunOver = (s: Pick<RunState, 'wins' | 'lives'>): boolean => s.wins >= WINS_TO_CROWN || s.lives <= 0

/** End the run where it stands (crowned if it has the wins). */
export const endRun = (s: RunState): RunState => {
  if (s.phase === 'ended') return s
  const d = draft(s)
  d.phase = 'ended'
  d.opponent = s.phase === 'battle' ? null : s.opponent
  d.battleInputs = []
  d.end = { crowned: s.wins >= WINS_TO_CROWN, wins: s.wins, rounds: s.history.length }
  return d
}

/** Leave the recap: next round's shop, or the end of the run. */
export const closeRecap = (s: RunState, ctx: ShopContext): RecapClosed => {
  if (s.phase !== 'recap') return blocked(s, 'phase')
  if (s.showOff) {
    // The prologue is over: its Mote stays on the line as the first-run gift, round 1 opens.
    const { showOff: _prologue, ...rest } = s
    const fresh: RunState = {
      ...rest,
      round: 1,
      wins: 0,
      lives: s.maxLives,
      bench: s.bench.map(() => null),
      line: s.line.map((u) => (u && SHOW_OFF_LENT.has(u.family) ? null : u)),
      history: [],
      opponent: null,
      battleInputs: []
    }
    return { ok: true, state: openShop(fresh, ctx), ended: false }
  }
  if (isRunOver(s)) return { ok: true, state: endRun(s), ended: true }
  const next = openShop({ ...s, round: s.round + 1 }, ctx)
  return { ok: true, state: next, ended: false }
}

/** Rewarded Second Chance: at 0 hearts on the recap, once per run → 1 heart. */
export const grantSecondChance = (s: RunState): SimpleResult => {
  if (s.phase !== 'recap') return blocked(s, 'phase')
  if (s.lives > 0 || s.wins >= WINS_TO_CROWN) return blocked(s, 'notDown')
  if (s.secondChanceUsed) return blocked(s, 'used')
  const d = draft(s)
  d.lives = 1
  d.secondChanceUsed = true
  return { ok: true, state: d }
}

/** Trailing streak of identical outcomes at the end of the history. */
export const trailingStreak = (history: readonly RoundRecord[]): { outcome: RoundRecord['outcome'] | null; length: number } => {
  const last = history[history.length - 1]
  if (!last) return { outcome: null, length: 0 }
  let n = 0
  for (let i = history.length - 1; i >= 0 && history[i]!.outcome === last.outcome; i--) n++
  return { outcome: last.outcome, length: n }
}

// ─── Persistence ────────────────────────────────────────────────────────────

const PHASES: readonly RunPhase[] = ['shop', 'battle', 'recap', 'ended']

const sanitizeUnit = (u: unknown): LegionUnit | null => {
  if (!u || typeof u !== 'object') return null
  const r = u as Record<string, unknown>
  if (!isFamilyId(r.family)) return null
  const rank = Math.floor(Number(r.rank))
  const uid = Math.floor(Number(r.uid))
  if (!Number.isFinite(rank) || rank < 1 || rank > maxRank(r.family)) return null
  if (!Number.isFinite(uid) || uid < 0) return null
  return { family: r.family, rank, uid }
}

const sanitizeSlots = (arr: unknown, size: number): (LegionUnit | null)[] => {
  const src = Array.isArray(arr) ? arr : []
  return Array.from({ length: size }, (_, i) => sanitizeUnit(src[i]))
}

const sanitizeOffer = (o: unknown): ShopOffer | null => {
  if (!o || typeof o !== 'object') return null
  const r = o as Record<string, unknown>
  const id = Math.floor(Number(r.id))
  const cost = Math.floor(Number(r.cost))
  if (!Number.isFinite(id) || !Number.isFinite(cost) || cost < 0) return null
  const base = { id, cost, frozen: r.frozen === true, sold: r.sold === true }
  if (r.kind === 'unit') {
    const u = r.unit as Record<string, unknown> | undefined
    if (!u || !isFamilyId(u.family)) return null
    const rank = Math.floor(Number(u.rank))
    if (!Number.isFinite(rank) || rank < 1 || rank > maxRank(u.family)) return null
    return { ...base, kind: 'unit', unit: { family: u.family, rank } }
  }
  if (r.kind === 'relic' && isRelicId(r.relic)) return { ...base, kind: 'relic', relic: r.relic }
  return null
}

const int = (v: unknown, min: number, fallback: number): number => {
  const n = Math.floor(Number(v))
  return Number.isFinite(n) && n >= min ? n : fallback
}

/**
 * Validate a persisted run. Returns null when the snapshot is unusable (the
 * caller starts a fresh run); otherwise a clean copy with every unit, offer
 * and relic checked, and `nextUid` bumped past every uid in use.
 */
export const sanitizeRun = (raw: unknown): RunState | null => {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (r.v !== 1 || typeof r.runId !== 'string' || !PHASES.includes(r.phase as RunPhase)) return null
  const bench = sanitizeSlots(r.bench, BENCH_SIZE)
  // 5 or 6 slots, as the run was opened (older saves: 5)
  const line = sanitizeSlots(r.line, Array.isArray(r.line) && r.line.length >= LINE_SIZE ? LINE_SIZE : LINE_BASE)
  // Duplicate uids (a corrupt merge of two snapshots) would confuse keyed
  // rendering — re-number the later copies.
  const seen = new Set<number>()
  let maxUid = 0
  for (const u of [...bench, ...line]) if (u) maxUid = Math.max(maxUid, u.uid)
  let nextUid = Math.max(int(r.nextUid, 1, 1), maxUid + 1)
  const dedupe = (u: LegionUnit | null): LegionUnit | null => {
    if (!u) return u
    if (!seen.has(u.uid)) { seen.add(u.uid); return u }
    const fresh = { ...u, uid: nextUid++ }
    seen.add(fresh.uid)
    return fresh
  }
  const shopRaw = (r.shop ?? {}) as Record<string, unknown>
  const offers = (Array.isArray(shopRaw.offers) ? shopRaw.offers : []).map(sanitizeOffer).filter((o): o is ShopOffer => !!o)
  const relics = (Array.isArray(r.relics) ? r.relics : []).filter(isRelicId).filter((x, i, a) => x !== 'soulPact' && a.indexOf(x) === i).slice(0, RELIC_SLOTS)
  const history = (Array.isArray(r.history) ? r.history : []).filter((h): h is RoundRecord =>
    !!h && typeof h === 'object' && Number.isFinite((h as RoundRecord).round) && ['win', 'loss', 'draw'].includes((h as RoundRecord).outcome))
  const inputs = (Array.isArray(r.battleInputs) ? r.battleInputs : []).filter((i): i is BattleInput =>
    !!i && typeof i === 'object' && Number.isFinite((i as BattleInput).step) && (i as BattleInput).action === 'meteor').map(cleanInput)
  let phase = r.phase as RunPhase
  const opponent = (r.opponent && typeof r.opponent === 'object' && (r.opponent as OpponentInfo).side) ? r.opponent as OpponentInfo : null
  // A battle without its opponent cannot be replayed — fall back to the shop
  // of the same round (nothing was decided yet).
  if ((phase === 'battle' || phase === 'recap') && !opponent) phase = phase === 'battle' ? 'shop' : phase
  const maxLives = int(r.maxLives, 1, START_LIVES)
  const end = r.end && typeof r.end === 'object'
    ? { crowned: (r.end as Record<string, unknown>).crowned === true, wins: int((r.end as Record<string, unknown>).wins, 0, 0), rounds: int((r.end as Record<string, unknown>).rounds, 0, 0) }
    : null
  const out: RunState = {
    v: 1,
    runId: r.runId,
    runIndex: int(r.runIndex, 1, 1),
    seed: int(r.seed, 0, 0) >>> 0,
    round: int(r.round, 1, 1),
    wins: int(r.wins, 0, 0),
    lives: Math.min(maxLives, int(r.lives, 0, maxLives)),
    maxLives,
    gold: int(r.gold, 0, 0),
    phase,
    bench: bench.map(dedupe),
    line: line.map(dedupe),
    relics,
    shop: { offers, rerolls: int(shopRaw.rerolls, 0, 0), adRerollUsed: shopRaw.adRerollUsed === true, ...(shopRaw.freeRerollUsed === true ? { freeRerollUsed: true } : {}) },
    opponent,
    battleInputs: inputs,
    history,
    nextUid,
    forgivenLoss: r.forgivenLoss === true,
    secondChanceUsed: r.secondChanceUsed === true,
    adRerolls: Math.min(AD_REROLLS_PER_RUN, int(r.adRerolls, 0, 0)),
    ...(r.showOff === true ? { showOff: true } : {}),
    ...(Array.isArray(r.mergedThisShop) && phase !== 'ended'
      ? { mergedThisShop: (r.mergedThisShop as unknown[]).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < nextUid).slice(-16) }
      : {}),
    end: phase === 'ended' ? (end ?? { crowned: int(r.wins, 0, 0) >= WINS_TO_CROWN, wins: int(r.wins, 0, 0), rounds: history.length }) : null
  }
  out.nextUid = nextUid
  return out
}

/** Portrait tier of a unit ref (codex / discovery). */
export const tierOf = (u: UnitRef): number => portraitTier(u.family, u.rank)
