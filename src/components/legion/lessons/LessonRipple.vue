<script setup lang="ts">
/**
 * Concentric rings of light expanding from a button (FIGHT, speed, meteor) —
 * three staggered rings in the button's own shape, growing by a fixed margin
 * rather than a fixed factor, so a wide FIGHT bar and a round speed toggle
 * ripple alike.
 */
import { computed } from 'vue'
import type { Box } from '@/use/lessons/geometry'

const props = defineProps<{ box: Box; color: string; reduced?: boolean }>()

const GROW = 26
const style = computed(() => ({
  left: `${props.box.x}px`,
  top: `${props.box.y}px`,
  width: `${props.box.w}px`,
  height: `${props.box.h}px`,
  '--c': props.color,
  '--r': `${props.box.r ?? 12}px`,
  '--sx': String(1 + (2 * GROW) / Math.max(20, props.box.w)),
  '--sy': String(1 + (2 * GROW) / Math.max(20, props.box.h))
}))
</script>

<template lang="pug">
  div.lsn-ripple(:style="style" :class="{ 'lsn-ripple--reduced': reduced }")
    span.lsn-ripple-ring(v-for="i in (reduced ? 1 : 3)" :key="i" :style="{ animationDelay: `${(i - 1) * 0.8}s` }")
</template>

<style scoped lang="sass">
.lsn-ripple
  position: absolute
  pointer-events: none
.lsn-ripple-ring
  position: absolute
  inset: 0
  border-radius: var(--r)
  border: 2px solid color-mix(in srgb, var(--c) 85%, #fff 15%)
  box-shadow: 0 0 10px 1px color-mix(in srgb, var(--c) 55%, transparent)
  opacity: 0
  animation: lsn-ripple 2.4s cubic-bezier(0.2, 0.6, 0.35, 1) infinite
  will-change: scale, opacity
@keyframes lsn-ripple
  0%
    scale: 1
    opacity: 0
  12%
    opacity: 0.85
  100%
    scale: var(--sx) var(--sy)
    opacity: 0
.lsn-ripple--reduced .lsn-ripple-ring
  animation: none
  opacity: 0.7
  inset: -6px
</style>
