import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref, type Ref } from 'vue'
import { LEGION_GHOST_POSTED_KEY } from '@/keys'
import {
  garrisonSigMessage, parseGhostPost, parseResultReport, postSigMessage, resultSigMessage
} from '../../../worker/src/ghostWire'
import { hmac } from '../../../worker/src/shared'

/**
 * ─── The ghost client's contract ────────────────────────────────────────────
 *
 * The rules that matter are invisible in a screenshot:
 *
 *   • a zero-request build (Poki, Yandex, Playgama/YouTube) never installs a
 *     provider and never touches the network — whatever the env says;
 *   • a FIGHT never waits more than 1.5 s for a ghost, and a hung socket is
 *     actually aborted;
 *   • a line is posted once per run + round, surviving a reload;
 *   • a ghost battle is reported once, with exactly the init the arena fought;
 *   • nothing ever throws into the game.
 *
 * Every case re-imports the module under `vi.resetModules()` because the
 * endpoint is read from `import.meta.env` once, at module scope — which is how
 * a build with no endpoint ships with no ghost service at all.
 */

const ENDPOINT = 'https://ghosts.example.test'
const ME = { id: 'player-me-000001', name: 'Tester', source: 'save' as const }

const hoisted = vi.hoisted(() => ({
  legion: null as unknown,
  identity: null as null | (() => Promise<unknown>)
}))

vi.mock('@/use/useLegionRun', () => ({ default: () => hoisted.legion }))
vi.mock('@/use/usePlayerIdentity', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  resolveIdentity: vi.fn(() => (hoisted.identity ? hoisted.identity() : Promise.resolve(ME)))
}))
vi.mock('@/game/legion/opponents', async (orig) => {
  const real = await orig<Record<string, any>>()
  return { ...real, setGhostProvider: vi.fn(real.setGhostProvider) }
})

// ─── Fixtures ───────────────────────────────────────────────────────────────

interface FakeLegion { run: Ref<any>; profile: Ref<any>; battleInit: Ref<any> }

const PLAYER_SIDE = {
  units: [{ kind: 'fighter', family: 'ember', rank: 3 }, { kind: 'fighter', family: 'frost', rank: 1 }, null, null, null],
  relics: ['meteor', 'heal']
}
const GHOST_SIDE = {
  units: [{ kind: 'fighter', family: 'stone', rank: 2 }, null, { kind: 'fighter', family: 'sky', rank: 3 }, null, null],
  relics: ['warcry'],
  power: 1
}

const makeLegion = (): FakeLegion => ({
  run: ref({
    runId: 'run-A',
    round: 7,
    wins: 3,
    lives: 4,
    line: [{ uid: 1, family: 'ember', rank: 3 }, { uid: 2, family: 'frost', rank: 1 }, null, null, null],
    relics: ['meteor', 'heal'],
    opponent: null,
    battleInputs: []
  }),
  profile: ref({ trophies: 40 }),
  battleInit: ref(null)
})

const ROW = {
  id: '17.123456',
  name: 'Rival',
  round: 7,
  trophies: 44,
  wins: 4,
  lives: 5,
  units: [{ family: 'stone', rank: 2 }, null, { family: 'void', rank: 4 }, { family: 'sky', rank: 1 }, null],
  relics: ['shieldCrest', 'shieldCrest', 'legionCall']
}

interface Sent { url: string; method: string; headers: Record<string, string>; body: any; signal?: AbortSignal | null }
const sent: Sent[] = []

const reply = (body: unknown, status = 200): Response =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response

type Handler = (url: string, init?: RequestInit) => Promise<Response>
const defaultHandler: Handler = async (url) => {
  if (url.includes('/ghosts/sample')) return reply({ ghost: ROW })
  if (url.includes('/garrison')) return reply({ defended: 5, won: 3, since: 1 })
  return reply({ ok: true })
}

