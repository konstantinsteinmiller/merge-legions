<script setup lang="ts">
/**
 * Rewarded Second Chance (GDD §10) — lives inside the scene's RecapCard. Shows
 * only on the recap of the loss that would END the run (0 hearts, not crowned,
 * not used this run) and only when a reward can actually be redeemed right now
 * (`RewardButton` hides itself without ad fill; coin mode shows the price).
 * A granted ad / coin spend calls `grantSecondChance()` → +1 heart; the recap's
 * own continue then opens the next shop instead of the run-end screen.
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import RewardButton from '@/components/legion/meta/RewardButton.vue'
import useLegionRun from '@/use/useLegionRun'
import useReward from '@/use/useReward'
import { COIN_MODE_COST } from '@/use/useLegionMeta'
import { updateLegionStats } from '@/use/useLegionStats'
import { WINS_TO_CROWN } from '@/game/legion/constants'
import useSounds from '@/use/useSound'
import { artSrc } from '@/use/useArtOverrides'

const emit = defineEmits<{ (e: 'granted'): void }>()

const { t } = useI18n()
const { playSound } = useSounds()
const legion = useLegionRun()
const { rewardAvailable, redeem } = useReward()

const busy = ref(false)
/** The broken heart, painted (`icon-heart-broken`) once it lands. */
const heartArt = computed(() => artSrc('icon-heart-broken'))
const healed = ref(false)

const eligible = computed(() => {
  // the recap's own view: built while the battle still ends, so the row is there when the card opens
  const run = legion.recapRun.value
  return !!run
    && run.phase === 'recap'
    && run.lives <= 0
    && run.wins < WINS_TO_CROWN
    && !run.secondChanceUsed
})

const onRedeem = async (): Promise<void> => {
  if (busy.value || !eligible.value) return
  busy.value = true
  try {
    const ok = await redeem(COIN_MODE_COST.secondChance)
    if (!ok || !eligible.value) return
    if (legion.grantSecondChance()) {
      healed.value = true
      playSound('celebration-1', 0.05)
      updateLegionStats((s) => { s.secondChances++ })
      emit('granted')
    }
  } finally {
    busy.value = false
  }
}
</script>

<template lang="pug">
  Transition(name="sc-pop")
    div.second-chance(v-if="eligible && rewardAvailable" :class="{ 'is-healed': healed }")
      div.second-chance__heart(aria-hidden="true")
        img.second-chance__art(v-if="heartArt" :src="heartArt" alt="" draggable="false")
        svg(v-else viewBox="0 0 48 44")
          defs
            linearGradient#sc-heart(x1="0" y1="0" x2="0" y2="1")
              stop(offset="0%" stop-color="#ff7a8a")
              stop(offset="100%" stop-color="#c8102e")
          path.second-chance__shape(d="M24 41 C10 31 3 23 3 14 A10.5 10.5 0 0 1 24 9 A10.5 10.5 0 0 1 45 14 C45 23 38 31 24 41 Z" fill="url(#sc-heart)" stroke="#3a0610" stroke-width="2.4" stroke-linejoin="round")
          path.second-chance__crack(d="M24 10 L20 18 L27 24 L21 32 L24 40" fill="none" stroke="#3a0610" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round")
          ellipse(cx="15" cy="15" rx="4" ry="2.6" fill="#fff" opacity="0.5" transform="rotate(-30 15 15)")
        span.second-chance__plus.game-text +1
      RewardButton(
        :label="t('legionMeta.secondChance.cta')"
        :cost="COIN_MODE_COST.secondChance"
        :busy="busy"
        size="md"
        @redeem="onRedeem"
      )
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

.second-chance
  display: flex
  align-items: center
  justify-content: center
  gap: 0.6rem
  padding: 0.45rem 0.7rem
  +rk-panel(1rem)
  // a life at stake: the threat red as a wash under the slate
  background: radial-gradient(ellipse at 18% 50%, rgba(255, 59, 46, 0.26), transparent 66%), var(--rk-grad-panel)

.second-chance__heart
  position: relative
  width: clamp(40px, 11vw, 52px)
  height: clamp(37px, 10vw, 48px)
  flex: 0 0 auto
  animation: sc-beat 1.1s ease-in-out infinite

  svg, .second-chance__art
    width: 100%
    height: 100%
    overflow: visible
    filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.5))
  .second-chance__art
    object-fit: contain
    -webkit-user-drag: none

.second-chance__plus
  position: absolute
  right: -0.35rem
  top: -0.3rem
  +rk-display(0.85rem)
  color: var(--rk-moss)

.second-chance.is-healed
  .second-chance__crack
    stroke-dasharray: 40
    animation: sc-mend 0.6s ease-out forwards

  .second-chance__heart
    animation: sc-heal 0.7s cubic-bezier(0.34, 1.56, 0.64, 1)

@keyframes sc-beat
  0%, 100%
    transform: scale(1)
  15%
    transform: scale(1.12)
  30%
    transform: scale(0.98)
  45%
    transform: scale(1.06)

@keyframes sc-mend
  from
    stroke-dashoffset: 0
  to
    stroke-dashoffset: 40
    opacity: 0

@keyframes sc-heal
  0%
    transform: scale(1)
  40%
    transform: scale(1.4)
    filter: drop-shadow(0 0 12px #ff7a8a)
  100%
    transform: scale(1)

.sc-pop-enter-active
  transition: opacity 0.25s ease, transform 0.45s cubic-bezier(0.34, 1.56, 0.64, 1)
.sc-pop-leave-active
  transition: opacity 0.2s ease, transform 0.2s ease
.sc-pop-enter-from
  opacity: 0
  transform: translateY(8px) scale(0.85)
.sc-pop-leave-to
  opacity: 0
  transform: scale(0.9)

@media (prefers-reduced-motion: reduce)
  .second-chance__heart
    animation: none
</style>
