<script setup lang="ts">
/**
 * The arena's ground and sky, the enemy half's fog, and the portal the
 * opponent steps out of.
 *
 * The league's painted backdrop (`legion-arena-*`, arenaArtKey) covers
 * everything when it lands; until then a CSS scene stands in per theme — a sky
 * gradient, a distant ridge drifting for parallax, a glowing horizon band, a
 * receding ground grid and two slow haze layers. Transform / opacity-only
 * animations: the whole backdrop costs nothing per frame.
 *
 * The portal's mood comes from the battle view (`portal`): dormant in the
 * shop (breathing in fog, a boss silhouette looming inside on boss rounds),
 * `flare` as the opponent steps out, `open` during the fight, `closing` as the
 * enemies walk back into it.
 *
 * Weak devices (`lowFx`) get the portal without its glow: the breathing halo,
 * the ground spill and the light behind the painting are big blended
 * gradients repainted every frame, for a mood the painting carries alone.
 */
import { computed } from 'vue'
import { artSrc } from '@/use/useArtOverrides'
import { lowFx } from '@/use/useQuality'
import type { ArtKey } from '@/game/artCatalogue'
import type { BossId } from '@/game/legion/types'
import type { PortalState } from '@/components/legion/arena/arenaTypes'
import { PORTAL_POS, bossArt } from '@/components/legion/arena/arenaLook'

const props = withDefaults(defineProps<{
  artKey: ArtKey
  portal?: PortalState
  /** Boss round: the portal burns red. */
  boss?: boolean
  /** A looming boss shape inside the dormant portal. */
  bossSilhouette?: BossId | null
}>(), { portal: 'dormant', boss: false, bossSilhouette: null })

const art = computed(() => artSrc(props.artKey))
const portalArt = computed(() => artSrc('arena-portal'))
const silhouetteArt = computed(() => (props.bossSilhouette ? artSrc(bossArt(props.bossSilhouette)) : null))
const theme = computed(() => props.artKey.replace('legion-arena-', ''))
const portalStyle = { left: `${PORTAL_POS.x}%`, top: `${PORTAL_POS.y}%` }
</script>

<template lang="pug">
  div.ab(:class="['ab-theme-' + theme, 'ab-portal-' + portal, { 'ab-boss': boss, 'ab-painted': !!art, 'ab-weak': lowFx }]")
    //- ── Painted backdrop, or the CSS scene ──
    div.ab-art(v-if="art" :style="{ backgroundImage: 'url(' + art + ')' }")
    template(v-else)
      div.ab-sky
      div.ab-stars
      div.ab-far
      div.ab-horizon
      div.ab-ground
        div.ab-grid
      div.ab-haze.ab-haze-1
      div.ab-haze.ab-haze-2
    //- ── Enemy half: fog + portal ──
    div.ab-fog.ab-fog-1
    div.ab-fog.ab-fog-2
    div.ab-portal(:style="portalStyle")
      template(v-if="!lowFx")
        div.ab-portal-spill
        div.ab-portal-halo
      div.ab-portal-oval
        img.ab-portal-img(v-if="portalArt" :src="portalArt" alt="" draggable="false")
        template(v-else)
          div.ab-portal-core
          div.ab-portal-swirl
      div.ab-portal-flash
      div.ab-silhouette(v-if="bossSilhouette && portal === 'dormant'")
        img(v-if="silhouetteArt" :src="silhouetteArt" alt="" draggable="false")
        div.ab-silhouette-blob(v-else)
    //- A veil of fog drifting IN FRONT of the sleeping rift.
    div.ab-fog.ab-fog-front
    div.ab-vignette
</template>

<style scoped lang="sass">
.ab
  position: absolute
  inset: 0
  // Its own layer UNDER the line / battle views (the portal's z stays inside).
  z-index: 0
  overflow: hidden
  pointer-events: none
  // Theme palette (overridden per league below).
  --sky1: #0b1026
  --sky2: #26345c
  --hz: #7fb2ff
  --g1: #1f2a44
  --g2: #0a0f1d
  --grid: rgba(160, 200, 255, 0.07)
  --ridge: #121a33
  --haze: rgba(120, 160, 230, 0.12)
  --fog: rgba(70, 40, 110, 0.55)
  background: var(--g2)

