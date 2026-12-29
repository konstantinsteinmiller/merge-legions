/**
 * The Merge Legions shop (GDD.md §2, §8): which cards a shop phase offers.
 *
 * PURE and DETERMINISTIC. Every roll is seeded by
 * `hashSeed(run.seed, round, rerollIndex)`, so the same run reproduces the
 * same shop after a reload, on another device after a cloud sync, and inside
 * the bot simulator — bots shop with exactly these rules (`bots.ts`), which is
 * what keeps a seeded bot army an honest stand-in for a real player's ghost.
 *
 * What a roll contains:
 *  - `unitOffersForRound(round)` unit cards. Families come from the profile's
 *    unlocked pool; the rank is drawn from `RANK_WEIGHTS` up to
 *    `maxOfferRank(round)` — mostly low ranks (merging stays the natural way
 *    up) but the top rank of the ladder always has a visible share (the
 *    jackpot card a player remembers).
 *  - A TWIN ASSIST: when the fresh cards hold no twin of anything the player
 *    owns, one card is — with `TWIN_ASSIST_CHANCE` — swapped for a copy of an
 *    owned mergeable unit. With 4 families the raw odds already make twins
 *    common; with 8 families and 5 ranks they thin out, and "I can merge
 *    something" is the heartbeat of the shop phase.
 *  - From `RELIC_OFFER_FROM_ROUND`, one relic card (last position): an unowned
 *    relic from the unlocked pool while a relic slot is free. Soul Pact is an
 *    instant (it never takes a slot) so it can still appear with full slots,
 *    but only when the player owns ≥ 2 units (it needs a donor).
 *  - Frozen, unsold cards of the previous shop survive (SAP-style) in their
 *    own position and stay frozen until the player taps them again.
 *
 * FIRST RUN (runIndex === 1) is scripted so the opening minute teaches itself
 * (GDD §8), after the show-off prologue (`SHOW_OFF_LINE` in run.ts, no shop):
 * round 1 = three Magma Motes; round 2 = two Frost + one Mote (a second family +
 * an ember twin); round 3's relic card is Meteor or Shield Crest — 0.1.0's
 * balance. Rerolls inside those shops roll normally.
 */
import { FAMILIES, STARTER_FAMILIES, FUSION_ORDER, fusionOf, maxRank, minRank, type FamilyId } from '@/game/legion/families'
import { createRng, hashSeed, type Rng } from '@/game/legion/rng'
import {
  RELIC_COST,
  RELIC_OFFER_FROM_ROUND,
  RELIC_SLOTS,
  maxOfferRank,
  unitCost,
  unitOffersForRound
} from '@/game/legion/constants'
import type { RelicId, ShopOffer, UnitRef } from '@/game/legion/types'

/**
 * Rank odds per shop card, indexed by `maxOfferRank(round)` (1..5). Each row
 * sums to 1. The lowest rank always leads (two copies of it are one merge
 * away), the top rank never drops under ~7 % per card — with 4–5 cards per
 * shop that is a top-rank card roughly every third shop.
 */
export const RANK_WEIGHTS: Readonly<Record<number, readonly number[]>> = {
  1: [1],
  2: [0.68, 0.32],
  3: [0.52, 0.31, 0.17],
  4: [0.44, 0.28, 0.18, 0.1],
  5: [0.38, 0.26, 0.18, 0.11, 0.07]
}

/** Chance that a roll with no twin of an owned unit gets one card swapped for
 *  such a twin. Measured in `tests/legion/core/shop.test.ts`. */
export const TWIN_ASSIST_CHANCE = 0.4
/** Idea 4 of the 0.6.1 event analysis (an "unsure" experiment): through this round of the
 *  FIRST run every roll — rerolls too — holds a twin of something the player owns. */
export const GUARANTEED_TWIN_UNTIL_ROUND = 3

/** The two relics the first run's round-3 shop may script (GDD §8). */
export const FTUE_RELICS: readonly RelicId[] = ['meteor', 'shieldCrest']

