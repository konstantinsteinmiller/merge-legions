/**
 * useLegionRun — the ONE live Merge Legions run (plan §3.2).
 *
 * A module-level singleton over the pure run model (`src/game/legion/run.ts`,
 * `profile.ts`, `opponents.ts`): every component, the arena, the lessons, the
 * meta systems and the ghost client share this state; nobody else mutates a
 * `RunState`. Each action calls the pure function, swaps the ref, persists the
 * snapshot into the `merge-legions_state` blob and emits the matching
 * `LegionEvent` on the bus (`events.ts`) — so lessons, achievements, the battle
 * pass, SFX and stats react without importing this module's internals.
 *
 * BOOT. A fresh profile auto-starts run 1: the game opens straight into round
 * 1's shop, no menu. An existing run resumes in its phase ("6 wins, 3 hearts").
 * A run that was in 'battle' stays in 'battle' — the arena replays the fight
 * from t = 0 with EMPTY inputs (the sim is deterministic, so a reload cannot
 * re-roll it; recorded meteor taps are cleared on resume by contract).
 *
 * PERSISTENCE. `legion_run` (RunState), `legion_profile` (LegionProfile) and
 * `legion_stats` (lifetime counters for achievements / battle pass / meta)
 * live in the single blob. Writes are debounced by `useEpicState`; round end,
 * FIGHT and run end call `flushPersist()` so the checkpoints survive an
 * immediate close.
 *
 * CLOUD HYDRATION. `watch(saveDataVersion)` + `watch(prismState)` re-read the
 * blob. An incoming snapshot is adopted only when it is MORE ADVANCED
 * (profile.runsStarted, then run index, round, rounds fought, phase) — an
 * older cloud copy can never clobber a run the player just advanced; the
 * local state is written back instead. The one exception is the run this
 * session auto-started and never touched ("pristine"): a real save of equal
 * progress replaces it, so a first boot on a new device never hides the
 * player's cloud run behind a blank round 1. Profiles merge monotonically
 * (codex, unlocks and bests are unions / maxima), stats take per-field maxima.
 *
 * Shop actions return false / 'invalid' when blocked (the UI shakes) and
 * never throw. While `fight()` awaits its opponent (a ghost fetch can take up
 * to 1.5 s) the shop is locked (`fightPending`), so the opponent — tuned
 * against the line — always faces the line it was tuned for.
 */
import { computed, shallowRef, toRaw, watch, type ComputedRef, type Ref } from 'vue'
import { flushPersist, getState, prismState, setState } from '@/use/useEpicState'
import { saveDataVersion } from '@/use/useSaveStatus'
import { LEGION_PROFILE_KEY, LEGION_RUN_KEY, LEGION_STATS_KEY } from '@/keys'
import { emitLegionEvent } from '@/game/legion/events'
import { isBossRound, lineSlotsFor } from '@/game/legion/constants'
import * as R from '@/game/legion/run'
import * as P from '@/game/legion/profile'
import { resolveOpponent } from '@/game/legion/opponents'
import type { BattleInit } from '@/game/legion/battle'
import { legionStats } from '@/use/useLegionStats'
import type {
  BattleInput,
  BattleResult,
  FamilyId,
  LegionProfile,
  LegionUnit,
  RelicId,
  RoundRecord,
  RunPhase,
  RunState,
  ShopOffer,
  UnitLoc,
  UnitRef
} from '@/game/legion/types'

// ─── Lifetime stats (meta reads them from the blob) ─────────────────────────

export interface LegionStats {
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
  /** Portrait tiers added to the codex (bought or merged). */
  discoveries: number
  /** Current consecutive round wins (a loss or draw resets it). */
  winStreak: number
  bestWinStreak: number
}

const STAT_FIELDS: readonly (keyof LegionStats)[] = [
  'battles', 'wins', 'losses', 'draws', 'merges', 'bought', 'sold', 'rerolls',
  'crowns', 'bossWins', 'discoveries', 'winStreak', 'bestWinStreak'
]

const emptyStats = (): LegionStats => ({
  battles: 0, wins: 0, losses: 0, draws: 0, merges: 0, bought: 0, sold: 0, rerolls: 0,
  crowns: 0, bossWins: 0, discoveries: 0, winStreak: 0, bestWinStreak: 0
})

