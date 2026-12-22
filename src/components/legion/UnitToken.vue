<script setup lang="ts">
/**
 * A Merge Legions unit, as a token: the family-colour ring it stands on, its
 * portrait (the MIW fighter painting for `FAMILIES[family].forms[rank-1]`) and
 * its rank pips. Reused by the bench, the shop cards, the drag ghost, the
 * flying tokens and the recap — one look for "a unit" everywhere.
 *
 * Purely presentational and sized by its container (square). Everything
 * scales off the token's own box (container query units), so it reads the same
 * at 36 px in a HUD chip and at 120 px on a desktop bench.
 */
import { cssUrl } from '@/utils/function'
import { computed } from 'vue'
import IngredientUnit from '@/components/organisms/IngredientUnit.vue'
import { FAMILIES, maxRank, portraitTier } from '@/game/legion/families'
import { artSrc, shippedSrc } from '@/use/useArtOverrides'
import type { FamilyId } from '@/game/legion/types'

const props = withDefaults(defineProps<{
  family: FamilyId
  rank: number
  /** No idle breathing (cards, ghosts, flights). */
  still?: boolean
  /** Hide the rank pips (tiny chips). */
  noPips?: boolean
  /** Hide the ring (portrait + pips only). */
  noRing?: boolean
  /** Evil bot variant: mirrored, desaturated, violet rim (GDD §3). */
  corrupted?: boolean
}>(), { still: false, noPips: false, noRing: false, corrupted: false })

const fam = computed(() => FAMILIES[props.family])
const tier = computed(() => portraitTier(props.family, props.rank))
const capstone = computed(() => props.rank >= maxRank(props.family))
/** The capstone's crown: the painted one (`icon-crown`) once it lands. */
const crownArt = computed(() => (capstone.value ? artSrc('icon-crown') : null))
const pipCount = computed(() => Math.max(1, Math.min(8, Math.floor(props.rank))))

/** The painted Rune Forge base the unit stands on (kit sheet 9: a bronze rim,
 *  the family's enamel band and gem, a slate face lit in its colour); the drawn
 *  family-colour ring is the fallback. */
const baseArt = computed(() => shippedSrc(`images/legion/ui/bases/${props.family}.webp`))

const style = computed(() => ({
  '--fc': fam.value.color,
  '--fd': fam.value.colorDeep,
  ...(baseArt.value ? { '--base': cssUrl(baseArt.value) } : {})
}))
</script>

<template lang="pug">
  div.unit-token(
    data-ghost-size
    :class="{ 'is-capstone': capstone, 'is-corrupted': corrupted, 'is-hi': rank >= 4 }"
    :style="style"
  )
    div.ut-ring(v-if="!noRing" :class="{ 'has-art': !!baseArt }")
      div.ut-ring__gloss(v-if="!baseArt")
    div.ut-portrait
      IngredientUnit(:tier="tier" :still="still" :bare="true")
    div.ut-pips(v-if="!noPips" data-rank-pips :class="{ 'ut-pips--many': pipCount >= 6 }" :style="{ '--pips': pipCount }" aria-hidden="true")
      span.ut-pip(v-for="i in pipCount" :key="i")
    img.ut-crown.ut-crown--art(v-if="capstone && !noPips && crownArt" :src="crownArt" alt="" draggable="false")
    svg.ut-crown(v-else-if="capstone && !noPips" viewBox="0 0 24 16" aria-hidden="true")
      path(d="M2 14 L3.5 4 L8.5 9 L12 2 L15.5 9 L20.5 4 L22 14 Z" fill="#ffd23a" stroke="#5a3a00" stroke-width="1.6" stroke-linejoin="round")
</template>

<style scoped lang="sass">
.unit-token
  position: relative
  width: 100%
  height: 100%
  container-type: size
  pointer-events: none
  user-select: none
  -webkit-user-drag: none

