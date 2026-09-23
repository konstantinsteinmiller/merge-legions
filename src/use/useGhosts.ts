/**
 * ─── The ghost service, client side (async PvP) ─────────────────────────────
 *
 * Three jobs, all over the leaderboard Worker's ghost routes (worker/src/ghosts.ts):
 *
 *   1. OPPONENTS — `installGhostService()` registers a provider with
 *      `opponents.setGhostProvider`. From round GHOST_FROM_ROUND (never on a
 *      boss round) `resolveOpponent` asks it for a real player's line from the
 *      same (round, trophy bracket); it answers within SAMPLE_TIMEOUT_MS or not
 *      at all, and "not at all" is a seeded bot — the player never waits and
 *      never sees why.
 *   2. POSTING — on every `fight` the player's own line goes up, so later
 *      players can meet it. Fire-and-forget, once per run + round
 *      (LEGION_GHOST_POSTED_KEY survives a reload), never on the fight's path.
 *   3. REPORTING — on `battleEnd` against a ghost the battle's seed + both sides
 *      + recorded inputs go back, the Worker RE-SIMULATES the fight, and the
 *      ghost's owner is credited in their Garrison. `fetchGarrisonTally()`
 *      collects this player's own credits.
 *
 * ONE RULE ABOVE ALL (the leaderboard's): NOTHING IN HERE MAY EVER THROW, BLOCK
 * OR DELAY THE GAME. Every entry point resolves; every failure is swallowed;
 * a dead endpoint, a captive portal answering 200 with HTML, or a portal iframe
 * with no network at all end in "bot opponent, no Garrison tally" and nothing
 * else. Production never logs a failure — a portal QA console reads every red
 * line as a bug.
 *
 * ZERO-REQUEST BUILDS (Poki, Yandex, Playgama / YouTube Playables) never make a
 * request: their env files empty VITE_GHOST_URL, `main.ts` never imports this
 * module on them, and — belt and braces — the platform flags below fold the
 * endpoint to '' at build time. No provider is installed; every round is a bot;
 * the Garrison simulates its defences locally (`fetchGarrisonTally` → null).
 *
 * Identity follows the leaderboard exactly (`usePlayerIdentity`): the same
 * anonymous stable id and the same name tiers, for guests and signed-in players
 * alike — nothing ever prompts. The id is sent only to our own Worker, which
 * never publishes it.
 */
import { onLegionEvent, type LegionEvent } from '@/game/legion/events'
import { setGhostProvider, type GhostProvider, type GhostQuery } from '@/game/legion/opponents'
import { bannerFor } from '@/game/legion/bots'
import { GHOST_FROM_ROUND, LINE_SIZE, RELIC_SLOTS, isBossRound } from '@/game/legion/constants'
import { isFamilyId, maxRank } from '@/game/legion/families'
import { trophyBracket } from '@/game/legion/leagues'
import { isRelicId } from '@/game/legion/relics'
import type { BattleInit } from '@/game/legion/battle'
import type {
  BattleInput, BattleOutcome, BattleSideSpec, OpponentInfo, RelicId, UnitRef
} from '@/game/legion/types'
import { getState, setState } from '@/use/useEpicState'
import { LEGION_GHOST_POSTED_KEY } from '@/keys'
import { cleanName, resolveIdentity, type PlayerIdentity } from '@/use/usePlayerIdentity'
import useLegionRun from '@/use/useLegionRun'

// ─── Build switches ─────────────────────────────────────────────────────────

/**
 * Builds that may make NO external runtime request. Env LITERALS, not the
 * `useUser` constants: Vite substitutes these at build time, the comparison
 * folds, and on those builds the endpoint string below is dead code the
 * minifier drops — so the Worker's hostname cannot reach a Yandex moderator's
 * grep even if an env file forgot to empty VITE_GHOST_URL.
 */
const ZERO_REQUEST: boolean =
  import.meta.env.VITE_APP_POKI === 'true' ||
  import.meta.env.VITE_APP_YANDEX === 'true' ||
  import.meta.env.VITE_APP_PLAYGAMA === 'true'

/** Trailing slashes stripped so `${ENDPOINT}/ghosts` can never be `//ghosts`. */
const ENDPOINT: string = ZERO_REQUEST
  ? ''
  : String(import.meta.env.VITE_GHOST_URL ?? '').trim().replace(/\/+$/, '')

