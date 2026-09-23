/**
 * Helpers shared by the leaderboard routes (`index.ts`) and the ghost routes
 * (`ghosts.ts`). One Worker, one deploy, one set of rules for "who may call us"
 * and "what does a signed write look like".
 */

export interface Env {
  DB: D1Database
  /** Comma-separated origin allowlist. Empty = any origin (see SETUP.md). */
  ALLOWED_ORIGINS?: string
  /** Optional HMAC secret for `POST /score` (and the ghost routes' fallback). */
  SCORE_SECRET?: string
  /** Optional HMAC secret for the ghost routes. Unset = falls back to
   *  `SCORE_SECRET`; both unset = unsigned requests are accepted. */
  GHOST_SECRET?: string
  /** `"off"` disables the server-side re-simulation of reported ghost battles
   *  (the reported outcome is then trusted, capped). Anything else = on. */
  GHOST_RESIM?: string
}

/** `[a-zA-Z0-9_-]`, 8–64 — the same shape the client mints. */
export const validId = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(id)

/**
 * Strip the characters that let a name break a table or impersonate a rank:
 * C0/C1 controls, zero-width joiners and spaces, bidi overrides, and the BOM.
 * No profanity filter — that is a moderation policy, not a parser.
 */
export const cleanName = (raw: unknown): string => {
  if (typeof raw !== 'string') return 'Anon'
  const out = raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F​-‏‪-‮﻿]/g, '')
    .trim()
    .slice(0, 16)
  return out.length > 0 ? out : 'Anon'
}

const allowlist = (env: Env): string[] =>
  (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

/**
 * Is this origin allowed to talk to us at all?
 *
 * An empty allowlist means "any": every portal build has its own origin and a
 * sandboxed iframe sends `null`, so locking this down is opt-in per deploy. To
 * admit sandboxed iframes once the list is set, include the literal `null`.
 */
export const originAllowed = (env: Env, origin: string | null): boolean => {
  const allowed = allowlist(env)
  return allowed.length === 0 || allowed.includes(origin ?? 'null')
}

export const corsHeaders = (env: Env, origin: string | null): Record<string, string> => {
  const ok = originAllowed(env, origin)
  return {
    'access-control-allow-origin': ok ? (origin ?? '*') : 'null',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '86400'
  }
}

export const json = (body: unknown, status = 200, extra: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...extra }
  })

/**
 * Re-clothe a cached response with this request's CORS headers.
 *
 * The cached copy carries whatever origin was allowed when it was stored, and
 * every portal build serves the game from a different one — so the headers have
 * to be rewritten per request or the second portal to ask gets a body it is not
 * allowed to read.
 */
export const withCors = (
  res: Response, cors: Record<string, string>, extra: Record<string, string> = {}
): Response => {
  const out = new Response(res.body, res)
  for (const [k, v] of Object.entries({ ...cors, ...extra })) out.headers.set(k, v)
  return out
}

/** Lowercase hex HMAC-SHA256 — byte-for-byte what the clients compute. */
export const hmac = async (secret: string, message: string): Promise<string> => {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  )
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Constant-time compare, so a signature cannot be probed a byte at a time. */
export const safeEqual = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}
