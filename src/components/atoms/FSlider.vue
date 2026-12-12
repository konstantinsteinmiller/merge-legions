<script setup lang="ts">
import { computed } from 'vue'
import { runeKitSrc } from '@/use/useRuneKit'
import useSounds from '@/use/useSound'

interface Props {
  modelValue: number
  min?: number
  max?: number
  step?: number
  label?: string
  colorFrom?: string
  colorTo?: string
  trackColor?: string
}

const props = withDefaults(defineProps<Props>(), {
  modelValue: 50,
  min: 0,
  max: 100,
  step: 1,
  colorFrom: '#ffe27a', // the amber gem
  colorTo: '#f5a524',
  trackColor: '#141d2c'
})

const emit = defineEmits(['update:modelValue'])

const progress = computed(() => {
  return ((props.modelValue - props.min) / (props.max - props.min)) * 100
})

const knobArt = runeKitSrc('knob')
const { playSound } = useSounds()
let lastTick = 0
const updateValue = (event: Event) => {
  const target = event.target as HTMLInputElement
  emit('update:modelValue', Number(target.value))
  // A soft tick on drag, its pitch following the value (at most every 70 ms).
  const now = performance.now()
  if (now - lastTick > 70) {
    lastTick = now
    playSound('ui-tap', 0.02, 0.8 + 0.5 * (progress.value / 100))
  }
}
</script>

<template lang="pug">
  div.f-slider
    div.f-slider__label(v-if="label") {{ label }}

    div.f-slider__rail
      //- The painted well (or the drawn groove) and the amber gem fill
      div.f-slider__well
        div.f-slider__fill(:style="{ width: `${progress}%`, '--g-hi': colorFrom, '--g-mid': colorTo }")

      //- Native input: invisible, does the work, keeps keyboard + a11y
      input(
        type="range"
        :min="min"
        :max="max"
        :step="step"
        :value="modelValue"
        :aria-label="label"
        @input="updateValue"
      )

      //- The knob: painted bronze knob with a cyan gem, or the drawn one
      div.f-slider__knob(:style="{ left: `${progress}%` }" aria-hidden="true")
        img(v-if="knobArt" :src="knobArt" alt="" draggable="false")
        span(v-else)
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

.f-slider
  width: 100%
  padding: 0.6rem 0
  -webkit-tap-highlight-color: transparent

.f-slider__label
  margin-bottom: 0.4rem
  +rk-label

.f-slider__rail
  position: relative
  height: 2.6rem
  display: flex
  align-items: center
  // the knob overhangs the ends by half its width
  margin: 0 1.1rem

.f-slider__well
  position: absolute
  left: -0.7rem
  right: -0.7rem
  height: 1.5rem
  +rk-bar-well
  display: flex
  align-items: center

.f-slider__fill
  height: 0.62rem
  margin-left: 0.15rem
  min-width: 0.62rem
  +rk-bar-fill
  transition: width 60ms linear

input[type="range"]
  position: absolute
  inset: 0 -1.1rem
  width: calc(100% + 2.2rem)
  height: 100%
  margin: 0
  opacity: 0
  cursor: pointer
  z-index: 2
  touch-action: manipulation
  -webkit-appearance: none
  background: transparent
  &::-webkit-slider-thumb
    -webkit-appearance: none
    width: 44px
    height: 44px
  &::-moz-range-thumb
    width: 44px
    height: 44px
    border: none
    background: transparent
  &:focus-visible + .f-slider__knob
    outline: 0.18em solid var(--rk-rune)
    outline-offset: 0.12em
    border-radius: 50%

.f-slider__knob
  position: absolute
  top: 50%
  width: 2.3rem
  height: 2.3rem
  translate: -50% -50%
  pointer-events: none
  z-index: 1
  > img
    width: 100%
    height: 100%
    display: block
    filter: drop-shadow(0 0.12em 0 rgba(3, 6, 12, 0.6))
  > span
    display: block
    width: 100%
    height: 100%
    border-radius: 50%
    background: radial-gradient(circle at 50% 50%, #8af0ff 0 26%, #1aa6d0 34%, transparent 36%), var(--rk-grad-bronze)
    box-shadow: inset 0 0 0 0.1em var(--rk-bronze-deep), 0 0 0 0.08em var(--rk-ink), var(--rk-depth-1)
</style>