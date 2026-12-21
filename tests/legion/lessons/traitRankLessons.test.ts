import { describe, expect, it } from 'vitest'
import { BENCH_SIZE, LINE_BASE } from '@/game/legion/constants'
import type { LessonId } from '@/game/legion/types'
import { harness, slots, u, unitOffer, world } from './helpers'

/**
 * ─── The wordless trait sequence and the rank diamonds ──────────────────────
 *
 * Traits ("combos") were never taught: the old lesson only fired once two of a
 * family happened to stand in the line, and never showed what the bonus DOES.
 * Now: anticipation in the shop (pips 1/2, card → free slot), activation (the
 * chip shows its effect glyph big, threads to its units), payoff in battle (the
 * glyph over the unit it hit, a thread back to the chip) — once per family.
 * The rank diamonds get the same treatment: a merge adds a diamond, a stronger
 * card glints, the strongest unit's diamonds light up at the bell.
 */

const basics: LessonId[] = ['buy', 'merge', 'mergeLine', 'deploy', 'fight']

describe('traitHint — anticipation in the shop', () => {
  // Round 2 of the first run: the Phoenix stands in the line, the shop offers
  // two Frost and an Ember Mote (the scripted round-2 shop).
  const round2 = () => world({
    round: 2,
    gold: 10,
    line: slots(LINE_BASE, { 0: u('ember', 2) }),
    offers: [unitOffer(1, 'frost'), unitOffer(2, 'frost'), unitOffer(3, 'ember')]
  })

  it('pulses the card, the family unit in the line and its chip together; arcs the card to the free slot', () => {
    const h = harness({ learned: basics, world: round2() })
    h.advance(1500)
    const a = h.engine.active.value
    expect(a?.id).toBe('traitHint')
    expect(a?.plan.beckon).toEqual([
      { anchor: 'shop-card-2', color: '#ff6a1f', mode: 'twin' },
      { anchor: 'line-0', color: '#ff6a1f', mode: 'twin' },
      { anchor: 'trait-chip-ember', color: '#ff6a1f', mode: 'twin', strong: false },
      { anchor: 'line-1', color: '#ff6a1f', mode: 'slot' }
    ])
    expect(a?.plan.arcs?.[0]).toMatchObject({ from: 'shop-card-2', to: 'line-1', echo: { kind: 'unit', tier: 101 } })
  })

  it('never in round 1 of the first run (buy → merge → deploy → FIGHT own it)', () => {
    const h = harness({ learned: basics, world: world({ gold: 4, line: slots(LINE_BASE, { 0: u('ember', 2) }), offers: [unitOffer(1, 'ember')] }) })
    h.advance(3000)
    expect(h.activeId()).not.toBe('traitHint')
  })

  it('only for a card the player can pay for, with a free line slot and the chip on screen', () => {
    const full = slots(LINE_BASE, { 0: u('ember', 2), 1: u('frost'), 2: u('stone'), 3: u('sky'), 4: u('stone', 2) })
    const h = harness({ learned: basics, world: world({ round: 2, gold: 10, line: full, offers: [unitOffer(1, 'ember')] }) })
    h.advance(2000)
    expect(h.activeId()).not.toBe('traitHint')
    h.setWorld(world({ round: 2, gold: 2, line: slots(LINE_BASE, { 0: u('ember', 2) }), offers: [unitOffer(1, 'ember')] }))
    h.advance(2000)
    expect(h.activeId()).not.toBe('traitHint')
    h.setWorld(round2())
    h.anchorsOff.add('trait-chip-ember')
    h.advance(2000)
    expect(h.activeId()).not.toBe('traitHint')
    h.anchorsOff.clear()
    h.advance(1500)
    expect(h.activeId()).toBe('traitHint')
  })

  it('prefers a card that would not merge on arrival (it reads as "one more of these")', () => {
    const h = harness({
      learned: basics,
      world: world({ round: 3, gold: 10, line: slots(LINE_BASE, { 0: u('frost') }), offers: [unitOffer(1, 'frost'), unitOffer(2, 'frost', 2)] })
    })
    h.advance(1500)
    expect(h.engine.active.value?.plan.arcs?.[0]?.from).toBe('shop-card-1')
  })

  it('retires once any trait switches on', () => {
    const h = harness({ learned: basics, world: round2() })
    h.advance(1500)
    expect(h.activeId()).toBe('traitHint')
    h.emit({ type: 'traitActive', family: 'ember', level: 2 })
    expect(h.engine.isLearned('traitHint')).toBe(true)
  })

  it('traitHint4: three of a family + a fourth on offer → the 3/4 anticipation, with the stronger glow', () => {
    const h = harness({
      learned: [...basics, 'traitHint'],
      world: world({ round: 7, gold: 10, line: slots(LINE_BASE, { 0: u('stone', 2), 1: u('stone'), 3: u('stone', 3) }), offers: [unitOffer(1, 'sky'), unitOffer(2, 'stone')] })
    })
    h.advance(1500)
    const a = h.engine.active.value
    expect(a?.id).toBe('traitHint4')
    expect(a?.plan.beckon?.find((b) => b.anchor === 'trait-chip-stone')).toMatchObject({ mode: 'twin', strong: true })
    expect(a?.plan.glints).toEqual([{ anchor: 'trait-chip-stone', tone: 'gold' }])
    expect(a?.plan.arcs?.[0]).toMatchObject({ from: 'shop-card-1', to: 'line-2' })
    h.emit({ type: 'traitActive', family: 'stone', level: 2 })
    expect(h.engine.isLearned('traitHint4')).toBe(false)
    h.emit({ type: 'traitActive', family: 'stone', level: 4 })
    expect(h.engine.isLearned('traitHint4')).toBe(true)
  })
})

