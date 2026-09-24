import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

/**
 * ─── Learned lessons and revealed features only ever move FORWARD ──────────
 *
 * Both live inside `merge-legions_state`, which the save layer can swap under
 * us at any time (a cloud hydration landing after boot, an older snapshot from
 * another device). A completed lesson must never un-happen and a revealed
 * button must never vanish — and when the blob that arrives knows LESS than
 * memory, the union is written back so the next cloud push carries it.
 */

const load = async () => {
  vi.resetModules()
  window.localStorage.clear()
  const state = await import('@/use/useEpicState')
  state.__resetEpicState()
  const keys = await import('@/keys')
  const events = await import('@/game/legion/events')
  const lessons = await import('@/use/useLessons')
  const reveal = await import('@/use/useFeatureReveal')
  reveal.__resetFeatureReveal()
  lessons.__lessonEngine.reset()
  return { state, keys, events, lessons, reveal }
}

beforeEach(() => { window.localStorage.clear() })

describe('learned lessons', () => {
  it('a completion persists as LessonId[] under legion_lessons and announces lessonDone', async () => {
    const { state, keys, events, lessons } = await load()
    const off = lessons.installLessons({ world: () => null })
    const seen: string[] = []
    const stop = events.onLegionEvent((e) => { if (e.type === 'lessonDone') seen.push(e.lesson) })
    events.emitLegionEvent({ type: 'buy', unit: { family: 'ember', rank: 1 }, to: { zone: 'bench', index: 0 }, offerIndex: 0 })
    expect(lessons.isLessonLearned('buy')).toBe(true)
    expect(state.getState(keys.LEGION_LESSONS_KEY)).toEqual(['buy'])
    expect(seen).toEqual(['buy'])
    stop()
    off()
  })

  it('hydration unions in what the cloud knew', async () => {
    const { state, keys, lessons } = await load()
    lessons.__lessonEngine.merge(['buy'])
    state.setState(keys.LEGION_LESSONS_KEY, ['buy', 'merge', 'deploy'])
    await nextTick()
    expect([...lessons.learnedLessons.value].sort()).toEqual(['buy', 'deploy', 'merge'])
  })

  it('an OLDER snapshot never forgets a completion — and the union is written back', async () => {
    const { state, keys, lessons, events } = await load()
    const off = lessons.installLessons({ world: () => null })
    events.emitLegionEvent({ type: 'buy', unit: { family: 'ember', rank: 1 }, to: { zone: 'bench', index: 0 }, offerIndex: 0 })
    events.emitLegionEvent({ type: 'fight', round: 1, opponent: 'scripted' })
    // A stale cloud blob lands (knows only `buy`).
    window.localStorage.setItem(state.STATE_KEY, JSON.stringify({ [keys.LEGION_LESSONS_KEY]: ['buy'] }))
    state.reloadEpicState()
    await nextTick()
    await nextTick()
    expect(lessons.isLessonLearned('fight')).toBe(true)
    expect((state.getState(keys.LEGION_LESSONS_KEY) as string[]).sort()).toEqual(['buy', 'fight'])
    off()
  })

  it('reads the legacy object shape { learned } too, and ignores junk ids', async () => {
    const { state, keys, lessons } = await load()
    state.setState(keys.LEGION_LESSONS_KEY, { learned: ['traitHint', 42, 'nope', 'trait'] })
    await nextTick()
    expect(lessons.isLessonLearned('traitHint')).toBe(true)
    // 'trait' was retired (2026-09-24, the per-family trait sequence replaced it): dropped like junk.
    expect([...lessons.learnedLessons.value]).toEqual(['traitHint'])
  })
})

describe('revealed features + the first play day', () => {
  it('revealFeature persists and emits featureRevealed', async () => {
    const { state, keys, events, reveal } = await load()
    const seen: string[] = []
    const stop = events.onLegionEvent((e) => { if (e.type === 'featureRevealed') seen.push(e.feature) })
    reveal.revealFeature('speed')
    reveal.revealFeature('speed')
    expect(seen).toEqual(['speed'])
    expect(state.getState<{ revealed: string[] }>(keys.LEGION_REVEALS_KEY).revealed).toEqual(['speed'])
    expect(reveal.featureFresh('speed')).toBe(true)
    reveal.markFeatureSeen('speed')
    expect(reveal.featureFresh('speed')).toBe(false)
    stop()
  })

  it('an older cloud snapshot never hides a revealed button; the union is written back', async () => {
    const { state, keys, reveal } = await load()
    reveal.revealFeature('relics')
    reveal.revealFeature('league')
    window.localStorage.setItem(state.STATE_KEY, JSON.stringify({ [keys.LEGION_REVEALS_KEY]: { revealed: ['relics', 'codex'], seen: [] } }))
    state.reloadEpicState()
    await nextTick()
    await nextTick()
    expect(reveal.featureVisible('league')).toBe(true)
    expect(reveal.featureVisible('codex')).toBe(true)
    const blob = state.getState<{ revealed: string[] }>(keys.LEGION_REVEALS_KEY)
    expect([...blob.revealed].sort()).toEqual(['codex', 'league', 'relics'])
  })

  it('the first play day keeps the EARLIEST day on any device, and survives other writes', async () => {
    const { state, keys, reveal } = await load()
    reveal.noteFirstPlayDay('2026-09-23')
    reveal.noteFirstPlayDay('2026-09-25')
    expect(reveal.firstPlayDay()).toBe('2026-09-23')
    reveal.revealFeature('codex') // a later write keeps the day
    expect(state.getState<{ firstDay?: string }>(keys.LEGION_REVEALS_KEY).firstDay).toBe('2026-09-23')
    // A device that started earlier hydrates in.
    state.setState(keys.LEGION_REVEALS_KEY, { revealed: ['codex'], seen: [], firstDay: '2026-09-01' })
    await nextTick()
    expect(reveal.firstPlayDay()).toBe('2026-09-01')
    reveal.noteFirstPlayDay('not-a-day')
    expect(reveal.firstPlayDay()).toBe('2026-09-01')
  })
})
