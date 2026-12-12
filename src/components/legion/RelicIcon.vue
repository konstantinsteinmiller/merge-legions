<script setup lang="ts">
/**
 * A relic's icon: the Rune Forge relic icon, else the shipped skill painting (`RELIC_DEFS[id].artKey`), else
 * the procedural `SkillIcon` for the four skills that have one, else a simple
 * rune glyph. Fills its container (square).
 */
import { computed } from 'vue'
import { artSrc, shippedSrc } from '@/use/useArtOverrides'
import { RELIC_DEFS } from '@/game/legion/relics'
import SkillIcon, { type SkillIconId } from '@/components/atoms/SkillIcon.vue'
import type { RelicId } from '@/game/legion/types'

const props = defineProps<{ relic: RelicId }>()

const SKILL_FALLBACK: Partial<Record<RelicId, SkillIconId>> = {
  warcry: 'warcry',
  legionCall: 'legion',
  executionersMark: 'execute',
  soulPact: 'pact'
}

// The Rune Forge relic icon (kit sheet 10) first: the battle VFX keep the
// skill paintings, the shop / strip / codex show the kit's icon set.
const src = computed(() => {
  const kit = shippedSrc(`images/legion/ui/relics/${props.relic}.webp`)
  if (kit) return kit
  const def = RELIC_DEFS[props.relic]
  return def ? artSrc(def.artKey) : null
})
const skill = computed(() => SKILL_FALLBACK[props.relic] ?? null)
</script>

<template lang="pug">
  div.relic-icon(data-ghost-size)
    img(v-if="src" :src="src" alt="" draggable="false")
    SkillIcon(v-else-if="skill" :skill="skill")
    svg(v-else viewBox="0 0 64 64" aria-hidden="true")
      circle(cx="32" cy="32" r="24" fill="#2a1a4a" stroke="#ffd23a" stroke-width="4")
      path(d="M32 14 L37 28 L50 32 L37 36 L32 50 L27 36 L14 32 L27 28 Z" fill="#ffe27a" stroke="#1b0e12" stroke-width="2" stroke-linejoin="round")
</template>

<style scoped lang="sass">
.relic-icon
  position: relative
  width: 100%
  height: 100%
  pointer-events: none
  user-select: none
  img, svg
    width: 100%
    height: 100%
    object-fit: contain
    display: block
    -webkit-user-drag: none
    filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.5))
</style>
