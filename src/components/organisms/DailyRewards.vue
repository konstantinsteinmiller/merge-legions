<script setup lang="ts">
/**
 * Daily rewards — a 7-day war-chest streak. Two ways to mount it:
 *   • default — its own HUD button + the modal;
 *   • `buttonless` + `v-model:open` — modal only (Merge Legions' `MetaButtons`
 *     owns the button, gated by the `dailyRewards` progressive reveal).
 * `isDailyCollectable` is exported so the meta button can show its dot.
 */
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import FModal from '@/components/molecules/FModal.vue'
import IconCoin from '@/components/icons/IconCoin.vue'
import IconWarChest from '@/components/icons/IconWarChest.vue'
import CoinBadge from '@/components/organisms/CoinBadge.vue'
import useEpicConfig from '@/use/useEpicConfig'
import useSounds from '@/use/useSound.ts'
import { spawnCoinExplosion } from '@/use/useCoinExplosion'
import { flushSaveNow } from '@/use/useSaveStatus'
import { dailyState, isDailyCollectable, isDailyStreakBroken, saveDailyState, DAILY_REWARDS } from '@/use/useDailyRewards'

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

const { addCoins } = useEpicConfig()
const { t } = useI18n()
const dailyBtnRef = ref<HTMLElement | null>(null)
const walletRef = ref<InstanceType<typeof CoinBadge> | null>(null)
const { playSound } = useSounds()

// The streak view: a broken streak shows day 1 as today's card.
const state = computed(() => ({
  currentDay: isDailyStreakBroken.value ? 0 : dailyState.value.currentDay,
  lastCollected: dailyState.value.lastCollected
}))
const localOpen = ref(false)
const isModalOpen = computed({
  get: () => (props.open === undefined ? localOpen.value : props.open),
  set: (v: boolean) => {
    localOpen.value = v
    emit('update:open', v)
  }
})
const isCollectableToday = isDailyCollectable

const onOpen = () => {
  isModalOpen.value = true
}

const claim = (sourceEl: HTMLElement) => {
  if (!isCollectableToday.value) return
  // `state` already restarts a broken streak at day 0.
  const reward = DAILY_REWARDS[state.value.currentDay] ?? DAILY_REWARDS[0]!
  addCoins(reward)
  emit('coins-awarded', sourceEl)
  playSound('reward-continue', 0.045)
  const target = walletRef.value?.rootEl
  if (target) spawnCoinExplosion({ sourceEl, targetEl: target, count: Math.min(24, 8 + Math.round(reward / 10)), variant: props.warChest ? 'warChest' : 'coin' })
  saveDailyState({
    currentDay: (state.value.currentDay + 1) % DAILY_REWARDS.length,
    lastCollected: new Date().toISOString().slice(0, 10)
  })
  // Discrete daily-reward claim — flush immediately (the claim + its coins
  // must survive an instant reload, not ride the coin throttle).
  void flushSaveNow()
  setTimeout(() => { isModalOpen.value = false }, 1100)
}

const onCardClick = (event: MouseEvent, idx: number) => {
  if (idx !== state.value.currentDay) return
  claim(event.currentTarget as HTMLElement)
}
</script>

<template lang="pug">
  button.daily-rewards-btn(
    v-if="!buttonless"
    ref="dailyBtnRef"
    :aria-label="t('dailyRewards.title')"
    class="cursor-pointer pointer-events-auto active:scale-95 transition-transform scale-80 sm:scale-100"
    :class="{ 'pulse-collect': isCollectableToday }"
    @click="onOpen"
  )
    div.relative
      div.absolute.inset-0.translate-y-1.rounded-lg(class="bg-[#102e7a]")
      div.relative.rounded-lg.border-2.flex.items-center.justify-center.p-2(
        class="bg-gradient-to-b from-[#50aaff] to-[#2266ff] border-[#0f1a30]"
      )
        //- Calendar icon
        svg(viewBox="0 0 24 24" class="w-7 h-7 text-white" fill="currentColor")
          rect(x="3" y="5" width="18" height="16" rx="2" fill="rgba(255,255,255,0.15)" stroke="currentColor" stroke-width="1.5")
          rect(x="3" y="5" width="18" height="4" fill="currentColor")
          rect(x="6" y="2" width="2" height="5" rx="0.5")
          rect(x="16" y="2" width="2" height="5" rx="0.5")
          circle(cx="8" cy="13" r="1.2")
          circle(cx="12" cy="13" r="1.2")
          circle(cx="16" cy="13" r="1.2")
          circle(cx="8" cy="17" r="1.2")
          circle(cx="12" cy="17" r="1.2")
        span.absolute.font-black.game-text.text-white(class="text-[9px] bottom-0.5") {{ t('dailyRewards.dayShort', { n: state.currentDay + 1 }) }}
      //- Notification dot
      div.absolute.top-0.right-0.w-3.h-3.rounded-full.border-2(
        v-if="isCollectableToday"
        class="-translate-y-1 translate-x-1 bg-red-500 border-white animate-pulse"
      )

  FModal(
    v-model="isModalOpen"
    :title="t('dailyRewards.title')"
  )
    div.flex.flex-col.gap-3.p-3
      div.flex.items-center.justify-between.gap-2
        p.text-left.text-white.game-text(class="text-sm sm:text-base") {{ t('dailyRewards.subtitle') }}
        CoinBadge(ref="walletRef" :variant="warChest ? 'chest' : 'coin'")
      div.grid.grid-cols-7.gap-1(class="sm:gap-2")
        div(
          v-for="(reward, idx) in DAILY_REWARDS"
          :key="idx"
          class="daily-card relative rounded-lg border-2 px-1 py-2 flex flex-col items-center justify-center text-center"
          :class="{\
            'is-claimed': idx < state.currentDay,\
            'is-today': idx === state.currentDay && isCollectableToday,\
            'is-locked': idx > state.currentDay || (idx === state.currentDay && !isCollectableToday)\
          }"
          @click="onCardClick($event, idx)"
        )
          span.font-black.game-text.text-white(class="text-[10px] sm:text-xs") {{ t('dailyRewards.day', { n: idx + 1 }) }}
          IconWarChest(v-if="warChest" class="w-6 h-6 sm:w-7 sm:h-7 my-1")
          IconCoin(v-else class="w-5 h-5 sm:w-6 sm:h-6 text-yellow-300 my-1")
          span.font-black.game-text.text-yellow-100(class="text-[10px] sm:text-xs") +{{ reward }}
</template>

<style scoped lang="sass">
.pulse-collect
  animation: pulse-glow 1.6s ease-in-out infinite

@keyframes pulse-glow
  0%, 100%
    filter: drop-shadow(0 0 0 rgba(255, 200, 0, 0))
  50%
    filter: drop-shadow(0 0 8px rgba(255, 200, 0, 0.7))

.daily-card
  background: rgba(0, 0, 0, 0.35)
  border-color: rgba(255, 255, 255, 0.18)
  cursor: not-allowed
  transition: all 0.2s ease

  &.is-claimed
    background: rgba(80, 170, 80, 0.4)
    border-color: rgba(120, 220, 120, 0.6)
    opacity: 0.55

  &.is-today
    background: linear-gradient(180deg, #ffcd00, #f7a000)
    border-color: #fff7d6
    box-shadow: 0 0 12px rgba(255, 200, 0, 0.6)
    cursor: pointer
    animation: today-bounce 1s ease-in-out infinite alternate

  &.is-locked
    background: rgba(0, 0, 0, 0.45)
    opacity: 0.7

@keyframes today-bounce
  from
    transform: translateY(0)
  to
    transform: translateY(-3px)
</style>