const sanitizeStats = (raw: unknown): LegionStats => {
  const out = emptyStats()
  if (!raw || typeof raw !== 'object') return out
  for (const k of STAT_FIELDS) {
    const n = Math.floor(Number((raw as Record<string, unknown>)[k]))
    if (Number.isFinite(n) && n > 0) out[k] = n
  }
  return out
}

// ─── Snapshot helpers ───────────────────────────────────────────────────────

const PHASE_RANK: Record<RunPhase, number> = { shop: 0, battle: 1, recap: 2, ended: 3 }

/** Lexicographic progress key: how far a (profile, run) pair has come. */
export const progressKey = (p: LegionProfile, r: RunState | null): number[] => [
  p.runsStarted,
  r?.runIndex ?? 0,
  r?.round ?? 0,
  r?.history.length ?? 0,
  r ? PHASE_RANK[r.phase] : -1
]

/** > 0 when a is further than b, < 0 when behind, 0 when level. */
export const compareProgress = (a: number[], b: number[]): number => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

/** Monotone profile merge: `winner`'s counters, unions / maxima of the rest. */
export const mergeProfiles = (winner: LegionProfile, other: LegionProfile): LegionProfile => P.sanitizeProfile({
  ...winner,
  bestTrophies: Math.max(winner.bestTrophies, other.bestTrophies),
  bestWins: Math.max(winner.bestWins, other.bestWins),
  unlockedFamilies: [...winner.unlockedFamilies, ...other.unlockedFamilies],
  unlockedRelics: [...winner.unlockedRelics, ...other.unlockedRelics],
  discovered: [...winner.discovered, ...other.discovered]
})

/** A run as it is resumed: a battle replays from t = 0 without inputs. */
const resumed = (r: RunState): RunState => (r.battleInputs.length ? { ...r, battleInputs: [] } : r)

const freshSeed = (): number => {
  try {
    const c = (globalThis as { crypto?: Crypto }).crypto
    if (c?.getRandomValues) return c.getRandomValues(new Uint32Array(1))[0]! >>> 0
  } catch { /* fall through */ }
  return (Math.floor(Math.random() * 0x100000000) ^ Date.now()) >>> 0
}

const newRunId = (seed: number): string => `${Date.now().toString(36)}-${seed.toString(36)}`

/** Soul Pact, once unlocked and until the player first seals one, is the first relic card of every run: it is only ever
 *  a shop card, so an unlock that never showed up in a shop read as "not implemented" (owner, 2026-12-17). */
const featureRelicOf = (p: LegionProfile): RelicId | undefined =>
  p.unlockedRelics.includes('soulPact') && (legionStats.value.soulPacts ?? 0) === 0 ? 'soulPact' : undefined

const ctxOf = (p: LegionProfile): R.ShopContext => ({ families: p.unlockedFamilies, relicPool: p.unlockedRelics, featureRelic: featureRelicOf(p) })

const refOf = (u: UnitRef): UnitRef => ({ family: u.family, rank: u.rank })

// ─── Singleton state ────────────────────────────────────────────────────────

const runRef = shallowRef<RunState>(null as unknown as RunState)
const profileRef = shallowRef<LegionProfile>(P.defaultProfile())
const statsRef = shallowRef<LegionStats>(emptyStats())
/** In memory only: the result the arena reported for the current recap. */
const lastResult: Ref<BattleResult | null> = shallowRef(null)
/** In memory only: what the last run end changed on the profile (meta's run-end screen). */
const lastRunEnd: Ref<P.RunEndSummary | null> = shallowRef(null)
/** FIGHT tapped, opponent still being rolled — the shop is locked. */
const fightPending = shallowRef(false)
/** The run was auto-started by this session and never touched. */
let pristine = false
/** runStart / shopOpen for the boot state go out once, on first use. */
let bootAnnounced = false
let bootResumed = false

const persistRun = (): void => setState(LEGION_RUN_KEY, runRef.value)
const persistProfile = (): void => setState(LEGION_PROFILE_KEY, profileRef.value)
const persistStats = (): void => setState(LEGION_STATS_KEY, statsRef.value)

