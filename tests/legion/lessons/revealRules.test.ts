import { describe, expect, it } from 'vitest'
import type { FeatureId } from '@/game/legion/types'
import type { LegionEvent } from '@/game/legion/events'
import { createRevealRules, localDay } from '@/use/lessons/revealRules'
import type { LessonWorld } from '@/use/lessons/world'
import { world } from './helpers'

/**
 * ─── Progressive reveal: every rule of GDD §9, and the pacing between them ──
 *
 * A first-time player sees 3 cards, a bench, a line and FIGHT. Every other
 * control arrives when it becomes useful — one at a time, never mid-battle
 * (except the speed toggle, whose whole point is the battle), never under a
 * modal or a discovery reveal.
 */

const rig = (opts: { world?: LessonWorld | null; revealed?: FeatureId[]; today?: string; firstDay?: string | null } = {}) => {
  let t = 5_000_000
  let w: LessonWorld | null = opts.world === undefined ? world() : opts.world
  const visible = new Set<FeatureId>(opts.revealed ?? [])
  const order: { f: FeatureId; at: number }[] = []
  let first: string | null = opts.firstDay === undefined ? null : opts.firstDay
  let today = opts.today ?? '2026-09-23'
  const state = { busy: false, paused: false }
  const rules = createRevealRules({
    now: () => t,
    world: () => w,
    visible: (f) => visible.has(f),
    reveal: (f) => {
      if (visible.has(f)) return
      visible.add(f)
      order.push({ f, at: t })
      rules.onEvent({ type: 'featureRevealed', feature: f })
    },
    busy: () => state.busy,
    paused: () => state.paused,
    today: () => today,
    firstDay: () => first,
    noteFirstDay: (d) => { if (!first || d < first) first = d }
  })
  const advance = (ms: number): void => {
    for (let left = ms; left > 0; left -= 250) {
      t += Math.min(250, left)
      rules.tick()
    }
  }
  return {
    rules,
    advance,
    emit: (e: LegionEvent) => rules.onEvent(e),
    set: (nw: LessonWorld | null) => { w = nw },
    visible,
    order,
    state,
    setToday: (d: string) => { today = d },
    firstDay: () => first,
    now: () => t
  }
}

describe('a first-time player starts with nothing extra', () => {
  it('round 1 of run 1 reveals nothing at all', () => {
    const r = rig()
    r.advance(10_000)
    expect([...r.visible]).toEqual([])
  })
})

describe('speed — the 2nd battle starts', () => {
  it('pops in ~2 s INTO the second battle (battles may host this one reveal)', () => {
    const r = rig({ world: world({ phase: 'battle', round: 2 }) })
    r.emit({ type: 'fight', round: 2, opponent: 'bot' })
    r.advance(2000)
    expect(r.visible.has('speed')).toBe(false)
    r.advance(500)
    expect(r.visible.has('speed')).toBe(true)
  })
  it('not in the first battle', () => {
    const r = rig({ world: world({ phase: 'battle', round: 1 }) })
    r.emit({ type: 'fight', round: 1, opponent: 'scripted' })
    r.advance(10_000)
    expect(r.visible.has('speed')).toBe(false)
  })
  it('the battle clock stops while paused', () => {
    const r = rig({ world: world({ phase: 'battle', round: 2 }) })
    r.emit({ type: 'fight', round: 2, opponent: 'bot' })
    r.state.paused = true
    r.advance(5000)
    expect(r.visible.has('speed')).toBe(false)
  })
  it('any later run catches up (paced behind the urgent relics reveal)', () => {
    const r = rig({ world: world({ runIndex: 2 }) })
    r.advance(1500)
    expect(r.visible.has('speed')).toBe(true)
  })
})

describe('relics — run 1 round 3', () => {
  it('reveals during round 2\'s recap so round 3\'s shop can offer one — even under a modal', () => {
    const r = rig({ world: world({ phase: 'battle', round: 2 }) })
    r.advance(1000)
    expect(r.visible.has('relics')).toBe(false)
    r.set(world({ phase: 'recap', round: 2 }))
    r.state.busy = true
    r.advance(250)
    expect(r.visible.has('relics')).toBe(true)
  })
  it('not before', () => {
    const r = rig({ world: world({ phase: 'recap', round: 1 }) })
    r.advance(5000)
    expect(r.visible.has('relics')).toBe(false)
  })
})

