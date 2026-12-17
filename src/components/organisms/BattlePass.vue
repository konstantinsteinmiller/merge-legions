<script setup lang="ts">
import { cssUrl } from '@/utils/function'
import { runeIconSrc } from '@/use/useRuneKit'
/**
 * "War Campaign" — the free-track battle pass, re-pointed at Merge Legions.
 * XP ticks off the legion event bus (`LEGION_XP_SOURCES`, applied by
 * `useLegionMeta`); every tier pays war-chest gold and every 5th tier is a war
 * chest. No unit rewards: legion units only exist inside a run.
 *
 * Two ways to mount it:
 *   • default — its own HUD button + the modal (the predecessor scene's use);
 *   • `buttonless` + `v-model:open` — modal only, opened by `MetaButtons`.
 */
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import FModal from '@/components/molecules/FModal.vue'
import IconCoin from '@/components/icons/IconCoin.vue'
import IconWarChest from '@/components/icons/IconWarChest.vue'
import CoinBadge from '@/components/organisms/CoinBadge.vue'
import useBattlePass, {
  BP_TOTAL_STAGES,
  BP_XP_PER_STAGE,
  LEGION_XP_SOURCES,
  bpReward
} from '@/use/useBattlePass'
import { spawnCoinExplosion } from '@/use/useCoinExplosion'
import { formatBig } from '@/utils/bigNumber'
import useSounds from '@/use/useSound.ts'

const props = withDefaults(defineProps<{
  /** Modal open state when driven from outside (`v-model:open`). */
  open?: boolean
  /** Render the modal only — the caller supplies the button. */
  buttonless?: boolean
  /** Merge Legions: this wallet is the WAR CHEST — the chest badge, violet
   *  gems flying into it, the chest on every reward (never the round-gold
   *  coin; art-style §4). The dormant MIW screens keep the coin. */
  warChest?: boolean
}>(), { open: undefined, buttonless: false, warChest: false })

const emit = defineEmits<{
  (e: 'coins-awarded', sourceEl: HTMLElement): void
  (e: 'update:open', v: boolean): void
}>()

const {
  currentXp,
  unlockedStages,
  hasUnclaimedReward,
  pendingClaimCount,
  isStageClaimed,
  isStageUnlocked,
  claimStage,
  isMaxed,
  daysUntilReset
} = useBattlePass()

const { t } = useI18n()
const { playSound } = useSounds()

const localOpen = ref(false)
const isModalOpen = computed({
  get: () => (props.open === undefined ? localOpen.value : props.open),
  set: (v: boolean) => {
    localOpen.value = v
    emit('update:open', v)
  }
})
const walletRef = ref<InstanceType<typeof CoinBadge> | null>(null)

const inProgressStage = computed(() =>
  isMaxed.value ? 0 : unlockedStages.value + 1
)

const progressFraction = computed(() =>
  Math.max(0, Math.min(1, currentXp.value / BP_XP_PER_STAGE))
)

const stageCards = computed(() =>
  Array.from({ length: BP_TOTAL_STAGES }, (_, i) => {
    const stage = i + 1
    return {
      stage,
      reward: bpReward(stage),
      unlocked: isStageUnlocked(stage),
      claimed: isStageClaimed(stage),
      inProgress: stage === inProgressStage.value
    }
  })
)

const xpSources = computed(() => [
  { xp: LEGION_XP_SOURCES.win, label: t('legionMeta.battlePass.perWin') },
  { xp: LEGION_XP_SOURCES.merge, label: t('legionMeta.battlePass.perMerge') },
  { xp: LEGION_XP_SOURCES.discover, label: t('legionMeta.battlePass.perDiscover') },
  { xp: LEGION_XP_SOURCES.crown, label: t('legionMeta.battlePass.perCrown') }
])

const onClaim = (stage: number, sourceEl: HTMLElement) => {
  const res = claimStage(stage)
  if (!res) return
  emit('coins-awarded', sourceEl)
  playSound('reward-continue', 0.045)
  const target = walletRef.value?.rootEl
  if (target) spawnCoinExplosion({ sourceEl, targetEl: target, count: Math.min(26, 8 + Math.round(res.coins / 15)), variant: props.warChest ? 'warChest' : 'coin' })
}
// The painted tick on a claimed tier (kit sheet 4); without it the tile just dims.
const checkArt = runeIconSrc('check')
const checkStyle = checkArt ? { '--bp-check': cssUrl(checkArt) } : undefined
</script>

