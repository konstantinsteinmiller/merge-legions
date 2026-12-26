<script setup lang="ts">
/**
 * The painted bronze frame (kit part `panel-frame`, its face cut out) laid over
 * a picture: the arena, the round recap, the garrison scene.
 *
 * Eight plain background pieces, NOT a `border-image`. As a bare `::after` that
 * held nothing but a border-image the frame never showed on the owner's iPhone
 * (2026-12-26, twice: `fill` and a real border width changed nothing), while the
 * border-images on elements with content of their own did. Over the arena's
 * animated canvases such an element gets a compositing layer of its own, and
 * a border-image alone apparently does not count as something to paint there.
 * The pieces are unpositioned grid cells, so they paint into this element's
 * one layer. The Poki recorder's DOM snapshot keeps them, too (it drops border-images).
 *
 * The parent sets `--kf`, the frame's drawn width, and may set `--kf-z` and `--kf-inset`.
 */
const PIECES = ['tl', 't', 'tr', 'l', 'c', 'r', 'bl', 'b', 'br'] as const
</script>

<template lang="pug">
  div.kit-frame(aria-hidden="true")
    span(v-for="p in PIECES" :key="p" :class="'kf-' + p")
</template>

<style scoped lang="sass">
// The cut: 21 % of the painting per side keeps each corner gem AND the bevel beside
// it whole (measured: the bevel runs to 18.5 %; a 12.4 % cut lost it, 2026-12-14).
.kit-frame
  // the whole painting's size when 21 % of it is --kf wide
  --full: calc(var(--kf, 24px) / 0.21)
  // the middle 58 %, stretched over an edge: 100 / 0.58, centred
  --mid: 172.414%
  position: absolute
  inset: var(--kf-inset, 0)
  z-index: var(--kf-z, 1)
  pointer-events: none
  display: grid
  grid-template: var(--kf, 24px) minmax(0, 1fr) var(--kf, 24px) / var(--kf, 24px) minmax(0, 1fr) var(--kf, 24px)
  > span
    background-image: var(--rk-panel-frame)
    background-repeat: no-repeat
    background-size: var(--full) var(--full)
  > .kf-c
    background: none
  > .kf-tl
    background-position: 0 0
  > .kf-tr
    background-position: 100% 0
  > .kf-bl
    background-position: 0 100%
  > .kf-br
    background-position: 100% 100%
  // The edges reach half a pixel under the corners: no hairline at a fractional size.
  > .kf-t, > .kf-b
    margin: 0 -0.5px
    background-size: var(--mid) var(--full)
  > .kf-l, > .kf-r
    margin: -0.5px 0
    background-size: var(--full) var(--mid)
  > .kf-t
    background-position: 50% 0
  > .kf-b
    background-position: 50% 100%
  > .kf-l
    background-position: 0 50%
  > .kf-r
    background-position: 100% 50%
</style>
