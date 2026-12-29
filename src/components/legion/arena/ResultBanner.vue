<script setup lang="ts">
/**
 * The fight's verdict — icon-led, one short word. VICTORY: a crown bursting
 * out of turning gold rays. DEFEAT: a shield cracking apart. DRAW: two
 * crossed blades. (The confetti / embers come from the arena's particles.)
 * Each draws its painting once it lands (`legion-result-emblems`); the cracked
 * shield's painting is split down its middle and its halves fall apart exactly
 * as the SVG's do.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BattleOutcome } from '@/game/legion/types'
import { artSrc } from '@/use/useArtOverrides'

const props = defineProps<{ outcome: BattleOutcome }>()
const { t } = useI18n()
const art = computed(() => artSrc(props.outcome === 'win' ? 'icon-crown' : props.outcome === 'loss' ? 'icon-shield-cracked' : 'icon-crossed-swords'))
const WORD: Record<BattleOutcome, string> = { win: 'legionArena.victory', loss: 'legionArena.defeat', draw: 'legionArena.draw' }
</script>

<template lang="pug">
  div.rb(:class="'rb-' + outcome" role="status" aria-live="assertive")
    div.rb-rays(v-if="outcome === 'win'")
    div.rb-icon
      //- Painted: the crown / the split shield / the blades.
      img.rb-art.rb-art--crown(v-if="art && outcome === 'win'" :src="art" alt="" draggable="false")
      div.rb-art.rb-art--split(v-else-if="art && outcome === 'loss'")
        img.rb-half-l(:src="art" alt="" draggable="false")
        img.rb-half-r(:src="art" alt="" draggable="false")
      img.rb-art(v-else-if="art" :src="art" alt="" draggable="false")
      //- Crown
      svg(v-else-if="outcome === 'win'" viewBox="0 0 64 48" aria-hidden="true")
        defs
          linearGradient#rb-gold(x1="0" y1="0" x2="0" y2="1")
            stop(offset="0" stop-color="#fff6b0")
            stop(offset="0.45" stop-color="#ffd23c")
            stop(offset="1" stop-color="#d88a00")
        path(d="M6 40 L2 12 L18 24 L32 4 L46 24 L62 12 L58 40 Z" fill="url(#rb-gold)" stroke="#5a3200" stroke-width="2.5" stroke-linejoin="round")
        rect(x="6" y="38" width="52" height="7" rx="2.5" fill="url(#rb-gold)" stroke="#5a3200" stroke-width="2.5")
        circle(cx="32" cy="27" r="4.5" fill="#ff3b5c" stroke="#5a0010" stroke-width="1.5")
        circle(cx="17" cy="31" r="3" fill="#3fd8c0" stroke="#08403a" stroke-width="1.2")
        circle(cx="47" cy="31" r="3" fill="#3fd8c0" stroke="#08403a" stroke-width="1.2")
        circle(cx="2" cy="12" r="3" fill="#fff6b0" stroke="#5a3200" stroke-width="1.5")
        circle(cx="32" cy="4" r="3.4" fill="#fff6b0" stroke="#5a3200" stroke-width="1.5")
        circle(cx="62" cy="12" r="3" fill="#fff6b0" stroke="#5a3200" stroke-width="1.5")
      //- Cracked shield
      svg(v-else-if="outcome === 'loss'" viewBox="0 0 48 56" aria-hidden="true")
        g.rb-half-l
          path(d="M24 3 L6 9 V26 C6 38 14 47 24 53 L22 40 L27 30 L21 20 L25 11 Z" fill="#6a1a22" stroke="#1a0206" stroke-width="2.5" stroke-linejoin="round")
          path(d="M24 8 L10 13 V26 C10 35 15 42 22 47" fill="none" stroke="#b8414e" stroke-width="2" stroke-linecap="round")
        g.rb-half-r
          path(d="M24 3 L42 9 V26 C42 38 34 47 24 53 L22 40 L27 30 L21 20 L25 11 Z" fill="#541019" stroke="#1a0206" stroke-width="2.5" stroke-linejoin="round")
      //- Crossed blades
      svg(v-else viewBox="0 0 56 56" aria-hidden="true")
        g(stroke="#10182a" stroke-width="2.5" stroke-linejoin="round")
          path(d="M8 6 L30 30 L26 34 L4 10 V6 Z" fill="#dce8f5")
          path(d="M48 6 L26 30 L30 34 L52 10 V6 Z" fill="#b8c8dc")
          path(d="M24 32 L32 40 M18 38 L26 46" stroke="#8a6a3a" stroke-width="5" stroke-linecap="round")
          path(d="M32 32 L24 40 M38 38 L30 46" stroke="#8a6a3a" stroke-width="5" stroke-linecap="round")
    span.rb-word.game-text {{ t(WORD[outcome]) }}
</template>

<style scoped lang="sass">
.rb
  position: absolute
  left: 50%
  top: 44%
  transform: translate(-50%, -50%)
  display: flex
  flex-direction: column
  align-items: center
  pointer-events: none
  z-index: 1
.rb-icon
  width: clamp(48px, 20cqmin, 120px)
  svg
    width: 100%
    height: auto
    overflow: visible
    display: block
.rb-art
  display: block
  width: 100%
  aspect-ratio: 1
  object-fit: contain
  -webkit-user-drag: none
// The painted crown fills its square's lower 80 % (kit 27, 512 px): a centred 4:3 crop cut its band off. A 6:5
// box cropped from the top keeps it whole; the negative margin grows that box upward from the SVG's 4:3, so the
// word below does not move.
.rb-art--crown
  aspect-ratio: 6 / 5
  object-fit: cover
  object-position: 50% 100%
  margin-top: -8.33%
.rb-art--split
  position: relative
  img
    position: absolute
    inset: 0
    width: 100%
    height: 100%
    object-fit: contain
    -webkit-user-drag: none
  img.rb-half-l
    clip-path: inset(0 50% 0 0)
  img.rb-half-r
    clip-path: inset(0 0 0 50%)
.rb-word
  margin-top: clamp(2px, 1cqmin, 8px)
  font-weight: 900
  font-size: clamp(22px, 10cqmin, 60px)
  line-height: 1
  letter-spacing: 0.02em
  white-space: nowrap

// ── Victory ──
.rb-win .rb-icon
  animation: rb-crown 0.6s cubic-bezier(0.2, 1.6, 0.4, 1) both
  filter: drop-shadow(0 0 10px rgba(255, 210, 60, 0.9))
.rb-win .rb-word
  color: #ffe36a
  text-shadow: 2px 2px 0 #5a3200, -1px -1px 0 #5a3200, 0 0 18px rgba(255, 200, 40, 0.9)
  animation: rb-word 0.5s 0.15s cubic-bezier(0.2, 1.5, 0.4, 1) both
.rb-rays
  position: absolute
  left: 50%
  top: 32%
  width: clamp(160px, 70cqmin, 420px)
  aspect-ratio: 1
  // the `translate` property, not a transform: that one sits inside the spin (`rotate`), and the rays circled the crown
  translate: -50% -50%
  border-radius: 50%
  background: repeating-conic-gradient(from 0deg, rgba(255, 220, 90, 0.5) 0deg 9deg, rgba(255, 220, 90, 0) 9deg 22.5deg)
  mask-image: radial-gradient(circle, #000 0%, rgba(0, 0, 0, 0.6) 35%, transparent 68%)
  -webkit-mask-image: radial-gradient(circle, #000 0%, rgba(0, 0, 0, 0.6) 35%, transparent 68%)
  animation: rb-rays-in 0.5s ease-out both, rb-rays-spin 9s linear infinite
  z-index: -1

// ── Defeat ──
.rb-loss .rb-icon
  animation: rb-drop 0.55s cubic-bezier(0.3, 1.3, 0.5, 1) both
  filter: drop-shadow(0 0 8px rgba(255, 40, 60, 0.6))
.rb-half-l, .rb-half-r
  transform-box: fill-box
  transform-origin: 50% 100%
.rb-half-l
  animation: rb-crack-l 0.5s 0.35s ease-out both
.rb-half-r
  animation: rb-crack-r 0.5s 0.35s ease-out both
.rb-loss .rb-word
  color: #ff8a8a
  text-shadow: 2px 2px 0 #2a0005, -1px -1px 0 #2a0005, 0 0 14px rgba(255, 30, 60, 0.7)
  animation: rb-word 0.45s 0.1s ease-out both

// ── Draw ──
.rb-draw .rb-icon
  animation: rb-crown 0.5s cubic-bezier(0.2, 1.4, 0.4, 1) both
  filter: drop-shadow(0 0 8px rgba(160, 200, 255, 0.7))
.rb-draw .rb-word
  color: #d8e6ff
  text-shadow: 2px 2px 0 #0a1428, -1px -1px 0 #0a1428, 0 0 14px rgba(140, 180, 255, 0.7)
  animation: rb-word 0.45s 0.1s ease-out both

@keyframes rb-crown
  0%
    transform: translateY(-60%) scale(0.2) rotate(-20deg)
    opacity: 0
  60%
    transform: translateY(4%) scale(1.15) rotate(4deg)
    opacity: 1
  100%
    transform: translateY(0) scale(1) rotate(0deg)
@keyframes rb-word
  0%
    transform: scale(0.4)
    opacity: 0
  100%
    transform: scale(1)
    opacity: 1
@keyframes rb-drop
  0%
    transform: translateY(-40%)
    opacity: 0
  100%
    transform: translateY(0)
    opacity: 1
@keyframes rb-crack-l
  to
    transform: translate(-6%, 4%) rotate(-7deg)
@keyframes rb-crack-r
  to
    transform: translate(6%, 3%) rotate(6deg)
@keyframes rb-rays-in
  from
    opacity: 0
    scale: 0.4
  to
    opacity: 1
    scale: 1
@keyframes rb-rays-spin
  to
    rotate: 360deg

@media (prefers-reduced-motion: reduce)
  .rb-icon, .rb-word, .rb-rays, .rb-half-l, .rb-half-r
    animation-duration: 0.01s
    animation-iteration-count: 1
</style>