<template lang="pug">
  button.battle-pass-btn(
    v-if="!buttonless"
    class="cursor-pointer pointer-events-auto active:scale-95 transition-transform"
    :class="{ 'pulse-claim': hasUnclaimedReward }"
    :aria-label="t('battlePass.title')"
    @click="isModalOpen = true"
  )
    div.relative
      div.absolute.inset-0.translate-y-1.rounded-lg(class="bg-[#5a1212]")
      div.relative.rounded-lg.border-2.flex.items-center.justify-center(
        class="p-1.5 sm:p-2 bg-gradient-to-b from-[#a855f7] to-[#6b21a8] border-[#0f1a30]"
      )
        svg(viewBox="0 0 24 24" class="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke="white" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true")
          path(d="M5 9 L12 4 L19 9")
          path(d="M5 14 L12 9 L19 14")
          path(d="M5 19 L12 14 L19 19" fill="rgba(255,255,255,0.35)")
          path(d="M12 1 L12.7 2.4 L14.2 2.6 L13.1 3.7 L13.4 5.2 L12 4.5 L10.6 5.2 L10.9 3.7 L9.8 2.6 L11.3 2.4 Z" fill="white" stroke="none")
      div.absolute.top-0.right-0.rounded-full.border-2.bg-red-500.border-white.text-white.font-black.game-text.flex.items-center.justify-center(
        v-if="pendingClaimCount > 0"
        class="-translate-y-1 translate-x-1 min-w-4 h-4 px-1 text-[10px]"
      ) {{ pendingClaimCount }}

  FModal(
    v-model="isModalOpen"
    :title="t('battlePass.title')"
  )
    div.flex.flex-col.gap-3.p-3
      div.flex.items-center.justify-between.gap-2
        div.text-left.text-white.game-text(v-if="!isMaxed" class="text-xs sm:text-sm")
          span {{ t('battlePass.progress', { current: unlockedStages, total: BP_TOTAL_STAGES }) }}
          span.opacity-70(v-if="daysUntilReset !== null") {{ ' · ' + t('battlePass.daysLeft', { n: daysUntilReset }) }}
        div.text-left.text-yellow-300.game-text.font-black(v-else class="text-sm sm:text-base") {{ t('battlePass.maxed') }}
        CoinBadge(ref="walletRef" :variant="warChest ? 'chest' : 'coin'")

      //- Progress bar with the inline xp count.
      div(v-if="!isMaxed" class="flex flex-col gap-1")
        div.bp-bar
          div.bp-bar__fill(:style="{ width: progressFraction * 100 + '%' }")
        div.flex.justify-center.text-white.game-text.opacity-70(class="text-[10px] sm:text-xs")
          span {{ t('battlePass.xpProgress', { current: currentXp, total: BP_XP_PER_STAGE }) }}

      //- "How to earn XP" — mirrors LEGION_XP_SOURCES so the player always sees
      //- why the bar is moving (or not).
      div.bp-earn.flex.flex-col.gap-1.p-2
        div.bp-earn__title.text-center.uppercase(class="text-[10px] sm:text-xs")
          | {{ t('battlePass.howToEarn') }}
        div.flex.justify-around.gap-1.text-white.game-text(class="text-[10px] sm:text-xs")
          div.flex.flex-col.items-center(v-for="s in xpSources" :key="s.label")
            span.bp-earn__xp +{{ s.xp }} XP
            span.opacity-80 {{ s.label }}
        div.text-center.text-white.game-text.opacity-70(class="text-[9px] sm:text-[10px]")
          | {{ t('battlePass.unlockHint', { n: BP_XP_PER_STAGE }) }}

      //- Tier cards
      div.grid.gap-1.bp-stage-grid(:style="checkStyle")
        div(
          v-for="card in stageCards"
          :key="card.stage"
          class="bp-card relative flex flex-col items-center justify-center py-1"
          :class="{ 'is-claimed': card.claimed, 'is-unlocked': card.unlocked && !card.claimed, 'is-locked': !card.unlocked, 'is-current': card.inProgress, 'is-chest': card.reward.chest }"
          @click="card.unlocked && !card.claimed ? onClaim(card.stage, $event.currentTarget) : null"
        )
          span.bp-card__stage(class="text-[9px] sm:text-[10px]") {{ card.stage }}
          //- Reward glyph: a war chest on every 5th tier, else a coin. Merge
          //- Legions (`warChest`): every tier pays the war chest — a small chest,
          //- and a big glowing one on every 5th tier.
          IconWarChest.bp-chest-big(v-if="warChest && card.reward.chest" class="w-8 h-7 sm:w-9 sm:h-8 my-0.5")
          svg.bp-chest(v-else-if="card.reward.chest" viewBox="0 0 32 28" class="w-6 h-5 sm:w-7 sm:h-6 my-0.5" aria-hidden="true")
            path(d="M3 12 h26 v12 a2 2 0 0 1 -2 2 h-22 a2 2 0 0 1 -2 -2 Z" fill="#8a4b1c" stroke="#2b1405" stroke-width="1.6")
            path(d="M3 12 C3 5 8 3 16 3 C24 3 29 5 29 12 Z" fill="#b8652a" stroke="#2b1405" stroke-width="1.6")
            rect(x="3" y="11" width="26" height="3.4" fill="#ffcf2e" stroke="#2b1405" stroke-width="1.2")
            rect(x="13.5" y="10" width="5" height="7" rx="1" fill="#ffe27a" stroke="#2b1405" stroke-width="1.2")
          IconWarChest(v-else-if="warChest" class="w-5 h-5 sm:w-6 sm:h-6 my-0.5")
          IconCoin(v-else class="w-4 h-4 sm:w-5 sm:h-5 text-yellow-300 my-0.5")
          span.bp-card__amount(class="text-[9px] sm:text-[10px]") +{{ formatBig(card.reward.coins) }}
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

