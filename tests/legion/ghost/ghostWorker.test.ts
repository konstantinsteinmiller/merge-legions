// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createD1, migrationSql, schemaSql, type FakeD1 } from './d1Sqlite'
import {
  GARRISON_CAP,
  GARRISON_RETENTION_MS,
  GHOST_MAX_AGE_MS,
  GHOST_SLOTS_PER_BUCKET,
  POST_COOLDOWN_MS,
  SQL_BUCKET_SLOTS,
  SQL_GARRISON_CLAIM,
  SQL_GARRISON_CREDIT,
  SQL_GARRISON_PRUNE,
  SQL_GHOST_BY_ID,
  SQL_RECYCLE_GHOST,
  __resetGhostCooldowns,
  handleGhostRoute,
  sampleRings,
  sqlSampleRing,
  type GhostDeps
} from '../../../worker/src/ghosts'
import { corsHeaders, hmac } from '../../../worker/src/shared'
import { postSigMessage, resultSigMessage, garrisonSigMessage, lineCode } from '../../../worker/src/ghostWire'
import { trophyBracket } from '@/game/legion/leagues'

/**
 * ─── The ghost routes, against a real SQLite ────────────────────────────────
 *
 * D1 is SQLite, so these run the Worker's actual statements against the actual
 * migration (`worker/migrations/0001_ghosts.sql`) on Node's built-in engine —
 * what is tested is the SQL itself, not a mock's idea of it. Time, dice and the
 * battle sim are injected; the REAL sim is exercised in `ghostResim.test.ts`.
 */

const BASE = 'https://ghosts.example.test'
const OWNER = 'player-owner-01'
const RIVAL = 'player-rival-02'

let d1: FakeD1
let clock: number
let dice: number

/** A deterministic, well-spread [0,1) sequence (golden-ratio steps). */
const nextDie = (): number => {
  dice = (dice + 0.6180339887498949) % 1
  return dice
}

const baseDeps = (over: Partial<GhostDeps> = {}): GhostDeps => ({
  simulate: null,
  now: () => clock,
  random: nextDie,
  ...over
})

interface CallOpts {
  body?: unknown
  origin?: string | null
  env?: Record<string, string>
  deps?: GhostDeps
  /** ms the clock moves BEFORE the call (default 5 s — clear of every cooldown). */
  advance?: number
}

const call = async (method: string, path: string, o: CallOpts = {}) => {
  clock += o.advance ?? 5_000
  const url = new URL(path, BASE)
  const headers: Record<string, string> = { 'content-type': 'text/plain;charset=UTF-8' }
  if (o.origin !== undefined && o.origin !== null) headers.origin = o.origin
  const req = new Request(url, {
    method,
    headers,
    ...(o.body === undefined ? {} : { body: typeof o.body === 'string' ? o.body : JSON.stringify(o.body) })
  })
  const env = { DB: d1.db, ALLOWED_ORIGINS: '', ...o.env } as never
  const res = await handleGhostRoute(req, env, url, corsHeaders(env, o.origin ?? null), o.deps ?? baseDeps())
  if (!res) return { status: 0, body: null as unknown as Record<string, any>, headers: new Headers() }
  return { status: res.status, body: (await res.json()) as Record<string, any>, headers: res.headers }
}

const lineBody = (over: Record<string, unknown> = {}) => ({
  id: OWNER,
  name: 'Alice',
  round: 7,
  trophies: 40,
  wins: 3,
  lives: 4,
  units: [{ family: 'ember', rank: 3 }, { family: 'frost', rank: 1 }, null, null, null],
  relics: ['meteor'],
  ...over
})

const ghostRows = () => d1.raw.prepare('SELECT * FROM ghosts ORDER BY id').all() as Record<string, any>[]
const garrisonRow = (id: string) =>
  d1.raw.prepare('SELECT * FROM ghost_garrison WHERE player_id = ?').get(id) as Record<string, any> | undefined

/** The side a CLIENT fought: `opponents.sanitizeGhost` output (power 1). */
const enemySideOf = (ghost: { units: unknown[]; relics: unknown[] }) => ({
  units: ghost.units.map((u: any) => (u ? { kind: 'fighter', family: u.family, rank: u.rank } : null)),
  relics: ghost.relics,
  power: 1
})
const RIVAL_SIDE = {
  units: [{ kind: 'fighter', family: 'stone', rank: 2 }, null, { kind: 'fighter', family: 'sky', rank: 2 }, null, null],
  relics: ['warcry']
}

