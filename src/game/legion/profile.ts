/**
 * The cross-run profile of Merge Legions (GDD.md §7): runs, crowns, trophies,
 * the unlocked family / relic pools and the codex of discovered forms.
 *
 * PURE: every function takes a profile and returns a NEW one (inputs are never
 * mutated), so `useLegionRun` can diff before/after for events and the cloud
 * reconciliation can compare snapshots without defensive copies.
 *
 * TROPHIES. +1 per round win (applied the moment the win lands, so the HUD
 * league badge moves with the fight), +5 for the crown, −2 when a run ends
 * with fewer than 3 wins — never below the floor of the league the player is
 * standing in (a bad run can stall a climb, never undo a promotion).
 *
 * UNLOCKS. Threshold unlocks are evaluated at RUN END only, so a new family or
 * relic always arrives on the run-end screen (a moment, not a silent change of
 * the shop pool mid-run). Every rule reads `runsFinished` OR `bestTrophies`
 * (monotone), so a trophy dip never re-locks anything and unlocks are sticky.
 * The meta workstream can buy any of them early with war-chest gold through
 * `unlockFamily` / `unlockRelic` (it owns the price; this module only records).
 *
 * | Unlock            | Rule                                   | Why there                      |
 * | :--               | :--                                    | :--                            |
 * | void (family)     | 1 finished run OR 10 trophies          | a reward for finishing run 1   |
 * | curio (family)    | 30 trophies (Silver)                   | the Silver promotion's gift    |
 * | tide (family)     | 80 trophies (Gold)                     | the Gold promotion's gift      |
 * | wild (family)     | 150 trophies (Platinum)                | the Platinum promotion's gift  |
 * | reviveGuard       | 2 finished runs OR 20 trophies         | run 3 opens with a new toy     |
 * | legionCall        | 4 finished runs OR 45 trophies         | a new relic every couple of runs |
 * | executionersMark  | 6 finished runs OR 70 trophies         | an answer to the big-unit metas |
 * | soulPact          | 8 finished runs OR 110 trophies        | the advanced comeback tool     |
 */
import { FAMILIES, FAMILY_ORDER, FAMILY_UNLOCK_ORDER, STARTER_FAMILIES, isFamilyId, migrateTier, type FamilyId } from '@/game/legion/families'
import { WINS_TO_CROWN } from '@/game/legion/constants'
import { leagueFor } from '@/game/legion/leagues'
import { heatAfterRun, heatOf } from '@/game/legion/director'
import type { LegionProfile, RelicId, RunState } from '@/game/legion/types'

/** Relics a brand-new profile can be offered. */
export const STARTER_RELICS: readonly RelicId[] = ['meteor', 'heal', 'shieldCrest', 'warcry']
/** The order the other four relics join the pool. */
export const RELIC_UNLOCK_ORDER: readonly RelicId[] = ['reviveGuard', 'legionCall', 'executionersMark', 'soulPact']
/** Every relic id (core's own list; `relics.ts` owns their battle definitions). */
export const ALL_RELIC_IDS: readonly RelicId[] = [...STARTER_RELICS, ...RELIC_UNLOCK_ORDER]

export const isRelicId = (v: unknown): v is RelicId => typeof v === 'string' && (ALL_RELIC_IDS as readonly string[]).includes(v)

/** Trophy rules (GDD §7). */
export const TROPHIES_PER_WIN = 1
export const TROPHIES_PER_CROWN = 5
export const TROPHY_PENALTY = 2
/** A run that ends with fewer wins than this costs `TROPHY_PENALTY`. */
export const PENALTY_BELOW_WINS = 3

export type UnlockRule =
  | { kind: 'family'; id: FamilyId; runs: number | null; trophies: number | null }
  | { kind: 'relic'; id: RelicId; runs: number | null; trophies: number | null }

export const FAMILY_UNLOCK_RULES: readonly UnlockRule[] = [
  { kind: 'family', id: 'void', runs: 1, trophies: 10 },
  { kind: 'family', id: 'curio', runs: null, trophies: 30 },
  { kind: 'family', id: 'tide', runs: null, trophies: 80 },
  { kind: 'family', id: 'wild', runs: null, trophies: 150 }
]

export const RELIC_UNLOCK_RULES: readonly UnlockRule[] = [
  { kind: 'relic', id: 'reviveGuard', runs: 2, trophies: 20 },
  { kind: 'relic', id: 'legionCall', runs: 4, trophies: 45 },
  { kind: 'relic', id: 'executionersMark', runs: 6, trophies: 70 },
  { kind: 'relic', id: 'soulPact', runs: 8, trophies: 110 }
]

if (FAMILY_UNLOCK_RULES.map((r) => r.id).join() !== FAMILY_UNLOCK_ORDER.join()) {
  throw new Error('profile: FAMILY_UNLOCK_RULES must follow FAMILY_UNLOCK_ORDER')
}

