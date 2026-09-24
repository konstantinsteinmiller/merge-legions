<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { mobileCheck } from '@/utils/function'
import { isMobilePortrait, isMobileLandscape } from '@/use/useUser'
import { isMuted, toggleMute } from '@/use/useCrazyMuteSync'
import { isMobileAudioMuted, toggleMobileAudioMute } from '@/use/useMobileAudioMute'
import { shippedSrc } from '@/use/useArtOverrides'

/**
 * `painted`: wear the shipped sound-horn bitmap (`images/icons/sound-icon`)
 * instead of the 🔊 / 🔇 emoji — muted is the same horn, drained, with a red
 * slash across it. The Merge Legions HUD passes it; everything else keeps the
 * emoji (and so does the HUD on a build without the bitmap).
 */
const props = withDefaults(defineProps<{ painted?: boolean }>(), { painted: false })
const soundArt = props.painted ? shippedSrc('images/icons/sound-icon_128x128.webp') : null
// The painted horn has no text, so the button carries its own accessible name.
const { t } = useI18n()
</script>

<template lang="pug">
  //- Sized like the other utility buttons it stacks with (36px on a phone,
  //- 44px from `sm` up): the stacks sit beside the merge grid, and a wider
  //- button here would push the grid's cell narrower than it needs to be.
  div.flex.flex-col.items-end.gap-1
    //- Desktop: volume-based mute (Web Audio gain works here).
    button.rounded-full.backdrop-blur-sm.transition-all.cursor-pointer.flex.items-center.justify-center(
      v-if="!mobileCheck()"
      class="w-9 h-9 sm:w-11 sm:h-11 bg-black/20 hover:bg-black/40 active:scale-95 pointer-events-auto"
      :aria-label="isMuted ? t('options.unmute') : t('options.mute')"
      :aria-pressed="isMuted"
      @click="toggleMute"
    )
      span.f-mute__art(v-if="soundArt" :class="{ 'is-muted': isMuted }")
        img(:src="soundArt" alt="" draggable="false")
      span.leading-none(v-else class="text-xl sm:text-2xl") {{ isMuted ? '🔇': '🔊' }}
    //- Mobile: hard silence toggle. The OS volume rocker owns the device level,
    //- so this suspends all engine audio + blocks new music/SFX instead of
    //- changing volume — letting players run their own music app.
    button.rounded-full.backdrop-blur-sm.transition-all.cursor-pointer.flex.items-center.justify-center(
      v-else-if="isMobilePortrait || isMobileLandscape"
      class="w-9 h-9 sm:w-11 sm:h-11 bg-black/20 hover:bg-black/40 active:scale-95 pointer-events-auto"
      :aria-label="isMobileAudioMuted ? t('options.unmute') : t('options.mute')"
      :aria-pressed="isMobileAudioMuted"
      @click="toggleMobileAudioMute"
    )
      span.f-mute__art(v-if="soundArt" :class="{ 'is-muted': isMobileAudioMuted }")
        img(:src="soundArt" alt="" draggable="false")
      span.leading-none(v-else class="text-xl sm:text-2xl") {{ isMobileAudioMuted ? '🔇': '🔊' }}
</template>

<style scoped lang="sass">
.f-mute__art
  position: relative
  width: 72%
  height: 72%
  display: block
  img
    width: 100%
    height: 100%
    object-fit: contain
    display: block
    -webkit-user-drag: none
  // Muted: the same horn, drained (a static filter), and a red slash over it.
  &.is-muted img
    filter: grayscale(1) brightness(0.7)
    opacity: 0.8
  &.is-muted::after
    content: ''
    position: absolute
    left: -4%
    top: 50%
    width: 108%
    height: 12%
    border-radius: 999px
    background: #ff3d5e
    box-shadow: 0 0 0 1.5px #1a0610
    transform: translateY(-50%) rotate(-45deg)
</style>