const resultBody = (ghostId: string, ghost: { units: unknown[]; relics: unknown[] }, over: Record<string, unknown> = {}) => ({
  id: RIVAL,
  ghost: ghostId,
  outcome: 'loss',
  seed: 123456789,
  round: 7,
  player: RIVAL_SIDE,
  enemy: enemySideOf(ghost),
  inputs: [],
  ...over
})

/** Owner posts, rival samples it: the ghost as a client would have received it. */
const postAndSample = async () => {
  const posted = await call('POST', '/ghosts', { body: lineBody() })
  expect(posted.status).toBe(200)
  const sampled = await call('GET', `/ghosts/sample?round=7&bracket=1&exclude=${RIVAL}`)
  expect(sampled.body.ghost).toBeTruthy()
  return sampled.body.ghost as { id: string; units: unknown[]; relics: unknown[] }
}

beforeEach(() => {
  d1 = createD1()
  clock = 1_800_000_000_000
  dice = 0.1
  __resetGhostCooldowns()
})

// ─── Schema ─────────────────────────────────────────────────────────────────

describe('schema', () => {
  it('schema.sql carries the same ghost tables as the migration, and both apply over each other', () => {
    const norm = (sql: string) =>
      sql.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ')
        .split(';').map((s) => s.trim()).filter((s) => /ghost/i.test(s))
    expect(norm(schemaSql())).toEqual(norm(migrationSql()))
    // A fresh `db:init` followed by `migrations apply` (and vice versa) is harmless.
    const a = createD1(schemaSql() + migrationSql())
    const b = createD1(migrationSql() + schemaSql())
    for (const db of [a, b]) {
      const tables = (db.raw.prepare("SELECT name FROM sqlite_master WHERE type IN ('table','index') ORDER BY name").all() as { name: string }[])
        .map((r) => r.name)
      expect(tables).toEqual(expect.arrayContaining(['ghosts', 'idx_ghosts_bucket', 'ghost_garrison', 'idx_garrison_age']))
    }
  })

  it('every statement is an index seek — the free tier bills rows READ, and a scan is a bill', () => {
    const noScan = (plan: string[]) => {
      expect(plan.join(' | ')).not.toMatch(/\bSCAN (ghosts|ghost_garrison)\b/)
      return plan.join(' | ')
    }
    expect(noScan(d1.plan(SQL_BUCKET_SLOTS, 7, 1))).toMatch(/idx_ghosts_bucket/)
    expect(noScan(d1.plan(SQL_GHOST_BY_ID, 1))).toMatch(/INTEGER PRIMARY KEY/)
    expect(noScan(d1.plan(SQL_RECYCLE_GHOST, 'p', 1, 'n', 1, 1, 1, 'l', 1, 1))).toMatch(/INTEGER PRIMARY KEY/)
    // The multi-bucket sample: each OR term is its own seek on the bucket index.
    for (const n of [1, 4, 8]) {
      const binds: unknown[] = [0, '']
      for (let i = 0; i < n; i++) binds.push(7 + i, 1)
      const plan = noScan(d1.plan(sqlSampleRing(n), ...binds))
      expect(plan).toMatch(/idx_ghosts_bucket/)
    }
    expect(noScan(d1.plan(SQL_GARRISON_CLAIM, OWNER))).toMatch(/PRIMARY KEY|sqlite_autoindex/)
    expect(noScan(d1.plan(SQL_GARRISON_PRUNE, 0))).toMatch(/idx_garrison_age/)
    // The credit upsert is a PK write, no read of anything else.
    expect(() => d1.plan(SQL_GARRISON_CREDIT, OWNER, 1, 0)).not.toThrow()
  })
})

// ─── POST /ghosts ───────────────────────────────────────────────────────────

