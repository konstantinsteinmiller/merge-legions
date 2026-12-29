/**
 * Merge Legions — WHAT a drag or a tap would do, as pure functions.
 *
 * The scene's pointer pipeline (`useLegionDrag.ts`) owns the gestures; this
 * module owns the decisions. Given the run's board (bench, line, offers, gold,
 * phase) and a source + a target drop key, it answers with the `DropIntent`
 * the arena lights, the lessons read and the executor performs:
 *
 *   owned unit  → twin          'merge'   (same family + rank, not a capstone)
 *   owned unit  → empty slot    'place'   (bench → line) / 'move' (anything else)
 *   owned unit  → other unit    'swap'    (identical capstones refuse: 'invalid')
 *   owned unit  → sell zone     'sell'    (only once `sell` is revealed)
 *   unit offer  → empty slot    'buy'
 *   unit offer  → twin          'merge'   (`buy(i, to)` merges straight into it)
 *   Soul Pact   → owned unit    'pact'    (needs a donor — mirrors `run.soulPactDonor`)
 *   relic offer → relic strip   'buy'
 *   anything that can't happen  'invalid' (the UI shakes and denies)
 *   nothing / the same slot     null      (a silent no-op)
 *
 * PURE: no Vue, no DOM — `tests/legion/scene/dragIntent.test.ts` drives it.
 * The drop-key grammar is the DOM's (`data-drop` / `data-drag-src`, plan §3.3)
 * plus one scene-local target: `relics` (the relic strip).
 */
import type { DropIntent } from '@/use/useLegionDragState'
import type { RelicId, RunPhase, ShopOffer, UnitLoc, UnitRef } from '@/game/legion/types'
import { fusionOf, isFusion, maxRank } from '@/game/legion/families'
import { mergeResult } from '@/game/legion/shop'
import { benchCapFor } from '@/game/legion/run'

export type DropZone = 'bench' | 'line' | 'shop' | 'sell' | 'relics'

export interface ParsedDropKey {
  zone: DropZone
  /** Slot / offer index; -1 for the zone-wide targets (`sell`, `relics`). */
  index: number
}

/** `bench-3` → { zone: 'bench', index: 3 }; `sell` → { zone: 'sell', index: -1 }. */
export const parseDropKey = (key: string | null | undefined): ParsedDropKey | null => {
  if (!key) return null
  if (key === 'sell') return { zone: 'sell', index: -1 }
  if (key === 'relics') return { zone: 'relics', index: -1 }
  const m = /^(bench|line|shop)-(\d+)$/.exec(key)
  if (!m) return null
  return { zone: m[1] as DropZone, index: Number(m[2]) }
}

export const locKey = (loc: UnitLoc): string => `${loc.zone}-${loc.index}`

/** A unit location from a drop key, or null for shop / sell / relics keys. */
export const keyLoc = (key: string | null | undefined): UnitLoc | null => {
  const p = parseDropKey(key)
  if (!p || (p.zone !== 'bench' && p.zone !== 'line')) return null
  return { zone: p.zone, index: p.index }
}

/** Everything the resolver needs to know about the run, in plain data. */
export interface IntentBoard {
  phase: RunPhase
  gold: number
  bench: readonly (UnitRef | null)[]
  line: readonly (UnitRef | null)[]
  offers: readonly ShopOffer[]
  /** `featureVisible('sell')` — the sell zone only exists once revealed. */
  sellEnabled: boolean
  /** Relics already owned (a relic can't be bought twice). */
  relics: readonly RelicId[]
  relicSlots: number
  /** The run's round: the open bench slots. Absent → every bench slot open. */
  round?: number
}

/** Bench slots locked this round take no drop (run.ts `slotOpen`). */
const slotLocked = (board: IntentBoard, zone: string, index: number): boolean =>
  (zone === 'bench' && board.round !== undefined && index >= benchCapFor(board.round) && !board.bench[index]) ||
  // the padlocked 6th line slot (until a run is won): past the run's own line
  (zone === 'line' && index >= board.line.length)

export type DragSourceInfo =
  | { key: string; kind: 'owned'; loc: UnitLoc; unit: UnitRef }
  | { key: string; kind: 'offer'; index: number; offer: ShopOffer }

export const unitAt = (board: IntentBoard, loc: UnitLoc): UnitRef | null => {
  const arr = loc.zone === 'bench' ? board.bench : board.line
  return arr[loc.index] ?? null
}