describe('codex — the first discovery reveal ends', () => {
  it('waits out the discovery moment (busy), then pops', () => {
    const r = rig()
    r.state.busy = true // the full-screen NEW UNIT reveal is up
    r.emit({ type: 'discover', tier: 10 })
    r.advance(4000)
    expect(r.visible.has('codex')).toBe(false)
    r.state.busy = false
    r.advance(250)
    expect(r.visible.has('codex')).toBe(true)
  })
  it('a profile with a merged form (reload / hydration) catches up; a bought rank-1 form does not count', () => {
    const r1 = rig({ world: world({ profile: { runsStarted: 1, runsFinished: 0, trophies: 0, discovered: [101, 111, 121] } }) })
    r1.advance(2000)
    expect(r1.visible.has('codex')).toBe(false)
    const r2 = rig({ world: world({ profile: { runsStarted: 1, runsFinished: 0, trophies: 0, discovered: [101, 102] } }) })
    r2.advance(2000)
    expect(r2.visible.has('codex')).toBe(true)
  })
})

describe('league — the first round win', () => {
  it('pops in the recap after the first win', () => {
    const r = rig({ world: world({ phase: 'battle' }) })
    r.emit({ type: 'battleEnd', round: 1, outcome: 'win', boss: false })
    r.advance(2000)
    expect(r.visible.has('league')).toBe(false) // never during the battle
    r.set(world({ phase: 'recap', wins: 1 }))
    r.advance(250)
    expect(r.visible.has('league')).toBe(true)
  })
  it('the global rank follows the league badge after the first win (owner 2026-12-16)', () => {
    const r = rig({ world: world({ phase: 'battle' }) })
    r.emit({ type: 'battleEnd', round: 1, outcome: 'win', boss: false })
    r.set(world({ phase: 'recap', wins: 1 }))
    r.advance(4000)
    expect(r.visible.has('leaderboard')).toBe(true)
    const pops = r.order.filter((o) => o.f === 'league' || o.f === 'leaderboard').map((o) => o.f)
    expect(pops).toEqual(['league', 'leaderboard'])
  })
  it('a loss reveals nothing', () => {
    const r = rig({ world: world({ phase: 'recap' }) })
    r.emit({ type: 'battleEnd', round: 1, outcome: 'loss', boss: false })
    r.advance(3000)
    expect(r.visible.has('league')).toBe(false)
    expect(r.visible.has('leaderboard')).toBe(false)
  })
})

describe('reroll — run 1 round 6, or any later run', () => {
  it('pops just after round 6\'s shop has settled', () => {
    const r = rig({ world: world({ round: 6, wins: 3 }), revealed: ['speed', 'relics', 'league', 'leaderboard', 'codex'] })
    r.emit({ type: 'shopOpen', round: 6 })
    r.advance(250)
    expect(r.visible.has('reroll')).toBe(false)
    r.advance(500)
    expect(r.visible.has('reroll')).toBe(true)
  })
  it('round 5 is still too early', () => {
    const r = rig({ world: world({ round: 5, wins: 3 }), revealed: ['speed', 'relics', 'league', 'leaderboard'] })
    r.advance(3000)
    expect(r.visible.has('reroll')).toBe(false)
  })
})

describe('sell — run 2, or the first buy blocked by a full bench', () => {
  it('a full-bench block reveals it in run 1', () => {
    const r = rig({ world: world({ round: 4 }), revealed: ['speed', 'relics'] })
    r.emit({ type: 'buyBlocked', reason: 'gold' })
    r.advance(2000)
    expect(r.visible.has('sell')).toBe(false)
    r.emit({ type: 'buyBlocked', reason: 'full' })
    r.advance(250)
    expect(r.visible.has('sell')).toBe(true)
  })
  it('run 2 has it from the start', () => {
    const r = rig({ world: world({ runIndex: 2 }) })
    r.advance(9000)
    expect(r.visible.has('sell')).toBe(true)
    expect(r.visible.has('freeze')).toBe(false)
  })
})

