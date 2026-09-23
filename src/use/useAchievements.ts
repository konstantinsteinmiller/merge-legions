import { ref, computed, watch, type Ref } from 'vue'
import { getState, setState, prismState } from '@/use/useEpicState'
import { saveDataVersion, flushSaveNow } from '@/use/useSaveStatus'
import { ACHIEVEMENTS_KEY } from '@/keys'
import useEpicConfig from '@/use/useEpicConfig'
import { legionStats, legionProfileBlob } from '@/use/useLegionStats'
import { revealFeature } from '@/use/useFeatureReveal'
import { leagueFor } from '@/game/legion/leagues'
import type { BossId } from '@/game/legion/types'

// ─── Merge Legions achievements ─────────────────────────────────────────────
//
// Lifetime milestones keyed off core's counters (`legion_stats`), the meta
// layer's own tallies (`legion_meta`, written by `useLegionMeta` / `useGarrison`
// from the event bus) and the cross-run profile (`legion_profile`, core's) —
// all read through the leaf `useLegionStats`. Each grants a one-time war-chest gold
// payout on claim in the AchievementsModal. The FIRST completion ever reveals
// the achievements button (progressive reveal, GDD §9) — until then a new
// player never sees it. Claim state lives in the `merge-legions_state` blob
// under `ACHIEVEMENTS_KEY`: { claimed: string[] }.

export type AchievementMetric =
  | 'merges' | 'wins' | 'crowns' | 'discovered' | 'league' | 'bestStreak'
  | 'trait4Wins' | 'runsFinished' | 'bossWins' | 'soulPacts' | 'garrisonWins'
  | `boss:${BossId}`

export interface AchievementDef {
  id: string
  metric: AchievementMetric
  /** Goal value for `metric`. */
  target: number
  /** War-chest gold granted on claim — scaled to difficulty. */
  reward: number
}

// Ordered easy → hard within each family. Payouts are sized against the run
// economy (~12 gold per round win, +100 for a crown — see `useLegionMeta`).
export const ACHIEVEMENTS: ReadonlyArray<AchievementDef> = [
  // Firsts — the opening minutes.
  { id: 'firstMerge', metric: 'merges', target: 1, reward: 15 },
  { id: 'firstWin', metric: 'wins', target: 1, reward: 20 },
  { id: 'firstCrown', metric: 'crowns', target: 1, reward: 120 },
  // Round wins.
  { id: 'wins25', metric: 'wins', target: 25, reward: 60 },
  { id: 'wins100', metric: 'wins', target: 100, reward: 200 },
  { id: 'wins500', metric: 'wins', target: 500, reward: 800 },
  // Crowns.
  { id: 'crowns5', metric: 'crowns', target: 5, reward: 250 },
  { id: 'crowns25', metric: 'crowns', target: 25, reward: 900 },
  // Merges.
  { id: 'merges100', metric: 'merges', target: 100, reward: 80 },
  { id: 'merges500', metric: 'merges', target: 500, reward: 300 },
  // The codex — 50 forms.
  { id: 'discover10', metric: 'discovered', target: 10, reward: 60 },
  { id: 'discover25', metric: 'discovered', target: 25, reward: 200 },
  { id: 'discover50', metric: 'discovered', target: 50, reward: 1000 },
  // Every boss.
  { id: 'bossSlimeTower', metric: 'boss:slime-tower', target: 1, reward: 40 },
  { id: 'bossOrc', metric: 'boss:orc', target: 1, reward: 60 },
  { id: 'bossFireDragon', metric: 'boss:fire-dragon', target: 1, reward: 90 },
  { id: 'bossTroll', metric: 'boss:troll', target: 1, reward: 120 },
  { id: 'bossWorm', metric: 'boss:worm', target: 1, reward: 150 },
  { id: 'bossSilverDragon', metric: 'boss:silver-dragon', target: 1, reward: 200 },
  // Synergy.
  { id: 'trait4', metric: 'trait4Wins', target: 1, reward: 80 },
  { id: 'trait4x10', metric: 'trait4Wins', target: 10, reward: 250 },
  { id: 'soulPact', metric: 'soulPacts', target: 1, reward: 40 },
  // Win streaks inside a run.
  { id: 'streak3', metric: 'bestStreak', target: 3, reward: 30 },
  { id: 'streak6', metric: 'bestStreak', target: 6, reward: 90 },
  { id: 'streak10', metric: 'bestStreak', target: 10, reward: 300 },
  // Leagues (index into LEAGUES: 1 = Silver … 7 = Singularity).
  { id: 'leagueSilver', metric: 'league', target: 1, reward: 50 },
  { id: 'leagueGold', metric: 'league', target: 2, reward: 100 },
  { id: 'leaguePlatinum', metric: 'league', target: 3, reward: 180 },
  { id: 'leagueDiamond', metric: 'league', target: 4, reward: 300 },
  { id: 'leagueMaster', metric: 'league', target: 5, reward: 500 },
  { id: 'leagueGrandmaster', metric: 'league', target: 6, reward: 800 },
  { id: 'leagueSingularity', metric: 'league', target: 7, reward: 1500 },
  // Persistence.
  { id: 'runs10', metric: 'runsFinished', target: 10, reward: 120 },
  { id: 'garrison25', metric: 'garrisonWins', target: 25, reward: 150 }
] as const

