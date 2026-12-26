<script setup lang="ts">
/**
 * Paid reroll ⟳ (1 gold). Hidden until `reroll` is revealed (GDD §9), then it
 * reveal-pops and glows until first used. Unaffordable → desaturated (the
 * rewarded free reroll, `AdRerollButton`, sits beside it for exactly that case).
 *
 * Every 5th round's shop has one FREE reroll (`freeRerollReady`): the price turns
 * into "Free" and the button glows gold until it is used.
 *
 * `pill`: the horizontal shape for the phone shop's header strip (owner
 * 2026-12-19: left of FIGHT nobody saw it — now it sits right over the cards).
 *
 * `card`: a shop card of its own, in the row's next free place (owner 2026-12-26, a phone on
 * its side): the kit's blank card, the rune where a unit stands, the price on the BUY gem.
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
import { freeRerollReady } from '@/game/legion/run'
import { runeKitSrc } from '@/use/useRuneKit'

withDefaults(defineProps<{ pill?: boolean; card?: boolean }>(), { pill: false, card: false })

const { t } = useI18n()
const legion = useLegionRun()
const { playSound } = useSounds()

const el = ref<HTMLElement | null>(null)
const spin = ref(0)
/** The painted bronze refresh rune (Rune Forge); the SVG is the fallback. */
const rerollArt = runeKitSrc('reroll')
const free = computed(() => freeRerollReady(legion.run.value))
const canPay = computed(() => free.value || legion.gold.value >= REROLL_COST)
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
    :aria-label="free ? t('legion.aria.rerollFree') : t('legion.aria.reroll', { cost: REROLL_COST })"
    :class="{ 'is-poor': !canPay, 'is-free': free, 'is-pill': pill, 'is-card': card, 'reveal-pop reveal-fresh': featureFresh('reroll') }"
    @click="onReroll"
  )
    span.reroll-btn__base
    span.reroll-btn__face
      img.reroll-btn__icon(v-if="rerollArt" :key="'a' + spin" :src="rerollArt" alt="" draggable="false")
      svg.reroll-btn__icon(v-else :key="spin" viewBox="0 0 24 24" aria-hidden="true")
        path(d="M19 8 A8 8 0 1 0 20 13" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round")
        path(d="M20.5 3.5 L20 9 L14.6 8.2 Z" fill="#fff" stroke="#fff" stroke-width="1.5" stroke-linejoin="round")
      span.reroll-btn__cost.reroll-btn__free.game-text(v-if="free") {{ t('legionMeta.adReroll.cta') }}
      span.reroll-btn__cost(v-else)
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
// The free reroll: a gold word and a slow gold pulse round the button.
.reroll-btn__free
  color: #ffe27a
  text-transform: uppercase
  letter-spacing: 0.04em
  text-shadow: 0 1px 0 #3a2000
.is-free::after
  content: ''
  position: absolute
  inset: -3px
  border-radius: 16px
  pointer-events: none
  box-shadow: 0 0 0 2px rgba(255, 226, 122, 0.9), 0 0 14px 3px rgba(255, 200, 80, 0.7)
  animation: reroll-free 1.4s ease-in-out infinite
@keyframes reroll-free
  50%
    opacity: 0.45
// The phone shop's header strip: icon and price side by side.
.reroll-btn.is-pill
  max-width: none
  .reroll-btn__face
    flex-direction: row
    gap: 6px
    padding: 0 12px
  .reroll-btn__icon
    width: min(70cqh, 26px)
  .reroll-btn__cost
    font-size: clamp(11px, 46cqh, 15px)
// A card in the shop row, the size and price tag of the offers beside it (OfferCard).
.reroll-btn.is-card
  --cw: var(--card-w, 64px)
  --bh: clamp(20px, calc(var(--cw) * 0.32), 36px)
  flex: 0 0 auto
  width: var(--cw)
  height: var(--card-h, 80px)
  max-width: none
  .reroll-btn__base
    display: none
  .reroll-btn__face
    // over the free glow's ring, which ran across the price tag
    z-index: 1
    inset: 0
    border: 0
    border-image: none
    border-radius: 9%/7%
    container-type: normal
    background: var(--rk-card, linear-gradient(180deg, #2f5fae, #17305f)) center / 100% 100% no-repeat
    box-shadow: none
  .reroll-btn__icon
    width: calc(var(--cw) * 0.62)
    margin-bottom: calc(var(--bh) * 0.2)
    filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.5))
  .reroll-btn__cost
    position: absolute
    left: 50%
    bottom: calc(var(--bh) * -0.62)
    translate: -50% 0
    box-sizing: border-box
    width: calc(var(--bh) * 2.6)
    height: var(--bh)
    padding: 0 0 calc(var(--bh) * 0.04)
    justify-content: center
    gap: 4%
    font-size: clamp(11px, calc(var(--cw) * 0.2), 17px)
    background: var(--rk-btn-buy, linear-gradient(180deg, #3ccb6c, #1f9a4e)) center / 100% 100% no-repeat
    filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.55))
  .reroll-btn__cost.game-text, .reroll-btn__cost .game-text
    text-shadow: 0 1px 0 #05381a, 0 0 4px rgba(4, 50, 20, 0.85), 0 0 1px #05381a
  // white on the emerald gem: the gold word did not stand out from the green
  .reroll-btn__free
    color: #fff
    font-size: clamp(9px, calc(var(--cw) * 0.16), 14px)
    letter-spacing: 0
  .reroll-btn__coin
    width: clamp(12px, calc(var(--cw) * 0.22), 20px)
    height: clamp(12px, calc(var(--cw) * 0.22), 20px)
  &.is-poor .reroll-btn__cost
    color: #ffc0c0
    background-image: var(--rk-btn-buy-off, linear-gradient(180deg, #8a96a8, #424a58))
    .game-text
      text-shadow: 0 1px 0 #2a0c0c, 0 0 4px rgba(30, 8, 8, 0.9)
  &.is-free::after
    border-radius: 12%/10%
@media (prefers-reduced-motion: reduce)
  .reroll-btn__icon, .is-free::after
    animation: none
</style>
