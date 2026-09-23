/**
 * Merge Legions — lifetime stats for the META layer (meta workstream). A leaf
 * module: it imports only the state blob, so achievements, the battle pass,
 * the codex button and the run-end screen can all read the same numbers
 * without importing `useLegionRun` (and without import cycles).
 *
 * TWO blobs, two owners:
 *   • `legion_stats` (`LEGION_STATS_KEY`) — CORE's lifetime counters (battles,
 *     wins, merges, crowns, boss wins, streaks, …). Read-only here.
 *   • `legion_meta`  (`LEGION_META_KEY`)  — what only the meta layer tracks:
 *     bosses beaten by id, 4-trait wins, garrison tallies, family use, plus the
 *     CURRENT RUN's ledger (trophies at start, unlocks, reward claim). Written
 *     by `useLegionMeta` / `useGarrison` from the event bus.
 * `legionStats` merges both into one read-only view.
 *
 * The profile (`legion_profile`) is also core's; `legionProfileBlob` reads it
 * defensively for modules that must not import the run composable.
 */
import { computed, type ComputedRef } from 'vue'
import { getState, setState } from '@/use/useEpicState'
import { LEGION_META_KEY, LEGION_PROFILE_KEY, LEGION_STATS_KEY } from '@/keys'
import { isFamilyId, type FamilyId } from '@/game/legion/families'
import type { BossId, FeatureId, LegionProfile, RelicId } from '@/game/legion/types'

/** Bookkeeping for the run in progress — what the run-end screen needs to
 *  tell the player what THIS run earned (trophy delta, unlocks, claim state). */
export interface LegionRunLedger {
  runId: string | null
  /** Profile trophies when the run started (null = unknown → estimated). */
  trophiesAtStart: number | null
  bestTrophiesAtStart: number | null
  familiesAtStart: FamilyId[]
  relicsAtStart: RelicId[]
  /** Features revealed during this run (feature cards on the run-end screen). */
  revealed: FeatureId[]
  /** Portrait tiers discovered (full-screen reveal) during this run. */
  discovered: number[]
  /** Run-end reward claim — idempotent across reloads. */
  claimed: null | { gold: number; doubled: boolean }
  /** `family:<id>` / `relic:<id>` bought early on this run's end screen. */
  boughtUnlocks: string[]
}

/** The meta layer's own counters (`legion_meta`). */
export interface LegionMetaStats {
  v: 1
  bossesBeaten: BossId[]
  /** Round wins with a level-4 trait active in the line. */
  trait4Wins: number
  relicsBought: number
  soulPacts: number
  meteorCasts: number
  adRerolls: number
  secondChances: number
  garrisonReports: number
  garrisonWins: number
  /** Units bought / created per family — "most-used family" for the codex tease. */
  familyUse: Partial<Record<FamilyId, number>>
  run: LegionRunLedger
}

/** Core's counters (`legion_stats`), as core writes them. */
export interface LegionCoreStats {
  battles: number
  wins: number
  losses: number
  draws: number
  merges: number
  bought: number
  sold: number
  rerolls: number
  crowns: number
  bossWins: number
  discoveries: number
  winStreak: number
  bestWinStreak: number
}

/** The merged read-only view. */
export type LegionStats = LegionCoreStats & LegionMetaStats

const CORE_FIELDS: readonly (keyof LegionCoreStats)[] = [
  'battles', 'wins', 'losses', 'draws', 'merges', 'bought', 'sold', 'rerolls',
  'crowns', 'bossWins', 'discoveries', 'winStreak', 'bestWinStreak'
]
const META_COUNTERS = [
  'trait4Wins', 'relicsBought', 'soulPacts', 'meteorCasts', 'adRerolls',
  'secondChances', 'garrisonReports', 'garrisonWins'
] as const

export const emptyRunLedger = (): LegionRunLedger => ({
  runId: null,
  trophiesAtStart: null,
  bestTrophiesAtStart: null,
  familiesAtStart: [],
  relicsAtStart: [],
  revealed: [],
  discovered: [],
  claimed: null,
  boughtUnlocks: []
})

export const emptyMetaStats = (): LegionMetaStats => ({
  v: 1,
  bossesBeaten: [],
  trait4Wins: 0,
  relicsBought: 0,
  soulPacts: 0,
  meteorCasts: 0,
  adRerolls: 0,
  secondChances: 0,
  garrisonReports: 0,
  garrisonWins: 0,
  familyUse: {},
  run: emptyRunLedger()
})

const num = (v: unknown): number => {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}
const strArr = <T extends string>(v: unknown): T[] =>
  Array.isArray(v) ? (v.filter((x) => typeof x === 'string') as T[]) : []
const numArr = (v: unknown): number[] =>
  Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number' && Number.isFinite(x)) : []