/** Same family AND rank — the pair `run.moveUnit` treats as twins. */
export const isTwin = (a: UnitRef | null | undefined, b: UnitRef | null | undefined): boolean =>
  !!a && !!b && a.family === b.family && a.rank === b.rank

/** Two units merge when they are twins and not capstones. */
export const canMerge = (a: UnitRef | null | undefined, b: UnitRef | null | undefined): boolean =>
  isTwin(a, b) && a!.rank < maxRank(a!.family)

const isSoulPact = (o: ShopOffer): boolean => o.kind === 'relic' && o.relic === 'soulPact'

/** Resolve a drag source key against the board (null if nothing draggable is there). */
export const sourceFromKey = (key: string | null | undefined, board: IntentBoard): DragSourceInfo | null => {
  const p = parseDropKey(key)
  if (!p || !key) return null
  if (p.zone === 'bench' || p.zone === 'line') {
    const loc: UnitLoc = { zone: p.zone, index: p.index }
    const unit = unitAt(board, loc)
    return unit ? { key, kind: 'owned', loc, unit } : null
  }
  if (p.zone === 'shop') {
    const offer = board.offers[p.index]
    return offer ? { key, kind: 'offer', index: p.index, offer } : null
  }
  return null
}

/**
 * Would Soul Pact on `target` find a donor? Mirrors `run.soulPactDonor`: the
 * weakest OTHER owned unit that is not already the target's twin, and never
 * one ranked above the target (that would be a downgrade).
 */
export const hasPactDonor = (board: IntentBoard, target: UnitLoc): boolean => {
  const t = unitAt(board, target)
  if (!t) return false
  let best: number | null = null
  const consider = (u: UnitRef | null, loc: UnitLoc): void => {
    if (!u || (loc.zone === target.zone && loc.index === target.index) || isTwin(u, t)) return
    if (best === null || u.rank < best) best = u.rank
  }
  board.bench.forEach((u, index) => consider(u, { zone: 'bench', index }))
  board.line.forEach((u, index) => consider(u, { zone: 'line', index }))
  return best !== null && best <= t.rank
}

/** Where a plain buy lands by default: the first empty bench slot, else the
 *  first empty line slot (mirrors `useLegionRun.buy`'s default). */
export const firstFreeLoc = (board: IntentBoard): UnitLoc | null => {
  const b = board.bench.findIndex((u, i) => !u && !slotLocked(board, 'bench', i))
  if (b >= 0) return { zone: 'bench', index: b }
  const l = board.line.findIndex((u) => !u)
  if (l >= 0) return { zone: 'line', index: l }
  return null
}

/**
 * What releasing `src` over `targetKey` does. `null` = nothing (released over
 * no target, or back onto its own slot) — the ghost simply glides home.
 */
export const resolveDropIntent = (
  src: DragSourceInfo | null,
  targetKey: string | null | undefined,
  board: IntentBoard
): DropIntent | null => {
  if (!src || !targetKey) return null
  if (targetKey === src.key) return null
  const target = parseDropKey(targetKey)
  if (!target) return null
  if (board.phase !== 'shop') return 'invalid'

  // ── An owned unit ──
  if (src.kind === 'owned') {
    if (target.zone === 'sell') return board.sellEnabled ? 'sell' : 'invalid'
    if (target.zone !== 'bench' && target.zone !== 'line') return null
    if (slotLocked(board, target.zone, target.index)) return 'invalid'
    const there = unitAt(board, { zone: target.zone, index: target.index })
    if (!there) return src.loc.zone === 'bench' && target.zone === 'line' ? 'place' : 'move'
    if (mergeResult(src.unit, there)) return 'merge'
    // Identical capstones: `moveUnit` refuses them (no merge, no swap).
    if (isTwin(src.unit, there)) return 'invalid'
    return 'swap'
  }

  // ── A shop offer ──
  const offer = src.offer
  if (offer.sold) return 'invalid'
  const affordable = board.gold >= offer.cost

  if (offer.kind === 'unit') {
    if (target.zone !== 'bench' && target.zone !== 'line') return null
    if (!affordable || slotLocked(board, target.zone, target.index)) return 'invalid'
    const there = unitAt(board, { zone: target.zone, index: target.index })
    if (!there) return 'buy'
    // Straight into a twin (or a fusion partner): `buy(i, to)` merges it there in one gesture.
    if (offer.unit && mergeResult(offer.unit, there)) return 'merge'
    return 'invalid'
  }

  if (isSoulPact(offer)) {
    if (target.zone !== 'bench' && target.zone !== 'line') return null
    const loc: UnitLoc = { zone: target.zone, index: target.index }
    if (!unitAt(board, loc)) return 'invalid'
    // The pact copies the target onto your weakest OTHER unit — it needs one.
    return affordable && hasPactDonor(board, loc) ? 'pact' : 'invalid'
  }

  // Any other relic: its only home is the relic strip.
  if (target.zone === 'relics') {
    const owned = !!offer.relic && board.relics.includes(offer.relic)
    return affordable && !owned && board.relics.length < board.relicSlots ? 'buy' : 'invalid'
  }
  if (target.zone === 'bench' || target.zone === 'line') return 'invalid'
  return null
}

