<script setup lang="ts">
/**
 * #17 — the evolution strip under the "NEW UNIT!" label (see `use/evolutionPath.ts`).
 *
 * Reached forms lit, the NEW one framed in gold and breathing, the NEXT one the unit's own
 * sprite filled dark with a "?" (an open loop), later ones dim. The painted kit `arrow`
 * joins them. It rides the reveal's 5 s CSS clock (`--t0` from TierRevealFx): in at ~0.6 s,
 * one form after another, out with the label at ~4.4 s. Decorative: aria-hidden.
 */
import { computed } from 'vue'
import type { FamilyId } from '@/game/legion/types'
import { FAMILIES } from '@/game/legion/families'
import { evolutionWindow } from '@/use/evolutionPath'
import { runeKitSrc } from '@/use/useRuneKit'
import IngredientUnit from '@/components/organisms/IngredientUnit.vue'

const props = defineProps<{ family: FamilyId; rank: number }>()

const slots = computed(() => evolutionWindow(props.family, props.rank))
const arrowArt = runeKitSrc('arrow')
/** kit 21: the painted strip plate and the new form's socket (CSS fallbacks below). */
const painted = !!runeKitSrc('evo-plate') && !!runeKitSrc('form-socket')
const style = computed(() => ({ '--ec': FAMILIES[props.family].color, '--ed': FAMILIES[props.family].colorDeep }))
</script>

<template lang="pug">
  div.evo(:style="style" :class="{ 'is-painted': painted }" aria-hidden="true")
    template(v-for="(s, i) in slots" :key="s.rank")
      img.evo-arrow(v-if="i > 0 && arrowArt" :src="arrowArt" alt="" draggable="false" :style="{ '--i': i - 0.5 }")
      span.evo-arrow.evo-arrow--drawn(v-else-if="i > 0" :style="{ '--i': i - 0.5 }")
      span.evo-slot(:class="'is-' + s.state" :style="{ '--i': i }")
        span.evo-unit
          IngredientUnit(:tier="s.tier" bare still)
        span.evo-q.game-text(v-if="s.state === 'next'") ?
</template>

<style scoped lang="sass">
.evo
  --sz: 34px
  display: flex
  align-items: center
  justify-content: center
  gap: 2px
  margin-top: 6px
  padding: 4px 8px
  border-radius: 999px
  background: rgba(10, 14, 24, 0.86)
  box-shadow: 0 0 0 1px rgba(224, 178, 90, 0.45), 0 0 12px 4px rgba(10, 14, 24, 0.6)
  // the reveal's 5 s clock (TierRevealFx sets --t0 on the stage root)
  animation: evo-life 5s linear both
  animation-delay: var(--t0, 0ms)

.evo-slot
  position: relative
  display: grid
  place-items: center
  width: var(--sz)
  height: var(--sz)
  flex: none
  animation: evo-pop 5s cubic-bezier(0.3, 1.4, 0.5, 1) both
  animation-delay: calc(var(--t0, 0ms) + var(--i) * 90ms)
.evo-unit
  display: block
  width: 100%
  height: 100%
.evo-slot.is-reached .evo-unit
  filter: saturate(0.85) brightness(0.95)
.evo-slot.is-new
  --sz: 46px
  border-radius: 50%
  background: radial-gradient(closest-side, color-mix(in srgb, var(--ec) 45%, transparent), transparent)
  box-shadow: 0 0 0 2px #e0b25a, 0 0 0 3px rgba(0, 0, 0, 0.7), 0 0 14px 3px color-mix(in srgb, var(--ec) 60%, transparent)
  .evo-unit
    animation: evo-breathe 1.2s ease-in-out infinite
// the open loop: the next form as a dark silhouette with a rim light and a "?"
.evo-slot.is-next
  --sz: 40px
  .evo-unit
    filter: brightness(0) drop-shadow(0 0 1.5px color-mix(in srgb, var(--ec) 90%, #fff)) drop-shadow(0 0 5px color-mix(in srgb, var(--ec) 60%, transparent))
.evo-slot.is-locked .evo-unit
  filter: brightness(0)
  opacity: 0.35
.evo-q
  position: absolute
  inset: 0
  display: grid
  place-items: center
  font-size: 22px
  line-height: 1
  color: #ffe08a
  -webkit-text-stroke: 3px #3a1d05
  paint-order: stroke fill
  text-shadow: 0 0 8px rgba(255, 200, 70, 0.8)
  animation: evo-q 1.2s ease-in-out infinite
.evo-arrow
  flex: none
  width: 12px
  height: 12px
  object-fit: contain
  opacity: 0.9
  animation: evo-pop 5s ease-out both
  animation-delay: calc(var(--t0, 0ms) + var(--i) * 90ms)
.evo-arrow--drawn
  border: solid #e0b25a
  border-width: 3px 3px 0 0
  rotate: 45deg
  width: 7px
  height: 7px

// 5 s clock: hidden until 0.55 s, in by 0.8 s, held, out between 4.3 and 4.6 s
// kit 21: the painted 3-slice plate, and the round socket behind the new form
.evo.is-painted
  background: none
  box-shadow: none
  border-style: solid
  border-color: transparent
  border-width: 0 22px
  border-image: var(--rk-evo-plate) 0 17% fill / 0 22px stretch
  padding: 6px 0
  filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.55))
  .evo-slot.is-new
    --sz: 52px
    box-shadow: none
    background: var(--rk-form-socket) center / 100% 100% no-repeat
    filter: drop-shadow(0 0 8px color-mix(in srgb, var(--ec) 70%, transparent))
    .evo-unit
      width: 74%
      height: 74%

@keyframes evo-life
  0%, 11%
    opacity: 0
    translate: 0 6px
  16%, 86%
    opacity: 1
    translate: 0 0
  92%, 100%
    opacity: 0
    translate: 0 0
@keyframes evo-pop
  0%, 12%
    scale: 0.3
    opacity: 0
  17%
    scale: 1.12
    opacity: 1
  20%, 100%
    scale: 1
    opacity: 1
@keyframes evo-breathe
  0%, 100%
    scale: 1
  50%
    scale: 1.08
@keyframes evo-q
  0%, 100%
    scale: 1
    opacity: 0.85
  50%
    scale: 1.18
    opacity: 1

@media (prefers-reduced-motion: reduce)
  .evo, .evo-slot, .evo-arrow
    animation-name: evo-life
  .evo-unit, .evo-q
    animation: none
</style>
