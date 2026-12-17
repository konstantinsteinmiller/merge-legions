<script setup lang="ts">
/**
 * TapFinger — a painted hand that taps a button (owner, 2026-12-16: the SVG rig
 * "does not look like a realistic finger … paint it with art desk to have a
 * finger tap animation spritesheet"). The art is kit 18's `tap-finger` sheet
 * (reports/smash-b/kit18-finger.mjs → scripts/art/finger-sheet.mjs): three
 * painted poses of one hand, aligned on the wrist cuff, the sleeve fading out
 * at the top —
 *   cell 0  pointing (index straight down)
 *   cell 1  cocked   (finger drawn back, ready)
 *   cell 2  pressing (straight down, the pad pressed flat — a little lower)
 * One 1.2 s cycle (TAP_CYCLE, the meteor button dips in the same beat): hover →
 * cock back → strike down → press (the pad squashes, a ring spreads from the
 * fingertip) → rebound → hover. The poses step; the wrist moves smoothly.
 *
 * The fingertip is the component's anchor: place the root so its bottom-centre
 * sits on the spot to tap (frame 0's tip is at x = 50 %, y = 100 % of the box;
 * the box's aspect is the cell's, 300 / 660). Decorative (aria-hidden, no
 * pointer events).
 */
</script>

<template lang="pug">
  div.tf(aria-hidden="true")
    span.tf-ring
    span.tf-move
      span.tf-hand
</template>

<style scoped lang="sass">
// Shared with the button it taps (BattleView's `.bv-meteor.is-coach`).
$cycle: 1.2s
.tf
  position: relative
  width: 100%
  height: 100%
  aspect-ratio: 300 / 660
  pointer-events: none
  filter: drop-shadow(0 6px 5px rgba(0, 0, 0, 0.45))

// The wrist: moves as one, hinged at the cuff.
.tf-move
  position: absolute
  inset: 0
  transform-origin: 50% 100%
  animation: tf-move $cycle cubic-bezier(0.45, 0, 0.3, 1) infinite
// The painted poses: one cell of the 3-cell sheet at a time. Shifted so frame
// 0's fingertip (65.8 % × 94.1 % of its cell, printed by finger-sheet.mjs)
// lands on the box's bottom centre.
.tf-hand
  position: absolute
  left: -15.8%
  top: 5.9%
  width: 100%
  height: 100%
  background-image: var(--rk-tap-finger, none)
  background-repeat: no-repeat
  background-size: 300% 100%
  background-position: 0% 0
  animation: tf-pose $cycle step-end infinite

// The contact ring, at the fingertip (under the hand).
.tf-ring
  position: absolute
  left: 50%
  top: 100%
  width: 70%
  aspect-ratio: 3 / 1
  border-radius: 50%
  border: 2px solid rgba(255, 242, 196, 0.95)
  background: radial-gradient(ellipse, rgba(255, 224, 138, 0.55) 0%, rgba(255, 224, 138, 0) 65%)
  translate: -50% -50%
  opacity: 0
  animation: tf-ring $cycle ease-out infinite

@keyframes tf-pose
  0%
    background-position: 0% 0
  22%
    background-position: 50% 0
  42%
    background-position: 0% 0
  50%
    background-position: 100% 0
  64%
    background-position: 0% 0

// Hover high, draw back, drive down onto the button, squash on contact, rebound.
@keyframes tf-move
  0%
    transform: translateY(-13%) rotate(-3deg)
  22%
    transform: translateY(-17%) rotate(-6deg)
  40%
    transform: translateY(-19%) rotate(-5deg)
    animation-timing-function: cubic-bezier(0.6, 0, 0.9, 0.6)
  50%
    transform: translateY(0) rotate(0deg)
  56%
    transform: translateY(1.5%) rotate(0deg) scale(1.03, 0.965)
  64%
    transform: translateY(-5%) rotate(-1deg)
  100%
    transform: translateY(-13%) rotate(-3deg)

@keyframes tf-ring
  0%, 48%
    scale: 0.3
    opacity: 0
  53%
    scale: 0.65
    opacity: 1
  88%, 100%
    scale: 1.9
    opacity: 0

@media (prefers-reduced-motion: reduce)
  .tf-move, .tf-hand, .tf-ring
    animation-duration: 2.4s
</style>
