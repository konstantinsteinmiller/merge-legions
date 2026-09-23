/**
 * Installs the progressive-reveal RULES (`lessons/revealRules.ts`) against the
 * real game: the legion bus, the reveal store (`useFeatureReveal`), the pause /
 * modal / drag / discovery signals and the achievement toast.
 *
 * Called by `LessonLayer.vue`'s setup, so the scene needs no wiring of its own.
 * Idempotent; the returned function uninstalls (the layer calls it on unmount).
 */
import { watch } from 'vue'
import { onLegionEvent } from '@/game/legion/events'
import { featureVisible, revealFeature, firstPlayDay, noteFirstPlayDay } from '@/use/useFeatureReveal'
import { dragActive } from '@/use/useLegionDragState'
import { activeReveal } from '@/use/useTierReveal'
import { isAnyModalOpen } from '@/use/useModalState'
import { isAdShowing, isGamePaused } from '@/use/useGamePause'
import { createRevealRules, localDay, type RevealRules } from '@/use/lessons/revealRules'
import type { LessonWorld } from '@/use/lessons/world'

const TICK_MS = 250

let rules: RevealRules | null = null
let installed = false
let stopFns: Array<() => void> = []
let worldSource: () => LessonWorld | null = () => null

/** One rules instance per page: its sticky bus facts survive a layer remount. */
const ensureRules = (): RevealRules => {
  if (rules) return rules
  rules = createRevealRules({
    now: () => Date.now(),
    world: () => {
      try { return worldSource() } catch { return null }
    },
    visible: featureVisible,
    reveal: revealFeature,
    busy: () => dragActive.value || activeReveal.value !== null || isAnyModalOpen.value || isAdShowing.value || isGamePaused.value,
    paused: () => isGamePaused.value,
    today: () => localDay(),
    firstDay: firstPlayDay,
    noteFirstDay: noteFirstPlayDay
  })
  return rules
}

export const installFeatureRevealRules = (opts?: { world?: () => LessonWorld | null }): (() => void) => {
  if (opts?.world) worldSource = opts.world
  if (installed) return uninstallFeatureRevealRules
  installed = true
  const r = ensureRules()
  const offBus = onLegionEvent((e) => r.onEvent(e))
  const timer = setInterval(() => r.tick(), TICK_MS)
  stopFns = [offBus, () => clearInterval(timer)]

  // The first achievement unlock reveals the achievements button. Loaded
  // lazily: the lesson layer must not drag the meta graph into its own chunk.
  let alive = true
  stopFns.push(() => { alive = false })
  void import('@/use/useAchievements')
    .then((m) => {
      if (!alive) return
      const stop = watch(m.achievementToast, (v) => { if (v) r.noteAchievement() }, { immediate: true })
      stopFns.push(stop)
    })
    .catch(() => { /* no achievements module in this build — the rule simply never fires */ })

  r.tick()
  return uninstallFeatureRevealRules
}

export const uninstallFeatureRevealRules = (): void => {
  for (const f of stopFns) f()
  stopFns = []
  installed = false
}

/** Lab / QA: the rules instance (null until installed). */
export const featureRevealRules = (): RevealRules | null => rules