const load = async (env: Record<string, string> = {}, handler: Handler = defaultHandler) => {
  sent.length = 0
  vi.stubEnv('VITE_GHOST_URL', env.VITE_GHOST_URL ?? ENDPOINT)
  vi.stubEnv('VITE_GHOST_SECRET', env.VITE_GHOST_SECRET ?? '')
  vi.stubEnv('VITE_LEADERBOARD_SECRET', env.VITE_LEADERBOARD_SECRET ?? '')
  vi.stubEnv('VITE_APP_POKI', env.VITE_APP_POKI ?? 'false')
  vi.stubEnv('VITE_APP_YANDEX', env.VITE_APP_YANDEX ?? 'false')
  vi.stubEnv('VITE_APP_PLAYGAMA', env.VITE_APP_PLAYGAMA ?? 'false')
  vi.stubGlobal('fetch', vi.fn(async (target: string, init?: RequestInit) => {
    sent.push({
      url: String(target),
      method: (init?.method ?? 'GET').toUpperCase(),
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
      signal: init?.signal
    })
    return handler(String(target), init)
  }))
  vi.resetModules()
  const ghosts = await import('@/use/useGhosts')
  const opponents = await import('@/game/legion/opponents')
  const events = await import('@/game/legion/events')
  const state = await import('@/use/useEpicState')
  return { ghosts, opponents, events, state }
}

/** Let the fight handler's deferred post (setTimeout 0) and its awaits run. */
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0))
}

const Q = { round: 7, trophies: 40, wins: 3, lives: 4, runIndex: 2 }