describe('POST /ghosts — validation', () => {
  it('stores a valid line in its (round, bracket) bucket, bracket computed server-side', async () => {
    const res = await call('POST', '/ghosts', { body: lineBody() })
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ ok: true, slot: 'new' })
    expect(res.body.ghost).toMatch(/^\d+\.\d+$/)
    const [row] = ghostRows()
    expect(row).toMatchObject({
      round: 7, bracket: trophyBracket(40), player_id: OWNER, name: 'Alice',
      trophies: 40, wins: 3, lives: 4, line: 'ember3,frost1,-,-,-|meteor', created_at: clock
    })
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it.each([
    ['bad json', '{nope', 400],
    ['array body', '[1,2]', 400],
    ['missing id', { ...lineBody(), id: undefined }, 400],
    ['short id', lineBody({ id: 'abc' }), 400],
    ['id with a space', lineBody({ id: 'player one 01' }), 400],
    ['round 0', lineBody({ round: 0 }), 422],
    ['round 100', lineBody({ round: 100 }), 422],
    ['fractional round', lineBody({ round: 7.5 }), 422],
    ['string round', lineBody({ round: '7' }), 422],
    ['negative trophies', lineBody({ trophies: -1 }), 422],
    ['absurd trophies', lineBody({ trophies: 1_000_001 }), 422],
    ['wins past the crown', lineBody({ wins: 11 }), 422],
    ['absurd lives', lineBody({ lives: 11 }), 422],
    ['unknown family', lineBody({ units: [{ family: 'plasma', rank: 1 }] }), 422],
    ['rank 0', lineBody({ units: [{ family: 'ember', rank: 0 }] }), 422],
    ['rank past the family', lineBody({ units: [{ family: 'ember', rank: 11 }] }), 422],
    ['fractional rank', lineBody({ units: [{ family: 'curio', rank: 2.5 }] }), 422],
    ['seven slots', lineBody({ units: Array.from({ length: 7 }, () => ({ family: 'sky', rank: 1 })) }), 422],
    ['no slots', lineBody({ units: [] }), 422],
    ['an empty line', lineBody({ units: [null, null, null, null, null] }), 422],
    ['a unit that is a string', lineBody({ units: ['ember3'] }), 422],
    ['four relics', lineBody({ relics: ['meteor', 'heal', 'warcry', 'legionCall'] }), 422],
    ['unknown relic', lineBody({ relics: ['nuke'] }), 422],
    ['the shop-only soul pact', lineBody({ relics: ['soulPact'] }), 422],
    ['a body past 4 KB', { ...lineBody(), pad: 'x'.repeat(5000) }, 400]
  ])('refuses %s', async (_label, body, status) => {
    const res = await call('POST', '/ghosts', { body })
    expect(res.status).toBe(status)
    expect(ghostRows()).toHaveLength(0)
  })

  it('accepts every family at its max rank and every battle relic', async () => {
    const res = await call('POST', '/ghosts', {
      body: lineBody({
        units: [{ family: 'void', rank: 8 }, { family: 'curio', rank: 8 }, { family: 'stone', rank: 7 }, { family: 'tide', rank: 6 }, { family: 'wild', rank: 6 }],
        relics: ['executionersMark', 'reviveGuard', 'shieldCrest']
      })
    })
    expect(res.status).toBe(200)
  })

  it('cleans the name (controls, bidi, length) and never stores an empty one', async () => {
    await call('POST', '/ghosts', { body: lineBody({ name: '‮Al\u0000ice the Magnificent Warlord' }) })
    await call('POST', '/ghosts', { body: lineBody({ id: RIVAL, name: undefined }) })
    const [a, b] = ghostRows()
    expect(a!.name).toBe('Alice the Magnif')
    expect(b!.name).toBe('Anon')
  })

  it('stores each relic once (the client drops duplicates from every ghost it fights)', async () => {
    const res = await call('POST', '/ghosts', { body: lineBody({ relics: ['heal', 'heal'] }) })
    expect(res.status).toBe(200)
    expect(ghostRows()[0]!.line).toBe('ember3,frost1,-,-,-|heal')
  })
})

describe('POST /ghosts — HMAC', () => {
  const SECRET = 'ghost-secret-for-tests'
  const signed = async (body: Record<string, any>, secret = SECRET) =>
    ({ ...body, sig: await hmac(secret, postSigMessage({ ...body, line: { units: body.units, relics: body.relics } } as never)) })

  it('with GHOST_SECRET set: unsigned 401, wrong key 401, correctly signed 200', async () => {
    const env = { GHOST_SECRET: SECRET }
    expect((await call('POST', '/ghosts', { body: lineBody(), env })).status).toBe(401)
    expect((await call('POST', '/ghosts', { body: await signed(lineBody(), 'wrong'), env })).status).toBe(401)
    expect((await call('POST', '/ghosts', { body: { ...(await signed(lineBody())), trophies: 41 }, env })).status).toBe(401)
    expect((await call('POST', '/ghosts', { body: await signed(lineBody()), env })).status).toBe(200)
  })

  it('falls back to the leaderboard SCORE_SECRET, and accepts unsigned writes when neither is set', async () => {
    expect((await call('POST', '/ghosts', { body: lineBody(), env: { SCORE_SECRET: SECRET } })).status).toBe(401)
    expect((await call('POST', '/ghosts', { body: await signed(lineBody()), env: { SCORE_SECRET: SECRET } })).status).toBe(200)
    // Rollout in either order: a signed request against a secret-less Worker is fine.
    expect((await call('POST', '/ghosts', { body: await signed(lineBody({ id: RIVAL })) })).status).toBe(200)
  })

  it('the signed message pins every stored field', () => {
    const msg = postSigMessage({
      id: OWNER, round: 7, trophies: 40, wins: 3, lives: 4,
      line: { units: [{ family: 'ember', rank: 3 }, null], relics: ['meteor'] }
    })
    expect(msg).toBe('ghost|player-owner-01|7|40|3|4|ember3,-|meteor')
  })
})

