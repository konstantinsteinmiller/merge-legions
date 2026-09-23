<script setup lang="ts">
/**
 * A diagonal sweep of light across a target — gold on a relic card ("this is
 * precious"), cold blue on a freeze snowflake ("this keeps"). Clipped to the
 * target's own shape and screened, so it reads as a reflection on the thing
 * rather than an overlay on top of it.
 */
import { computed } from 'vue'
import type { Box } from '@/use/lessons/geometry'

const props = defineProps<{ box: Box; tone: 'gold' | 'ice'; reduced?: boolean }>()

const style = computed(() => ({
  left: `${props.box.x}px`,
  top: `${props.box.y}px`,
  width: `${props.box.w}px`,
  height: `${props.box.h}px`,
  borderRadius: `${props.box.r ?? 10}px`
}))
</script>

<template lang="pug">
  div.lsn-glint(v-if="!reduced" :style="style" :class="`lsn-glint--${tone}`")
    div.lsn-glint-bar
    span.lsn-glint-star(v-for="i in 3" :key="i" :class="`s${i}`")
</template>

<style scoped lang="sass">
.lsn-glint
  position: absolute
  overflow: hidden
  pointer-events: none
  mix-blend-mode: screen
.lsn-glint-bar
  position: absolute
  top: -20%
  bottom: -20%
  left: 0
  width: 55%
  background: linear-gradient(100deg, transparent 20%, var(--g1) 44%, var(--g2) 50%, var(--g1) 56%, transparent 80%)
  translate: -140% 0
  rotate: 8deg
  animation: lsn-glint-sweep 2.6s cubic-bezier(0.55, 0.05, 0.3, 1) infinite
.lsn-glint--gold
  --g1: rgba(255, 214, 120, 0.55)
  --g2: rgba(255, 250, 225, 0.95)
.lsn-glint--ice
  --g1: rgba(150, 220, 255, 0.55)
  --g2: rgba(240, 252, 255, 0.95)

// Tiny four-point stars that twinkle as the sweep passes.
.lsn-glint-star
  position: absolute
  width: 10px
  height: 10px
  background: var(--g2)
  clip-path: polygon(50% 0, 60% 40%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0 50%, 40% 40%)
  opacity: 0
  animation: lsn-glint-twinkle 2.6s ease-in-out infinite
  &.s1
    left: 18%
    top: 22%
    animation-delay: 0.55s
  &.s2
    left: 70%
    top: 38%
    animation-delay: 0.85s
    scale: 0.7
  &.s3
    left: 42%
    top: 72%
    animation-delay: 1.05s
    scale: 0.85

@keyframes lsn-glint-sweep
  0%
    translate: -140% 0
  55%, 100%
    translate: 240% 0
@keyframes lsn-glint-twinkle
  0%, 100%
    opacity: 0
    rotate: 0deg
  12%
    opacity: 1
    rotate: 45deg
  26%
    opacity: 0
    rotate: 90deg
</style>