describe('freeze — run 3', () => {
  it('only from the third run', () => {
    const r2 = rig({ world: world({ runIndex: 2 }) })
    r2.advance(10_000)
    expect(r2.visible.has('freeze')).toBe(false)
    const r3 = rig({ world: world({ runIndex: 3 }) })
    r3.advance(10_000)
    expect(r3.visible.has('freeze')).toBe(true)
  })
})

describe('achievements — the first achievement unlocks', () => {
  it('pops when the first achievement lands', () => {
    const r = rig()
    r.advance(2000)
    expect(r.visible.has('achievements')).toBe(false)
    r.rules.noteAchievement()
    r.advance(250)
    expect(r.visible.has('achievements')).toBe(true)
  })
})

describe('battle pass, leaderboard, garrison — the first run ends', () => {
  // (A player who won a round already has the rank from then — 'league' above;
  // a run with no win at all gets it here, in REVEAL_ORDER, after the league badge.)
  it('all three arrive after the run-end screen, one at a time', () => {
    const r = rig({ world: world({ phase: 'ended' }) })
    r.state.busy = true // the run-end modal
    r.emit({ type: 'runEnd', crowned: false, wins: 4, rounds: 9 })
    r.advance(3000)
    expect(r.visible.has('battlePass')).toBe(false)
    r.state.busy = false
    r.advance(4000)
    const pops = r.order.filter((o) => ['battlePass', 'leaderboard', 'garrison'].includes(o.f))
    expect(pops.map((o) => o.f)).toEqual(['leaderboard', 'battlePass', 'garrison'])
    for (let i = 1; i < pops.length; i++) expect(pops[i]!.at - pops[i - 1]!.at).toBeGreaterThanOrEqual(1200)
  })
  it('a profile with a finished run catches up', () => {
    const r = rig({ world: world({ runIndex: 1, profile: { runsStarted: 1, runsFinished: 1, trophies: 4, discovered: [] } }) })
    r.advance(6000)
    for (const f of ['battlePass', 'leaderboard', 'garrison'] as const) expect(r.visible.has(f)).toBe(true)
  })
})

describe('armory — the war chest can first afford an unlock, or the first run ends', () => {
  const starter = { runsStarted: 1, runsFinished: 0, trophies: 3, discovered: [], unlockedFamilies: ['ember', 'frost', 'stone', 'sky'] as const, unlockedRelics: ['meteor', 'heal', 'shieldCrest', 'warcry'] as const }
  const profile = { ...starter, unlockedFamilies: [...starter.unlockedFamilies], unlockedRelics: [...starter.unlockedRelics] }

  it('stays hidden while the war chest cannot buy anything (the cheapest unlock is 150)', () => {
    const r = rig({ world: world({ round: 2, warChest: 149, profile }) })
    r.advance(4000)
    expect(r.visible.has('armory')).toBe(false)
  })
  it('pops the moment the war chest can afford the cheapest unlock — before any run has ended', () => {
    const r = rig({ world: world({ round: 2, warChest: 149, profile }) })
    r.advance(1000)
    r.set(world({ round: 2, warChest: 150, profile }))
    r.advance(3000) // (behind the league + rank reveals this profile's trophies are due)
    expect(r.visible.has('armory')).toBe(true)
  })
  it('the first run end reveals it too (after the run-end screen, paced with the others)', () => {
    const r = rig({ world: world({ phase: 'ended', warChest: 20, profile }) })
    r.state.busy = true
    r.emit({ type: 'runEnd', crowned: false, wins: 4, rounds: 9 })
    r.advance(2000)
    expect(r.visible.has('armory')).toBe(false)
    r.state.busy = false
    r.advance(8000)
    expect(r.visible.has('armory')).toBe(true)
    const order = r.order.map((o) => o.f)
    expect(order.indexOf('armory')).toBeGreaterThan(order.indexOf('garrison'))
  })
  it('a profile with everything unlocked only gets it from a finished run', () => {
    const all = { ...profile, unlockedFamilies: ['ember', 'frost', 'stone', 'sky', 'void', 'curio', 'tide', 'wild'], unlockedRelics: ['meteor', 'heal', 'shieldCrest', 'warcry', 'reviveGuard', 'legionCall', 'executionersMark', 'soulPact'] } as typeof profile
    const r = rig({ world: world({ round: 2, warChest: 9999, profile: all }) })
    r.advance(4000)
    expect(r.visible.has('armory')).toBe(false)
  })
})