describe('POST /ghosts — cooldown and the ring-buffer pool', () => {
  it('refuses a second post from one id inside the cooldown, accepts it after', async () => {
    expect((await call('POST', '/ghosts', { body: lineBody() })).status).toBe(200)
    expect((await call('POST', '/ghosts', { body: lineBody({ round: 8 }), advance: POST_COOLDOWN_MS - 1 })).status).toBe(429)
    expect((await call('POST', '/ghosts', { body: lineBody({ round: 8 }), advance: POST_COOLDOWN_MS })).status).toBe(200)
  })

  it('keeps ONE line per player per bucket: a re-post overwrites it and re-rolls its version', async () => {
    const first = await call('POST', '/ghosts', { body: lineBody() })
    const second = await call('POST', '/ghosts', { body: lineBody({ units: [{ family: 'sky', rank: 2 }] }) })
    expect(second.body.slot).toBe('own')
    const rows = ghostRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]!.line).toBe('sky2|meteor')
    // Same row, new version: the first ghost id can no longer be reported.
    expect(second.body.ghost.split('.')[0]).toBe(first.body.ghost.split('.')[0])
    expect(second.body.ghost).not.toBe(first.body.ghost)
  })

  it('a bucket never outgrows its slots: the oldest line is recycled in place', async () => {
    for (let i = 0; i < GHOST_SLOTS_PER_BUCKET; i++) {
      const res = await call('POST', '/ghosts', { body: lineBody({ id: `player-fill-${String(i).padStart(3, '0')}` }) })
      expect(res.body.slot).toBe('new')
    }
    const oldest = ghostRows()[0]!
    const res = await call('POST', '/ghosts', { body: lineBody({ id: 'player-latecomer' }) })
    expect(res.body.slot).toBe('recycled')
    const rows = ghostRows()
    expect(rows).toHaveLength(GHOST_SLOTS_PER_BUCKET)
    expect(rows.find((r) => r.player_id === oldest.player_id)).toBeUndefined()
    expect(rows.find((r) => r.id === oldest.id)!.player_id).toBe('player-latecomer')
    // Recycling is an UPDATE (one written row, no index churn), never a DELETE.
    expect(d1.log.filter((q) => /^DELETE/i.test(q))).toHaveLength(0)
    // Another bucket is untouched by all of this.
    expect((await call('POST', '/ghosts', { body: lineBody({ id: 'player-latecomer', round: 8 }) })).body.slot).toBe('new')
  })
})

// ─── GET /ghosts/sample ─────────────────────────────────────────────────────

