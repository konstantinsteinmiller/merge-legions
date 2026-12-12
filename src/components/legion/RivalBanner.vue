<script setup lang="ts">
/**
 * The rival banner (roadmap #1, Phase B): whom the player fights this round,
 * across the top of the arena during the shop — a painted portrait ring, the
 * commander's name (or the boss's), and the round. A round that may bring a
 * real player's ghost shows a hooded "rival legion" until FIGHT reveals it.
 * Rune Forge kit: nameplate + portrait ring (CSS fallback without the art).
 */
import { useI18n } from 'vue-i18n'
import useRivalPreview from '@/use/useRivalPreview'

const { t } = useI18n()
const { name, portrait, isBoss, round } = useRivalPreview()
</script>

<template lang="pug">
  div.rival(:class="{ 'rival--boss': isBoss }" role="status" :aria-label="t('legion.rival.aria', { name, n: round })")
    div.rival-ring
      img.rival-face(v-if="portrait" :src="portrait" alt="" draggable="false")
    div.rival-plate
      span.rival-name.game-text {{ name }}
      span.rival-round.game-text
        template(v-if="isBoss") {{ t('legionArena.boss') }} ·
        | {{ t('legion.rival.round', { n: round }) }}
</template>

<style scoped lang="sass">
.rival
  --ring: clamp(40px, 13cqmin, 64px)
  position: relative
  display: flex
  align-items: center
  pointer-events: none
  animation: rival-in 0.6s cubic-bezier(0.2, 1.25, 0.4, 1) both
.rival-ring
  position: relative
  z-index: 2
  flex: none
  width: var(--ring)
  height: var(--ring)
  border-radius: 50%
  background: radial-gradient(circle at 50% 40%, #33476a 0%, #1a2436 72%)
  box-shadow: 0 0 0 3px #b47a36, 0 0 0 4.5px #3a2410, 0 4px 10px rgba(0, 0, 0, 0.55)
  overflow: hidden
  // The painted ring sits OVER the portrait, so the face reads framed.
  &::after
    content: ''
    position: absolute
    inset: -8%
    background: var(--rk-ring) center / 100% 100% no-repeat
    -webkit-mask: radial-gradient(circle, transparent 57%, #000 58%)
    mask: radial-gradient(circle, transparent 57%, #000 58%)
.rival-face
  position: absolute
  inset: 6%
  width: 88%
  height: 88%
  object-fit: contain
  object-position: 50% 100%
.rival-plate
  position: relative
  z-index: 1
  margin-left: calc(var(--ring) * -0.28)
  padding: 3px 18px 4px calc(var(--ring) * 0.4)
  min-width: 0
  display: flex
  flex-direction: column
  align-items: flex-start
  line-height: 1.05
  // Rune Forge nameplate; the gradient is the fallback without the art.
  background: linear-gradient(180deg, #2c3c58, #1a2436)
  border: 2px solid #b47a36
  border-radius: 6px
  border-image: var(--rk-nameplate) 30% 14% fill / 8px 16px stretch
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.45)
.rival-name
  font-size: clamp(12px, 4.2cqmin, 19px)
  color: #ffe2a0
  white-space: nowrap
  overflow: hidden
  text-overflow: ellipsis
  max-width: 46cqw
  text-shadow: 0 1.5px 0 #2a1806, 0 0 6px rgba(0, 0, 0, 0.6)
.rival-round
  font-size: clamp(9px, 2.9cqmin, 13px)
  color: #9fe7ff
  letter-spacing: 0.04em
  text-shadow: 0 1px 0 #061420
.rival--boss .rival-ring
  box-shadow: 0 0 0 3px #ff6a3d, 0 0 0 4.5px #3a0c06, 0 0 16px rgba(255, 90, 40, 0.65)
.rival--boss .rival-round
  color: #ffb08a
@keyframes rival-in
  from
    opacity: 0
    transform: translateY(-40%) scale(0.85)
@media (prefers-reduced-motion: reduce)
  .rival
    animation: none
</style>
