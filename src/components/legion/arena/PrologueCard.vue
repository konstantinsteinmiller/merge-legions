<script setup lang="ts">
/**
 * Idea 2 of the 0.6.1 event analysis (owner 2026-12-21, an "unsure" experiment): the prologue's
 * free card stands IN the arena, hovering over its twin on the line — the merge is the only thing
 * on the screen to do. It is the shop's offer 0 to the drag pipeline (`data-drag-src="shop-0"`), so a
 * tap buys it onto its twin (run.ts redirects the prologue's tap), a drag drops it anywhere legal,
 * and the merge lesson's ghost hand finds it as `shop-card-0` (this element comes before the folded
 * shop row in the DOM). After PROLOGUE_NUDGE_MS without input the card pulses and the painted hand
 * presses it. Painted parts: the Rune Forge card + ribbon (the kit), the TapFinger sheet.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IngredientUnit from '@/components/organisms/IngredientUnit.vue'
import TapFinger from '@/components/atoms/TapFinger.vue'
import useLegionRun from '@/use/useLegionRun'
import { portraitTier } from '@/game/legion/families'
import { familyColor } from '@/components/legion/arena/arenaLook'
import { runeKitSrc } from '@/use/useRuneKit'
import { formName } from '@/components/legion/meta/metaText'
import { dragActive } from '@/use/useLegionDragState'

/** Owner (report idea 2): "after 3 s with no input the card pulses and the hand presses it". */
const PROLOGUE_NUDGE_MS = 3000

const i18n = useI18n()
const { t } = i18n
const legion = useLegionRun()
const cardArt = runeKitSrc('card')
const ribbonArt = runeKitSrc('ribbon')
const arrowArt = runeKitSrc('arrow')

const offer = computed(() => {
  const i = legion.offers.value.findIndex((o) => o.kind === 'unit' && !!o.unit && !o.sold)
  const o = i >= 0 ? legion.offers.value[i] : null
  return o?.unit ? { index: i, unit: o.unit, tier: portraitTier(o.unit.family, o.unit.rank) } : null
})

const nudge = ref(false)
let idleTimer = 0
const arm = (): void => {
  window.clearTimeout(idleTimer)
  nudge.value = false
  idleTimer = window.setTimeout(() => { nudge.value = true }, PROLOGUE_NUDGE_MS)
}
const onInput = (): void => arm()
onMounted(() => {
  arm()
  window.addEventListener('pointerdown', onInput, { passive: true })
  window.addEventListener('keydown', onInput)
})
onBeforeUnmount(() => {
  window.clearTimeout(idleTimer)
  window.removeEventListener('pointerdown', onInput)
  window.removeEventListener('keydown', onInput)
})
</script>

<template lang="pug">
  div.pc(
    v-if="offer"
    role="button"
    :data-drag-src="'shop-' + offer.index"
    :data-lesson="'shop-card-' + offer.index"
    :aria-label="t('legion.prologue.cardAria', { name: formName(i18n, offer.tier) })"
    :style="{ '--fc': familyColor(offer.unit.family) }"
    :class="{ 'is-nudge': nudge && !dragActive, 'is-carried': dragActive }"
  )
    div.pc-bob
      div.pc-card(:style="cardArt ? { backgroundImage: `url(${cardArt})` } : undefined" :class="{ 'is-painted': !!cardArt }")
        div.pc-portrait
          IngredientUnit(:tier="offer.tier" :still="true" :bare="true")
        span.pc-ribbon(:style="ribbonArt ? { backgroundImage: `url(${ribbonArt})` } : undefined")
          span.game-text {{ t('legion.prologue.free') }}
      //- the way to its twin: the kit's painted arrow (a drawn triangle without it)
      img.pc-arrow.pc-arrow--art(v-if="arrowArt" :src="arrowArt" alt="" aria-hidden="true" draggable="false")
      div.pc-arrow(v-else aria-hidden="true")
    Transition(name="pc-hand")
      div.pc-hand(v-if="nudge && !dragActive" aria-hidden="true")
        TapFinger
</template>