export interface ShopRollArgs {
  /** `RunState.seed`. */
  seed: number
  round: number
  /** 0 = the shop's opening roll, n = the n-th reroll of this shop phase. */
  rerollIndex: number
  /** 1 = the scripted first run. */
  runIndex: number
  /** Family pool (the profile's unlocked families). Empty → the starter four. */
  families: readonly FamilyId[]
  /** Relics that may be offered (the profile's unlocked relics). */
  relicPool: readonly RelicId[]
  /** An unlocked relic the player has never used (Soul Pact): the first relic card of a run (round
   *  `RELIC_OFFER_FROM_ROUND`, opening roll) shows it, so unlocking it is followed by meeting it — and by its lesson. */
  featureRelic?: RelicId
  /** Relics already in the player's relic strip. */
  ownedRelics: readonly RelicId[]
  /** Every unit the player owns (bench + line) — twin assist + Soul Pact gate. */
  owned: readonly UnitRef[]
  /** The units on the line (arena pads): the round-5 shop offers a cross-merge partner for one of them. */
  line?: readonly UnitRef[]
  /** The offers of the shop being replaced; only frozen, unsold ones survive. */
  carry: readonly ShopOffer[]
}

/** The deterministic seed of one shop roll. */
export const shopSeed = (seed: number, round: number, rerollIndex: number): number =>
  hashSeed(seed, round, rerollIndex)

/** Same family + rank. */
export const isTwin = (a: UnitRef, b: UnitRef): boolean => a.family === b.family && a.rank === b.rank

/** Two units that would merge: twins below the family's capstone rank. */
export const canMergePair = (a: UnitRef, b: UnitRef): boolean => isTwin(a, b) && a.rank < maxRank(a.family)

/** The round whose shop guarantees a fusion card and shows the demo. The PLAYER may fuse in any round (owner, 2026-12-29). */
export const CROSS_MERGE_FROM_ROUND = 5
/** Enemy armies fuse from this round on, so the first rounds stay as easy as they were (owner, 2026-12-29). */
export const ENEMY_FUSION_FROM_ROUND = 5

/**
 * Two units of ONE fusion pair's families at the same rank → that pair's fusion one rank up (families.ts
 * `FUSION_ORDER`): two rank-1s make a rank-2 fusion, the line ends at rank 6. No round gate: enemies ask bots.ts `enemyFusion`.
 */
export const crossMergeResult = (a: UnitRef, b: UnitRef): UnitRef | null => {
  if (a.rank !== b.rank) return null
  const fusion = fusionOf(a.family, b.family)
  if (!fusion) return null
  const rank = Math.max(minRank(fusion), a.rank + 1)
  return rank <= maxRank(fusion) ? { family: fusion, rank } : null
}

/**
 * THE player's merge rule (run.ts `buy` / `moveUnit`, the drag intents): twins below the capstone climb one rank in
 * their own line; a fusion pair at the same rank becomes the fusion. Null: no merge (a swap, or a refusal).
 */
export const mergeResult = (a: UnitRef, b: UnitRef): UnitRef | null => {
  if (isTwin(a, b)) return canMergePair(a, b) ? { family: a.family, rank: a.rank + 1 } : null
  return crossMergeResult(a, b)
}

/** Families that cross-merge with `family` (its fusion partners). */
export const crossPartners = (family: FamilyId): FamilyId[] => {
  const out: FamilyId[] = []
  for (const id of FUSION_ORDER) {
    const [p, q] = FAMILIES[id].parents!
    if (p === family) out.push(q)
    else if (q === family) out.push(p)
  }
  return out
}

/** Offer ids are unique across a whole run (round, reroll, position) so a
 *  frozen card keeps its identity — and its Vue key — across shops. */
export const offerId = (round: number, rerollIndex: number, slot: number): number =>
  round * 100_000 + Math.min(9_999, Math.max(0, rerollIndex)) * 10 + slot

/** Draw a rank from `RANK_WEIGHTS` for this round, clamped to the family. */
export const rollRank = (rng: Rng, round: number, family: FamilyId): number => {
  const top = Math.max(1, Math.min(5, maxOfferRank(round)))
  const weights = RANK_WEIGHTS[top] ?? RANK_WEIGHTS[1]!
  const idx = rng.weighted(weights)
  return Math.max(1, Math.min(maxRank(family), idx + 1))
}