/** Optional HMAC secret — its own, else the leaderboard's (the Worker mirrors
 *  this: GHOST_SECRET, else SCORE_SECRET). Empty = unsigned; the Worker only
 *  demands a signature when it has a secret, so either side can roll out first. */
const SECRET: string = ZERO_REQUEST
  ? ''
  : String(import.meta.env.VITE_GHOST_SECRET || import.meta.env.VITE_LEADERBOARD_SECRET || '')

const LIVE: boolean = ENDPOINT.length > 0

/** Does this build talk to the ghost service at all? (Meta reads it to decide
 *  between a live Garrison tally and the local simulation.) */
export const ghostServiceEnabled: boolean = LIVE

/** Hard budget for a sample — the same 1.5 s `opponents.fetchGhost` races, but
 *  enforced here with an AbortController so a hung socket is actually closed. */
export const SAMPLE_TIMEOUT_MS = 1500
/** Writes and the Garrison claim: nothing waits on them, the timeout only stops
 *  a request from leaking on a phone that lost signal. */
export const WRITE_TIMEOUT_MS = 6000
/** After an outage-shaped failure (network error, timeout, 5xx) the service is
 *  skipped — bots only, no posts — for this long, doubling up to the max. A
 *  hanging endpoint must not cost every later FIGHT another 1.5 s. */
const BACKOFF_MIN_MS = 30_000
const BACKOFF_MAX_MS = 10 * 60_000

const debug = (...args: unknown[]): void => {
  if (import.meta.env.DEV) console.debug('[ghosts]', ...args)
}

/** Rounds that can meet a ghost — and therefore the only rounds worth posting. */
export const isGhostRound = (round: number): boolean =>
  Number.isInteger(round) && round >= GHOST_FROM_ROUND && !isBossRound(round)

// ─── Wire format (mirrors worker/src/ghostWire.ts — a parity test pins it) ─

export interface WireLine { units: (UnitRef | null)[]; relics: RelicId[] }

/** `ember3,-,frost1,-,-|meteor,heal` — the part of every signed message that
 *  describes a line. */
export const ghostLineCode = (line: WireLine): string =>
  `${line.units.map((u) => (u ? `${u.family}${u.rank}` : '-')).join(',')}|${line.relics.join(',')}`

export const ghostPostMessage = (b: {
  id: string; round: number; trophies: number; wins: number; lives: number; units: (UnitRef | null)[]; relics: RelicId[]
}): string =>
  `ghost|${b.id}|${b.round}|${b.trophies}|${b.wins}|${b.lives}|${ghostLineCode(b)}`

export const ghostResultMessage = (b: {
  id: string; ghost: string; outcome: BattleOutcome; seed: number; round: number; player: WireLine
}): string => `result|${b.id}|${b.ghost}|${b.outcome}|${b.seed}|${b.round}|${ghostLineCode(b.player)}`

export const ghostGarrisonMessage = (id: string): string => `garrison|${id}`

/** A battle side → the wire line, or null when it is not a real player's
 *  fighters-only side. Slot order and length kept exactly. */
export const sideToWireLine = (side: BattleSideSpec | null | undefined): WireLine | null => {
  if (!side || !Array.isArray(side.units)) return null
  const units: (UnitRef | null)[] = []
  for (const u of side.units.slice(0, LINE_SIZE)) {
    if (!u) { units.push(null); continue }
    if (u.kind !== 'fighter') return null
    units.push({ family: u.family, rank: u.rank })
  }
  if (!units.some(Boolean)) return null
  const relics = (side.relics ?? []).filter((r) => r !== 'soulPact')
  return { units, relics }
}

/**
 * A sampled row → the opponent the battle takes. Remote input: every field is
 * re-validated, and anything unusable is "no ghost" (a bot), never a broken
 * army. Fighters are NOT corrupted — a ghost is a person's army, not a bot's
 * (the arena draws it with the crimson ghost rim) — and never tuned (power 1).
 */