export const normalizeCoreStats = (raw: unknown): LegionCoreStats => {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const out = {} as LegionCoreStats
  for (const k of CORE_FIELDS) out[k] = num(r[k])
  out.bestWinStreak = Math.max(out.bestWinStreak, out.winStreak)
  return out
}

/** Normalise whatever the blob holds into a complete `LegionMetaStats`. */
export const normalizeMetaStats = (raw: unknown): LegionMetaStats => {
  const out = emptyMetaStats()
  if (!raw || typeof raw !== 'object') return out
  const r = raw as Record<string, unknown>
  for (const k of META_COUNTERS) out[k] = num(r[k])
  out.bossesBeaten = strArr<BossId>(r.bossesBeaten)
  const fu: Partial<Record<FamilyId, number>> = {}
  if (r.familyUse && typeof r.familyUse === 'object') {
    for (const [k, v] of Object.entries(r.familyUse as Record<string, unknown>)) {
      if (isFamilyId(k)) fu[k] = num(v)
    }
  }
  out.familyUse = fu
  const run = (r.run && typeof r.run === 'object' ? r.run : {}) as Record<string, unknown>
  const c = run.claimed && typeof run.claimed === 'object' ? run.claimed as Record<string, unknown> : null
  out.run = {
    runId: typeof run.runId === 'string' ? run.runId : null,
    trophiesAtStart: typeof run.trophiesAtStart === 'number' ? Math.max(0, run.trophiesAtStart) : null,
    bestTrophiesAtStart: typeof run.bestTrophiesAtStart === 'number' ? Math.max(0, run.bestTrophiesAtStart) : null,
    familiesAtStart: strArr<string>(run.familiesAtStart).filter(isFamilyId),
    relicsAtStart: strArr<RelicId>(run.relicsAtStart),
    revealed: strArr<FeatureId>(run.revealed),
    discovered: numArr(run.discovered),
    claimed: c ? { gold: num(c.gold), doubled: !!c.doubled } : null,
    boughtUnlocks: strArr<string>(run.boughtUnlocks)
  }
  return out
}

/** Reactive view of core's counters. */
export const legionCoreStats: ComputedRef<LegionCoreStats> = computed(() =>
  normalizeCoreStats(getState<unknown>(LEGION_STATS_KEY, null)))

/** Reactive view of the meta blob. */
export const legionMetaStats: ComputedRef<LegionMetaStats> = computed(() =>
  normalizeMetaStats(getState<unknown>(LEGION_META_KEY, null)))

/** Reactive, always-complete merged view (core counters + meta fields). */
export const legionStats: ComputedRef<LegionStats> = computed(() => ({
  ...legionCoreStats.value,
  ...legionMetaStats.value
}))

/** Apply a mutation to a fresh copy of the META blob and persist it. */
export const updateLegionStats = (fn: (s: LegionMetaStats) => void): LegionMetaStats => {
  const s = normalizeMetaStats(getState<unknown>(LEGION_META_KEY, null))
  // Arrays / nested objects are copied, so a caller can mutate freely.
  const copy: LegionMetaStats = {
    ...s,
    bossesBeaten: [...s.bossesBeaten],
    familyUse: { ...s.familyUse },
    run: {
      ...s.run,
      familiesAtStart: [...s.run.familiesAtStart],
      relicsAtStart: [...s.run.relicsAtStart],
      revealed: [...s.run.revealed],
      discovered: [...s.run.discovered],
      boughtUnlocks: [...s.run.boughtUnlocks],
      claimed: s.run.claimed ? { ...s.run.claimed } : null
    }
  }
  fn(copy)
  setState(LEGION_META_KEY, copy)
  return copy
}

// ─── Profile (read-only here; the core workstream owns the writes) ──────────

export const normalizeProfile = (raw: unknown): LegionProfile => {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    v: 1,
    runsStarted: num(r.runsStarted),
    runsFinished: num(r.runsFinished),
    crowns: num(r.crowns),
    trophies: num(r.trophies),
    bestTrophies: Math.max(num(r.bestTrophies), num(r.trophies)),
    bestWins: num(r.bestWins),
    unlockedFamilies: strArr<string>(r.unlockedFamilies).filter(isFamilyId),
    unlockedRelics: strArr<RelicId>(r.unlockedRelics),
    discovered: numArr(r.discovered)
  }
}

/** Reactive, always-complete view of the persisted profile. Prefer
 *  `useLegionRun().profile` inside the scene; this exists for modules that
 *  must not import the run composable (achievements, battle pass, tests). */
export const legionProfileBlob: ComputedRef<LegionProfile> = computed(() =>
  normalizeProfile(getState<unknown>(LEGION_PROFILE_KEY, null)))
