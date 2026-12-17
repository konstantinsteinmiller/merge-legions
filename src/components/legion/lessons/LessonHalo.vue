<script setup lang="ts">
/**
 * The Rune Forge target marker (owner 2026-12-17, #Event-Analysis: "ugly procedural
 * circles / boxes … low-effort"): four PAINTED bronze corner brackets lock onto the
 * target in the beckon's own breath (out, then snapping in), over a soft bloom of
 * the family's light; a painted pointer ARROW bobs over a drop slot or a lone tap
 * target. The drawn rim + comet below is only the fallback for a build that does
 * not ship the kit-20 parts.
 *
 * (Fallback) a soft ring of light around a lesson target — bloom, a crisp rim, and a
 * comet of light running round the rim. Drawn in the lesson layer ABOVE the
 * element but hollow (outer shadows + a masked ring), so the element itself is
 * never covered. It breathes with the SAME keyframes as the element's
 * `data-lesson-beckon`, started in the same frame, so the two move as one.
 */
import { computed } from 'vue'
import type { Box } from '@/use/lessons/geometry'
import type { BeckonMode } from '@/use/lessons/plan'
import { runeKitSrc } from '@/use/useRuneKit'

const props = defineProps<{
  box: Box
  color: string
  mode?: BeckonMode
  /** A second, wider bloom (the 4-trait anticipation: "this one is bigger"). */
  strong?: boolean
  reduced?: boolean
  /** Point at it with the painted arrow (a drop slot, or the one thing to tap). */
  arrow?: boolean
  /** Viewport height — the arrow flips under the target when there is no room above. */
  viewH?: number
}>()

// Read once: the kit-20 markers ship (else the drawn rim + comet).
const painted = !!runeKitSrc('marker-corner')
const paintedArrow = !!runeKitSrc('marker-arrow')
// Corner brackets: about a third of the target's short side, never tiny or huge.
const corner = computed(() => Math.round(Math.max(14, Math.min(34, Math.min(props.box.w, props.box.h) * 0.3))))
const arrowSize = computed(() => Math.round(Math.max(30, Math.min(58, Math.min(props.box.w, props.box.h) * 0.55))))
// No room above (a top-row target): the arrow points up from below instead.
const arrowBelow = computed(() => props.box.y - arrowSize.value * 1.25 < 4 && (props.viewH ?? Infinity) > props.box.y + props.box.h + arrowSize.value * 1.25)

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
    '--cs': `${corner.value}px`,
    '--as': `${arrowSize.value}px`,
    // A drop target glows as an elliptical landing pad, whatever its hit box.
    '--r': props.mode === 'slot' ? '50%' : `${Math.min(r, (Math.min(props.box.w, props.box.h) + p * 2) / 2)}px`
  }
})
</script>

<template lang="pug">
  div.lsn-halo(:style="style" :class="[`lsn-halo--${mode ?? 'breathe'}`, { 'lsn-halo--reduced': reduced, 'lsn-halo--strong': strong, 'is-painted': painted }]")
    div.lsn-halo-outer(v-if="strong && !painted")
    div.lsn-halo-bloom
    template(v-if="painted")
      i.lsn-halo-corner(v-for="c in ['tl', 'tr', 'br', 'bl']" :key="c" :class="'is-' + c")
    template(v-else)
      div.lsn-halo-rim
      div.lsn-halo-comet
        div.lsn-halo-comet-spin
      div.lsn-halo-pad(v-if="mode === 'slot'")
    div.lsn-halo-arrow(v-if="arrow && paintedArrow" :class="{ 'is-below': arrowBelow }")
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

// ── The painted markers (kit 20) ──
.lsn-halo.is-painted
  // the brackets do the moving; the target itself breathes on its own
  animation: none
  .lsn-halo-bloom
    // a soft pool of the family's light — no outline, nothing box-shaped: the brackets carry it
    inset: -14%
    border-radius: 50%
    box-shadow: none
    background: radial-gradient(closest-side, color-mix(in srgb, var(--c) 34%, transparent), color-mix(in srgb, var(--c) 12%, transparent) 62%, transparent)
.lsn-halo-corner
  position: absolute
  width: var(--cs)
  height: var(--cs)
  // the painted piece is a TOP-RIGHT corner; the others are it, turned
  background: var(--rk-marker-corner) center / 100% 100% no-repeat
  filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.6)) drop-shadow(0 0 4px color-mix(in srgb, var(--c) 70%, transparent))
  animation: lsn-corner-lock 1.6s ease-in-out infinite
  --o: calc(var(--cs) * -0.28)
  &.is-tr
    top: var(--o)
    right: var(--o)
    --dx: 1
    --dy: -1
  &.is-br
    bottom: var(--o)
    right: var(--o)
    rotate: 90deg
    --dx: 1
    --dy: 1
  &.is-bl
    bottom: var(--o)
    left: var(--o)
    rotate: 180deg
    --dx: -1
    --dy: 1
  &.is-tl
    top: var(--o)
    left: var(--o)
    rotate: 270deg
    --dx: -1
    --dy: -1
// out a few px, then SNAP back in: a lock-on, in the beckon's 1.6 s beat
@keyframes lsn-corner-lock
  0%, 100%
    translate: 0 0
  45%
    translate: calc(var(--dx) * 5px) calc(var(--dy) * 5px)
  62%
    translate: calc(var(--dx) * -1.5px) calc(var(--dy) * -1.5px)
  72%
    translate: 0 0
.lsn-halo--twin .lsn-halo-corner
  --o: calc(var(--cs) * -0.16)
.lsn-halo-arrow
  position: absolute
  left: 50%
  bottom: calc(100% + 4px)
  width: calc(var(--as) * 0.82)
  height: var(--as)
  margin-left: calc(var(--as) * -0.41)
  background: var(--rk-marker-arrow) center / contain no-repeat
  filter: drop-shadow(0 4px 3px rgba(0, 0, 0, 0.55)) drop-shadow(0 0 8px color-mix(in srgb, var(--c) 60%, transparent))
  animation: lsn-arrow-bob 0.8s ease-in-out infinite alternate
  &.is-below
    bottom: auto
    top: calc(100% + 4px)
    rotate: 180deg
@keyframes lsn-arrow-bob
  from
    translate: 0 -7px
  to
    translate: 0 2px
.lsn-halo--reduced
  .lsn-halo-corner, .lsn-halo-arrow
    animation: none
</style>
