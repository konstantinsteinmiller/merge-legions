<script setup lang="ts">
/**
 * Shared SVG filter defs for the arena (mounted once per arena; duplicates of
 * the same id are harmless). `#lg-corrupt` is the EVIL VARIANT of a portrait
 * (GDD §3, alternative-concepts §2.3) done live on the GPU instead of a canvas
 * bake: a colour matrix desaturates, darkens and pushes the shadows violet,
 * and a luminance key turns only the brightest highlights (eye whites, glints)
 * into a red glint laid back on top. The violet rim is CSS drop-shadow on top
 * (ArenaUnit `.au-v-corrupted`).
 */
</script>

<template lang="pug">
  svg.arena-filters(width="0" height="0" aria-hidden="true" focusable="false")
    defs
      filter#lg-corrupt(x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB")
        feColorMatrix(
          in="SourceGraphic" type="matrix" result="dark"
          values="0.38 0.22 0.08 0 0.03  0.12 0.36 0.08 0 0.0  0.24 0.22 0.46 0 0.06  0 0 0 1 0"
        )
        feColorMatrix(
          in="SourceGraphic" type="matrix" result="hl"
          values="0 0 0 0 1  0 0 0 0 0.06  0 0 0 0 0.1  3.4 3.4 3.4 0 -9.5"
        )
        feComposite(in="hl" in2="SourceAlpha" operator="in" result="hlIn")
        feGaussianBlur(in="hlIn" stdDeviation="0.7" result="hlBlur")
        feMerge
          feMergeNode(in="dark")
          feMergeNode(in="hlBlur")
          feMergeNode(in="hlIn")
</template>

<style scoped lang="sass">
.arena-filters
  position: absolute
  width: 0
  height: 0
  overflow: hidden
  pointer-events: none
</style>