describe('GET /ghosts/sample', () => {
  it('serves a line from the exact bucket — and never a player id', async () => {
    await call('POST', '/ghosts', { body: lineBody() })
    const res = await call('GET', `/ghosts/sample?round=7&bracket=1&exclude=${RIVAL}`)
    expect(res.status).toBe(200)
    expect(res.body.ghost).toMatchObject({
      name: 'Alice', round: 7, trophies: 40, wins: 3, lives: 4,
      units: [{ family: 'ember', rank: 3 }, { family: 'frost', rank: 1 }, null, null, null],
      relics: ['meteor']
    })
    expect(res.body.ghost.id).toMatch(/^\d+\.\d+$/)
    expect(JSON.stringify(res.body)).not.toContain(OWNER)
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it("never serves the requester's own line", async () => {
    await call('POST', '/ghosts', { body: lineBody() })
    const res = await call('GET', `/ghosts/sample?round=7&bracket=1&exclude=${OWNER}`)
    expect(res.body.ghost).toBeNull()
  })

  it('prefers the exact bucket over its neighbours', async () => {
    await call('POST', '/ghosts', { body: lineBody({ id: 'player-exact-01', name: 'Exact' }) })
    await call('POST', '/ghosts', { body: lineBody({ id: 'player-near-001', name: 'Near', trophies: 60 }) })
    for (let i = 0; i < 12; i++) {
      const res = await call('GET', `/ghosts/sample?round=7&bracket=1&exclude=${RIVAL}`)
      expect(res.body.ghost.name).toBe('Exact')
    }
  })

  it.each([
    ['a neighbouring bracket', { trophies: 60 }, 'found'],        // bracket 2 (Δ1)
    ['a neighbouring round', { round: 8 }, 'found'],              // Δ1
    ['a diagonal neighbour', { round: 6, trophies: 60 }, 'found'], // Δ2
    ['two brackets away', { trophies: 85 }, 'found'],             // bracket 3 (Δ2)
    ['three steps away', { round: 9, trophies: 60 }, 'none'],     // Δ3 — too far
    ['three brackets away', { trophies: 110 }, 'none']            // bracket 4 (Δ3)
  ])('widens when sparse: %s', async (_label, over, expected) => {
    await call('POST', '/ghosts', { body: lineBody(over) })
    const res = await call('GET', `/ghosts/sample?round=7&bracket=1&exclude=${RIVAL}`)
    expect(res.body.ghost === null ? 'none' : 'found').toBe(expected)
  })

  it('skips stale lines', async () => {
    await call('POST', '/ghosts', { body: lineBody() })
    const res = await call('GET', `/ghosts/sample?round=7&bracket=1&exclude=${RIVAL}`, { advance: GHOST_MAX_AGE_MS + 1 })
    expect(res.body.ghost).toBeNull()
  })

  it('picks uniformly within a ring', async () => {
    for (const [i, name] of ['Ann', 'Ben', 'Cid', 'Dee'].entries()) {
      await call('POST', '/ghosts', { body: lineBody({ id: `player-ring-00${i}`, name }) })
    }
    const seen = new Map<string, number>()
    for (let i = 0; i < 200; i++) {
      const res = await call('GET', `/ghosts/sample?round=7&bracket=1&exclude=${RIVAL}`)
      seen.set(res.body.ghost.name, (seen.get(res.body.ghost.name) ?? 0) + 1)
    }
    expect([...seen.keys()].sort()).toEqual(['Ann', 'Ben', 'Cid', 'Dee'])
    for (const n of seen.values()) expect(n).toBeGreaterThan(20)
  })

  it('never serves a row it cannot decode', async () => {
    await call('POST', '/ghosts', { body: lineBody() })
    d1.raw.prepare("UPDATE ghosts SET line = 'plasma9|nuke'").run()
    expect((await call('GET', `/ghosts/sample?round=7&bracket=1&exclude=${RIVAL}`)).body.ghost).toBeNull()
  })

  it.each([
    'round=0&bracket=1', 'round=7', 'bracket=1', 'round=x&bracket=1', 'round=7&bracket=-1',
    'round=7&bracket=1&exclude=bad id'
  ])('refuses a malformed query (%s)', async (q) => {
    expect((await call('GET', `/ghosts/sample?${q}`)).status).toBe(400)
  })

  it('reads a bounded number of buckets: ring sizes 1, 4, 8, clipped at the edges', () => {
    expect(sampleRings(7, 3).map((r) => r.length)).toEqual([1, 4, 8])
    expect(sampleRings(7, 0).map((r) => r.length)).toEqual([1, 3, 5])
    expect(sampleRings(1, 0).map((r) => r.length)).toEqual([1, 2, 3])
    expect(sampleRings(7, 3)[0]).toEqual([[7, 3]])
    expect(sampleRings(7, 3)[1]!.sort()).toEqual([[6, 3], [7, 2], [7, 4], [8, 3]])
  })
})

// ─── POST /ghosts/result ────────────────────────────────────────────────────

describe('POST /ghosts/result', () => {
  it('credits the owner with the SERVER outcome: a re-simulated ghost win is a defence + a win', async () => {
    const ghost = await postAndSample()
    const simulate = vi.fn(async () => 'loss' as const)
    const res = await call('POST', '/ghosts/result', { body: resultBody(ghost.id, ghost), deps: baseDeps({ simulate }) })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ ok: true, outcome: 'loss', verified: true, agreed: true })
    expect(garrisonRow(OWNER)).toMatchObject({ defended: 1, won: 1 })
    expect(garrisonRow(RIVAL)).toBeUndefined()
    // The sim got exactly the sides the client fought with.
    expect(simulate).toHaveBeenCalledWith(
      {
        seed: 123456789,
        round: 7,
        player: { units: RIVAL_SIDE.units, relics: ['warcry'] },
        enemy: { units: [{ kind: 'fighter', family: 'ember', rank: 3 }, { kind: 'fighter', family: 'frost', rank: 1 }, null, null, null], relics: ['meteor'] }
      },
      []
    )
  })

  it('a forged outcome is simply overruled — the owner gets the truth', async () => {
    const ghost = await postAndSample()
    // Reporter claims they lost (a win for the ghost's owner); the replay says they won.
    const res = await call('POST', '/ghosts/result', {
      body: resultBody(ghost.id, ghost, { outcome: 'loss' }),
      deps: baseDeps({ simulate: async () => 'win' })
    })
    expect(res.body).toMatchObject({ outcome: 'win', verified: true, agreed: false })
    expect(garrisonRow(OWNER)).toMatchObject({ defended: 1, won: 0 })
  })

  it('a draw is a defence without a win', async () => {
    const ghost = await postAndSample()
    await call('POST', '/ghosts/result', { body: resultBody(ghost.id, ghost, { outcome: 'draw' }), deps: baseDeps({ simulate: async () => 'draw' }) })
    expect(garrisonRow(OWNER)).toMatchObject({ defended: 1, won: 0 })
  })

  it('without a sim (or GHOST_RESIM=off) the reported outcome is trusted, unverified', async () => {
    const ghost = await postAndSample()
    const res = await call('POST', '/ghosts/result', { body: resultBody(ghost.id, ghost) })
    expect(res.body).toMatchObject({ outcome: 'loss', verified: false, agreed: null })
    const simulate = vi.fn(async () => 'win' as const)
    const off = await call('POST', '/ghosts/result', {
      body: resultBody(ghost.id, ghost, { id: 'player-third-03' }),
      env: { GHOST_RESIM: 'off' },
      deps: baseDeps({ simulate })
    })
    expect(off.body).toMatchObject({ outcome: 'loss', verified: false })
    expect(simulate).not.toHaveBeenCalled()
    expect(garrisonRow(OWNER)).toMatchObject({ defended: 2, won: 2 })
  })

  it('a sim that throws credits the defence but never a win', async () => {
    const ghost = await postAndSample()
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await call('POST', '/ghosts/result', {
      body: resultBody(ghost.id, ghost),
      deps: baseDeps({ simulate: async () => { throw new Error('sim bug') } })
    })
    spy.mockRestore()
    expect(res.status).toBe(200)
    expect(garrisonRow(OWNER)).toMatchObject({ defended: 1, won: 0 })
  })

  it('refuses a report against your own ghost', async () => {
    const ghost = await postAndSample()
    const res = await call('POST', '/ghosts/result', { body: resultBody(ghost.id, ghost, { id: OWNER }) })
    expect(res.status).toBe(403)
    expect(garrisonRow(OWNER)).toBeUndefined()
  })

  it('410 for a ghost whose slot was recycled since it was served, or never existed', async () => {
    const ghost = await postAndSample()
    await call('POST', '/ghosts', { body: lineBody({ units: [{ family: 'sky', rank: 1 }] }) }) // owner re-posts → new version
    expect((await call('POST', '/ghosts/result', { body: resultBody(ghost.id, ghost) })).status).toBe(410)
    expect((await call('POST', '/ghosts/result', { body: resultBody('999.1', ghost, { id: 'player-third-03' }) })).status).toBe(410)
    expect(garrisonRow(OWNER)).toBeUndefined()
  })

  it('409 when the reported enemy is not the stored line', async () => {
    const ghost = await postAndSample()
    const tampered = { ...ghost, units: [{ family: 'ember', rank: 1 }] }
    const res = await call('POST', '/ghosts/result', { body: { ...resultBody(ghost.id, ghost), enemy: enemySideOf(tampered) } })
    expect(res.status).toBe(409)
  })

  it('trailing empty slots do not make a different line', async () => {
    const ghost = await postAndSample()
    const trimmed = { units: [{ kind: 'fighter', family: 'ember', rank: 3 }, { kind: 'fighter', family: 'frost', rank: 1 }], relics: ['meteor'], power: 1 }
    const res = await call('POST', '/ghosts/result', { body: { ...resultBody(ghost.id, ghost), enemy: trimmed } })
    expect(res.status).toBe(200)
  })

  it.each([
    ['a corrupted (bot-look) enemy', (b: any) => ({ ...b, enemy: { ...b.enemy, units: [{ ...b.enemy.units[0], corrupted: true }] } })],
    ['a tuned enemy (power ≠ 1)', (b: any) => ({ ...b, enemy: { ...b.enemy, power: 1.4 } })],
    ['a walker in the player line', (b: any) => ({ ...b, player: { units: [{ kind: 'walker', walker: 'slime', level: 1 }], relics: [] } })],
    ['an unknown outcome', (b: any) => ({ ...b, outcome: 'victory' })],
    ['a seed past 32 bits', (b: any) => ({ ...b, seed: 2 ** 32 })],
    ['a non-meteor input', (b: any) => ({ ...b, inputs: [{ step: 10, action: 'nuke' }] })],
    ['an input past the hard stop', (b: any) => ({ ...b, inputs: [{ step: 99_999, action: 'meteor' }] })],
    ['a malformed ghost id', (b: any) => ({ ...b, ghost: 'abc' })]
  ])('422 for %s', async (_label, mutate) => {
    const ghost = await postAndSample()
    const res = await call('POST', '/ghosts/result', { body: mutate(resultBody(ghost.id, ghost)) })
    expect(res.status).toBe(422)
    expect(garrisonRow(OWNER)).toBeUndefined()
  })

  it('is signed and cooled down like a write', async () => {
    const SECRET = 'ghost-secret-for-tests'
    const env = { GHOST_SECRET: SECRET }
    const posted = await call('POST', '/ghosts', {
      body: { ...lineBody(), sig: await hmac(SECRET, postSigMessage({ ...lineBody(), line: { units: lineBody().units as never, relics: ['meteor'] } } as never)) },
      env
    })
    expect(posted.status).toBe(200)
    const ghost = (await call('GET', `/ghosts/sample?round=7&bracket=1&exclude=${RIVAL}`, { env })).body.ghost
    const body = resultBody(ghost.id, ghost)
    expect((await call('POST', '/ghosts/result', { body, env })).status).toBe(401)
    const sig = await hmac(SECRET, resultSigMessage({
      id: RIVAL, ghostId: ghost.id, outcome: 'loss', seed: 123456789, round: 7,
      player: { units: [{ family: 'stone', rank: 2 }, null, { family: 'sky', rank: 2 }, null, null], relics: ['warcry'] }
    }))
    expect((await call('POST', '/ghosts/result', { body: { ...body, sig }, env })).status).toBe(200)
    expect((await call('POST', '/ghosts/result', { body: { ...body, sig }, env, advance: 100 })).status).toBe(429)
  })

  it('an unclaimed tally is capped — the most a farmed report can ever be worth', async () => {
    const ghost = await postAndSample()
    d1.raw.prepare('INSERT INTO ghost_garrison (player_id, defended, won, created_at) VALUES (?, ?, ?, ?)')
      .run(OWNER, GARRISON_CAP, GARRISON_CAP, clock)
    await call('POST', '/ghosts/result', { body: resultBody(ghost.id, ghost) })
    expect(garrisonRow(OWNER)).toMatchObject({ defended: GARRISON_CAP, won: GARRISON_CAP })
  })
})

