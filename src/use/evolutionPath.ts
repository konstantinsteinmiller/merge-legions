/**
 * #17 — the evolution path, a curiosity gap after every early merge (event analysis 0.4.6, hook 2).
 *
 * Merge Legions has 8 families × 10 forms, and a player who leaves inside three minutes sees
 * one or two. When a merge DISCOVERS a form, the "NEW UNIT!" reveal now also shows a short
 * strip of that family's forms: the ones reached are lit, the new one is framed, and the NEXT
 * form is the unit's own sprite filled dark with a "?" — an open loop the player can only close
 * by merging again. In the shop (run 1, rounds 1–3) a card that twins an owned unit wears a
 * small "1/2" badge with that same dark silhouette: one more of these, and it evolves.
 *
 * Pure (no Vue, no DOM) except the tiny localStorage budget at the bottom.
 */
import { FAMILIES, maxRank, portraitTier, type FamilyId } from '@/game/legion/families'
import type { ShopOffer, UnitRef } from '@/game/legion/types'

export type EvoState = 'reached' | 'new' | 'next' | 'locked'
export interface EvoSlot { rank: number; tier: number; state: EvoState }

/** How many forms the strip shows at most (a 10-form line would not fit a phone). */
export const EVO_WINDOW = 5

/**
 * The forms around `rank` (the rank the merge just reached): up to two reached forms before
 * it, the new one, the next one (the "?"), then dim locked ones — `EVO_WINDOW` at most,
 * shifted so it never runs past the family's last form.
 */
export const evolutionWindow = (family: FamilyId, rank: number): EvoSlot[] => {
  const top = maxRank(family)
  const r = Math.max(1, Math.min(top, Math.floor(rank)))
  const size = Math.min(EVO_WINDOW, top)
  let start = Math.max(1, r - 2)
  if (start + size - 1 > top) start = Math.max(1, top - size + 1)
  const out: EvoSlot[] = []
  for (let k = start; k < start + size; k++) {
    const state: EvoState = k < r ? 'reached' : k === r ? 'new' : k === r + 1 ? 'next' : 'locked'
    out.push({ rank: k, tier: portraitTier(family, k), state })
  }
  return out
}

/** The family's forms exist past this rank (a capstone has no "next"). */
export const hasNextForm = (family: FamilyId, rank: number): boolean => rank < FAMILIES[family].forms.length

/** Shop rounds that carry the twin badge: run 1, rounds 1–3 (the hook is for first-timers). */
export const TWIN_BADGE_ROUNDS = 3

/**
 * A shop card's "1/2 → evolves" badge: the offer is a unit, unsold, in run 1's first rounds,
 * and the player owns its exact twin that can still merge. Returns the form it would make.
 */
export const twinBadge = (
  offer: ShopOffer,
  owned: readonly (UnitRef | null)[],
  runIndex: number,
  round: number
): { nextTier: number } | null => {
  if (runIndex !== 1 || round > TWIN_BADGE_ROUNDS) return null
  const u = offer.kind === 'unit' && !offer.sold ? offer.unit : undefined
  if (!u || !hasNextForm(u.family, u.rank)) return null
  if (!owned.some((o) => !!o && o.family === u.family && o.rank === u.rank)) return null
  return { nextTier: portraitTier(u.family, u.rank + 1) }
}

// ─── Budget: never slow a veteran ────────────────────────────────────────────
// Shown for the first EVO_FIRST_SHOWS discoveries of this device, then only on a family's
// FIRST discovery. localStorage, not the cloud save: it is a presentation budget, and a
// missing / blocked storage simply means "show it".

export const EVO_FIRST_SHOWS = 3
const KEY = 'ml.evoPath.v1'

interface Budget { n: number; fams: string[] }
const read = (): Budget => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Budget> | null
    return { n: Number(raw?.n) || 0, fams: Array.isArray(raw?.fams) ? raw!.fams.filter((f) => typeof f === 'string') : [] }
  } catch {
    return { n: 0, fams: [] }
  }
}

/** Show the strip for this discovery? Records it when yes (call once per discovery). */
export const takeEvolutionPathShow = (family: FamilyId): boolean => {
  const b = read()
  const show = b.n < EVO_FIRST_SHOWS || !b.fams.includes(family)
  if (!show) return false
  const next: Budget = { n: b.n + 1, fams: b.fams.includes(family) ? b.fams : [...b.fams, family] }
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* storage blocked: fine */ }
  return true
}

// ─── #18: the merged unit's hero moment in its first fight ──────────────────

/** Rounds of run 1 that carry the hero beat. */
export const HERO_BEAT_ROUNDS = 3

/**
 * The line slot whose unit gets the hero beat: run 1, rounds 1–3, not the prologue, the
 * highest-ranked line unit a merge made in this shop (ties: the leftmost). Null = no beat.
 */
export const heroSlot = (
  run: { runIndex: number; round: number; showOff?: boolean; mergedThisShop?: number[]; line: readonly ({ uid: number; rank: number } | null)[] }
): number | null => {
  if (run.runIndex !== 1 || run.round > HERO_BEAT_ROUNDS || run.showOff || !run.mergedThisShop?.length) return null
  const merged = new Set(run.mergedThisShop)
  let best: number | null = null
  run.line.forEach((u, i) => {
    if (u && merged.has(u.uid) && (best === null || u.rank > run.line[best]!.rank)) best = i
  })
  return best
}
