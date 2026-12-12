<script setup lang="ts">
// Two-purpose corner banner:
//   1. Offline mode — when the strategy is in failed-retrying / failed-final,
//      tell the player their progress is saved locally but cloud is paused,
//      and offer a "Retry" button.
//   2. Conflict-merge bonus — when a hydrate detected a higher cloud save
//      and we restored it, show the bonus coins so the loss-of-local feels
//      like a gain instead of a punishment. Auto-dismisses after a few sec.
//
// Tap-to-dismiss for both states. Mounted from App.vue.
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  acknowledgeBonus,
  bonusCoinsAwarded,
  hasBonusToShow,
  isOfflineMode,
  retryInFlight,
  retrySync
} from '@/use/useSaveStatus'
import { isCrazyWeb } from '@/use/useUser'

const { t } = useI18n()

const dismissed = ref(false)

const offlineDismissed = ref(false)
watch(isOfflineMode, (on) => {
  if (!on) offlineDismissed.value = false
})

// Auto-dismiss the bonus after 6 seconds so it doesn't linger forever.
let bonusTimer: ReturnType<typeof setTimeout> | null = null
watch(bonusCoinsAwarded, (n) => {
  if (n > 0) {
    if (bonusTimer) clearTimeout(bonusTimer)
    bonusTimer = setTimeout(() => acknowledgeBonus(), 6_000)
  }
})
onUnmounted(() => {
  if (bonusTimer) clearTimeout(bonusTimer)
})

// The offline banner says "Playing offline. Your progress is saved here." —
// only TRUE for builds with a local fallback (LocalStorage / Glitch / itch / GD
// / GamePix, all `persistToRaw: true`). CrazyGames is CLOUD-ONLY
// (`persistToRaw: false`), so there is no local save and the message would be a
// lie; the strategy also goes `failed-retrying` whenever `sdk.data` is
// unreachable — which is ALWAYS the case off-portal (localhost / preview),
// flashing a scary banner during dev. The retry ladder still heals silently
// underneath, and CG doesn't mandate an offline notice, so suppress the banner
// on CG entirely. The "cloud save restored" bonus banner is unaffected.
const showOffline = computed(() => isOfflineMode.value && !offlineDismissed.value && !isCrazyWeb)
const showBonus = computed(() => hasBonusToShow.value && !dismissed.value)

const onRetry = async (e: Event) => {
  e.stopPropagation()
  await retrySync()
}

const onDismissOffline = () => {
  offlineDismissed.value = true
}
const onDismissBonus = () => {
  acknowledgeBonus()
  dismissed.value = true
}

// Reset per-show dismiss flag so a future bonus can show again.
watch(hasBonusToShow, (on) => {
  if (on) dismissed.value = false
})
</script>

<template lang="pug">
  //- Hung just under the top bar, over the ARENA — never at the bottom edge. The
  //- bottom of the screen is the spawn row and the merge grid, the two things a
  //- player is touching all session, and a 50-60px banner there covered the
  //- Spawn button and the grid's last row (and, from `sm` up, the landscape
  //- controls column). From `sm` up it sits top-left, capped to the width the
  //- arena always has in the side-by-side layout (the controls column never
  //- takes more than 56 %): at a flat `max-w-sm` it reached across a 667px-wide
  //- landscape phone's 319px arena into the upgrade chips and the grid's corner.
  div.fixed.left-2.right-2.z-40.pointer-events-none(
    class="sm:right-auto sm:left-4 sm:max-w-[min(24rem,calc(44vw_-_1.5rem))]"
    :style="{ top: 'calc(4rem + env(safe-area-inset-top, 0px))' }"
  )
    //- Bonus banner — green / celebratory
    div.ssb.ssb--bonus.pointer-events-auto.text-sm.flex.items-center.gap-3.cursor-pointer(
      v-if="showBonus"
      class="px-3 py-2 mb-2"
      @click="onDismissBonus"
    )
      span.text-xl 🎉
      div.flex-1
        div.ssb__title {{ t('saveStatus.restoredTitle') }}
        div.ssb__body.text-xs {{ t('saveStatus.restoredBody', { n: bonusCoinsAwarded }) }}
      span.ssb__body.text-xs {{ t('saveStatus.tap') }}

    //- Offline banner — amber / informational
    div.ssb.ssb--offline.pointer-events-auto.text-sm.flex.items-center.gap-3(
      v-else-if="showOffline"
      class="px-3 py-2"
    )
      span.text-xl ☁️
      div.flex-1
        div.ssb__title {{ t('saveStatus.pausedTitle') }}
        div.ssb__body.text-xs {{ t('saveStatus.pausedBody') }}
      button.ssb__retry.text-xs(
        class="px-2 py-1 disabled:opacity-50"
        :disabled="retryInFlight"
        @click="onRetry"
      ) {{ retryInFlight ? '…' : t('saveStatus.retry') }}
      button.ssb__x.text-lg.font-bold.px-1(
        @click="onDismissOffline"
        :aria-label="t('saveStatus.dismiss')"
      ) ×
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

// The kit's slate plate; the message's meaning as a wash (moss = restored,
// ember = cloud save paused).
.ssb
  +rk-plate(var(--rk-r-md))
.ssb--bonus
  background: radial-gradient(120% 120% at 0% 50%, rgba(143, 220, 74, 0.34), transparent 70%), linear-gradient(180deg, rgba(46, 64, 94, 0.97), rgba(22, 31, 48, 0.97))
.ssb--offline
  background: radial-gradient(120% 120% at 0% 50%, rgba(255, 138, 42, 0.32), transparent 70%), linear-gradient(180deg, rgba(46, 64, 94, 0.97), rgba(22, 31, 48, 0.97))
.ssb__title
  +rk-display
.ssb__body
  +rk-body
  opacity: 0.88
.ssb__retry
  min-height: 2rem
  cursor: pointer
  --rk-fill: var(--rk-grad-gold)
  +rk-candy(var(--rk-r-sm))
  +rk-display
.ssb__x
  color: var(--rk-bronze-hi)
  cursor: pointer
</style>