// ─── GET /garrison ──────────────────────────────────────────────────────────

describe('GET /garrison', () => {
  const credit = async (n: number, outcome: 'loss' | 'win') => {
    const ghost = await postAndSample()
    for (let i = 0; i < n; i++) {
      await call('POST', '/ghosts/result', { body: resultBody(ghost.id, ghost, { id: `player-fighter-${i}`, outcome }) })
    }
  }

  it('returns the tally since the last claim, then clears it', async () => {
    await credit(3, 'loss')
    await credit(2, 'win')
    const first = await call('GET', `/garrison?player=${OWNER}`, { deps: baseDeps({ random: () => 0.9 }) })
    expect(first.status).toBe(200)
    expect(first.body).toMatchObject({ defended: 5, won: 3 })
    expect(typeof first.body.since).toBe('number')
    expect(first.headers.get('cache-control')).toBe('no-store')
    const second = await call('GET', `/garrison?player=${OWNER}`, { deps: baseDeps({ random: () => 0.9 }) })
    expect(second.body).toEqual({ defended: 0, won: 0, since: null })
  })

  it('an empty claim reads one row and writes nothing', async () => {
    const before = d1.log.length
    const res = await call('GET', `/garrison?player=${OWNER}`, { deps: baseDeps({ random: () => 0.9 }) })
    expect(res.body).toEqual({ defended: 0, won: 0, since: null })
    expect(d1.log.slice(before)).toEqual([SQL_GARRISON_CLAIM])
  })

  it('is signed when the Worker has a secret', async () => {
    const env = { GHOST_SECRET: 'g-secret' }
    expect((await call('GET', `/garrison?player=${OWNER}`, { env })).status).toBe(401)
    const sig = await hmac('g-secret', garrisonSigMessage(OWNER))
    expect((await call('GET', `/garrison?player=${OWNER}&sig=${sig}`, { env })).status).toBe(200)
  })

  it('refuses a malformed player id', async () => {
    expect((await call('GET', '/garrison?player=x')).status).toBe(400)
    expect((await call('GET', '/garrison')).status).toBe(400)
  })

  it('occasionally sweeps tallies nobody came back for (retention)', async () => {
    const ins = d1.raw.prepare('INSERT INTO ghost_garrison (player_id, defended, won, created_at) VALUES (?, 1, 0, ?)')
    ins.run('player-gone-0001', clock - GARRISON_RETENTION_MS - 60_000)
    ins.run('player-here-0001', clock)
    await call('GET', `/garrison?player=${OWNER}`, { deps: baseDeps({ random: () => 0 }) })
    expect(garrisonRow('player-gone-0001')).toBeUndefined()
    expect(garrisonRow('player-here-0001')).toBeDefined()
  })
})

