<script setup lang="ts">
/**
 * One-shot lesson moments, each a tiny piece of theatre with no words:
 *
 *   heart  — the lost heart CRACKS: a jagged split, shards flung out and
 *            falling. Forgiven (the first loss of the first run): the shards
 *            hover, fly back in, and the heart heals in a warm bloom.
 *   crown  — the first win: a golden spark flies from the arena up to the pip
 *            it fills, and the pip bursts with light.
 *   boss   — the first boss round: in the portal on the enemy side a dark
 *            silhouette looms, eyes glinting, before the fight is ever called.
 */
import { computed } from 'vue'
import type { Box } from '@/use/lessons/geometry'
import { boxCenter } from '@/use/lessons/geometry'
import type { MomentSpec } from '@/use/lessons/plan'
import { artSrc, shippedSrc } from '@/use/useArtOverrides'
import type { ArtKey } from '@/game/artCatalogue'
import LessonArc from '@/components/legion/lessons/LessonArc.vue'
import RevealBurst from '@/components/legion/lessons/RevealBurst.vue'

const props = defineProps<{
  moment: MomentSpec
  boxes: Record<string, Box | undefined>
  view: { w: number; h: number }
  epoch: number
  reduced?: boolean
}>()

// ── Heart ───────────────────────────────────────────────────────────────────
const heartBox = computed(() => (props.moment.kind === 'heart' ? props.boxes[props.moment.anchor] ?? null : null))
const heartStyle = computed(() => {
  const b = heartBox.value
  if (!b) return {}
  const c = boxCenter(b)
  const s = Math.max(26, Math.min(64, Math.max(b.w, b.h)))
  return { left: `${c.x}px`, top: `${c.y}px`, '--s': `${s}px`, '--c': props.moment.kind === 'heart' ? props.moment.color : '#ff5a7a' }
})
const SHARDS = [
  { dx: -30, dy: -26, rot: -140, clip: 'polygon(0 0, 100% 30%, 30% 100%)' },
  { dx: 26, dy: -32, rot: 120, clip: 'polygon(10% 0, 100% 60%, 0 100%)' },
  { dx: 36, dy: 4, rot: 200, clip: 'polygon(0 20%, 100% 0, 60% 100%)' },
  { dx: -38, dy: 8, rot: -210, clip: 'polygon(0 0, 100% 40%, 20% 100%)' },
  { dx: -14, dy: 30, rot: 90, clip: 'polygon(20% 0, 100% 100%, 0 70%)' },
  { dx: 18, dy: 28, rot: -100, clip: 'polygon(0 0, 100% 20%, 50% 100%)' },
  { dx: 2, dy: -40, rot: 160, clip: 'polygon(50% 0, 100% 100%, 0 90%)' }
]
const forgiven = computed(() => props.moment.kind === 'heart' && props.moment.variant === 'forgiven')

// ── Crown ───────────────────────────────────────────────────────────────────
const crownFrom = computed(() => (props.moment.kind === 'crown' ? props.boxes[props.moment.from] ?? null : null))
const crownTo = computed(() => (props.moment.kind === 'crown' ? props.boxes[props.moment.to] ?? null : null))
const crownSpec = computed(() => ({
  from: props.moment.kind === 'crown' ? props.moment.from : '',
  to: props.moment.kind === 'crown' ? props.moment.to : '',
  color: '#ffb000',
  color2: '#fff3c4',
  once: true as const
}))

// ── Boss ────────────────────────────────────────────────────────────────────
const portal = computed(() => props.boxes['@portal'] ?? null)
const bossArt = computed(() => (props.moment.kind === 'boss' ? artSrc(`boss-${props.moment.boss}` as ArtKey) : null))
// The painted rift (kit 24, owner 2026-12-20: the CSS "shadowy bubble" looked
// low effort). Each part falls back to the old gradient while a file is absent.
const rift = {
  core: shippedSrc('images/legion/fx/boss-rift.webp'),
  arcs: shippedSrc('images/legion/fx/boss-rift-arcs.webp'),
  smoke: shippedSrc('images/legion/fx/boss-rift-smoke.webp'),
  sparks: shippedSrc('images/legion/fx/boss-rift-sparks.webp')
}
const bossStyle = computed(() => {
  const p = portal.value
  if (!p) return {}
  const c = boxCenter(p)
  const s = Math.max(90, Math.min(260, Math.max(p.w, p.h) * 2.7, props.view.w * 0.46))
  return { left: `${c.x}px`, top: `${c.y}px`, '--s': `${s}px` }
})
</script>

