/**
 * The Garrison (GDD §7, the D1 hook) — the best line of the day defends while
 * the player is away.
 *
 *   • SET: after every round WIN, if the line's `unitPower` sum beats today's
 *     stored garrison (or the stored one is from an earlier day), the line +
 *     relics become the garrison.
 *   • HEARTBEAT: `lastSeenAt` is touched every 30 s while the game is on screen
 *     and on every suspend edge (`onGameSuspended`, then a persist flush), so a
 *     crash costs at most half a minute of accuracy.
 *   • RETURN: at boot (and on a resume edge) an absence of ≥ 20 min produces a
 *     report: the ghost service's live tally when it answers
 *     (`fetchGarrisonTally`), else N = min(24, away / 20 min) REAL deterministic
 *     defences simulated locally (`simulateBattle`) against seeded bot armies of
 *     the player's bracket (`botSide`). The report is persisted as `pending`
 *     until claimed, so a reload never re-rolls or loses it.
 *
 * Storage: `legion_garrison` (`LEGION_GARRISON_KEY`) inside `merge-legions_state`.
 * Pure helpers are exported for the tests; the Vue wiring is `installGarrison`.
 */
import { computed, ref, watch } from 'vue'
import { getState, setState, flushPersist } from '@/use/useEpicState'
import { saveDataVersion, flushSaveNow } from '@/use/useSaveStatus'
import { isPlatformPaused, isVisibilityHidden, onGameSuspended } from '@/use/useGamePause'
import { LEGION_GARRISON_KEY } from '@/keys'
import useLegionRun from '@/use/useLegionRun'
import useEpicConfig from '@/use/useEpicConfig'
import { fetchGarrisonTally } from '@/use/useGhosts'
import { updateLegionStats } from '@/use/useLegionStats'
import { onLegionEvent } from '@/game/legion/events'
import { unitPower } from '@/game/legion/stats'
import { simulateBattle } from '@/game/legion/battle'
import { botSide } from '@/game/legion/bots'
import { createRng, hashSeed } from '@/game/legion/rng'
import { leagueFor } from '@/game/legion/leagues'
import { isFamilyId, maxRank, STARTER_FAMILIES, type FamilyId } from '@/game/legion/families'
import { LINE_SIZE } from '@/game/legion/constants'
import type { BattleSideSpec, RelicId, UnitRef } from '@/game/legion/types'

// ─── Tunables ────────────────────────────────────────────────────────────────

/** One defence per this much absence. */
export const GARRISON_DEFENCE_EVERY_MS = 20 * 60_000
/** Reports need at least one defence's worth of absence. */
export const GARRISON_MIN_AWAY_MS = GARRISON_DEFENCE_EVERY_MS
/** Cap: 8 h → 24 defences. */
export const GARRISON_MAX_DEFENCES = 24
/** War-chest gold per defence won / lost. */
export const GARRISON_GOLD_PER_WIN = 4
export const GARRISON_GOLD_PER_LOSS = 1
/** Heartbeat cadence. */
export const GARRISON_HEARTBEAT_MS = 30_000

// ─── Record ──────────────────────────────────────────────────────────────────

export interface GarrisonReport {
  defended: number
  won: number
  gold: number
  source: 'live' | 'sim'
  awayMs: number
  at: number
}

export interface GarrisonRecord {
  v: 1
  line: (UnitRef | null)[]
  relics: RelicId[]
  trophies: number
  /** Sum of `unitPower` over the line — the "beats today's" comparison. */
  power: number
  /** The round the line was set in (sizes the attacking bots). */
  round: number
  /** Local calendar day (YYYY-MM-DD) the line was set on. */
  day: string
  setAt: number
  lastSeenAt: number
  lastReportAt: number
  pending: GarrisonReport | null
}