export const mapGhostRow = (raw: unknown): OpponentInfo | null => {
  if (!raw || typeof raw !== 'object') return null
  const g = raw as Record<string, unknown>
  if (typeof g.id !== 'string' || !/^\d{1,15}\.\d{1,10}$/.test(g.id)) return null
  const name = cleanName(g.name)
  if (!name) return null
  const trophies = Number(g.trophies)
  if (!Number.isInteger(trophies) || trophies < 0) return null
  if (!Array.isArray(g.units) || g.units.length < 1 || g.units.length > LINE_SIZE) return null

  const units: BattleSideSpec['units'] = []
  for (const u of g.units) {
    if (u === null) { units.push(null); continue }
    if (!u || typeof u !== 'object') return null
    const { family, rank } = u as { family?: unknown; rank?: unknown }
    if (!isFamilyId(family) || !Number.isInteger(rank) || (rank as number) < 1 || (rank as number) > maxRank(family)) return null
    units.push({ kind: 'fighter', family, rank: rank as number })
  }
  if (!units.some(Boolean)) return null

  const rawRelics = Array.isArray(g.relics) ? g.relics : []
  const relics = rawRelics
    .filter((r): r is RelicId => isRelicId(r) && r !== 'soulPact')
    .filter((r, i, a) => a.indexOf(r) === i)
    .slice(0, RELIC_SLOTS)

  const side: BattleSideSpec = { units, relics, power: 1 }
  return {
    source: 'ghost',
    name,
    trophies,
    side,
    ghostId: g.id,
    // Their strongest unit's portrait (by `unitPower`) — the same rule the bots
    // use, so a ghost's "vs" card reads like every other.
    banner: bannerFor(side)
  }
}

// ─── Transport ──────────────────────────────────────────────────────────────

let identityPromise: Promise<PlayerIdentity> | null = null
/** Resolved once per page load (it writes the id back and flushes), retried
 *  after a failure rather than remembered as one. */
const identity = (): Promise<PlayerIdentity> => {
  identityPromise ??= resolveIdentity().catch((err) => {
    identityPromise = null
    throw err
  })
  return identityPromise
}

/** Lowercase hex HMAC-SHA256, byte-for-byte what the Worker recomputes. */
const sign = async (message: string): Promise<string> => {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  )
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

let backoffMs = BACKOFF_MIN_MS
let unavailableUntil = 0

const serviceUp = (): boolean => Date.now() >= unavailableUntil

/** A network error, a timeout or a 5xx: the service is down or drowning. A 4xx
 *  is a refusal of ONE request (cooldown, validation) and says nothing about the
 *  next one. */
const noteOutage = (): void => {
  unavailableUntil = Date.now() + backoffMs
  backoffMs = Math.min(BACKOFF_MAX_MS, backoffMs * 2)
}
const noteHealthy = (): void => { backoffMs = BACKOFF_MIN_MS }

/** Reject when `signal` aborts — so a hung identity lookup cannot outlive the
 *  sample budget either. */
const untilAborted = <T>(p: Promise<T>, signal: AbortSignal): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    if (signal.aborted) { reject(new Error('aborted')); return }
    signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
    p.then(resolve, reject)
  })

/**
 * One request with a hard deadline. Resolves the Response, or null on a
 * network error / timeout (and records the outage). Never rejects.
 */
