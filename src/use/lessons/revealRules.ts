/**
 * Progressive reveal — the RULES (GDD §9 table). `useFeatureReveal` stores what
 * is revealed; this decides WHEN, and paces the pops so a first-time player is
 * handed one new control at a time instead of a cockpit.
 *
 *   feature        revealed when
 *   speed          the 2nd battle starts (pops in ~2 s into that battle)
 *   relics         run 1 round 3 (revealed in round 2's recap, so the round-3 shop can roll one)
 *   codex          the first discovery reveal ends
 *   league         the first round win
 *   reroll         run 1 round 4 (its wordless demo plays there; round 5's shop rerolls free), or any later run;
 *                  from round 2 the moment a first-run shop is sold out with gold left (its reroll is free)
 *   sell           run 2 — or earlier, the first time a buy is blocked by a full bench
 *   freeze         run 3
 *   achievements   the first achievement unlocks
 *   battlePass     the first run ends
 *   leaderboard    the first run ends
 *   garrison       the first run ends (a Garrison is set)
 *   armory         the war chest can first afford an unlock, or the first run ends
 *   dailyRewards   the second calendar day played
 *
 * Every rule is a STATE predicate over the run/profile plus a few sticky facts
 * learned from the bus (a blocked buy, an achievement, a discovery) — so a
 * reload, a hydrated cloud save or a veteran on a new device all land on the
 * same answer as the live moment did.
 *
 * PACING: due features go through a queue — at most one reveal per `gapMs`
 * (1.2 s), never during a battle (except `speed`, whose whole point is the
 * battle), never under a modal / ad / drag / discovery reveal, and not in the
 * first ~0.6 s of a fresh shop (the shop's own entrance gets that moment).
 *
 * Pure-ish: `createRevealRules(deps)` has no DOM and no timers — tests drive
 * `tick()`; `installFeatureRevealRules()` wires the real deps (bus, 250 ms
 * interval, the achievement toast) once for the app.
 */
import type { FeatureId } from '@/game/legion/types'
import type { LegionEvent } from '@/game/legion/events'
import { familyOfTier } from '@/game/legion/families'
import { armoryAffordable } from '@/game/legion/armory'
import type { LessonWorld } from '@/use/lessons/world'

export interface RevealRuleDeps {
  now: () => number
  world: () => LessonWorld | null
  visible: (f: FeatureId) => boolean
  reveal: (f: FeatureId) => void
  /** Modal / ad / drag / discovery reveal / pause — hold every pop. */
  busy: () => boolean
  paused: () => boolean
  /** Local calendar day, `YYYY-MM-DD`. */
  today: () => string
  firstDay: () => string | null
  noteFirstDay: (day: string) => void
  gapMs?: number
  shopSettleMs?: number
  /** Seconds into the 2nd battle when the speed toggle pops in. */
  speedAtS?: number
  /** War-chest gold right now (default: the world's `warChest`). */
  warChest?: () => number
}

export interface RevealRules {
  onEvent: (e: LegionEvent) => void
  tick: () => void
  /** An achievement just unlocked (the app watches the toast). */
  noteAchievement: () => void
  /** Features due but not yet popped, in order. */
  queued: () => readonly FeatureId[]
  /** A reveal is queued that may pop in the current phase — lessons hold back
   *  so a pop and a lesson never share the stage. */
  pendingNow: () => boolean
  /** Which features the current state says should be visible (tests / lab). */
  due: () => FeatureId[]
}

/** Features that may pop while a battle is on. */
const BATTLE_OK: ReadonlySet<FeatureId> = new Set<FeatureId>(['speed'])
/** Reveals the next state change depends on (the round-3 shop rolls relics) — skip the gap and the busy hold. */
const URGENT: ReadonlySet<FeatureId> = new Set<FeatureId>(['relics'])

export const REVEAL_ORDER: readonly FeatureId[] = [
  'speed', 'relics', 'codex', 'league', 'leaderboard', 'reroll', 'sell', 'freeze',
  'achievements', 'battlePass', 'garrison', 'armory', 'dailyRewards'
]