.pulse-claim
  animation: bp-pulse 1.6s ease-in-out infinite

@keyframes bp-pulse
  0%, 100%
    filter: drop-shadow(0 0 0 rgba(255, 200, 0, 0))
  50%
    filter: drop-shadow(0 0 8px rgba(255, 200, 0, 0.7))

.bp-chest-big
  filter: drop-shadow(0 0 5px rgba(199, 125, 255, 0.9))

.bp-stage-grid
  grid-template-columns: repeat(5, minmax(0, 1fr))

@media (min-width: 400px)
  .bp-stage-grid
    grid-template-columns: repeat(6, minmax(0, 1fr))

@media (min-width: 640px)
  .bp-stage-grid
    grid-template-columns: repeat(10, minmax(0, 1fr))

.bp-card
  min-height: 44px
  cursor: not-allowed
  +rk-tile(0.5rem)
  transition: transform 0.2s ease, filter 0.2s ease, opacity 0.2s ease

  &.is-claimed
    opacity: 0.55
    filter: saturate(0.4)
    &::after
      content: ''
      position: absolute
      inset: 18%
      background: var(--bp-check) center / contain no-repeat
      opacity: 0.9

  &.is-unlocked
    cursor: pointer
    filter: drop-shadow(0 0 0.35rem rgba(255, 210, 90, 0.75))
    animation: bp-ready 1.4s ease-in-out infinite
    animation-play-state: var(--rk-idle)
    background: radial-gradient(circle at 50% 45%, rgba(255, 215, 90, 0.5), transparent 70%), var(--rk-reward-tile-clear, var(--rk-grad-stone))

  &.is-locked
    opacity: 0.55

  &.is-current
    filter: drop-shadow(0 0 0.3rem var(--rk-rune))

  &.is-chest
    background: radial-gradient(circle at 50% 45%, rgba(185, 140, 255, 0.32), transparent 70%), var(--rk-reward-tile-clear, var(--rk-grad-stone))

.bp-card__stage
  +rk-display
  color: var(--rk-bronze-hi)

.bp-card__amount
  +rk-display
  color: var(--rk-gold-hi)

@keyframes bp-ready
  0%, 100%
    transform: scale(1)
  50%
    transform: scale(1.05)

.bp-bar
  height: 1rem
  +rk-bar-well
  display: flex
  align-items: center

.bp-bar__fill
  height: 0.4rem
  margin: 0 0.12rem
  +rk-bar-fill
  transition: width 0.3s ease

.bp-earn
  +rk-panel

.bp-earn__title
  +rk-label

.bp-earn__xp
  +rk-display
  color: var(--rk-rune)

.bp-chest
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.5))
</style>
