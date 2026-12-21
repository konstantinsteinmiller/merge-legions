/**
 * The coming opponent as the SHOP shows it (rival banner + the legion waiting
 * at the portal): `previewOpponent` for the current round, memoised per
 * (run, round, history length, trophies) so buying and moving units never
 * recomputes it.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import useLegionRun from '@/use/useLegionRun'
import { previewOpponent, type OpponentPreview } from '@/game/legion/opponents'
import { isBossRound } from '@/game/legion/constants'
import { rivalPortraitFor, rivalPortraitSrc } from '@/use/useRuneKit'
import { artSrc } from '@/use/useArtOverrides'
import { bossArt } from '@/components/legion/arena/arenaLook'
import type { BossId } from '@/game/legion/types'

let memoKey = ''
let memo: OpponentPreview | null = null

export default function useRivalPreview() {
  const legion = useLegionRun()
  const { t, te } = useI18n()

  const preview = computed<OpponentPreview | null>(() => {
    const run = legion.run.value
    const profile = legion.profile.value
    if (run.phase !== 'shop') return null
    // showOff: the prologue and round 1 share run, round and history (idea 2 made their foes differ)
    const key = `${run.runId}:${run.round}:${run.history.length}:${profile.trophies}:${run.showOff ? 1 : 0}`
    if (key !== memoKey) {
      memoKey = key
      try {
        memo = previewOpponent(run, profile)
      } catch (e) {
        console.error('[legion] opponent preview failed', e)
        memo = null
      }
    }
    return memo
  })

  const boss = computed<BossId | null>(() => {
    const u = preview.value?.units?.find((s) => s?.kind === 'boss')
    return u && u.kind === 'boss' ? u.boss : null
  })

  const name = computed<string>(() => {
    const p = preview.value
    if (!p || !p.name) return t('legion.rival.unknown')
    if (p.nameIsKey) return te(p.name) ? t(p.name) : boss.value && te(`legionData.bosses.${boss.value}`) ? t(`legionData.bosses.${boss.value}`) : p.name
    return p.name
  })

  const portrait = computed<string | null>(() => {
    if (boss.value) return artSrc(bossArt(boss.value))
    const p = preview.value
    return rivalPortraitSrc(p?.name ? rivalPortraitFor(p.name) : 'warlock')
  })

  const isBoss = computed(() => isBossRound(legion.run.value.round))

  return { preview, name, portrait, boss, isBoss, round: computed(() => legion.run.value.round) }
}