.ab-theme-ember
  --sky1: #1a070b
  --sky2: #5a1a12
  --hz: #ff8a3a
  --g1: #3a1a12
  --g2: #140806
  --grid: rgba(255, 140, 60, 0.07)
  --ridge: #2a0e0a
  --haze: rgba(255, 110, 40, 0.1)
  --fog: rgba(80, 20, 30, 0.55)
.ab-theme-frost
  --sky1: #07142a
  --sky2: #22457a
  --hz: #c4ecff
  --g1: #1d3452
  --g2: #081424
  --grid: rgba(190, 235, 255, 0.08)
  --ridge: #12264a
  --haze: rgba(190, 230, 255, 0.12)
  --fog: rgba(50, 60, 120, 0.5)
.ab-theme-stone
  --sky1: #14110e
  --sky2: #4a3d2f
  --hz: #ffcf8a
  --g1: #3a3027
  --g2: #120f0b
  --grid: rgba(255, 220, 160, 0.06)
  --ridge: #221c16
  --haze: rgba(255, 210, 150, 0.08)
  --fog: rgba(60, 40, 70, 0.5)
.ab-theme-void
  --sky1: #06020f
  --sky2: #2a1050
  --hz: #b98bff
  --g1: #1c1030
  --g2: #07040e
  --grid: rgba(190, 150, 255, 0.08)
  --ridge: #130a24
  --haze: rgba(170, 120, 255, 0.1)
  --fog: rgba(60, 20, 90, 0.6)
.ab-theme-boss
  --sky1: #120304
  --sky2: #4a0c0e
  --hz: #ff4a3a
  --g1: #2c0c0c
  --g2: #0c0303
  --grid: rgba(255, 90, 70, 0.07)
  --ridge: #1e0606
  --haze: rgba(255, 60, 40, 0.1)
  --fog: rgba(90, 10, 20, 0.6)

// ── Painted ──
// The paintings are 3:2 with a flat ground band. The units' feet stand
// between y 34% and 70% of the arena, so each painting is FITTED to put its
// ground band there at every arena aspect (portrait ≈ 0.8–1.2, landscape ≈ 2):
//   --fit-h  painting height as a % of the arena height (≥ cover: width never
//            drops below the arena's, see max() below);
//   --fit-y  vertical anchor of the painting inside the arena.
// Frost / void / boss paint their horizon at ≈ 25% → a plain cover, centred.
// Ember / stone paint theirs at ≈ 50% → scaled 1.5× and anchored low, which
// lifts that horizon to ≈ 26% of the arena. (Retune here if a painting is redone.)
.ab-art
  position: absolute
  inset: 0
  --fit-h: 100
  --fit-y: 50%
  background-repeat: no-repeat
  background-size: max(100cqw, calc(var(--fit-h) * 1.5cqh)) auto
  background-position: center var(--fit-y)
.ab-theme-ember .ab-art, .ab-theme-stone .ab-art
  --fit-h: 150
  --fit-y: 98%

// ── CSS scene (horizon at 27%) ──
.ab-sky
  position: absolute
  inset: 0 0 60% 0
  background: linear-gradient(180deg, var(--sky1) 0%, var(--sky2) 100%)
