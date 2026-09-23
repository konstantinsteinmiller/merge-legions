/**
 * Every wordless lesson of GDD §9, as data: when it wants to show, what it
 * looks like, and which bus event means "the player did it".
 *
 * ORDER IS PRIORITY. Only one lesson shows at a time; the engine walks this
 * list top to bottom and shows the first one whose trigger holds and whose
 * anchors are on screen. The moments tied to an event (a heart cracking, the
 * first win pip filling, the boss looming) come first because their window is
 * short; the first-run chain buy → merge → deploy → fight comes next; the
 * earned-feature lessons after that, quietest last.
 *
 * PURE (no Vue / DOM): anchors are checked through `ctx.has`, so the same table
 * drives the real scene, the dev lab and the jsdom tests.
 */
import type { LessonId, RunPhase, FeatureId, RelicId, BossId } from '@/game/legion/types'
import type { LegionEvent } from '@/game/legion/events'
import type { ArtKey } from '@/game/artCatalogue'
import { isBossRound, REROLL_COST, RELIC_SLOTS, UNIT_COST } from '@/game/legion/constants'
import type { LessonPlan, BeckonSpec, ArcSpec } from '@/use/lessons/plan'
import {
  type LessonWorld, type Owned,
  affordableUnitOffers, benchAndLineFull, bestBenchUnit, bestOwned, familyColor, firstEmpty,
  lineCount, lineTraitFamilies, locAnchor, offerTwinsOwned, ownedCount, rangedBeforeMelee,
  tierOf, twinBuyable, twinPair, weakestOwned,
  GOLD, ICE, PACT, HEART
} from '@/use/lessons/world'

/** A bus event armed an event-driven lesson (hearts, crown path, bench full). */
export interface PendingTrigger {
  at: number
  /** Expires (ms epoch). */
  until: number
  variant?: string
  lives?: number
}

export interface LessonCtx {
  w: LessonWorld
  now: number
  visible: (f: FeatureId) => boolean
  /** Seconds since FIGHT, paused time excluded (0 outside battle). */
  battleClock: number
  /** ms since the player's hand last touched the scene. */
  idleFor: number
  pending: PendingTrigger | null
  has: (anchor: string) => boolean
}

export interface LessonDef {
  id: LessonId
  /** The basics (buy / merge / deploy / fight): gated on first-timer detection, skipped for veterans. */
  core?: boolean
  phases: readonly RunPhase[]
  /** Hand-idle required before it shows, ms (default 900). */
  idleMs?: number | ((c: LessonCtx) => number)
  /** Completes by itself after this much on-screen time, ms. */
  autoMs?: number
  /** The bus event(s) that mean "the player did it". */
  doneOn?: (e: LegionEvent) => boolean
  /** Does a completion count before the lesson was ever armed/shown? (default true) */
  preLearn?: boolean
  /** Event-driven lessons: the event that arms them, and for how long (ms). */
  armedBy?: (e: LegionEvent) => Omit<PendingTrigger, 'at' | 'until'> | null
  armMs?: number
  /** The player demonstrably knows it already (e.g. already plays at 2×). */
  alreadyKnown?: (w: LessonWorld) => boolean
  /** Retire after this many exposures the player chose to ignore — never nag. */
  maxExposures?: number
  /** One exposure lasts at most this long, then waits for the next touch + idle. */
  showCapMs?: number
  plan: (c: LessonCtx) => LessonPlan | null
}

/** GDD §5 relic → skill-icon art key (relics.ts is the battle workstream's; this is only the echo). */
export const RELIC_ART: Record<RelicId, ArtKey> = {
  meteor: 'meteor-button',
  heal: 'spell-heal',
  reviveGuard: 'spell-revive',
  shieldCrest: 'spell-defender',
  warcry: 'spell-warcry',
  legionCall: 'spell-legion',
  executionersMark: 'spell-execute',
  soulPact: 'spell-pact'
}

