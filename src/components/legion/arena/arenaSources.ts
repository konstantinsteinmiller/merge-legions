/**
 * The arena's links to the modules other workstreams own: the battle sim
 * (`@/game/legion/battle`, battle workstream) and the run composable
 * (`@/use/useLegionRun`, core). One place, so the renderer / lab / tests import
 * the arena's structural contracts (`arenaTypes.ts`) and never the sim's
 * internals directly.
 */
import { createBattle } from '@/game/legion/battle'
import useLegionRun from '@/use/useLegionRun'
import type { Ref, ComputedRef } from 'vue'
import type {
  RunState, LegionProfile, RunPhase, LegionUnit, BattleInput, BattleResult
} from '@/game/legion/types'
import type { ArenaBattleInit, CreateBattleFn } from '@/components/legion/arena/arenaTypes'

type AnyRef<T> = Readonly<Ref<T>> | ComputedRef<T>

/** The slice of `useLegionRun()` (plan §3.2) the arena reads. */
export interface ArenaRunApi {
  run: AnyRef<RunState>
  profile: AnyRef<LegionProfile>
  phase: AnyRef<RunPhase>
  round: AnyRef<number>
  line: AnyRef<(LegionUnit | null)[]>
  mergeTargets?: AnyRef<ReadonlySet<string>>
  battleInit: AnyRef<ArenaBattleInit | null>
  recordMeteor(input: BattleInput): void
  finishBattle(result: BattleResult): unknown
  /** Works the round out for the recap card before the battle is reported; the run itself stays untouched. */
  prepareRecap(result: BattleResult): unknown
}

/** The sim's factory, typed as the arena's structural contract. */
export const createBattleFn: CreateBattleFn = createBattle

/** The run singleton, narrowed to what the arena reads. */
export const useLegionRunFn: () => ArenaRunApi = useLegionRun
