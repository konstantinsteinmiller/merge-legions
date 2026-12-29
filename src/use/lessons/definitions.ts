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
import type { LessonId, RunPhase, FeatureId, RelicId, BossId, FamilyId, UnitRef } from '@/game/legion/types'
import type { LegionEvent } from '@/game/legion/events'
import type { ArtKey } from '@/game/artCatalogue'
import { ALL_FAMILY_ORDER, FAMILIES, isFusion } from '@/game/legion/families'
import { CROSS_MERGE_FROM_ROUND, crossMergeResult } from '@/game/legion/shop'
import { freeRerollRound, isBossRound, REROLL_COST, RELIC_SLOTS, MIN_UNIT_COST } from '@/game/legion/constants'
import type { LessonPlan, BeckonSpec, ArcSpec } from '@/use/lessons/plan'
import {
  type LessonWorld, type Owned,
  affordableUnitOffers, benchAndLineFull, bestBenchUnit, bestOwned, familyColor, familySlots, firstEmpty,
  lineCount, locAnchor, offerTwinsOwned, ownedCount, ownedUnits, rangedBeforeMelee,
  tierOf, twinBuyable, twinPair, weakestOwned,
  GOLD, ICE, PACT, HEART, WAR_CHEST
} from '@/use/lessons/world'

/** A bus event armed an event-driven lesson (hearts, crown path, bench full,
 *  a trait switching on / firing, a merge). */