// ─── Cross-cutting ──────────────────────────────────────────────────────────

describe('origin allowlist', () => {
  const env = { ALLOWED_ORIGINS: 'https://game.example, null' }

  it('refuses a write from an origin not on the list BEFORE touching the database', async () => {
    const res = await call('POST', '/ghosts', { body: lineBody(), env, origin: 'https://evil.example' })
    expect(res.status).toBe(403)
    expect(d1.log).toHaveLength(0)
    expect((await call('GET', '/ghosts/sample?round=7&bracket=1', { env, origin: 'https://evil.example' })).status).toBe(403)
    expect((await call('GET', `/garrison?player=${OWNER}`, { env, origin: 'https://evil.example' })).status).toBe(403)
  })

  it('admits a listed origin (echoed back) and — when listed — sandboxed iframes', async () => {
    const ok = await call('POST', '/ghosts', { body: lineBody(), env, origin: 'https://game.example' })
    expect(ok.status).toBe(200)
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://game.example')
    expect((await call('POST', '/ghosts', { body: lineBody({ id: RIVAL }), env, origin: 'null' })).status).toBe(200)
  })

  it('an empty list admits everyone (portals serve from many origins)', async () => {
    expect((await call('POST', '/ghosts', { body: lineBody(), origin: 'https://anything.example' })).status).toBe(200)
  })
})