beforeEach(() => {
  hoisted.legion = makeLegion()
  hoisted.identity = null
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ─── Zero-request builds ────────────────────────────────────────────────────

describe('zero-request builds', () => {
  it.each([
    ['no endpoint', { VITE_GHOST_URL: '' }],
    ['Poki (even with an endpoint in the env)', { VITE_APP_POKI: 'true' }],
    ['Yandex (even with an endpoint in the env)', { VITE_APP_YANDEX: 'true' }],
    ['Playgama / YouTube Playables (even with an endpoint)', { VITE_APP_PLAYGAMA: 'true' }]
  ])('%s: no provider installed, no request from any entry point', async (_label, env) => {
    const { ghosts, opponents, events } = await load(env)
    ghosts.installGhostService()
    expect(ghosts.ghostServiceEnabled).toBe(false)
    expect(opponents.setGhostProvider).not.toHaveBeenCalled()
    expect(opponents.hasGhostProvider()).toBe(false)

    const legion = hoisted.legion as FakeLegion
    legion.run.value = { ...legion.run.value, phase: 'recap', opponent: { source: 'ghost', ghostId: '1.1', side: GHOST_SIDE } }
    legion.battleInit.value = { seed: 1, round: 7, player: PLAYER_SIDE, enemy: GHOST_SIDE }
    events.emitLegionEvent({ type: 'fight', round: 7, opponent: 'ghost' })
    events.emitLegionEvent({ type: 'battleEnd', round: 7, outcome: 'loss', boss: false })
    await settle()

    expect(await ghosts.sampleGhost(Q)).toBeNull()
    expect(await ghosts.fetchGarrisonTally()).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })
})

// ─── Install ────────────────────────────────────────────────────────────────

describe('installGhostService', () => {
  it('is idempotent: one provider, one listener', async () => {
    const { ghosts, opponents, events } = await load()
    ghosts.installGhostService()
    ghosts.installGhostService()
    expect(opponents.setGhostProvider).toHaveBeenCalledTimes(1)
    expect(opponents.hasGhostProvider()).toBe(true)
    events.emitLegionEvent({ type: 'fight', round: 7, opponent: 'ghost' })
    await settle()
    expect(sent.filter((s) => s.url.endsWith('/ghosts'))).toHaveLength(1)
  })
})

// ─── 1. Opponents ───────────────────────────────────────────────────────────

describe('the provider (GET /ghosts/sample)', () => {
  it('asks for the bucket of this round + trophy bracket, excluding the player, as a CORS-simple GET', async () => {
    const { ghosts } = await load()
    await ghosts.sampleGhost(Q)
    expect(sent).toHaveLength(1)
    const u = new URL(sent[0]!.url)
    expect(u.origin + u.pathname).toBe(`${ENDPOINT}/ghosts/sample`)
    expect(Object.fromEntries(u.searchParams)).toEqual({ round: '7', bracket: '1', exclude: ME.id })
    expect(sent[0]!.method).toBe('GET')
    expect(sent[0]!.headers).toEqual({})
  })

  it('maps a row to a ghost opponent: fighters (not corrupted), power 1, strongest unit on the banner', async () => {
    const { ghosts } = await load()
    const opp = await ghosts.sampleGhost(Q)
    expect(opp).toEqual({
      source: 'ghost',
      name: 'Rival',
      trophies: 44,
      ghostId: '17.123456',
      side: {
        units: [
          { kind: 'fighter', family: 'stone', rank: 2 }, null,
          { kind: 'fighter', family: 'void', rank: 4 }, { kind: 'fighter', family: 'sky', rank: 1 }, null
        ],
        relics: ['shieldCrest', 'legionCall'],
        power: 1
      },
      // void rank 4 = MIW tier 43, by far the strongest of the three.
      banner: { kind: 'fighter', tier: 174 }
    })
    for (const u of opp!.side.units) if (u && u.kind === 'fighter') expect(u.corrupted).toBeUndefined()
  })

  it('survives the real opponents.fetchGhost → sanitizeGhost path unchanged', async () => {
    const { ghosts, opponents } = await load()
    ghosts.installGhostService()
    const direct = await ghosts.sampleGhost(Q)
    const viaOpponents = await opponents.fetchGhost(Q)
    expect(viaOpponents).toEqual(direct)
  })

  it.each([
    ['no ghost in reach', async () => reply({ ghost: null })],
    ['an outage', async () => reply({ error: 'unavailable' }, 503)],
    ['a refusal', async () => reply({ error: 'bad query' }, 400)],
    ['a captive portal (200 + HTML)', async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('<html>') } }) as unknown as Response],
    ['an unknown family', async () => reply({ ghost: { ...ROW, units: [{ family: 'plasma', rank: 1 }] } })],
    ['a rank past the family', async () => reply({ ghost: { ...ROW, units: [{ family: 'ember', rank: 11 }] } })],
    ['an empty line', async () => reply({ ghost: { ...ROW, units: [null, null] } })],
    ['seven slots', async () => reply({ ghost: { ...ROW, units: Array.from({ length: 7 }, () => ({ family: 'sky', rank: 1 })) } })],
    ['a malformed ghost id', async () => reply({ ghost: { ...ROW, id: 'x' } })],
    ['a nameless row', async () => reply({ ghost: { ...ROW, name: '​' } })],
    ['a network error', async () => { throw new TypeError('Failed to fetch') }]
  ])('is "no ghost" (a bot) for %s — never a throw', async (_label, handler) => {
    const { ghosts } = await load({}, handler as Handler)
    await expect(ghosts.sampleGhost(Q)).resolves.toBeNull()
  })

  it('never asks on rounds that cannot meet a ghost (warm-up, boss)', async () => {
    const { ghosts } = await load()
    for (const round of [1, 4, 5, 10, 15]) expect(await ghosts.sampleGhost({ ...Q, round })).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('gives up at 1.5 s and ABORTS the socket', async () => {
    vi.useFakeTimers()
    const { ghosts } = await load({}, (_url, init) => new Promise((_, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    }))
    let settled: unknown = 'pending'
    void ghosts.sampleGhost(Q).then((v) => { settled = v })
    await vi.advanceTimersByTimeAsync(ghosts.SAMPLE_TIMEOUT_MS - 1)
    expect(settled).toBe('pending')
    await vi.advanceTimersByTimeAsync(1)
    expect(settled).toBeNull()
    expect(sent[0]!.signal?.aborted).toBe(true)
  })

  it('a hung identity lookup cannot outlive the budget either', async () => {
    vi.useFakeTimers()
    hoisted.identity = () => new Promise(() => {})
    const { ghosts } = await load()
    let settled: unknown = 'pending'
    void ghosts.sampleGhost(Q).then((v) => { settled = v })
    await vi.advanceTimersByTimeAsync(ghosts.SAMPLE_TIMEOUT_MS)
    expect(settled).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('backs off after an outage: the next FIGHTs get a bot instantly, no request', async () => {
    vi.useFakeTimers()
    let down = true
    const { ghosts } = await load({}, async (url, init) => {
      if (down) {
        return new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))
      }
      return defaultHandler(url, init)
    })
    const first = ghosts.sampleGhost(Q)
    await vi.advanceTimersByTimeAsync(ghosts.SAMPLE_TIMEOUT_MS)
    expect(await first).toBeNull()
    expect(sent).toHaveLength(1)
    down = false
    expect(await ghosts.sampleGhost(Q)).toBeNull()   // inside the backoff: no request at all
    expect(sent).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(await ghosts.sampleGhost(Q)).not.toBeNull()
    expect(sent).toHaveLength(2)
  })
})

// ─── 2. Posting ─────────────────────────────────────────────────────────────

describe('posting the line on FIGHT (POST /ghosts)', () => {
  const posts = () => sent.filter((s) => s.method === 'POST' && s.url === `${ENDPOINT}/ghosts`)

  it('posts the fighting side once, off the event path, as a preflight-free text/plain POST', async () => {
    const { ghosts, events } = await load()
    ghosts.installGhostService()
    const legion = hoisted.legion as FakeLegion
    legion.battleInit.value = { seed: 9, round: 7, player: PLAYER_SIDE, enemy: GHOST_SIDE }
    events.emitLegionEvent({ type: 'fight', round: 7, opponent: 'ghost' })
    expect(posts()).toHaveLength(0) // not synchronously inside the FIGHT tap
    await settle()
    expect(posts()).toHaveLength(1)
    const p = posts()[0]!
    expect(p.headers).toEqual({ 'content-type': 'text/plain;charset=UTF-8' })
    expect(p.body).toEqual({
      id: ME.id, name: ME.name, round: 7, trophies: 40, wins: 3, lives: 4,
      units: [{ family: 'ember', rank: 3 }, { family: 'frost', rank: 1 }, null, null, null],
      relics: ['meteor', 'heal']
    })
    // The Worker accepts exactly this body.
    expect(typeof parseGhostPost(p.body)).toBe('object')
  })

  it('falls back to the run line when the battle init is not there yet', async () => {
    const { ghosts, events } = await load()
    ghosts.installGhostService()
    events.emitLegionEvent({ type: 'fight', round: 7, opponent: 'bot' })
    await settle()
    expect(posts()[0]!.body.units).toEqual([{ family: 'ember', rank: 3 }, { family: 'frost', rank: 1 }, null, null, null])
  })

  it('once per run + round: a repeated FIGHT event, warm-up and boss rounds post nothing more', async () => {
    const { ghosts, events, state } = await load()
    ghosts.installGhostService()
    const legion = hoisted.legion as FakeLegion
    const fight = async (round: number) => {
      legion.run.value = { ...legion.run.value, round }
      events.emitLegionEvent({ type: 'fight', round, opponent: 'ghost' })
      await settle()
    }
    await fight(7)
    await fight(7)
    expect(posts()).toHaveLength(1)
    await fight(3)
    await fight(10)
    expect(posts()).toHaveLength(1)
    await fight(8)
    expect(posts()).toHaveLength(2)
    expect(state.getState(LEGION_GHOST_POSTED_KEY)).toEqual({ runId: 'run-A', posted: 8, reported: 0 })
    // A new run posts its round 7 again.
    legion.run.value = { ...legion.run.value, runId: 'run-B' }
    await fight(7)
    expect(posts()).toHaveLength(3)
  })

  it('a reload never double-posts: the mark lives in the save blob', async () => {
    let { ghosts, events, state } = await load()
    ghosts.installGhostService()
    events.emitLegionEvent({ type: 'fight', round: 7, opponent: 'ghost' })
    await settle()
    expect(posts()).toHaveLength(1)
    state.flushPersist()
    // "Reload": fresh modules over the same localStorage.
    ;({ ghosts, events } = await load())
    ghosts.installGhostService()
    events.emitLegionEvent({ type: 'fight', round: 7, opponent: 'ghost' })
    await settle()
    expect(posts()).toHaveLength(0)
  })

  it('signs with VITE_GHOST_SECRET (else the leaderboard secret) exactly as the Worker verifies', async () => {
    for (const env of [{ VITE_GHOST_SECRET: 'g-secret' }, { VITE_LEADERBOARD_SECRET: 'g-secret' }]) {
      hoisted.legion = makeLegion()
      const { ghosts, events, state } = await load(env)
      state.removeState?.(LEGION_GHOST_POSTED_KEY)
      ghosts.installGhostService()
      events.emitLegionEvent({ type: 'fight', round: 7, opponent: 'ghost' })
      await settle()
      const body = posts()[0]!.body
      const parsed = parseGhostPost(body)
      if (typeof parsed === 'string') throw new Error(parsed)
      expect(body.sig).toBe(await hmac('g-secret', postSigMessage(parsed)))
    }
  })

  it('a failing post never throws and never retries on its own', async () => {
    const { ghosts, events } = await load({}, async () => { throw new TypeError('offline') })
    ghosts.installGhostService()
    expect(() => events.emitLegionEvent({ type: 'fight', round: 7, opponent: 'ghost' })).not.toThrow()
    await settle()
    expect(sent).toHaveLength(1)
  })
})

// ─── 3. Reporting ───────────────────────────────────────────────────────────

describe('reporting a ghost battle (POST /ghosts/result)', () => {
  const reports = () => sent.filter((s) => s.url === `${ENDPOINT}/ghosts/result`)

  const arm = (legion: FakeLegion, over: Record<string, unknown> = {}) => {
    legion.run.value = {
      ...legion.run.value,
      phase: 'recap',
      opponent: { source: 'ghost', name: 'Rival', trophies: 44, ghostId: '17.123456', side: GHOST_SIDE, banner: { kind: 'fighter', tier: 3 } },
      battleInputs: [{ step: 45, action: 'meteor' }],
      ...over
    }
    legion.battleInit.value = { seed: 0xdecafbad, round: 7, player: PLAYER_SIDE, enemy: GHOST_SIDE }
  }

  it('sends the battle exactly as fought — seed, both sides, inputs — once', async () => {
    const { ghosts, events } = await load({ VITE_GHOST_SECRET: 'g-secret' })
    ghosts.installGhostService()
    const legion = hoisted.legion as FakeLegion
    arm(legion)
    events.emitLegionEvent({ type: 'battleEnd', round: 7, outcome: 'loss', boss: false })
    // Captured synchronously: whatever the run does next cannot change the report.
    legion.battleInit.value = null
    legion.run.value = { ...legion.run.value, phase: 'shop', opponent: null, battleInputs: [] }
    await settle()
    expect(reports()).toHaveLength(1)
    const body = reports()[0]!.body
    expect(body).toMatchObject({
      id: ME.id, ghost: '17.123456', outcome: 'loss', seed: 0xdecafbad, round: 7,
      player: PLAYER_SIDE, enemy: GHOST_SIDE, inputs: [{ step: 45, action: 'meteor' }]
    })
    // The Worker accepts it, and the signature is the one it recomputes.
    const parsed = parseResultReport(body)
    if (typeof parsed === 'string') throw new Error(parsed)
    expect(body.sig).toBe(await hmac('g-secret', resultSigMessage(parsed)))
    // A repeated battleEnd (the arena replaying after a reload) is not a second report.
    arm(legion)
    events.emitLegionEvent({ type: 'battleEnd', round: 7, outcome: 'loss', boss: false })
    await settle()
    expect(reports()).toHaveLength(1)
  })

  it.each([
    ['a bot opponent', { opponent: { source: 'bot', name: 'x', trophies: 1, side: GHOST_SIDE, banner: { kind: 'fighter', tier: 1 } } }],
    ['a ghost without an id', { opponent: { source: 'ghost', name: 'x', trophies: 1, side: GHOST_SIDE, banner: { kind: 'fighter', tier: 1 } } }]
  ])('reports nothing after %s', async (_label, over) => {
    const { ghosts, events } = await load()
    ghosts.installGhostService()
    arm(hoisted.legion as FakeLegion, over)
    events.emitLegionEvent({ type: 'battleEnd', round: 7, outcome: 'win', boss: false })
    await settle()
    expect(reports()).toHaveLength(0)
  })

  it('reports nothing for a boss round', async () => {
    const { ghosts, events } = await load()
    ghosts.installGhostService()
    arm(hoisted.legion as FakeLegion)
    events.emitLegionEvent({ type: 'battleEnd', round: 10, outcome: 'win', boss: true })
    await settle()
    expect(reports()).toHaveLength(0)
  })
})

// ─── Garrison ───────────────────────────────────────────────────────────────

describe('fetchGarrisonTally (GET /garrison)', () => {
  it('returns the live tally, signed when the build has a secret', async () => {
    const { ghosts } = await load({ VITE_GHOST_SECRET: 'g-secret' })
    expect(await ghosts.fetchGarrisonTally()).toEqual({ defended: 5, won: 3 })
    const u = new URL(sent[0]!.url)
    expect(u.pathname).toBe('/garrison')
    expect(u.searchParams.get('player')).toBe(ME.id)
    expect(u.searchParams.get('sig')).toBe(await hmac('g-secret', garrisonSigMessage(ME.id)))
  })

  it('two concurrent callers share ONE claim (the claim clears the tally server-side)', async () => {
    const { ghosts } = await load()
    const [a, b] = await Promise.all([ghosts.fetchGarrisonTally(), ghosts.fetchGarrisonTally()])
    expect(a).toEqual({ defended: 5, won: 3 })
    expect(b).toEqual(a)
    expect(sent).toHaveLength(1)
  })

  it.each([
    ['an outage', async () => reply({ error: 'unavailable' }, 503)],
    ['junk', async () => reply({ defended: 'lots' })],
    ['a negative count', async () => reply({ defended: -1, won: 0 })],
    ['a network error', async () => { throw new TypeError('offline') }]
  ])('is null on %s (the caller simulates locally)', async (_label, handler) => {
    const { ghosts } = await load({}, handler as Handler)
    await expect(ghosts.fetchGarrisonTally()).resolves.toBeNull()
  })

  it('never reports more wins than defences', async () => {
    const { ghosts } = await load({}, async () => reply({ defended: 2, won: 9 }))
    expect(await ghosts.fetchGarrisonTally()).toEqual({ defended: 2, won: 2 })
  })
})

// ─── Quiet in production ────────────────────────────────────────────────────

describe('production logging', () => {
  it('a failing service logs nothing outside DEV', async () => {
    vi.stubEnv('DEV', false)
    const spies = (['debug', 'log', 'info', 'warn', 'error'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}))
    const { ghosts, events } = await load({}, async () => { throw new TypeError('offline') })
    vi.stubEnv('DEV', false)
    ghosts.installGhostService()
    await ghosts.sampleGhost(Q)
    events.emitLegionEvent({ type: 'fight', round: 7, opponent: 'ghost' })
    await settle()
    await ghosts.fetchGarrisonTally()
    for (const s of spies) expect(s).not.toHaveBeenCalled()
  })
})