<template lang="pug">
  //- ── Heart: crack → shards → (forgiven) heal ──
  div.lsn-heart(v-if="moment.kind === 'heart' && heartBox" :style="heartStyle" :class="{ 'is-forgiven': forgiven, 'is-reduced': reduced }")
    div.lsn-heart-flash
    svg.lsn-heart-crack(viewBox="0 0 100 100")
      polyline(points="52,6 44,28 60,42 43,60 57,76 49,96" pathLength="1")
    span.lsn-shard(
      v-for="(s, i) in SHARDS" :key="i"
      :style="{ '--dx': s.dx + 'px', '--dy': s.dy + 'px', '--rot': s.rot + 'deg', clipPath: s.clip, animationDelay: (0.2 + i * 0.02) + 's' }"
    )
    template(v-if="forgiven")
      div.lsn-heal-bloom
      div.lsn-heal-ring
      span.lsn-heal-plus(v-for="i in 5" :key="'p' + i" :style="{ '--x': ((i - 3) * 13) + 'px', animationDelay: (2.1 + i * 0.08) + 's' }")

  //- ── Crown path: a spark flies from the arena to the pip it fills ──
  template(v-else-if="moment.kind === 'crown' && crownFrom && crownTo")
    LessonArc(:from="crownFrom" :to="crownTo" :spec="crownSpec" :view="view" :epoch="epoch" :reduced="reduced" no-arrow)
    div.lsn-crown-delay
      RevealBurst(:box="crownTo" color="#ffc233")

  //- ── Boss: a silhouette looms in the portal ──
  div.lsn-boss(v-else-if="moment.kind === 'boss' && portal" :style="bossStyle" :class="{ 'is-reduced': reduced }")
    div.lsn-boss-portal(:class="{ 'is-painted': !!rift.core }")
      img.lsn-boss-rift(v-if="rift.core" :src="rift.core" alt="" draggable="false")
      div.lsn-boss-swirl(v-else)
    img.lsn-boss-arcs(v-if="rift.arcs" :src="rift.arcs" alt="" draggable="false")
    img.lsn-boss-sparks(v-if="rift.sparks" :src="rift.sparks" alt="" draggable="false")
    div.lsn-boss-shape
      img.lsn-boss-img(v-if="bossArt" :src="bossArt" alt="" draggable="false")
      div.lsn-boss-blob(v-else)
      span.lsn-boss-eye.l
      span.lsn-boss-eye.r
    img.lsn-boss-smoke(v-if="rift.smoke" :src="rift.smoke" alt="" draggable="false")
    div.lsn-boss-fog(v-else)
</template>

<style scoped lang="sass">
// ── Heart ────────────────────────────────────────────────────────────────
.lsn-heart
  position: absolute
  width: 0
  height: 0
  pointer-events: none
.lsn-heart-flash
  position: absolute
  left: calc(var(--s) * -0.9)
  top: calc(var(--s) * -0.9)
  width: calc(var(--s) * 1.8)
  height: calc(var(--s) * 1.8)
  border-radius: 50%
  background: radial-gradient(closest-side, rgba(255, 255, 255, 0.9), color-mix(in srgb, var(--c) 60%, transparent) 40%, transparent)
  opacity: 0
  animation: lsn-heart-flash 0.6s ease-out 0.14s both
.lsn-heart-crack
  position: absolute
  left: calc(var(--s) * -0.55)
  top: calc(var(--s) * -0.55)
  width: calc(var(--s) * 1.1)
  height: calc(var(--s) * 1.1)
  overflow: visible
  polyline
    fill: none
    stroke: #fff
    stroke-width: 6
    stroke-linejoin: round
    stroke-linecap: round
    stroke-dasharray: 1 2
    stroke-dashoffset: 1
    filter: drop-shadow(0 0 3px var(--c))
    animation: lsn-crack-draw 0.24s ease-in both, lsn-crack-fade 0.5s ease-in 1.3s forwards