describe('traitOn-<family> — activation', () => {
  // (with an Ember beside them: the first run teaches a trait only once a second family stands on the line)
  const twoFrost = () => world({ round: 2, gold: 1, line: slots(LINE_BASE, { 0: u('ember', 2), 1: u('frost'), 3: u('frost') }) })

  it('first run: waits while the line holds one family only', () => {
    const h = harness({ learned: [...basics, 'traitHint'], world: world({ round: 2, gold: 1, line: slots(LINE_BASE, { 1: u('frost'), 3: u('frost') }) }) })
    h.emit({ type: 'traitActive', family: 'frost', level: 2 })
    h.advance(800)
    expect(h.activeId()).not.toBe('traitOn-frost')
  })

  it('the switch-on arms it: the chip breathes, a thread ties the units to it, its effect glyph rises big', () => {
    const h = harness({ learned: [...basics, 'traitHint'], world: twoFrost() })
    h.advance(2000)
    expect(h.activeId()).toBeNull() // nothing without the event (a reload onto an old line is no lesson)
    h.emit({ type: 'traitActive', family: 'frost', level: 2 })
    h.advance(500)
    const a = h.engine.active.value
    expect(a?.id).toBe('traitOn-frost')
    expect(a?.plan.thread).toEqual({ anchors: ['line-1', 'line-3', 'trait-chip-frost'], color: '#8fd3ff' })
    expect(a?.plan.moment).toEqual({ kind: 'traitGlyph', family: 'frost', level: 2, chip: 'trait-chip-frost' })
    h.advance(3750)
    expect(h.engine.isLearned('traitOn-frost')).toBe(true)
  })

  it('is learned per family — Frost learned leaves Ember still to teach', () => {
    const h = harness({ learned: [...basics, 'traitHint', 'traitOn-frost'], world: world({ round: 3, gold: 1, line: slots(LINE_BASE, { 0: u('ember', 2), 1: u('ember'), 2: u('frost'), 3: u('frost') }) }) })
    h.emit({ type: 'traitActive', family: 'frost', level: 2 })
    h.advance(1000)
    expect(h.activeId()).toBeNull()
    h.emit({ type: 'traitActive', family: 'ember', level: 2 })
    h.advance(500)
    expect(h.activeId()).toBe('traitOn-ember')
  })
})