const request = async (path: string, init: RequestInit, timeoutMs: number): Promise<Response | null> => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${ENDPOINT}${path}`, { ...init, signal: controller.signal })
    if (res.status >= 500) noteOutage()
    else noteHealthy()
    return res
  } catch (err) {
    noteOutage()
    debug('request failed', path, err)
    return null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * POST a JSON body as `text/plain` — a CORS-SIMPLE request, so the browser
 * sends it without an OPTIONS preflight: half the round trips, and half the
 * Worker requests against the free tier's 100 k/day. The Worker parses the
 * body as JSON whatever its content type, and enforces its origin allowlist
 * server-side for exactly this reason. `keepalive` lets a report fired as the
 * tab closes still land.
 */
const post = (path: string, body: Record<string, unknown>): Promise<Response | null> =>
  request(path, {
    method: 'POST',
    headers: { 'content-type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify(body),
    keepalive: true
  }, WRITE_TIMEOUT_MS)

// ─── 1. Opponents ───────────────────────────────────────────────────────────

/**
 * THE provider. Resolves an opponent or null — within SAMPLE_TIMEOUT_MS,
 * identity lookup included — and never rejects.
 */
export const sampleGhost: GhostProvider = async (q: GhostQuery): Promise<OpponentInfo | null> => {
  if (!LIVE || !isGhostRound(q.round) || !serviceUp()) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), SAMPLE_TIMEOUT_MS)
  try {
    const me = await untilAborted(identity(), controller.signal)
    const params = new URLSearchParams({
      round: String(q.round),
      bracket: String(trophyBracket(q.trophies)),
      exclude: me.id
    })
    // No headers at all: a GET with none is CORS-simple — no preflight.
    const res = await fetch(`${ENDPOINT}/ghosts/sample?${params.toString()}`, { signal: controller.signal })
    if (res.status >= 500) noteOutage()
    if (!res.ok) return null
    noteHealthy()
    // A rejected shape is "no ghost": a captive portal's 200 login page parses
    // (or throws) — either way it is not an army.
    const data = await untilAborted(res.json() as Promise<unknown>, controller.signal)
    const ghost = data && typeof data === 'object' ? (data as { ghost?: unknown }).ghost : null
    return ghost ? mapGhostRow(ghost) : null
  } catch (err) {
    // Timeout, offline, CORS, junk. The bot steps in; nobody is told.
    if (controller.signal.aborted || err instanceof TypeError) noteOutage()
    debug('sample failed', err)
    return null
  } finally {
    clearTimeout(timer)
  }
}

// ─── Posted / reported bookkeeping (LEGION_GHOST_POSTED_KEY) ────────────────

interface GhostMark { runId: string; posted: number; reported: number }

const readMark = (): GhostMark => {
  const raw = getState<unknown>(LEGION_GHOST_POSTED_KEY, null)
  if (raw && typeof raw === 'object') {
    const m = raw as Partial<GhostMark>
    if (typeof m.runId === 'string') {
      return { runId: m.runId, posted: Number(m.posted) || 0, reported: Number(m.reported) || 0 }
    }
  }
  return { runId: '', posted: 0, reported: 0 }
}

/** Claim `round` for `field` in `runId`. False when it was already claimed — a
 *  reload that re-emits the event, or a replayed battle, never double-sends. */
const claim = (runId: string, field: 'posted' | 'reported', round: number): boolean => {
  const mark = readMark()
  const same = mark.runId === runId
  if (same && mark[field] >= round) return false
  const next: GhostMark = same ? { ...mark, [field]: round } : { runId, posted: 0, reported: 0, [field]: round }
  setState(LEGION_GHOST_POSTED_KEY, next)
  return true
}

// ─── 2. Posting the player's line ───────────────────────────────────────────

const postLine = async (round: number): Promise<void> => {
  try {
    if (!serviceUp()) return
    const { run, profile, battleInit } = useLegionRun()
    const r = run.value
    if (!r || r.round !== round) return
    // The side that is actually fighting (`battleInit.player`); the run's line
    // is the same thing one step earlier, for a `fight` emitted before the
    // battle init exists.
    const line = sideToWireLine(battleInit.value?.player ?? {
      units: r.line.map((u) => (u ? { kind: 'fighter' as const, family: u.family, rank: u.rank } : null)),
      relics: r.relics
    })
    if (!line) return
    // Mark BEFORE sending: a lost line is harmless, a doubled one is a wasted
    // write on the free tier. Fire-and-forget either way.
    if (!claim(r.runId, 'posted', round)) return

    const me = await identity()
    const relics = line.relics.filter((x, i, a) => a.indexOf(x) === i)
    const body: Record<string, unknown> = {
      id: me.id,
      name: me.name,
      round,
      trophies: Math.max(0, Math.floor(Number(profile.value?.trophies) || 0)),
      wins: r.wins,
      lives: r.lives,
      units: line.units,
      relics
    }
    if (SECRET) {
      body.sig = await sign(ghostPostMessage({
        id: me.id, round, trophies: body.trophies as number, wins: r.wins, lives: r.lives, units: line.units, relics
      }))
    }
    const res = await post('/ghosts', body)
    debug('posted line', round, res?.status)
  } catch (err) {
    debug('post failed', err)
  }
}

// ─── 3. Reporting a ghost battle ────────────────────────────────────────────

interface ResultSnapshot {
  runId: string
  ghost: string
  outcome: BattleOutcome
  seed: number
  round: number
  player: BattleSideSpec
  enemy: BattleSideSpec
  inputs: BattleInput[]
}

const reportResult = async (s: ResultSnapshot): Promise<void> => {
  try {
    const player = sideToWireLine(s.player)
    if (!player || !serviceUp()) return
    if (!claim(s.runId, 'reported', s.round)) return
    const me = await identity()
    const body: Record<string, unknown> = {
      id: me.id,
      ghost: s.ghost,
      outcome: s.outcome,
      seed: s.seed,
      round: s.round,
      player: s.player,
      enemy: s.enemy,
      inputs: s.inputs
    }
    if (SECRET) {
      body.sig = await sign(ghostResultMessage({
        id: me.id, ghost: s.ghost, outcome: s.outcome, seed: s.seed, round: s.round, player
      }))
    }
    const res = await post('/ghosts/result', body)
    debug('reported result', s.round, res?.status)
  } catch (err) {
    debug('report failed', err)
  }
}

/** Capture the battle SYNCHRONOUSLY at `battleEnd` (the run is in battle/recap
 *  and `battleInit` is live), then send it off the event's path. */
const snapshotBattle = (round: number, outcome: BattleOutcome): ResultSnapshot | null => {
  const { run, battleInit } = useLegionRun()
  const r = run.value
  const init: BattleInit | null = battleInit.value
  const opp = r?.opponent
  if (!r || !init || !opp || opp.source !== 'ghost' || typeof opp.ghostId !== 'string') return null
  if (init.round !== round) return null
  // Plain copies: the run state is reactive and mutated in place later.
  const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T
  return {
    runId: r.runId,
    ghost: opp.ghostId,
    outcome,
    seed: init.seed,
    round: init.round,
    player: copy(init.player),
    enemy: copy(init.enemy),
    inputs: copy(r.battleInputs ?? [])
  }
}

// ─── Install ────────────────────────────────────────────────────────────────

const onEvent = (e: LegionEvent): void => {
  try {
    if (e.type === 'fight') {
      if (!isGhostRound(e.round)) return
      // Next macrotask: off the FIGHT tap's path, and after `fight()` has put
      // the battle init in place.
      setTimeout(() => { void postLine(e.round) }, 0)
    } else if (e.type === 'battleEnd') {
      if (e.boss || !isGhostRound(e.round)) return
      const snap = snapshotBattle(e.round, e.outcome)
      if (snap) void reportResult(snap)
    }
  } catch (err) {
    debug('event handler failed', err)
  }
}

let installed = false

/**
 * Register the ghost provider and start posting lines / reporting results.
 * Idempotent. A no-op on zero-request builds and whenever VITE_GHOST_URL is
 * unset — then no provider is installed and every opponent is a bot.
 */
export const installGhostService = (): void => {
  if (installed || !LIVE) return
  installed = true
  try {
    setGhostProvider(sampleGhost)
    onLegionEvent(onEvent)
  } catch (err) {
    debug('install failed', err)
  }
}

// ─── Garrison ───────────────────────────────────────────────────────────────

let garrisonInFlight: Promise<{ defended: number; won: number } | null> | null = null

/**
 * Live Garrison tally since the last claim — how many times this player's
 * posted lines were fought, and how many of those fights they won — or null
 * when the ghost service is unavailable on this build / offline / refusing
 * (the caller then simulates the defences locally).
 *
 * THE CLAIM IS DESTRUCTIVE: the Worker clears the tally as it answers. So a
 * second concurrent call shares the first one's request instead of racing it
 * to a zero.
 */
export const fetchGarrisonTally = (): Promise<{ defended: number; won: number } | null> => {
  if (!LIVE) return Promise.resolve(null)
  garrisonInFlight ??= (async () => {
    try {
      const me = await identity()
      const params = new URLSearchParams({ player: me.id })
      if (SECRET) params.set('sig', await sign(ghostGarrisonMessage(me.id)))
      const res = await request(`/garrison?${params.toString()}`, {}, WRITE_TIMEOUT_MS)
      if (!res || !res.ok) return null
      const data = (await res.json()) as { defended?: unknown; won?: unknown } | null
      const defended = Number(data?.defended)
      const won = Number(data?.won)
      if (!Number.isInteger(defended) || !Number.isInteger(won) || defended < 0 || won < 0) return null
      return { defended, won: Math.min(won, defended) }
    } catch (err) {
      debug('garrison failed', err)
      return null
    } finally {
      garrisonInFlight = null
    }
  })()
  return garrisonInFlight
}