const startRun = (profile: LegionProfile): { run: RunState; profile: LegionProfile } => {
  const p = P.noteRunStarted(profile)
  const seed = freshSeed()
  const run = R.newRun({ runIndex: p.runsStarted, seed, runId: newRunId(seed), ctx: ctxOf(p), lineSlots: lineSlotsFor(p.crowns) })
  // The show-off Ember is a guest: it leaves after its fight and is NOT entered in the
  // codex, so merging up to it later is still a discovery.
  return { run, profile: p }
}

const boot = (): void => {
  let profile = P.sanitizeProfile(getState(LEGION_PROFILE_KEY, null))
  let run = R.sanitizeRun(getState(LEGION_RUN_KEY, null))
  statsRef.value = sanitizeStats(getState(LEGION_STATS_KEY, null))
  if (run) {
    // A run without its profile counter (partial snapshot): trust the run.
    if (profile.runsStarted < run.runIndex) profile = { ...profile, runsStarted: run.runIndex }
    runRef.value = resumed(run)
    profileRef.value = profile
    bootResumed = true
    pristine = false
  } else {
    const started = startRun(profile)
    run = started.run
    profile = started.profile
    runRef.value = run
    profileRef.value = profile
    bootResumed = false
    pristine = true
  }
  persistRun()
  persistProfile()
}
boot()

// ─── Cloud hydration ────────────────────────────────────────────────────────

const reconcile = (): void => {
  const rawRun = getState<unknown>(LEGION_RUN_KEY, null)
  const rawProfile = getState<unknown>(LEGION_PROFILE_KEY, null)
  const rawStats = getState<unknown>(LEGION_STATS_KEY, null)
  const sameRun = rawRun !== null && toRaw(rawRun) === runRef.value
  const sameProfile = rawProfile !== null && toRaw(rawProfile) === profileRef.value
  const sameStats = rawStats !== null && toRaw(rawStats) === statsRef.value
  if (sameRun && sameProfile && sameStats) return // our own write echoing back

  // Stats: per-field maxima (lifetime counters only grow).
  if (!sameStats) {
    const inStats = sanitizeStats(rawStats)
    const merged = { ...statsRef.value }
    let grew = false
    for (const k of STAT_FIELDS) if (inStats[k] > merged[k]) { merged[k] = inStats[k]; grew = true }
    if (grew) statsRef.value = merged
    persistStats()
  }
  if (sameRun && sameProfile) return

  const inRun = R.sanitizeRun(rawRun)
  const inProfile = rawProfile !== null ? P.sanitizeProfile(rawProfile) : null
  if (!inRun && !inProfile) {
    // The blob lost our keys (an older snapshot from before Merge Legions):
    // write the live state back.
    persistRun()
    persistProfile()
    return
  }
  const incoming = progressKey(inProfile ?? profileRef.value, inRun)
  const local = progressKey(profileRef.value, runRef.value)
  const cmp = compareProgress(incoming, local)
  const adopt = inRun && (cmp > 0 || (cmp === 0 && pristine && inRun.runId !== runRef.value.runId))
  if (adopt) {
    runRef.value = resumed(inRun)
    profileRef.value = mergeProfiles(inProfile ?? profileRef.value, profileRef.value)
    pristine = false
    lastResult.value = null
  } else if (inProfile) {
    // Keep the live run; still absorb anything monotone the other copy has
    // (codex entries, unlocks, bests) so no device ever loses them.
    profileRef.value = mergeProfiles(profileRef.value, inProfile)
  }
  persistRun()
  persistProfile()
}
watch(saveDataVersion, reconcile)
watch(prismState, reconcile, { deep: false })

// ─── Internals shared by the actions ────────────────────────────────────────

const setRun = (next: RunState): void => {
  runRef.value = next
  pristine = false
  persistRun()
}

const setProfile = (next: LegionProfile): void => {
  if (next === profileRef.value) return
  profileRef.value = next
  persistProfile()
}