describe('a refusing database', () => {
  it.each([
    ['POST', '/ghosts', lineBody()],
    ['GET', '/ghosts/sample?round=7&bracket=1', undefined],
    ['GET', `/garrison?player=${OWNER}`, undefined]
  ])('%s %s answers 503 JSON, never a throw', async (method, path, body) => {
    d1.fail = true
    const res = await call(method, path, { body })
    expect(res.status).toBe(503)
    expect(res.body).toEqual({ error: 'unavailable' })
  })

  it('POST /ghosts/result too', async () => {
    const ghost = await postAndSample()
    d1.fail = true
    expect((await call('POST', '/ghosts/result', { body: resultBody(ghost.id, ghost) })).status).toBe(503)
  })
})

describe('routing', () => {
  it('leaves non-ghost paths to the leaderboard (null)', async () => {
    const url = new URL('/top', BASE)
    const env = { DB: d1.db } as never
    expect(await handleGhostRoute(new Request(url), env, url, {}, baseDeps())).toBeNull()
  })

  it('404s a wrong method on a ghost path', async () => {
    expect((await call('GET', '/ghosts')).status).toBe(404)
    expect((await call('POST', '/ghosts/sample', { body: {} })).status).toBe(404)
  })

  it('the stored line code round-trips', () => {
    expect(lineCode({ units: [null, { family: 'void', rank: 8 }], relics: ['legionCall', 'executionersMark'] }))
      .toBe('-,void8|legionCall,executionersMark')
  })
})
