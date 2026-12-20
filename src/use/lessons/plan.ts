/**
 * What a lesson LOOKS like, as data. A lesson definition turns the current
 * board into one of these; `LessonLayer.vue` resolves the anchor names to
 * on-screen boxes and draws it. Nothing here touches the DOM.
 *
 * Anchor names are the `data-lesson` values of game-implementation-plan §3.3
 * (`shop-card-0`, `bench-3`, `line-0`, `fight-btn`, …) plus three extensions
 * the layer understands:
 *   `name#i`   the i-th child element of anchor `name` (one heart of `hearts`,
 *              one pip of `wins`) — falls back to the anchor itself;
 *   `@arena`   the middle of the player's half of the arena;
 *   `@portal`  the enemy portal (where a boss stands), derived from the line
 *              slots' positions (`layout.ts`).
 */
import type { ArtKey } from '@/game/artCatalogue'
import type { BossId, FamilyId } from '@/game/legion/types'

/** How the target element itself moves (individual CSS `scale` / `translate` / `rotate`). */
export type BeckonMode =
  | 'breathe' // scale 1 → 1.06, a tiny hop every third breath
  | 'twin'    // the same breath, locked in phase with its twin
  | 'wiggle'  // breathe + a short rotate wiggle (reroll)
  | 'slot'    // a drop target: gentle breath, no hop
  | 'still'   // halo only, the element does not move
  | 'bounce'  // a strong squash-and-hop every 1.6 s (the FIGHT button)

export interface BeckonSpec {
  anchor: string
  color: string
  mode?: BeckonMode
  /** Draw the light ring around it (default true). */
  halo?: boolean
  /** A second, wider bloom ring — "this one is bigger" (the 4-trait anticipation). */
  strong?: boolean
}

export type EchoSpec =
  | { kind: 'unit'; tier: number }
  | { kind: 'art'; key: ArtKey }

export interface ArcSpec {
  from: string
  to: string
  /** Stroke gradient: `color` at the source → `color2` (default gold-white) at the target. */
  color: string
  color2?: string
  /** A faint translucent copy of what moves, gliding along the arc. */
  echo?: EchoSpec
  /** Which side the arc bows to: 1 = up (default), -1 = down (the return leg of a swap). */
  bow?: 1 | -1
  /** Play once (no loop) — a fly-in rather than a suggestion. */
  once?: boolean
  /** Quieter, thinner, slower (the arrange hint). */
  soft?: boolean
  /** Phase offset, ms (the two legs of a swap start together; others can stagger). */
  delayMs?: number
  /** A ghost of the unit stands on the target the whole hint (faint until the
   *  echo lands, then solid until the loop fades) — playtest 0.6.0: the arc
   *  "pointed at nothing" on desktop and landscape. */
  hold?: boolean
  /** Roadmap #4, the wordless merge demo: a ghost HAND presses on the source,
   *  drags the echo along the arc and lets go on the target, where the two
   *  fuse in a flash and a ghost of `result` (the next tier) pops up. */
  demo?: {
    result?: EchoSpec
    /** The source is a shop CARD: a ghost of the card itself is carried, turning into the unit. */
    card?: boolean
    /** The target's diamonds before the merge: two rows of `from` fuse, the new one stamps in. */
    pips?: { from: number; color: string; deep: string }
    /** A BUY onto a free pad (no fusion): the hand sets the unit down and it stays standing there. */
    place?: boolean
  }
}

export interface RippleSpec { anchor: string; color: string }
export interface GlintSpec { anchor: string; tone: 'gold' | 'ice' }
export interface SparkSpec { anchor: string; tone: 'ember' | 'coin' | 'snow' }
export interface ZoneSpec { anchor: string; tone: 'coin' }
/** A shimmering thread through several anchors (trait: the family's line units). */
export interface ThreadSpec { anchors: string[]; color: string }

export type MomentSpec =
  | { kind: 'heart'; variant: 'lost' | 'forgiven'; anchor: string; color: string }
  | { kind: 'crown'; from: string; to: string; color: string }
  | { kind: 'boss'; boss: BossId }
  /** A trait switched on: its effect glyph rises big out of the chip, holds, and settles back in. */
  | { kind: 'traitGlyph'; family: FamilyId; level: 2 | 4 | 5; chip: string }
  /** A trait fired in battle: its glyph over the unit it hit, a thread back to the chip. */
  | { kind: 'traitFx'; family: FamilyId; target: string; chip: string }
  /** A merge added a diamond: two rows of the old rank slide together and fuse, the new diamond stamps in. */
  | { kind: 'rankUp'; anchor: string; rank: number; color: string; deep: string }
  /** Roadmap #13: a ghost hand taps the snowflake, the card frosts over, the
   *  other cards turn into fresh ones while the frozen one stays. */
  | { kind: 'freeze'; button: string; card: string; others: string[] }
  /** Owner 2026-12-19: a ghost hand presses the reroll button and every card turns
   *  over into a fresh one (the first shop the button is there, run 1 round 4). */
  | { kind: 'reroll'; button: string; cards: string[] }

export interface LessonPlan {
  beckon?: BeckonSpec[]
  arcs?: ArcSpec[]
  ripples?: RippleSpec[]
  glints?: GlintSpec[]
  sparks?: SparkSpec[]
  zones?: ZoneSpec[]
  thread?: ThreadSpec
  moment?: MomentSpec
  /** Real `data-lesson` anchors that must be on screen for the plan to make sense. */
  requires: string[]
}

/** Stable identity of a plan's targets — the layer restarts its timeline when it changes. */
export const planKey = (p: LessonPlan): string => JSON.stringify([
  p.beckon?.map((b) => [b.anchor, b.mode, b.strong ? 1 : 0]),
  p.arcs?.map((a) => [a.from, a.to]),
  p.ripples?.map((r) => r.anchor),
  p.glints?.map((g) => g.anchor),
  p.zones?.map((z) => z.anchor),
  p.thread?.anchors,
  p.moment
])

/** The real anchor behind an extended name (`hearts#2` → `hearts`; `bench-3~pips`
 *  → `bench-3`; `@arena` → null). */
export const baseAnchor = (name: string): string | null => {
  if (name.startsWith('@')) return null
  const cut = name.search(/[#~]/)
  return cut < 0 ? name : name.slice(0, cut)
}
