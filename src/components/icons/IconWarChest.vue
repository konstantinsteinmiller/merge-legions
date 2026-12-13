<script setup lang="ts">
/**
 * The WAR CHEST's treasure — the persistent wallet (`epic_coins`:
 * achievements, battle pass, daily rewards, run ends, the Garrison, the timed
 * treasure chest; spent in the Armory). Owner 2026-12-14: it wears the painted
 * VIOLET GEM (kit sheet 8, the coin-explosion particle's design), never the
 * coin — the coin is ROUND gold, the shop's 10 per round (art-style §4). The
 * drawn gem is the fallback. Sized by the caller, like `IconCoin`.
 */
import { shippedSrc } from '@/use/useArtOverrides'
import { SHIPPED_ICON } from '@/game/legionArtKeys'

const src = shippedSrc(SHIPPED_ICON.gem)
</script>

<template lang="pug">
  img.icon-war-chest(v-if="src" :src="src" alt="" draggable="false")
  svg.icon-war-chest(v-else viewBox="0 0 20 20" aria-hidden="true")
    polygon(points="10,1.2 18.4,7 10,19 1.6,7" fill="#8a4fe0" stroke="#1e0a3a" stroke-width="1.4" stroke-linejoin="round")
    polygon(points="10,1.2 18.4,7 1.6,7" fill="#e7cbff")
    polygon(points="5.6,7 14.4,7 10,19" fill="#b784ff")
    polygon(points="10,1.2 14.4,7 5.6,7" fill="#ffe9a8")
    polygon(points="7.4,3.4 9.6,2.4 8.2,5.6" fill="#fff" opacity=".9")
</template>

<style scoped lang="sass">
.icon-war-chest
  display: block
  object-fit: contain
  -webkit-user-drag: none
  user-select: none
</style>