const bump = (patch: Partial<Record<keyof LegionStats, number>>): void => {
  const next = { ...statsRef.value }
  for (const [k, v] of Object.entries(patch) as [keyof LegionStats, number][]) next[k] += v
  next.bestWinStreak = Math.max(next.bestWinStreak, next.winStreak)
  statsRef.value = next
  persistStats()
}

/** Record tiers in the codex. `reveal` (merges, Soul Pact) also emits `discover`. */
const discover = (units: readonly UnitRef[], reveal: boolean): boolean => {
  const { profile, added } = P.markDiscovered(profileRef.value, units.map(R.tierOf))
  if (!added.length) return false
  setProfile(profile)
  bump({ discoveries: added.length })
  if (reveal) for (const tier of added) emitLegionEvent({ type: 'discover', tier })
  return true
}

/** Emit `traitActive` for every family whose line trait just reached 2 or 4. */
const emitTraitChanges = (before: readonly (LegionUnit | null)[], after: readonly (LegionUnit | null)[]): void => {
  const was = new Map(R.lineTraitCounts(before).map((t) => [t.family, t.level]))
  for (const t of R.lineTraitCounts(after)) {
    if ((t.level === 2 || t.level === 4) && t.level > (was.get(t.family) ?? 0)) {
      emitLegionEvent({ type: 'traitActive', family: t.family, level: t.level })
    }
  }
}

/** A merge result landed: merge event, codex, reveal. */
const announceMerge = (result: LegionUnit, at: UnitLoc): void => {
  const tier = R.tierOf(result)
  const isNew = !profileRef.value.discovered.includes(tier)
  bump({ merges: 1 })
  emitLegionEvent({ type: 'merge', result: refOf(result), at, discovered: isNew })
  if (isNew) discover([result], true)
}

const shopLocked = (): boolean => fightPending.value

// ─── Shop actions ───────────────────────────────────────────────────────────

const buy = (offerIndex: number, to?: UnitLoc, via?: 'button' | 'tap' | 'drag'): boolean => {
  if (shopLocked()) return false
  const before = runRef.value
  const r = R.buy(before, offerIndex, to)
  if (!r.ok) {
    if (r.reason === 'gold' || r.reason === 'full') emitLegionEvent({ type: 'buyBlocked', reason: r.reason })
    return false
  }
  setRun(r.state)
  bump({ bought: 1 })
  discover([r.unit], false) // a bought form is marked silently — no reveal
  emitLegionEvent({ type: 'buy', unit: refOf(r.unit), to: r.to, offerIndex, ...(via ? { via } : {}) })
  if (r.merged) {
    announceMerge(r.merged.result, r.merged.at)
  } else if (r.to.zone === 'line') {
    emitLegionEvent({ type: 'place', unit: refOf(r.unit), to: r.to })
  }
  emitTraitChanges(before.line, r.state.line)
  return true
}

const buyRelic = (offerIndex: number): boolean => {
  if (shopLocked()) return false
  const r = R.buyRelic(runRef.value, offerIndex)
  if (!r.ok) {
    if (r.reason === 'gold') emitLegionEvent({ type: 'buyBlocked', reason: 'gold' })
    return false
  }
  setRun(r.state)
  emitLegionEvent({ type: 'relicBuy', relic: r.relic })
  return true
}

const soulPact = (offerIndex: number, target: UnitLoc): boolean => {
  if (shopLocked()) return false
  const before = runRef.value
  const r = R.soulPact(before, offerIndex, target)
  if (!r.ok) {
    if (r.reason === 'gold') emitLegionEvent({ type: 'buyBlocked', reason: 'gold' })
    return false
  }
  setRun(r.state)
  emitLegionEvent({ type: 'soulPact', copied: refOf(r.target), replaced: refOf(r.replaced) })
  discover([r.copy], true)
  emitTraitChanges(before.line, r.state.line)
  return true
}