export interface PendingTrigger {
  at: number
  /** Expires (ms epoch). */
  until: number
  variant?: string
  lives?: number
  /** Trait lessons: the level that switched on / fired. */
  level?: 2 | 4 | 5
  /** Trait payoff: the sim entity the effect happened to. */
  entity?: number
  /** Rank lesson: where the merged unit stands (`bench-3`, `line-0`) and its new rank. */
  loc?: string
  rank?: number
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
  /** This lesson is on screen right now (a plan may relax what it needs to keep going). */
  showing?: boolean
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
  /** While this holds, doing the thing (or an auto lesson running its course)
   *  does not retire the lesson: it rests until the next touch and comes back.
   *  It retires once this turns false (if it was done meanwhile). */
  holdUntil?: (w: LessonWorld) => boolean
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
type MergeZone = 'bench' | 'line'

/** What the merge demo shows after the fusion: the next tier, and its diamonds ranking up. */
const mergeDemo = (to: UnitRef): NonNullable<ArcSpec['demo']> => {
  const fam = FAMILIES[to.family]
  return {
    result: { kind: 'unit', tier: tierOf({ ...to, rank: to.rank + 1 }) },
    pips: { from: Math.floor(to.rank), color: fam.color, deep: fam.colorDeep }
  }
}

/**
 * The merge visual for one ZONE (owner, 2026-12-17: a first-timer is shown it on
 * repeat until they have merged once onto the bench AND once onto the line).
 * An owned pair landing in `zone` first; else a shop card dropped on its owned twin.
 */
const twinVisual = (zone: MergeZone) => (c: LessonCtx): LessonPlan | null => {
  // Idea 2 (0.6.1): the prologue's card stands in the arena over its twin and presses itself
  // after 3 s (PrologueCard) — no second, dragging hand on that screen.
  if (c.w.showOff) return null
  const pair = twinPair(c.w, zone)
  if (!pair) return buyMergeVisual(c, zone)
  const from = locAnchor(pair.from.loc)
  const to = locAnchor(pair.to.loc)
  const color = familyColor(pair.to.unit.family)
  return {
    beckon: [
      { anchor: from, color, mode: 'twin' },
      { anchor: to, color, mode: 'twin' }
    ],
    // Roadmap #4: don't trust the player to find the drag — a ghost hand drags
    // one twin onto the other, the two fuse and the next tier ranks up where they meet.
    arcs: [{
      from, to, color, color2: '#fff4d6',
      echo: { kind: 'unit', tier: tierOf(pair.from.unit) },
      demo: mergeDemo(pair.to.unit)
    }],
    requires: [from, to]
  }
}

/** Any merge, wherever it lands (the bench-full way out). */
const anyTwinVisual = (c: LessonCtx): LessonPlan | null => {
  const pair = twinPair(c.w)
  return twinVisual(pair ? (pair.to.loc.zone as MergeZone) : 'line')(c) ?? twinVisual('bench')(c)
}

/**
 * The FIRST merge most players can make is a buy: the scripted opening shop
 * holds three Magma Motes, the player owns one after the buy lesson, and no
 * owned pair exists yet — so the pair visual above had nothing to show and the
 * opening minute never taught merging (owner, 2026-12-13). Here the ghost hand
 * drags a GHOST of the matching shop card onto the owned unit; on the way it
 * turns into the unit, the two fuse, and the next tier ranks up where they meet.
 * A card dropped on its twin buys and merges in one move.
 */
const buyMergeVisual = (c: LessonCtx, zone: MergeZone): LessonPlan | null => {
  for (const i of affordableUnitOffers(c.w)) {
    if (!offerTwinsOwned(c.w, i)) continue
    const card = `shop-card-${i}`
    const unit = c.w.offers[i]!.unit!
    const twin = ownedUnits(c.w).find((o) => o.loc.zone === zone && o.unit.family === unit.family && o.unit.rank === unit.rank)
    if (!twin || !c.has(card)) continue
    const to = locAnchor(twin.loc)
    const color = familyColor(unit.family)
    return {
      beckon: [
        { anchor: card, color, mode: 'twin' },
        { anchor: to, color, mode: 'twin' }
      ],
      arcs: [{
        from: card, to, color, color2: '#fff4d6',
        echo: { kind: 'unit', tier: tierOf(unit) },
        demo: { ...mergeDemo(twin.unit), card: true }
      }],
      requires: [card, to]
    }
  }
  return null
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

/**
 * The shop hints (drag-and-drop arcs, the merge ghost, the rank-up show-off)
 * keep coming back until round 3 of the first run is fought (owner,
 * 2026-12-19): first-timers who learned a move once still got lost later.
 */
export const SHOP_HINTS_UNTIL_ROUND = 3
export const inShopHintWindow = (w: LessonWorld): boolean => w.runIndex <= 1 && w.round <= SHOP_HINTS_UNTIL_ROUND

/**
 * The shop's drag-and-drop beat inside the hint window, once the player owns
 * units: a card arcs straight onto a free pad in the arena (playtest
 * 2026-12-19: the first shop after the prologue showed NO hint — the player
 * owned one unit, had no pair and an empty bench, so buy / merge / deploy all
 * had nothing to point at). A merge to show always goes first (the merge
 * lessons own that), and a card that pairs with another card on offer is
 * preferred: buying it sets up the merge the next hint shows.
 */
const shopBuyVisual = (c: LessonCtx): LessonPlan | null => {
  if (!inShopHintWindow(c.w)) return null
  // A pair to merge, or a bench unit waiting for a free pad: those hints go first.
  if (twinPair(c.w) || (bestBenchUnit(c.w) && firstEmpty(c.w.line) >= 0)) return null
  const affordable = affordableUnitOffers(c.w).filter((k) => c.has(`shop-card-${k}`))
  if (!affordable.length || affordable.some((k) => offerTwinsOwned(c.w, k))) return null
  const line = firstEmpty(c.w.line)
  const to = line >= 0 ? `line-${line}` : firstEmpty(c.w.bench) >= 0 ? `bench-${firstEmpty(c.w.bench)}` : null
  if (!to || !c.has(to)) return null
  const pairs = (k: number): boolean => affordable.some((j) => j !== k && sameOffer(c.w, j, k))
  const i = affordable.find(pairs) ?? affordable[0]!
  const unit = c.w.offers[i]!.unit!
  const card = `shop-card-${i}`
  const color = familyColor(unit.family)
  // Playtest 0.6.0: on desktop / landscape the brackets framed the air above the
  // pad and the ghost only flashed at the end of each arc. Now the pad disc itself
  // is framed and lit, and a ghost hand carries the CARD onto it and sets the unit
  // down, which keeps standing there until the loop fades (owner 2026-12-20).
  const target = line >= 0 ? padTarget(c, to) : to
  return {
    beckon: [{ anchor: card, color }, { anchor: target, color: GOLD, mode: line >= 0 ? 'slot' : 'still' }],
    arcs: [{ from: card, to, color, color2: '#fff4d6', echo: { kind: 'unit', tier: tierOf(unit) }, demo: { card: true, place: true } }],
    requires: [card, to]
  }
}
/** A line slot's pad disc when it is on screen (else the slot itself). */
const padTarget = (c: LessonCtx, slot: string): string => (c.has(`${slot}~pad`) ? `${slot}~pad` : slot)
const sameOffer = (w: LessonWorld, a: number, b: number): boolean => {
  const x = w.offers[a]?.unit
  const y = w.offers[b]?.unit
  return !!x && !!y && x.family === y.family && x.rank === y.rank
}

/**
 * The CROSS-FAMILY merge (owner 2026-12-20), wordless: two partner
 * families of the same rank fuse into their fusion line one rank up. The round-5
 * shop guarantees a card that does it with something the player owns; the ghost
 * hand carries that CARD onto its partner, the arc runs from one family's colour
 * into the other's, the two fuse and the fusion form pops out with its new diamond.
 * Without a card, an owned pair shows the same move. Twins are left to the merge
 * lessons (a twin merge always wins on a drop).
 */
const crossMergeVisual = (c: LessonCtx): LessonPlan | null => {
  // Fusing works in every round; the demo waits for the shop that guarantees a card for it.
  if (c.w.round < CROSS_MERGE_FROM_ROUND) return null
  const owned = ownedUnits(c.w)
  const show = (from: string, to: string, src: UnitRef, dst: Owned, card: boolean): LessonPlan | null => {
    const result = crossMergeResult(src, dst.unit)
    if (!result) return null
    const fam = FAMILIES[result.family]
    const a = familyColor(src.family)
    const b = familyColor(dst.unit.family)
    return {
      beckon: [
        { anchor: from, color: a, mode: 'twin' },
        { anchor: to, color: b, mode: 'twin' }
      ],
      arcs: [{
        from, to, color: a, color2: b,
        echo: { kind: 'unit', tier: tierOf(src) },
        demo: {
          result: { kind: 'unit', tier: tierOf(result) },
          pips: { from: Math.floor(dst.unit.rank), color: fam.color, deep: fam.colorDeep },
          ...(card ? { card: true } : {})
        }
      }],
      requires: [from, to]
    }
  }
  for (const i of affordableUnitOffers(c.w)) {
    const unit = c.w.offers[i]!.unit!
    const card = `shop-card-${i}`
    if (!c.has(card)) continue
    const partner = owned.find((o) => !isFusion(o.unit.family) && crossMergeResult(unit, o.unit) && c.has(locAnchor(o.loc)))
    if (partner) return show(card, locAnchor(partner.loc), unit, partner, true)
  }
  for (const x of owned) {
    const y = owned.find((o) => o !== x && crossMergeResult(x.unit, o.unit))
    if (!y) continue
    const from = locAnchor(x.loc)
    const to = locAnchor(y.loc)
    if (c.has(from) && c.has(to)) return show(from, to, x.unit, y, false)
  }
  return null
}

/** Seen the first battle of run 1 yet? (Round 1 of the first run belongs to buy → merge → deploy → FIGHT.) */
const pastFirstRound = (w: LessonWorld): boolean => w.runIndex > 1 || w.round >= 2

/**
 * The trait ANTICIPATION (GDD §9): the line holds `have` (1 or 3) units of a
 * family and the shop offers another one the player can afford — so buying it
 * into the free slot would switch the family's trait on (2) or up (4). The
 * card, the family's line units and its chip pulse in lockstep, the chip's
 * next pip glows empty ("1/2", "3/4"), and an arc carries the card's echo
 * into the front-most free line slot.
 */
const traitHintVisual = (c: LessonCtx, have: 1 | 3): LessonPlan | null => {
  if (!pastFirstRound(c.w)) return null
  const slot = firstEmpty(c.w.line)
  if (slot < 0) return null
  const to = `line-${slot}`
  if (!c.has(to)) return null
  const bySlots = familySlots(c.w.line)
  // A card that would NOT merge on arrival reads cleanest ("one more of these").
  const offers = affordableUnitOffers(c.w)
    .filter((i) => (bySlots.get(c.w.offers[i]!.unit!.family)?.length ?? 0) === have)
    .sort((a, b) => Number(offerTwinsOwned(c.w, a)) - Number(offerTwinsOwned(c.w, b)) || a - b)
  for (const i of offers) {
    const unit = c.w.offers[i]!.unit!
    const card = `shop-card-${i}`
    const chip = `trait-chip-${unit.family}`
    const units = (bySlots.get(unit.family) ?? []).map((k) => `line-${k}`)
    if (!c.has(card) || !c.has(chip) || !units.every((a) => c.has(a))) continue
    const color = familyColor(unit.family)
    const strong = have === 3
    return {
      beckon: [
        { anchor: card, color, mode: 'twin' },
        ...units.map((a): BeckonSpec => ({ anchor: a, color, mode: 'twin' })),
        { anchor: chip, color, mode: 'twin', strong },
        { anchor: to, color, mode: 'slot' }
      ],
      arcs: [{ from: card, to, color, color2: '#fff4d6', echo: { kind: 'unit', tier: tierOf(unit) } }],
      ...(strong ? { glints: [{ anchor: chip, tone: 'gold' as const }], sparks: [{ anchor: chip, tone: 'ember' as const }] } : {}),
      requires: [card, chip, to, ...units]
    }
  }
  return null
}

/** Activation: the family's trait just switched on in the line. */
const traitOnDef = (family: FamilyId): LessonDef => ({
  id: `traitOn-${family}`,
  phases: ['shop'],
  idleMs: 350,
  autoMs: 3600,
  preLearn: false,
  armedBy: (e) => (e.type === 'traitActive' && e.family === family ? { level: e.level } : null),
  armMs: 12000,
  plan: (c) => {
    if (!c.pending) return null
    // Idea 5 (0.6.1 analysis): in the first run the trait lesson waits for a second family
    // on the line — an all-Ember line has nothing to contrast the trait with.
    if (c.w.runIndex === 1 && familySlots(c.w.line).size < 2) return null
    const slots = familySlots(c.w.line).get(family) ?? []
    const chip = `trait-chip-${family}`
    if (slots.length < 2 || !c.has(chip)) return null
    const units = slots.map((k) => `line-${k}`)
    const color = familyColor(family)
    const level = c.pending.level === 4 || slots.length >= 4 ? 4 : 2
    return {
      beckon: [
        { anchor: chip, color, mode: 'twin', strong: level === 4 },
        ...units.map((a): BeckonSpec => ({ anchor: a, color, mode: 'twin' }))
      ],
      thread: { anchors: [...units, chip], color },
      moment: { kind: 'traitGlyph', family, level, chip },
      requires: [chip, ...units]
    }
  }
})

/** Payoff: the family's trait just fired in battle (the battle tap's `traitEffect`). */
const traitFxDef = (family: FamilyId): LessonDef => ({
  id: `traitFx-${family}`,
  phases: ['battle'],
  idleMs: 0,
  autoMs: 2600,
  preLearn: false,
  armedBy: (e) => (e.type === 'traitEffect' && e.family === family ? { entity: e.entity, level: e.level } : null),
  armMs: 6000,
  plan: (c) => {
    if (!c.pending || c.pending.entity === undefined) return null
    const target = `entity-${c.pending.entity}`
    const chip = `trait-chip-${family}`
    // The unit must be there to START; once showing, a unit that falls mid-way
    // does not cut the beat short (the glyph holds where it stood).
    if (!c.has(chip) || (!c.showing && !c.has(target))) return null
    return {
      beckon: [{ anchor: chip, color: familyColor(family), mode: 'twin' }],
      moment: { kind: 'traitFx', family, target, chip },
      requires: [chip]
    }
  }
})

const unitAt = (w: LessonWorld, loc: string): UnitRef | null => {
  const m = /^(bench|line)-(\d+)$/.exec(loc)
  if (!m) return null
  return (m[1] === 'line' ? w.line : w.bench)[Number(m[2])] ?? null
}

/** The first shop after the show-off prologue: the ghost hand drags at once, no
 *  idle wait — the scene's first lesson. Later it comes back after a short rest. */
const mergeIdle = (c: LessonCtx): number => (c.w.runIndex === 1 && c.w.round === 1 ? 0 : 600)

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
    armedBy: (e) => (e.type === 'battleEnd' && e.outcome === 'win' && !e.showOff ? {} : null),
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

  // ── Traits switching on (one per family and fusion line: each shows its own glyph) ─
  ...ALL_FAMILY_ORDER.map(traitOnDef),

  // ── A merge adds a diamond (non-discovery merges; a discovery's reveal label
  //    plays the same fusion inside the NEW UNIT moment) ────────────────────
  {
    id: 'rank',
    holdUntil: inShopHintWindow,
    phases: ['shop'],
    idleMs: 200,
    autoMs: 3400,
    preLearn: false,
    armedBy: (e) => (e.type === 'merge' && !e.discovered ? { loc: locAnchor(e.at), rank: e.result.rank } : null),
    armMs: 2600,
    plan: (c) => {
      const loc = c.pending?.loc
      if (!loc) return null
      const u = unitAt(c.w, loc)
      if (!u || u.rank !== c.pending?.rank || u.rank < 2) return null
      const pips = `${loc}~pips`
      if (!c.has(loc) || !c.has(pips)) return null
      const fam = FAMILIES[u.family]
      return {
        beckon: [{ anchor: loc, color: fam.color, mode: 'still', halo: false }],
        moment: { kind: 'rankUp', anchor: loc, rank: u.rank, color: fam.color, deep: fam.colorDeep },
        requires: [loc, pips]
      }
    }
  },

  // ── Battle ───────────────────────────────────────────────────────────────
  // A trait at work: its glyph over the unit, a thread back to the chip.
  ...ALL_FAMILY_ORDER.map(traitFxDef),
  {
    // The first fight with mixed ranks: the strongest unit's diamonds glow as
    // the fight starts (quiet — no halo, no arc; the diamonds themselves light).
    id: 'rankBattle',
    phases: ['battle'],
    idleMs: 0,
    autoMs: 2200,
    preLearn: false,
    plan: (c) => {
      if (c.battleClock < 1.9 || c.battleClock > 5.4) return null
      let top = -1
      const ranks = new Set<number>()
      c.w.line.forEach((u, i) => {
        if (!u) return
        ranks.add(u.rank)
        if (top < 0 || u.rank > c.w.line[top]!.rank) top = i
      })
      if (top < 0 || ranks.size < 2) return null
      const pips = `fighter-${top}~pips`
      if (!c.has(pips)) return null
      return { beckon: [{ anchor: pips, color: familyColor(c.w.line[top]!.family), mode: 'twin', halo: false }], requires: [pips] }
    }
  },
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
      return anyTwinVisual(c) ?? (c.visible('sell') ? sellVisual(c) : null)
    }
  },

  // ── The first-run chain (GDD §8: first merge ≤ 10 s, first battle ≤ 25 s) ─
  {
    id: 'buy',
    holdUntil: inShopHintWindow,
    core: true,
    phases: ['shop'],
    doneOn: (e) => e.type === 'buy',
    plan: (c) => {
      if (ownedCount(c.w) > 0) return shopBuyVisual(c)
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
  // The merge is THE mechanic (owner, 2026-12-17, #Event-Analysis): a first-timer
  // is shown it on repeat — no exposure cap, back the moment the hand rests —
  // until they have merged once onto the BENCH and once onto the LINE. Two
  // lessons, one per zone, each retired only by a merge that lands there.
  {
    id: 'merge',
    holdUntil: inShopHintWindow,
    core: true,
    phases: ['shop'],
    idleMs: mergeIdle,
    doneOn: (e) => e.type === 'merge' && e.at.zone === 'bench',
    plan: twinVisual('bench')
  },
  {
    id: 'mergeLine',
    holdUntil: inShopHintWindow,
    core: true,
    phases: ['shop'],
    idleMs: mergeIdle,
    doneOn: (e) => e.type === 'merge' && e.at.zone === 'line',
    plan: twinVisual('line')
  },
  {
    id: 'deploy',
    holdUntil: inShopHintWindow,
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
      // The pad itself is framed, and a ghost of the unit stands on it the whole
      // hint (playtest 0.6.0: the arc read as an arrow into the background).
      return {
        beckon: [
          { anchor: from, color, mode: 'breathe' },
          { anchor: padTarget(c, to), color: GOLD, mode: 'slot' }
        ],
        arcs: [{ from, to, color, color2: '#fff4d6', echo: { kind: 'unit', tier: tierOf(src.unit) }, hold: true }],
        requires: [from, to]
      }
    }
  },

  // ── Earned mechanics ─────────────────────────────────────────────────────
  // Round 5+: the cross-family merge, shown until the player has made one (not a
  // core lesson: veterans meet it too — it is new to everyone).
  {
    id: 'crossMerge',
    phases: ['shop'],
    idleMs: 700,
    maxExposures: 6,
    showCapMs: 11600, // two loops of the 5.8 s demo
    doneOn: (e) => e.type === 'merge' && isFusion(e.result.family),
    plan: crossMergeVisual
  },
  // A new control (roadmap #13): explained the first shops it is there, ahead of the hints.
  {
    id: 'freeze',
    phases: ['shop'],
    idleMs: 1500,
    maxExposures: 3,
    showCapMs: 10500, // two loops of the 5 s demo
    doneOn: (e) => e.type === 'freeze' && e.frozen,
    plan: (c) => {
      // Roadmap #13: shown the first shops the snowflake is there, whatever the
      // gold — it used to wait for "the gold is spent", so a player with coins
      // met an unexplained button and never saw what it does.
      // The snowflake is on the cards from the first run on; its demo waits for run 2,
      // so the first run's shops keep teaching buy, merge and fight.
      if (c.w.runIndex < 2) return null
      let best = -1
      let bestScore = -1
      c.w.offers.forEach((o, i) => {
        if (o.kind !== 'unit' || o.sold || o.frozen || !o.unit || !c.has(`freeze-${i}`)) return
        const score = (offerTwinsOwned(c.w, i) ? 100 : 0) + o.unit.rank
        if (score > bestScore) { best = i; bestScore = score }
      })
      if (best < 0) return null
      const a = `freeze-${best}`
      const card = `shop-card-${best}`
      // The demo turns the other cards over ("next round") while this one stays.
      const others = c.w.offers.flatMap((o, i) => (i !== best && o.kind === 'unit' && !o.sold && !o.frozen && c.has(`shop-card-${i}`) ? [`shop-card-${i}`] : []))
      return {
        beckon: [{ anchor: a, color: ICE, mode: 'still' }],
        glints: [{ anchor: a, tone: 'ice' }],
        moment: { kind: 'freeze', button: a, card, others },
        requires: [a, card]
      }
    }
  },
  {
    // Owner 2026-12-19: nobody pressed reroll. The shop it first appears in (run 1
    // round 4) plays a small wordless scene: a ghost hand presses the button and
    // every card turns over into a fresh one. Two loops per exposure.
    id: 'reroll',
    phases: ['shop'],
    idleMs: 1200,
    maxExposures: 3,
    showCapMs: 9000,
    doneOn: (e) => e.type === 'reroll',
    plan: (c) => {
      if (!c.visible('reroll') || !c.has('reroll-btn')) return null
      if (c.w.gold < REROLL_COST && !freeRerollRound(c.w.round)) return null
      const cards = c.w.offers.flatMap((o, i) => (!o.sold && !o.frozen && c.has(`shop-card-${i}`) ? [`shop-card-${i}`] : []))
      // A sold-out first-run shop (idea 4): nothing to turn over — the free button bounces.
      if (!cards.length && c.w.round <= 3 && c.w.runIndex === 1 && c.w.gold >= 1) {
        return { beckon: [{ anchor: 'reroll-btn', color: GOLD, mode: 'bounce' }], ripples: [{ anchor: 'reroll-btn', color: GOLD }], requires: ['reroll-btn'] }
      }
      if (!cards.length) return null
      return {
        beckon: [{ anchor: 'reroll-btn', color: GOLD, mode: 'still' }],
        moment: { kind: 'reroll', button: 'reroll-btn', cards },
        requires: ['reroll-btn', cards[0]!]
      }
    }
  },
  // The trait anticipation: "a second one of these goes with this one".
  {
    id: 'traitHint',
    phases: ['shop'],
    idleMs: 1100,
    maxExposures: 4,
    showCapMs: 9000,
    doneOn: (e) => e.type === 'traitActive',
    plan: (c) => traitHintVisual(c, 1)
  },
  {
    id: 'traitHint4',
    phases: ['shop'],
    idleMs: 1100,
    maxExposures: 4,
    showCapMs: 9000,
    doneOn: (e) => e.type === 'traitActive' && e.level === 4,
    plan: (c) => traitHintVisual(c, 3)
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
      // The skill's ghost flies into the first EMPTY socket of the 3-slot bar,
      // and that socket pulses as the drop target (the strip as a whole when
      // the sockets are not on screen).
      const slot = `relic-slot-${c.w.relics.length}`
      const to = c.has(slot) ? slot : c.has('relic-strip') ? 'relic-strip' : null
      const arcs: ArcSpec[] = to
        ? [{ from: 'shop-relic', to, color: GOLD, color2: '#fff3c4', echo: { kind: 'art', key: RELIC_ART[o.relic!] } }]
        : []
      const beckon: BeckonSpec[] = [{ anchor: 'shop-relic', color: GOLD }]
      if (to) beckon.push({ anchor: to, color: GOLD, mode: 'slot' })
      return {
        beckon,
        glints: [{ anchor: 'shop-relic', tone: 'gold' }],
        arcs,
        requires: ['shop-relic']
      }
    }
  },
  {
    // The first card that is already a step up (rank >= 2): its diamonds pulse
    // in lockstep with an owned unit of its family (a lower rank shows the
    // step; a twin shows the pair), and the card glints.
    id: 'rankOffer',
    phases: ['shop'],
    idleMs: 1200,
    autoMs: 4200,
    maxExposures: 3,
    showCapMs: 7000,
    doneOn: (e) => e.type === 'buy' && e.unit.rank >= 2,
    plan: (c) => {
      const i = c.w.offers.findIndex((o, k) => o.kind === 'unit' && !o.sold && !!o.unit && o.unit.rank >= 2 && c.has(`shop-card-${k}~pips`))
      if (i < 0) return null
      const unit = c.w.offers[i]!.unit!
      const color = familyColor(unit.family)
      const card = `shop-card-${i}`
      const kin = ownedUnits(c.w)
        .filter((o) => o.unit.family === unit.family && o.unit.rank <= unit.rank && c.has(`${locAnchor(o.loc)}~pips`))
        .sort((a, b) => Number(a.unit.rank === unit.rank) - Number(b.unit.rank === unit.rank) || b.unit.rank - a.unit.rank)[0]
      const beckon: BeckonSpec[] = [
        { anchor: `${card}~pips`, color, mode: 'twin', halo: false },
        { anchor: card, color, mode: 'still' }
      ]
      if (kin) {
        const a = locAnchor(kin.loc)
        beckon.push({ anchor: `${a}~pips`, color, mode: 'twin', halo: false }, { anchor: a, color, mode: 'still' })
      }
      return { beckon, glints: [{ anchor: card, tone: 'gold' }], requires: [`${card}~pips`] }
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
    idleMs: 900,
    doneOn: (e) => e.type === 'fight',
    plan: (c) => {
      // The show-off prologue's FIGHT (first run, no shop, no gold) is the button's own:
      // it bounces and grows by itself (FightButton `eager`), so no beckon.
      if (c.w.runIndex === 1 && c.w.round === 1 && c.w.offers.length === 0 && c.w.gold === 0) return null
      if (lineCount(c.w) < 1 || !c.has('fight-btn')) return null
      // "Done shopping": out of gold, out of room, nothing left to buy — or simply
      // standing still with a ready line for a while.
      const done = c.w.gold < MIN_UNIT_COST || benchAndLineFull(c.w) || affordableUnitOffers(c.w).length === 0 || c.idleFor >= 5000
      if (!done) return null
      // A strong bounce, no light frames (owner, 2026-12-13: the halo and the
      // ripple drew a pill and a box round the button, and cost frames).
      return {
        beckon: [{ anchor: 'fight-btn', color: GOLD, mode: 'bounce', halo: false }],
        requires: ['fight-btn']
      }
    }
  },
  {
    // The first war-chest gold: the Armory — where it is spent — beckons once.
    id: 'armory',
    phases: ['shop'],
    idleMs: 1200,
    maxExposures: 1,
    showCapMs: 6000,
    doneOn: (e) => e.type === 'metaOpen' && e.panel === 'armory',
    plan: (c) => {
      if (!c.visible('armory') || !((c.w.warChest ?? 0) > 0) || !c.has('armory-btn')) return null
      return {
        beckon: [{ anchor: 'armory-btn', color: WAR_CHEST }],
        ripples: [{ anchor: 'armory-btn', color: WAR_CHEST }],
        sparks: [{ anchor: 'armory-btn', tone: 'coin' }],
        requires: ['armory-btn']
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
]

export const LESSON_IDS: readonly LessonId[] = LESSON_DEFS.map((d) => d.id)
export const lessonDef = (id: LessonId): LessonDef | undefined => LESSON_DEFS.find((d) => d.id === id)
