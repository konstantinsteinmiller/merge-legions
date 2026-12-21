import { describe, expect, it } from 'vitest'
import { BENCH_SIZE, LINE_BASE } from '@/game/legion/constants'
import type { LessonId } from '@/game/legion/types'
import { LESSON_DEFS, LESSON_IDS } from '@/use/lessons/definitions'
import { ALL_FAMILY_ORDER } from '@/game/legion/families'
import { createLessonEngine } from '@/use/lessons/engine'
import { firstShop, harness, relicOffer, slots, u, unitOffer, world } from './helpers'

/**
 * ─── The lesson engine: WHICH lesson shows, WHEN, and when it retires ───────
 *
 * The look is LessonLayer's business; these pin the decisions, because those
 * are what a first-time player actually experiences: a lesson that talks over
 * a drag, shows two things at once, nags forever, re-teaches a veteran or never
 * appears is a broken onboarding however pretty the arc is.
 */

const allLessons: LessonId[] = [
  'buy', 'merge', 'mergeLine', 'deploy', 'fight', 'arrange', 'speed', 'meteor', 'relic',
  'soulPact', 'reroll', 'sell', 'freeze', 'hearts', 'crownPath', 'boss', 'benchFull',
  'traitHint', 'traitHint4', 'rank', 'rankOffer', 'rankBattle', 'armory', 'crossMerge',
  ...ALL_FAMILY_ORDER.map((f): LessonId => `traitOn-${f}`),
  ...ALL_FAMILY_ORDER.map((f): LessonId => `traitFx-${f}`)
]

describe('coverage', () => {
  it('defines every LessonId from the contract exactly once', () => {
    expect([...LESSON_IDS].sort()).toEqual([...allLessons].sort())
    expect(new Set(LESSON_IDS).size).toBe(LESSON_IDS.length)
  })
  it('every lesson either completes on a bus event or by itself', () => {
    for (const d of LESSON_DEFS) expect(!!d.doneOn || !!d.autoMs).toBe(true)
  })
})

describe('buy — the very first beat', () => {
  it('beckons the first affordable card with an arc to the first empty bench slot', () => {
    const h = harness()
    h.advance(1000)
    const a = h.engine.active.value
    expect(a?.id).toBe('buy')
    expect(a?.plan.beckon?.[0]?.anchor).toBe('shop-card-0')
    expect(a?.plan.arcs?.[0]).toMatchObject({ from: 'shop-card-0', to: 'bench-0' })
    expect(a?.plan.arcs?.[0]?.echo).toEqual({ kind: 'unit', tier: 101 })
  })

  it('retires the instant the player buys, emits lessonDone and persists', () => {
    // (After the first three rounds: inside them the shop hints keep coming back — see below.)
    const h = harness({ world: { ...firstShop(), round: 4 } })
    h.advance(250)
    h.emit({ type: 'buy', unit: u('ember'), to: { zone: 'bench', index: 0 }, offerIndex: 0 })
    expect(h.activeId()).toBeNull()
    expect(h.engine.isLearned('buy')).toBe(true)
    expect(h.saved()).toContain('buy')
    expect(h.events.some((e) => e.type === 'lessonDone' && e.lesson === 'buy')).toBe(true)
  })

  it('skips cards that are sold, unaffordable or not on screen', () => {
    const h = harness({
      world: world({ gold: 3, offers: [unitOffer(1, 'ember', 1, 3, { sold: true }), unitOffer(2, 'frost', 1, 4), unitOffer(3, 'stone')] })
    })
    h.anchorsOff.add('shop-card-2')
    h.advance(1000)
    expect(h.activeId()).toBeNull()
    h.anchorsOff.clear()
    h.advance(250)
    expect(h.engine.active.value?.plan.beckon?.[0]?.anchor).toBe('shop-card-2')
  })
})

