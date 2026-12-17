<script setup lang="ts">
import { cssUrl } from '@/utils/function'
import { runeIconSrc } from '@/use/useRuneKit'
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
// The painted tick on a claimed day (kit sheet 4).
const checkArt = runeIconSrc('check')
const checkStyle = checkArt ? { '--dr-check': cssUrl(checkArt) } : undefined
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
        p.daily-lead(class="text-sm sm:text-base") {{ t('dailyRewards.subtitle') }}
        CoinBadge(ref="walletRef" :variant="warChest ? 'chest' : 'coin'")
      div.daily-grid(:style="checkStyle")
        div(
          v-for="(reward, idx) in DAILY_REWARDS"
          :key="idx"
          class="daily-card relative px-1 py-2 flex flex-col items-center justify-center text-center"
          :class="{\
            'is-claimed': idx < state.currentDay,\
            'is-today': idx === state.currentDay && isCollectableToday,\
            'is-locked': idx > state.currentDay || (idx === state.currentDay && !isCollectableToday)\
          }"
          @click="onCardClick($event, idx)"
        )
          span.daily-card__day(class="text-[10px] sm:text-xs") {{ t('dailyRewards.day', { n: idx + 1 }) }}
          IconWarChest(v-if="warChest" class="w-6 h-6 sm:w-7 sm:h-7 my-1")
          IconCoin(v-else class="w-5 h-5 sm:w-6 sm:h-6 text-yellow-300 my-1")
          span.daily-card__amount(class="text-[10px] sm:text-xs") +{{ reward }}
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

.pulse-collect
  animation: pulse-glow 1.6s ease-in-out infinite

@keyframes pulse-glow
  0%, 100%
    filter: drop-shadow(0 0 0 rgba(255, 200, 0, 0))
  50%
    filter: drop-shadow(0 0 8px rgba(255, 200, 0, 0.7))

.daily-lead
  margin: 0
  text-align: start
  +rk-body

.daily-card
  cursor: not-allowed
  +rk-tile(0.55rem)
  transition: opacity 0.2s ease, filter 0.2s ease

  &.is-claimed
    opacity: 0.55
    filter: saturate(0.4)
    &::after
      content: ''
      position: absolute
      inset: 20%
      background: var(--dr-check) center / contain no-repeat
  &.is-today
    cursor: pointer
    background: radial-gradient(circle at 50% 45%, rgba(255, 215, 90, 0.55), transparent 72%), var(--rk-reward-tile-clear, var(--rk-grad-stone))
    filter: drop-shadow(0 0 0.45rem rgba(255, 210, 90, 0.75))
    animation: today-bounce 1s ease-in-out infinite alternate
    animation-play-state: var(--rk-idle)
  &.is-locked
    opacity: 0.72

// One row of 7 where there is width; a phone in portrait gets 2 per row and a
// tablet in portrait 3 (owner, 2026-12-14: 7 thin tiles read badly there).
// Day 7, the big one, takes the whole last row.
.daily-grid
  display: grid
  grid-template-columns: repeat(7, minmax(0, 1fr))
  gap: 0.25rem
  @media (min-width: 640px)
    gap: 0.5rem
  @media (orientation: portrait) and (max-width: 599px)
    grid-template-columns: repeat(2, minmax(0, 1fr))
    gap: 0.45rem
    .daily-card:last-child
      grid-column: span 2
  @media (orientation: portrait) and (min-width: 600px)
    grid-template-columns: repeat(3, minmax(0, 1fr))
    gap: 0.6rem
    .daily-card:last-child
      grid-column: span 3

.daily-card__day
  +rk-display
  color: var(--rk-bronze-hi)

.daily-card__amount
  +rk-display
  color: var(--rk-gold-hi)

@keyframes today-bounce
  from
    transform: translateY(0)
  to
    transform: translateY(-3px)
</style>
