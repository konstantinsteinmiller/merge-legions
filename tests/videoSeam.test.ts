// The DEV seam the gameplay-video pipeline (tools/preview-video) drives Merge
// Legions through: a scenario stages a run at an exact state and fights a
// scripted opponent. Also the hook the dormant wave engine keeps for authored spawns.

import { describe, expect, it, vi } from 'vitest'
import { LEGION_RUN_KEY } from '@/keys'
import type { BattleSideSpec, RunState } from '@/game/legion/types'

type Video = {
  stage: (plan: Record<string, unknown>) => void
  fight: (plan: Record<string, unknown>) => boolean
  state: () => { phase: string; round: number; wins: number; lives: number; gold: number; bench: (string | null)[]; line: (string | null)[] }
}

const load = async () => {
  vi.resetModules()
  window.localStorage.clear()
  const state = await import('@/use/useEpicState')
  const legion = (await import('@/use/useLegionRun')).default()
  await import('@/dev/videoSeam')
  const video = (window as unknown as { __video: Video }).__video
  return { state, legion, video }
}

const PLAN = {
  round: 7, wins: 4, lives: 3, gold: 9, relics: ['meteor'],
  line: [['sky', 3], null, ['frost', 2]],
  bench: [['stone', 2]],
  offers: [{ unit: ['tide', 1], frozen: true }, { relic: 'heal' }]
}

describe('the gameplay-video seam', () => {
  it('stages a shop at exactly the planned state', async () => {
    const { legion, video } = await load()
    video.stage(PLAN)
    const s = video.state()
    expect(s).toMatchObject({ phase: 'shop', round: 7, wins: 4, lives: 3, gold: 9 })
    expect(s.line.slice(0, 3)).toEqual(['sky3', null, 'frost2'])
    expect(s.line.slice(3).every((u) => u === null)).toBe(true)
    expect(s.bench[0]).toBe('stone2')
    expect(s.bench.slice(1).every((u) => u === null)).toBe(true)
    const run = legion.run.value as RunState
    expect(run.relics).toEqual(['meteor'])
    expect(run.shop.offers.map((o) => [o.kind, o.frozen])).toEqual([['unit', true], ['relic', false]])
    // a believable past: one round per round played, as many won as the plan says
    expect(run.history.map((h) => h.outcome)).toEqual(['win', 'win', 'win', 'win', 'loss', 'loss'])
    // every unit is its own: no two share a uid, and the next one is free
    const uids = [...run.line, ...run.bench].flatMap((u) => (u ? [u.uid] : []))
    expect(new Set(uids).size).toBe(3)
    expect(run.nextUid).toBeGreaterThan(Math.max(...uids))
  })

  it('fights the scripted opponent: its units, its power, and a boss on the VS card', async () => {
    const { legion, video } = await load()
    video.stage({ ...PLAN, line: [] })
    expect(video.fight({ units: [['stone', 1]] })).toBe(false) // nobody to fight with
    expect(video.state().phase).toBe('shop')

    video.stage(PLAN)
    expect(video.fight({ name: 'Talon', trophies: 40, power: 1.6, units: [['stone', 3], null, { walker: 'slime', level: 2 }] })).toBe(true)
    expect(video.state().phase).toBe('battle')
    const foe = (legion.run.value as RunState).opponent!
    expect(foe).toMatchObject({ name: 'Talon', trophies: 40, banner: { kind: 'fighter' } })
    expect(foe.side as BattleSideSpec).toMatchObject({
      power: 1.6,
      units: [{ kind: 'fighter', family: 'stone', rank: 3 }, null, { kind: 'walker', walker: 'slime', level: 2 }]
    })

    video.stage(PLAN)
    expect(video.fight({ units: [{ boss: 'silver-dragon', level: 5 }] })).toBe(true)
    expect((legion.run.value as RunState).opponent!.banner).toEqual({ kind: 'boss', boss: 'silver-dragon' })
  })

  it('writes the staged run to the save, so the next save write cannot revert it', async () => {
    const { state, video } = await load()
    video.stage(PLAN)
    expect(state.getState<RunState>(LEGION_RUN_KEY)).toMatchObject({ round: 7, wins: 4, gold: 9 })
    const staged = video.state()
    state.setState('epic_coins', 5)
    // a cloud hydrate re-reads the run from the save
    const { saveDataVersion } = await import('@/use/useSaveStatus')
    saveDataVersion.value += 1
    await (await import('vue')).nextTick()
    expect(video.state()).toEqual(staged)
  })

  it('leaves a composed wave to the engine: no portal is pre-assigned there', async () => {
    const { composeWave } = await import('@/game/units')
    for (const w of [7, 12, 25, 40]) {
      for (const s of composeWave(w)) {
        expect(s.portal).toBeUndefined()
        expect(s.count).toBeUndefined()
      }
    }
  })
})

describe('the clean-feed flag', () => {
  it('is off unless the page asks for it', async () => {
    vi.resetModules()
    const { CLEAN_FEED } = await import('@/game/cleanFeed')
    expect(CLEAN_FEED).toBe(false)
  })
})
