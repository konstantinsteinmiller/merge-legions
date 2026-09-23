<script setup lang="ts">
/**
 * The radial sparkle burst that crowns a `.reveal-pop` entrance: a flash ring
 * and twelve four-point stars flung outward, timed to the pop's overshoot
 * (the element's own scale 0 → 1.15 → 1 is CSS on the element itself).
 */
import { computed } from 'vue'
import type { Box } from '@/use/lessons/geometry'

const props = defineProps<{ box: Box; color?: string }>()

const size = computed(() => Math.max(36, Math.min(140, Math.max(props.box.w, props.box.h))))
const style = computed(() => ({
  left: `${props.box.x + props.box.w / 2}px`,
  top: `${props.box.y + props.box.h / 2}px`,
  '--c': props.color ?? '#ffd166',
  '--R': `${size.value * 1.15 + 14}px`,
  '--s': `${size.value}px`
}))
const rays = Array.from({ length: 12 }, (_, i) => ({
  rot: `${i * 30 + (i % 2 ? 9 : 0)}deg`,
  far: i % 2 ? 0.72 : 1,
  delay: `${0.28 + (i % 3) * 0.03}s`,
  small: i % 2 === 1
}))
</script>

<template lang="pug">
  div.lsn-burst(:style="style" aria-hidden="true")
    div.lsn-burst-flash
    div.lsn-burst-ring
    div.lsn-burst-ray(
      v-for="(r, i) in rays" :key="i"
      :style="{ rotate: r.rot, '--far': r.far, animationDelay: r.delay }"
    )
      span.lsn-burst-star(:class="{ small: r.small }" :style="{ animationDelay: r.delay }")
</template>

<style scoped lang="sass">
.lsn-burst
  position: absolute
  width: 0
  height: 0
  pointer-events: none
.lsn-burst-flash
  position: absolute
  left: calc(var(--s) * -0.6)
  top: calc(var(--s) * -0.6)
  width: calc(var(--s) * 1.2)
  height: calc(var(--s) * 1.2)
  border-radius: 50%
  background: radial-gradient(closest-side, rgba(255, 255, 255, 0.95), color-mix(in srgb, var(--c) 70%, transparent) 45%, transparent)
  opacity: 0
  animation: lsn-burst-flash 0.7s ease-out 0.24s both
.lsn-burst-ring
  position: absolute
  left: calc(var(--s) * -0.5)
  top: calc(var(--s) * -0.5)
  width: var(--s)
  height: var(--s)
  border-radius: 50%
  border: 2px solid var(--c)
  box-shadow: 0 0 10px 2px color-mix(in srgb, var(--c) 70%, transparent)
  opacity: 0
  animation: lsn-burst-ring 0.8s cubic-bezier(0.2, 0.7, 0.3, 1) 0.26s both
.lsn-burst-ray
  position: absolute
  left: 0
  top: 0
  width: 0
  height: 0
.lsn-burst-star
  position: absolute
  left: -7px
  top: -7px
  width: 14px
  height: 14px
  background: radial-gradient(circle, #fff 0 30%, var(--c) 60%)
  clip-path: polygon(50% 0, 62% 38%, 100% 50%, 62% 62%, 50% 100%, 38% 62%, 0 50%, 38% 38%)
  filter: drop-shadow(0 0 3px var(--c))
  opacity: 0
  animation: lsn-burst-fly 0.85s cubic-bezier(0.15, 0.75, 0.3, 1) both
  &.small
    scale: 0.6

@keyframes lsn-burst-flash
  0%
    opacity: 0
    scale: 0.3
  25%
    opacity: 0.9
  100%
    opacity: 0
    scale: 1.3
@keyframes lsn-burst-ring
  0%
    opacity: 0.95
    scale: 0.3
  100%
    opacity: 0
    scale: 1.7
@keyframes lsn-burst-fly
  0%
    opacity: 0
    translate: 0 0
  15%
    opacity: 1
  70%
    opacity: 1
  100%
    opacity: 0
    translate: 0 calc(var(--R) * var(--far) * -1)
</style>
