/**
 * The lesson engine — decides WHICH wordless lesson is on screen, and WHEN.
 *
 * One lesson at a time, in `LESSON_DEFS` priority order. A lesson shows only
 * when:
 *   - it is not learned, its phase is current and its trigger returns a plan
 *     whose anchors are all on screen;
 *   - nothing is blocking: no drag in flight, no discovery reveal, no modal, no
 *     ad, no pause (`deps.blocked`);
 *   - the hand has been idle long enough (`idleMs`, ~0.9 s) — a lesson never
 *     talks over a hand;
 *   - the scene has settled (boot delay) and no feature reveal popped in the
 *     last ~1.1 s (the pop gets the stage to itself);
 *   - for the basics (`core`), the first-timer question is answered — the cloud
 *     save may still be arriving — and the player is not a veteran.
 *
 * A `holdUntil` lesson keeps teaching while its window is open (the shop hints
 * through round 3 of the first run): doing the thing only rests it until the
 * next touch + idle, and it retires once the window closes.
 *
 * It retires the instant the player does the thing (`doneOn`), which also
 * counts BEFORE the lesson ever showed: a player who merges unprompted never
 * sees the merge lesson. Auto lessons retire after `autoMs` on screen. A lesson
 * the player keeps ignoring retires after `maxExposures` — it never nags.
 * Learned ids persist (forward-only) and emit `lessonDone` on the bus.
 *
 * No DOM and no timers in here: the caller supplies `deps` and calls `tick()`
 * (useLessons: every 250 ms plus on every relevant state flip; tests: by hand).
 */
import { shallowRef, type ShallowRef } from 'vue'
import type { LessonId, FeatureId } from '@/game/legion/types'
import type { LegionEvent } from '@/game/legion/events'
import { planKey, type LessonPlan } from '@/use/lessons/plan'
import { isVeteranWorld, type LessonWorld } from '@/use/lessons/world'
import { LESSON_DEFS, type LessonCtx, type LessonDef, type PendingTrigger } from '@/use/lessons/definitions'

export interface LessonEngineDeps {
  now: () => number
  world: () => LessonWorld | null
  /** Anchor on screen? (`@arena` / `@portal` / `x#i` are resolved by the caller). */
  has: (anchor: string) => boolean
  /** A drag, a discovery reveal, a modal, an ad or a pause is up. */
  blocked: () => boolean
  /** The battle clock stops while paused. */
  paused: () => boolean
  lastInteractionAt: () => number
  featureVisible: (f: FeatureId) => boolean
  /** The first-timer question is answered (local save read AND the cloud read settled / timed out). */
  firstTimerKnown: () => boolean
  load: () => LessonId[]
  save: (ids: LessonId[]) => void
  emit: (e: LegionEvent) => void
  /** Scene-settle delay after the engine starts, ms (default 700). */
  bootDelayMs?: number
  /** Quiet time after a feature reveal pop, ms (default 1100). */
  revealGapMs?: number
  /** A feature reveal is about to pop — it goes first (optional). */
  revealPending?: () => boolean
  /** The first-run lesson diet (`DIET_CORE`; default on — unit tests of single lessons turn it off). */
  diet?: boolean
  /** Breath after a blocker (modal, discovery reveal, drag) clears, ms (default 700) —
   *  the reveal queue pops first, and the player gets a beat to look again. */
  settleAfterBlockMs?: number
}

export interface ActiveLesson {
  id: LessonId
  plan: LessonPlan
  /** Changes when the plan's targets change — the layer restarts its timeline. */
  key: string
  /** When this exposure started (ms epoch). */
  since: number
  /** Forced by the dev lab. */
  forced?: boolean
}

interface LessonStat {
  exposures: number
  /** On-screen time across exposures (auto lessons retire on it). */
  visibleMs: number
  /** This exposure already counted. */
  counted: boolean
  /** Wait for a touch after this instant before showing again (show cap hit). */
  restAfter: number
}