describe('quiet rules', () => {
  it('waits for ~0.9 s of hand idle and hides the moment the hand touches', () => {
    const h = harness()
    h.touch()
    h.advance(750)
    expect(h.activeId()).toBeNull()
    h.advance(250)
    expect(h.activeId()).toBe('buy')
    h.touch()
    expect(h.activeId()).toBeNull()
    h.advance(1000)
    expect(h.activeId()).toBe('buy')
  })

  it('hides while blocked (drag, discovery reveal, modal, ad, pause) and returns after', () => {
    const h = harness()
    h.advance(1000)
    expect(h.activeId()).toBe('buy')
    h.state.blocked = true
    h.advance(250)
    expect(h.activeId()).toBeNull()
    h.state.blocked = false
    // A beat after the blocker clears (the reveal queue pops first, the eye re-settles).
    h.advance(250)
    expect(h.activeId()).toBeNull()
    h.advance(500)
    expect(h.activeId()).toBe('buy')
  })

  it('gives a feature reveal pop ~1.1 s of stage to itself', () => {
    const h = harness()
    h.emit({ type: 'featureRevealed', feature: 'codex' })
    h.advance(1000)
    expect(h.activeId()).toBeNull()
    h.advance(250)
    expect(h.activeId()).toBe('buy')
  })

  it('holds back while a feature reveal is about to pop (the pop goes first)', () => {
    let pending = true
    const h = harness()
    const e2 = createLessonEngine({
      now: () => h.now(), world: () => h.w(), has: () => true, blocked: () => false, paused: () => false,
      lastInteractionAt: () => 0, featureVisible: () => false, firstTimerKnown: () => true,
      load: () => [], save: () => {}, emit: () => {}, bootDelayMs: 0, revealPending: () => pending
    })
    h.advance(1000)
    e2.tick()
    expect(e2.active.value).toBeNull()
    pending = false
    e2.tick()
    expect(e2.active.value?.id).toBe('buy')
  })

  it('lets the scene settle before the first lesson (boot delay), idle counted from the page start', () => {
    const h = harness({ bootDelayMs: 1500 })
    h.advance(1250)
    expect(h.activeId()).toBeNull()
    h.advance(250)
    expect(h.activeId()).toBe('buy')
  })

  it('idle is measured from the player being here, not from epoch 0 (a fresh load is not a stall)', () => {
    const h = harness({ bootDelayMs: 0 })
    h.advance(250)
    expect(h.activeId()).toBeNull()
    h.advance(750)
    expect(h.activeId()).toBe('buy')
  })

  it('shows one lesson at a time, highest priority first', () => {
    // Twins on the bench AND an empty line: merge outranks deploy.
    const h = harness({ world: world({ gold: 4, bench: slots(BENCH_SIZE, { 0: u('ember'), 1: u('ember') }) }) })
    h.advance(1000)
    expect(h.activeId()).toBe('merge')
  })
})

describe('silent pre-learning — doing it unprompted means never being taught', () => {
  it('a player who merges before the merge lesson shows never sees it', () => {
    const h = harness({ world: world({ round: 4, bench: slots(BENCH_SIZE, { 0: u('ember') }) }), learned: ['buy'] })
    h.emit({ type: 'merge', result: u('ember', 2), at: { zone: 'bench', index: 0 }, discovered: true })
    expect(h.engine.isLearned('merge')).toBe(true)
    h.setWorld(world({ round: 4, bench: slots(BENCH_SIZE, { 0: u('ember'), 1: u('ember') }) }))
    h.advance(2000)
    expect(h.activeId()).not.toBe('merge')
  })

  it('dragging a shop card straight into the line counts as knowing deploy', () => {
    const h = harness({ world: { ...firstShop(), round: 4 } })
    h.emit({ type: 'buy', unit: u('ember'), to: { zone: 'line', index: 0 }, offerIndex: 0 })
    expect(h.engine.isLearned('buy')).toBe(true)
    expect(h.engine.isLearned('deploy')).toBe(true)
  })

  it('benchFull does NOT pre-learn from an ordinary merge (it teaches the way out of a jam)', () => {
    const h = harness()
    h.emit({ type: 'merge', result: u('ember', 2), at: { zone: 'bench', index: 0 }, discovered: false })
    expect(h.engine.isLearned('benchFull')).toBe(false)
  })
})

describe('first-timer detection', () => {
  it('holds the basics until the cloud read has had its say', () => {
    const h = harness({ known: false })
    h.advance(1500)
    expect(h.activeId()).toBeNull()
    h.state.known = true
    h.advance(250)
    expect(h.activeId()).toBe('buy')
  })

  it('never re-teaches the basics to a veteran — they retire silently once known', () => {
    const vet = world({ ...firstShop(), runIndex: 3, profile: { runsStarted: 3, runsFinished: 2, trophies: 40, discovered: [1, 10] } })
    const h = harness({ world: vet })
    h.advance(250)
    for (const id of ['buy', 'merge', 'mergeLine', 'deploy', 'fight'] as const) expect(h.engine.isLearned(id)).toBe(true)
    expect(h.activeId()).toBeNull()
  })

  it('a veteran that turns up late (cloud hydration) retires a basic that was already showing', () => {
    const h = harness()
    h.advance(1000)
    expect(h.activeId()).toBe('buy')
    h.setWorld({ ...firstShop(), runIndex: 2, profile: { runsStarted: 2, runsFinished: 1, trophies: 5, discovered: [] } })
    h.advance(250)
    expect(h.activeId()).toBeNull()
    expect(h.engine.isLearned('buy')).toBe(true)
  })

  it('earned-feature lessons still teach a veteran who has never seen them', () => {
    const h = harness({
      world: world({ runIndex: 2, profile: { runsStarted: 2, runsFinished: 1, trophies: 3, discovered: [] }, offers: [relicOffer(9, 'warcry')] }),
      features: ['relics']
    })
    h.advance(1000)
    expect(h.activeId()).toBe('relic')
  })
})

