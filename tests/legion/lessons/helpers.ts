/**
 * Shared fixtures for the lesson specs: a fake world, a clock-driven engine
 * harness with injectable anchors / idle / blockers, and small board builders.
 */
import type { FamilyId, LessonId, ShopOffer, UnitRef, FeatureId, RelicId } from '@/game/legion/types'
import type { LegionEvent } from '@/game/legion/events'
import { BENCH_SIZE, LINE_BASE } from '@/game/legion/constants'
import { createLessonEngine, type LessonEngine } from '@/use/lessons/engine'
import type { LessonWorld } from '@/use/lessons/world'
import { baseAnchor } from '@/use/lessons/plan'

export const u = (family: FamilyId, rank = 1): UnitRef => ({ family, rank })

export const unitOffer = (id: number, family: FamilyId, rank = 1, cost = 3, extra: Partial<ShopOffer> = {}): ShopOffer =>
  ({ id, kind: 'unit', unit: { family, rank }, cost, frozen: false, sold: false, ...extra })

export const relicOffer = (id: number, relic: RelicId, cost = 5, extra: Partial<ShopOffer> = {}): ShopOffer =>
  ({ id, kind: 'relic', relic, cost, frozen: false, sold: false, ...extra })

export const slots = (size: number, fill: Record<number, UnitRef>): (UnitRef | null)[] =>
  Array.from({ length: size }, (_, i) => fill[i] ?? null)

export const world = (over: Partial<LessonWorld> = {}): LessonWorld => ({
  phase: 'shop',
  round: 1,
  runIndex: 1,
  gold: 10,
  wins: 0,
  lives: 5,
  bench: slots(BENCH_SIZE, {}),
  line: slots(LINE_BASE, {}),
  offers: [],
  relics: [],
  speed: 1,
  profile: { runsStarted: 1, runsFinished: 0, trophies: 0, discovered: [] },
  ...over
})

/** The scripted first shop: three identical Magma Motes (Ember rank 1). */
export const firstShop = (): LessonWorld => world({
  offers: [unitOffer(1, 'ember'), unitOffer(2, 'ember'), unitOffer(3, 'ember')]
})

export interface Harness {
  engine: LessonEngine
  now: () => number
  /** Advance the clock in 250 ms ticks (the app's tick rate). */
  advance: (ms: number) => void
  setWorld: (w: LessonWorld | null) => void
  w: () => LessonWorld | null
  touch: () => void
  emit: (e: LegionEvent) => void
  events: LegionEvent[]
  saved: () => LessonId[]
  anchorsOff: Set<string>
  features: Set<FeatureId>
  state: { blocked: boolean; known: boolean; paused: boolean }
  activeId: () => LessonId | null
}

export const harness = (opts: {
  world?: LessonWorld | null
  learned?: LessonId[]
  known?: boolean
  features?: FeatureId[]
  bootDelayMs?: number
  /** The first-run lesson diet (off by default here: these tests look at one lesson each). */
  diet?: boolean
} = {}): Harness => {
  let t = 1_000_000
  let w: LessonWorld | null = opts.world === undefined ? firstShop() : opts.world
  let last = 0
  let saved: LessonId[] = [...(opts.learned ?? [])]
  const events: LegionEvent[] = []
  const anchorsOff = new Set<string>()
  const features = new Set<FeatureId>(opts.features ?? [])
  const state = { blocked: false, known: opts.known ?? true, paused: false }
  const engine = createLessonEngine({
    now: () => t,
    world: () => w,
    has: (a) => {
      const base = baseAnchor(a)
      return base === null ? true : !anchorsOff.has(base) && !anchorsOff.has(a)
    },
    blocked: () => state.blocked,
    paused: () => state.paused,
    lastInteractionAt: () => last,
    featureVisible: (f) => features.has(f),
    firstTimerKnown: () => state.known,
    load: () => [...saved],
    save: (ids) => { saved = [...ids] },
    emit: (e) => { events.push(e) },
    bootDelayMs: opts.bootDelayMs ?? 0,
    diet: opts.diet ?? false
  })
  const advance = (ms: number): void => {
    let left = ms
    while (left > 0) {
      const step = Math.min(250, left)
      t += step
      left -= step
      engine.tick()
    }
  }
  return {
    engine,
    now: () => t,
    advance,
    setWorld: (nw) => { w = nw },
    w: () => w,
    touch: () => { last = t; engine.interrupt() },
    emit: (e) => { engine.onEvent(e); events.push(e) },
    events,
    saved: () => saved,
    anchorsOff,
    features,
    state,
    activeId: () => engine.active.value?.id ?? null
  }
}
