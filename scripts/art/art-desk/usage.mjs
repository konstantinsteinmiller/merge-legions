/**
 * ─── The generation ledger ──────────────────────────────────────────────────
 *
 * How many images have been asked of Gemini, kept in ONE file for every project
 * on this machine (`~/.art-desk/usage.json`), because the thing that runs out
 * is not a project's patience — it is a Google account's allowance, and every
 * project spends the same one.
 *
 * Lifted out of `server.mjs` when `scripts/art/art-promotion.mjs` became a
 * second thing that paints: two counters over one quota drift apart silently,
 * and the symptom of the drift is a queue walking into the refusal the counter
 * exists to avoid. (From the art-generation-pipeline skill.)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const USAGE = join(homedir(), '.art-desk', 'usage.json')

export const today = () => new Date().toISOString().slice(0, 10)

export const usage = () => {
  try { return JSON.parse(readFileSync(USAGE, 'utf-8')) } catch { return {} }
}

export const usedToday = () => usage()[today()] ?? 0

/**
 * Generations since the last confirmed account switch — a reserved, non-date
 * key other projects' desks keep in the same file. Falls back to today's count
 * when absent, which errs towards asking for a switch too early rather than
 * walking into Gemini's own refusal.
 */
export const ACCOUNT_KEY = '_sinceAccountSwitch'

export const usedOnAccount = () => {
  const u = usage()
  return u[ACCOUNT_KEY] ?? u[today()] ?? 0
}

export const countGeneration = () => {
  const u = usage()
  u[today()] = (u[today()] ?? 0) + 1
  if (ACCOUNT_KEY in u) u[ACCOUNT_KEY] = (u[ACCOUNT_KEY] ?? 0) + 1
  mkdirSync(dirname(USAGE), { recursive: true })
  writeFileSync(USAGE, JSON.stringify(u, null, 2))
}