describe('traitFx-<family> — the payoff in battle', () => {
  const battle = () => world({ phase: 'battle', round: 2, line: slots(LINE_BASE, { 0: u('ember', 2), 1: u('ember') }) })

  it('the battle tap arms it: the glyph over the unit it hit, a thread back to the chip', () => {
    const h = harness({ learned: [...basics, 'speed'], world: battle() })
    h.emit({ type: 'fight', round: 2, opponent: 'bot' })
    h.advance(2250)
    // The mixed-rank line gets its diamonds lit at the bell…
    expect(h.activeId()).toBe('rankBattle')
    // …and the trait firing (a short window) takes the stage at once.
    h.emit({ type: 'traitEffect', family: 'ember', level: 2, entity: 7 })
    h.advance(250)
    const a = h.engine.active.value
    expect(a?.id).toBe('traitFx-ember')
    expect(a?.plan.moment).toEqual({ kind: 'traitFx', family: 'ember', target: 'entity-7', chip: 'trait-chip-ember' })
    expect(a?.plan.requires).toEqual(['trait-chip-ember'])
    h.advance(2750)
    expect(h.engine.isLearned('traitFx-ember')).toBe(true)
    expect(h.saved()).toContain('traitFx-ember')
  })

  it('once showing, a unit that falls mid-beat does not cut it short', () => {
    const h = harness({ learned: [...basics, 'speed', 'rankBattle'], world: battle() })
    h.emit({ type: 'traitEffect', family: 'ember', level: 2, entity: 4 })
    h.advance(250)
    expect(h.activeId()).toBe('traitFx-ember')
    h.anchorsOff.add('entity-4') // the burning enemy dies
    h.advance(1000)
    expect(h.activeId()).toBe('traitFx-ember')
    h.advance(1750)
    expect(h.engine.isLearned('traitFx-ember')).toBe(true)
  })

  it('waits for the unit to be on screen, and expires with its window', () => {
    const h = harness({ learned: [...basics, 'speed'], world: battle() })
    h.anchorsOff.add('entity-9')
    h.emit({ type: 'traitEffect', family: 'ember', level: 2, entity: 9 })
    h.advance(7000)
    expect(h.activeId()).toBeNull()
    expect(h.engine.isLearned('traitFx-ember')).toBe(false)
  })
})

describe('rank — a merge adds a diamond', () => {
  it('a non-discovery merge plays the diamond fusion on the merged unit', () => {
    const h = harness({ learned: basics, world: world({ gold: 4, bench: slots(BENCH_SIZE, { 2: u('ember', 2) }) }) })
    h.emit({ type: 'merge', result: u('ember', 2), at: { zone: 'bench', index: 2 }, discovered: false })
    h.advance(250)
    const a = h.engine.active.value
    expect(a?.id).toBe('rank')
    expect(a?.plan.moment).toEqual({ kind: 'rankUp', anchor: 'bench-2', rank: 2, color: '#ff6a1f', deep: '#8a2a05' })
    expect(a?.plan.requires).toEqual(['bench-2', 'bench-2~pips'])
  })

  it('a discovery merge leaves it to the NEW UNIT reveal (which plays the same fusion)', () => {
    const h = harness({ learned: basics, world: world({ gold: 4, bench: slots(BENCH_SIZE, { 2: u('ember', 2) }) }) })
    h.emit({ type: 'merge', result: u('ember', 2), at: { zone: 'bench', index: 2 }, discovered: true })
    h.advance(1000)
    expect(h.activeId()).not.toBe('rank')
  })

  it('retires after about two showings (after round 3)', () => {
    const h = harness({ learned: basics, world: world({ round: 4, gold: 4, bench: slots(BENCH_SIZE, { 2: u('ember', 2) }) }) })
    for (let i = 0; i < 2; i++) {
      h.emit({ type: 'merge', result: u('ember', 2), at: { zone: 'bench', index: 2 }, discovered: false })
      h.advance(2750)
    }
    expect(h.engine.isLearned('rank')).toBe(true)
  })

  it('shows the rank-up on every merge through round 3 of the first run (owner 2026-12-19)', () => {
    const h = harness({ learned: basics, world: world({ round: 2, gold: 4, bench: slots(BENCH_SIZE, { 2: u('ember', 2) }) }) })
    for (let i = 0; i < 4; i++) {
      h.touch()
      h.emit({ type: 'merge', result: u('ember', 2), at: { zone: 'bench', index: 2 }, discovered: false })
      h.advance(250)
      expect(h.activeId()).toBe('rank')
      h.advance(4000)
    }
    expect(h.engine.isLearned('rank')).toBe(false)
  })
})