const BOSS_ORDER: readonly BossId[] = ['slime-tower', 'orc', 'fire-dragon', 'troll', 'worm', 'silver-dragon']
export const bossForRound = (round: number): BossId =>
  BOSS_ORDER[Math.max(0, Math.floor(round / 5) - 1) % BOSS_ORDER.length]!

const METEOR = '#ff7a2f'

/** The merge visual: both twins breathe in lockstep, an arc carries one onto the other. */
const twinVisual = (c: LessonCtx): LessonPlan | null => {
  const pair = twinPair(c.w)
  if (!pair) return null
  const from = locAnchor(pair.from.loc)
  const to = locAnchor(pair.to.loc)
  const color = familyColor(pair.to.unit.family)
  return {
    beckon: [
      { anchor: from, color, mode: 'twin' },
      { anchor: to, color, mode: 'twin' }
    ],
    arcs: [{ from, to, color, color2: '#fff4d6', echo: { kind: 'unit', tier: tierOf(pair.from.unit) } }],
    requires: [from, to]
  }
}

/** The sell visual: the shop area turns into a coin zone, the weakest unit arcs into it. */
const sellVisual = (c: LessonCtx): LessonPlan | null => {
  const low: Owned | null = weakestOwned(c.w)
  if (!low || !c.has('shop-area')) return null
  const a = locAnchor(low.loc)
  const color = familyColor(low.unit.family)
  return {
    zones: [{ anchor: 'shop-area', tone: 'coin' }],
    sparks: [{ anchor: 'shop-area', tone: 'coin' }],
    beckon: [{ anchor: a, color, mode: 'breathe' }],
    arcs: [{ from: a, to: 'shop-area', color, color2: GOLD, echo: { kind: 'unit', tier: tierOf(low.unit) } }],
    requires: ['shop-area', a]
  }
}