export interface LessonEngine {
  active: ShallowRef<ActiveLesson | null>
  learned: ShallowRef<ReadonlySet<LessonId>>
  tick: () => void
  onEvent: (e: LegionEvent) => void
  /** The hand touched the scene: hide now (it comes back after the idle). */
  interrupt: () => void
  /** Union stored ids in (cloud hydration) — never forgets. */
  merge: (ids: readonly LessonId[]) => void
  isLearned: (id: LessonId) => boolean
  /** Dev lab: show `id` now regardless of triggers (null = back to normal). */
  force: (id: LessonId | null, pending?: Partial<PendingTrigger>) => void
  /** Test / lab: forget everything. */
  reset: (ids?: LessonId[]) => void
  /** Read-only views for tests and the lab. */
  pendingOf: (id: LessonId) => PendingTrigger | null
  battleClock: () => number
  stat: (id: LessonId) => Readonly<LessonStat>
}

export const DEFAULT_IDLE_MS = 900

/**
 * The lesson diet — idea 5 of the 0.6.1 event analysis (owner 2026-12-21, an "unsure"
 * experiment; 3.2 new lessons per player in R01's 25-second shop, the worst shop step):
 *   - the first run's round-1 shop teaches the core loop only (`DIET_CORE`);
 *   - its shops through `DIET_UNTIL_ROUND` show at most ONE never-seen lesson besides it;
 *   - nothing during the first run's round-1 fight (the prologue keeps its meteor lesson).
 * Deferred lessons simply come up from round 2 on (rank, deploy, trait chips, rankBattle …).
 */
export const DIET_CORE: ReadonlySet<LessonId> = new Set<LessonId>(['buy', 'merge', 'mergeLine', 'fight'])
export const DIET_UNTIL_ROUND = 2
const EXPOSURE_MIN_MS = 1200