/**
 * WHY a drop was refused, in words the player can act on (playtest
 * 2026-12-19: a card dragged onto a different unit only shook, and testers read
 * it as "dragging from the shop does nothing"). Null when the drop would work,
 * or when there is nothing to say (released over nothing).
 */
export type RefusalReason =
  | 'gold'        // can't afford it
  | 'mismatch'    // a unit onto a different unit: only twins merge
  | 'maxRank'     // identical capstones: nothing left to merge into
  | 'skillSlot'   // a skill dragged onto a unit / slot: skills go to the skill bar
  | 'skillOwned'  // that skill is already in the bar
  | 'skillsFull'  // the skill bar is full
  | 'pactTarget'  // Soul Pact needs a unit with a donor
  | 'sold'

export const refusalReason = (
  src: DragSourceInfo | null,
  targetKey: string | null | undefined,
  board: IntentBoard
): RefusalReason | null => {
  if (!src || resolveDropIntent(src, targetKey, board) !== 'invalid') return null
  const target = parseDropKey(targetKey)
  const slot = target && (target.zone === 'bench' || target.zone === 'line')
  const there = slot ? unitAt(board, { zone: target.zone as 'bench' | 'line', index: target.index }) : null
  if (src.kind === 'owned') {
    if (there && isTwin(src.unit, there)) return 'maxRank'
    return null
  }
  const offer = src.offer
  if (offer.sold) return 'sold'
  if (offer.kind === 'unit') {
    if (board.gold < offer.cost) return 'gold'
    if (there && offer.unit && isTwin(offer.unit, there)) return 'maxRank'
    return there ? 'mismatch' : null
  }
  if (isSoulPact(offer)) return board.gold < offer.cost ? 'gold' : 'pactTarget'
  if (slot) return 'skillSlot'
  if (board.gold < offer.cost) return 'gold'
  if (offer.relic && board.relics.includes(offer.relic)) return 'skillOwned'
  if (board.relics.length >= board.relicSlots) return 'skillsFull'
  return null
}

/** Why two units of different families did not fuse (`legion.drop.<reason>`). */
export type FuseBlock =
  | { reason: 'fuseRank' }               // the pair fuses, but only at the same rank
  | { reason: 'fuseMax'; n: number }     // the pair fuses, but only up to this rank
  | { reason: 'fuseNoPair' }             // these two families never fuse

/**
 * Why `a` onto `b` was no fusion. Without it the two just swap places and a
 * move that worked a moment ago looks broken (owner, 2026-12-29). Null when they
 * do merge or are one family.
 */
export const fuseBlock = (a: UnitRef, b: UnitRef): FuseBlock | null => {
  if (a.family === b.family || mergeResult(a, b)) return null
  const fusion = fusionOf(a.family, b.family)
  if (!fusion) {
    // (A fusion itself only merges with its twin; there is no partner to name.)
    return !isFusion(a.family) && !isFusion(b.family) ? { reason: 'fuseNoPair' } : null
  }
  return a.rank !== b.rank ? { reason: 'fuseRank' } : { reason: 'fuseMax', n: maxRank(fusion) - 1 }
}

/**
 * How strongly a drop target pulls when several overlap under the finger
 * (lower = preferred). Small phones pack the line's hit boxes together, and the
 * nearest box was often an OCCUPIED pad: the carried unit swapped the player's
 * fighter out, or a shop card was refused, when an empty pad or a twin sat right
 * there (playtest 2026-12-19, mobile). A merge or an empty pad now wins a close
 * call; a swap still happens when the finger is clearly on that unit.
 */
