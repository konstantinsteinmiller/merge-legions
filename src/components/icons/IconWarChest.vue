<script setup lang="ts">
/**
 * The WAR CHEST — the persistent wallet (`epic_coins`: achievements, battle
 * pass, daily rewards, run ends, the Garrison; spent in the Armory). It wears
 * the shipped painted chest, never the coin: the coin is ROUND gold, the shop's
 * 10 per round (art-style §4 "war chest"). SVG fallback when a build does not
 * carry the bitmap. Sized by the caller, like `IconCoin`.
 */
import { shippedSrc } from '@/use/useArtOverrides'
import { SHIPPED_ICON } from '@/game/legionArtKeys'

const src = shippedSrc(SHIPPED_ICON.chest)
</script>

<template lang="pug">
  img.icon-war-chest(v-if="src" :src="src" alt="" draggable="false")
  svg.icon-war-chest(v-else viewBox="0 0 32 28" aria-hidden="true")
    path(d="M3 12 h26 v12 a2 2 0 0 1 -2 2 h-22 a2 2 0 0 1 -2 -2 Z" fill="#b3202f" stroke="#2b0508" stroke-width="1.6")
    path(d="M3 12 C3 5 8 3 16 3 C24 3 29 5 29 12 Z" fill="#d23a3a" stroke="#2b0508" stroke-width="1.6")
    path(d="M7 12 V26 M25 12 V26 M8 4.6 C7 7 7 9 7 12 M24 4.6 C25 7 25 9 25 12" fill="none" stroke="#9aa6b8" stroke-width="2")
    rect(x="3" y="11" width="26" height="3" fill="#b8c2d0" stroke="#2b0508" stroke-width="1")
    rect(x="13.5" y="10" width="5" height="7" rx="1" fill="#dfe6f0" stroke="#2b0508" stroke-width="1.2")
</template>

<style scoped lang="sass">
.icon-war-chest
  display: block
  object-fit: contain
  -webkit-user-drag: none
  user-select: none
</style>
