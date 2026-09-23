/**
 * ─── Merge Legions ghost service ────────────────────────────────────────────
 *
 * Async PvP over the same Worker + D1 database as the leaderboard (one deploy).
 * After every FIGHT the client posts the line it fought with; later players at
 * the same (round, trophy bracket) are handed one of those lines as their
 * opponent, and when they report the outcome the line's owner earns a Garrison
 * tally ("your Legion defended 23 times and won 16").
 *
 *   POST /ghosts          one line: round, trophies, wins, lives, ≤5 units,
 *                         ≤3 relics, name, player id (HMAC-signed, per-id
 *                         cooldown, origin allowlist)
 *   GET  /ghosts/sample   ?round=&bracket=&exclude= → a random recent line from
 *                         that bucket, widening to neighbouring brackets/rounds
 *                         when it is sparse; never the requester's own
 *   POST /ghosts/result   the opponent reports fighting a ghost; the battle is
 *                         RE-SIMULATED here and the owner is credited with the
 *                         SERVER's outcome, not the reported one
 *   GET  /garrison        ?player=&sig= → defended / won since the last claim,
 *                         then the tally is cleared (claimed)
 *
 * ── The free tier is the design constraint ──
 *
 * Cloudflare's free plan: 100 k Worker requests/day, 5 M D1 rows read/day,
 * 100 k D1 rows WRITTEN/day — and the leaderboard shares all three. Writes are
 * the tight one, and D1 counts every index entry a write touches as a row, and
 * every DELETE as a write. So the pool is a RING BUFFER, not a log:
 *
 *   • each (round, bracket) bucket holds at most GHOST_SLOTS_PER_BUCKET lines;
 *   • a post overwrites the poster's own slot in that bucket if they have one,
 *     else fills an empty slot, else recycles the OLDEST slot;
 *   • recycling is an UPDATE of non-indexed columns — ONE row written, no index
 *     churn, and no DELETE later: the table can never outgrow
 *     buckets × slots, so there is nothing to prune.
 *
 * Per-request cost (rows read / rows written):
 *
 *   POST /ghosts         ≤ 20 / 1   (2 while a bucket is still filling: row + index)
 *   GET  /ghosts/sample  ≤ 20 per bucket tried; a healthy bucket answers in one
 *                        (≤ 20 / 0), a sparse pool widens to at most 13 buckets
 *                        (≤ 260 / 0) — rows that do not exist cost nothing
 *   POST /ghosts/result  1 / 1      (2 on an owner's first unclaimed tally: row + age index)
 *   GET  /garrison       1 / 1      (0 / 0 when there is nothing to claim)
 *
 * A run fights ~8 ghost rounds → ~8 posts + ~8 samples + ~8 reports ≈ 16 rows
 * written and ~25 requests per run. See SETUP.md "Ghost service" for the
 * resulting runs/day ceiling.
 *
 * ── Trust ──
 *
 * Every field is re-validated against the game's own contract modules
 * (`ghostWire.ts`). A player id is NEVER returned by any route — a public id
 * is a public write key. The HMAC secret ships in a public bundle, so it raises
 * the bar rather than closing the door; the caps below are what bound the
 * damage (one slot per player per bucket, a capped unclaimed tally, the
 * server-side re-simulation).
 */
import { trophyBracket } from '@/game/legion/leagues'
import type { BattleInit } from '@/game/legion/battle'
import type { BattleInput, BattleOutcome } from '@/game/legion/types'
import {
  cleanName, hmac, json, originAllowed, safeEqual, validId, type Env
} from './shared'
import {
  MAX_GHOST_ROUND, MAX_TROPHIES, formatGhostId, garrisonSigMessage, lineCode, lineKey,
  parseGhostPost, parseLineCode, parseResultReport, postSigMessage, resultSigMessage, storedLine
} from './ghostWire'

// ─── Tunables ───────────────────────────────────────────────────────────────

/** Lines kept per (round, bracket) bucket. The sample reads at most this many
 *  rows per bucket; a slot lives for this many posts into its bucket, which is
 *  what bounds a ghost id's lifetime (see `POST /ghosts/result` → 410). */