describe('merge', () => {
  it('twin-pulses both units and arcs the bench twin onto the line twin', () => {
    const h = harness({
      learned: ['buy'],
      world: world({ gold: 1, line: slots(LINE_BASE, { 0: u('ember') }), bench: slots(BENCH_SIZE, { 3: u('ember') }) })
    })
    h.advance(1000)
    const a = h.engine.active.value
    expect(a?.id).toBe('mergeLine')
    expect(a?.plan.beckon?.map((b) => b.mode)).toEqual(['twin', 'twin'])
    expect(a?.plan.arcs?.[0]).toMatchObject({ from: 'bench-3', to: 'line-0' })
    // The demo carries the diamonds it ranks up: rank 1 → two rows of one fuse into two.
    expect(a?.plan.arcs?.[0]?.demo?.pips?.from).toBe(1)
    h.emit({ type: 'merge', result: u('ember', 2), at: { zone: 'line', index: 0 }, discovered: true })
    expect(h.activeId()).toBeNull()
  })

  it('a first-timer is taught BOTH merges: one on the line does not retire the bench one', () => {
    const h = harness({ learned: ['buy'], world: world({ round: 4, gold: 0, bench: slots(BENCH_SIZE, { 0: u('ember'), 1: u('ember') }) }) })
    h.emit({ type: 'merge', result: u('ember', 2), at: { zone: 'line', index: 0 }, discovered: true })
    expect(h.engine.isLearned('mergeLine')).toBe(true)
    expect(h.engine.isLearned('merge')).toBe(false)
    h.advance(1000)
    expect(h.activeId()).toBe('merge')
    expect(h.engine.active.value?.plan.arcs?.[0]).toMatchObject({ from: 'bench-1', to: 'bench-0' })
    h.emit({ type: 'merge', result: u('ember', 2), at: { zone: 'bench', index: 0 }, discovered: false })
    expect(h.engine.isLearned('merge')).toBe(true)
  })

  it('repeats until done — ignoring it never retires it, it is back right after the hand rests', () => {
    const h = harness({ learned: ['buy'], world: world({ gold: 0, bench: slots(BENCH_SIZE, { 0: u('ember'), 1: u('ember') }) }) })
    for (let i = 0; i < 12; i++) {
      h.advance(4000)
      expect(h.activeId()).toBe('merge')
      h.touch()
    }
    expect(h.engine.isLearned('merge')).toBe(false)
  })

  it('never suggests merging capstones', () => {
    const h = harness({ learned: ['buy'], world: world({ gold: 0, bench: slots(BENCH_SIZE, { 0: u('ember', 10), 1: u('ember', 10) }) }) })
    h.advance(1000)
    expect(h.activeId()).not.toBe('merge')
  })
})

describe('deploy', () => {
  it('arcs the best bench unit to the FRONT-most empty line slot, which glows', () => {
    const h = harness({
      learned: ['buy', 'merge', 'mergeLine'],
      world: world({ round: 4, gold: 1, bench: slots(BENCH_SIZE, { 0: u('frost'), 2: u('ember', 2) }), line: slots(LINE_BASE, { 0: u('stone') }) })
    })
    h.advance(1000)
    const a = h.engine.active.value
    expect(a?.id).toBe('deploy')
    expect(a?.plan.arcs?.[0]).toMatchObject({ from: 'bench-2', to: 'line-1' })
    // the pad disc itself is framed (playtest 0.6.0), and a ghost holds on it
    expect(a?.plan.beckon?.find((b) => b.anchor === 'line-1~pad')?.mode).toBe('slot')
    expect(a?.plan.arcs?.[0]?.hold).toBe(true)
    h.emit({ type: 'place', unit: u('ember', 2), to: { zone: 'line', index: 1 } })
    expect(h.engine.isLearned('deploy')).toBe(true)
  })

  it('teaches the first merge as a buy: the twin card is dragged onto the owned unit', () => {
    const h = harness({
      learned: ['buy'],
      world: world({ round: 4, gold: 7, bench: slots(BENCH_SIZE, { 0: u('ember') }), offers: [unitOffer(1, 'ember', 1, 3, { sold: true }), unitOffer(2, 'ember'), unitOffer(3, 'ember')] })
    })
    h.advance(1000)
    const a = h.engine.active.value
    expect(a?.id).toBe('merge')
    const arc = a?.plan.arcs?.[0]
    expect(arc?.from).toBe('shop-card-1')
    expect(arc?.to).toBe('bench-0')
    expect(arc?.demo?.result).toBeTruthy()
    // A card source: the demo carries a ghost of the card itself.
    expect(arc?.demo?.card).toBe(true)
    h.emit({ type: 'merge', result: { family: 'ember', rank: 2 }, at: { zone: 'bench', index: 0 }, discovered: false })
    expect(h.engine.isLearned('merge')).toBe(true)
  })

  it('gives the player room to buy the twin first (longer idle while a twin is buyable)', () => {
    const h = harness({
      learned: ['buy', 'merge', 'mergeLine'],
      world: world({ gold: 7, bench: slots(BENCH_SIZE, { 0: u('ember') }), offers: [unitOffer(1, 'ember', 1, 3, { sold: true }), unitOffer(2, 'ember'), unitOffer(3, 'ember')] })
    })
    h.advance(1500)
    expect(h.activeId()).toBeNull()
    h.advance(1500)
    expect(h.activeId()).toBe('deploy')
  })
})

