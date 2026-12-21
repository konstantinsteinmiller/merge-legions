/**
 * The lesson layer's view of the game — a small, flat snapshot of the run and
 * the profile, and the handful of board questions every lesson asks ("is there
 * a twin?", "where is the front-most empty slot?", "is a ranged unit standing in
 * front of a melee one?").
 *
 * PURE: no Vue, no DOM. The lesson engine, the reveal rules, the dev lab and the
 * tests all feed it; `worldFromRun` adapts the core's `RunState` + `LegionProfile`
 * (types.ts) so nothing here depends on how `useLegionRun` stores them.
 */
import { FAMILIES, maxRank, portraitTier } from '@/game/legion/families'
import { MIN_UNIT_COST, BENCH_SIZE, LINE_BASE, LINE_SIZE, isFrontSlot } from '@/game/legion/constants'
import type {
  UnitRef, UnitLoc, RunPhase, ShopOffer, RelicId, RunState, LegionProfile, FamilyId
} from '@/game/legion/types'

export interface LessonProfile {
  runsStarted: number
  runsFinished: number
  trophies: number
  discovered: number[]
  /** The unlocked pools (the Armory reveal asks "can the war chest buy one?"). */
  unlockedFamilies?: FamilyId[]
  unlockedRelics?: RelicId[]
}

export interface LessonWorld {
  phase: RunPhase
  round: number
  /** 1-based: the first run is 1. */
  runIndex: number
  gold: number
  wins: number
  lives: number
  bench: (UnitRef | null)[]
  line: (UnitRef | null)[]
  offers: ShopOffer[]
  relics: RelicId[]
  /** The remembered battle speed (arena owns the toggle). */
  speed: 1 | 2
  profile: LessonProfile | null
  /** War-chest gold — the PERSISTENT wallet (`epic_coins`), not the round gold. */
  warChest?: number
  /** The first run's show-off prologue is on (`RunState.showOff`). */
  showOff?: boolean
}

export interface Owned { loc: UnitLoc; unit: UnitRef }

/** The DOM anchor name of a unit location (`bench-3`, `line-0`). */
export const locAnchor = (loc: UnitLoc): string => `${loc.zone}-${loc.index}`

const pad = <T>(arr: readonly (T | null | undefined)[] | undefined, size: number): (T | null)[] => {
  const out: (T | null)[] = []
  for (let i = 0; i < size; i++) out.push(arr?.[i] ?? null)
  return out
}

const unitOf = (u: UnitRef | null | undefined): UnitRef | null =>
  u && typeof u.family === 'string' && Number.isFinite(u.rank) ? { family: u.family, rank: u.rank } : null

/** Adapt the core's persisted run + profile. `null` when there is no run yet. */
export const worldFromRun = (
  run: RunState | null | undefined,
  profile: LegionProfile | null | undefined,
  speed: number = 1,
  warChest: number = 0
): LessonWorld | null => {
  if (!run || typeof run !== 'object') return null
  return {
    phase: run.phase ?? 'shop',
    round: Number(run.round) || 1,
    runIndex: Number(run.runIndex) || 1,
    gold: Number(run.gold) || 0,
    wins: Number(run.wins) || 0,
    lives: Number(run.lives) || 0,
    bench: pad(run.bench, BENCH_SIZE).map(unitOf),
    // the run's own line: 5 pads, 6 once a run was won (a padlocked 6th is no target)
    line: pad(run.line, Array.isArray(run.line) ? Math.max(LINE_BASE, Math.min(LINE_SIZE, run.line.length)) : LINE_BASE).map(unitOf),
    offers: Array.isArray(run.shop?.offers) ? run.shop.offers : [],
    ...(run.showOff ? { showOff: true } : {}),
    relics: Array.isArray(run.relics) ? run.relics : [],
    speed: speed === 2 ? 2 : 1,
    profile: profile
      ? {
          runsStarted: Number(profile.runsStarted) || 0,
          runsFinished: Number(profile.runsFinished) || 0,
          trophies: Number(profile.trophies) || 0,
          discovered: Array.isArray(profile.discovered) ? profile.discovered : [],
          unlockedFamilies: Array.isArray(profile.unlockedFamilies) ? profile.unlockedFamilies : undefined,
          unlockedRelics: Array.isArray(profile.unlockedRelics) ? profile.unlockedRelics : undefined
        }
      : null,
    warChest: Math.max(0, Number(warChest) || 0)
  }
}

/** Every owned unit, line first (front → back), then the bench in order. */
export const ownedUnits = (w: LessonWorld): Owned[] => {
  const out: Owned[] = []
  w.line.forEach((u, index) => { if (u) out.push({ loc: { zone: 'line', index }, unit: u }) })
  w.bench.forEach((u, index) => { if (u) out.push({ loc: { zone: 'bench', index }, unit: u }) })
  return out
}

export const sameUnit = (a: UnitRef, b: UnitRef): boolean => a.family === b.family && a.rank === b.rank

/**
 * The pair a merge lesson points at: `from` is dragged onto `to`.
 * Prefers dropping a BENCH unit onto a LINE twin (the merge lands where it
 * fights), then two bench units (the later slot onto the earlier one).
 * Capstones never merge.
 */
export const twinPair = (w: LessonWorld, zone?: UnitLoc['zone']): { from: Owned; to: Owned } | null => {
  const owned = ownedUnits(w).filter((o) => o.unit.rank < maxRank(o.unit.family))
  let best: { from: Owned; to: Owned; score: number } | null = null
  for (let i = 0; i < owned.length; i++) {
    for (let j = i + 1; j < owned.length; j++) {
      const a = owned[i]!
      const b = owned[j]!
      if (!sameUnit(a.unit, b.unit)) continue
      // `zone`: only merges that LAND there (the bench / line lessons are learned apart).
      if (zone && a.loc.zone !== zone) continue
      // owned[] lists the line first, so `a` is the one to keep (line / earlier slot).
      const score = (a.loc.zone === 'line' ? 100 : 0) + (b.loc.zone === 'bench' ? 10 : 0) + a.unit.rank
      if (!best || score > best.score) best = { from: b, to: a, score }
    }
  }
  return best ? { from: best.from, to: best.to } : null
}

