/**
 * Shared fixtures for the core (run model) suites. Pure — no Vue.
 */
import { newRun, type ShopContext } from '@/game/legion/run'
import { defaultProfile } from '@/game/legion/profile'
import { BENCH_SIZE, LINE_SIZE } from '@/game/legion/constants'
import type { FamilyId, LegionUnit, RunState, ShopOffer } from '@/game/legion/types'

export const STARTER_CTX: ShopContext = {
  families: defaultProfile().unlockedFamilies,
  relicPool: defaultProfile().unlockedRelics
}

/** Recursively freeze — any mutation of an action's INPUT throws (ESM is strict). */
export const deepFreeze = <T>(o: T): T => {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o)
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v)
  }
  return o
}

/** A run in its round-1 shop. `runIndex` 2 by default so shops are unscripted. */
export const freshRun = (opts: { runIndex?: number; seed?: number; ctx?: ShopContext } = {}): RunState =>
  newRun({ runIndex: opts.runIndex ?? 2, seed: opts.seed ?? 12345, runId: 'test-run', ctx: opts.ctx ?? STARTER_CTX })

let uid = 1000
export const u = (family: FamilyId, rank: number): LegionUnit => ({ family, rank, uid: uid++ })

/** Build a run with an explicit board / gold / offers (shop phase). */
export const withBoard = (
  base: RunState,
  board: { bench?: (LegionUnit | null)[]; line?: (LegionUnit | null)[]; gold?: number; offers?: ShopOffer[]; relics?: RunState['relics'] }
): RunState => {
  const bench = Array.from({ length: BENCH_SIZE }, (_, i) => board.bench?.[i] ?? null)
  // the run's own line: 5 slots, 6 once a run was won (`lineSlotsFor`)
  const line = Array.from({ length: Math.max(base.line.length, Math.min(LINE_SIZE, board.line?.length ?? 0)) }, (_, i) => board.line?.[i] ?? null)
  let maxUid = base.nextUid
  for (const x of [...bench, ...line]) if (x) maxUid = Math.max(maxUid, x.uid + 1)
  return {
    ...base,
    bench,
    line,
    gold: board.gold ?? base.gold,
    relics: board.relics ?? base.relics,
    nextUid: maxUid,
    shop: board.offers ? { ...base.shop, offers: board.offers } : base.shop
  }
}

export const unitCard = (id: number, family: FamilyId, rank: number, extra: Partial<ShopOffer> = {}): ShopOffer =>
  ({ id, kind: 'unit', unit: { family, rank }, cost: 3, frozen: false, sold: false, ...extra })

export const relicCard = (id: number, relic: NonNullable<ShopOffer['relic']>, extra: Partial<ShopOffer> = {}): ShopOffer =>
  ({ id, kind: 'relic', relic, cost: 5, frozen: false, sold: false, ...extra })