export const localDay = (d: Date = new Date()): string => {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export const createRevealRules = (deps: RevealRuleDeps): RevealRules => {
  const gap = deps.gapMs ?? 1200
  const settle = deps.shopSettleMs ?? 600
  const speedAt = deps.speedAtS ?? 2.2

  // Sticky facts from the bus (per session; the state predicates cover reloads).
  const facts = { blockedFull: false, achievement: false, discovered: false, won: false, runEnded: false }
  let battleClock = 0
  let lastTick = deps.now()
  let lastRevealAt = Number.NEGATIVE_INFINITY
  let shopOpenAt = Number.NEGATIVE_INFINITY
  const queue: FeatureId[] = []

  const today = deps.today()
  if (!deps.firstDay()) deps.noteFirstDay(today)

  const due = (): FeatureId[] => {
    const w = deps.world()
    const out: FeatureId[] = []
    const p = w?.profile ?? null
    const laterRun = (w?.runIndex ?? 1) > 1
    const finishedRun = facts.runEnded || (p?.runsFinished ?? 0) > 0 || laterRun

    if (w) {
      // speed — the 2nd battle: pops ~2 s in; any later point catches up.
      const secondBattleOrLater = laterRun || w.round >= 2
      if (secondBattleOrLater) {
        if (w.phase === 'battle') { if (battleClock >= speedAt || laterRun || w.round > 2) out.push('speed') }
        else if (laterRun || w.round > 2 || (w.round === 2 && w.phase !== 'shop')) out.push('speed')
      }
      // relics — round 3 of run 1: revealed during round 2's recap so round 3's shop can offer one.
      if (laterRun || w.round >= 3 || (w.round === 2 && (w.phase === 'recap' || w.phase === 'ended'))) out.push('relics')
      // reroll — run 1 round 4 (owner 2026-12-19: a ghost shows it in round 4), or any later run.
      // Idea 4 (0.6.1 analysis, owner 2026-12-21): earlier, from round 2, the moment a first-run
      // shop is sold out with gold left — its reroll is free then (run.ts `emptyShopFreeReroll`).
      const soldOut = w.phase === 'shop' && w.gold >= 1 && w.offers.some((o) => o.kind === 'unit') && w.offers.every((o) => o.kind !== 'unit' || o.sold)
      if (laterRun || w.round >= 4 || (w.round >= 2 && soldOut)) out.push('reroll')
      // freeze — run 3.
      if ((w.runIndex ?? 1) >= 3) out.push('freeze')
      // league — the first round win. The global rank comes with it (owner
      // 2026-12-16: the first win already scores trophies — "wanna be the best"
      // belongs there, not at the end of the first run); it pops right after
      // the league badge (REVEAL_ORDER).
      if (facts.won || w.wins > 0 || (p?.trophies ?? 0) > 0 || finishedRun) out.push('league', 'leaderboard')
    } else if (facts.won) {
      out.push('league')
    }
    // codex — the first discovery (a merge into a new form); the queue holds it
    // until the discovery reveal has ended.
    if (facts.discovered || (p?.discovered ?? []).some((t) => (familyOfTier(t)?.rank ?? 1) >= 2)) out.push('codex')
    // sell — run 2, or the first buy blocked by a full bench.
    if (laterRun || facts.blockedFull) out.push('sell')
    if (facts.achievement) out.push('achievements')
    // (`leaderboard` stays here too: the catch-up for a world-less check.)
    if (finishedRun) out.push('battlePass', 'leaderboard', 'garrison')
    // armory — the war chest can first afford an unlock, or the first run ends.
    const chest = deps.warChest ? deps.warChest() : (w?.warChest ?? 0)
    const pools = p?.unlockedFamilies && p.unlockedRelics ? { unlockedFamilies: p.unlockedFamilies, unlockedRelics: p.unlockedRelics } : null
    if (finishedRun || (pools && armoryAffordable(pools, chest))) out.push('armory')
    const first = deps.firstDay()
    if (first && deps.today() > first) out.push('dailyRewards')
    return REVEAL_ORDER.filter((f) => out.includes(f))
  }

  const enqueueDue = (): void => {
    for (const f of due()) if (!deps.visible(f) && !queue.includes(f)) queue.push(f)
  }

  const tick = (): void => {
    const now = deps.now()
    const dt = Math.max(0, Math.min(1000, now - lastTick))
    lastTick = now
    const w = deps.world()
    if (w?.phase === 'battle' && !deps.paused()) battleClock += dt / 1000
    enqueueDue()
    // Drop anything that got revealed some other way (hydration, another tab).
    for (let i = queue.length - 1; i >= 0; i--) if (deps.visible(queue[i]!)) queue.splice(i, 1)
    if (!queue.length) return
    const inBattle = w?.phase === 'battle'
    // Urgent reveals are STATE the next shop roll reads — they go through even
    // under a modal (the control itself pops whenever it mounts, fresh).
    const urgent = inBattle ? -1 : queue.findIndex((f) => URGENT.has(f))
    if (urgent >= 0) {
      const f = queue.splice(urgent, 1)[0]!
      lastRevealAt = now
      deps.reveal(f)
      return
    }
    if (deps.busy()) return
    const idx = queue.findIndex((f) => !inBattle || BATTLE_OK.has(f))
    if (idx < 0) return
    if (now - lastRevealAt < gap) return
    if (w?.phase === 'shop' && now - shopOpenAt < settle) return
    const f = queue.splice(idx, 1)[0]!
    lastRevealAt = now
    deps.reveal(f)
  }

  const onEvent = (e: LegionEvent): void => {
    switch (e.type) {
      case 'fight': battleClock = 0; break
      case 'shopOpen': {
        shopOpenAt = deps.now()
        // A session that crosses midnight earns its day-2 reveal at the next shop.
        if (!deps.firstDay()) deps.noteFirstDay(deps.today())
        break
      }
      case 'buyBlocked': if (e.reason === 'full') facts.blockedFull = true; break
      case 'battleEnd': if (e.outcome === 'win' && !e.showOff) facts.won = true; break
      case 'runEnd': facts.runEnded = true; break
      case 'discover': facts.discovered = true; break
      case 'featureRevealed': lastRevealAt = Math.max(lastRevealAt, deps.now()); break
      default: break
    }
  }

  return {
    onEvent,
    tick,
    noteAchievement: () => { facts.achievement = true },
    queued: () => [...queue],
    pendingNow: () => {
      // Read the state now (not the last tick's queue): the lesson engine ticks
      // on its own clock and must see a reveal the instant it becomes due.
      enqueueDue()
      const inBattle = deps.world()?.phase === 'battle'
      return queue.some((f) => !deps.visible(f) && (!inBattle || BATTLE_OK.has(f)))
    },
    due
  }
}
