/**
 * The late UI bundle (owner 2026-12-16): popups and result screens are not on
 * the first screen — a first-timer cannot even reach most of them before the
 * show-off battles are over, and the first result screen comes 10–15 s after
 * load. Each is its own lazy chunk (with its scoped CSS), all fetched at once —
 * in parallel, no idle wait — the moment the loading screen is gone, and mounted
 * from then on (`loaderGone`). Not one forced `manualChunks` bundle: Rollup then
 * pulls every shared dependency (the Vue runtime included) into it, and the
 * first load has to fetch it after all (measured: a 156 kB "late" chunk on the
 * critical path).
 *
 * The Armory is NOT in here: its own chunk, rendered only once the save has
 * unlocked it (MetaButtons, `featureVisible('armory')`).
 *
 * The loaders are shared with the components' `defineAsyncComponent`, so a
 * prefetch and a render are the same request.
 */
import { defineAsyncComponent, type Component } from 'vue'
import { whenLoaderGone } from '@/use/useLoaderGone'
import { preloadLateKit } from '@/use/useRuneKit'

export const loadRecapCard = () => import('@/components/legion/RecapCard.vue')
export const loadRunEndModal = () => import('@/components/legion/meta/RunEndModal.vue')
export const loadGarrisonReportModal = () => import('@/components/legion/meta/GarrisonReportModal.vue')
export const loadOptionsModal = () => import('@/components/organisms/OptionsModal.vue')
export const loadCodexModal = () => import('@/components/legion/meta/LegionCodexModal.vue')
export const loadAchievementsModal = () => import('@/components/organisms/AchievementsModal.vue')
export const loadBattlePass = () => import('@/components/organisms/BattlePass.vue')
export const loadDailyRewards = () => import('@/components/organisms/DailyRewards.vue')
export const loadLeaderboardModal = () => import('@/components/legion/meta/LeaderboardModal.vue')

const LATE_UI = [
  loadRecapCard, loadRunEndModal, loadGarrisonReportModal, loadOptionsModal,
  loadCodexModal, loadAchievementsModal, loadBattlePass, loadDailyRewards, loadLeaderboardModal
]

/** Vue's async wrapper: `__asyncLoader` is the wrapper's own load, which stores the resolved component. */
type AsyncWrapper = Component & { __asyncLoader?: () => Promise<unknown> }
const wrappers: AsyncWrapper[] = []
const resolveWrapper = (w: AsyncWrapper): void => { void w.__asyncLoader?.().catch(() => undefined) }

let started = false

/**
 * An async component on one of the loaders above (no loading/error UI: they
 * mount after it). The prefetch goes through the WRAPPER's own loader, not the
 * bare `import()`: only then does Vue keep the resolved component and render it
 * synchronously on first mount. A bare prefetch left the wrapper unresolved, so
 * the result screen's first mount rendered nothing for a tick and then popped in
 * (measured 2026-12-17).
 */
export const lateComponent = (load: () => Promise<{ default: Component }>): Component => {
  const w = defineAsyncComponent({ loader: load, suspensible: false }) as AsyncWrapper
  wrappers.push(w)
  if (started) resolveWrapper(w)
  return w
}

/**
 * Fetch the whole late bundle now: the chunks AND the painted art they wear (the
 * kit parts and icons the first screen does not load, the coach hand first —
 * `preloadLateKit`), all at once, so no popup pops in on first open. Idempotent;
 * a failed fetch retries at render.
 */
export const prefetchLateUi = (): void => {
  if (started) return
  started = true
  preloadLateKit()
  for (const load of LATE_UI) void load().catch(() => undefined)
  for (const w of wrappers) resolveWrapper(w)
}
void whenLoaderGone.then(prefetchLateUi)
