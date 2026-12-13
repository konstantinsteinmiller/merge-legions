<script setup lang="ts">
/**
 * Paid reroll ⟳ (1 gold). Hidden until `reroll` is revealed (GDD §9), then it
 * reveal-pops and glows until first used. Unaffordable → desaturated (the
 * rewarded free reroll, `AdRerollButton`, sits beside it for exactly that case).
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import useLegionRun from '@/use/useLegionRun'
import useSounds from '@/use/useSound'
import IconCoin from '@/components/icons/IconCoin.vue'
import { haptic } from '@/use/useHaptics'
import { denyShake } from '@/use/useLegionFx'
import { featureVisible, featureFresh, markFeatureSeen } from '@/use/useFeatureReveal'
import { REROLL_COST } from '@/game/legion/constants'
import { runeKitSrc } from '@/use/useRuneKit'

const { t } = useI18n()
const legion = useLegionRun()
const { playSound } = useSounds()

const el = ref<HTMLElement | null>(null)
const spin = ref(0)
/** The painted bronze refresh rune (Rune Forge); the SVG is the fallback. */
const rerollArt = runeKitSrc('reroll')
const canPay = computed(() => legion.gold.value >= REROLL_COST)
const visible = computed(() => featureVisible('reroll') && legion.phase.value === 'shop')

const onReroll = (): void => {
  if (legion.reroll()) {
    spin.value++
    playSound('ui-reroll', 0.035)
    haptic('tick')
    markFeatureSeen('reroll')
  } else {
    denyShake(el.value)
    playSound('ui-deny', 0.025)
    haptic('blocked')
  }
}
</script>

<template lang="pug">
  button.reroll-btn(
    v-if="visible"
    ref="el"
    type="button"
    data-lesson="reroll-btn"
    :aria-label="t('legion.aria.reroll', { cost: REROLL_COST })"
    :class="{ 'is-poor': !canPay, 'reveal-pop reveal-fresh': featureFresh('reroll') }"
    @click="onReroll"
  )
    span.reroll-btn__base
    span.reroll-btn__face
      img.reroll-btn__icon(v-if="rerollArt" :key="'a' + spin" :src="rerollArt" alt="" draggable="false")
      svg.reroll-btn__icon(v-else :key="spin" viewBox="0 0 24 24" aria-hidden="true")
        path(d="M19 8 A8 8 0 1 0 20 13" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round")
        path(d="M20.5 3.5 L20 9 L14.6 8.2 Z" fill="#fff" stroke="#fff" stroke-width="1.5" stroke-linejoin="round")
      span.reroll-btn__cost
        IconCoin.reroll-btn__coin
        span.game-text {{ REROLL_COST }}
</template>

<style scoped lang="sass">
.reroll-btn
  position: relative
  width: 100%
  height: 100%
  max-width: 76px
  padding: 0
  border: 0
  background: none
  cursor: pointer
  -webkit-tap-highlight-color: transparent
.reroll-btn__base
  position: absolute
  inset: 4px 0 -1px 0
  border-radius: 14px
  background: #10357a
.reroll-btn__face
  position: absolute
  inset: 0 0 4px 0
  border-radius: 14px
  border: 2px solid #0f1a30
  display: flex
  flex-direction: column
  align-items: center
  justify-content: center
  gap: 1px
  // the icon and the cost size from BOTH sides of the face: a wide but short
  // button (landscape, the side-by-side layout) pushed them past its rim
  container-type: size
  background: linear-gradient(180deg, #6ab8ff 0%, #2e7dff 55%, #1f56d6 100%)
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.4)
  transition: transform 0.08s ease
.reroll-btn:active .reroll-btn__face
  transform: translateY(3px)
.reroll-btn__icon
  width: min(46cqw, 44cqh, 30px)
  aspect-ratio: 1 / 1
  animation: reroll-spin 0.45s cubic-bezier(0.3, 1.2, 0.5, 1)
  filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.35))
@keyframes reroll-spin
  from
    transform: rotate(-360deg) scale(0.7)
  to
    transform: rotate(0) scale(1)
.reroll-btn__cost
  display: flex
  align-items: center
  gap: 1px
  color: #fff
  font-weight: 900
  font-size: clamp(9px, 22cqh, 12px)
  line-height: 1
.reroll-btn__coin
  width: 1em
  height: 1em
// ── Rune Forge (roadmap #1, Phase B): the painted blue-slate gem button with
// the bronze refresh rune; the CSS button above is the fallback.
.reroll-btn__base
  display: var(--rk-btn-secondary-clear, block)
.reroll-btn__face
  background: var(--rk-btn-secondary-clear, linear-gradient(180deg, #6ab8ff 0%, #2e7dff 55%, #1f56d6 100%))
  box-shadow: var(--rk-btn-secondary-clear, inset 0 2px 0 rgba(255, 255, 255, 0.4))
  border-image: var(--rk-btn-secondary) 30% 24% fill / 12px 16px stretch
img.reroll-btn__icon
  object-fit: contain
  width: min(46cqw, 44cqh, 30px)
.is-poor
  filter: saturate(0.3) brightness(0.8)
@media (prefers-reduced-motion: reduce)
  .reroll-btn__icon
    animation: none
</style>