// ── The ring: a lit disc in the family colour under the unit's feet ──
.ut-ring
  position: absolute
  left: 9%
  right: 9%
  top: 16%
  bottom: 2%
  border-radius: 50%
  background: radial-gradient(circle at 50% 36%, var(--fd) 0%, #070a14 80%)
  background: radial-gradient(circle at 50% 36%, color-mix(in srgb, var(--fc) 42%, transparent) 0%, color-mix(in srgb, var(--fd) 70%, #070a14) 72%, #05070f 100%)
  box-shadow: 0 0 0 2px var(--fc), 0 0 0 3.5px rgba(5, 8, 18, 0.85), inset 0 -6px 10px rgba(0, 0, 0, 0.45), 0 4px 8px rgba(0, 0, 0, 0.45)
.is-hi .ut-ring
  box-shadow: 0 0 0 2px var(--fc), 0 0 0 3.5px rgba(5, 8, 18, 0.85), inset 0 -6px 10px rgba(0, 0, 0, 0.45), 0 0 14px 1px color-mix(in srgb, var(--fc) 70%, transparent)
// The painted base: its own bronze rim is the ring (a little bigger than the
// drawn disc, so the rim sits where the drawn ring's edge was).
.ut-ring.has-art
  left: 5%
  right: 5%
  top: 12%
  bottom: -2%
  background: var(--base) center / 100% 100% no-repeat
  box-shadow: none
  filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.5))
.is-hi .ut-ring.has-art
  box-shadow: none
  filter: drop-shadow(0 0 6px color-mix(in srgb, var(--fc) 75%, transparent)) drop-shadow(0 3px 4px rgba(0, 0, 0, 0.5))
.ut-ring__gloss
  position: absolute
  left: 18%
  right: 18%
  top: 6%
  height: 32%
  border-radius: 50%
  background: radial-gradient(ellipse at 50% 0%, rgba(255, 255, 255, 0.32), rgba(255, 255, 255, 0) 70%)

// The painting stands ON the ring and rises out of it.
.ut-portrait
  position: absolute
  inset: -2% 4% 8% 4%
  filter: drop-shadow(0 3px 2px rgba(0, 0, 0, 0.5))
.is-corrupted .ut-portrait
  transform: scaleX(-1)
  filter: saturate(0.35) brightness(0.72) drop-shadow(0 0 3px #a64dff) drop-shadow(0 3px 2px rgba(0, 0, 0, 0.5))

// ── Rank pips: a dark pill of family-coloured gems ──
// The rank is the one thing that tells two forms of a family apart at a glance,
// so the diamonds must read at phone size: ≥ 4.5 px, an ink edge on each gem
// and a near-opaque plate with a family-colour rim (legible on any backdrop).
.ut-pips
  position: absolute
  left: 50%
  bottom: -4%
  translate: -50% 0
  display: flex
  align-items: center
  gap: 3.4cqw
  padding: max(2px, 2.4cqw) max(3px, 4cqw)
  border-radius: 999px
  background: var(--rk-rank-capsule-clear, rgba(6, 9, 20, 0.94))
  box-shadow: var(--rk-rank-capsule-clear, 0 0 0 1.5px color-mix(in srgb, var(--fc) 80%, #fff 20%), 0 2px 4px rgba(0, 0, 0, 0.6))
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.6))
  // the painted bronze rank capsule (kit 17, ui-todo UI-03), else the drawn dark pill
  border-image: var(--rk-rank-capsule) 50% 24% fill / 50% max(5px, 6cqw) stretch
.ut-pip
  width: calc(9cqw * var(--rk-rank-gem-w, 1))
  height: calc(9cqw * var(--rk-rank-gem-h, 1))
  min-width: 4.5px
  min-height: 4.5px
  rotate: var(--rk-rank-gem-rot, 45deg)
  border-radius: var(--rk-rank-gem-radius, 1.5px)
  // the painted rank gem (ui-todo UI-03, the HUD pip's art): a grey gem tinted by a
  // `color` layer, its bronze setting on top, both as the mask; else the drawn diamond
  background: var(--rk-rank-gem-top, linear-gradient(transparent, transparent)), linear-gradient(var(--fc), var(--fc)), var(--rk-rank-gem-img, linear-gradient(135deg, #fff 0%, var(--fc) 40%, var(--fd) 100%))
  background-size: 100% 100%
  background-blend-mode: normal, color, normal
  -webkit-mask: var(--rk-rank-gem-mask, none)
  mask: var(--rk-rank-gem-mask, none)
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.8), 0 0 4px color-mix(in srgb, var(--fc) 85%, transparent)
// Six to eight diamonds (the long families' capstones) stay inside the token.
.ut-pips--many
  gap: 2.4cqw
  padding: max(2px, 2cqw) max(3px, 3cqw)
  .ut-pip
    width: calc(7.4cqw * var(--rk-rank-gem-w, 1))
    height: calc(7.4cqw * var(--rk-rank-gem-h, 1))
// Touch screens (owner 2026-12-19): +80 % up to rank 5, +20 % from rank 6, as on
// the arena — but a token is one bench cell / card wide, so the plate stops at
// the token's width (rank 4–5: ≈ ×1.45 / ×1.2) instead of lying over its neighbour.
// Plate width in cqw: n gems of 9cqw rotated 45° (×1.414) + (n − 1) gaps + padding.
@media (pointer: coarse)
  .ut-pips
    scale: min(1.8, calc(100 / (var(--pips, 1) * 16.13 + 4.6)))
    transform-origin: 50% 100%
  .ut-pips--many
    scale: min(1.2, calc(100 / (var(--pips, 6) * 12.86 + 3.6)))

.ut-crown
  position: absolute
  left: 50%
  top: -6%
  width: 30cqw
  translate: -50% 0
  filter: drop-shadow(0 0 4px rgba(255, 210, 60, 0.9))
// The painted crown fills its square's lower 80 % (kit 27, 512 px): a centred 3:2 crop cut its tip and band. A 6:5
// box cropped from the top keeps it whole; lifted by its extra height so its base stays where the SVG's 3:2 sits.
.ut-crown--art
  aspect-ratio: 6 / 5
  object-fit: cover
  object-position: 50% 100%
  translate: -50% -20%
  -webkit-user-drag: none
</style>