export const GHOST_SLOTS_PER_BUCKET = 20
/** A line older than this is never served (it is recycled by the next post). */
export const GHOST_MAX_AGE_MS = 14 * 86_400_000
/** How far the sampler widens: |Δround| + |Δbracket| ≤ this. 2 = 13 buckets. */
export const GHOST_MAX_RING = 2
/** Per-id cooldowns, per Worker isolate. The client posts once per fight
 *  (fights are ≥ 15 s apart) and reports once per ghost battle. */
export const POST_COOLDOWN_MS = 2_000
export const RESULT_COOLDOWN_MS = 2_000
/** An unclaimed Garrison tally never grows past this — the cap on what a
 *  forged or farmed report can ever be worth. */
export const GARRISON_CAP = 999
/** Unclaimed tallies of players who never came back are dropped after this. */
export const GARRISON_RETENTION_MS = 90 * 86_400_000
/** How often a claim also sweeps a batch of abandoned tallies (via the age
 *  index, so a sweep reads at most GARRISON_PRUNE_BATCH rows). */
export const GARRISON_PRUNE_CHANCE = 1 / 128
export const GARRISON_PRUNE_BATCH = 200
/** Ghost bodies are ~300 bytes; anything much bigger is not from the game. */
const MAX_BODY_BYTES = 4096
/** Brackets are 25 trophies wide. */
const MAX_BRACKET = Math.ceil(MAX_TROPHIES / 25)

// ─── SQL (exported so the suite can EXPLAIN every one of them) ─────────────

export const SQL_BUCKET_SLOTS =
  'SELECT id, player_id, created_at FROM ghosts WHERE round = ? AND bracket = ?'
export const SQL_INSERT_GHOST =
  'INSERT INTO ghosts (round, bracket, player_id, ver, name, trophies, wins, lives, line, created_at) ' +
  'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
export const SQL_RECYCLE_GHOST =
  'UPDATE ghosts SET player_id = ?, ver = ?, name = ?, trophies = ?, wins = ?, lives = ?, line = ?, created_at = ? ' +
  'WHERE id = ?'
export const SQL_GHOST_BY_ID = 'SELECT player_id, ver, line FROM ghosts WHERE id = ?'
/** One statement per ring; each `(round = ? AND bracket = ?)` term is an
 *  index seek (SQLite's multi-index OR), so a ring reads only its buckets. */
export const sqlSampleRing = (buckets: number): string =>
  'SELECT id, ver, name, round, trophies, wins, lives, line, created_at FROM ghosts ' +
  'WHERE created_at >= ? AND player_id != ? AND (' +
  Array.from({ length: buckets }, () => '(round = ? AND bracket = ?)').join(' OR ') +
  ')'
export const SQL_GARRISON_CREDIT =
  'INSERT INTO ghost_garrison (player_id, defended, won, created_at) VALUES (?, 1, ?, ?) ' +
  'ON CONFLICT(player_id) DO UPDATE SET ' +
  `defended = MIN(ghost_garrison.defended + 1, ${GARRISON_CAP}), ` +
  `won = MIN(ghost_garrison.won + excluded.won, ${GARRISON_CAP})`
export const SQL_GARRISON_CLAIM =
  'DELETE FROM ghost_garrison WHERE player_id = ? RETURNING defended, won, created_at'
export const SQL_GARRISON_PRUNE =
  'DELETE FROM ghost_garrison WHERE player_id IN (' +
  `SELECT player_id FROM ghost_garrison WHERE created_at < ? ORDER BY created_at LIMIT ${GARRISON_PRUNE_BATCH})`

// ─── Dependencies (injected so the suite can drive time, dice and the sim) ─

export interface GhostDeps {
  /**
   * Re-simulate a reported battle; resolves the PLAYER-side (= reporter-side)
   * outcome. Null when this build has no sim — the reported outcome is then
   * trusted, within the caps.
   */
  simulate: ((init: BattleInit, inputs: BattleInput[]) => Promise<BattleOutcome>) | null
  now?: () => number
  /** Uniform [0, 1). Not game logic — `Math.random` is fine here. */
  random?: () => number
}

// ─── Per-isolate cooldown ───────────────────────────────────────────────────
//
// Deliberately NOT a D1 row: a DB-backed cooldown is one more written row per
// post, and writes are the resource that runs out. A hot loop from one client
// lands on one colo's isolate, which is what this catches; what it cannot catch
// (a spray across colos) is bounded by the one-slot-per-player-per-bucket rule
// and the capped tally, which ARE in the database.

