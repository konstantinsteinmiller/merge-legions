<script setup lang="ts">
/**
 * Rewarded FREE reroll (GDD §10) — sits in the ShopBar after the gold reroll.
 * Renders only when every rule holds:
 *   • `reroll` is revealed (progressive reveal),
 *   • gold < reroll cost, not used in this shop, run cap (3) not reached —
 *     `adRerollEligible` from the run model owns those three,
 *   • a reward can be redeemed right now (`RewardButton` hides itself without
 *     ad fill / throttle; coin mode shows the price).
 * A granted ad / coin spend calls `reroll({ ad: true })`.
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import RewardButton from '@/components/legion/meta/RewardButton.vue'
import useLegionRun from '@/use/useLegionRun'
import useReward from '@/use/useReward'
import { COIN_MODE_COST } from '@/use/useLegionMeta'
import { featureVisible } from '@/use/useFeatureReveal'
import { adRerollEligible } from '@/game/legion/run'
import { runeKitSrc } from '@/use/useRuneKit'

const { t } = useI18n()
const legion = useLegionRun()
const { redeem, rewardAvailable } = useReward()
const busy = ref(false)

const eligible = computed(() => {
  const run = legion.run.value
  return !!run && featureVisible('reroll') && adRerollEligible(run)
})

const onRedeem = async (): Promise<void> => {
  if (busy.value || !eligible.value) return
  busy.value = true
  try {
    const ok = await redeem(COIN_MODE_COST.adReroll)
    if (ok && eligible.value) legion.reroll({ ad: true })
  } finally {
    busy.value = false
  }
}
/** The painted Rune Forge refresh rune; the SVG arrows are the fallback. */
const rerollArt = runeKitSrc('reroll')
</script>

<template lang="pug">
  Transition(name="ad-reroll" appear)
    div.ad-reroll(v-if="eligible && rewardAvailable")
      RewardButton(
        :label="t('legionMeta.adReroll.cta')"
        :aria-label="t('legionMeta.adReroll.aria')"
        :cost="COIN_MODE_COST.adReroll"
        :busy="busy"
        size="sm"
        stacked
        @redeem="onRedeem"
      )
        //- Coin mode: the reroll arrows over the war-chest price.
        template(#glyph)
          img.ad-reroll__rune(v-if="rerollArt" :src="rerollArt" alt="" draggable="false")
          svg(v-else viewBox="0 0 24 24")
            path(d="M20 11a8 8 0 0 0-14.3-4.9L4 4.5V10h5.5L7.6 8.1A5.5 5.5 0 0 1 17.4 11ZM4 13a8 8 0 0 0 14.3 4.9L20 19.5V14h-5.5l1.9 1.9A5.5 5.5 0 0 1 6.6 13Z" fill="#fff" stroke="#0f1a30" stroke-width="1.2" stroke-linejoin="round")
</template>

<style scoped lang="sass">
.ad-reroll__rune
  width: 100%
  height: 100%
  object-fit: contain

.ad-reroll
  display: inline-flex
  max-width: 100%
  pointer-events: auto

.ad-reroll-enter-active
  transition: opacity 0.2s ease, transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1)
.ad-reroll-leave-active
  transition: opacity 0.15s ease, transform 0.15s ease
.ad-reroll-enter-from, .ad-reroll-leave-to
  opacity: 0
  transform: scale(0.6)
</style>
