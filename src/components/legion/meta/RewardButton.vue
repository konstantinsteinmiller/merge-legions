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
import { runeIconSrc } from '@/use/useRuneKit'
/** The painted film icon (Rune Forge helper icons) for "watch an ad". */
const filmArt = runeIconSrc('film')
import IconWarChest from '@/components/icons/IconWarChest.vue'
import useReward, { formatCost } from '@/use/useReward'
import { lowFx } from '@/use/useQuality'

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
  /** A payout offer beside Claim ("×2"): one wide slab, the mark big in gold and
   *  the price in its own well. Emerald (the shop's "buy" gem) when it costs gems,
   *  the cyan rewarded slab with the film when it is a video. */
  mark?: string
}>(), { busy: false, size: 'md', ariaLabel: undefined, stacked: false, mark: '' })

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
    :class="[`reward-btn--${size}`, { 'is-busy': busy, 'is-poor': !affordable, 'reward-btn--stacked': stacked, 'reward-btn--offer': mark, 'is-paid': mark && buffsCostCoins }]"
    :disabled="disabled"
    :aria-label="ariaLabel || label"
    @click="onClick"
  )
    //- No sweep on a weak device (owner 2026-12-14: frames over glitter).
    span.reward-btn__shine(v-if="!lowFx" aria-hidden="true")
    //- Ad mode: the movie glyph, then what it grants. Coin mode: what it grants,
    //- then the price as a pill — "2× Gold (24)" rather than "24 2× Gold".
    img.reward-btn__icon(v-if="!buffsCostCoins && filmArt" :src="filmArt" alt="" draggable="false")
    IconMovie.reward-btn__icon(v-else-if="!buffsCostCoins")
    span.reward-btn__glyph(v-else-if="stacked && $slots.glyph" aria-hidden="true")
      slot(name="glyph")
    span.reward-btn__mark.game-text(v-if="mark") {{ mark }}
    span.reward-btn__label.game-text(v-else-if="!buffsCostCoins || !stacked") {{ label }}
    //- a video doubles the gems: say what, there is no price to show it
    IconWarChest.reward-btn__gem(v-if="mark && !buffsCostCoins")
    span.reward-btn__price(v-if="buffsCostCoins" data-war-chest)
      IconWarChest.reward-btn__coin
      span.game-text {{ formatCost(cost) }}
    span.reward-btn__spinner(v-if="busy" aria-hidden="true")
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

.reward-btn
  position: relative
  display: inline-flex
  align-items: center
  justify-content: center
  gap: 0.35em
  min-height: 44px
  padding: 0.45em 0.9em 0.55em
  cursor: pointer
  overflow: hidden
  -webkit-tap-highlight-color: transparent
  touch-action: manipulation
  // rewarded = the painted cyan gem slab (Rune Forge's secondary button); the
  // drawn moss gem stays the fallback without the art
  --rk-fill: var(--rk-grad-moss)
  --rk-lip: #2f8a24
  +rk-candy(0.9em)
  // The rim widths live in one variable: the shine's mask slices the same
  // painting at the same widths, and a slot can resize both at once.
  --rb-rim: 0.6em 0.9em
  border-image: var(--rk-btn-secondary) 30% 24% fill / var(--rb-rim) stretch
  background: var(--rk-btn-secondary-clear, var(--rk-grad-moss))
  box-shadow: var(--rk-btn-secondary-clear, inset 0 0 0 0.11em var(--rk-bronze), inset 0 -0.2em 0 #2f8a24, 0 0.16em 0 var(--rk-ink))
  border-radius: 0
  filter: drop-shadow(0 0.14em 0 rgba(3, 6, 12, 0.55))
  +rk-display
  +rk-press
  +rk-focus

  &:disabled
    cursor: default
    filter: grayscale(0.6) brightness(0.8)

  &--sm
    font-size: 0.78rem
    min-height: 40px
    padding: 0.3em 0.7em 0.4em

  &--md
    font-size: 0.9rem

  &--lg
    font-size: 1.05rem
    padding: 0.55em 1.2em 0.65em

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

// The payout offer: as wide as its row allows, the slab's points in their painted proportion (48 px high = 0.26 of
// the art), everything on one centre line.
.reward-btn--offer
  --rb-rim: 0.85em 1.55em
  flex: 1.3 1 9.4rem
  max-width: 14rem
  // never narrower than what it says: Claim beside it gives way (or they wrap)
  min-width: max-content
  min-height: 48px
  gap: 0.5em
  padding: 0.3em 1.05em 0.36em
  font-size: 1rem
  @media (orientation: landscape) and (max-width: 720px)
    font-size: 0.84rem
  line-height: 1
  &.is-paid
    border-image: var(--rk-btn-buy) 30% 22% fill / var(--rb-rim) stretch
    background: var(--rk-btn-secondary-clear, linear-gradient(180deg, #3ccb6c, #1f9a4e))
    &.is-poor
      border-image-source: var(--rk-btn-buy-off)
    .reward-btn__shine
      -webkit-mask-box-image: var(--rk-btn-buy) 30% 22% fill / var(--rb-rim) stretch
  .reward-btn__price
    +rk-chip(1.9em)
    justify-content: center
    gap: 0.2em
    padding: 0
    font-size: 1.02em
    // the plate's rounded ends are wide: gem and number reach a little into them
    > :first-child
      margin-left: -0.35em
    > :last-child
      margin-right: -0.25em
  .reward-btn__coin
    flex: none
    width: 1.35em
    height: 1.35em
.reward-btn__mark
  font-size: 1.6em
  color: var(--rk-gold-hi, #ffe27a)
  text-shadow: rk-outline(0.07em, #06240f), 0 0.09em 0 #06240f
.reward-btn__gem
  flex: none
  width: 1.6em
  height: 1.6em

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
  padding: 0 0.45em 0 0.15em
  // the painted chip plate (the old violet pill is gone with the old skin)
  +rk-chip(1.6em)
  font-variant-numeric: tabular-nums
  color: var(--rk-cream)

.reward-btn__coin
  width: 1.3em
  height: 1.3em

.reward-btn__label
  white-space: nowrap
  text-transform: uppercase
  letter-spacing: 0.02em
  text-shadow: rk-outline(0.08em, #0b2a44), 0 0.1em 0 #06182a

.reward-btn__shine
  position: absolute
  inset: 0
  background: linear-gradient(110deg, transparent 35%, rgba(255, 255, 255, 0.45) 50%, transparent 65%)
  background-size: 250% 100%
  animation: reward-shine 2.6s ease-in-out infinite
  pointer-events: none
  // Clipped to the painted slab itself, sliced exactly like the button (owner
  // 2026-12-14: the sweep's square box showed past the slab's points). Where
  // the browser has no mask-box (Firefox) the sweep stays inside the gem face
  // with feathered edges instead.
  -webkit-mask-box-image: var(--rk-btn-secondary) 30% 24% fill / var(--rb-rim) stretch
@supports not (-webkit-mask-box-image: none)
  .reward-btn__shine
    inset: 0.45em 0.8em
    border-radius: 0.5em
    mask-image: linear-gradient(90deg, transparent, #000 18%, #000 82%, transparent)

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
