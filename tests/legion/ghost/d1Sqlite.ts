/**
 * A D1 stand-in over Node's built-in SQLite (`node:sqlite`, Node ≥ 22.13).
 *
 * D1 IS SQLite, so running the Worker's real SQL against a real SQLite engine —
 * with the real migration file applied — tests the queries themselves (syntax,
 * RETURNING, row-value binds, the multi-index OR the sampler relies on), and
 * `EXPLAIN QUERY PLAN` can pin that every statement is an index seek rather
 * than a table scan: the free tier bills rows READ, and a scan is a bill.
 *
 * Only the surface the Worker uses: `prepare().bind().first() / all() / run()`.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export interface FakeD1 {
  /** Pass as `env.DB`. */
  db: unknown
  raw: DatabaseSync
  /** Every SQL string executed, in order. */
  log: string[]
  /** When set, every statement throws (quota exhausted / outage). */
  fail: boolean
  plan(sql: string, ...params: unknown[]): string[]
}

const plain = <T>(row: unknown): T => (row ? { ...(row as object) } as T : (null as T))

export const WORKER_DIR = resolve(__dirname, '../../../worker')

export const migrationSql = (): string =>
  readFileSync(resolve(WORKER_DIR, 'migrations/0001_ghosts.sql'), 'utf8')

export const schemaSql = (): string => readFileSync(resolve(WORKER_DIR, 'schema.sql'), 'utf8')

export const createD1 = (sql: string = migrationSql()): FakeD1 => {
  const raw = new DatabaseSync(':memory:')
  raw.exec(sql)
  const fake: FakeD1 = {
    db: null,
    raw,
    log: [],
    fail: false,
    plan: (q, ...params) =>
      (raw.prepare(`EXPLAIN QUERY PLAN ${q}`).all(...(params as never[])) as { detail: string }[])
        .map((r) => r.detail)
  }

  const statement = (query: string, params: unknown[] = []) => {
    const exec = <T>(fn: (s: ReturnType<DatabaseSync['prepare']>) => T): T => {
      fake.log.push(query)
      if (fake.fail) throw new Error('D1_ERROR: simulated outage')
      return fn(raw.prepare(query))
    }
    return {
      bind: (...p: unknown[]) => statement(query, p),
      first: async <T>(col?: string): Promise<T | null> => exec((s) => {
        const row = s.get(...(params as never[])) as Record<string, unknown> | undefined
        if (!row) return null
        return (col ? row[col] : plain<T>(row)) as T
      }),
      all: async <T>() => exec((s) => ({
        results: (s.all(...(params as never[])) as unknown[]).map((r) => plain<T>(r)),
        success: true,
        meta: {}
      })),
      run: async () => exec((s) => {
        const r = s.run(...(params as never[]))
        return { success: true, results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }
      })
    }
  }

  fake.db = { prepare: (q: string) => statement(q) }
  return fake
}