/**
 * Relics a relic card may show right now: unowned unlocked relics while a slot
 * is free, plus Soul Pact (instant, slot-free) once the player owns ≥ 2 units.
 */
export const relicOfferPool = (
  relicPool: readonly RelicId[],
  ownedRelics: readonly RelicId[],
  ownedUnitCount: number
): RelicId[] => {
  const out: RelicId[] = []
  const slotsFree = ownedRelics.length < RELIC_SLOTS
  for (const r of relicPool) {
    if (out.includes(r)) continue
    if (r === 'soulPact') {
      if (ownedUnitCount >= 2) out.push(r)
    } else if (slotsFree && !ownedRelics.includes(r)) {
      out.push(r)
    }
  }
  return out
}

const unitOffer = (id: number, unit: UnitRef): ShopOffer => ({
  id, kind: 'unit', unit: { family: unit.family, rank: unit.rank }, cost: unitCost(unit.rank), frozen: false, sold: false
})

const relicOffer = (id: number, relic: RelicId): ShopOffer => ({
  id, kind: 'relic', relic, cost: RELIC_COST, frozen: false, sold: false
})

/** Scripted first-run unit cards, or null when the round is not scripted. */
const scriptedUnits = (a: ShopRollArgs): UnitRef[] | null => {
  if (a.runIndex !== 1 || a.rerollIndex !== 0) return null
  // Round 1 is balanced around the prologue's gift Mote (owner, 2026-12-16): the
  // first Mote dropped on it is the first merge (rank 2), a second Mote and a Frost
  // fill the line — the same three cards of value as 0.1.0's three Motes, so the
  // line is one T1 stronger, and round 1's enemy is tuned to the line actually built.
  // Round 2 = two Frost + a Mote: the Frost pair, and the Mote twins round 1's spare
  // Mote — two rank-2 Embers that merge on into rank 3.
  if (a.round === 1) return [{ family: 'ember', rank: 1 }, { family: 'ember', rank: 1 }, { family: 'frost', rank: 1 }]
  if (a.round === 2) return [{ family: 'frost', rank: 1 }, { family: 'frost', rank: 1 }, { family: 'ember', rank: 1 }]
  return null
}

/**
 * Roll a shop. Returns the full offer row: unit cards first (index = card
 * position), the relic card (if any) last. Frozen carried cards keep their
 * position; every other position gets a fresh card.
 */
