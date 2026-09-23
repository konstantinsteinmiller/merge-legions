<script setup lang="ts">
/**
 * A few particles around a target: embers rising off the meteor button, gold
 * coins twinkling up out of the sell zone, snow drifting round a freeze
 * snowflake. Deterministic placement (a hash of the index) so every exposure —
 * and every screenshot — looks the same.
 */
import { computed } from 'vue'
import type { Box } from '@/use/lessons/geometry'

const props = defineProps<{ box: Box; tone: 'ember' | 'coin' | 'snow'; reduced?: boolean }>()

const hash = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

const count = computed(() => (props.tone === 'coin' ? 9 : props.tone === 'ember' ? 11 : 8))
const parts = computed(() => Array.from({ length: count.value }, (_, i) => {
  const a = hash(i + 1)
  const b = hash(i + 17)
  const c = hash(i + 41)
  const size = props.tone === 'coin' ? 7 + 5 * b : props.tone === 'ember' ? 3 + 4 * b : 4 + 4 * b
  return {
    style: {
      left: `${6 + 88 * a}%`,
      top: props.tone === 'snow' ? `${-10 + 40 * c}%` : `${55 + 40 * c}%`,
      width: `${size}px`,
      height: `${size}px`,
      '--dx': `${(b - 0.5) * 30}px`,
      '--dy': props.tone === 'snow' ? `${22 + 26 * a}px` : `${-(34 + 46 * a)}px`,
      animationDelay: `${(i * 0.37) % 2.2}s`,
      animationDuration: `${props.tone === 'coin' ? 2.2 + b : 1.5 + 1.1 * b}s`
    }
  }
}))

const style = computed(() => ({
  left: `${props.box.x}px`,
  top: `${props.box.y}px`,
  width: `${props.box.w}px`,
  height: `${props.box.h}px`
}))
</script>

<template lang="pug">
  div.lsn-sparks(v-if="!reduced" :style="style" :class="`lsn-sparks--${tone}`")
    span.lsn-p(v-for="(p, i) in parts" :key="i" :style="p.style")
</template>

<style scoped lang="sass">
.lsn-sparks
  position: absolute
  pointer-events: none
.lsn-p
  position: absolute
  border-radius: 50%
  opacity: 0
  animation: lsn-rise 2s ease-out infinite
  will-change: translate, opacity

.lsn-sparks--ember .lsn-p
  background: radial-gradient(circle, #fff6c8 0 25%, #ffb347 45%, #ff5a1f 70%, transparent 72%)
  box-shadow: 0 0 6px 2px rgba(255, 110, 30, 0.7)
.lsn-sparks--coin .lsn-p
  background: radial-gradient(circle at 35% 30%, #fffbe0 0 18%, #ffd34d 40%, #d98b00 72%, transparent 74%)
  box-shadow: 0 0 6px 1px rgba(255, 200, 60, 0.75)
  animation-name: lsn-coin
.lsn-sparks--snow .lsn-p
  border-radius: 0
  background: #f2fbff
  clip-path: polygon(50% 0, 58% 42%, 100% 50%, 58% 58%, 50% 100%, 42% 58%, 0 50%, 42% 42%)
  filter: drop-shadow(0 0 3px rgba(170, 225, 255, 0.9))
  animation-name: lsn-snow

@keyframes lsn-rise
  0%
    opacity: 0
    translate: 0 0
    scale: 0.6
  15%
    opacity: 1
  100%
    opacity: 0
    translate: var(--dx) var(--dy)
    scale: 0.2
@keyframes lsn-coin
  0%
    opacity: 0
    translate: 0 0
    scale: 0.5
  20%
    opacity: 1
    scale: 1
  70%
    opacity: 0.9
  100%
    opacity: 0
    translate: var(--dx) var(--dy)
    scale: 0.85
@keyframes lsn-snow
  0%
    opacity: 0
    translate: 0 0
    rotate: 0deg
  25%
    opacity: 1
  100%
    opacity: 0
    translate: var(--dx) var(--dy)
    rotate: 180deg
</style>
