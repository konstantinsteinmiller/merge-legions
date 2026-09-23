/**
 * The arena's view of the battle sim (game-implementation-plan.md §3.1).
 *
 * STRUCTURAL on purpose: these interfaces mirror `Battle` / `BattleInit` from
 * `@/game/legion/battle` field for field, so the renderer, the lab and their
 * tests type-check whether or not the sim module is present, and any object
 * that satisfies the §3.1 contract drives the arena. Only the members the
 * renderer actually reads are listed.
 */
import type {
  BattleEntity, BattleProjectile, BattleEvent, BattleInput, BattleResult, BattleSideSpec,
  OpponentSource, BossId, OpponentInfo
} from '@/game/legion/types'

export interface ArenaBattleInit {
  seed: number
  round: number
  player: BattleSideSpec
  enemy: BattleSideSpec
}

export interface ArenaMeteorState {
  owned: boolean
  ready: boolean
  cast: boolean
  autoAt: number
}

export interface ArenaBattle {
  readonly init: ArenaBattleInit
  /** Sim seconds. */
  readonly t: number
  readonly stepIndex: number
  /** SAME object identities all battle (mutated in place); dead stay with alive=false. */
  readonly entities: readonly BattleEntity[]
  readonly projectiles: readonly BattleProjectile[]
  readonly over: boolean
  readonly result: BattleResult | null
  readonly inputs: readonly BattleInput[]
  readonly meteor: ArenaMeteorState
  step(dtSeconds: number): void
  drainEvents(): BattleEvent[]
  castMeteor(): boolean
}

export type CreateBattleFn = (init: ArenaBattleInit, replay?: readonly BattleInput[]) => ArenaBattle

/** Who the player fights, already resolved for display (names localized). */
export interface ArenaOpponent {
  source: OpponentSource
  /** Display name — already translated when the run stored an i18n key. */
  name: string
  trophies: number
  /** Set on boss rounds. */
  boss: BossId | null
  banner: OpponentInfo['banner'] | null
}

/** The portal's mood, driven by the battle view, drawn by the backdrop. */
export type PortalState = 'dormant' | 'flare' | 'open' | 'closing'