describe('fight', () => {
  it('bounces (no halo, no ripple) once the line holds a unit and shopping is done', () => {
    const h = harness({ learned: ['buy', 'merge', 'mergeLine', 'deploy'], world: world({ gold: 1, line: slots(LINE_BASE, { 0: u('ember', 2) }) }) })
    h.advance(1000)
    const a = h.engine.active.value
    expect(a?.id).toBe('fight')
    expect(a?.plan.beckon?.[0]).toMatchObject({ anchor: 'fight-btn', mode: 'bounce', halo: false })
    expect(a?.plan.ripples ?? []).toHaveLength(0)
    h.emit({ type: 'fight', round: 1, opponent: 'scripted' })
    expect(h.engine.isLearned('fight')).toBe(true)
  })

  it('stays quiet while there is still gold and something to buy — unless the player stalls 5 s', () => {
    const h = harness({
      learned: ['buy', 'merge', 'mergeLine', 'deploy'],
      world: world({ gold: 7, line: slots(LINE_BASE, { 0: u('ember') }), offers: [unitOffer(1, 'frost')] })
    })
    h.advance(4500)
    expect(h.activeId()).toBeNull()
    h.advance(750)
    expect(h.activeId()).toBe('fight')
  })

  it('never fights an empty line', () => {
    const h = harness({ learned: ['buy', 'merge', 'mergeLine', 'deploy'], world: world({ gold: 0 }) })
    h.advance(6000)
    expect(h.activeId()).toBeNull()
  })
})

describe('arrange', () => {
  // a ranged Frost in the front row, a melee Ember waiting in the back row (slot 3)
  const rangedFront = world({ gold: 0, line: slots(LINE_BASE, { 0: u('frost'), 3: u('ember') }) })
  const basics: LessonId[] = ['buy', 'merge', 'mergeLine', 'deploy', 'fight']

  it('shows a soft swap arc between a ranged unit in front and a melee unit behind', () => {
    const h = harness({ learned: basics, world: rangedFront })
    h.advance(2000)
    const a = h.engine.active.value
    expect(a?.id).toBe('arrange')
    expect(a?.plan.arcs?.map((x) => [x.from, x.to, !!x.soft])).toEqual([['line-0', 'line-3', true], ['line-3', 'line-0', true]])
    h.emit({ type: 'move', from: { zone: 'line', index: 0 }, to: { zone: 'line', index: 3 }, swapped: true })
    expect(h.engine.isLearned('arrange')).toBe(true)
  })

  it('never nags: an exposure lasts at most 7 s, and 3 ignored exposures retire it', () => {
    const h = harness({ learned: basics, world: rangedFront })
    h.advance(2000)
    expect(h.activeId()).toBe('arrange')
    h.advance(7000)
    expect(h.activeId()).toBeNull() // show cap hit — waits for the next touch
    h.advance(5000)
    expect(h.activeId()).toBeNull()
    for (let i = 0; i < 2; i++) {
      h.touch()
      h.advance(2000)
      expect(h.activeId()).toBe('arrange')
      h.advance(1500)
    }
    h.touch()
    expect(h.engine.isLearned('arrange')).toBe(true)
  })

  it('a melee front line is fine — no hint', () => {
    const h = harness({ learned: basics, world: world({ gold: 0, line: slots(LINE_BASE, { 0: u('stone'), 1: u('frost') }) }) })
    h.advance(3000)
    expect(h.activeId()).not.toBe('arrange')
  })
})

describe('battle lessons', () => {
  const inBattle = world({ phase: 'battle', round: 2, relics: [] })

  it('speed: ~3 s into a battle, once the toggle is revealed', () => {
    const h = harness({ world: inBattle, features: ['speed'], learned: ['crownPath'] })
    h.emit({ type: 'fight', round: 2, opponent: 'bot' })
    h.advance(2500)
    expect(h.activeId()).toBeNull()
    h.advance(750)
    expect(h.activeId()).toBe('speed')
    h.emit({ type: 'battleSpeed', speed: 2 })
    expect(h.engine.isLearned('speed')).toBe(true)
  })

  it('speed: the battle clock stops while paused', () => {
    const h = harness({ world: inBattle, features: ['speed'] })
    h.emit({ type: 'fight', round: 2, opponent: 'bot' })
    h.state.paused = true
    h.advance(5000)
    expect(h.engine.battleClock()).toBe(0)
  })

  it('speed: a player already at 2× knows it', () => {
    const h = harness({ world: world({ phase: 'battle', speed: 2 }), features: ['speed'] })
    h.advance(250)
    expect(h.engine.isLearned('speed')).toBe(true)
  })

  it('meteor: only inside the window where a tap still beats the 6 s auto-cast', () => {
    const h = harness({ world: world({ phase: 'battle', relics: ['meteor'] }) })
    h.emit({ type: 'fight', round: 4, opponent: 'bot' })
    h.advance(1000)
    expect(h.activeId()).toBeNull()
    h.advance(500)
    expect(h.activeId()).toBe('meteor')
    expect(h.engine.active.value?.plan.sparks?.[0]?.tone).toBe('ember')
    h.advance(4500)
    expect(h.activeId()).toBeNull()
    expect(h.engine.isLearned('meteor')).toBe(false)
  })
})