.ab-stars
  position: absolute
  inset: 0 0 70% 0
  opacity: 0.55
  background-image: radial-gradient(1px 1px at 12% 30%, #fff 50%, transparent 51%), radial-gradient(1px 1px at 28% 62%, #fff 50%, transparent 51%), radial-gradient(1.5px 1.5px at 47% 22%, #fff 50%, transparent 51%), radial-gradient(1px 1px at 66% 48%, #fff 50%, transparent 51%), radial-gradient(1px 1px at 83% 18%, #fff 50%, transparent 51%), radial-gradient(1.5px 1.5px at 92% 58%, #fff 50%, transparent 51%)
  display: none
.ab-theme-void .ab-stars, .ab-theme-frost .ab-stars
  display: block
.ab-far
  position: absolute
  left: -10%
  width: 140%
  top: 12%
  height: 17%
  background: var(--ridge)
  clip-path: polygon(0% 100%, 0% 62%, 5% 48%, 9% 58%, 14% 34%, 19% 52%, 24% 40%, 29% 60%, 34% 30%, 40% 55%, 45% 44%, 51% 64%, 56% 36%, 61% 50%, 66% 26%, 72% 54%, 77% 42%, 82% 60%, 87% 38%, 92% 56%, 96% 46%, 100% 60%, 100% 100%)
  opacity: 0.9
  animation: ab-drift 70s ease-in-out infinite alternate
.ab-horizon
  position: absolute
  left: -5%
  right: -5%
  top: 21%
  height: 12%
  background: radial-gradient(ellipse 60% 100% at 50% 50%, color-mix(in srgb, var(--hz) 55%, transparent) 0%, color-mix(in srgb, var(--hz) 18%, transparent) 45%, transparent 75%)
  filter: blur(2px)
  animation: ab-glow 6s ease-in-out infinite alternate
.ab-ground
  position: absolute
  left: 0
  right: 0
  top: 27%
  bottom: 0
  background: linear-gradient(180deg, color-mix(in srgb, var(--hz) 22%, var(--g1)) 0%, var(--g1) 18%, var(--g2) 100%)
  overflow: hidden
  perspective: 280px
  &::before
    // A light pool where the two lines meet.
    content: ''
    position: absolute
    left: 20%
    right: 20%
    top: 18%
    bottom: 10%
    background: radial-gradient(ellipse at center, color-mix(in srgb, var(--hz) 12%, transparent) 0%, transparent 70%)
.ab-grid
  position: absolute
  left: -60%
  right: -60%
  top: 0
  height: 170%
  transform-origin: 50% 0
  transform: rotateX(62deg)
  background-image: repeating-linear-gradient(90deg, var(--grid) 0 1.5px, transparent 1.5px 6%), repeating-linear-gradient(0deg, var(--grid) 0 1.5px, transparent 1.5px 9%)
  mask-image: linear-gradient(180deg, transparent 0%, #000 18%, #000 70%, transparent 100%)
  -webkit-mask-image: linear-gradient(180deg, transparent 0%, #000 18%, #000 70%, transparent 100%)
.ab-haze
  position: absolute
  left: -30%
  width: 160%
  border-radius: 50%
  background: radial-gradient(ellipse at center, var(--haze) 0%, transparent 70%)
  will-change: transform
.ab-haze-1
  top: 18%
  height: 22%
  animation: ab-haze 26s ease-in-out infinite alternate
.ab-haze-2
  top: 58%
  height: 30%
  opacity: 0.7
  animation: ab-haze 38s ease-in-out -12s infinite alternate-reverse

// ── Enemy half fog ──
.ab-fog
  position: absolute
  top: 8%
  bottom: 0
  left: 52%
  right: -30%
  border-radius: 40%
  background: radial-gradient(ellipse at 40% 50%, var(--fog) 0%, color-mix(in srgb, var(--fog) 40%, transparent) 45%, transparent 72%)
  transition: opacity 0.8s ease
  will-change: transform
.ab-fog-1
  animation: ab-fog 18s ease-in-out infinite alternate
.ab-fog-2
  top: 30%
  left: 58%
  opacity: 0.7
  animation: ab-fog 24s ease-in-out -9s infinite alternate-reverse
.ab-portal-flare .ab-fog, .ab-portal-open .ab-fog
  opacity: 0.35
// The paintings bring their own hazy approach on the right: lighter fog on top.
.ab-painted .ab-fog
  opacity: 0.55
.ab-painted.ab-portal-flare .ab-fog, .ab-painted.ab-portal-open .ab-fog
  opacity: 0.18
.ab-portal-flare .ab-fog-2, .ab-portal-open .ab-fog-2
  opacity: 0.25

// ── Portal: the round vortex, squashed into a standing oval rift ──
.ab-portal
  position: absolute
  width: clamp(96px, 40cqmin, 260px)
  height: clamp(96px, 40cqmin, 260px)
  transform: translate(-50%, -52%) scale(0.62)
  opacity: 0.6
  transition: transform 0.6s cubic-bezier(0.3, 1.2, 0.4, 1), opacity 0.6s ease, filter 0.6s ease
  z-index: 2
.ab-portal-oval
  position: absolute
  inset: 0
  border-radius: 50%
  // A disc seen edge-on: the spin below reads as a standing, swirling rift.
  transform: scaleX(0.6)
  // The mythic glow starts INSIDE the painting: its spiral arms leave
  // transparent gaps from ~85 % of the radius out, so a rim shadow on the box
  // edge left them see-through. This light sits behind the painting, solid to
  // 0.8 of its radius, and fades out well past the rim.
  &::before
    content: ''
    position: absolute
    inset: -25%
    border-radius: 50%
    // 53 % = 0.8 of the painting's radius, 67 % = its rim (the box is 1.5×)
    background: radial-gradient(closest-side, rgba(40, 110, 230, 0.95) 0%, rgba(60, 140, 255, 0.9) 53%, rgba(110, 190, 255, 0.5) 67%, rgba(110, 190, 255, 0.16) 84%, transparent 100%)
    animation: ab-breathe 3.2s ease-in-out infinite
.ab-portal-img
  position: absolute
  inset: 0
  width: 100%
  height: 100%
  object-fit: contain
  filter: saturate(1.15) brightness(1.1)
  animation: ab-spin 7s linear infinite
.ab-portal-core
  position: absolute
  inset: 0
  border-radius: 50%
  background: radial-gradient(circle at 50% 50%, #06122a 0%, #1e4f9e 40%, #57b6ff 70%, rgba(160, 220, 255, 0.4) 90%)
.ab-portal-swirl
  position: absolute
  inset: -20%
  background: conic-gradient(from 0deg, transparent 0deg, rgba(200, 240, 255, 0.6) 50deg, transparent 120deg, rgba(120, 190, 255, 0.5) 200deg, transparent 280deg)
  animation: ab-spin 3s linear infinite
  mix-blend-mode: screen
.ab-portal-halo
  position: absolute
  inset: -12% 10%
  border-radius: 50%
  background: radial-gradient(ellipse at center, rgba(90, 170, 255, 0.35) 0%, rgba(90, 170, 255, 0.12) 45%, transparent 70%)
  animation: ab-breathe 3.2s ease-in-out infinite
.ab-portal-spill
  // Light the portal throws on the ground under it.
  position: absolute
  left: -20%
  right: -20%
  bottom: -8%
  height: 22%
  border-radius: 50%
  background: radial-gradient(ellipse at center, rgba(110, 190, 255, 0.45) 0%, transparent 70%)
.ab-portal-flash
  position: absolute
  inset: -20% 0%
  border-radius: 50%
  background: radial-gradient(circle, rgba(255, 255, 255, 0.95) 0%, rgba(180, 225, 255, 0.6) 30%, transparent 65%)
  opacity: 0

// Boss rounds: the rift burns red (the painting and its light are re-tinted;
// the rim glow is set red directly — a hue-rotate would turn it green).
.ab-boss .ab-portal-img, .ab-boss .ab-portal-core, .ab-boss .ab-portal-swirl, .ab-boss .ab-portal-halo, .ab-boss .ab-portal-spill
  filter: hue-rotate(150deg) saturate(1.5)
.ab-boss .ab-portal-oval::before
  background: radial-gradient(closest-side, rgba(150, 20, 20, 0.95) 0%, rgba(220, 40, 30, 0.9) 53%, rgba(255, 90, 60, 0.5) 67%, rgba(255, 90, 60, 0.16) 84%, transparent 100%)

// Weak devices: no light behind the painting either (the halo and spill are
// not rendered at all).
.ab-weak .ab-portal-oval::before
  content: none

// States
.ab-portal-dormant .ab-portal
  animation: ab-dormant 3.6s ease-in-out infinite
.ab-portal-dormant .ab-portal-oval
  filter: saturate(0.7) brightness(0.8)
.ab-fog-front
  top: 26%
  bottom: 18%
  left: 62%
  right: -10%
  z-index: 3
  opacity: 0.75
  animation: ab-fog 21s ease-in-out -5s infinite alternate
.ab-portal-flare .ab-fog-front, .ab-portal-open .ab-fog-front, .ab-portal-closing .ab-fog-front
  opacity: 0
.ab-portal-flare .ab-portal
  transform: translate(-50%, -52%) scale(1)
  opacity: 1
  filter: brightness(1.25)
.ab-portal-flare .ab-portal-flash
  animation: ab-flash 0.7s ease-out forwards
.ab-portal-open .ab-portal
  transform: translate(-50%, -52%) scale(0.86)
  opacity: 0.72
.ab-portal-closing .ab-portal
  transform: translate(-50%, -52%) scale(0.5)
  opacity: 0.5
  transition-duration: 0.9s

// Boss silhouette looming inside the dormant rift.
.ab-silhouette
  position: absolute
  left: 50%
  top: 56%
  width: 78%
  aspect-ratio: 1
  transform: translate(-50%, -50%)
  animation: ab-loom 3.6s ease-in-out infinite
  img
    width: 100%
    height: 100%
    object-fit: contain
    // enemy side: the painting faces right on disk
    scale: -1 1
    filter: brightness(0) drop-shadow(0 0 2px rgba(255, 60, 50, 0.95)) drop-shadow(0 0 10px rgba(255, 20, 20, 0.7))
    opacity: 0.9
.ab-silhouette-blob
  width: 100%
  height: 100%
  border-radius: 45% 45% 30% 30%
  background: #000
  box-shadow: 0 0 12px rgba(255, 30, 30, 0.8)

.ab-vignette
  position: absolute
  inset: 0
  background: radial-gradient(ellipse 80% 90% at 50% 55%, transparent 55%, rgba(0, 0, 0, 0.55) 100%)

@keyframes ab-drift
  from
    transform: translateX(0)
  to
    transform: translateX(-12%)
@keyframes ab-haze
  from
    transform: translateX(-6%)
  to
    transform: translateX(8%)
@keyframes ab-fog
  from
    transform: translateX(-4%) scale(1)
  to
    transform: translateX(5%) scale(1.08)
@keyframes ab-glow
  from
    opacity: 0.75
  to
    opacity: 1
@keyframes ab-spin
  to
    rotate: 360deg
@keyframes ab-breathe
  0%, 100%
    opacity: 0.7
    scale: 0.96
  50%
    opacity: 1
    scale: 1.05
@keyframes ab-dormant
  0%, 100%
    transform: translate(-50%, -52%) scale(0.6)
    opacity: 0.55
  50%
    transform: translate(-50%, -52%) scale(0.66)
    opacity: 0.72
@keyframes ab-flash
  0%
    opacity: 0
    transform: scale(0.3)
  25%
    opacity: 1
  100%
    opacity: 0
    transform: scale(1.4)
@keyframes ab-loom
  0%, 100%
    transform: translate(-50%, -50%) scale(0.94)
    opacity: 0.8
  50%
    transform: translate(-50%, -54%) scale(1.03)
    opacity: 1

@media (prefers-reduced-motion: reduce)
  .ab-far, .ab-haze, .ab-fog, .ab-portal-img, .ab-portal-swirl, .ab-portal-halo, .ab-silhouette, .ab-horizon
    animation: none
  .ab-portal-dormant .ab-portal
    animation: none
    transform: translate(-50%, -52%) scale(0.62)
</style>