const moveUnit = (from: UnitLoc, to: UnitLoc): 'moved' | 'swapped' | 'merged' | 'invalid' => {
  if (shopLocked()) return 'invalid'
  const before = runRef.value
  const r = R.moveUnit(before, from, to)
  if (!r.ok) return 'invalid'
  setRun(r.state)
  if (r.kind === 'merged' && r.merged) {
    announceMerge(r.merged.result, r.merged.at)
  } else {
    emitLegionEvent({ type: 'move', from, to, swapped: r.kind === 'swapped' })
    // A bench unit reached the line — directly, or swapped in from the other end.
    if (from.zone === 'bench' && to.zone === 'line') emitLegionEvent({ type: 'place', unit: refOf(r.unit), to })
    else if (r.kind === 'swapped' && r.displaced && from.zone === 'line' && to.zone === 'bench') {
      emitLegionEvent({ type: 'place', unit: refOf(r.displaced), to: from })
    }
  }
  emitTraitChanges(before.line, r.state.line)
  return r.kind
}

const sell = (from: UnitLoc): boolean => {
  if (shopLocked()) return false
  const before = runRef.value
  const r = R.sell(before, from)
  if (!r.ok) return false
  setRun(r.state)
  bump({ sold: 1 })
  emitLegionEvent({ type: 'sell', unit: refOf(r.unit), gold: r.gold })
  emitTraitChanges(before.line, r.state.line)
  return true
}

const reroll = (opts: { ad?: boolean } = {}): boolean => {
  if (shopLocked()) return false
  const r = R.reroll(runRef.value, ctxOf(profileRef.value), opts)
  if (!r.ok) return false
  setRun(r.state)
  bump({ rerolls: 1 })
  emitLegionEvent({ type: 'reroll', paidWith: r.paidWith })
  return true
}

const toggleFreeze = (offerIndex: number): boolean => {
  if (shopLocked()) return false
  const r = R.toggleFreeze(runRef.value, offerIndex)
  if (!r.ok) return false
  setRun(r.state)
  emitLegionEvent({ type: 'freeze', offerIndex, frozen: r.frozen })
  return true
}

// ─── Battle flow ────────────────────────────────────────────────────────────

const fight = async (): Promise<boolean> => {
  if (fightPending.value) return false
  const start = runRef.value
  if (!R.canFight(start)) return false
  fightPending.value = true
  try {
    let opponent
    try {
      opponent = await resolveOpponent(start, profileRef.value, Date.now())
    } catch (e) {
      console.error('[legion] opponent roll failed', e)
      return false
    }
    // A cloud hydration may have swapped the run while we waited.
    if (runRef.value !== start) return false
    const r = R.beginBattle(start, opponent)
    if (!r.ok) return false
    setRun(r.state)
    lastResult.value = null
    emitLegionEvent({ type: 'fight', round: r.state.round, opponent: opponent.source })
    flushPersist()
    return true
  } finally {
    fightPending.value = false
  }
}

let initCache: { key: string; init: BattleInit } | null = null
/** Stable across meteor taps (same object while the fight is the same), so the
 *  arena never mistakes an input for a new battle. */
const battleInit: ComputedRef<BattleInit | null> = computed(() => {
  const s = runRef.value
  if ((s.phase !== 'battle' && s.phase !== 'recap') || !s.opponent) return null
  const key = JSON.stringify([s.runId, s.round, s.seed, s.line, s.relics, s.opponent.side])
  if (initCache?.key === key) return initCache.init
  const init = R.battleInitFor(s)
  if (!init) return null
  initCache = { key, init }
  return init
})

const recordMeteor = (input: BattleInput): void => {
  const r = R.recordInput(runRef.value, input)
  if (!r.ok) return
  setRun(r.state)
  emitLegionEvent({ type: 'meteorCast' })
}

const lastRound: ComputedRef<RoundRecord | null> = computed(() => {
  const h = runRef.value.history
  return h.length ? h[h.length - 1]! : null
})

// ─── The recap, ahead of time ───────────────────────────────────────────────
// The sim knows its result ≈ 2 s before the arena reports it. `prepareRecap` works the round out then (the same
// pure step `finishBattle` takes), WITHOUT touching the run: nothing is saved, awarded or announced. The recap card
// reads `recapRun` / `recapProfile` / `recapResult`, so it can be built early and shows the same numbers after.
interface RecapDraft { from: RunState; run: RunState; profile: LegionProfile; result: BattleResult }
const recapDraft = shallowRef<RecapDraft | null>(null)
/** Only while the very battle it was made for is still ending. */
const liveDraft = computed(() => {
  const d = recapDraft.value
  const s = runRef.value
  return d && s.phase === 'battle' && s.runId === d.from.runId && s.round === d.from.round ? d : null
})
const recapRun: ComputedRef<RunState> = computed(() => liveDraft.value?.run ?? runRef.value)
const recapProfile: ComputedRef<LegionProfile> = computed(() => liveDraft.value?.profile ?? profileRef.value)
const recapResult: ComputedRef<BattleResult | null> = computed(() => liveDraft.value?.result ?? lastResult.value)