describe('earned-feature lessons', () => {
  const basics: LessonId[] = ['buy', 'merge', 'mergeLine', 'deploy', 'fight']

  it('relic: glints gold and arcs the skill into the first empty slot of the bar', () => {
    const h = harness({ learned: basics, features: ['relics'], world: world({ round: 3, offers: [unitOffer(1, 'ember'), relicOffer(2, 'warcry')] }) })
    h.advance(1000)
    const a = h.engine.active.value
    expect(a?.id).toBe('relic')
    expect(a?.plan.glints?.[0]).toEqual({ anchor: 'shop-relic', tone: 'gold' })
    expect(a?.plan.arcs?.[0]).toMatchObject({ from: 'shop-relic', to: 'relic-slot-0', echo: { kind: 'art', key: 'spell-warcry' } })
    expect(a?.plan.beckon).toContainEqual({ anchor: 'relic-slot-0', color: expect.any(String), mode: 'slot' })
    h.emit({ type: 'relicBuy', relic: 'warcry' })
    expect(h.engine.isLearned('relic')).toBe(true)
  })

  it('relic: silent while the feature is still hidden', () => {
    const h = harness({ learned: basics, world: world({ offers: [relicOffer(2, 'warcry')] }) })
    h.advance(2000)
    expect(h.activeId()).toBeNull()
  })

  it('soulPact: arcs the pact card onto the best unit', () => {
    const h = harness({
      learned: basics,
      features: ['relics'],
      world: world({ gold: 6, line: slots(LINE_BASE, { 0: u('ember', 3) }), bench: slots(BENCH_SIZE, { 0: u('frost') }), offers: [relicOffer(4, 'soulPact')] })
    })
    h.advance(1000)
    const a = h.engine.active.value
    expect(a?.id).toBe('soulPact')
    expect(a?.plan.arcs?.[0]).toMatchObject({ from: 'shop-relic', to: 'line-0' })
    h.emit({ type: 'soulPact', copied: u('ember', 3), replaced: u('frost') })
    expect(h.engine.isLearned('soulPact')).toBe(true)
  })

  it('reroll: the ghost hand presses the button and the cards turn over (round 4 scene)', () => {
    const h = harness({
      learned: [...basics, 'arrange'],
      features: ['reroll'],
      world: world({ round: 4, gold: 2, line: slots(LINE_BASE, { 0: u('stone') }), offers: [unitOffer(1, 'sky'), unitOffer(1, 'ember')] })
    })
    h.advance(1750)
    const plan = h.engine.active.value?.plan
    expect(h.activeId()).toBe('reroll')
    expect(plan?.beckon?.[0]).toMatchObject({ anchor: 'reroll-btn', mode: 'still' })
    expect(plan?.moment).toMatchObject({ kind: 'reroll', button: 'reroll-btn', cards: ['shop-card-0', 'shop-card-1'] })
    h.emit({ type: 'reroll', paidWith: 'gold' })
    expect(h.engine.isLearned('reroll')).toBe(true)
  })

  it('reroll: quiet without gold — unless the shop\'s free rotation is up', () => {
    const offers = [unitOffer(1, 'sky')]
    const broke = harness({ learned: [...basics, 'arrange'], features: ['reroll'], world: world({ round: 4, gold: 0, line: slots(LINE_BASE, { 0: u('stone') }), offers }) })
    broke.advance(3000)
    expect(broke.activeId()).not.toBe('reroll')
    const free = harness({ learned: [...basics, 'arrange', 'boss'], features: ['reroll'], world: world({ round: 5, gold: 0, line: slots(LINE_BASE, { 0: u('stone') }), offers }) })
    free.advance(3000)
    expect(free.activeId()).toBe('reroll')
  })

  it('sell: a full bench turns the shop into a coin zone and arcs the weakest unit into it', () => {
    const bench = slots(BENCH_SIZE, Object.fromEntries(Array.from({ length: BENCH_SIZE }, (_, i) => [i, u((['ember', 'frost', 'stone', 'sky'] as const)[i % 4], 2 + (i >> 2))])))
    bench[5] = u('sky', 1)
    const line = slots(LINE_BASE, { 0: u('ember', 4), 1: u('frost', 4), 2: u('stone', 4), 3: u('sky', 4), 4: u('void', 3) })
    // (the ember / frost pair would also cross-merge: that lesson is learned here)
    const h = harness({ learned: [...basics, 'crossMerge'], features: ['sell'], world: world({ round: 8, gold: 5, bench, line }) })
    h.advance(1000)
    const a = h.engine.active.value
    expect(a?.id).toBe('sell')
    expect(a?.plan.zones?.[0]).toEqual({ anchor: 'shop-area', tone: 'coin' })
    expect(a?.plan.arcs?.[0]).toMatchObject({ from: 'bench-5', to: 'shop-area' })
    h.emit({ type: 'sell', unit: u('sky', 1), gold: 1 })
    expect(h.engine.isLearned('sell')).toBe(true)
  })

  it('freeze (roadmap #13): the first shop with the snowflake plays the demo on the best card, gold or not', () => {
    const h = harness({
      learned: [...basics, 'arrange', 'reroll', 'rankOffer'],
      features: ['freeze'],
      // 10 gold: the old lesson waited for the gold to be spent and never showed here.
      world: world({ runIndex: 3, gold: 10, line: slots(LINE_BASE, { 0: u('stone', 2) }), offers: [unitOffer(1, 'sky', 1), unitOffer(2, 'stone', 2), unitOffer(3, 'ember', 1)] })
    })
    h.advance(1750)
    const a = h.engine.active.value
    expect(a?.id).toBe('freeze')
    expect(a?.plan.glints?.[0]).toEqual({ anchor: 'freeze-1', tone: 'ice' })
    // The demo: tap this pill, frost this card, turn the other two over.
    expect(a?.plan.moment).toEqual({ kind: 'freeze', button: 'freeze-1', card: 'shop-card-1', others: ['shop-card-0', 'shop-card-2'] })
    expect(a?.plan.requires).toEqual(['freeze-1', 'shop-card-1'])
    h.emit({ type: 'freeze', offerIndex: 1, frozen: true })
    expect(h.engine.isLearned('freeze')).toBe(true)
  })
})

