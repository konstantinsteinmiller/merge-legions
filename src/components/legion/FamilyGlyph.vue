<script setup lang="ts">
/**
 * A family's glyph — flame, snowflake, boulder, wing, void eye, star, droplet,
 * leaf — drawn solid in `currentColor` with a dark outline so it reads on the
 * family disc at 16 px. Used by the trait chips and the recap's "why" row.
 * The painted glyph (`family-*`, the `legion-family-glyphs` set) replaces the
 * drawing once it lands; this SVG is also that set's reference on the art
 * bench, which draws it in the family colour.
 */
import { computed } from 'vue'
import type { FamilyId } from '@/game/legion/types'
import { artSrc } from '@/use/useArtOverrides'
import { FAMILY_ART } from '@/game/legionArtKeys'

const props = defineProps<{ family: FamilyId }>()
const art = computed(() => artSrc(FAMILY_ART[props.family]))
</script>

<template lang="pug">
  img.family-glyph.family-glyph--art(v-if="art" :src="art" alt="" draggable="false" aria-hidden="true")
  svg.family-glyph(v-else viewBox="0 0 24 24" aria-hidden="true")
    g(fill="currentColor" stroke="rgba(0,0,0,0.55)" stroke-width="1.3" stroke-linejoin="round")
      path(v-if="family === 'ember'" d="M12 2.5 C13.5 6.5 18.5 8.5 18.5 14 C18.5 18 15.6 21.5 12 21.5 C8.4 21.5 5.5 18.6 5.5 15 C5.5 11.5 8 10 8.5 7 C10 8.5 10.5 10 10.5 11.5 C11.8 9.8 12.6 6.5 12 2.5 Z")
      g(v-else-if="family === 'frost'" stroke-linecap="round")
        path(d="M12 2.5 V21.5 M3.8 7.2 L20.2 16.8 M3.8 16.8 L20.2 7.2" fill="none" stroke="currentColor" stroke-width="2.6")
        path(d="M9.3 4.3 L12 6.6 L14.7 4.3 M9.3 19.7 L12 17.4 L14.7 19.7" fill="none" stroke="currentColor" stroke-width="2")
      path(v-else-if="family === 'stone'" d="M5 19.5 L3 12.5 L6.5 5.5 L13 3.5 L19.5 7 L21 14 L17.5 20 Z M7.5 9.5 L12 7.5 M14 12 L17.5 13.5")
      path(v-else-if="family === 'sky'" d="M3 18 C6 9 12 4 21 3 C19.5 6 17 7.5 14.5 8.2 C17 8.6 18.2 9.5 18.8 10.5 C15.8 11.6 13.2 11.8 11 11.4 C13 12.6 13.8 13.8 14 15 C10.5 16 7 16.4 3 18 Z")
      g(v-else-if="family === 'void'")
        path(d="M2 12 C5 6.5 8.5 4.5 12 4.5 C15.5 4.5 19 6.5 22 12 C19 17.5 15.5 19.5 12 19.5 C8.5 19.5 5 17.5 2 12 Z")
        circle(cx="12" cy="12" r="4.2" fill="#1a0a2e")
        circle(cx="13.4" cy="10.6" r="1.3" fill="#fff" stroke="none")
      path(v-else-if="family === 'curio'" d="M12 2 L14.6 9.1 L22 9.4 L16.2 14 L18.2 21.3 L12 17.1 L5.8 21.3 L7.8 14 L2 9.4 L9.4 9.1 Z")
      path(v-else-if="family === 'tide'" d="M12 2.5 C15 7 18.5 10.5 18.5 14.8 C18.5 18.6 15.6 21.5 12 21.5 C8.4 21.5 5.5 18.6 5.5 14.8 C5.5 10.5 9 7 12 2.5 Z M9 14.5 C9 16.5 10.2 17.8 12 18")
      path(v-else d="M20.5 3.5 C12 3.5 4.5 7.5 4.5 15 C4.5 17 5 18.5 5.8 19.6 L3.5 21.5 M5.8 19.6 C7 20.6 8.6 21 10.2 21 C17 21 20.5 13 20.5 3.5 Z M6.5 17.5 C9 13.5 12 10.5 16 8")
</template>

<style scoped lang="sass">
.family-glyph
  display: block
  filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.35))
.family-glyph--art
  object-fit: contain
  -webkit-user-drag: none
</style>
