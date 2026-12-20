<script setup lang="ts">
/**
 * What a family's line trait DOES, as one picture — the trait lessons pop it
 * out of the trait chip when the trait switches on, and over the unit it hits
 * the first time it fires in battle (GDD §4 / §9):
 *
 *   ember  flame           (hits burn)            status-flame
 *   frost  snowflake       (enemies start slowed)  family-frost
 *   stone  shield          (front unit shielded)   icon-shield
 *   sky    crit star       (+crit chance)          icon-star on a burst
 *   void   vortex          (opening black hole)    vfx-black-hole
 *   curio  lightning bolt  (hits chain)            drawn
 *   tide   droplet + plus  (back row heals)        family-tide + icon-heal
 *   wild   leaf            (regrowth)              family-wild
 *
 * Painted art wins where it ships (art-override keys); every glyph has a flat
 * SVG fallback in the family colour with the ink outline of art-style §7.
 * Fills its (square) container.
 */
import { computed } from 'vue'
import type { FamilyId } from '@/game/legion/types'
import type { ArtKey } from '@/game/artCatalogue'
import { FAMILIES } from '@/game/legion/families'
import { artSrc, shippedSrc } from '@/use/useArtOverrides'

const props = defineProps<{ family: FamilyId }>()

const ART: Record<FamilyId, ArtKey | null> = {
  ember: 'status-flame',
  frost: 'family-frost',
  stone: 'icon-shield',
  sky: 'icon-star',
  void: 'vfx-black-hole',
  curio: null,
  tide: 'family-tide',
  wild: 'family-wild',
  // fusions: their first form
  phoenix: 'fighter-181',
  frostfire: 'fighter-186',
  tempest: 'fighter-191',
  glacier: 'fighter-196',
  grove: 'fighter-201',
  starfold: 'fighter-206'
}

/** The Rune Forge family medallion (the trait chip's own face): it wins over the older effect
 *  paintings so the glyph that pops out of a chip and flies to a unit is the chip itself. */
const medal = computed(() => shippedSrc(`images/legion/ui/families/${props.family}.webp`))
const art = computed(() => {
  if (medal.value) return medal.value
  const key = ART[props.family]
  return key ? artSrc(key) : null
})
/** Tide's droplet wears a heal plus; the plus is its own painting. */
const plusArt = computed(() => (props.family === 'tide' && !medal.value ? artSrc('icon-heal') : null))
const color = computed(() => FAMILIES[props.family]?.color ?? '#ffd23a')
const deep = computed(() => FAMILIES[props.family]?.colorDeep ?? '#0f1a30')
</script>

<template lang="pug">
  span.teg(:class="`teg--${family}`" :style="{ '--fc': color, '--fd': deep }" aria-hidden="true")
    //- Sky's crits: a jagged burst behind the star says "hit harder".
    svg.teg__burst(v-if="family === 'sky' && !medal" viewBox="0 0 64 64")
      path(d="M32 2 L37 20 L54 8 L45 26 L63 30 L45 37 L56 54 L37 44 L32 62 L27 44 L8 54 L19 37 L1 30 L19 26 L10 8 L27 20 Z" fill="#fff4b8" stroke="#0f1a30" stroke-width="2" stroke-linejoin="round" opacity="0.9")
    img.teg__art(v-if="art" :src="art" alt="" draggable="false" :class="{ 'teg__art--vortex': family === 'void' && !medal }")
    svg.teg__svg(v-else viewBox="0 0 32 32")
      g(stroke="#0f1a30" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round")
        path(v-if="family === 'ember'" d="M16 3 C18 8 25 11 25 19 C25 25 21 29 16 29 C11 29 7 25 7 20 C7 15 11 13 11.5 9 C13.5 11 14 13 14 15 C15.8 12.6 16.6 8 16 3 Z" fill="var(--fc)")
        g(v-else-if="family === 'frost'")
          path(d="M16 3 V29 M4.8 9.5 L27.2 22.5 M4.8 22.5 L27.2 9.5" fill="none" stroke="var(--fc)" stroke-width="3.4")
          path(d="M12.3 5.4 L16 8.6 L19.7 5.4 M12.3 26.6 L16 23.4 L19.7 26.6" fill="none" stroke="#fff" stroke-width="2")
        path(v-else-if="family === 'stone'" d="M16 3 L27 7 C27 18 23 25 16 29 C9 25 5 18 5 7 Z" fill="#8fc8ff")
        path(v-else-if="family === 'sky'" d="M16 5 L19.2 12.6 L27.4 13.3 L21.2 18.7 L23.1 26.7 L16 22.4 L8.9 26.7 L10.8 18.7 L4.6 13.3 L12.8 12.6 Z" fill="#ffd23a")
        g(v-else-if="family === 'void'")
          circle(cx="16" cy="16" r="13" fill="#2a1450")
          path(d="M16 5 C24 5 28 12 24 17 C21 21 14 19 15 15 C16 12 20 13 19 15" fill="none" stroke="var(--fc)" stroke-width="2.6")
          path(d="M16 27 C8 27 4 20 8 15 C11 11 18 13 17 17" fill="none" stroke="var(--fc)" stroke-width="2.6")
          circle(cx="16" cy="16" r="3.2" fill="#07030f")
        path(v-else-if="family === 'curio'" d="M19 2 L7 18 H15 L12 30 L25 13 H17 Z" fill="var(--fc)")
        g(v-else-if="family === 'tide'")
          path(d="M14 3 C17 8 22 12 22 18 C22 23 18.4 27 14 27 C9.6 27 6 23 6 18 C6 12 11 8 14 3 Z" fill="var(--fc)")
        path(v-else d="M27 5 C16 5 6 10 6 20 C6 22.5 6.7 24.4 7.8 25.8 L4.8 28.3 M7.8 25.8 C9.4 27.1 11.4 27.6 13.6 27.6 C22.6 27.6 27 17 27 5 Z" fill="var(--fc)")
    //- Tide: the heal plus on the droplet's shoulder.
    img.teg__plus(v-if="family === 'tide' && plusArt" :src="plusArt" alt="" draggable="false")
    svg.teg__plus(v-else-if="family === 'tide' && !medal" viewBox="0 0 24 24")
      path(d="M9 3 H15 V9 H21 V15 H15 V21 H9 V15 H3 V9 H9 Z" fill="#7dffb0" stroke="#0f1a30" stroke-width="2" stroke-linejoin="round")
</template>

<style scoped lang="sass">
.teg
  position: relative
  display: block
  width: 100%
  height: 100%
  pointer-events: none
  user-select: none
.teg__art, .teg__svg
  position: absolute
  inset: 0
  width: 100%
  height: 100%
  object-fit: contain
  -webkit-user-drag: none
  filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.45))
// The painted vortex is a square frame of space: crop it into a disc.
.teg__art--vortex
  inset: 6%
  width: 88%
  height: 88%
  border-radius: 50%
  object-fit: cover
  box-shadow: 0 0 0 2px #0f1a30, 0 0 10px 2px color-mix(in srgb, var(--fc) 70%, transparent)
.teg__burst
  position: absolute
  inset: -12%
  width: 124%
  height: 124%
.teg--sky .teg__art, .teg--sky .teg__svg
  inset: 14%
  width: 72%
  height: 72%
.teg__plus
  position: absolute
  right: -4%
  bottom: -2%
  width: 46%
  height: 46%
  object-fit: contain
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.5))
.teg--tide .teg__art, .teg--tide .teg__svg
  inset: 0 12% 6% 0
  width: 88%
  height: 94%
</style>