describe('moments', () => {
  it('hearts (lost): the emptied heart cracks, then it retires by itself', () => {
    const h = harness({ learned: ['buy', 'merge', 'mergeLine', 'deploy', 'fight'], world: world({ phase: 'recap', lives: 4 }) })
    h.emit({ type: 'lifeLost', lives: 4 })
    h.advance(250)
    const a = h.engine.active.value
    expect(a?.id).toBe('hearts')
    expect(a?.plan.moment).toMatchObject({ kind: 'heart', variant: 'lost', anchor: 'hearts#4' })
    h.advance(3500)
    expect(h.engine.isLearned('hearts')).toBe(true)
  })

  it('hearts (forgiven): the crack heals', () => {
    const h = harness({ world: world({ phase: 'recap', lives: 5 }) })
    h.emit({ type: 'lossForgiven' })
    h.advance(250)
    expect(h.engine.active.value?.plan.moment).toMatchObject({ kind: 'heart', variant: 'forgiven', anchor: 'hearts#4' })
  })

  it('hearts: nothing without the event (a loss is not a lesson until it happens)', () => {
    const h = harness({ learned: ['buy', 'merge', 'mergeLine', 'deploy', 'fight'], world: world({ phase: 'recap', lives: 4 }) })
    h.advance(2000)
    expect(h.activeId()).toBeNull()
  })

  it('crownPath: the first win flies a spark from the arena into its pip', () => {
    const h = harness({ world: world({ phase: 'recap', wins: 1 }) })
    h.emit({ type: 'battleEnd', round: 1, outcome: 'win', boss: false })
    h.advance(250)
    expect(h.engine.active.value?.plan.moment).toMatchObject({ kind: 'crown', from: 'line-0', to: 'wins#0' })
    h.advance(3000)
    expect(h.engine.isLearned('crownPath')).toBe(true)
  })

  it('crownPath: a loss arms nothing', () => {
    const h = harness({ world: world({ phase: 'recap' }) })
    h.emit({ type: 'battleEnd', round: 1, outcome: 'loss', boss: false })
    expect(h.engine.pendingOf('crownPath')).toBeNull()
  })

  it('boss: the first boss round looms a silhouette in the portal, then retires', () => {
    const h = harness({ learned: ['buy', 'merge', 'mergeLine', 'deploy', 'fight'], world: world({ round: 5, gold: 10, line: slots(LINE_BASE, { 0: u('ember', 3) }) }) })
    h.advance(1000)
    expect(h.engine.active.value?.plan.moment).toEqual({ kind: 'boss', boss: 'slime-tower' })
    h.advance(4500)
    expect(h.engine.isLearned('boss')).toBe(true)
  })

  it('benchFull: a blocked buy points at the twins, and a merge clears it', () => {
    const bench = slots(BENCH_SIZE, Object.fromEntries(Array.from({ length: BENCH_SIZE }, (_, i) => [i, u('ember', 1 + (i % 4))])))
    const line = slots(LINE_BASE, { 0: u('stone', 3), 1: u('frost', 3), 2: u('sky', 3), 3: u('stone', 2), 4: u('sky', 2) })
    const h = harness({ learned: ['buy', 'merge', 'mergeLine', 'deploy', 'fight'], world: world({ gold: 5, bench, line }) })
    h.advance(1000)
    expect(h.activeId()).not.toBe('benchFull')
    h.emit({ type: 'buyBlocked', reason: 'full' })
    h.advance(750)
    const a = h.engine.active.value
    expect(a?.id).toBe('benchFull')
    expect(a?.plan.beckon?.every((b) => b.mode === 'twin')).toBe(true)
    h.emit({ type: 'merge', result: u('ember', 2), at: { zone: 'bench', index: 0 }, discovered: false })
    expect(h.engine.isLearned('benchFull')).toBe(true)
  })

  it('benchFull: a gold-blocked buy is not a full bench', () => {
    const h = harness()
    h.emit({ type: 'buyBlocked', reason: 'gold' })
    expect(h.engine.pendingOf('benchFull')).toBeNull()
  })
})