interface AchievementState { claimed: string[] }

const loadState = (): AchievementState => {
  const v = getState<Partial<AchievementState> | null>(ACHIEVEMENTS_KEY, null)
  const validIds = new Set(ACHIEVEMENTS.map((a) => a.id))
  const claimed = Array.isArray(v?.claimed)
    ? v!.claimed.filter((id): id is string => typeof id === 'string' && validIds.has(id))
    : []
  return { claimed }
}

const state: Ref<AchievementState> = ref(loadState())

const refresh = (): void => { state.value = loadState() }
watch(saveDataVersion, refresh)
watch(prismState, refresh, { deep: false })

const persist = (): void => {
  setState(ACHIEVEMENTS_KEY, state.value)
  void flushSaveNow()
}

/** Live lifetime value backing a given metric. Pure over the two blobs. */
export const metricValue = (metric: AchievementMetric): number => {
  const s = legionStats.value
  const p = legionProfileBlob.value
  if (metric.startsWith('boss:')) return s.bossesBeaten.includes(metric.slice(5) as BossId) ? 1 : 0
  switch (metric) {
    case 'crowns': return p.crowns
    case 'runsFinished': return p.runsFinished
    case 'discovered': return new Set(p.discovered).size
    case 'league': return leagueFor(p.bestTrophies).index
    case 'merges': return s.merges
    case 'wins': return s.wins
    case 'bestStreak': return s.bestWinStreak
    case 'trait4Wins': return s.trait4Wins
    case 'bossWins': return s.bossWins
    case 'soulPacts': return s.soulPacts
    case 'garrisonWins': return s.garrisonWins
    default: return 0
  }
}

// ─── Completion toast + first-unlock reveal ─────────────────────────────────
// Fires once per achievement per session the moment its metric crosses the
// target (already-complete ones are seeded silently at boot so reloading never
// replays old toasts). MetaButtons renders it; the nonce re-triggers.
export const achievementToast = ref<{ id: string; nonce: number } | null>(null)
let toastNonce = 0
const completedIds = computed(() =>
  ACHIEVEMENTS.filter((a) => metricValue(a.metric) >= a.target).map((a) => a.id))
const announced = new Set<string>(completedIds.value)
// A returning player whose first achievement completed before the reveal
// existed (or in an older cloud snapshot) still gets the button.
if (announced.size > 0) revealFeature('achievements')
watch(completedIds, (ids) => {
  for (const id of ids) {
    if (announced.has(id)) continue
    announced.add(id)
    // The first achievement ever is what reveals the button (GDD §9).
    revealFeature('achievements')
    achievementToast.value = { id, nonce: ++toastNonce }
  }
})

export interface AchievementView extends AchievementDef {
  current: number
  claimed: boolean
  complete: boolean
  claimable: boolean
}

/** The modal's row order: anything claimable is hoisted to the top, everything
 *  else keeps its authored order. Because the hoist is keyed on `claimable`
 *  alone, claiming a row drops it straight back to the position it came from —
 *  the player never has to re-find a list they just reordered. Pure so the
 *  contract can be pinned by tests; the view animates the move. */
export const claimableFirst = (rows: readonly AchievementView[]): AchievementView[] =>
  rows
    .map((a, i) => ({ a, i }))
    .sort((x, y) => Number(y.a.claimable) - Number(x.a.claimable) || x.i - y.i)
    .map(({ a }) => a)

const useAchievements = () => {
  const { addCoins } = useEpicConfig()

  const list = computed<AchievementView[]>(() =>
    ACHIEVEMENTS.map((a) => {
      const current = metricValue(a.metric)
      const complete = current >= a.target
      const claimed = state.value.claimed.includes(a.id)
      return { ...a, current, complete, claimed, claimable: complete && !claimed }
    })
  )

  const pendingCount = computed(() => list.value.filter((a) => a.claimable).length)
  const hasUnclaimed = computed(() => pendingCount.value > 0)

  /** Claim a completed achievement's gold. Returns the amount, or 0 if it
   *  wasn't claimable. */
  const claim = (id: string): number => {
    const a = ACHIEVEMENTS.find((x) => x.id === id)
    if (!a) return 0
    if (state.value.claimed.includes(id)) return 0
    if (metricValue(a.metric) < a.target) return 0
    state.value = { ...state.value, claimed: [...state.value.claimed, id] }
    addCoins(a.reward)
    persist()
    return a.reward
  }

  return { list, pendingCount, hasUnclaimed, claim }
}

export default useAchievements
