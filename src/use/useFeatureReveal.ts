/**
 * Progressive UI reveal — a first-time player sees only the buttons the next
 * minute needs; everything else is EARNED and arrives with a reveal pop.
 *
 * CONTRACT (game-implementation-plan.md §3.4) — every component gates on:
 *
 *   featureVisible(id)   reactive: render the control at all?
 *   featureFresh(id)     reactive: revealed but never used → wear `.reveal-fresh`
 *   markFeatureSeen(id)  call on the control's first use → stops glowing
 *   revealFeature(id)    idempotent; emits `featureRevealed` on the legion bus
 *
 * and applies the global classes `.reveal-pop` (entry) and `.reveal-fresh`
 * (soft glow until first use), defined in `src/assets/css/legion-lessons.sass`.
 *
 * Persistence: `legion_reveals` = { revealed: FeatureId[], seen: FeatureId[],
 * firstDay?: 'YYYY-MM-DD' } inside the `merge-legions_state` blob. Only ever
 * moves forward — a hydrated older cloud snapshot never hides a button the
 * player already has (and the union is written back so the cloud learns it);
 * `firstDay` keeps the EARLIEST day seen on any device (the day-2 daily-rewards
 * reveal counts from it).
 *
 * The RULES that decide WHEN each feature reveals are owned by the lessons
 * workstream (`installFeatureRevealRules` in `src/use/lessons/revealRules.ts`,
 * installed by `LessonLayer.vue`); this module only stores and exposes the state.
 */
import { ref, watch } from 'vue'
import { getState, setState, prismState } from '@/use/useEpicState'
import { saveDataVersion } from '@/use/useSaveStatus'
import { LEGION_REVEALS_KEY } from '@/keys'
import { emitLegionEvent } from '@/game/legion/events'
import type { FeatureId } from '@/game/legion/types'

interface RevealBlob { revealed: FeatureId[]; seen: FeatureId[]; firstDay?: string }

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

const read = (): RevealBlob => {
  const raw = getState<Partial<RevealBlob> | null>(LEGION_REVEALS_KEY, null)
  const day = raw?.firstDay
  return {
    revealed: Array.isArray(raw?.revealed) ? [...raw!.revealed] : [],
    seen: Array.isArray(raw?.seen) ? [...raw!.seen] : [],
    ...(typeof day === 'string' && DAY_RE.test(day) ? { firstDay: day } : {})
  }
}

const revealed = ref<Set<FeatureId>>(new Set(read().revealed))
const seen = ref<Set<FeatureId>>(new Set(read().seen))
const firstDay = ref<string | null>(read().firstDay ?? null)

const persist = (): void => {
  setState(LEGION_REVEALS_KEY, {
    revealed: [...revealed.value],
    seen: [...seen.value],
    ...(firstDay.value ? { firstDay: firstDay.value } : {})
  })
}

// Hydration only ever ADDS (union) — never hide something already earned. When
// the blob that arrived knows LESS than memory (an older cloud snapshot), the
// union is written back so the next cloud push carries it.
const rehydrate = (): void => {
  const blob = read()
  let changed = false
  const r = new Set(revealed.value)
  const s = new Set(seen.value)
  for (const f of blob.revealed) if (!r.has(f)) { r.add(f); changed = true }
  for (const f of blob.seen) if (!s.has(f)) { s.add(f); changed = true }
  if (blob.firstDay && (!firstDay.value || blob.firstDay < firstDay.value)) firstDay.value = blob.firstDay
  if (changed) {
    revealed.value = r
    seen.value = s
  }
  const behind =
    [...r].some((f) => !blob.revealed.includes(f))
    || [...s].some((f) => !blob.seen.includes(f))
    || (!!firstDay.value && blob.firstDay !== firstDay.value)
  if (behind) persist()
}
watch(saveDataVersion, rehydrate)
watch(prismState, rehydrate, { deep: false })

export const featureVisible = (id: FeatureId): boolean => revealed.value.has(id)
export const featureFresh = (id: FeatureId): boolean => revealed.value.has(id) && !seen.value.has(id)

export const revealFeature = (id: FeatureId): void => {
  if (revealed.value.has(id)) return
  const next = new Set(revealed.value)
  next.add(id)
  revealed.value = next
  persist()
  emitLegionEvent({ type: 'featureRevealed', feature: id })
}

export const markFeatureSeen = (id: FeatureId): void => {
  if (seen.value.has(id)) return
  const next = new Set(seen.value)
  next.add(id)
  seen.value = next
  persist()
}

/** The first calendar day (local, `YYYY-MM-DD`) this profile played, or null. */
export const firstPlayDay = (): string | null => firstDay.value

/** Record a day played; keeps the EARLIEST (idempotent, forward-only). */
export const noteFirstPlayDay = (day: string): void => {
  if (!DAY_RE.test(day)) return
  if (firstDay.value && firstDay.value <= day) return
  firstDay.value = day
  persist()
}

/** Test-only. */
export const __resetFeatureReveal = (): void => {
  revealed.value = new Set()
  seen.value = new Set()
  firstDay.value = null
}