.is-forgiven .lsn-heart-crack polyline
  animation: lsn-crack-draw 0.24s ease-in both, lsn-crack-heal 0.5s ease-out 2.05s forwards
.lsn-shard
  position: absolute
  left: calc(var(--s) * -0.14)
  top: calc(var(--s) * -0.14)
  width: calc(var(--s) * 0.28)
  height: calc(var(--s) * 0.28)
  background: linear-gradient(135deg, #ffd0da, var(--c) 55%, color-mix(in srgb, var(--c) 60%, #000))
  opacity: 0
  animation: lsn-shard-fall 1.3s cubic-bezier(0.2, 0.6, 0.5, 1) both
.is-forgiven .lsn-shard
  animation: lsn-shard-return 2.1s cubic-bezier(0.3, 0.7, 0.4, 1) both
.lsn-heal-bloom
  position: absolute
  left: calc(var(--s) * -1)
  top: calc(var(--s) * -1)
  width: calc(var(--s) * 2)
  height: calc(var(--s) * 2)
  border-radius: 50%
  background: radial-gradient(closest-side, rgba(255, 250, 235, 0.95), rgba(255, 190, 120, 0.7) 35%, rgba(255, 110, 150, 0.35) 60%, transparent)
  opacity: 0
  animation: lsn-heal-bloom 1.1s ease-out 2.05s both
.lsn-heal-ring
  position: absolute
  left: calc(var(--s) * -0.6)
  top: calc(var(--s) * -0.6)
  width: calc(var(--s) * 1.2)
  height: calc(var(--s) * 1.2)
  border-radius: 50%
  border: 2px solid #ffe3a3
  box-shadow: 0 0 10px 2px rgba(255, 210, 130, 0.8)
  opacity: 0
  animation: lsn-heal-ring 0.9s ease-out 2.1s both
.lsn-heal-plus
  position: absolute
  left: calc(var(--x) - 5px)
  top: -5px
  width: 10px
  height: 10px
  background: #eaffd9
  clip-path: polygon(38% 0, 62% 0, 62% 38%, 100% 38%, 100% 62%, 62% 62%, 62% 100%, 38% 100%, 38% 62%, 0 62%, 0 38%, 38% 38%)
  filter: drop-shadow(0 0 3px rgba(120, 255, 170, 0.9))
  opacity: 0
  animation: lsn-heal-plus 1.1s ease-out both
.lsn-heart.is-reduced *
  animation-duration: 0.01s !important

@keyframes lsn-heart-flash
  0%
    opacity: 0
    scale: 0.4
  30%
    opacity: 0.95
  100%
    opacity: 0
    scale: 1.2
@keyframes lsn-crack-draw
  to
    stroke-dashoffset: 0
@keyframes lsn-crack-fade
  to
    opacity: 0
@keyframes lsn-crack-heal
  0%
    stroke: #fff
  40%
    stroke: #ffe3a3
    opacity: 1
  100%
    stroke: #ffe3a3
    opacity: 0
@keyframes lsn-shard-fall
  0%
    opacity: 0
    translate: 0 0
    rotate: 0deg
  10%
    opacity: 1
  45%
    translate: var(--dx) var(--dy)
    rotate: calc(var(--rot) * 0.6)
    opacity: 1
  100%
    translate: calc(var(--dx) * 1.3) calc(var(--dy) + 46px)
    rotate: var(--rot)
    opacity: 0
@keyframes lsn-shard-return
  0%
    opacity: 0
    translate: 0 0
    rotate: 0deg
  6%
    opacity: 1
  28%
    translate: var(--dx) var(--dy)
    rotate: calc(var(--rot) * 0.6)
  62%
    translate: calc(var(--dx) * 1.08) calc(var(--dy) * 1.08 + 4px)
    rotate: calc(var(--rot) * 0.7)
    opacity: 1
  90%
    translate: 0 0
    rotate: 0deg
    opacity: 1
  100%
    translate: 0 0
    opacity: 0
@keyframes lsn-heal-bloom
  0%
    opacity: 0
    scale: 0.3
  30%
    opacity: 1
  100%
    opacity: 0
    scale: 1.35
@keyframes lsn-heal-ring
  0%
    opacity: 0.95
    scale: 0.5
  100%
    opacity: 0
    scale: 1.9
@keyframes lsn-heal-plus
  0%
    opacity: 0
    translate: 0 0
  25%
    opacity: 1
  100%
    opacity: 0
    translate: 0 -34px

// ── Crown ────────────────────────────────────────────────────────────────
// The burst waits for the spark to arrive (LessonArc lands a `once` arc at ~0.84 s).
.lsn-crown-delay :deep(.lsn-burst-flash)
  animation-delay: 0.84s
.lsn-crown-delay :deep(.lsn-burst-ring)
  animation-delay: 0.86s
.lsn-crown-delay :deep(.lsn-burst-star)
  animation-delay: 0.88s !important

// ── Boss ─────────────────────────────────────────────────────────────────
.lsn-boss
  position: absolute
  width: 0
  height: 0
  pointer-events: none
.lsn-boss-portal
  position: absolute
  left: calc(var(--s) * -0.44)
  top: calc(var(--s) * -0.64)
  width: calc(var(--s) * 0.88)
  height: calc(var(--s) * 1.22)
  border-radius: 50%
  overflow: hidden
  // A silhouette needs a bright ground: the portal's heart glows so the dark
  // shape stepping out of it reads at a glance.
  background: radial-gradient(ellipse at 50% 52%, rgba(255, 236, 255, 0.95) 0 14%, rgba(214, 150, 255, 0.92) 30%, rgba(150, 70, 255, 0.85) 48%, rgba(80, 20, 170, 0.75) 64%, rgba(30, 6, 70, 0.55) 76%, transparent 79%)
  box-shadow: 0 0 34px 10px rgba(160, 80, 255, 0.45)
  opacity: 0
  animation: lsn-boss-portal 4.4s ease-in-out both
// Painted rift: the torn oval itself carries its light; only a soft halo stays.
.lsn-boss-portal.is-painted
  overflow: visible
  border-radius: 0
  background: none
  box-shadow: none
  &::before
    content: ''
    position: absolute
    inset: 8% 4%
    border-radius: 50%
    box-shadow: 0 0 34px 12px rgba(170, 80, 255, 0.5)
.lsn-boss-rift
  position: absolute
  inset: -4% -10%
  width: 120%
  height: 108%
  object-fit: contain
  filter: drop-shadow(0 0 6px rgba(210, 140, 255, 0.8))
  animation: lsn-boss-breathe 1.6s ease-in-out infinite alternate
// The anchor is 0 px wide: the global `img { max-width: 100% }` would squash these to nothing.
.lsn-boss-arcs, .lsn-boss-sparks, .lsn-boss-smoke
  max-width: none
// An oval of lightning just outside the tear (the ring is painted round).
.lsn-boss-arcs
  position: absolute
  left: calc(var(--s) * -0.64)
  top: calc(var(--s) * -0.9)
  width: calc(var(--s) * 1.28)
  height: calc(var(--s) * 1.54)
  object-fit: fill
  opacity: 0
  animation: lsn-boss-arcs 4.4s ease-out both
.lsn-boss-sparks
  position: absolute
  left: calc(var(--s) * -0.42)
  top: calc(var(--s) * -0.16)
  width: calc(var(--s) * 0.84)
  height: calc(var(--s) * 0.64)
  object-fit: contain
  opacity: 0
  animation: lsn-boss-sparks 4.4s ease-out both
.lsn-boss-smoke
  position: absolute
  left: calc(var(--s) * -0.7)
  top: calc(var(--s) * 0.3)
  width: calc(var(--s) * 1.4)
  height: calc(var(--s) * 0.44)
  object-fit: contain
  opacity: 0
  animation: lsn-boss-fog 4.4s ease-in-out both
.lsn-boss-swirl
  position: absolute
  inset: -30%
  background: conic-gradient(from 0deg, transparent 0 18%, rgba(255, 200, 255, 0.55) 28%, transparent 40% 58%, rgba(170, 110, 255, 0.55) 68%, transparent 80%)
  -webkit-mask: radial-gradient(closest-side, transparent 40%, #000 66%, transparent 100%)
  mask: radial-gradient(closest-side, transparent 40%, #000 66%, transparent 100%)
  animation: lsn-boss-spin 3s linear infinite
.lsn-boss-shape
  position: absolute
  left: calc(var(--s) * -0.4)
  top: calc(var(--s) * -0.5)
  width: calc(var(--s) * 0.8)
  height: calc(var(--s) * 0.8)
  opacity: 0
  animation: lsn-boss-loom 4.4s cubic-bezier(0.3, 0.6, 0.3, 1) both
.lsn-boss-img
  width: 100%
  height: 100%
  object-fit: contain
  scale: -1 1
  filter: brightness(0) drop-shadow(0 0 1.5px rgba(255, 225, 255, 0.95)) drop-shadow(0 0 7px rgba(190, 110, 255, 0.9))
.lsn-boss-blob
  position: absolute
  inset: 10% 14% 0
  background: #05020c
  border-radius: 46% 46% 30% 30% / 58% 58% 22% 22%
  box-shadow: 0 0 10px 2px rgba(170, 90, 255, 0.9), 0 0 26px 8px rgba(120, 40, 220, 0.5)
.lsn-boss-eye
  position: absolute
  top: 38%
  width: 10%
  height: 6%
  border-radius: 50%
  background: radial-gradient(closest-side, #fff6f6, #ff3346 50%, rgba(255, 40, 60, 0.4) 80%, transparent)
  box-shadow: 0 0 10px 4px rgba(255, 40, 60, 0.9)
  opacity: 0
  animation: lsn-boss-eyes 4.4s ease-in-out both
  &.l
    left: 34%
  &.r
    left: 56%
.lsn-boss-fog
  position: absolute
  left: calc(var(--s) * -0.55)
  top: calc(var(--s) * 0.22)
  width: calc(var(--s) * 1.1)
  height: calc(var(--s) * 0.3)
  border-radius: 50%
  background: radial-gradient(closest-side, rgba(120, 60, 200, 0.45), transparent)
  opacity: 0
  animation: lsn-boss-fog 4.4s ease-in-out both
.lsn-boss.is-reduced
  .lsn-boss-swirl, .lsn-boss-rift
    animation: none
  .lsn-boss-arcs
    animation: lsn-boss-arcs 4.4s ease-out both
  .lsn-boss-sparks
    display: none

@keyframes lsn-boss-portal
  0%
    opacity: 0
    scale: 0.2 0.6
  14%
    opacity: 1
    scale: 1
  84%
    opacity: 1
    scale: 1
  100%
    opacity: 0
    scale: 0.3 0.8
@keyframes lsn-boss-loom
  0%, 10%
    opacity: 0
    scale: 0.66
    translate: 0 16%
  30%
    opacity: 0.94
    scale: 1
    translate: 0 0
  55%
    scale: 1.05
  80%
    opacity: 0.94
    scale: 1.02
  100%
    opacity: 0
    scale: 0.9
    translate: 0 6%
@keyframes lsn-boss-eyes
  0%, 30%
    opacity: 0
  36%, 58%
    opacity: 1
  60%, 62%
    opacity: 0.1
  64%, 80%
    opacity: 1
  94%, 100%
    opacity: 0
@keyframes lsn-boss-fog
  0%, 12%
    opacity: 0
    translate: -6% 0
  40%
    opacity: 1
  100%
    opacity: 0
    translate: 6% 0
@keyframes lsn-boss-spin
  to
    rotate: 360deg
@keyframes lsn-boss-breathe
  from
    scale: 1
  to
    scale: 1.035 1.05
// The lightning ring snaps on as the rift tears open, crackles, and fades with it.
@keyframes lsn-boss-arcs
  0%, 8%
    opacity: 0
    scale: 0.4
  16%
    opacity: 1
    scale: 1.08
  24%
    scale: 1
  70%
    opacity: 0.85
  100%
    opacity: 0
    scale: 0.9
// The tear spits sparks and stone chips once, as it opens.
@keyframes lsn-boss-sparks
  0%, 9%
    opacity: 0
    scale: 0.3
    translate: 0 10%
  15%
    opacity: 1
    scale: 1.1
  34%
    opacity: 0
    scale: 1.4
    translate: 0 -8%
  100%
    opacity: 0
</style>