export const LESSON_DEFS: readonly LessonDef[] = [
  // ── Moments: short windows, highest priority ────────────────────────────
  {
    id: 'hearts',
    phases: ['battle', 'recap', 'shop'],
    idleMs: 250,
    autoMs: 3400,
    preLearn: false,
    armedBy: (e) => (e.type === 'lossForgiven'
      ? { variant: 'forgiven' }
      : e.type === 'lifeLost' ? { variant: 'lost', lives: e.lives } : null),
    armMs: 15000,
    plan: (c) => {
      if (!c.pending || !c.has('hearts')) return null
      const forgiven = c.pending.variant === 'forgiven'
      // Lost: the heart that just emptied (hearts render full-first). Forgiven: the last full one.
      const index = forgiven ? Math.max(0, c.w.lives - 1) : Math.max(0, c.pending.lives ?? c.w.lives)
      return {
        moment: { kind: 'heart', variant: forgiven ? 'forgiven' : 'lost', anchor: `hearts#${index}`, color: HEART },
        beckon: [{ anchor: 'hearts', color: forgiven ? '#ffd6e0' : HEART, mode: 'still' }],
        requires: ['hearts']
      }
    }
  },
  {
    id: 'crownPath',
    phases: ['battle', 'recap', 'shop'],
    idleMs: 250,
    autoMs: 2800,
    preLearn: false,
    armedBy: (e) => (e.type === 'battleEnd' && e.outcome === 'win' ? {} : null),
    armMs: 12000,
    plan: (c) => {
      if (!c.pending || !c.has('wins')) return null
      const pip = Math.max(0, c.w.wins - 1)
      const from = c.has('line-0') ? 'line-0' : '@arena'
      return {
        moment: { kind: 'crown', from, to: `wins#${pip}`, color: GOLD },
        beckon: [{ anchor: 'wins', color: GOLD, mode: 'still' }],
        requires: ['wins']
      }
    }
  },
  {
    id: 'boss',
    phases: ['shop'],
    idleMs: 900,
    autoMs: 4400,
    preLearn: false,
    plan: (c) => (isBossRound(c.w.round) && c.has('line-0')
      ? { moment: { kind: 'boss', boss: bossForRound(c.w.round) }, requires: ['line-0'] }
      : null)
  },

  // ── Battle ───────────────────────────────────────────────────────────────
  {
    id: 'meteor',
    phases: ['battle'],
    idleMs: 300,
    maxExposures: 3,
    doneOn: (e) => e.type === 'meteorCast',
    plan: (c) => {
      // The relic auto-casts at 6 s: teach inside the window where a tap still matters.
      if (!c.w.relics.includes('meteor') || c.battleClock < 1.2 || c.battleClock > 5.6 || !c.has('meteor-btn')) return null
      return {
        beckon: [{ anchor: 'meteor-btn', color: METEOR }],
        ripples: [{ anchor: 'meteor-btn', color: METEOR }],
        sparks: [{ anchor: 'meteor-btn', tone: 'ember' }],
        requires: ['meteor-btn']
      }
    }
  },
  {
    id: 'speed',
    phases: ['battle'],
    idleMs: 300,
    maxExposures: 3,
    doneOn: (e) => e.type === 'battleSpeed',
    alreadyKnown: (w) => w.speed === 2,
    plan: (c) => {
      if (!c.visible('speed') || c.battleClock < 3 || c.w.speed === 2 || !c.has('speed-btn')) return null
      return {
        beckon: [{ anchor: 'speed-btn', color: GOLD }],
        ripples: [{ anchor: 'speed-btn', color: GOLD }],
        requires: ['speed-btn']
      }
    }
  },

  // ── A blocked buy: show the way out right where the player is stuck ──────
  {
    id: 'benchFull',
    phases: ['shop'],
    idleMs: 600,
    preLearn: false,
    maxExposures: 3,
    showCapMs: 8000,
    armedBy: (e) => (e.type === 'buyBlocked' && e.reason === 'full' ? {} : null),
    armMs: 20000,
    doneOn: (e) => e.type === 'merge' || e.type === 'sell',
    plan: (c) => {
      if (!c.pending) return null
      return twinVisual(c) ?? (c.visible('sell') ? sellVisual(c) : null)
    }
  },

  // ── The first-run chain (GDD §8: first merge ≤ 10 s, first battle ≤ 25 s) ─
  {
    id: 'buy',
    core: true,
    phases: ['shop'],
    doneOn: (e) => e.type === 'buy',
    plan: (c) => {
      if (ownedCount(c.w) > 0) return null
      const i = affordableUnitOffers(c.w).find((k) => c.has(`shop-card-${k}`))
      if (i === undefined) return null
      const unit = c.w.offers[i]!.unit!
      const card = `shop-card-${i}`
      const color = familyColor(unit.family)
      const bench = firstEmpty(c.w.bench)
      const to = bench >= 0 ? `bench-${bench}` : `line-${Math.max(0, firstEmpty(c.w.line))}`
      const beckon: BeckonSpec[] = [{ anchor: card, color }]
      const arcs: ArcSpec[] = []
      if (c.has(to)) {
        beckon.push({ anchor: to, color: GOLD, mode: 'still' })
        arcs.push({ from: card, to, color, color2: '#fff4d6', echo: { kind: 'unit', tier: tierOf(unit) } })
      }
      return { beckon, arcs, requires: [card] }
    }
  },
  {
    id: 'merge',
    core: true,
    phases: ['shop'],
    doneOn: (e) => e.type === 'merge',
    plan: twinVisual
  },
  {
    id: 'deploy',
    core: true,
    phases: ['shop'],
    // While a twin is still buyable the player is mid-thought ("buy another one") —
    // give them room before pointing at the line.
    idleMs: (c) => (twinBuyable(c.w) ? 3000 : 900),
    doneOn: (e) =>
      e.type === 'place'
      || (e.type === 'buy' && e.to.zone === 'line')
      || (e.type === 'move' && e.from.zone === 'bench' && e.to.zone === 'line'),
    plan: (c) => {
      const slot = firstEmpty(c.w.line)
      const src = bestBenchUnit(c.w)
      if (slot < 0 || !src) return null
      const from = locAnchor(src.loc)
      const to = `line-${slot}`
      const color = familyColor(src.unit.family)
      return {
        beckon: [
          { anchor: from, color, mode: 'breathe' },
          { anchor: to, color: GOLD, mode: 'slot' }
        ],
        arcs: [{ from, to, color, color2: '#fff4d6', echo: { kind: 'unit', tier: tierOf(src.unit) } }],
        requires: [from, to]
      }
    }
  },

  // ── Earned mechanics ─────────────────────────────────────────────────────
  {
    id: 'trait',
    phases: ['shop'],
    autoMs: 4000,
    preLearn: false,
    plan: (c) => {
      const t = lineTraitFamilies(c.w)[0]
      if (!t || !c.has('trait-chips')) return null
      const color = familyColor(t.family)
      const units = t.slots.map((i) => `line-${i}`)
      return {
        beckon: [
          { anchor: 'trait-chips', color, mode: 'breathe' },
          ...units.map((a): BeckonSpec => ({ anchor: a, color, mode: 'twin' }))
        ],
        glints: [{ anchor: 'trait-chips', tone: 'gold' }],
        thread: { anchors: [...units, 'trait-chips'], color },
        requires: ['trait-chips', ...units]
      }
    }
  },
  {
    id: 'soulPact',
    phases: ['shop'],
    maxExposures: 4,
    showCapMs: 9000,
    doneOn: (e) => e.type === 'soulPact',
    plan: (c) => {
      const o = c.w.offers.find((x) => x.kind === 'relic' && x.relic === 'soulPact' && !x.sold)
      if (!o || o.cost > c.w.gold || ownedCount(c.w) < 2 || !c.has('shop-relic')) return null
      const best = bestOwned(c.w)
      if (!best) return null
      const to = locAnchor(best.loc)
      if (!c.has(to)) return null
      return {
        beckon: [
          { anchor: 'shop-relic', color: PACT },
          { anchor: to, color: familyColor(best.unit.family), mode: 'still' }
        ],
        arcs: [{ from: 'shop-relic', to, color: PACT, color2: familyColor(best.unit.family), echo: { kind: 'art', key: RELIC_ART.soulPact } }],
        requires: ['shop-relic', to]
      }
    }
  },
  {
    id: 'relic',
    phases: ['shop'],
    maxExposures: 4,
    showCapMs: 9000,
    doneOn: (e) => e.type === 'relicBuy',
    plan: (c) => {
      if (!c.visible('relics') || c.w.relics.length >= RELIC_SLOTS) return null
      const o = c.w.offers.find((x) => x.kind === 'relic' && !x.sold && !!x.relic && x.relic !== 'soulPact')
      if (!o || o.cost > c.w.gold || !c.has('shop-relic')) return null
      const arcs: ArcSpec[] = c.has('relic-strip')
        ? [{ from: 'shop-relic', to: 'relic-strip', color: GOLD, color2: '#fff3c4', echo: { kind: 'art', key: RELIC_ART[o.relic!] } }]
        : []
      return {
        beckon: [{ anchor: 'shop-relic', color: GOLD }],
        glints: [{ anchor: 'shop-relic', tone: 'gold' }],
        arcs,
        requires: ['shop-relic']
      }
    }
  },
  {
    id: 'sell',
    phases: ['shop'],
    maxExposures: 4,
    showCapMs: 9000,
    doneOn: (e) => e.type === 'sell',
    plan: (c) => {
      // A twin is the better way out of a full bench — the merge/benchFull lessons point there.
      if (!c.visible('sell') || !benchAndLineFull(c.w) || twinPair(c.w)) return null
      return sellVisual(c)
    }
  },
  {
    id: 'fight',
    core: true,
    phases: ['shop'],
    doneOn: (e) => e.type === 'fight',
    plan: (c) => {
      if (lineCount(c.w) < 1 || !c.has('fight-btn')) return null
      // "Done shopping": out of gold, out of room, nothing left to buy — or simply
      // standing still with a ready line for a while.
      const done = c.w.gold < UNIT_COST || benchAndLineFull(c.w) || affordableUnitOffers(c.w).length === 0 || c.idleFor >= 5000
      if (!done) return null
      return {
        beckon: [{ anchor: 'fight-btn', color: GOLD }],
        ripples: [{ anchor: 'fight-btn', color: GOLD }],
        requires: ['fight-btn']
      }
    }
  },
  {
    id: 'arrange',
    phases: ['shop'],
    idleMs: 1800,
    maxExposures: 3,
    showCapMs: 7000,
    doneOn: (e) => e.type === 'move' && e.from.zone === 'line' && e.to.zone === 'line',
    plan: (c) => {
      const p = rangedBeforeMelee(c.w)
      if (!p) return null
      const a = `line-${p.ranged}`
      const b = `line-${p.melee}`
      const ra = c.w.line[p.ranged]!
      const mb = c.w.line[p.melee]!
      return {
        beckon: [
          { anchor: a, color: familyColor(ra.family), mode: 'still' },
          { anchor: b, color: familyColor(mb.family), mode: 'still' }
        ],
        arcs: [
          { from: a, to: b, color: familyColor(ra.family), color2: '#ffffff', soft: true, echo: { kind: 'unit', tier: tierOf(ra) } },
          { from: b, to: a, color: familyColor(mb.family), color2: '#ffffff', soft: true, bow: -1, echo: { kind: 'unit', tier: tierOf(mb) } }
        ],
        requires: [a, b]
      }
    }
  },
  {
    id: 'reroll',
    phases: ['shop'],
    idleMs: 1500,
    maxExposures: 3,
    showCapMs: 7000,
    doneOn: (e) => e.type === 'reroll',
    plan: (c) => {
      if (!c.visible('reroll') || c.w.gold < REROLL_COST || !c.has('reroll-btn')) return null
      // Useful when nothing on offer would pair with what the player owns.
      if (affordableUnitOffers(c.w).some((i) => offerTwinsOwned(c.w, i))) return null
      return { beckon: [{ anchor: 'reroll-btn', color: GOLD, mode: 'wiggle' }], requires: ['reroll-btn'] }
    }
  },
  {
    id: 'freeze',
    phases: ['shop'],
    idleMs: 1500,
    maxExposures: 3,
    showCapMs: 7000,
    doneOn: (e) => e.type === 'freeze' && e.frozen,
    plan: (c) => {
      if (!c.visible('freeze')) return null
      // Worth keeping for next round: the gold is spent (or no room) and a good card remains.
      if (c.w.gold >= UNIT_COST && !benchAndLineFull(c.w)) return null
      let best = -1
      let bestScore = -1
      c.w.offers.forEach((o, i) => {
        if (o.kind !== 'unit' || o.sold || o.frozen || !o.unit || !c.has(`freeze-${i}`)) return
        const score = (offerTwinsOwned(c.w, i) ? 100 : 0) + o.unit.rank
        if (score > bestScore) { best = i; bestScore = score }
      })
      if (best < 0) return null
      const a = `freeze-${best}`
      return {
        beckon: [{ anchor: a, color: ICE }],
        glints: [{ anchor: a, tone: 'ice' }],
        sparks: [{ anchor: a, tone: 'snow' }],
        requires: [a]
      }
    }
  }
]

export const LESSON_IDS: readonly LessonId[] = LESSON_DEFS.map((d) => d.id)
export const lessonDef = (id: LessonId): LessonDef | undefined => LESSON_DEFS.find((d) => d.id === id)
