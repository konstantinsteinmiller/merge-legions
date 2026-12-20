/**
 * Which battle event shows a PLAYER line trait at work — the payoff beat of the
 * trait lessons ("chip → effect"): the first time each active trait visibly
 * fires in a battle, the lesson puts the family's effect glyph over the unit
 * it happened to and runs a thread back to the chip.
 *
 *   ember  a burn lands on an enemy            (status burn)
 *   frost  an enemy starts slowed              (status slow)
 *   stone  the big front shield goes up        (shield on our side — the largest of its batch)
 *   sky    one of our hits crits               (hit.crit, the enemy it struck)
 *   void   our black hole opens                (the enemy nearest to it)
 *   curio  lightning chains                    (the first enemy it strikes)
 *   tide   one of ours is healed               (heal on our side)
 *   wild   one of ours regrows / sprouts back  (heal / revive on our side — after Tide's, if both)
 *
 * The fusion lines (round 5+) show through the same events; where a base
 * family shares one, the base family reports first and the fusion takes the
 * next such event:
 *
 *   phoenix    crit · burn · rise again       frostfire  burn · slow · frost nova
 *   tempest    chain · crit · rain heal       glacier    ice shield · slow · heal · nova
 *   grove      shield · regrowth · sprout · knockback
 *   starfold   black hole · chain
 *
 * The active traits are read from the stream itself (the sim's `trait` events
 * at the bell), so the scanner needs no run state; a `start` event resets it.
 * PURE — no Vue, no DOM.
 */
import type { BattleEntity, BattleEvent, FamilyId, Side } from '@/game/legion/types'

export interface TraitEffectHit {
  family: FamilyId
  level: 2 | 4 | 5
  /** Sim entity id of the unit it happened to. */
  entity: number
}

export interface TraitEffectScanner {
  /** One batch of drained events (in order) → the traits that showed themselves first in it. */
  scan: (events: readonly BattleEvent[], entities: readonly BattleEntity[]) => TraitEffectHit[]
  reset: () => void
  /** Families already reported this battle (tests). */
  reported: () => ReadonlySet<FamilyId>
}

/** Which families each event can show, base families first. */
const ON = {
  burn: ['ember', 'phoenix', 'frostfire'],
  slow: ['frost', 'frostfire', 'glacier'],
  shield: ['stone', 'glacier', 'grove'],
  crit: ['sky', 'phoenix', 'tempest'],
  hole: ['void', 'starfold'],
  nova: ['frostfire', 'glacier'],
  chain: ['curio', 'tempest', 'starfold'],
  heal: ['tide', 'wild', 'glacier', 'tempest', 'grove'],
  revive: ['wild', 'phoenix', 'grove'],
  knock: ['grove']
} as const satisfies Record<string, readonly FamilyId[]>

export const createTraitEffectScanner = (): TraitEffectScanner => {
  let active = new Map<FamilyId, 2 | 4 | 5>()
  const seen = new Set<FamilyId>()

  const reset = (): void => {
    active = new Map()
    seen.clear()
  }

  const scan = (events: readonly BattleEvent[], entities: readonly BattleEntity[]): TraitEffectHit[] => {
    const out: TraitEffectHit[] = []
    let byId: Map<number, BattleEntity> | null = null
    const ent = (id: number): BattleEntity | undefined => {
      if (!byId) {
        byId = new Map()
        for (const e of entities) byId.set(e.id, e)
      }
      return byId.get(id)
    }
    const sideOf = (id: number): Side | null => ent(id)?.side ?? null
    const nearest = (x: number, y: number, side: Side | null): BattleEntity | null => {
      let best: BattleEntity | null = null
      let bestD = Number.POSITIVE_INFINITY
      for (const e of entities) {
        if (!e.alive || (side && e.side !== side)) continue
        const d = (e.x - x) ** 2 + (e.y - y) ** 2
        if (d < bestD) { bestD = d; best = e }
      }
      return best
    }
    const want = (f: FamilyId): boolean => active.has(f) && !seen.has(f)
    /** The first family of `fams` still waiting reports this event (one family per event). */
    const report = (fams: readonly FamilyId[], entity: number | null | undefined): void => {
      if (entity === null || entity === undefined) return
      const f = fams.find(want)
      if (!f) return
      seen.add(f)
      out.push({ family: f, level: active.get(f)!, entity })
    }
    const wantAny = (fams: readonly FamilyId[]): boolean => fams.some(want)

    // Stone (and the shield fusions): the trait's shield is the biggest one our side raises in its batch.
    let bigShield: { target: number; amount: number } | null = null

    for (const ev of events) {
      switch (ev.type) {
        case 'start':
          reset()
          break
        case 'trait':
          if (ev.side === 'player') active.set(ev.family, ev.level)
          break
        case 'status':
          if (sideOf(ev.target) !== 'enemy') break
          if (ev.status === 'burn') report(ON.burn, ev.target)
          else if (ev.status === 'slow') report(ON.slow, ev.target)
          break
        case 'shield':
          if (wantAny(ON.shield) && sideOf(ev.target) === 'player' && (!bigShield || ev.amount > bigShield.amount)) {
            bigShield = { target: ev.target, amount: ev.amount }
          }
          break
        case 'hit':
          if (ev.crit && ev.source !== null && sideOf(ev.source) === 'player' && sideOf(ev.target) === 'enemy') report(ON.crit, ev.target)
          break
        case 'blackHole':
          if (ev.side === 'player' && wantAny(ON.hole)) report(ON.hole, nearest(ev.x, ev.y, 'enemy')?.id)
          break
        case 'nova':
          if (ev.side === 'player' && wantAny(ON.nova)) report(ON.nova, nearest(ev.x, ev.y, 'enemy')?.id)
          break
        case 'chain': {
          const p = ev.points[0]
          if (!p || !wantAny(ON.chain)) break
          const first = nearest(p.x, p.y, null)
          if (first?.side === 'enemy') report(ON.chain, first.id)
          break
        }
        case 'heal':
          if (sideOf(ev.target) === 'player') report(ON.heal, ev.target)
          break
        case 'revive':
          if (sideOf(ev.target) === 'player') report(ON.revive, ev.target)
          break
        case 'knockback':
          if (sideOf(ev.target) === 'enemy') report(ON.knock, ev.target)
          break
        default:
          break
      }
    }
    if (bigShield) report(ON.shield, bigShield.target)
    return out
  }

  return { scan, reset, reported: () => seen }
}
