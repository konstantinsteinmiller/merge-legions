<script setup lang="ts">
import { shippedSrc } from '@/use/useArtOverrides'
// ─── AdsBlockedModal ────────────────────────────────────────────────────
//
// Shown when the player tapped a "watch ad" button and:
//   1. The active ad provider returned `false` (no reward granted), AND
//   2. That provider has detected an ad-blocker is interfering with its
//      ad-fetch chain.
//
// Same component services every ad backend the game ships with
// (CrazyGames, GameDistribution, LevelPlay-on-native, Noop) — each
// provider populates its own `isAdsBlocked` ref via SDK-specific
// detection (CG's `sdk.ad.hasAdblock()`, GD's SDK_ERROR `Blocked:`
// pattern, etc.) and `useAds.showRewardedAd()` is the single seam that
// flips the modal-visible flag. Mounted unconditionally in App.vue;
// visibility is purely reactive on the flag.
//
// Wording is kid-safe because merge-legions targets ages 6+. No mention
// of "ad blocker brand X", no urging to disable site-wide — just a
// gentle "we couldn't show your ad, please allow ads here to earn the
// reward". Adult-audience games can swap copy via a simple text edit.

import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import FButton from '@/components/atoms/FButton.vue'
import { dismissAdsBlockedModal, isAdsBlockedModalShown } from '@/use/useAds'

const { t } = useI18n()

// Hostname surfaced to the player so they know which site to allowlist.
// Falls back gracefully when running in a non-browser context (SSR,
// Node tests, Workers) where `window.location` is not a string.
const host = computed(() => {
  try {
    return window.location.host || 'this game'
  } catch {
    return 'this game'
  }
})
// The painted round shield of the kit's icon set.
const shieldArt = shippedSrc('images/legion/icons/shield.webp')
</script>

<template lang="pug">
  Teleport(to="body")
    Transition(
      name="ads-blocked-modal"
      enter-active-class="transition-opacity duration-200 ease-out"
      leave-active-class="transition-opacity duration-150 ease-in"
      enter-from-class="opacity-0"
      leave-to-class="opacity-0"
    )
      //- z-[150]: must sit ABOVE every win/lose reward overlay (FReward
      //- z-[100]) and in-game menu (UpgradesModal z-[101], FSpeechBubble
      //- z-[100]) so the ad-blocker explainer is never buried under the
      //- screen that triggered the rewarded tap. Stays below the boot
      //- loader (FLogoProgress z-[200]), which never coexists with it.
      div.fixed.inset-0.flex.items-center.justify-center.p-4(
        class="z-[150]"
        v-if="isAdsBlockedModalShown"
        @click="dismissAdsBlockedModal"
      )
        //- Backdrop (a scrim: never a backdrop-filter over the live arena)
        div.absolute.inset-0.abm-scrim

        //- Card: the kit's painted window
        div.abm-card.relative.w-full.max-w-md.text-center(@click.stop)
          img.abm-icon(v-if="shieldArt" :src="shieldArt" alt="" draggable="false")
          div.abm-icon.abm-icon--emoji(v-else aria-hidden="true") 🛡️
          h2.abm-title {{ t('adsBlocked.title') }}
          p.abm-body {{ t('adsBlocked.body') }}
          p.abm-body.abm-body--small
            | {{ t('adsBlocked.allowPrefix') }}
            |
            span.abm-host {{ host }}
            |
            | {{ t('adsBlocked.allowSuffix') }}

          FButton(tone="gold" size="lg" @click="dismissAdsBlockedModal") {{ t('adsBlocked.gotIt') }}
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

.abm-scrim
  background: var(--rk-scrim)

.abm-card
  padding: clamp(1.4rem, 5vmin, 2rem) clamp(1.2rem, 5vmin, 2rem)
  +rk-window

.abm-icon
  display: block
  width: 4rem
  height: 4rem
  margin: 0 auto 0.5rem
  object-fit: contain
  &--emoji
    font-size: 3rem
    line-height: 4rem

.abm-title
  margin: 0 0 0.5rem
  +rk-display-gold(var(--rk-t-lg))

.abm-body
  margin: 0 0 0.9rem
  font-size: var(--rk-t-md)
  +rk-body
  &--small
    font-size: var(--rk-t-sm)
    opacity: 0.88
    margin-bottom: 1.2rem

.abm-host
  font-family: ui-monospace, monospace
  font-weight: 700
  color: var(--rk-gold)
</style>