describe('the first run: buy → merge → deploy → fight inside ~15 s (GDD §8)', () => {
  it('chains seamlessly for a player who follows the light', () => {
    const h = harness({ bootDelayMs: 700 })
    const seen: Record<string, number> = {}
    const t0 = h.now()
    const watchFor = (ms: number): void => {
      for (let i = 0; i < ms; i += 250) {
        h.advance(250)
        const id = h.activeId()
        if (id && seen[id] === undefined) seen[id] = h.now() - t0
      }
    }
    const offers = [unitOffer(1, 'ember'), unitOffer(2, 'ember'), unitOffer(3, 'ember')]

    watchFor(2500)
    expect(seen.buy).toBeLessThanOrEqual(1000)
    // t≈2.5 s: taps the beckoning card.
    h.touch()
    h.emit({ type: 'buy', unit: u('ember'), to: { zone: 'bench', index: 0 }, offerIndex: 0 })
    offers[0] = { ...offers[0]!, sold: true }
    h.setWorld(world({ gold: 7, offers: [...offers], bench: slots(BENCH_SIZE, { 0: u('ember') }) }))
    watchFor(1000)
    // t≈3.5 s: buys a second one (the glowing arc showed where they land).
    h.touch()
    h.emit({ type: 'buy', unit: u('ember'), to: { zone: 'bench', index: 1 }, offerIndex: 1 })
    offers[1] = { ...offers[1]!, sold: true }
    h.setWorld(world({ gold: 4, offers: [...offers], bench: slots(BENCH_SIZE, { 0: u('ember'), 1: u('ember') }) }))
    watchFor(2500)
    expect(seen.merge).toBeLessThanOrEqual(5000)
    expect(seen.deploy).toBeUndefined()
    // t≈6 s: drags the twins together → Phoenix; the discovery reveal holds the stage 5 s.
    h.touch()
    h.emit({ type: 'merge', result: u('ember', 2), at: { zone: 'bench', index: 0 }, discovered: true })
    h.setWorld(world({ gold: 4, offers: [...offers], bench: slots(BENCH_SIZE, { 0: u('ember', 2) }) }))
    h.state.blocked = true
    watchFor(5000)
    expect(seen.deploy).toBeUndefined()
    h.state.blocked = false
    watchFor(1500)
    expect(seen.deploy).toBeLessThanOrEqual(12500)
    // Deploys the Phoenix, buys the last Mote with the gold left.
    h.touch()
    h.emit({ type: 'place', unit: u('ember', 2), to: { zone: 'line', index: 0 } })
    offers[2] = { ...offers[2]!, sold: true }
    h.emit({ type: 'buy', unit: u('ember'), to: { zone: 'bench', index: 0 }, offerIndex: 2 })
    h.setWorld(world({ gold: 1, offers: [...offers], line: slots(LINE_BASE, { 0: u('ember', 2) }), bench: slots(BENCH_SIZE, { 0: u('ember') }) }))
    watchFor(1500)
    expect(seen.fight).toBeLessThanOrEqual(15500)
    expect(Object.keys(seen)).toEqual(['buy', 'merge', 'deploy', 'fight'])
  })
})

describe('forcing (dev lab)', () => {
  it('shows any lesson on demand, without learning it', () => {
    const h = harness({ world: world({ phase: 'recap', lives: 4 }) })
    h.engine.force('hearts', { variant: 'lost', lives: 4 })
    expect(h.activeId()).toBe('hearts')
    expect(h.engine.active.value?.forced).toBe(true)
    h.advance(6000)
    expect(h.engine.isLearned('hearts')).toBe(false)
    h.engine.force(null)
    expect(h.activeId()).toBeNull()
  })
})

describe('hydration', () => {
  it('merge() only ever adds, and retires an active lesson that arrives learned', () => {
    const h = harness()
    h.advance(1000)
    expect(h.activeId()).toBe('buy')
    h.engine.merge(['buy', 'nonsense' as LessonId])
    expect(h.activeId()).toBeNull()
    expect([...h.engine.learned.value]).toEqual(['buy'])
    h.engine.merge([])
    expect(h.engine.isLearned('buy')).toBe(true)
  })
})

