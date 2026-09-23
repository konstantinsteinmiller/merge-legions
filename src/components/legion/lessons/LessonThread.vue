<script setup lang="ts">
/**
 * A shimmering thread of family-coloured light through several points — the
 * trait lesson ties the family's units in the line together and runs on to the
 * trait chip they switched on. Draws itself on, then a bright pulse keeps
 * travelling along it.
 */
import { computed } from 'vue'
import { threadPath, type Pt } from '@/use/lessons/geometry'

const props = defineProps<{ points: Pt[]; color: string; view: { w: number; h: number }; reduced?: boolean }>()

const d = computed(() => threadPath(props.points, 22))
</script>

<template lang="pug">
  svg.lsn-thread(
    v-if="points.length >= 2"
    :width="view.w" :height="view.h" :viewBox="`0 0 ${view.w} ${view.h}`"
    :class="{ 'lsn-thread--reduced': reduced }" :style="{ '--c': color }" aria-hidden="true"
  )
    path.haze(:d="d" pathLength="1")
    path.core(:d="d" pathLength="1")
    path.pulse(:d="d" pathLength="1")
    circle.node(v-for="(p, i) in points" :key="i" :cx="p.x" :cy="p.y" r="5" :style="{ animationDelay: `${0.25 + i * 0.15}s` }")
</template>

<style scoped lang="sass">
.lsn-thread
  position: absolute
  inset: 0
  overflow: visible
  pointer-events: none
path
  fill: none
  stroke-linecap: round
.haze
  stroke: var(--c)
  stroke-width: 12
  opacity: 0.16
  stroke-dasharray: 1 2
  animation: lsn-thread-draw 0.8s ease-out both
.core
  stroke: color-mix(in srgb, var(--c) 75%, #fff 25%)
  stroke-width: 2.4
  opacity: 0.9
  stroke-dasharray: 1 2
  animation: lsn-thread-draw 0.8s ease-out both
.pulse
  stroke: #fff
  stroke-width: 3.6
  stroke-dasharray: 0.12 2
  opacity: 0.9
  filter: drop-shadow(0 0 4px var(--c))
  animation: lsn-thread-pulse 1.9s linear 0.8s infinite
  stroke-dashoffset: 0.12
.node
  fill: #fff
  stroke: var(--c)
  stroke-width: 3
  opacity: 0
  animation: lsn-thread-node 1.6s ease-in-out infinite
  transform-box: fill-box
  transform-origin: center

.lsn-thread--reduced
  .haze, .core
    animation: none
    stroke-dashoffset: 0
  .pulse
    display: none
  .node
    animation: none
    opacity: 0.8

@keyframes lsn-thread-draw
  from
    stroke-dashoffset: 1
  to
    stroke-dashoffset: 0
@keyframes lsn-thread-pulse
  from
    stroke-dashoffset: 0.12
  to
    stroke-dashoffset: -1
@keyframes lsn-thread-node
  0%, 100%
    opacity: 0.55
    scale: 0.8
  50%
    opacity: 1
    scale: 1.25
</style>