describe('dailyRewards — the second calendar day played', () => {
  it('records the first day played, and reveals on a later day', () => {
    const r = rig({ today: '2026-09-23' })
    expect(r.firstDay()).toBe('2026-09-23')
    r.advance(3000)
    expect(r.visible.has('dailyRewards')).toBe(false)
    r.setToday('2026-09-24')
    r.advance(1500)
    expect(r.visible.has('dailyRewards')).toBe(true)
  })
  it('a returning player (first day on record) gets it at boot', () => {
    const r = rig({ today: '2026-10-02', firstDay: '2026-09-23' })
    r.advance(1000)
    expect(r.visible.has('dailyRewards')).toBe(true)
  })
  it('localDay formats the local calendar day', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })
})

describe('pacing', () => {
  it('never two reveals in the same second — queued ~1.2 s apart', () => {
    const r = rig({ world: world({ runIndex: 3, round: 1 }) })
    r.advance(15_000)
    expect(r.order.length).toBeGreaterThan(3)
    for (let i = 1; i < r.order.length; i++) {
      const gap = r.order[i]!.at - r.order[i - 1]!.at
      if (r.order[i]!.f !== 'relics' && r.order[i - 1]!.f !== 'relics') expect(gap).toBeGreaterThanOrEqual(1200)
    }
  })

  it('never during a battle — except speed', () => {
    const r = rig({ world: world({ phase: 'battle', round: 2 }) })
    r.emit({ type: 'fight', round: 2, opponent: 'bot' })
    r.emit({ type: 'buyBlocked', reason: 'full' })
    r.rules.noteAchievement()
    r.advance(8000)
    expect([...r.visible]).toEqual(['speed'])
    r.set(world({ phase: 'recap', round: 2 }))
    r.advance(5000)
    expect(r.visible.has('sell')).toBe(true)
    expect(r.visible.has('achievements')).toBe(true)
  })

  it('holds everything while busy (drag / modal / ad / discovery reveal)', () => {
    const r = rig()
    r.state.busy = true
    r.rules.noteAchievement()
    r.advance(5000)
    expect(r.visible.size).toBe(0)
    r.state.busy = false
    r.advance(250)
    expect(r.visible.has('achievements')).toBe(true)
  })

  it('a feature revealed elsewhere (hydration) leaves the queue', () => {
    const r = rig({ world: world({ runIndex: 3 }) })
    r.rules.tick()
    r.visible.add('freeze')
    r.advance(250)
    expect(r.rules.queued()).not.toContain('freeze')
  })
})

describe('reveals go first', () => {
  it('pendingNow reports a reveal the instant it is due (before the rules tick)', () => {
    const r = rig({ world: world({ phase: 'battle' }) })
    r.advance(500)
    expect(r.rules.pendingNow()).toBe(false)
    r.emit({ type: 'battleEnd', round: 1, outcome: 'win', boss: false })
    expect(r.rules.pendingNow()).toBe(false) // league waits for the recap — never mid-battle
    r.set(world({ phase: 'recap', wins: 1 }))
    expect(r.rules.pendingNow()).toBe(true)
    r.advance(250)
    expect(r.visible.has('league')).toBe(true)
    // the global rank is next (it follows the league badge), then nothing
    expect(r.rules.pendingNow()).toBe(true)
    r.advance(1500)
    expect(r.visible.has('leaderboard')).toBe(true)
    expect(r.rules.pendingNow()).toBe(false)
  })
})