export const rollShop = (a: ShopRollArgs): ShopOffer[] => {
  const rng = createRng(shopSeed(a.seed, a.round, a.rerollIndex))
  const families = a.families.length ? [...a.families] : [...STARTER_FAMILIES]
  const unitCount = unitOffersForRound(a.round)

  // ── Frozen cards that survive ──────────────────────────────────────────
  const carriedUnits = new Map<number, ShopOffer>()
  let carriedRelic: ShopOffer | null = null
  a.carry.forEach((o, i) => {
    if (!o.frozen || o.sold) return
    if (o.kind === 'relic') {
      if (!carriedRelic) carriedRelic = { ...o }
      return
    }
    if (!o.unit) return
    // Card counts never shrink round over round, so the old position is
    // normally still a unit position; if not, take the first free one.
    let slot = i < unitCount && !carriedUnits.has(i) ? i : -1
    if (slot < 0) for (let s = 0; s < unitCount; s++) if (!carriedUnits.has(s)) { slot = s; break }
    if (slot >= 0) carriedUnits.set(slot, { ...o, unit: { ...o.unit } })
  })

  // ── Unit cards ─────────────────────────────────────────────────────────
  const script = scriptedUnits(a)
  const units: ShopOffer[] = []
  const freshSlots: number[] = []
  for (let s = 0; s < unitCount; s++) {
    const kept = carriedUnits.get(s)
    if (kept) { units.push(kept); continue }
    // Always consume the same draws per position so a scripted round and a
    // carried card never shift the stream of the positions after them.
    const family = families[rng.int(families.length)]!
    const rank = rollRank(rng, a.round, family)
    const unit = script?.[s] ?? { family, rank }
    units.push(unitOffer(offerId(a.round, a.rerollIndex, s), unit))
    freshSlots.push(s)
  }

  // ── Twin assist ────────────────────────────────────────────────────────
  const assistRoll = rng.next()
  const assistPick = rng.next()
  if (!script && freshSlots.length) {
    const top = maxOfferRank(a.round)
    const mergeable = a.owned.filter((u) => u.rank <= top && u.rank < maxRank(u.family) && FAMILIES[u.family] !== undefined)
    const hasTwin = units.some((o) => o.unit && mergeable.some((u) => isTwin(u, o.unit!)))
    // Idea 4 (0.6.1 analysis, owner 2026-12-21): the first run's rounds 1–3 always hold a merge.
    const chance = a.runIndex === 1 && a.round <= GUARANTEED_TWIN_UNTIL_ROUND ? 1 : TWIN_ASSIST_CHANCE
    if (!hasTwin && mergeable.length && assistRoll < chance) {
      // Lower ranks first: a rank-1 twin is the merge a player can act on now.
      const weights = mergeable.map((u) => 1 / u.rank)
      let total = 0
      for (const w of weights) total += w
      let r = assistPick * total
      let pick = mergeable[mergeable.length - 1]!
      for (let i = 0; i < mergeable.length; i++) {
        r -= weights[i]!
        if (r < 0) { pick = mergeable[i]!; break }
      }
      const slot = freshSlots[freshSlots.length - 1]!
      units[slot] = unitOffer(offerId(a.round, a.rerollIndex, slot), pick)
    }
  }

  // ── Cross-merge card (round 5's opening roll) ─────────────────────────
  // The shop that introduces cross-family merges always holds a card that fuses with a unit on the arena pads:
  // same rank, the other family of a fusion pair, from the unlocked pool. The cheapest such pairing wins; bench
  // units stand in when no line unit has a partner in the pool.
  if (a.round === CROSS_MERGE_FROM_ROUND && a.rerollIndex === 0 && freshSlots.length) {
    const card = crossMergeCard(a.line ?? [], a.owned, families)
    if (card && !units.some((o) => o.unit && [...(a.line ?? []), ...a.owned].some((u) => crossMergeResult(u, o.unit!)))) {
      const slot = freshSlots[0]!
      units[slot] = unitOffer(offerId(a.round, a.rerollIndex, slot), card)
    }
  }

  // ── Relic card ─────────────────────────────────────────────────────────
  const out = units
  const relicSlotId = offerId(a.round, a.rerollIndex, unitCount)
  const relicDraw = rng.next()
  if (carriedRelic) {
    out.push(carriedRelic)
  } else if (a.round >= RELIC_OFFER_FROM_ROUND) {
    const pool = relicOfferPool(a.relicPool, a.ownedRelics, a.owned.length)
    let relic: RelicId | undefined
    if (a.runIndex === 1 && a.round === RELIC_OFFER_FROM_ROUND && a.rerollIndex === 0) {
      const ftue = FTUE_RELICS.filter((r) => pool.includes(r))
      if (ftue.length) relic = ftue[Math.floor(relicDraw * ftue.length)]
    }
    if (!relic && a.featureRelic && a.runIndex > 1 && a.round === RELIC_OFFER_FROM_ROUND && a.rerollIndex === 0 && pool.includes(a.featureRelic)) {
      relic = a.featureRelic
    }
    if (!relic && pool.length) relic = pool[Math.floor(relicDraw * pool.length)]
    if (relic) out.push(relicOffer(relicSlotId, relic))
  }
  return out
}

/** A card that cross-merges with one of `line` (else `owned`): the lowest-rank pairing, partners in pool order. */
export const crossMergeCard = (line: readonly UnitRef[], owned: readonly UnitRef[], pool: readonly FamilyId[]): UnitRef | null => {
  for (const group of [line, owned]) {
    const sorted = [...group].sort((x, y) => x.rank - y.rank)
    for (const u of sorted) {
      for (const f of pool) {
        const card = { family: f, rank: u.rank }
        if (crossMergeResult(u, card)) return card
      }
    }
  }
  return null
}

/** Index of the relic card in an offer row, or -1. */
export const relicOfferIndex = (offers: readonly ShopOffer[]): number => offers.findIndex((o) => o.kind === 'relic')
