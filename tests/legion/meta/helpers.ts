/**
 * Helpers for the meta suites: drive the REAL run composable (`useLegionRun`)
 * through rounds with synthetic battle results, so the meta layer hears the
 * genuine event stream (runStart, battleEnd, runEnd, …) in the genuine order.
 */
import type { BattleResult } from '@/game/legion/types'
import type { LegionRunApi } from '@/use/useLegionRun'

export const STATE_KEY = 'merge-legions_state'

export const result = (outcome: BattleResult['outcome']): BattleResult => ({
  outcome,
  duration: 12,
  steps: 360,
  hpFrac: { player: outcome === 'win' ? 0.6 : 0, enemy: outcome === 'win' ? 0 : 0.2 },
  survivors: { player: 1, enemy: 0 },
  damageDealt: { player: 100, enemy: 50 },
  healed: { player: 0, enemy: 0 },
  shieldAbsorbed: { player: 0, enemy: 0 },
  mvp: { player: null, enemy: null },
  traits: { player: [], enemy: [] },
  suddenDeath: false
})

/** Make sure the line holds a unit (buy straight into the front slot). */
export const ensureLine = (api: LegionRunApi): void => {
  if (api.line.value.some(Boolean)) return
  for (let i = 0; i < api.offers.value.length; i++) {
    const o = api.offers.value[i]!
    if (o.kind === 'unit' && !o.sold && api.buy(i, { zone: 'line', index: 0 })) return
  }
  throw new Error('could not place a unit in the line')
}

/** Shop → fight → result → recap → closed. */
export const playRound = async (api: LegionRunApi, outcome: BattleResult['outcome']): Promise<void> => {
  // The first run's show-off prologue is not a round: play it out first (it counts nothing).
  if (api.battleFirst.value) {
    if (!(await api.fight())) throw new Error('the show-off fight refused')
    api.finishBattle(result('win'))
    api.closeRecap()
  }
  ensureLine(api)
  const ok = await api.fight()
  if (!ok) throw new Error(`fight() refused in phase ${api.phase.value}`)
  api.finishBattle(result(outcome))
  api.closeRecap()
}

/** Win rounds until the crown. */
export const crownRun = async (api: LegionRunApi): Promise<void> => {
  let guard = 0
  while (api.phase.value !== 'ended' && guard++ < 40) await playRound(api, 'win')
}

/** Lose rounds until the hearts run out. */
export const loseRun = async (api: LegionRunApi): Promise<void> => {
  let guard = 0
  while (api.phase.value !== 'ended' && guard++ < 40) await playRound(api, 'loss')
}

/** Persist a blob as if a previous session (or the cloud) had written it. */
export const seedBlob = (blob: Record<string, unknown>): void => {
  localStorage.setItem(STATE_KEY, JSON.stringify(blob))
}