export const localDay = (t: number): string => {
  const d = new Date(t)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

const nat = (v: unknown): number => {
  const n = Math.floor(Number(v))
  return Number.isFinite(n) && n > 0 ? n : 0
}

const sanitizeUnit = (u: unknown): UnitRef | null => {
  if (!u || typeof u !== 'object') return null
  const r = u as Record<string, unknown>
  if (!isFamilyId(r.family)) return null
  const rank = Math.max(1, Math.min(maxRank(r.family), nat(r.rank) || 1))
  return { family: r.family, rank }
}

export const sanitizeGarrison = (raw: unknown): GarrisonRecord | null => {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const line = Array.isArray(r.line) ? r.line.slice(0, LINE_SIZE).map(sanitizeUnit) : []
  const p = r.pending && typeof r.pending === 'object' ? r.pending as Record<string, unknown> : null
  const pending: GarrisonReport | null = p
    ? {
        defended: Math.min(GARRISON_MAX_DEFENCES, nat(p.defended)),
        won: Math.min(nat(p.won), nat(p.defended)),
        gold: nat(p.gold),
        source: p.source === 'live' ? 'live' : 'sim',
        awayMs: nat(p.awayMs),
        at: nat(p.at)
      }
    : null
  return {
    v: 1,
    line,
    relics: Array.isArray(r.relics) ? r.relics.filter((x): x is RelicId => typeof x === 'string') : [],
    trophies: nat(r.trophies),
    power: Number.isFinite(Number(r.power)) ? Math.max(0, Number(r.power)) : 0,
    round: Math.max(1, nat(r.round) || 1),
    day: typeof r.day === 'string' ? r.day : '',
    setAt: nat(r.setAt),
    lastSeenAt: nat(r.lastSeenAt),
    lastReportAt: nat(r.lastReportAt),
    pending: pending && pending.defended > 0 ? pending : null
  }
}

export const linePower = (line: readonly (UnitRef | null)[]): number => {
  let sum = 0
  for (const u of line) if (u) sum += unitPower(u)
  return Math.round(sum * 10) / 10
}

/** Does `candidate` replace `stored` as today's garrison? */
export const beatsGarrison = (stored: GarrisonRecord | null, candidatePower: number, now: number): boolean =>
  candidatePower > 0 && (!stored || stored.line.every((u) => !u) || stored.day !== localDay(now) || candidatePower > stored.power)

/** Defences owed for an absence (0 below the minimum). */
export const defencesFor = (awayMs: number): number =>
  awayMs < GARRISON_MIN_AWAY_MS ? 0 : Math.min(GARRISON_MAX_DEFENCES, Math.floor(awayMs / GARRISON_DEFENCE_EVERY_MS))

export const garrisonGold = (defended: number, won: number): number =>
  Math.max(0, won) * GARRISON_GOLD_PER_WIN + Math.max(0, defended - won) * GARRISON_GOLD_PER_LOSS

export interface DefenceArgs {
  garrison: Pick<GarrisonRecord, 'line' | 'relics' | 'trophies' | 'round' | 'setAt'>
  /** Absence start (the stored `lastSeenAt`) — part of every defence's seed. */
  awayFrom: number
  families: readonly FamilyId[]
  relicPool: readonly RelicId[]
}

/** The attacking army of defence `i` — a seeded bot of the garrison's bracket. */
export const attackerFor = (a: DefenceArgs, i: number): { seed: number; side: BattleSideSpec; round: number } => {
  const seed = hashSeed('garrison', a.garrison.setAt, a.awayFrom, i)
  const rng = createRng(seed)
  const league = leagueFor(a.garrison.trophies).index
  // Attackers come from the same stage of a run, ±2 rounds, and play about as
  // well as the player's bracket does (ghost-bracket parity).
  const round = Math.max(3, Math.min(15, a.garrison.round + rng.int(5) - 2))
  const skill = Math.max(0.1, Math.min(0.9, 0.25 + 0.07 * league + rng.range(-0.1, 0.25)))
  const families = a.families.length ? a.families : STARTER_FAMILIES
  return { seed, round, side: botSide({ seed, round, skill, families, relicPool: a.relicPool }) }
}

/** Simulate ONE defence (deterministic). Returns true when the garrison held. */
export const simulateDefence = (a: DefenceArgs, i: number): boolean => {
  const atk = attackerFor(a, i)
  const player: BattleSideSpec = {
    units: a.garrison.line.map((u) => (u ? { kind: 'fighter' as const, family: u.family, rank: u.rank } : null)),
    relics: a.garrison.relics.filter((r) => r !== 'soulPact'),
    power: 1
  }
  const result = simulateBattle({ seed: hashSeed(atk.seed, 'battle'), round: atk.round, player, enemy: atk.side })
  return result.outcome === 'win'
}

/**
 * Simulate `n` defences, yielding to the event loop between fights so a
 * 24-battle report never janks the boot. Deterministic in its arguments.
 */
export const simulateDefences = async (a: DefenceArgs, n: number, yieldEvery = 2): Promise<{ defended: number; won: number }> => {
  let won = 0
  for (let i = 0; i < n; i++) {
    try {
      if (simulateDefence(a, i)) won++
    } catch (e) {
      console.warn('[garrison] defence sim failed', e)
    }
    if (yieldEvery > 0 && (i + 1) % yieldEvery === 0 && i + 1 < n) {
      await new Promise<void>((r) => setTimeout(r, 0))
    }
  }
  return { defended: n, won }
}

// ─── Reactive state ──────────────────────────────────────────────────────────

const read = (): GarrisonRecord | null => sanitizeGarrison(getState<unknown>(LEGION_GARRISON_KEY, null))
export const garrison = ref<GarrisonRecord | null>(read())
const write = (g: GarrisonRecord): void => {
  garrison.value = g
  setState(LEGION_GARRISON_KEY, g)
}

/** The report waiting to be claimed (null = nothing). */
export const garrisonReport = computed<GarrisonReport | null>(() => garrison.value?.pending ?? null)
/** True while a return is being evaluated (live tally / local sims). */
export const garrisonEvaluating = ref(false)

let installed = false
let evaluatedThisSession = false
let heartbeat: ReturnType<typeof setInterval> | null = null

const touch = (): void => {
  const g = garrison.value
  if (!g) return
  write({ ...g, lastSeenAt: Date.now() })
}

/**
 * Evaluate an absence: produce (or top up) the pending report. `awayFrom` is
 * the heartbeat stored BEFORE this session touched it.
 */
export const evaluateReturn = async (awayFrom: number, now = Date.now()): Promise<GarrisonReport | null> => {
  const g = garrison.value
  if (!g || g.line.every((u) => !u) || awayFrom <= 0) return null
  const awayMs = Math.max(0, now - awayFrom)
  const already = g.pending?.defended ?? 0
  const owed = Math.min(defencesFor(awayMs), GARRISON_MAX_DEFENCES - already)
  if (owed <= 0) return g.pending
  garrisonEvaluating.value = true
  try {
    let tally: { defended: number; won: number } | null = null
    let source: 'live' | 'sim' = 'sim'
    try {
      const live = await fetchGarrisonTally()
      if (live && live.defended > 0) {
        tally = { defended: Math.min(owed, live.defended), won: Math.min(live.won, live.defended, owed) }
        source = 'live'
      }
    } catch { /* service down → local sims */ }
    if (!tally) {
      const legion = useLegionRun()
      const p = legion.profile.value
      tally = await simulateDefences({ garrison: g, awayFrom, families: p.unlockedFamilies, relicPool: p.unlockedRelics }, owed)
    }
    const cur = garrison.value ?? g
    const prev = cur.pending
    const defended = (prev?.defended ?? 0) + tally.defended
    const won = (prev?.won ?? 0) + tally.won
    const report: GarrisonReport = {
      defended,
      won,
      gold: garrisonGold(defended, won),
      source: prev?.source === 'live' || source === 'live' ? 'live' : 'sim',
      awayMs: (prev?.awayMs ?? 0) + awayMs,
      at: now
    }
    write({ ...cur, pending: report, lastReportAt: now, lastSeenAt: Math.max(cur.lastSeenAt, now) })
    void flushSaveNow()
    return report
  } finally {
    garrisonEvaluating.value = false
  }
}

/** Pay the pending report (base or doubled). Returns the gold paid. */
export const claimGarrison = (doubled: boolean): number => {
  const g = garrison.value
  const r = g?.pending
  if (!g || !r) return 0
  const gold = r.gold * (doubled ? 2 : 1)
  write({ ...g, pending: null, lastSeenAt: Date.now() })
  useEpicConfig().addCoins(gold)
  updateLegionStats((s) => { s.garrisonReports++; s.garrisonWins += r.won })
  void flushSaveNow()
  return gold
}

/** Consider the line after a round win (exported for the tests). */
export const offerGarrisonLine = (line: readonly (UnitRef | null)[], relics: readonly RelicId[], trophies: number, round: number, now = Date.now()): boolean => {
  const units = line.slice(0, LINE_SIZE).map((u) => (u ? { family: u.family, rank: u.rank } : null))
  const power = linePower(units)
  const cur = garrison.value
  if (!beatsGarrison(cur, power, now)) return false
  write({
    v: 1,
    line: units,
    relics: [...relics],
    trophies,
    power,
    round,
    day: localDay(now),
    setAt: now,
    lastSeenAt: cur?.lastSeenAt || now,
    lastReportAt: cur?.lastReportAt ?? 0,
    pending: cur?.pending ?? null
  })
  return true
}

/**
 * Wire the garrison once (idempotent): line offers on round wins, the
 * heartbeat, suspend checkpoints and return evaluation (boot, cloud hydrate,
 * resume from a long hide).
 */
export const installGarrison = (): void => {
  if (installed) return
  installed = true
  const legion = useLegionRun()
  // A hydrate may have landed between this module's import and the install.
  garrison.value = read()

  onLegionEvent((e) => {
    if (e.type !== 'battleEnd' || e.outcome !== 'win' || e.showOff) return
    const run = legion.run.value
    if (!run) return
    offerGarrisonLine(run.line, run.relics, legion.profile.value.trophies, run.round)
  })

  // Boot: evaluate against the heartbeat the LAST session left, then touch.
  const bootAway = garrison.value?.lastSeenAt ?? 0
  if (bootAway > 0) {
    evaluatedThisSession = true
    void evaluateReturn(bootAway).finally(touch)
  } else {
    touch()
  }

  // A cloud hydrate can hand back an older heartbeat after our boot touch.
  watch(saveDataVersion, () => {
    const hydrated = read()
    if (!hydrated) return
    garrison.value = hydrated
    if (!evaluatedThisSession && hydrated.lastSeenAt > 0) {
      evaluatedThisSession = true
      void evaluateReturn(hydrated.lastSeenAt).finally(touch)
    }
  })

  // Heartbeat while the game is actually on screen.
  if (typeof window !== 'undefined' && !heartbeat) {
    heartbeat = setInterval(() => {
      if (!isVisibilityHidden.value && !isPlatformPaused.value) touch()
    }, GARRISON_HEARTBEAT_MS)
  }

  // Suspend: checkpoint the heartbeat so the absence is measured from here.
  let hiddenAt = 0
  onGameSuspended(() => {
    touch()
    flushPersist()
    hiddenAt = Date.now()
  })
  // Resume after a long hide inside the same session counts as a return too.
  watch([isVisibilityHidden, isPlatformPaused], ([h, p]) => {
    if (h || p || !hiddenAt) return
    const from = hiddenAt
    hiddenAt = 0
    if (Date.now() - from >= GARRISON_MIN_AWAY_MS) void evaluateReturn(from).finally(touch)
    else touch()
  })
}

/** Test-only. */
export const __resetGarrison = (): void => {
  garrison.value = read()
  installed = false
  evaluatedThisSession = false
  if (heartbeat) clearInterval(heartbeat)
  heartbeat = null
}