export const firstEmpty = (slots: readonly (UnitRef | null)[]): number => slots.findIndex((u) => !u)

export const benchAndLineFull = (w: LessonWorld): boolean =>
  firstEmpty(w.bench) < 0 && firstEmpty(w.line) < 0

export const ownedCount = (w: LessonWorld): number => ownedUnits(w).length

export const lineCount = (w: LessonWorld): number => w.line.filter(Boolean).length

/** Unsold unit offers the player can pay for right now (index = offer index). */
export const affordableUnitOffers = (w: LessonWorld): number[] =>
  w.offers.flatMap((o, i) => (o.kind === 'unit' && !o.sold && o.unit && o.cost <= w.gold ? [i] : []))

/** Would buying offer `i` hand the player a twin of something they own? */
export const offerTwinsOwned = (w: LessonWorld, i: number): boolean => {
  const o = w.offers[i]
  if (!o || o.kind !== 'unit' || !o.unit) return false
  return ownedUnits(w).some((x) => sameUnit(x.unit, o.unit!) && x.unit.rank < maxRank(x.unit.family))
}

/** A buyable offer that twins an owned unit (and there is room to put it). */
export const twinBuyable = (w: LessonWorld): boolean =>
  !benchAndLineFull(w) && affordableUnitOffers(w).some((i) => offerTwinsOwned(w, i))

/** The strongest owned unit (highest rank; the line wins ties). */
export const bestOwned = (w: LessonWorld): Owned | null => {
  let best: Owned | null = null
  for (const o of ownedUnits(w)) if (!best || o.unit.rank > best.unit.rank) best = o
  return best
}

/** The weakest owned unit (lowest rank; the bench wins ties — it is the cheapest to lose). */
export const weakestOwned = (w: LessonWorld): Owned | null => {
  let worst: Owned | null = null
  for (const o of ownedUnits(w)) {
    if (!worst || o.unit.rank < worst.unit.rank || (o.unit.rank === worst.unit.rank && o.loc.zone === 'bench')) worst = o
  }
  return worst
}

/** The best bench unit to deploy: highest rank, earliest slot. */
export const bestBenchUnit = (w: LessonWorld): Owned | null => {
  let best: Owned | null = null
  w.bench.forEach((u, index) => {
    if (u && (!best || u.rank > best.unit.rank)) best = { loc: { zone: 'bench', index }, unit: u }
  })
  return best
}

export const isRanged = (u: UnitRef): boolean => FAMILIES[u.family]?.ranged ?? false

/**
 * A ranged unit standing IN FRONT of a melee one (lower line index = nearer
 * the enemy). Returns the front-most ranged unit that has a melee unit behind
 * it, and the first such melee unit.
 */
export const rangedBeforeMelee = (w: LessonWorld): { ranged: number; melee: number } | null => {
  // Two straight rows since 2026-12-21: a ranged unit in the FRONT row while a melee unit
  // waits in the BACK row (slots in one row stand level — no order inside a row).
  for (let i = 0; i < w.line.length; i++) {
    const a = w.line[i]
    if (!a || !isRanged(a) || !isFrontSlot(i)) continue
    for (let j = 0; j < w.line.length; j++) {
      const b = w.line[j]
      if (b && !isRanged(b) && !isFrontSlot(j)) return { ranged: i, melee: j }
    }
  }
  return null
}

/** Line slots per family (front → back). */
export const familySlots = (line: readonly (UnitRef | null)[]): Map<FamilyId, number[]> => {
  const by = new Map<FamilyId, number[]>()
  line.forEach((u, i) => {
    if (!u) return
    const list = by.get(u.family) ?? []
    list.push(i)
    by.set(u.family, list)
  })
  return by
}

/** Families with ≥ 2 units in the LINE (a trait is live), strongest first. */
export const lineTraitFamilies = (w: LessonWorld): { family: FamilyId; slots: number[] }[] => {
  const by = new Map<FamilyId, number[]>()
  w.line.forEach((u, i) => {
    if (!u) return
    const list = by.get(u.family) ?? []
    list.push(i)
    by.set(u.family, list)
  })
  return [...by.entries()]
    .filter(([, slots]) => slots.length >= 2)
    .sort((a, b) => b[1].length - a[1].length)
    .map(([family, slots]) => ({ family, slots }))
}

/** A player who has been here before — the basics are not taught again. */
export const isVeteranWorld = (w: LessonWorld): boolean =>
  w.runIndex > 1 || (!!w.profile && (w.profile.runsFinished > 0 || w.profile.runsStarted > 1))

/** Portrait tier of a unit (for the echo). */
export const tierOf = (u: UnitRef): number => portraitTier(u.family, u.rank)

export const familyColor = (f: FamilyId | null | undefined, fallback = GOLD): string =>
  (f && FAMILIES[f]?.color) || fallback

export const GOLD = '#ffd166'
/** War-chest royal violet (art-style §4 "war chest") — the persistent wallet's accent. */
export const WAR_CHEST = '#c77dff'
export const GOLD_DEEP = '#ff9f1c'
export const ICE = '#bfe9ff'
export const PACT = '#b784ff'
export const HEAL = '#7dffb0'
export const HEART = '#ff5a7a'

export { MIN_UNIT_COST }
