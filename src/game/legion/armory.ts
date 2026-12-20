/**
 * The Armory (GDD §7) — what war-chest gold buys: every family and relic that
 * is still locked, each with BOTH ways in, the war-chest price (buy it now) and
 * the free unlock rule it would otherwise wait for (`profile.ts` thresholds).
 *
 * War-chest gold (`epic_coins`) is the PERSISTENT wallet — earned from
 * achievements, the battle pass, daily rewards, run ends and the Garrison. It
 * is not the round gold of the shop (10 per round, spent inside a run, never
 * kept). Gold here only buys TIME: a family or relic arrives earlier than its
 * trophy / run threshold would bring it; nothing here adds power to a fight.
 *
 * PURE (no Vue, no DOM) — the reveal rules and the lesson world read it too.
 */
import { FAMILIES, FAMILY_UNLOCK_ORDER, type BaseFamilyId, type FamilyId, type FamilyRole } from '@/game/legion/families'
import {
  FAMILY_UNLOCK_RULES, RELIC_UNLOCK_ORDER, RELIC_UNLOCK_RULES, type UnlockRule
} from '@/game/legion/profile'
import type { LegionProfile, RelicId } from '@/game/legion/types'

/** Early-unlock prices (war-chest gold). Starter families / relics are free
 *  (0 = never sold — they are always unlocked). */
export const FAMILY_UNLOCK_PRICE: Readonly<Record<BaseFamilyId, number>> = {
  ember: 0, frost: 0, stone: 0, sky: 0,
  void: 150, curio: 300, tide: 600, wild: 900
}
export const RELIC_UNLOCK_PRICE: Readonly<Record<RelicId, number>> = {
  meteor: 0, heal: 0, shieldCrest: 0, warcry: 0,
  reviveGuard: 150, legionCall: 250, executionersMark: 350, soulPact: 450
}

export type ArmoryKind = 'family' | 'relic'

export interface ArmoryItem {
  kind: ArmoryKind
  id: FamilyId | RelicId
  /** War-chest price. */
  price: number
  /** The free route (`profile.ts`): finished runs (null = trophies only) and best trophies. */
  runs: number | null
  trophies: number | null
  /** 0..1 — how far along the closer free route the profile is. */
  progress: number
  /** Families only: the combat role (codex / Armory line). */
  role?: FamilyRole
}

type Unlockable = Pick<LegionProfile, 'unlockedFamilies' | 'unlockedRelics' | 'runsFinished' | 'bestTrophies'>

const ruleFor = (kind: ArmoryKind, id: string): UnlockRule | undefined =>
  (kind === 'family' ? FAMILY_UNLOCK_RULES : RELIC_UNLOCK_RULES).find((r) => r.id === id)

const progressOf = (p: Unlockable, r: UnlockRule | undefined): number => {
  if (!r) return 0
  const byRuns = r.runs !== null && r.runs > 0 ? p.runsFinished / r.runs : 0
  const byTrophies = r.trophies !== null && r.trophies > 0 ? p.bestTrophies / r.trophies : 0
  return Math.max(0, Math.min(1, Math.max(byRuns, byTrophies)))
}

/** Everything still locked, families first, each in its unlock order. */
export const armoryItems = (p: Unlockable): ArmoryItem[] => {
  const out: ArmoryItem[] = []
  for (const id of FAMILY_UNLOCK_ORDER) {
    if (p.unlockedFamilies.includes(id)) continue
    const r = ruleFor('family', id)
    out.push({
      kind: 'family', id, price: FAMILY_UNLOCK_PRICE[id], runs: r?.runs ?? null, trophies: r?.trophies ?? null,
      progress: progressOf(p, r), role: FAMILIES[id].role
    })
  }
  for (const id of RELIC_UNLOCK_ORDER) {
    if (p.unlockedRelics.includes(id)) continue
    const r = ruleFor('relic', id)
    out.push({ kind: 'relic', id, price: RELIC_UNLOCK_PRICE[id], runs: r?.runs ?? null, trophies: r?.trophies ?? null, progress: progressOf(p, r) })
  }
  return out
}

/** The cheapest locked item's price (Infinity when nothing is left to buy). */
export const cheapestLockedPrice = (p: Pick<LegionProfile, 'unlockedFamilies' | 'unlockedRelics'>): number => {
  let best = Number.POSITIVE_INFINITY
  for (const id of FAMILY_UNLOCK_ORDER) if (!p.unlockedFamilies.includes(id)) best = Math.min(best, FAMILY_UNLOCK_PRICE[id])
  for (const id of RELIC_UNLOCK_ORDER) if (!p.unlockedRelics.includes(id)) best = Math.min(best, RELIC_UNLOCK_PRICE[id])
  return best
}

/** Can this war chest buy anything right now? */
export const armoryAffordable = (p: Pick<LegionProfile, 'unlockedFamilies' | 'unlockedRelics'>, warChest: number): boolean =>
  warChest >= cheapestLockedPrice(p)
