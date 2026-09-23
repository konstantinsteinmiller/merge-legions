import { ref, type Ref } from 'vue'
import { onGameSuspended, USES_PAGE_VISIBILITY } from '@/use/useGamePause'

/**
 * Single-blob localStorage layer for Merge Legions.
 *
 * EVERY persisted gameplay value the game touches lives inside ONE in-memory
 * record — `prismState` — and only ONE localStorage key is ever written:
 * `merge-legions_state` (GDD requirement: "Save all state variables in one Object named
 * merge-legions_state"). The cloud-sync subsystem (SaveManager / strategies) only has to
 * mirror this single key (plus the `__save_meta__` blob) for a complete save.
 * This keeps localStorage pollution minimal and makes cloud hydration a single-
 * object round-trip.
 *
 * Field names inside the record: merge-game progress uses the `prism_` prefix
 * (`prism_gold`, `prism_grid`, …). A handful of cross-cutting subsystems reused
 * wholesale from the platform layer keep their original `spinner_` field names
 * (user settings) and `epic_` field names (the shared coin wallet) — these are
 * now just keys INSIDE the one blob, not their own localStorage entries, so
 * there is no extra pollution.
 *
 * Writes are debounced (trailing edge, hard-capped) and hard-flushed on
 * `pagehide` / tab-hide so a close mid-burst never drops data.
 *
 * The exported function names (`getState`, `setState`, `reloadEpicState`, …) are
 * kept stable because the platform layer imports them; only the storage key and
 * the in-memory ref were renamed for the merge-legions_state requirement.
 */

export const STATE_KEY = 'merge-legions_state'

/** Persisted values may be bare strings ("en"), stringified numbers ("120"),
 *  or stringified JSON. JSON.parse round-trips numbers/objects; bare strings
 *  throw, so we fall back to the raw value. Used by the one-shot fold of any
 *  legacy individual key into the blob. */
const tryParse = (raw: string): unknown => {
  try {
    return JSON.parse(raw)
  } catch {
    return raw
  }
}

const persistRaw = (blob: Record<string, unknown>): void => {
  try { localStorage.setItem(STATE_KEY, JSON.stringify(blob)) } catch { /* quota / private mode */ }
}

// ─── Debounced write batching ─────────────────────────────────────────
// The in-memory ref update is synchronous (consumers expect the new value to
// be readable immediately), but the actual localStorage persist is coalesced
// into a single trailing-edge write after PERSIST_DEBOUNCE_MS of quiet, with a
// hard cap so a continuous stream still flushes roughly every PERSIST_MAX_WAIT_MS.
const PERSIST_DEBOUNCE_MS = 200
const PERSIST_MAX_WAIT_MS = 2500
let persistTimer: ReturnType<typeof setTimeout> | null = null
let firstDirtyAt = 0

/** Force the debounced blob write to happen NOW — cancels the pending timer
 *  and writes `merge-legions_state` to localStorage synchronously. Called from the
 *  page-hide handlers below and (via `useSaveStatus.flushSaveNow`) at hard
 *  checkpoints (upgrade bought, recipe discovered, gold spent) so the cloud
 *  push starts immediately instead of waiting out the debounce. */
export const flushPersist = (): void => {
  if (persistTimer != null) {
    clearTimeout(persistTimer)
    persistTimer = null
  }
  firstDirtyAt = 0
  persistRaw(prismState.value)
}

const schedulePersist = (): void => {
  const now = Date.now()
  if (firstDirtyAt === 0) firstDirtyAt = now
  if (persistTimer != null) clearTimeout(persistTimer)
  const remaining = PERSIST_MAX_WAIT_MS - (now - firstDirtyAt)
  const delay = Math.max(0, Math.min(PERSIST_DEBOUNCE_MS, remaining))
  persistTimer = setTimeout(() => {
    persistTimer = null
    firstDirtyAt = 0
    persistRaw(prismState.value)
  }, delay)
}

// Flush the debounced blob write the moment the game goes away.
// `onGameSuspended` is the build-agnostic edge — DOM visibility where we may
// read it, the portal SDK's pause event where we may not — so this works
// unchanged on the Playgama build, where the Page Visibility API is banned
// (that archive is also the YouTube Playables submission). `pagehide` is a
// "similar web API" under the same rule, hence the gate.
onGameSuspended(() => flushPersist())
if (USES_PAGE_VISIBILITY && typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => flushPersist())
}

const buildInitial = (): Record<string, unknown> => {
  let blob: Record<string, unknown> = {}

  // Load the consolidated blob if a previous run already wrote it.
  try {
    const raw = localStorage.getItem(STATE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        blob = parsed as Record<string, unknown>
      }
    }
  } catch { /* corrupt → start fresh */ }

  // Generic fold: if a returning player somehow has individual `spinner_*`
  // settings entries in raw localStorage (e.g. carried over from an earlier
  // shared-platform build), fold them into the blob once and remove them. The
  // blob takes precedence if both exist.
  let migrated = false
  try {
    const stragglers: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith('spinner_user_')) stragglers.push(k)
    }
    for (const k of stragglers) {
      const raw = localStorage.getItem(k)
      if (raw === null) continue
      if (!(k in blob)) blob[k] = tryParse(raw)
      try { localStorage.removeItem(k) } catch { /* harmless */ }
      migrated = true
    }
  } catch { /* harmless */ }

  if (migrated) persistRaw(blob)
  return blob
}

/** The single in-memory aggregate of all persisted game state (`merge-legions_state`). */
export const prismState: Ref<Record<string, unknown>> = ref(buildInitial())

/** Read a value out of the blob. `fallback` is returned when the key is
 *  absent. Type parameter is advisory — the layer does not validate shape. */
export const getState = <T = unknown>(key: string, fallback?: T): T => {
  const v = prismState.value[key]
  return (v === undefined ? fallback : v) as T
}

export const hasState = (key: string): boolean => prismState.value[key] !== undefined

export const setState = (key: string, value: unknown): void => {
  prismState.value = { ...prismState.value, [key]: value }
  schedulePersist()
}

export const removeState = (key: string): void => {
  if (prismState.value[key] === undefined) return
  const next = { ...prismState.value }
  delete next[key]
  prismState.value = next
  schedulePersist()
}

/** Re-read from localStorage. Used by the SaveManager hydrate watcher
 *  (`saveDataVersion`) so cloud-sourced updates show up in-memory. */
export const reloadEpicState = (): void => {
  prismState.value = buildInitial()
}

/** Test-only: wipe both the in-memory blob and the persisted entry. */
export const __resetEpicState = (): void => {
  prismState.value = {}
  try { localStorage.removeItem(STATE_KEY) } catch { /* harmless */ }
}
