<script setup lang="ts">
/**
 * The shop row (GDD §11): this round's unit cards, then the relic card(s).
 * Cards are sized by the row's own box (container units) so 3 cards on round 1
 * and 5 + a relic on round 7 both fit a 320-px phone without ever shrinking a
 * portrait under ~36 px.
 *
 * While the player carries (or tap-selects) an OWNED unit and `sell` has been
 * revealed, the whole shop area morphs into a sell zone — `data-drop="sell"`, a
 * coin glyph and `+N` — and morphs back the moment the unit is put down.
 *
 * Reroll / a new shop re-keys the cards (offer ids change) so they flip in with
 * a stagger; frozen cards keep their id and stay put.
 */
import { computed } from 'vue'
import useLegionRun from '@/use/useLegionRun'
import useSounds from '@/use/useSound'
import { FOURTH_DOWN } from '@/use/legionSfxPitch'
import OfferCard from '@/components/legion/OfferCard.vue'
import IconCoin from '@/components/icons/IconCoin.vue'
import { haptic } from '@/use/useHaptics'
import { denyShake, srcElFor } from '@/use/useLegionFx'
import { featureVisible, markFeatureSeen } from '@/use/useFeatureReveal'
import { dragActive, dragFrom, dragUnit, hoverDrop } from '@/use/useLegionDragState'
import { ghost, selectedKey } from '@/use/useLegionDrag'
import { sellValue } from '@/game/legion/constants'

const legion = useLegionRun()
const { playSound } = useSounds()

const offers = computed(() => legion.offers.value)
const gold = computed(() => legion.gold.value)
const firstRelicIdx = computed(() => {
  const list = offers.value
  const i = list.findIndex((o) => o.kind === 'relic')
  return i > 0 ? i : -1
})

const sellMode = computed(() =>
  legion.phase.value === 'shop'
  && dragActive.value
  && featureVisible('sell')
  && /^(bench|line)-/.test(dragFrom.value ?? ''))
const sellGain = computed(() => (dragUnit.value ? sellValue(dragUnit.value.rank) : 0))
const sellHover = computed(() => hoverDrop.value === 'sell')

const onFreeze = (i: number): void => {
  if (legion.toggleFreeze(i)) {
    const frozen = legion.offers.value[i]?.frozen ?? false
    // Ice crystallising; the thaw is the same ice a fourth lower.
    playSound('freeze', 0.03, frozen ? 1 : FOURTH_DOWN)
    haptic('tick')
    markFeatureSeen('freeze')
  } else {
    denyShake(srcElFor(`shop-${i}`))
    playSound('ui-deny', 0.025)
    haptic('blocked')
  }
}
</script>

<template lang="pug">
  div.shop-bar(data-lesson="shop-area" :class="{ 'is-selling': sellMode }")
    div.shop-row(
      :style="{ '--n': Math.max(3, offers.length), '--has-relic': firstRelicIdx > 0 ? 1 : 0 }"
    )
      OfferCard(
        v-for="(o, i) in offers"
        :key="o.id"
        :offer="o"
        :index="i"
        :affordable="gold >= o.cost"
        :selected="selectedKey === 'shop-' + i"
        :carried="ghost?.key === 'shop-' + i"
        :first-relic="i === firstRelicIdx"
        :style="{ '--card-delay': i * 55 + 'ms' }"
        @freeze="onFreeze"
      )
    //- The sell zone: only while an owned unit is in the hand.
    Transition(name="sell-morph")
      div.sell-zone(
        v-if="sellMode"
        data-drop="sell"
        :class="{ 'is-hover': sellHover }"
      )
        div.sell-zone__ring
        div.sell-zone__coin
          IconCoin.sell-zone__coin-img
        span.sell-zone__gain.game-text +{{ sellGain }}
</template>

<style scoped lang="sass">
.shop-bar
  position: relative
  width: 100%
  height: 100%

.shop-row
  --gap: clamp(4px, 1.6cqw, 10px)
  --relic-gap: clamp(4px, 2cqw, 14px)
  container-type: size
  position: relative
  width: 100%
  height: 100%
  // Room at the sides for the freeze badges that overhang the outer cards.
  padding: 0 9px
  box-sizing: border-box
  display: flex
  align-items: center
  justify-content: center
  gap: var(--gap)
  transition: opacity 0.18s ease, transform 0.22s ease, filter 0.22s ease
  // Card box from the row's own size: as tall as the row allows (with the
  // cost chip's overhang), never wider than an even share of the width.
  // (84 % tall, centred: the price tags hanging off the cards use the 8 % below.)
  --card-w: min(calc(84cqh * 0.8), calc((100cqw - (var(--n) - 1) * var(--gap) - var(--has-relic) * var(--relic-gap)) / var(--n)), var(--card-max, 104px))
  --card-h: min(84cqh, calc(var(--card-w) / 0.8))
.is-selling .shop-row
  opacity: 0.18
  transform: scale(0.94) translateY(6%)
  filter: blur(1px) saturate(0.4)

// ── The sell zone ──
.sell-zone
  position: absolute
  inset: 0
  border-radius: 18px
  display: flex
  align-items: center
  justify-content: center
  gap: 0.6rem
  background: radial-gradient(ellipse at 50% 60%, rgba(255, 196, 40, 0.3), rgba(90, 50, 0, 0.55) 70%), rgba(20, 12, 2, 0.6)
  box-shadow: inset 0 0 0 2.5px rgba(255, 214, 90, 0.85), inset 0 0 30px rgba(255, 190, 40, 0.35)
  transition: box-shadow 0.15s ease, background 0.15s ease, transform 0.15s ease
  touch-action: none
  &.is-hover
    transform: scale(1.02)
    background: radial-gradient(ellipse at 50% 60%, rgba(255, 220, 90, 0.55), rgba(120, 70, 0, 0.6) 70%), rgba(30, 18, 2, 0.65)
    box-shadow: inset 0 0 0 3px #fff4b0, inset 0 0 40px rgba(255, 210, 60, 0.7), 0 0 22px rgba(255, 200, 40, 0.6)
.sell-zone__ring
  position: absolute
  inset: 8px
  border-radius: 14px
  border: 2px dashed rgba(255, 230, 150, 0.55)
  animation: sell-dash 1.6s linear infinite
@keyframes sell-dash
  from
    opacity: 0.4
  50%
    opacity: 1
  to
    opacity: 0.4
.sell-zone__coin
  width: clamp(34px, 40cqh, 56px)
  aspect-ratio: 1 / 1
  animation: sell-coin 0.9s ease-in-out infinite alternate
.is-hover .sell-zone__coin
  animation-duration: 0.3s
.sell-zone__coin-img
  width: 100%
  height: 100%
  filter: drop-shadow(0 0 8px rgba(255, 210, 60, 0.9))
@keyframes sell-coin
  from
    transform: translateY(0) rotate(-8deg) scale(1)
  to
    transform: translateY(-8%) rotate(8deg) scale(1.08)
.sell-zone__gain
  color: #ffe27a
  font-weight: 900
  font-size: clamp(20px, 5vh, 34px)
  line-height: 1

.sell-morph-enter-active
  transition: opacity 0.16s ease, transform 0.2s cubic-bezier(0.3, 1.4, 0.5, 1)
.sell-morph-leave-active
  transition: opacity 0.12s ease, transform 0.12s ease
.sell-morph-enter-from, .sell-morph-leave-to
  opacity: 0
  transform: scale(0.9)

@media (prefers-reduced-motion: reduce)
  .sell-zone__ring, .sell-zone__coin
    animation: none
  .is-selling .shop-row
    transform: none
</style>
