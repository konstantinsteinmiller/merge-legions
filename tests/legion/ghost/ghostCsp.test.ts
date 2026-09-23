import { describe, expect, it } from 'vitest'
import { buildCsp } from '@/platforms/csp'

/**
 * The ghost service's origin in `connect-src`: present on every build that
 * talks to it, origin-only, de-duplicated against the leaderboard (normally the
 * SAME Worker), and absent from Yandex's policy even when an env file forgot to
 * empty the URL — Yandex moderation greps the CSP tag for foreign endpoints.
 */

const connectSrc = (env: Record<string, string>): string[] =>
  (buildCsp(env).match(/connect-src ([^;]+)/)?.[1] ?? '').split(/\s+/)

const WORKER = 'https://merge-legions-leaderboard.example.workers.dev'

describe('buildCsp — ghost service', () => {
  it('admits the ghost Worker origin (origin only, never a path)', () => {
    const src = connectSrc({ VITE_GHOST_URL: `${WORKER}/api/` })
    expect(src).toContain(WORKER)
    expect(src.filter((s) => s.startsWith(WORKER))).toEqual([WORKER])
  })

  it('names a shared Worker once', () => {
    const src = connectSrc({ VITE_LEADERBOARD_URL: WORKER, VITE_GHOST_URL: `${WORKER}/` })
    expect(src.filter((s) => s === WORKER)).toHaveLength(1)
  })

  it('admits both when they are different Workers', () => {
    const src = connectSrc({ VITE_LEADERBOARD_URL: 'https://board.example.dev', VITE_GHOST_URL: 'https://ghosts.example.dev' })
    expect(src).toEqual(expect.arrayContaining(['https://board.example.dev', 'https://ghosts.example.dev']))
  })

  it('a malformed URL costs the ghost service, never the build', () => {
    expect(() => buildCsp({ VITE_GHOST_URL: 'not a url' })).not.toThrow()
    expect(connectSrc({ VITE_GHOST_URL: 'not a url' }).join(' ')).not.toContain('not')
  })

  it('never on Yandex, even when the env still carries the URL', () => {
    const csp = buildCsp({ VITE_APP_YANDEX: 'true', VITE_GHOST_URL: WORKER, VITE_LEADERBOARD_URL: WORKER })
    expect(csp).not.toContain('workers.dev')
  })

  it('no policy at all on Playgama (the Playables archive)', () => {
    expect(buildCsp({ VITE_APP_PLAYGAMA: 'true', VITE_GHOST_URL: WORKER })).toBe('')
  })
})
