<script setup lang="ts">
/**
 * The one rewarded-placement button of the meta layer (2× rewards, 2× garrison,
 * Second Chance, free reroll). Renders NOTHING unless a reward can actually be
 * redeemed right now — `useReward().rewardAvailable` = a rewarded ad is loaded
 * and the watch throttle allows it, or the build is in coin mode (playbook
 * Phase 6 rule 4: never a dead "watch" button).
 *
 * Ad mode: the movie glyph + label. Coin mode (`buffsCostCoins`): the label +
 * the WAR-CHEST price pill (the painted chest on violet — never the coin, which
 * is round gold), disabled when unaffordable. The PARENT runs the redemption
 * (`redeem(cost)`), so each placement keeps its own grant logic.
 */
import { computed } from 'vue'
import IconMovie from '@/components/icons/IconMovie.vue'
import IconWarChest from '@/components/icons/IconWarChest.vue'
import useReward, { formatCost } from '@/use/useReward'

const props = withDefaults(defineProps<{
  label: string
  /** War-chest price in coin mode. */
  cost: number
  busy?: boolean
  /** Visual size. */
  size?: 'sm' | 'md' | 'lg'
  /** Accessible name (defaults to the label). */
  ariaLabel?: string
  /** A narrow slot (the free reroll beside FIGHT, 56 px on a 320 px phone):
   *  two short rows instead of one long one — the movie over the label in ad
   *  mode, the `glyph` slot over the war-chest price in coin mode. */
  stacked?: boolean
}>(), { busy: false, size: 'md', ariaLabel: undefined, stacked: false })

const emit = defineEmits<{ (e: 'redeem', ev: MouseEvent): void }>()

const { buffsCostCoins, rewardAvailable, canRedeem } = useReward()
const affordable = computed(() => canRedeem(props.cost))
const disabled = computed(() => props.busy || !affordable.value)

const onClick = (ev: MouseEvent): void => {
  if (disabled.value) return
  emit('redeem', ev)
}
</script>

<template lang="pug">
  button.reward-btn(
    v-if="rewardAvailable"
    type="button"
    :class="[`reward-btn--${size}`, { 'is-busy': busy, 'is-poor': !affordable, 'reward-btn--stacked': stacked }]"
    :disabled="disabled"
    :aria-label="ariaLabel || label"
    @click="onClick"
  )
    span.reward-btn__shine(aria-hidden="true")
    //- Ad mode: the movie glyph, then what it grants. Coin mode: what it grants,
    //- then the price as a pill — "2× Gold (24)" rather than "24 2× Gold".
    IconMovie.reward-btn__icon(v-if="!buffsCostCoins")
    span.reward-btn__glyph(v-else-if="stacked && $slots.glyph" aria-hidden="true")
      slot(name="glyph")
    span.reward-btn__label.game-text(v-if="!buffsCostCoins || !stacked") {{ label }}
    span.reward-btn__price(v-if="buffsCostCoins" data-war-chest)
      IconWarChest.reward-btn__coin
      span.game-text {{ formatCost(cost) }}
    span.reward-btn__spinner(v-if="busy" aria-hidden="true")
</template>

<style scoped lang="sass">
.reward-btn
  position: relative
  display: inline-flex
  align-items: center
  justify-content: center
  gap: 0.35em
  min-height: 44px
  padding: 0.45em 0.9em
  border-radius: 0.9em
  border: 2px solid #b6ffd9
  background: linear-gradient(180deg, #3ee08f 0%, #10a35a 55%, #0b7a43 100%)
  box-shadow: 0 4px 0 #064d2a, 0 0 14px rgba(62, 224, 143, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.45)
  color: #fff
  font-weight: 900
  cursor: pointer
  overflow: hidden
  transition: transform 0.12s ease, filter 0.12s ease
  -webkit-tap-highlight-color: transparent
  touch-action: manipulation

  &:active:not(:disabled)
    transform: translateY(2px) scale(0.97)
    box-shadow: 0 2px 0 #064d2a, 0 0 10px rgba(62, 224, 143, 0.4)

  &:disabled
    cursor: default
    filter: grayscale(0.6) brightness(0.8)

  &--sm
    font-size: 0.78rem
    min-height: 40px
    padding: 0.3em 0.7em

  &--md
    font-size: 0.9rem

  &--lg
    font-size: 1.05rem
    padding: 0.55em 1.2em

.reward-btn--stacked
  flex-direction: column
  gap: 0.1em
  min-width: 0
  max-width: 100%
  padding: 0.25em 0.4em
  line-height: 1
  .reward-btn__icon
    width: 1.35em
    height: 1.35em
  .reward-btn__price
    padding: 0.05em 0.35em 0.05em 0.1em
  .reward-btn__coin
    width: 1.2em
    height: 1.2em

.reward-btn__glyph
  display: inline-flex
  width: 1.7em
  height: 1.7em
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.5))
  :deep(svg)
    width: 100%
    height: 100%

.reward-btn__icon
  width: 1.5em
  height: 1.5em
  flex: 0 0 auto
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.5))

.reward-btn__price
  display: inline-flex
  align-items: center
  gap: 0.2em
  padding: 0.1em 0.45em 0.1em 0.15em
  border-radius: 999px
  // The war chest's royal violet (art-style §4) — never round-gold yellow.
  background: linear-gradient(180deg, #6b35c4, #3a1470)
  box-shadow: 0 0 0 1.5px #e0bdff, inset 0 1px 2px rgba(0, 0, 0, 0.35)
  font-variant-numeric: tabular-nums
  color: #f6ecff

.reward-btn__coin
  width: 1.3em
  height: 1.3em

.reward-btn__label
  white-space: nowrap
  text-transform: uppercase
  letter-spacing: 0.02em

.reward-btn__shine
  position: absolute
  inset: 0
  background: linear-gradient(110deg, transparent 35%, rgba(255, 255, 255, 0.45) 50%, transparent 65%)
  background-size: 250% 100%
  animation: reward-shine 2.6s ease-in-out infinite
  pointer-events: none

.reward-btn.is-busy .reward-btn__shine, .reward-btn:disabled .reward-btn__shine
  animation: none
  opacity: 0

.reward-btn__spinner
  width: 1em
  height: 1em
  border-radius: 50%
  border: 2px solid rgba(255, 255, 255, 0.35)
  border-top-color: #fff
  animation: reward-spin 0.7s linear infinite

@keyframes reward-shine
  0%
    background-position: 200% 0
  60%, 100%
    background-position: -100% 0

@keyframes reward-spin
  to
    transform: rotate(360deg)

@media (prefers-reduced-motion: reduce)
  .reward-btn__shine
    animation: none
</style>
