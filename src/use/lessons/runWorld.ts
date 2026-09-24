/**
 * The default lesson world: the live run + profile.
 *
 * Reads `useLegionRun()` (core workstream), loaded LAZILY on first use — the
 * scene has imported it already, so the dynamic import resolves from the module
 * cache in a microtask, while the dev lab (which passes its own world) never
 * pulls the run model into its chunk. Until it resolves, or if it ever fails,
 * the world is read from the persisted run / profile in the
 * `merge-legions_state` blob (`legion_run`, `legion_profile`), which
 * `useLegionRun` writes on every action anyway. The remembered battle speed
 * comes from `legion_speed` (arena).
 */
import type { Ref } from 'vue'
import { getState } from '@/use/useEpicState'
import { LEGION_RUN_KEY, LEGION_PROFILE_KEY, LEGION_SPEED_KEY, GOLD_KEY } from '@/keys'
import type { RunState, LegionProfile } from '@/game/legion/types'
import { worldFromRun, type LessonWorld } from '@/use/lessons/world'

interface RunApi { run: Readonly<Ref<RunState>>; profile: Readonly<Ref<LegionProfile>> }

let api: RunApi | null = null
let requested = false

const ensureApi = (): void => {
  if (api || requested) return
  requested = true
  import('@/use/useLegionRun')
    .then((m) => {
      const a = m.default()
      if (a?.run && a?.profile) api = a
    })
    .catch((e) => console.warn('[lessons] useLegionRun unavailable — reading the saved run instead', e))
}

const speedOf = (): number => {
  const raw = getState<unknown>(LEGION_SPEED_KEY, 1)
  return typeof raw === 'number' ? raw : Number(raw) || 1
}

/** War-chest gold (`epic_coins`, the persistent wallet — not the round gold). */
const warChestOf = (): number => {
  const raw = getState<unknown>(GOLD_KEY, 0)
  const n = typeof raw === 'number' ? raw : Number.parseInt(String(raw), 10)
  return Number.isFinite(n) ? Math.max(0, n) : 0
}

export const liveLessonWorld = (): LessonWorld | null => {
  ensureApi()
  if (api) return worldFromRun(api.run.value, api.profile.value, speedOf(), warChestOf())
  return worldFromRun(
    getState<RunState | null>(LEGION_RUN_KEY, null),
    getState<LegionProfile | null>(LEGION_PROFILE_KEY, null),
    speedOf(),
    warChestOf()
  )
}