<style scoped lang="sass">
// The anchor is the twin's pad centre (LineView places it); the card floats above the unit.
.pc
  position: absolute
  width: 0
  height: 0
  z-index: 6
  cursor: pointer
  touch-action: none
  -webkit-tap-highlight-color: transparent
.pc-bob
  position: absolute
  left: 0
  bottom: calc(var(--u, 56px) * -0.2)
  transform: translateX(-50%)
  display: flex
  align-items: center
  pointer-events: auto
  animation: pc-bob 1.6s ease-in-out infinite
.is-carried .pc-bob
  opacity: 0.35
  animation: none
.pc-card
  position: relative
  width: calc(var(--u, 56px) * 1.2)
  aspect-ratio: 0.8
  display: grid
  place-items: center
  border-radius: 12px
  background: linear-gradient(180deg, #3a2a1a, #1e140c) center / 100% 100% no-repeat
  box-shadow: 0 0 0 2.5px #e0b060, 0 8px 14px rgba(0, 0, 0, 0.5), 0 0 18px var(--fc)
  &.is-painted
    background-color: transparent
    box-shadow: none
    filter: drop-shadow(0 8px 8px rgba(0, 0, 0, 0.5)) drop-shadow(0 0 10px var(--fc))
.pc-portrait
  width: 78%
  height: 70%
  margin-top: -8%
  > :first-child
    width: 100%
    height: 100%
// The kit's ribbon across the card's foot: cream on its dark cloth, ink outline.
.pc-ribbon
  position: absolute
  left: -14%
  right: -14%
  bottom: 4%
  height: 30%
  display: grid
  place-items: center
  background: #7a1d12 center / 100% 100% no-repeat
  border-radius: 4px
  .game-text
    color: #fff1c8
    font-weight: 900
    font-size: clamp(11px, calc(var(--u, 56px) * 0.24), 17px)
    letter-spacing: 0.05em
    text-transform: uppercase
    text-shadow: 1.5px 0 0 #1a0d05, -1.5px 0 0 #1a0d05, 0 1.5px 0 #1a0d05, 0 -1.5px 0 #1a0d05, 1px 1px 0 #1a0d05, -1px 1px 0 #1a0d05, 1px -1px 0 #1a0d05, -1px -1px 0 #1a0d05
.pc-ribbon[style*='background-image']
  background-color: transparent
.pc-arrow
  position: absolute
  left: 100%
  top: 50%
  width: 0
  height: 0
  margin: calc(var(--u, 56px) * -0.16) 0 0 6px
  border-top: calc(var(--u, 56px) * 0.16) solid transparent
  border-bottom: calc(var(--u, 56px) * 0.16) solid transparent
  border-left: calc(var(--u, 56px) * 0.2) solid #ffd84a
  filter: drop-shadow(0 0 1.5px #1a0d05) drop-shadow(0 0 1.5px #1a0d05)
  animation: pc-arrow 1.6s ease-in-out infinite
.pc-arrow--art
  width: calc(var(--u, 56px) * 0.42)
  height: auto
  margin: 0 0 0 4px
  border: 0
  translate: 0 -50%
  filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.55))
.is-nudge .pc-card
  animation: pc-pulse 1.2s ease-in-out infinite
// the hand presses the card's centre in TapFinger's own 1.2 s beat
.pc-hand
  position: absolute
  left: 0
  bottom: calc(var(--u, 56px) * 0.3)
  width: calc(var(--u, 56px) * 0.6)
  transform: translateX(-30%)
  pointer-events: none
.pc-hand-enter-active, .pc-hand-leave-active
  transition: opacity 0.25s ease
.pc-hand-enter-from, .pc-hand-leave-to
  opacity: 0
@keyframes pc-bob
  0%, 100%
    translate: 0 0
  50%
    translate: 0 -6%
@keyframes pc-arrow
  0%, 100%
    transform: translateX(0)
  50%
    transform: translateX(4px)
@keyframes pc-pulse
  0%, 30%, 100%
    scale: 1
  45%
    scale: 1.12
  60%
    scale: 0.96
@media (prefers-reduced-motion: reduce)
  .pc-bob, .pc-arrow, .is-nudge .pc-card
    animation: none
</style>