export const defaultProfile = (): LegionProfile => ({
  v: 1,
  runsStarted: 0,
  runsFinished: 0,
  crowns: 0,
  trophies: 0,
  bestTrophies: 0,
  bestWins: 0,
  unlockedFamilies: [...STARTER_FAMILIES],
  unlockedRelics: [...STARTER_RELICS],
  discovered: []
})

const nat = (v: unknown, fallback = 0): number => {
  const n = Math.floor(Number(v))
  return Number.isFinite(n) && n >= 0 ? n : fallback
}

/** Coerce anything read from storage into a valid profile (never throws). The
 *  starter pools are always present — a corrupt save can shrink nothing. */
export const sanitizeProfile = (raw: unknown): LegionProfile => {
  const d = defaultProfile()
  if (!raw || typeof raw !== 'object') return d
  const r = raw as Partial<Record<keyof LegionProfile, unknown>>
  const families = new Set<FamilyId>(STARTER_FAMILIES)
  if (Array.isArray(r.unlockedFamilies)) for (const f of r.unlockedFamilies) if (isFamilyId(f)) families.add(f)
  const relics = new Set<RelicId>(STARTER_RELICS)
  if (Array.isArray(r.unlockedRelics)) for (const x of r.unlockedRelics) if (isRelicId(x)) relics.add(x)
  const discovered = new Set<number>()
  if (Array.isArray(r.discovered)) {
    for (const t of r.discovered) {
      // An id from before the Rune Forge lines (1–50) carries over to the new
      // line's form at the same family and rank (families.ts, LEGACY_FORMS).
      const n = migrateTier(Math.floor(Number(t)))
      if (n !== null) discovered.add(n)
    }
  }
  const trophies = nat(r.trophies)
  const heat = heatOf({ heat: nat(r.heat) })
  return {
    v: 1,
    runsStarted: nat(r.runsStarted),
    runsFinished: nat(r.runsFinished),
    crowns: nat(r.crowns),
    trophies,
    bestTrophies: Math.max(trophies, nat(r.bestTrophies)),
    bestWins: nat(r.bestWins),
    unlockedFamilies: FAMILY_ORDER.filter((f) => families.has(f)),
    unlockedRelics: ALL_RELIC_IDS.filter((x) => relics.has(x)),
    discovered: [...discovered].sort((a, b) => a - b),
    ...(heat ? { heat } : {})
  }
}

/** Trophies at the floor of the league `trophies` stands in. */
export const leagueFloor = (trophies: number): number => leagueFor(trophies).league.floor

const withTrophies = (p: LegionProfile, trophies: number): LegionProfile => {
  const t = Math.max(0, Math.floor(trophies))
  return { ...p, trophies: t, bestTrophies: Math.max(p.bestTrophies, t) }
}

/** +1 trophy for a round win. */
export const awardRoundWin = (p: LegionProfile): LegionProfile => withTrophies(p, p.trophies + TROPHIES_PER_WIN)

/** A new run starts. */
export const noteRunStarted = (p: LegionProfile): LegionProfile => ({ ...p, runsStarted: p.runsStarted + 1 })

/**
 * Add portrait tiers to the codex. `added` lists the tiers that were NEW —
 * the caller decides whether that is a full-screen reveal (merges, Soul Pact)
 * or a silent mark (a unit bought from the shop).
 */
export const markDiscovered = (p: LegionProfile, tiers: readonly number[]): { profile: LegionProfile; added: number[] } => {
  const have = new Set(p.discovered)
  const added: number[] = []
  for (const t of tiers) {
    if (!Number.isFinite(t) || have.has(t)) continue
    have.add(t)
    added.push(t)
  }
  if (!added.length) return { profile: p, added }
  return { profile: { ...p, discovered: [...have].sort((a, b) => a - b) }, added }
}

const ruleMet = (p: LegionProfile, r: UnlockRule): boolean =>
  (r.runs !== null && p.runsFinished >= r.runs) || (r.trophies !== null && p.bestTrophies >= r.trophies)

/** Apply every threshold unlock the profile now qualifies for. */
export const applyUnlocks = (p: LegionProfile): { profile: LegionProfile; families: FamilyId[]; relics: RelicId[] } => {
  const families: FamilyId[] = []
  const relics: RelicId[] = []
  for (const r of FAMILY_UNLOCK_RULES) {
    if (r.kind === 'family' && !p.unlockedFamilies.includes(r.id) && ruleMet(p, r)) families.push(r.id)
  }
  for (const r of RELIC_UNLOCK_RULES) {
    if (r.kind === 'relic' && !p.unlockedRelics.includes(r.id) && ruleMet(p, r)) relics.push(r.id)
  }
  if (!families.length && !relics.length) return { profile: p, families, relics }
  const fam = new Set([...p.unlockedFamilies, ...families])
  const rel = new Set([...p.unlockedRelics, ...relics])
  return {
    profile: {
      ...p,
      unlockedFamilies: FAMILY_ORDER.filter((f) => fam.has(f)),
      unlockedRelics: ALL_RELIC_IDS.filter((x) => rel.has(x))
    },
    families,
    relics
  }
}

