<script setup lang="ts">
/**
 * One solid glyph per progressive-reveal feature (run-end unlock cards).
 *
 * A painted icon wins where one exists: the `legion-meta-icons` set (codex,
 * battle pass, daily rewards, leaderboard, garrison, relics), the painted
 * Bronze badge for the league, and the trophy / coin bitmaps that already
 * ship for achievements / sell. Reroll, freeze and speed stay flat UI glyphs
 * (art-style §7). This SVG is the meta set's reference on the art bench,
 * drawn in the colour of each feature's meta button.
 */
import { computed } from 'vue'
import type { FeatureId } from '@/game/legion/types'
import { artSrc, shippedSrc } from '@/use/useArtOverrides'
import { FEATURE_ART, FEATURE_SHIPPED, LEAGUE_ART, SHIPPED_ICON } from '@/game/legionArtKeys'

const props = defineProps<{ feature: FeatureId | string }>()

const art = computed<string | null>(() => {
  const f = props.feature as FeatureId
  const painted = FEATURE_ART[f]
  if (painted) return artSrc(painted.key)
  if (f === 'league') return artSrc(LEAGUE_ART.bronze)
  // The Armory: its weapon-chamber icon (kit sheet 8), the gem before it ships.
  if (f === 'armory') return shippedSrc(SHIPPED_ICON.armory) ?? shippedSrc(SHIPPED_ICON.gem)
  const shipped = FEATURE_SHIPPED[f]
  return shipped ? shippedSrc(shipped) : null
})
</script>

<template lang="pug">
  img.feature-glyph.feature-glyph--art(v-if="art" :src="art" alt="" draggable="false" aria-hidden="true")
  svg.feature-glyph(v-else viewBox="0 0 24 24" aria-hidden="true")
    template(v-if="feature === 'codex'")
      path(d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5a1.5 1.5 0 0 0 0 3H20v1H6.5A2.5 2.5 0 0 1 4 19.5Z" fill="currentColor")
    template(v-else-if="feature === 'league'")
      path(d="M12 2 L20 5 C20 13 17 18.5 12 22 C7 18.5 4 13 4 5 Z" fill="currentColor")
      path(d="M12 7 L15.5 11 L12 16 L8.5 11 Z" fill="#fff" opacity="0.8")
    template(v-else-if="feature === 'relics'")
      path(d="M12 2 L19 8 L12 22 L5 8 Z" fill="currentColor")
      path(d="M5 8 H19 M9 8 L12 22 L15 8" fill="none" stroke="#fff" stroke-width="1.2" opacity="0.7")
    template(v-else-if="feature === 'reroll'")
      path(d="M20 11a8 8 0 0 0-14.3-4.9L4 4.5V10h5.5L7.6 8.1A5.5 5.5 0 0 1 17.4 11ZM4 13a8 8 0 0 0 14.3 4.9L20 19.5V14h-5.5l1.9 1.9A5.5 5.5 0 0 1 6.6 13Z" fill="currentColor")
    template(v-else-if="feature === 'sell'")
      circle(cx="12" cy="12" r="9" fill="currentColor")
      path(d="M14.8 8.5c-.6-.8-1.6-1.2-2.8-1.2-1.7 0-2.9.9-2.9 2.2 0 3 5.8 1.6 5.8 4.6 0 1.3-1.2 2.3-3 2.3-1.3 0-2.4-.5-3-1.4M12 5.5v13" fill="none" stroke="#10131f" stroke-width="1.8" stroke-linecap="round")
    template(v-else-if="feature === 'freeze'")
      path(d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round")
    template(v-else-if="feature === 'speed'")
      path(d="M3 5 L12 12 L3 19 Z M12 5 L21 12 L12 19 Z" fill="currentColor")
    template(v-else-if="feature === 'garrison'")
      path(d="M4 21V9h2V6h2v3h2V6h4v3h2V6h2v3h2v12h-6v-5a2 2 0 0 0-4 0v5Z" fill="currentColor")
    template(v-else-if="feature === 'battlePass'")
      path(d="M5 10 L12 5 L19 10 M5 15 L12 10 L19 15 M5 20 L12 15 L19 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round")
    template(v-else-if="feature === 'leaderboard'")
      rect(x="3" y="12" width="5" height="9" rx="1" fill="currentColor" opacity="0.6")
      rect(x="9.5" y="6" width="5" height="15" rx="1" fill="currentColor")
      rect(x="16" y="15" width="5" height="6" rx="1" fill="currentColor" opacity="0.4")
    template(v-else-if="feature === 'achievements'")
      path(d="M6 3h12v2h3v3a5 5 0 0 1-4.6 5A6 6 0 0 1 13 16.9V19h3.5v2h-9v-2H11v-2.1a6 6 0 0 1-3.4-3.9A5 5 0 0 1 3 8V5h3Z" fill="currentColor")
    template(v-else-if="feature === 'dailyRewards'")
      rect(x="3" y="5" width="18" height="16" rx="2.5" fill="currentColor")
      rect(x="6.5" y="2" width="2.2" height="5" rx="1" fill="currentColor")
      rect(x="15.3" y="2" width="2.2" height="5" rx="1" fill="currentColor")
      path(d="M9 14.5l2 2 4-4.3" fill="none" stroke="#10131f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round")
    template(v-else)
      circle(cx="12" cy="12" r="8" fill="currentColor")
</template>

<style scoped lang="sass">
.feature-glyph
  width: 100%
  height: 100%
.feature-glyph--art
  display: block
  object-fit: contain
  -webkit-user-drag: none
</style>