describe('the shop hints keep coming back through round 3 of the first run (owner 2026-12-19)', () => {
  const twins = (over: Parameters<typeof world>[0] = {}) =>
    world({ gold: 0, bench: slots(BENCH_SIZE, { 0: u('ember'), 1: u('ember') }), ...over })

  it('a merge in rounds 1–3 only rests the merge hint: it is back after the next touch + idle', () => {
    const h = harness({ learned: ['buy'], world: twins() })
    h.advance(1000)
    expect(h.activeId()).toBe('merge')
    h.emit({ type: 'merge', result: u('ember', 2), at: { zone: 'bench', index: 0 }, discovered: false })
    expect(h.engine.isLearned('merge')).toBe(false)
    expect(h.activeId()).not.toBe('merge')
    // Resting: no touch yet, no hint — the hand rests, it never nags without a touch.
    h.advance(3000)
    expect(h.activeId()).not.toBe('merge')
    h.touch()
    h.advance(1000)
    expect(h.activeId()).toBe('merge')
  })

  it('retires once round 3 has been fought, if it was done meanwhile', () => {
    const h = harness({ learned: ['buy'], world: twins({ round: 3 }) })
    h.emit({ type: 'merge', result: u('ember', 2), at: { zone: 'bench', index: 0 }, discovered: false })
    h.advance(500)
    expect(h.engine.isLearned('merge')).toBe(false)
    h.setWorld(twins({ round: 4 }))
    h.advance(250)
    expect(h.engine.isLearned('merge')).toBe(true)
    expect(h.saved()).toContain('merge')
  })

  it('the deploy and line-merge hints hold the same way', () => {
    const h = harness({ learned: ['buy', 'merge'], world: twins({ round: 2 }) })
    h.emit({ type: 'merge', result: u('ember', 2), at: { zone: 'line', index: 0 }, discovered: false })
    h.emit({ type: 'place', unit: u('ember'), to: { zone: 'line', index: 1 } })
    expect(h.engine.isLearned('mergeLine')).toBe(false)
    expect(h.engine.isLearned('deploy')).toBe(false)
  })

  it('the first shop after the prologue has a hint: a card arcs onto a free pad', () => {
    // Owns the prologue's rank-2 unit only — no pair, empty bench: buy / merge /
    // deploy used to have nothing to show (playtest 2026-12-19).
    const shop = (round: number) => world({
      round, gold: 10, line: slots(LINE_BASE, { 0: u('ember', 2) }),
      offers: [unitOffer(1, 'frost'), unitOffer(2, 'ember'), unitOffer(3, 'ember')]
    })
    const h = harness({ world: shop(1) })
    h.advance(1000)
    const a = h.engine.active.value
    expect(a?.id).toBe('buy')
    // The card that pairs with another card on offer, onto the first free pad.
    expect(a?.plan.arcs?.[0]).toMatchObject({ from: 'shop-card-1', to: 'line-1' })
    const later = harness({ world: shop(4) })
    later.advance(2000)
    expect(later.activeId()).not.toBe('buy')
  })

  it('a second run is not held: doing it retires it at once', () => {
    const h = harness({ learned: ['buy'], world: twins({ runIndex: 2, profile: { runsStarted: 2, runsFinished: 1, trophies: 0, discovered: [] } }) })
    h.emit({ type: 'merge', result: u('ember', 2), at: { zone: 'bench', index: 0 }, discovered: false })
    expect(h.engine.isLearned('merge')).toBe(true)
  })
})

describe('the first-run lesson diet (0.6.1 analysis, idea 5)', () => {
  const basics: LessonId[] = ['buy', 'merge', 'mergeLine', 'fight']
  it('round 1 teaches the core loop only: no deploy hint, no arrange', () => {
    const r1 = world({ round: 1, gold: 0, line: slots(LINE_BASE, { 0: u('frost') }), bench: slots(BENCH_SIZE, { 0: u('stone') }) })
    const h = harness({ diet: true, learned: basics, world: r1 })
    h.advance(6000)
    expect(h.activeId()).toBeNull()
    // the same shop in round 2 does teach the deploy
    h.setWorld({ ...r1, round: 2 })
    h.advance(6000)
    expect(h.activeId()).toBe('deploy')
  })
  it('round 2: one new lesson per shop; the next shop may bring the next', () => {
    const w2 = world({ round: 2, gold: 0, line: slots(LINE_BASE, { 0: u('frost'), 3: u('ember') }), bench: slots(BENCH_SIZE, { 0: u('stone') }) })
    const h = harness({ diet: true, learned: basics, world: w2 })
    h.advance(6000)
    const first = h.activeId()
    expect(first).not.toBeNull()
    h.emit(first === 'deploy' ? { type: 'place', to: { zone: 'line', index: 1 } } as never : { type: 'move', from: { zone: 'line', index: 0 }, to: { zone: 'line', index: 3 }, swapped: true })
    h.touch()
    h.advance(6000)
    // the other one waits for the next shop
    expect([null, first]).toContain(h.activeId())
    h.setWorld({ ...w2, round: 3 })
    h.touch()
    h.advance(6000)
    expect(h.activeId()).not.toBeNull()
  })
  it('nothing during the first run\'s round-1 fight', () => {
    const fight1 = world({ phase: 'battle', round: 1, line: slots(LINE_BASE, { 0: u('ember', 2), 1: u('frost') }) })
    const h = harness({ diet: true, learned: basics, features: ['speed'], world: fight1 })
    h.emit({ type: 'fight' } as never)
    h.advance(8000)
    expect(h.activeId()).toBeNull()
  })
})