export const createLessonEngine = (deps: LessonEngineDeps, defs: readonly LessonDef[] = LESSON_DEFS): LessonEngine => {
  const validIds = new Set(defs.map((d) => d.id))
  const clean = (ids: readonly unknown[]): LessonId[] => ids.filter((x): x is LessonId => typeof x === 'string' && validIds.has(x as LessonId))

  const learned = shallowRef<ReadonlySet<LessonId>>(new Set(clean(deps.load())))
  const active = shallowRef<ActiveLesson | null>(null)
  const pending = new Map<LessonId, PendingTrigger>()
  const stats = new Map<LessonId, LessonStat>()
  const startedAt = deps.now()
  /** The diet's one new lesson of the current shop (`DIET_UNTIL_ROUND`). */
  let dietShop: { round: number; id: LessonId } | null = null
  let lastTick = startedAt
  let battleClock = 0
  let lastRevealAt = Number.NEGATIVE_INFINITY
  let forced: { id: LessonId; pending: PendingTrigger } | null = null

  const bootDelay = deps.bootDelayMs ?? 700
  const revealGap = deps.revealGapMs ?? 1100
  const settleAfterBlock = deps.settleAfterBlockMs ?? 700
  let lastBlockedAt = Number.NEGATIVE_INFINITY

  const stat = (id: LessonId): LessonStat => {
    let s = stats.get(id)
    if (!s) {
      s = { exposures: 0, visibleMs: 0, counted: false, restAfter: 0 }
      stats.set(id, s)
    }
    return s
  }
  const defOf = (id: LessonId): LessonDef | undefined => defs.find((d) => d.id === id)
  const isLearned = (id: LessonId): boolean => learned.value.has(id)

  /** Hold lessons the player has already done inside their window: learned the
   *  moment the window closes. */
  const doneInWindow = new Set<LessonId>()
  const holding = (def: LessonDef | undefined, w: LessonWorld | null = deps.world()): boolean =>
    !!def?.holdUntil && !!w && def.holdUntil(w)

  /** A hold lesson was done (or ran its course) inside its window: it steps
   *  off now and comes back after the next touch + idle — not retired. */
  const rest = (id: LessonId, now: number): void => {
    doneInWindow.add(id)
    pending.delete(id)
    const s = stat(id)
    s.visibleMs = 0
    s.restAfter = Math.max(deps.lastInteractionAt(), now)
    if (active.value?.id === id && !active.value.forced) {
      active.value = null
      s.counted = false
    }
  }

  const learn = (id: LessonId): void => {
    if (learned.value.has(id)) return
    const next = new Set(learned.value)
    next.add(id)
    learned.value = next
    pending.delete(id)
    if (active.value?.id === id && !active.value.forced) active.value = null
    deps.save([...next])
    deps.emit({ type: 'lessonDone', lesson: id })
  }

  /** End the current exposure (bookkeeping only; the caller decides what shows next). */
  const endExposure = (): void => {
    const cur = active.value
    if (!cur) return
    active.value = null
    if (cur.forced) return
    const def = defOf(cur.id)
    const s = stat(cur.id)
    s.counted = false
    if (def?.maxExposures && s.exposures >= def.maxExposures && !holding(def)) learn(cur.id)
  }

  /** ms the hand has been still — counted from the engine start at the earliest:
   *  "idle" measures the player's presence, not the wall clock (a fresh page
   *  load with no touch yet is not a player who stalled for an hour). */
  const idleFor = (now: number): number => now - Math.max(deps.lastInteractionAt(), startedAt)

  const ctxFor = (w: LessonWorld, def: LessonDef, now: number, pend: PendingTrigger | null): LessonCtx => ({
    w,
    now,
    visible: deps.featureVisible,
    battleClock,
    idleFor: idleFor(now),
    pending: pend,
    has: deps.has,
    showing: active.value?.id === def.id
  })

  const seenBefore = (id: LessonId): boolean => {
    const s = stats.get(id)
    return !!s && (s.exposures > 0 || s.counted || s.visibleMs > 0)
  }
  const dietOn = deps.diet ?? true
  const dietBlocks = (def: LessonDef, w: LessonWorld): boolean => {
    if (!dietOn || w.runIndex !== 1 || w.showOff) return false
    if (w.round === 1 && w.phase === 'battle') return true
    if (w.phase !== 'shop' || w.round > DIET_UNTIL_ROUND || DIET_CORE.has(def.id)) return false
    if (w.round === 1) return true
    if (seenBefore(def.id)) return false
    return !!dietShop && dietShop.round === w.round && dietShop.id !== def.id
  }

  const candidate = (w: LessonWorld, now: number): { def: LessonDef; plan: LessonPlan; ctx: LessonCtx } | null => {
    const known = deps.firstTimerKnown()
    for (const def of defs) {
      if (learned.value.has(def.id)) continue
      if (dietBlocks(def, w)) continue
      if (!def.phases.includes(w.phase)) continue
      if (def.core && !known) continue
      const pend = pending.get(def.id) ?? null
      if (def.armedBy && !pend) continue
      const s = stats.get(def.id)
      if (s && s.restAfter > 0 && deps.lastInteractionAt() <= s.restAfter) continue
      const ctx = ctxFor(w, def, now, pend)
      const plan = def.plan(ctx)
      if (!plan) continue
      if (!plan.requires.every((a) => deps.has(a))) continue
      return { def, plan, ctx }
    }
    return null
  }

  const tick = (): void => {
    const now = deps.now()
    const dt = Math.max(0, Math.min(1000, now - lastTick))
    lastTick = now
    const w = deps.world()

    if (w?.phase === 'battle' && !deps.paused()) battleClock += dt / 1000
    if (deps.blocked()) lastBlockedAt = now
    for (const [id, p] of pending) if (now > p.until) pending.delete(id)

    // Account the exposure on screen.
    const cur = active.value
    if (cur && !cur.forced) {
      const s = stat(cur.id)
      s.visibleMs += dt
      if (!s.counted && now - cur.since >= EXPOSURE_MIN_MS) {
        s.counted = true
        s.exposures += 1
      }
      const def = defOf(cur.id)
      if (def?.autoMs && s.visibleMs >= def.autoMs) {
        if (holding(def, w)) rest(cur.id, now)
        else learn(cur.id)
      } else if (def?.showCapMs && now - cur.since >= def.showCapMs) {
        s.restAfter = Math.max(deps.lastInteractionAt(), now)
        endExposure()
      }
    }

    if (forced) {
      if (!w || deps.blocked()) { active.value = null; return }
      const def = defOf(forced.id)
      if (!def) return
      // A forced showing stands at the moment the lesson is FOR: mid-battle for
      // the battle lessons, after a stall for FIGHT.
      const base = ctxFor(w, def, now, forced.pending)
      const plan = def.plan({ ...base, battleClock: Math.max(base.battleClock, 3.2), idleFor: Math.max(base.idleFor, 6000) })
      if (!plan) { active.value = null; return }
      const key = planKey(plan)
      const a = active.value
      if (!a || a.id !== forced.id || a.key !== key) active.value = { id: forced.id, plan, key, since: now, forced: true }
      return
    }

    if (!w) { endExposure(); return }

    // Veterans are not taught the basics again (only once the cloud read has had its say).
    if (deps.firstTimerKnown() && isVeteranWorld(w)) {
      for (const def of defs) if (def.core) learn(def.id)
    }
    for (const def of defs) if (!learned.value.has(def.id) && def.alreadyKnown?.(w)) learn(def.id)
    // A hold lesson done inside its window retires once the window closes.
    for (const id of doneInWindow) if (!holding(defOf(id), w)) { doneInWindow.delete(id); learn(id) }

    const cand = candidate(w, now)
    if (!cand) { endExposure(); return }

    const idleNeed = typeof cand.def.idleMs === 'function' ? cand.def.idleMs(cand.ctx) : (cand.def.idleMs ?? DEFAULT_IDLE_MS)
    const blocked = deps.blocked()
    const quiet =
      !blocked
      && !(deps.revealPending?.() ?? false)
      && now - lastBlockedAt >= settleAfterBlock
      && idleFor(now) >= idleNeed
      && now - startedAt >= bootDelay
      && now - lastRevealAt >= revealGap
    if (!quiet) { endExposure(); return }

    const key = planKey(cand.plan)
    const a = active.value
    if (a && a.id === cand.def.id) {
      // Same lesson: keep its timeline unless the targets moved.
      if (a.key !== key) active.value = { ...a, plan: cand.plan, key, since: now }
      else if (a.plan !== cand.plan) active.value = { ...a, plan: cand.plan }
      return
    }
    if (a) endExposure()
    if (w.runIndex === 1 && w.phase === 'shop' && w.round <= DIET_UNTIL_ROUND && !DIET_CORE.has(cand.def.id) && !seenBefore(cand.def.id)) {
      dietShop = { round: w.round, id: cand.def.id }
    }
    active.value = { id: cand.def.id, plan: cand.plan, key, since: now }
  }

  const onEvent = (e: LegionEvent): void => {
    if (e.type === 'lessonDone') return
    const now = deps.now()
    if (e.type === 'featureRevealed') lastRevealAt = now
    if (e.type === 'fight') battleClock = 0
    if (e.type === 'runStart') pending.clear()
    for (const def of defs) {
      if (learned.value.has(def.id)) continue
      if (def.armedBy) {
        const p = def.armedBy(e)
        if (p) pending.set(def.id, { ...p, at: now, until: now + (def.armMs ?? 10000) })
      }
      if (def.doneOn?.(e)) {
        const counts = def.preLearn !== false || pending.has(def.id) || active.value?.id === def.id
        if (counts) {
          if (holding(def)) rest(def.id, now)
          else learn(def.id)
        }
      }
    }
  }

  const interrupt = (): void => {
    if (active.value && !active.value.forced) endExposure()
  }

  const merge = (ids: readonly LessonId[]): void => {
    const add = clean(ids).filter((id) => !learned.value.has(id))
    if (!add.length) return
    const next = new Set(learned.value)
    for (const id of add) next.add(id)
    learned.value = next
    if (active.value && next.has(active.value.id) && !active.value.forced) active.value = null
  }

  const force = (id: LessonId | null, p?: Partial<PendingTrigger>): void => {
    const now = deps.now()
    forced = id ? { id, pending: { at: now, until: now + 1e9, ...p } } : null
    active.value = null
    tick()
  }

  const reset = (ids: LessonId[] = []): void => {
    learned.value = new Set(clean(ids))
    doneInWindow.clear()
    pending.clear()
    stats.clear()
    active.value = null
    forced = null
    battleClock = 0
    lastRevealAt = Number.NEGATIVE_INFINITY
  }

  return {
    active,
    learned,
    tick,
    onEvent,
    interrupt,
    merge,
    isLearned,
    force,
    reset,
    pendingOf: (id) => pending.get(id) ?? null,
    battleClock: () => battleClock,
    stat: (id) => stat(id)
  }
}