const prepareRecap = (result: BattleResult): boolean => {
  const s = runRef.value
  const r = R.applyBattleResult(s, result, ctxOf(profileRef.value))
  if (!r.ok) return false
  const won = result.outcome === 'win' && !s.showOff
  recapDraft.value = { from: s, run: r.state, result, profile: won ? P.awardRoundWin(profileRef.value) : profileRef.value }
  return true
}

const finishBattle = (result: BattleResult): RoundRecord => {
  const s = runRef.value
  if (s.phase !== 'battle') {
    // Idempotent: the arena may report twice (replay after a reload in recap).
    return lastRound.value ?? {
      round: s.round, outcome: result.outcome, opponent: { source: 'bot', name: '', trophies: 0 }, lifeLost: false, bossRound: isBossRound(s.round)
    }
  }
  const r = R.applyBattleResult(s, result, ctxOf(profileRef.value))
  if (!r.ok) return lastRound.value!
  lastResult.value = result
  recapDraft.value = null
  setRun(r.state)
  const boss = isBossRound(s.round)
  const outcome = result.outcome
  if (s.showOff) {
    // the show-off prologue awards nothing: no trophy, no battle stats
  } else if (outcome === 'win') {
    setProfile(P.awardRoundWin(profileRef.value))
    bump({ battles: 1, wins: 1, bossWins: boss ? 1 : 0, winStreak: 1 })
  } else {
    statsRef.value = { ...statsRef.value, winStreak: 0 }
    bump({ battles: 1, losses: outcome === 'loss' ? 1 : 0, draws: outcome === 'draw' ? 1 : 0 })
  }
  emitLegionEvent({ type: 'battleEnd', round: s.round, outcome, boss, ...(s.showOff ? { showOff: true as const } : {}) })
  if (r.lifeLost) emitLegionEvent({ type: 'lifeLost', lives: r.state.lives })
  if (r.forgiven) emitLegionEvent({ type: 'lossForgiven' })
  if (r.relicReward) emitLegionEvent({ type: 'relicReward', relic: r.relicReward })
  flushPersist()
  return r.record
}

const closeRecap = (): void => {
  const s = runRef.value
  const r = R.closeRecap(s, ctxOf(profileRef.value))
  if (!r.ok) return
  setRun(r.state)
  lastResult.value = null
  emitLegionEvent({ type: 'recapClosed', round: s.round })
  if (r.ended) {
    const summary = P.applyRunEnd(profileRef.value, r.state)
    setProfile(summary.profile)
    lastRunEnd.value = summary
    if (summary.crowned) bump({ crowns: 1 })
    const end = r.state.end!
    emitLegionEvent({ type: 'runEnd', crowned: end.crowned, wins: end.wins, rounds: end.rounds })
  } else {
    emitLegionEvent({ type: 'shopOpen', round: r.state.round })
  }
  flushPersist()
}

const grantSecondChance = (): boolean => {
  const r = R.grantSecondChance(runRef.value)
  if (!r.ok) return false
  setRun(r.state)
  flushPersist()
  return true
}

const startNextRun = (): void => {
  if (runRef.value.phase !== 'ended') return
  const started = startRun(profileRef.value)
  setProfile(started.profile)
  setRun(started.run)
  lastResult.value = null
  lastRunEnd.value = null
  emitLegionEvent({ type: 'runStart', runIndex: started.run.runIndex, resumed: false })
  emitLegionEvent({ type: 'shopOpen', round: started.run.round })
  flushPersist()
}

// ─── Profile passthroughs (war-chest unlocks, meta workstream) ──────────────

