<script setup lang="ts">
/**
 * The one progress bar of the painted kit — Egg Snap's F-component, brought over
 * for the 0.6.1 experiments (owner 2026-12-21: "use F-Component and UI in Egg Snap
 * for all new UI elements"); its two paintings ship in images/legion/ui/snap/.
 *
 * The painted well (`bar-well`) is drawn whole as a 9-slice frame, and the
 * painted amber liquid (`bar-liquid`, the inside of `bar-fill` without its rim)
 * sits exactly inside the well's groove: the groove insets below are measured
 * off the painting (top 23 %, bottom 26 %, ends 25 % of the bar's height), so
 * the liquid never covers the rim and its rounded end always matches the
 * groove's. The liquid is drawn full length and revealed by a clip, so it is
 * never squashed at small values. Without the paintings the same geometry is
 * drawn in CSS.
 *
 * Height: `--bar-h` (default 1.1rem). Width: whatever the parent gives.
 */
import { computed } from 'vue'
import { shippedSrc } from '@/use/useArtOverrides'
import { cssUrl } from '@/utils/function'

const snapUiUrl = (name: string): string | undefined => {
  const src = shippedSrc(`images/legion/ui/snap/${name}.webp`)
  return src ? cssUrl(src) : undefined
}

const props = withDefaults(defineProps<{
  /** 0..1 (clamped). */
  value: number
  /** Accessible name; the visible count is the caller's own text. */
  label?: string
}>(), { label: undefined })

const pct = computed(() => Math.round(Math.max(0, Math.min(1, Number.isFinite(props.value) ? props.value : 0)) * 1000) / 10)
const well = snapUiUrl('bar-well')
const art = {
  '--bar-well': well,
  // painted: the drawn well's background and rings step aside
  '--bar-well-clear': well ? 'none' : undefined,
  '--bar-liquid': snapUiUrl('bar-liquid')
}
</script>

<template lang="pug">
  div.f-progress(
    role="progressbar"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="pct"
    :aria-label="label"
    :style="art"
    :class="{ 'is-full': pct >= 100, 'is-empty': pct <= 0 }"
  )
    div.f-progress__groove
      div.f-progress__liquid(:style="{ clipPath: `inset(0 ${100 - pct}% 0 0 round 0 999px 999px 0)` }")
</template>

<style scoped lang="sass">
.f-progress
  --h: var(--bar-h, 1.1rem)
  position: relative
  height: var(--h)
  min-width: calc(var(--h) * 2)
  // The painted well, whole: 22 % / 10 % slices keep its round caps round.
  border: 1px solid transparent
  border-image: var(--bar-well) 22% 10% fill / calc(var(--h) * 0.22) calc(var(--h) * 0.49) stretch
  border-radius: var(--h)
  // the drawn well when the painting is missing
  background: var(--bar-well-clear, linear-gradient(180deg, #2a1708, #4a2c14))
  box-shadow: var(--bar-well-clear, inset 0 0 0 calc(var(--h) * 0.12) #d79a3a, inset 0 0 0 calc(var(--h) * 0.18) #2b1a10)

.f-progress__groove
  // The well's inner groove, measured off the painting.
  position: absolute
  top: calc(var(--h) * 0.23 - 1px)
  bottom: calc(var(--h) * 0.26 - 1px)
  left: calc(var(--h) * 0.25 - 1px)
  right: calc(var(--h) * 0.25 - 1px)
  border-radius: var(--h)
  overflow: hidden

.f-progress__liquid
  position: absolute
  inset: 0
  background: var(--bar-liquid, linear-gradient(180deg, #ffe7a0 0%, #ffd060 40%, #e8a530 70%, #b8700e 100%)) center / 100% 100% no-repeat
  transition: clip-path 0.3s ease
  .is-empty &
    visibility: hidden

@media (prefers-reduced-motion: reduce)
  .f-progress__liquid
    transition: none
</style>