describe('rankOffer — the first card that is already a step up', () => {
  it('its diamonds pulse in step with an owned lower-rank unit of its family; the card glints', () => {
    const h = harness({
      learned: [...basics, 'traitHint'],
      world: world({ round: 3, gold: 1, line: slots(LINE_BASE, { 0: u('frost') }), offers: [unitOffer(1, 'sky'), unitOffer(2, 'frost', 2)] })
    })
    h.advance(1500)
    const a = h.engine.active.value
    expect(a?.id).toBe('rankOffer')
    expect(a?.plan.beckon).toEqual([
      { anchor: 'shop-card-1~pips', color: '#8fd3ff', mode: 'twin', halo: false },
      { anchor: 'shop-card-1', color: '#8fd3ff', mode: 'still' },
      { anchor: 'line-0~pips', color: '#8fd3ff', mode: 'twin', halo: false },
      { anchor: 'line-0', color: '#8fd3ff', mode: 'still' }
    ])
    expect(a?.plan.glints).toEqual([{ anchor: 'shop-card-1', tone: 'gold' }])
    h.emit({ type: 'buy', unit: u('frost', 2), to: { zone: 'bench', index: 0 }, offerIndex: 1 })
    expect(h.engine.isLearned('rankOffer')).toBe(true)
  })
})

describe('rankBattle — the strongest unit\'s diamonds at the bell', () => {
  it('lights the highest-rank unit once the fight starts, only for a mixed-rank line', () => {
    const h = harness({ learned: [...basics, 'speed'], world: world({ phase: 'battle', round: 2, line: slots(LINE_BASE, { 0: u('ember', 2), 1: u('frost') }) }) })
    h.emit({ type: 'fight', round: 2, opponent: 'bot' })
    h.advance(1500) // the portal intro / FIGHT! banner own the first moments
    expect(h.activeId()).toBeNull()
    h.advance(750)
    const a = h.engine.active.value
    expect(a?.id).toBe('rankBattle')
    expect(a?.plan.beckon).toEqual([{ anchor: 'fighter-0~pips', color: '#ff6a1f', mode: 'twin', halo: false }])
    h.advance(2500)
    expect(h.engine.isLearned('rankBattle')).toBe(true)
  })

  it('an all-equal line has nothing to compare', () => {
    const h = harness({ learned: [...basics, 'speed'], world: world({ phase: 'battle', round: 2, line: slots(LINE_BASE, { 0: u('ember'), 1: u('frost') }) }) })
    h.emit({ type: 'fight', round: 2, opponent: 'bot' })
    h.advance(3000)
    expect(h.activeId()).toBeNull()
  })
})

describe('armory — the first war-chest gold', () => {
  it('beckons the Armory button once the war chest holds gold and the Armory is revealed', () => {
    const h = harness({ learned: [...basics, 'traitHint'], features: ['armory'], world: world({ round: 2, gold: 0, warChest: 0, line: slots(LINE_BASE, { 0: u('ember', 2) }) }) })
    h.advance(2000)
    expect(h.activeId()).not.toBe('armory')
    h.setWorld(world({ round: 2, gold: 0, warChest: 40, line: slots(LINE_BASE, { 0: u('ember', 2) }) }))
    h.advance(1500)
    const a = h.engine.active.value
    expect(a?.id).toBe('armory')
    expect(a?.plan.ripples).toEqual([{ anchor: 'armory-btn', color: '#c77dff' }])
    h.emit({ type: 'metaOpen', panel: 'armory' })
    expect(h.engine.isLearned('armory')).toBe(true)
  })

  it('beckons once: an ignored showing retires it', () => {
    const h = harness({ learned: [...basics, 'traitHint'], features: ['armory'], world: world({ round: 2, gold: 0, warChest: 40, line: slots(LINE_BASE, { 0: u('ember', 2) }) }) })
    h.advance(1500)
    expect(h.activeId()).toBe('armory')
    h.advance(6500)
    expect(h.engine.isLearned('armory')).toBe(true)
  })
})