const lastSeen = new Map<string, number>()
const COOLDOWN_MAP_MAX = 5_000

const coolingDown = (key: string, now: number, gapMs: number): boolean => {
  const at = lastSeen.get(key)
  if (at !== undefined && now - at < gapMs) return true
  if (lastSeen.size >= COOLDOWN_MAP_MAX) lastSeen.clear()
  lastSeen.set(key, now)
  return false
}

/** Test-only. */
export const __resetGhostCooldowns = (): void => { lastSeen.clear() }

// ─── Helpers ────────────────────────────────────────────────────────────────

const secretFor = (env: Env): string => env.GHOST_SECRET || env.SCORE_SECRET || ''

/** True when the request is signed correctly — or when no secret is set, so
 *  the two sides can be rolled out in either order (same rule as /score). */
const signatureOk = async (env: Env, message: string, sig: unknown): Promise<boolean> => {
  const secret = secretFor(env)
  if (!secret) return true
  if (typeof sig !== 'string') return false
  return safeEqual(sig, await hmac(secret, message))
}

const readBody = async (request: Request): Promise<Record<string, unknown> | null> => {
  try {
    const text = await request.text()
    if (text.length > MAX_BODY_BYTES) return null
    const body = JSON.parse(text) as unknown
    return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : null
  } catch {
    return null
  }
}

const intParam = (url: URL, key: string, min: number, max: number): number | null => {
  const raw = url.searchParams.get(key)
  if (raw === null || !/^\d{1,9}$/.test(raw)) return null
  const n = Number(raw)
  return n >= min && n <= max ? n : null
}

const randomVer = (random: () => number): number => 1 + Math.floor(random() * 0x7ffffffe)

/**
 * The buckets tried, nearest first: ring d holds every (round, bracket) with
 * |Δround| + |Δbracket| = d. Ring 0 is the exact bucket; ring 1 the four
 * neighbours; ring 2 the next eight. Brackets below 0 and rounds below 1 do
 * not exist and are skipped.
 */
export const sampleRings = (round: number, bracket: number, maxRing = GHOST_MAX_RING): [number, number][][] => {
  const rings: [number, number][][] = []
  for (let d = 0; d <= maxRing; d++) {
    const ring: [number, number][] = []
    for (let dr = -d; dr <= d; dr++) {
      const db = d - Math.abs(dr)
      for (const b of db === 0 ? [bracket] : [bracket - db, bracket + db]) {
        const r = round + dr
        if (r >= 1 && r <= MAX_GHOST_ROUND && b >= 0 && b <= MAX_BRACKET) ring.push([r, b])
      }
    }
    if (ring.length) rings.push(ring)
  }
  return rings
}

interface SampleRow {
  id: number
  ver: number
  name: string
  round: number
  trophies: number
  wins: number
  lives: number
  line: string
  created_at: number
}

// ─── Routes ─────────────────────────────────────────────────────────────────

/**
 * Handle a ghost route, or return null when the path is not one (the caller
 * falls through to the leaderboard routes / 404). Never throws: a refusing
 * database is a 503 JSON body, which the client reads as "no ghost".
 */
