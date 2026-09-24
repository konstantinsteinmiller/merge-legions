<script setup lang="ts">
/**
 * A soft ring of light around a lesson target — bloom, a crisp rim, and a
 * comet of light running round the rim. Drawn in the lesson layer ABOVE the
 * element but hollow (outer shadows + a masked ring), so the element itself is
 * never covered. It breathes with the SAME keyframes as the element's
 * `data-lesson-beckon`, started in the same frame, so the two move as one.
 */
import { computed } from 'vue'
import type { Box } from '@/use/lessons/geometry'
import type { BeckonMode } from '@/use/lessons/plan'

const props = defineProps<{
  box: Box
  color: string
  mode?: BeckonMode
  /** A second, wider bloom (the 4-trait anticipation: "this one is bigger"). */
  strong?: boolean
  reduced?: boolean
}>()

// Twins usually sit side by side: a tighter ring keeps the two halos apart.
const pad = computed(() => (props.mode === 'twin' ? 3 : Math.max(4, Math.min(10, Math.min(props.box.w, props.box.h) * 0.08))))
const style = computed(() => {
  const p = pad.value
  // A wide, square-cornered row (hearts, win pips) glows as a pill, not a box.
  const own = props.box.r ?? 12
  const r = (own < 4 && props.box.w / Math.max(1, props.box.h) > 2.2 ? props.box.h / 2 : own) + p
  return {
    left: `${props.box.x - p}px`,
    top: `${props.box.y - p}px`,
    width: `${props.box.w + p * 2}px`,
    height: `${props.box.h + p * 2}px`,
    '--c': props.color,
    // A drop target glows as an elliptical landing pad, whatever its hit box.
    '--r': props.mode === 'slot' ? '50%' : `${Math.min(r, (Math.min(props.box.w, props.box.h) + p * 2) / 2)}px`
  }
})
</script>

<template lang="pug">
  div.lsn-halo(:style="style" :class="[`lsn-halo--${mode ?? 'breathe'}`, { 'lsn-halo--reduced': reduced, 'lsn-halo--strong': strong }]")
    div.lsn-halo-outer(v-if="strong")
    div.lsn-halo-bloom
    div.lsn-halo-rim
    div.lsn-halo-comet
      div.lsn-halo-comet-spin
    div.lsn-halo-pad(v-if="mode === 'slot'")
</template>

<style scoped lang="sass">
.lsn-halo
  position: absolute
  pointer-events: none
  border-radius: var(--r)
  // Same breath as the element (global keyframes, legion-lessons.sass).
  animation: lsn-beckon 6.4s ease-in-out infinite
.lsn-halo--twin
  animation: lsn-twin 1.6s ease-in-out infinite
.lsn-halo--slot
  animation: lsn-slot 1.6s ease-in-out infinite
.lsn-halo--wiggle
  animation: lsn-wiggle 6.4s ease-in-out infinite
.lsn-halo--still
  animation: none

.lsn-halo-bloom, .lsn-halo-rim, .lsn-halo-comet, .lsn-halo-pad
  position: absolute
  inset: 0
  border-radius: inherit

// Wide soft light outside the element, pulsing.
.lsn-halo-bloom
  box-shadow: 0 0 18px 5px color-mix(in srgb, var(--c) 55%, transparent), 0 0 42px 12px color-mix(in srgb, var(--c) 22%, transparent)
  animation: lsn-halo-glow 1.6s ease-in-out infinite

// Strong: a second, wider ring of light breathing out of phase — "bigger".
.lsn-halo-outer
  position: absolute
  inset: -7px
  border-radius: calc(var(--r) + 7px)
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--c) 70%, #fff 30%), 0 0 26px 10px color-mix(in srgb, var(--c) 45%, transparent)
  animation: lsn-halo-outer 1.6s ease-in-out infinite
.lsn-halo--strong .lsn-halo-bloom
  box-shadow: 0 0 22px 8px color-mix(in srgb, var(--c) 70%, transparent), 0 0 56px 18px color-mix(in srgb, var(--c) 30%, transparent)
@keyframes lsn-halo-outer
  0%, 100%
    opacity: 0.35
    scale: 1
  50%
    opacity: 1
    scale: 1.12

// A crisp rim, and a whisper of light just inside the edge.
.lsn-halo-rim
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--c) 80%, #fff 20%), inset 0 0 10px 1px color-mix(in srgb, var(--c) 35%, transparent)
  opacity: 0.9

// A comet of light that runs round the rim — a conic gradient spun inside a
// ring-shaped mask (content-box XOR border-box).
.lsn-halo-comet
  padding: 2.5px
  overflow: hidden
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)
  -webkit-mask-composite: xor
  mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)
.lsn-halo-comet-spin
  position: absolute
  left: 50%
  top: 50%
  width: 300%
  aspect-ratio: 1
  translate: -50% -50%
  background: conic-gradient(from 0deg, transparent 0 62%, color-mix(in srgb, var(--c) 70%, transparent) 80%, #fff 88%, transparent 92% 100%)
  animation: lsn-halo-spin 2.4s linear infinite

// Drop targets get a faint "land here" floor.
.lsn-halo-pad
  inset: 6px
  background: radial-gradient(closest-side, color-mix(in srgb, var(--c) 30%, transparent), transparent)
  animation: lsn-halo-glow 1.6s ease-in-out infinite

.lsn-halo--reduced
  animation: none
  .lsn-halo-bloom, .lsn-halo-pad, .lsn-halo-outer
    animation: none
  .lsn-halo-comet
    display: none

@keyframes lsn-halo-glow
  0%, 100%
    opacity: 0.55
  50%
    opacity: 1

@keyframes lsn-halo-spin
  to
    rotate: 360deg
</style>