export const intentWeight = (intent: DropIntent | null): number => {
  switch (intent) {
    case 'merge': return 0.55
    case 'pact': return 0.6
    case 'buy': case 'place': case 'move': return 0.8
    case 'invalid': return 1.6
    default: return 1
  }
}

/** Every drop key a source could be released on, with its intent — lights the
 *  valid targets while a unit is carried or selected. `invalid` targets are
 *  left out; the caller only lights what would succeed. */
export const validTargets = (src: DragSourceInfo | null, board: IntentBoard): Map<string, DropIntent> => {
  const out = new Map<string, DropIntent>()
  if (!src || board.phase !== 'shop') return out
  const keys: string[] = []
  for (let i = 0; i < board.bench.length; i++) keys.push(`bench-${i}`)
  for (let i = 0; i < board.line.length; i++) keys.push(`line-${i}`)
  keys.push('sell', 'relics')
  for (const k of keys) {
    const intent = resolveDropIntent(src, k, board)
    if (intent && intent !== 'invalid') out.set(k, intent)
  }
  return out
}

// ─── Tap-to-select ──────────────────────────────────────────────────────────

export type TapOutcome =
  | { kind: 'none' }
  /** Lift this source; its valid targets light up. */
  | { kind: 'select'; key: string }
  | { kind: 'deselect' }
  /** Perform exactly what a drag from `from` released on `to` would. */
  | { kind: 'drop'; from: string; to: string; intent: DropIntent }
  /** Unit offer tapped: buy it into the default slot. */
  | { kind: 'buy'; index: number }
  /** Relic offer tapped: buy it into the relic strip. */
  | { kind: 'buyRelic'; index: number }
  /** Refused — shake this key. `keep` = the current selection survives. */
  | { kind: 'deny'; key: string; keep: boolean }

/** A tap with nothing selected. */
const freshTap = (tappedKey: string, board: IntentBoard): TapOutcome => {
  const src = sourceFromKey(tappedKey, board)
  if (!src) return { kind: 'none' }
  if (src.kind === 'owned') return { kind: 'select', key: tappedKey }
  const o = src.offer
  if (o.sold) return { kind: 'none' }
  if (o.kind === 'unit') return { kind: 'buy', index: src.index }
  if (isSoulPact(o)) {
    // Lift it only if some unit could take it.
    return board.gold >= o.cost && validTargets(src, board).size > 0
      ? { kind: 'select', key: tappedKey }
      : { kind: 'deny', key: tappedKey, keep: false }
  }
  return { kind: 'buyRelic', index: src.index }
}

/**
 * The one-thumb alternative to dragging. Tap a unit → it lifts; tap where it
 * should go → the same action a drag would perform; tap it again or empty
 * space → put it down. Tapping a shop card buys it (Soul Pact selects, it
 * needs a target). Two different BENCH units re-select instead of swapping —
 * bench order carries no meaning, so a tap there means "no, this one".
 */
export const resolveTap = (
  selectedKey: string | null,
  tappedKey: string | null,
  board: IntentBoard
): TapOutcome => {
  if (board.phase !== 'shop') return selectedKey ? { kind: 'deselect' } : { kind: 'none' }
  const selected = sourceFromKey(selectedKey, board)
  if (!selected) return tappedKey ? freshTap(tappedKey, board) : { kind: 'none' }
  if (!tappedKey) return { kind: 'deselect' }
  if (tappedKey === selected.key) return { kind: 'deselect' }

  const target = parseDropKey(tappedKey)
  if (!target) return { kind: 'deselect' }

  // Another shop card while something is lifted: drop the selection, handle
  // the card as a fresh tap.
  if (target.zone === 'shop') return freshTap(tappedKey, board)

  const intent = resolveDropIntent(selected, tappedKey, board)
  if (intent === null) return { kind: 'deselect' }
  if (intent === 'invalid') {
    // A different owned unit that can't take the carried one: switch to it.
    if (selected.kind === 'owned' && sourceFromKey(tappedKey, board)?.kind === 'owned') return { kind: 'select', key: tappedKey }
    return { kind: 'deny', key: selected.key, keep: true }
  }
  if (
    intent === 'swap' && selected.kind === 'owned'
    && selected.loc.zone === 'bench' && target.zone === 'bench'
  ) return { kind: 'select', key: tappedKey }
  return { kind: 'drop', from: selected.key, to: tappedKey, intent }
}
