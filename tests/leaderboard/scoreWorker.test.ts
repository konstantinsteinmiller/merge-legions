// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createD1, schemaSql, type FakeD1 } from '../legion/ghost/d1Sqlite'
import worker from '../../worker/src/index'

/** `POST /score` against the Worker's real SQL: the "Units" column may grow without a record, and nothing else moves. */

const ME = 'player-one-01'
const TIED = 'player-two-02'
let d1: FakeD1

const post = async (id: string, name: string, score: number, flair: number) => {
  const res = await worker.fetch(
    new Request('https://board.example.test/score', { method: 'POST', body: JSON.stringify({ id, name, score, flair }) }),
    { DB: d1.db, ALLOWED_ORIGINS: '' } as never
  )
  return { status: res.status, body: (await res.json()) as Record<string, any> }
}
const row = (id: string) =>
  ({ ...(d1.raw.prepare('SELECT name, score, flair, updated_at FROM scores WHERE id = ?').get(id) as object) })

beforeEach(async () => {
  vi.useFakeTimers({ now: 1_800_000_000_000 })
  d1 = createD1(schemaSql())
  await post(ME, 'Me', 100, 50)
  vi.advanceTimersByTime(10_000)
  await post(TIED, 'Tied', 100, 40)
  vi.advanceTimersByTime(10_000)
})
afterEach(() => { vi.useRealTimers() })

describe('POST /score: the unit count', () => {
  it('rises at the same score and keeps the place among tied players', async () => {
    const res = await post(TIED, 'Tied', 100, 58)
    expect(res.status).toBe(200)
    expect(res.body.best).toBe(100)
    expect(row(TIED)).toEqual({ name: 'Tied', score: 100, flair: 58, updated_at: 1_800_000_010_000 })
    vi.advanceTimersByTime(6 * 60_000) // past the board's own cache
    const board = (await post(ME, 'Me', 100, 50)).body.board
    expect(board.entries.map((e: any) => [e.name, e.flair])).toEqual([['Me', 50], ['Tied', 58]])
  })

  it('never falls: not on a repost, a rename or a new record', async () => {
    await post(ME, 'Me', 100, 12)
    expect(row(ME)).toMatchObject({ score: 100, flair: 50 })
    await post(ME, 'Renamed', 100, 12)
    expect(row(ME)).toMatchObject({ name: 'Renamed', score: 100, flair: 50 })
    await post(ME, 'Renamed', 120, 12)
    expect(row(ME)).toMatchObject({ score: 120, flair: 50 })
  })

  it('a lower score with more units raises only the units', async () => {
    await post(ME, 'Me', 80, 61)
    expect(row(ME)).toEqual({ name: 'Me', score: 100, flair: 61, updated_at: 1_800_000_000_000 })
  })

  it('a locked row keeps its score and count, whatever its device sends', async () => {
    d1.raw.exec(`INSERT INTO score_locks (id, created_at) VALUES ('${ME}', 0)`)
    const res = await post(ME, 'Me', 1400, 99)
    expect(res.status).toBe(200)
    expect(res.body.best).toBe(100)
    expect(row(ME)).toEqual({ name: 'Me', score: 100, flair: 50, updated_at: 1_800_000_000_000 })
    await post(ME, 'Renamed', 1400, 99)
    expect(row(ME)).toMatchObject({ name: 'Renamed', score: 100, flair: 50 })
    await post(TIED, 'Tied', 130, 41) // everyone else is untouched by it
    expect(row(TIED)).toMatchObject({ score: 130, flair: 41 })
  })

  it('a repost with nothing new writes nothing', async () => {
    d1.log.length = 0
    await post(ME, 'Me', 100, 50)
    expect(d1.log.some((q) => /(UPDATE|INSERT INTO) scores/.test(q))).toBe(false)
  })
})
