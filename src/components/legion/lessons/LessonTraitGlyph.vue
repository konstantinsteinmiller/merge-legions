<script setup lang="ts">
/**
 * A trait switched on: its EFFECT glyph (flame, snowflake, shield, crit star,
 * vortex, bolt, droplet + plus, leaf — `TraitEffectGlyph`) rises big out of
 * the trait chip, holds on a disc of the family's light while rays turn behind
 * it, then shrinks back INTO the chip with a flash — "this chip does THIS".
 *
 * The chips ride the arena's top edge, so the glyph opens below the chip,
 * kept inside the viewport. One pass (≈2.6 s), then the chip keeps breathing
 * (its beckon) until the lesson retires. Transform / opacity only.
 */
import { computed } from 'vue'
import type { Box } from '@/use/lessons/geometry'
import type { FamilyId } from '@/game/legion/types'
import { FAMILIES } from '@/game/legion/families'
import TraitEffectGlyph from '@/components/legion/TraitEffectGlyph.vue'

const props = defineProps<{
  family: FamilyId
  level: 2 | 4 | 5
  chip: Box
  view: { w: number; h: number }
  reduced?: boolean
}>()

const color = computed(() => FAMILIES[props.family]?.color ?? '#ffd23a')
const size = computed(() => {
  const base = Math.max(64, Math.min(124, Math.min(props.view.w, props.view.h) * 0.2))
  return props.level === 4 ? base * 1.15 : base
})
const style = computed(() => {
  const c = { x: props.chip.x + props.chip.w / 2, y: props.chip.y + props.chip.h / 2 }
  const s = size.value
  const margin = 8 + s * 0.62
  // Open below the chip (the chips sit on the arena's top edge), on screen.
  const x = Math.max(margin, Math.min(props.view.w - margin, c.x + s * 0.2))
  const y = Math.max(margin, Math.min(props.view.h - margin, c.y + props.chip.h * 0.6 + s * 0.72))
  return {
    left: `${x}px`,
    top: `${y}px`,
    '--s': `${s}px`,
    '--c': color.value,
    // Where the chip is, relative to the glyph's centre (the settle flies there).
    '--dx': `${c.x - x}px`,
    '--dy': `${c.y - y}px`,
    '--chip-s': `${Math.max(0.12, Math.min(0.5, props.chip.w / s))}`
  }
})
const rays = Array.from({ length: 10 }, (_, i) => i * 36)
</script>

<template lang="pug">
  div.ltg(:style="style" :class="[`ltg--lv${level}`, { 'ltg--reduced': reduced }]" aria-hidden="true")
    div.ltg-fly
      div.ltg-rays
        span(v-for="r in rays" :key="r" :style="{ rotate: r + 'deg' }")
      div.ltg-disc
      div.ltg-ring
      div.ltg-glyph
        TraitEffectGlyph(:family="family")
    div.ltg-chipflash
</template>

<style scoped lang="sass">
.ltg
  position: absolute
  width: 0
  height: 0
  pointer-events: none

// The whole piece rises out of the chip, holds, and settles back into it.
.ltg-fly
  position: absolute
  left: 0
  top: 0
  animation: ltg-fly 2.6s cubic-bezier(0.3, 1.2, 0.4, 1) both

.ltg-disc, .ltg-ring, .ltg-rays, .ltg-glyph
  position: absolute
  left: calc(var(--s) * -0.5)
  top: calc(var(--s) * -0.5)
  width: var(--s)
  height: var(--s)
  border-radius: 50%

.ltg-disc
  background: radial-gradient(circle, rgba(255, 255, 255, 0.92) 0%, color-mix(in srgb, var(--c) 75%, #fff 25%) 30%, color-mix(in srgb, var(--c) 45%, transparent) 55%, transparent 72%)
  scale: 1.5
  opacity: 0.85
  animation: ltg-disc 1.6s ease-in-out 0.35s infinite

.ltg-ring
  box-shadow: 0 0 0 3px #fff, 0 0 0 6px var(--c), 0 0 18px 6px color-mix(in srgb, var(--c) 60%, transparent)
  scale: 0.92
  opacity: 0
  animation: ltg-ring 0.7s ease-out 0.3s both

.ltg-rays
  animation: ltg-spin 7s linear infinite
  span
    position: absolute
    left: 50%
    top: 50%
    width: 12%
    height: 95%
    translate: -50% -100%
    transform-origin: 50% 100%
    background: linear-gradient(0deg, color-mix(in srgb, var(--c) 70%, #fff) 0%, transparent 100%)
    clip-path: polygon(50% 100%, 0 0, 100% 0)
    opacity: 0.55

.ltg-glyph
  inset: auto
  left: calc(var(--s) * -0.36)
  top: calc(var(--s) * -0.36)
  width: calc(var(--s) * 0.72)
  height: calc(var(--s) * 0.72)
  border-radius: 0
  animation: ltg-beat 1.6s ease-in-out 0.45s infinite
  filter: drop-shadow(0 0 6px rgba(255, 255, 255, 0.9))

.ltg--lv4 .ltg-rays span
  opacity: 0.85
.ltg--lv4 .ltg-ring
  box-shadow: 0 0 0 3px #fff, 0 0 0 7px var(--c), 0 0 26px 10px color-mix(in srgb, var(--c) 70%, transparent)

// The chip flashes as the glyph settles back into it.
.ltg-chipflash
  position: absolute
  left: calc(var(--dx) - var(--s) * 0.35)
  top: calc(var(--dy) - var(--s) * 0.35)
  width: calc(var(--s) * 0.7)
  height: calc(var(--s) * 0.7)
  border-radius: 50%
  background: radial-gradient(circle, #fff 0%, var(--c) 35%, transparent 70%)
  opacity: 0
  animation: ltg-flash 0.6s ease-out 2.2s both

@keyframes ltg-fly
  0%
    translate: var(--dx) var(--dy)
    scale: var(--chip-s)
    opacity: 0
  8%
    opacity: 1
  22%
    translate: 0 0
    scale: 1.12
  30%
    scale: 1
  78%
    translate: 0 0
    scale: 1
    opacity: 1
  100%
    translate: var(--dx) var(--dy)
    scale: var(--chip-s)
    opacity: 0
@keyframes ltg-disc
  0%, 100%
    opacity: 0.7
    scale: 1.4
  50%
    opacity: 1
    scale: 1.6
@keyframes ltg-ring
  0%
    opacity: 1
    scale: 0.6
  100%
    opacity: 0
    scale: 1.8
@keyframes ltg-spin
  to
    rotate: 360deg
@keyframes ltg-beat
  0%, 100%
    scale: 1
  50%
    scale: 1.1
@keyframes ltg-flash
  0%
    opacity: 0
    scale: 0.4
  30%
    opacity: 1
  100%
    opacity: 0
    scale: 1.6

.ltg--reduced
  .ltg-fly
    animation: ltg-fade 2.6s linear both
  .ltg-rays, .ltg-disc, .ltg-glyph, .ltg-ring, .ltg-chipflash
    animation: none
  .ltg-ring, .ltg-chipflash
    display: none
@keyframes ltg-fade
  0%, 100%
    opacity: 0
  12%, 85%
    opacity: 1
</style>
