/**
 * Text guides — the few systems that come LATER than the wordless lessons,
 * once the player is engaged, and are explained in a short guided tour of
 * plain sentences (`legion_guides`: the ids already shown).
 *
 * The Armory guide (owner, 2026-12-14): the Armory was never explained. It
 * runs the first time the Armory opens after the player is invested — 8+
 * minutes of active play, a first league promotion, a first crown, or 10 won
 * battles, whichever comes first.
 */
import { ref, watch } from 'vue'
import { getState, setState } from '@/use/useEpicState'
import { saveDataVersion } from '@/use/useSaveStatus'
import { LEGION_GUIDES_KEY } from '@/keys'

export type GuideId = 'armory'

const read = (): GuideId[] => {
  const v = getState<unknown>(LEGION_GUIDES_KEY, [])
  return Array.isArray(v) ? (v.filter((x) => typeof x === 'string') as GuideId[]) : []
}
const seen = ref<GuideId[]>(read())
watch(saveDataVersion, () => { seen.value = [...new Set([...seen.value, ...read()])] })

export const guideSeen = (id: GuideId): boolean => seen.value.includes(id)
export const markGuideSeen = (id: GuideId): void => {
  if (guideSeen(id)) return
  seen.value = [...seen.value, id]
  setState(LEGION_GUIDES_KEY, seen.value)
}

/** Minutes of active play after which the Armory guide is due. */
export const ARMORY_GUIDE_PLAY_MS = 8 * 60 * 1000
export const ARMORY_GUIDE_WINS = 10

export interface ArmoryGuideContext {
  playMs: number
  /** League index of the best trophies ever (0 = the starting league). */
  bestLeague: number
  crowns: number
  wins: number
}

/** Is the player invested enough for the Armory guide? */
export const armoryGuideDue = (c: ArmoryGuideContext): boolean =>
  c.playMs >= ARMORY_GUIDE_PLAY_MS || c.bestLeague >= 1 || c.crowns >= 1 || c.wins >= ARMORY_GUIDE_WINS