/** Early unlock (war-chest gold, meta workstream). Idempotent. */
export const unlockFamily = (p: LegionProfile, id: FamilyId): LegionProfile => {
  if (!isFamilyId(id) || p.unlockedFamilies.includes(id)) return p
  const fam = new Set([...p.unlockedFamilies, id])
  return { ...p, unlockedFamilies: FAMILY_ORDER.filter((f) => fam.has(f)) }
}

/** Early unlock (war-chest gold, meta workstream). Idempotent. */
export const unlockRelic = (p: LegionProfile, id: RelicId): LegionProfile => {
  if (!isRelicId(id) || p.unlockedRelics.includes(id)) return p
  const rel = new Set([...p.unlockedRelics, id])
  return { ...p, unlockedRelics: ALL_RELIC_IDS.filter((x) => rel.has(x)) }
}

export interface RunEndSummary {
  profile: LegionProfile
  /** Net trophy change applied at run end (+5 crown, −2 penalty, 0). */
  trophyDelta: number
  crowned: boolean
  /** Threshold unlocks that happened now — the run-end screen celebrates them. */
  newFamilies: FamilyId[]
  newRelics: RelicId[]
  leagueBefore: number
  leagueAfter: number
}

/**
 * Close a finished run into the profile: crown bonus or short-run penalty,
 * runsFinished / crowns / bestWins, then threshold unlocks. Per-round win
 * trophies were already awarded live (`awardRoundWin`).
 */
export const applyRunEnd = (p: LegionProfile, run: Pick<RunState, 'wins'>): RunEndSummary => {
  const leagueBefore = leagueFor(p.trophies).index
  const crowned = run.wins >= WINS_TO_CROWN
  let trophies = p.trophies
  if (crowned) {
    trophies += TROPHIES_PER_CROWN
  } else if (run.wins < PENALTY_BELOW_WINS) {
    trophies = Math.max(leagueFloor(p.trophies), trophies - TROPHY_PENALTY)
  }
  const trophyDelta = trophies - p.trophies
  let next: LegionProfile = withTrophies({
    ...p,
    runsFinished: p.runsFinished + 1,
    crowns: p.crowns + (crowned ? 1 : 0),
    bestWins: Math.max(p.bestWins, run.wins),
    heat: heatAfterRun(heatOf(p), crowned)
  }, trophies)
  if (!next.heat) delete next.heat
  const unlocked = applyUnlocks(next)
  next = unlocked.profile
  return {
    profile: next,
    trophyDelta,
    crowned,
    newFamilies: unlocked.families,
    newRelics: unlocked.relics,
    leagueBefore,
    leagueAfter: leagueFor(next.trophies).index
  }
}

export interface NextUnlock {
  kind: 'family' | 'relic'
  id: FamilyId | RelicId
  /** Finished runs that unlock it (null = trophies only). */
  runs: number | null
  trophies: number | null
  /** 0..1 — the closer of the two routes. */
  progress: number
}

/** Locked families / relics in unlock order, with progress, for display. */
export const nextUnlocks = (p: LegionProfile): NextUnlock[] => {
  const out: NextUnlock[] = []
  for (const r of [...FAMILY_UNLOCK_RULES, ...RELIC_UNLOCK_RULES]) {
    const have = r.kind === 'family' ? p.unlockedFamilies.includes(r.id) : p.unlockedRelics.includes(r.id)
    if (have) continue
    const byRuns = r.runs !== null && r.runs > 0 ? p.runsFinished / r.runs : 0
    const byTrophies = r.trophies !== null && r.trophies > 0 ? p.bestTrophies / r.trophies : 0
    out.push({ kind: r.kind, id: r.id, runs: r.runs, trophies: r.trophies, progress: Math.max(0, Math.min(1, Math.max(byRuns, byTrophies))) })
  }
  return out
}

/** Families not yet in the pool, in unlock order (war-chest shop). */
export const lockedFamilies = (p: LegionProfile): FamilyId[] => FAMILY_UNLOCK_ORDER.filter((f) => !p.unlockedFamilies.includes(f) && f in FAMILIES)

/** Relics not yet in the pool, in unlock order (war-chest shop). */
export const lockedRelics = (p: LegionProfile): RelicId[] => RELIC_UNLOCK_ORDER.filter((r) => !p.unlockedRelics.includes(r))
