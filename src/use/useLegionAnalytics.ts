/**
 * Feeds `LegionAnalytics` from the legion event bus, a clock, the player's presses and the page's lifecycle.
 * Poki builds only; installed once by `LegionScene`'s setup, before the boot events go out.
 */
import { watch } from 'vue'
import { LegionAnalytics } from '@/game/legion/analytics'
import { onLegionEvent, type LegionEvent } from '@/game/legion/events'
import { goldForRound, freeRerollRound, LINE_SIZE } from '@/game/legion/constants'
import { r3Variant } from '@/game/legion/bots'
import useLegionRun from '@/use/useLegionRun'
import { activeLessonId } from '@/use/useLessons'
import { isGamePaused, isVisibilityHidden, USES_PAGE_VISIBILITY } from '@/use/useGamePause'
import { emitPokiAnalytics } from '@/utils/pokiAnalytics'

const TICK_MS = 500
let installed = false

export const installLegionAnalytics = (emit = emitPokiAnalytics): (() => void) => {
  if (installed) return () => {}
  installed = true

  const legion = useLegionRun()
  const stats = new LegionAnalytics(emit)
  const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false
  let started = false
  /** The show-off prologue reports as round 0 (`R00`), so R01 stays 0.1.0's first real round. */
  const rd = (round: number): number => (legion.run.value.showOff ? 0 : round)

  /** Follows the run itself too, so a change no event announces (second chance, cloud hydrate) is still seen. */
  const sync = (): void => {
    const phase = legion.phase.value
    if (phase !== 'ended') stats.at(rd(legion.round.value), phase)
  }

  const onEvent = (e: LegionEvent): void => {
    switch (e.type) {
      case 'runStart':
        if (!started) { started = true; stats.sessionStart(touch, !e.resumed) }
        sync()
        break
      case 'shopOpen': {
        stats.at(rd(e.round), 'shop')
        // The round-3 A/B: from round 3 to 10 of the first run, every round reached per variant.
        const run = legion.run.value
        if (run.runIndex === 1 && e.round >= 3 && e.round <= 10) stats.abReach('r3', e.round, r3Variant(run.seed))
        break
      }
      case 'fight': stats.fight(rd(e.round), legion.run.value.showOff ? 1 : Math.max(0, 1 - legion.gold.value / goldForRound(legion.run.value.round))); break
      case 'battleEnd':
        stats.battleEnd(rd(e.round), e.outcome === 'win', legion.lastResult.value?.hpFrac.player ?? 0)
        break
      case 'lifeLost': {
        const last = legion.lastRound.value
        stats.death(last?.bossRound ? 'boss' : last?.outcome === 'draw' ? 'draw' : 'loss')
        break
      }
      case 'lossForgiven': stats.revive('forgiven'); break
      case 'buyBlocked': stats.blocked(e.reason); break
      case 'lessonDone': stats.lesson(e.lesson, 'done'); break
      case 'buy': if (e.via) stats.buy(rd(legion.round.value), e.via); break
      case 'introStart': stats.intro('start', e.mode); break
      case 'introSkip': stats.intro('skip', e.via); break
      case 'introEnd': stats.intro('end', e.how); break
      case 'runEnd': stats.runEnd(e.crowned); break
      // 0.6.1 "unsure" experiments (memory unsure-061-experiments)
      case 'recapAuto': stats.experiment('recap', e.round, e.how); break
      case 'bossTease': stats.experiment('boss', e.round, e.kind); break
      case 'fusionTease': stats.experiment('fusion', e.round, e.fusion); break
      case 'reroll': {
        const run = legion.run.value
        if (run.runIndex === 1 && run.round >= 2 && run.round <= 3) {
          stats.experiment('reroll', run.round, e.paidWith === 'free' ? (freeRerollRound(run.round) ? 'timed' : 'empty') : e.paidWith)
        }
        break
      }
    }
    if (e.type === 'fight' && legion.line.value.length >= LINE_SIZE) {
      stats.experiment('slot6', rd(e.round), legion.line.value[LINE_SIZE - 1] ? 'used' : 'empty')
    }
  }

  const offEvents = onLegionEvent(onEvent)
  const offLesson = watch(activeLessonId, (id) => { if (id) stats.lesson(id, 'shown') })
  const offChance = watch(() => legion.run.value.secondChanceUsed, (used) => { if (used) stats.revive('chance') })

  let last = performance.now()
  const timer = window.setInterval(() => {
    const now = performance.now()
    const dt = Math.min((now - last) / 1000, 1) // a throttled or suspended tab is not play
    last = now
    if (!started || isGamePaused.value) return // hidden, ad, modal
    sync()
    stats.play(dt)
  }, TICK_MS)

  const onInput = (): void => stats.input()
  const offHidden = watch(isVisibilityHidden, (hidden) => { if (hidden) stats.leave() })
  const onPageHide = (): void => stats.quit()
  window.addEventListener('pointerdown', onInput, true)
  window.addEventListener('keydown', onInput, true)
  if (USES_PAGE_VISIBILITY) window.addEventListener('pagehide', onPageHide)

  return () => {
    installed = false
    offEvents()
    offLesson()
    offChance()
    window.clearInterval(timer)
    window.removeEventListener('pointerdown', onInput, true)
    window.removeEventListener('keydown', onInput, true)
    offHidden()
    window.removeEventListener('pagehide', onPageHide)
  }
}