const unlockFamily = (id: FamilyId): boolean => {
  const next = P.unlockFamily(profileRef.value, id)
  if (next === profileRef.value) return false
  setProfile(next)
  flushPersist()
  return true
}

const unlockRelic = (id: RelicId): boolean => {
  const next = P.unlockRelic(profileRef.value, id)
  if (next === profileRef.value) return false
  setProfile(next)
  flushPersist()
  return true
}

// ─── Derived state ──────────────────────────────────────────────────────────

const run = computed(() => runRef.value)
const profile = computed(() => profileRef.value)
const stats = computed(() => statsRef.value)
const phase = computed<RunPhase>(() => runRef.value.phase)
const round = computed(() => runRef.value.round)
const wins = computed(() => runRef.value.wins)
const lives = computed(() => runRef.value.lives)
const gold = computed(() => runRef.value.gold)
const bench = computed(() => runRef.value.bench)
const line = computed(() => runRef.value.line)
const relics = computed(() => runRef.value.relics)
const offers = computed<ShopOffer[]>(() => runRef.value.shop.offers)
const isFirstRun = computed(() => runRef.value.runIndex === 1)
/** The first run's show-off prologue: one Ember, no shop, only FIGHT (`R.isBattleFirst`). */
const battleFirst = computed(() => R.isBattleFirst(runRef.value))
/** #16: the prologue's free card is still waiting to be merged (FIGHT holds, the shop row shows). */
const prologueCard = computed(() => battleFirst.value && runRef.value.shop.offers.some((o) => o.kind === 'unit' && !o.sold))
const lineTraits = computed(() => R.lineTraitCounts(runRef.value.line))
const canFight = computed(() => R.canFight(runRef.value) && !fightPending.value)
const benchFull = computed(() => R.isBoardFull(runRef.value))
const mergeTargets = computed(() => R.mergeTargetKeys(runRef.value))
const canAdReroll = computed(() => R.adRerollEligible(runRef.value))

/** Emit the boot state's runStart / shopOpen once, after the first caller's
 *  setup (listeners installed in the same tick still hear it). */
const announceBoot = (): void => {
  if (bootAnnounced) return
  bootAnnounced = true
  queueMicrotask(() => {
    const s = runRef.value
    emitLegionEvent({ type: 'runStart', runIndex: s.runIndex, resumed: bootResumed })
    if (s.phase === 'shop') emitLegionEvent({ type: 'shopOpen', round: s.round })
  })
}

const api = {
  run: run as Readonly<Ref<RunState>>,
  profile: profile as Readonly<Ref<LegionProfile>>,
  // derived
  phase, round, wins, lives, gold, bench, line, relics, offers, isFirstRun, battleFirst, prologueCard,
  lineTraits, canFight, benchFull, mergeTargets,
  // shop actions
  buy, buyRelic, soulPact, moveUnit, sell, reroll, toggleFreeze,
  // battle flow
  fight, battleInit, recordMeteor, finishBattle, lastRound, lastResult, closeRecap,
  /** The recap card's view of the round, ready ≈ 2 s before the battle is reported (see `prepareRecap`). */
  prepareRecap, recapRun, recapProfile, recapResult,
  grantSecondChance, startNextRun,
  // extras (not in plan §3.2, additive)
  unlockFamily, unlockRelic,
  /** FIGHT is waiting for its opponent (ghost fetch) — the shop is locked. */
  fightPending: fightPending as Readonly<Ref<boolean>>,
  /** The rewarded free reroll may be offered (UI also gates on `reroll` reveal). */
  canAdReroll,
  /** Lifetime counters (`legion_stats` in the blob). */
  stats,
  /** What the last run end changed on the profile (in memory). */
  lastRunEnd: lastRunEnd as Readonly<Ref<P.RunEndSummary | null>>
}

// DEV only (statically dropped from platform builds): the gameplay-video seam
// (`src/dev/videoSeam.ts`) stages a run at an exact state through this.
if (import.meta.env.DEV) {
  (api as Record<string, unknown>).__devSetRun = (s: RunState): void => {
    setRun(s)
    lastResult.value = null
  }
}

export type LegionRunApi = typeof api

export default function useLegionRun (): LegionRunApi {
  announceBoot()
  return api
}