export const handleGhostRoute = async (
  request: Request, env: Env, url: URL, cors: Record<string, string>, deps: GhostDeps
): Promise<Response | null> => {
  const path = url.pathname
  const isGhostPath = path === '/ghosts' || path === '/ghosts/sample' || path === '/ghosts/result' || path === '/garrison'
  if (!isGhostPath) return null

  // Ghost writes are sent as `text/plain` (a CORS-simple request, no preflight
  // round trip), which means the browser does NOT ask before sending them — so
  // the allowlist has to be enforced HERE, before anything is read or written,
  // not just reflected in a header.
  if (!originAllowed(env, request.headers.get('origin'))) {
    return json({ error: 'origin' }, 403, cors)
  }

  const now = (deps.now ?? Date.now)()
  const random = deps.random ?? Math.random
  const noStore = { ...cors, 'cache-control': 'no-store' }

  try {
    // ── POST /ghosts ──
    if (request.method === 'POST' && path === '/ghosts') {
      const body = await readBody(request)
      if (!body) return json({ error: 'bad json' }, 400, noStore)
      if (!validId(body.id)) return json({ error: 'bad id' }, 400, noStore)
      const post = parseGhostPost(body)
      if (typeof post === 'string') return json({ error: post }, 422, noStore)
      if (!(await signatureOk(env, postSigMessage(post), post.sig))) {
        return json({ error: 'bad signature' }, 401, noStore)
      }
      if (coolingDown(`post:${post.id}`, now, POST_COOLDOWN_MS)) {
        return json({ error: 'too fast' }, 429, noStore)
      }

      const bracket = trophyBracket(post.trophies)
      const name = cleanName(post.name)
      const code = lineCode(storedLine(post.line))
      const ver = randomVer(random)

      const { results } = await env.DB.prepare(SQL_BUCKET_SLOTS)
        .bind(post.round, bracket)
        .all<{ id: number; player_id: string; created_at: number }>()
      const slots = results ?? []

      // One slot per player per bucket: a second run through the same bucket
      // replaces the player's older line instead of stacking a second one, so
      // nobody can fill a sparse bucket with themselves.
      const own = slots.find((s) => s.player_id === post.id)
      let target: number | null = own ? own.id : null
      let slot: 'own' | 'new' | 'recycled' = 'own'
      if (target === null && slots.length >= GHOST_SLOTS_PER_BUCKET) {
        let oldest = slots[0]!
        for (const s of slots) {
          if (s.created_at < oldest.created_at || (s.created_at === oldest.created_at && s.id < oldest.id)) oldest = s
        }
        target = oldest.id
        slot = 'recycled'
      }

      let rowId: number
      if (target !== null) {
        await env.DB.prepare(SQL_RECYCLE_GHOST)
          .bind(post.id, ver, name, post.trophies, post.wins, post.lives, code, now, target)
          .run()
        rowId = target
      } else {
        const res = await env.DB.prepare(SQL_INSERT_GHOST)
          .bind(post.round, bracket, post.id, ver, name, post.trophies, post.wins, post.lives, code, now)
          .run()
        rowId = Number(res.meta?.last_row_id ?? 0)
        slot = 'new'
      }
      return json({ ok: true, ghost: formatGhostId(rowId, ver), slot }, 200, noStore)
    }

    // ── GET /ghosts/sample ──
    if (request.method === 'GET' && path === '/ghosts/sample') {
      const round = intParam(url, 'round', 1, MAX_GHOST_ROUND)
      const bracket = intParam(url, 'bracket', 0, MAX_BRACKET)
      if (round === null || bracket === null) return json({ error: 'bad query' }, 400, noStore)
      const excludeRaw = url.searchParams.get('exclude')
      if (excludeRaw !== null && excludeRaw !== '' && !validId(excludeRaw)) {
        return json({ error: 'bad exclude' }, 400, noStore)
      }
      // `''` never matches a stored id (ids are ≥ 8 chars), which keeps the
      // statement's shape — and its query plan — the same with or without it.
      const exclude = excludeRaw ?? ''
      const freshSince = now - GHOST_MAX_AGE_MS

      for (const ring of sampleRings(round, bracket)) {
        const binds: (number | string)[] = [freshSince, exclude]
        for (const [r, b] of ring) binds.push(r, b)
        const { results } = await env.DB.prepare(sqlSampleRing(ring.length)).bind(...binds).all<SampleRow>()
        const rows = results ?? []
        // Uniform over the ring. Re-validated on the way out: a row we cannot
        // decode is skipped, never served as a broken army.
        const order = rows.map((row, i) => ({ row, key: random(), i })).sort((a, b) => a.key - b.key || a.i - b.i)
        for (const { row } of order) {
          const line = parseLineCode(row.line)
          if (!line) continue
          return json({
            ghost: {
              id: formatGhostId(row.id, row.ver),
              name: cleanName(row.name),
              round: row.round,
              trophies: row.trophies,
              wins: row.wins,
              lives: row.lives,
              units: line.units,
              relics: line.relics
            }
          }, 200, noStore)
        }
      }
      return json({ ghost: null }, 200, noStore)
    }

    // ── POST /ghosts/result ──
    if (request.method === 'POST' && path === '/ghosts/result') {
      const body = await readBody(request)
      if (!body) return json({ error: 'bad json' }, 400, noStore)
      if (!validId(body.id)) return json({ error: 'bad id' }, 400, noStore)
      const report = parseResultReport(body)
      if (typeof report === 'string') return json({ error: report }, 422, noStore)
      if (!(await signatureOk(env, resultSigMessage(report), report.sig))) {
        return json({ error: 'bad signature' }, 401, noStore)
      }
      if (coolingDown(`result:${report.id}`, now, RESULT_COOLDOWN_MS)) {
        return json({ error: 'too fast' }, 429, noStore)
      }

      const row = await env.DB.prepare(SQL_GHOST_BY_ID)
        .bind(report.ghost.rowId)
        .first<{ player_id: string; ver: number; line: string }>()
      // The slot was recycled since it was served (or never existed): its
      // current owner did not fight this battle, so nobody is credited.
      if (!row || row.ver !== report.ghost.ver) return json({ error: 'gone' }, 410, noStore)
      if (row.player_id === report.id) return json({ error: 'own ghost' }, 403, noStore)
      const stored = parseLineCode(row.line)
      if (!stored || lineKey(stored) !== lineKey(report.enemy)) {
        return json({ error: 'line mismatch' }, 409, noStore)
      }

      // THE SERVER'S OUTCOME, NOT THE REPORTED ONE. The sim is deterministic,
      // so re-running the sides the client fought with (the enemy side checked
      // against the stored line above) reproduces the battle; crediting the
      // re-simulated outcome means a forged outcome is simply ignored, and an
      // honest client whose engine drifted on a transcendental never gets a
      // report refused — it just gets the server's answer.
      let outcome: BattleOutcome = report.outcome
      let verified = false
      let simFailed = false
      if (deps.simulate && env.GHOST_RESIM !== 'off') {
        try {
          outcome = await deps.simulate(
            { seed: report.seed, round: report.round, player: report.playerSide, enemy: report.enemySide },
            report.inputs
          )
          verified = true
        } catch (err) {
          // A sim that throws on validated input is a sim bug, not a cheat —
          // but it is also an unverifiable report, so the owner is credited
          // with the defence and NOT with a win.
          simFailed = true
          console.error('[ghosts] re-simulation failed', err)
        }
      }
      // The reporter's LOSS is the ghost's win.
      const ghostWon = !simFailed && outcome === 'loss' ? 1 : 0
      await env.DB.prepare(SQL_GARRISON_CREDIT).bind(row.player_id, ghostWon, now).run()
      return json({
        ok: true,
        outcome,
        verified,
        agreed: verified ? outcome === report.outcome : null
      }, 200, noStore)
    }

    // ── GET /garrison ──
    if (request.method === 'GET' && path === '/garrison') {
      const player = url.searchParams.get('player')
      if (!validId(player)) return json({ error: 'bad id' }, 400, noStore)
      // A GET that CLEARS state: signed like a write, never cached anywhere.
      if (!(await signatureOk(env, garrisonSigMessage(player), url.searchParams.get('sig')))) {
        return json({ error: 'bad signature' }, 401, noStore)
      }
      const claimed = await env.DB.prepare(SQL_GARRISON_CLAIM)
        .bind(player)
        .first<{ defended: number; won: number; created_at: number }>()
      if (random() < GARRISON_PRUNE_CHANCE) {
        // Retention: tallies nobody came back for. Via the age index, bounded.
        try {
          await env.DB.prepare(SQL_GARRISON_PRUNE).bind(now - GARRISON_RETENTION_MS).run()
        } catch { /* housekeeping must never cost a claim */ }
      }
      return json({
        defended: claimed?.defended ?? 0,
        won: claimed?.won ?? 0,
        since: claimed?.created_at ?? null
      }, 200, noStore)
    }

    return json({ error: 'not found' }, 404, noStore)
  } catch {
    // The database refused (quota, outage). An unhandled throw would be error
    // 1101 with an HTML body; a 503 is the same outcome in the vocabulary the
    // client already handles — "no ghost this round", a seeded bot instead.
    return json({ error: 'unavailable' }, 503, noStore)
  }
}
