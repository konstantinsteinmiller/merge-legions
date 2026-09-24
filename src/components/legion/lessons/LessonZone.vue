<script setup lang="ts">
/**
 * The shop area turning into a coin zone (the sell lesson): a warm gold floor,
 * a marching dashed rim and a large faint coin breathing in the middle — the
 * place a unit can be dropped for gold, shown without a word. The coin is the
 * game's own painted coin (it ships); the CSS disc stands in on a build
 * without it.
 */
import { computed } from 'vue'
import type { Box } from '@/use/lessons/geometry'
import { shippedSrc } from '@/use/useArtOverrides'
import { SHIPPED_ICON } from '@/game/legionArtKeys'

const props = defineProps<{ box: Box; reduced?: boolean }>()

const r = computed(() => Math.min(props.box.r ?? 16, 22))
const style = computed(() => ({
  left: `${props.box.x}px`,
  top: `${props.box.y}px`,
  width: `${props.box.w}px`,
  height: `${props.box.h}px`,
  borderRadius: `${r.value}px`
}))
const coin = computed(() => Math.max(34, Math.min(86, Math.min(props.box.w, props.box.h) * 0.62)))
const coinArt = shippedSrc(SHIPPED_ICON.coin)
</script>

<template lang="pug">
  div.lsn-zone(:style="style" :class="{ 'lsn-zone--reduced': reduced }")
    div.lsn-zone-floor
    svg.lsn-zone-rim(:viewBox="`0 0 ${box.w} ${box.h}`" preserveAspectRatio="none")
      rect(x="2" y="2" :width="Math.max(0, box.w - 4)" :height="Math.max(0, box.h - 4)" :rx="r" :ry="r" fill="none" stroke="#ffd34d" stroke-width="2.5" stroke-dasharray="12 9" stroke-linecap="round")
    div.lsn-zone-coin(:style="{ width: coin + 'px', height: coin + 'px' }")
      img.lsn-zone-coin-art(v-if="coinArt" :src="coinArt" alt="" draggable="false")
      div.lsn-zone-coin-face(v-else)
</template>

<style scoped lang="sass">
.lsn-zone
  position: absolute
  pointer-events: none
  overflow: hidden
  animation: lsn-zone-in 0.45s ease-out both
.lsn-zone-floor
  position: absolute
  inset: 0
  background: radial-gradient(ellipse at 50% 60%, rgba(255, 200, 60, 0.3), rgba(255, 170, 30, 0.1) 60%, rgba(255, 170, 30, 0.04))
  box-shadow: inset 0 0 26px 4px rgba(255, 196, 64, 0.35)
  animation: lsn-zone-breathe 1.6s ease-in-out infinite
.lsn-zone-rim
  position: absolute
  inset: 0
  width: 100%
  height: 100%
  filter: drop-shadow(0 0 4px rgba(255, 200, 60, 0.9))
  rect
    animation: lsn-zone-march 0.9s linear infinite
.lsn-zone-coin
  position: absolute
  left: 50%
  top: 50%
  translate: -50% -50%
  animation: lsn-zone-coin 1.6s ease-in-out infinite
.lsn-zone-coin-face
  width: 100%
  height: 100%
  border-radius: 50%
  opacity: 0.55
  background: radial-gradient(circle at 36% 30%, #fffbe0 0 10%, #ffd34d 28%, #e39a00 62%, #9a5a00 74%, transparent 76%)
  box-shadow: 0 0 22px 6px rgba(255, 196, 64, 0.45)
  // The embossed inner ring.
  -webkit-mask: radial-gradient(circle, #000 0 52%, transparent 53% 60%, #000 61%)
  mask: radial-gradient(circle, #000 0 52%, transparent 53% 60%, #000 61%)
// The painted coin: as faint as the CSS disc was, with the same warm glow
// (a static filter).
.lsn-zone-coin-art
  display: block
  width: 100%
  height: 100%
  object-fit: contain
  opacity: 0.55
  filter: drop-shadow(0 0 10px rgba(255, 196, 64, 0.6))
  -webkit-user-drag: none

.lsn-zone--reduced
  .lsn-zone-floor, .lsn-zone-rim rect, .lsn-zone-coin
    animation: none

@keyframes lsn-zone-in
  from
    opacity: 0
@keyframes lsn-zone-breathe
  0%, 100%
    opacity: 0.7
  50%
    opacity: 1
@keyframes lsn-zone-march
  to
    stroke-dashoffset: -21
@keyframes lsn-zone-coin
  0%, 100%
    scale: 0.94
  50%
    scale: 1.06
</style>
