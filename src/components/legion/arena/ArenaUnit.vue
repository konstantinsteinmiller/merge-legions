<script setup lang="ts">
/**
 * One unit as the arena draws it — the SAME component in the shop's line view
 * and in the battle, so a unit never visibly "swaps" when the fight begins.
 *
 *   • fighters wear their portrait (`IngredientUnit`, bare — rank pips replace
 *     MIW's tier badge), walkers / bosses their MIW painting (`EnemyUnit`'s
 *     vector drawing while a painting is missing);
 *   • mirrored to face `facing`; enemy fighters are either a bot's CORRUPTED
 *     elemental (desaturated, darkened, violet rim, red eye-glint — the
 *     `#lg-corrupt` SVG filter from ArenaFilters) or a real player's GHOST
 *     (crimson rim);
 *   • `battle` adds the HP bar and every status overlay. The battle view never
 *     re-renders this component per frame: it writes transforms / HP straight
 *     to the DOM and toggles `st-*` classes on the root when a status changes.
 *
 * The anchor is the FEET: the parent translates this box's (0,0) to the unit's
 * ground point; `.au` offsets itself so 88% of its height sits on it.
 *
 * Status overlays draw their painting once it lands (the `legion-status-sprites`
 * set: flame, poison bubble, ice frame, shield bubble, stun star) in the same
 * boxes with the same transform / opacity animations; the CSS shapes stay the
 * fallback. Only static filters — nothing animates a filter per frame here.
 */
import { cssUrl } from '@/utils/function'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import IngredientUnit from '@/components/organisms/IngredientUnit.vue'
import EnemyUnit from '@/components/organisms/EnemyUnit.vue'
import { artSrc, shippedSrc } from '@/use/useArtOverrides'
import { FAMILIES } from '@/game/legion/families'
import type { FamilyId, Side, UnitLook } from '@/game/legion/types'
import {
  lookArtKey, isMirrored, lookVariant, familyColor, familyColorDeep, WALKER_FALLBACK, bossWave
} from '@/components/legion/arena/arenaLook'

const props = withDefaults(defineProps<{
  look: UnitLook
  family?: FamilyId | null
  rank?: number
  side?: Side
  facing?: 1 | -1
  summoned?: boolean
  /** Battle mode: HP bar + status overlays. */
  battle?: boolean
  /** Rank pips under the feet. */
  pips?: boolean
  /** A merge on the line made this unit (a fresh uid, so a fresh component): the rank it came
   *  from, and an id per merge. Plays the rank-up once (LineView sets it). */
  rankUp?: { from: number; id: number } | null
  /** Family ground ring. */
  ring?: boolean
  /** Render size multiplier (bosses ≈2). */
  scale?: number
  /**
   * Where the rank pips are SEEN (owner 2026-12-21, phone portrait: a unit one row lower covered the pips of
   * the one above — every slot is its own stacking context). `ghost`: this unit keeps its pip row invisible
   * (the lessons still read its geometry, the rank-up celebration still plays here); `only`: a copy that draws
   * nothing but the pips (and their rank-up), laid by LineView in a layer above every unit.
   */
  pipsMode?: 'all' | 'ghost' | 'only'
}>(), { family: null, rank: 1, side: 'player', facing: 1, summoned: false, battle: false, pips: true, ring: true, scale: 1, pipsMode: 'all' })

const bitmap = computed(() => artSrc(lookArtKey(props.look)))
const mirrored = computed(() => isMirrored(props.look, props.facing))
const variant = computed(() => lookVariant(props.look, props.side))
const enemyKind = computed(() => (props.look.kind === 'walker' ? WALKER_FALLBACK[props.look.walker] : 'boss'))
const bossWaveNum = computed(() => (props.look.kind === 'boss' ? bossWave(props.look.boss) : 0))
const wingsArt = computed(() => (props.battle ? artSrc('revive-wings') : null))
const crestArt = computed(() => (props.battle ? artSrc('spell-defender') : null))
const statusArt = computed(() => (props.battle
  ? {
      flame: artSrc('status-flame'),
      bubble: artSrc('status-bubble'),
      ice: artSrc('status-ice'),
      shield: artSrc('status-shield'),
      stun: artSrc('status-stun')
    }
  : null))

/** Ring / pip colour: the family's, or a side colour for walkers & bosses. */
const color = computed(() => {
  if (props.family) return familyColor(props.family)
  return props.side === 'enemy' ? '#ff5a5a' : '#8fd3ff'
})
const colorDeep = computed(() => (props.family ? familyColorDeep(props.family) : '#3a0c10'))

// Every unit bobs on its own phase so a line never breathes in lock-step.
const bobDelay = `${(-Math.random() * 2.4).toFixed(2)}s`

const rootClass = computed(() => [
  `au-${props.look.kind}`,
  `au-side-${props.side}`,
  `au-v-${variant.value}`,
  { 'au-summoned': props.summoned, 'au-battle': props.battle, 'au--pips-ghost': props.pipsMode === 'ghost', 'au--pips-only': props.pipsMode === 'only' }
])
const rootStyle = computed<Record<string, string>>(() => ({
  '--fc': color.value,
  '--fcd': colorDeep.value,
  '--scale': String(props.scale),
  '--bob-delay': bobDelay
}))
// The painted ground sigil: the family's (kit sheet 10), or for a summon, a
// family-less monster or a boss its own (kit sheet 14, 2026-12-15); the drawn
// ring stays as the fallback when the file is absent.
// A fusion has no sigil of its own: it stands on BOTH parents' sigils, the second inside the first and
// turning the other way, as the battle canvas draws it (owner 2026-12-26: the shop still drew an ellipse).
const sigils = computed<string[]>(() => {
  const parents = props.family && !props.summoned ? FAMILIES[props.family].parents : undefined
  const names = parents ?? [props.summoned ? 'summon' : props.family ?? (props.look.kind === 'boss' ? 'boss' : 'monster')]
  return names.flatMap((n) => shippedSrc(`images/legion/ui/ground/${n}.webp`) ?? [])
})
// Built HERE, not in the template: a template wrote `url(&quot;…&quot;)` inside a JS
// string, where entities are not decoded — the build shipped the literal `&quot;`
// and the browser fetched `…/&quot;./images/legion/ui/ground/ember.webp&quot;`
// (CrazyGames QA: "Missing resource detected", 2026-12-16).
const sigilStyle = (src: string): Record<string, string> => ({ '--sigil': cssUrl(src) })
const pipCount = computed(() => (props.pips && props.family ? Math.max(0, Math.min(8, Math.floor(props.rank))) : 0))

// ── Rank-up (owner 2026-12-16): a merge on the line raised this unit's rank. The old
// row tumbles off to the sides, the new diamonds pop in one by one, and a short warm
// celebration leaves the unit: a gold halo, a ring of firework streaks and a few painted
// twinkle stars — a dozen elements, transform / opacity only, gone in under a second.
const RANKUP_MS = 900
const oldPips = ref(0)
const rankUps = ref(0)
let rankUpTimer = 0
const reducedMotion = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
watch(() => props.rankUp?.id ?? 0, (id) => {
  const from = props.rankUp?.from ?? 0
  if (!id || props.battle || !props.pips || !props.family || from <= 0 || from >= props.rank) return
  rankUps.value++
  if (reducedMotion) return
  oldPips.value = Math.max(0, Math.min(8, Math.floor(from)))
  window.clearTimeout(rankUpTimer)
  rankUpTimer = window.setTimeout(() => { oldPips.value = 0 }, RANKUP_MS)
}, { immediate: true })
onBeforeUnmount(() => window.clearTimeout(rankUpTimer))
const goldStar = shippedSrc('images/legion/icons/star.webp')
const rankUpArt = {
  // the painted gold star (the twinkle, washed gold, while it is absent)
  star: goldStar ?? shippedSrc('images/legion/fx/spark.webp'),
  starIsGold: !!goldStar
}
/** The painted stars: angle (deg, 0 = up), delay (s), size (× unit). They start OUTSIDE the
 *  silhouette (never over the face) and drift outward. */
const RANKUP_STARS = [[-72, 0.16, 0.22], [-32, 0.22, 0.18], [32, 0.19, 0.2], [72, 0.25, 0.17]] as const
</script>

<template lang="pug">
  div.au(:class="rootClass" :style="rootStyle")
    div.au-shadow
    template(v-if="ring && sigils.length")
      div.au-sigil(v-for="(src, i) in sigils" :key="src" :class="{ 'is-inner': i > 0 }" :style="sigilStyle(src)")
    div.au-ring(v-else-if="ring")
    template(v-if="battle")
      div.au-slow-ring
      div.au-taunt-ring
      div.au-warcry
      img.au-wings(v-if="wingsArt" :src="wingsArt" alt="" draggable="false")
    div.au-lunge
      div.au-bob
        div.unit-body.au-body
          div.au-art(:class="{ 'au-mirror': mirrored }")
            IngredientUnit(v-if="look.kind === 'fighter'" :tier="look.tier" :still="true" :bare="true")
            img.au-img(v-else-if="bitmap" :src="bitmap" alt="" draggable="false")
            EnemyUnit(v-else :kind="enemyKind" :boss-wave="bossWaveNum")
      template(v-if="battle")
        div.au-burn
          template(v-if="statusArt?.flame")
            img.au-flame.au-flame--art(v-for="i in 3" :key="i" :src="statusArt.flame" alt="" draggable="false")
          template(v-else)
            span.au-flame
            span.au-flame
            span.au-flame
        div.au-poison
          template(v-if="statusArt?.bubble")
            img.au-bubble.au-bubble--art(v-for="i in 3" :key="i" :src="statusArt.bubble" alt="" draggable="false")
          template(v-else)
            span.au-bubble
            span.au-bubble
            span.au-bubble
        img.au-ice.au-ice--art(v-if="statusArt?.ice" :src="statusArt.ice" alt="" draggable="false")
        div.au-ice(v-else)
        img.au-shield.au-shield--art(v-if="statusArt?.shield" :src="statusArt.shield" alt="" draggable="false")
        div.au-shield(v-else)
        div.au-stun
          span.au-stun-row(v-if="statusArt?.stun")
            img(v-for="i in 3" :key="i" :src="statusArt.stun" alt="" draggable="false")
          svg(v-else viewBox="0 0 60 20")
            path(v-for="i in 3" :key="i" :transform="`translate(${(i - 1) * 20 + 10} 10)`" d="M0 -8 L2.4 -2.4 L8 -2.4 L3.6 1.2 L5.2 7 L0 3.6 L-5.2 7 L-3.6 1.2 L-8 -2.4 L-2.4 -2.4 Z" fill="#ffe86a" stroke="#6a4a00" stroke-width="1.2")
        div.au-mark
          svg.au-mark-outer(viewBox="0 0 100 100")
            circle(cx="50" cy="50" r="46" fill="none" stroke="#ff2d4a" stroke-width="3.2" stroke-dasharray="15 6")
            path(
              v-for="a in [0, 90, 180, 270]" :key="a"
              d="M50 1.5 L53.5 6.5 L50 11.5 L46.5 6.5 Z" fill="#ff6a78" stroke="#3a0208" stroke-width="1"
              :transform="`rotate(${a + 45} 50 50)`"
            )
          svg.au-mark-inner(viewBox="0 0 100 100")
            circle(cx="50" cy="50" r="33" fill="none" stroke="#ff6a78" stroke-width="2.2")
            path(d="M50 9 V23 M50 77 V91 M9 50 H23 M77 50 H91" stroke="#ff2d4a" stroke-width="4.5" stroke-linecap="round")
        img.au-crest(v-if="crestArt" :src="crestArt" alt="" draggable="false")
    div.au-pips(v-if="pipCount > 0" data-rank-pips :key="'pips-' + rankUps" :class="{ 'is-rankup': oldPips > 0, 'is-high': rank >= 6 }")
      span.au-pip(v-for="i in pipCount" :key="i" :style="{ '--i': i - 1 }")
    //- Rank-up: the old row falling away, and the celebration off the unit.
    div.au-pips.au-pips--old(v-if="oldPips > 0" :key="'old-' + rankUps" aria-hidden="true" :class="{ 'is-high': oldPips >= 6 }")
      span.au-pip(v-for="i in oldPips" :key="i" :style="{ '--i': i - 1, '--dir': i - (oldPips + 1) / 2 < 0 ? -1 : 1 }")
    div.au-rankup(v-if="oldPips > 0" :key="'cel-' + rankUps" aria-hidden="true")
      span.au-rankup-streak(v-for="k in 8" :key="'s' + k" :style="{ '--a': (k * 45 - 22.5) + 'deg', '--d': (0.12 + (k % 3) * 0.03) + 's' }")
      template(v-if="rankUpArt.star")
        img.au-rankup-star(
          v-for="(s, k) in RANKUP_STARS" :key="'t' + k" :src="rankUpArt.star" alt="" draggable="false"
          :class="{ 'is-gold': rankUpArt.starIsGold }"
          :style="{ '--a': s[0] + 'deg', '--d': s[1] + 's', '--s': s[2] }"
        )
    div.au-hp(v-if="battle")
      div.au-hp-groove
        div.au-hp-shield
        div.au-hp-fill
        span.au-hp-marks
</template>

<style scoped lang="sass">
// The arena root defines --u (one unit's box edge, container-relative).
.au
  position: absolute
  left: 0
  top: 0
  width: calc(var(--u, 56px) * var(--scale, 1))
  height: calc(var(--u, 56px) * var(--scale, 1))
  transform: translate(-50%, -88%)
  isolation: isolate
  pointer-events: none
  user-select: none
  -webkit-user-select: none

// ── Ground: soft shadow + family ring (centred on the feet, 88%) ──
.au-shadow
  position: absolute
  left: 50%
  top: 88%
  width: 74%
  height: 18%
  transform: translate(-50%, -50%)
  border-radius: 50%
  background: radial-gradient(ellipse at center, rgba(0, 0, 0, 0.55) 0%, rgba(0, 0, 0, 0.25) 45%, rgba(0, 0, 0, 0) 72%)
  z-index: -2
.au-ring
  position: absolute
  left: 50%
  top: 88%
  width: 84%
  height: 22%
  transform: translate(-50%, -50%)
  border-radius: 50%
  border: 2px solid var(--fc)
  background: radial-gradient(ellipse at center, color-mix(in srgb, var(--fc) 35%, transparent) 0%, transparent 70%)
  box-shadow: 0 0 8px color-mix(in srgb, var(--fc) 70%, transparent), inset 0 0 6px color-mix(in srgb, var(--fc) 60%, transparent)
  opacity: 0.8
  z-index: -1
.au-walker .au-ring, .au-boss .au-ring
  opacity: 0.45
// The painted sigil: a square disc, turned, then flattened onto the ground
// (transform order: rotate first, then the squash), so it reads as a rune
// circle lying under the unit. A full turn in 24 s; foes turn the other way.
.au-sigil
  position: absolute
  left: 50%
  top: 88%
  width: 100%
  aspect-ratio: 1
  transform: translate(-50%, -50%) scaleY(0.3)
  opacity: 0.9
  z-index: -1
  pointer-events: none
  &::before
    content: ''
    position: absolute
    inset: 0
    background: var(--sigil) center / contain no-repeat
    animation: au-sigil-turn 24s linear infinite
// a fusion's second sigil: inside the first, turning against it
.au-sigil.is-inner
  width: 74%
  &::before
    animation-duration: 18s
    animation-direction: reverse
.au-side-enemy .au-sigil::before
  animation-direction: reverse
.au-side-enemy .au-sigil.is-inner::before
  animation-direction: normal
.au-walker .au-sigil, .au-boss .au-sigil
  opacity: 0.5
@keyframes au-sigil-turn
  to
    transform: rotate(360deg)
:global(html.fx-calm .au-sigil::before)
  animation: none

.au-lunge, .au-bob, .au-body, .au-art
  position: absolute
  inset: 0
.au-lunge
  will-change: transform
.au-art
  transform-origin: 50% 88%
.au-mirror
  transform: scaleX(-1)
.au-img
  display: block
  width: 100%
  height: 100%
  object-fit: contain
  -webkit-user-drag: none

// ── Idle bob / march ──
.au-bob
  transform-origin: 50% 88%
  animation: au-idle 2.4s ease-in-out infinite
  animation-delay: var(--bob-delay, 0s)
// `is-moving` / `st-*` are toggled on the battle view's entity wrapper.
.is-moving .au-bob
  animation: au-march 0.5s ease-in-out infinite
// Weak devices (useQuality `fxCalm`): units stand still between battles (the
// battle draws its own on the canvas).
:global(html.fx-calm .au-bob)
  animation: none
@keyframes au-idle
  0%, 100%
    transform: translateY(0) scale(1, 1)
  50%
    transform: translateY(-3%) scale(0.985, 1.025)
@keyframes au-march
  0%, 100%
    transform: translateY(0) rotate(-2.5deg)
  50%
    transform: translateY(-5%) rotate(2.5deg)

// ── Variants (enemy fighters) ──
// Corrupted: the SVG filter desaturates, darkens, violets the shadows and turns
// the brightest highlights (eyes, glints) red; drop-shadows add the violet rim.
// (One drop-shadow pass each: blurred filters are the arena's main raster cost.)
.au-v-corrupted .au-art
  filter: url(#lg-corrupt) drop-shadow(0 0 2.5px rgba(170, 90, 255, 0.95))
// A real player's ghost: their true colours, a crimson rim.
.au-v-ghost .au-art
  filter: drop-shadow(0 0 2.5px rgba(255, 40, 80, 0.95))
// Legion Call spectral warrior: translucent, cyan-lit.
.au-summoned .au-art
  opacity: 0.82
  filter: grayscale(1) sepia(1) hue-rotate(150deg) saturate(2.6) brightness(1.25) drop-shadow(0 0 5px rgba(110, 230, 255, 0.95))
.au-summoned .au-ring
  border-color: #6fe8ff

// ── Rank pips ──
// Split across two copies of the unit (`pipsMode`): the real one keeps an invisible row, the copy above
// every unit draws nothing else.
.au--pips-ghost > .au-pips
  visibility: hidden
.au--pips-only > :not(.au-pips)
  display: none
// On a dark plate with a family-colour rim, like the bench token's: the painted
// arena ground behind them is busy and bright in places (ember, stone).
.au-pips
  // every measure of the plate and its gems carries --pk, the touch-screen size (below)
  --pk: 1
  position: absolute
  left: 50%
  top: 97%
  transform: translateX(-50%)
  display: flex
  align-items: center
  gap: calc(max(2.5px, var(--u, 56px) * 0.042) * var(--pk))
  padding: calc(max(2px, var(--u, 56px) * 0.028) * var(--pk)) calc(max(3px, var(--u, 56px) * 0.05) * var(--pk))
  border-radius: 999px
  background: var(--rk-rank-capsule-clear, rgba(6, 9, 20, 0.86))
  box-shadow: var(--rk-rank-capsule-clear, 0 0 0 1px color-mix(in srgb, var(--fc) 70%, transparent), 0 1px 3px rgba(0, 0, 0, 0.5))
  // the painted bronze rank capsule (kit 17, ui-todo UI-03), else the drawn dark pill
  border-image: var(--rk-rank-capsule) 50% 24% fill / 50% calc(max(5px, var(--u, 56px) * 0.08) * var(--pk)) stretch
  z-index: 3
.au-pip
  width: calc(max(4.5px, var(--u, 56px) * 0.08) * var(--pk) * var(--rk-rank-gem-w, 1))
  height: calc(max(4.5px, var(--u, 56px) * 0.08) * var(--pk) * var(--rk-rank-gem-h, 1))
  rotate: var(--rk-rank-gem-rot, 45deg)
  // the painted rank gem (ui-todo UI-03, the HUD pip's art): a grey gem tinted by a
  // `color` layer, its bronze setting on top, both as the mask; else the drawn diamond
  background: var(--rk-rank-gem-top, linear-gradient(transparent, transparent)), linear-gradient(var(--fc), var(--fc)), var(--rk-rank-gem-img, linear-gradient(135deg, #fff 0%, var(--fc) 40%, var(--fcd) 100%))
  background-size: 100% 100%
  background-blend-mode: normal, color, normal
  background-origin: border-box
  -webkit-mask: var(--rk-rank-gem-mask, none)
  mask: var(--rk-rank-gem-mask, none)
  border: 1px solid rgba(0, 0, 0, 0.75)
  box-shadow: 0 0 3px color-mix(in srgb, var(--fc) 80%, transparent)
// On a touch screen the diamonds were too small to read (owner 2026-12-19): the
// plate and its gems grow by 80 % up to rank 5 and by 20 % from rank 6 (six to
// eight diamonds are already a wide row). Real sizes, not `scale`: that property
// applies outside `transform`, so it also grew the centring translateX(-50%) and
// the plate stood 40 % of its width left of the unit (owner 2026-12-26).
@media (pointer: coarse)
  .au-pips
    --pk: 1.8
  .au-pips.is-high
    --pk: 1.2
// ── Rank-up ── (owner 2026-12-16, reworked after a frame-by-frame look: one thing at a time,
// nothing drawn across the unit). 0-0.25 s the old diamonds drop off to the sides below the plate;
// from 0.2 s the plate swells in and the new diamonds pop one by one (no spin, a small overshoot,
// so they stay diamonds and never touch); 0.12-0.9 s streaks and four painted stars leave the body
// from OUTSIDE its silhouette.
.au-pips.is-rankup
  animation: au-plate-in 0.2s 0.2s ease-out both
  .au-pip
    animation: au-pip-in 0.28s cubic-bezier(0.3, 1.5, 0.5, 1) both
    animation-delay: calc(0.26s + var(--i) * 0.07s)
.au-pips--old
  background: none
  box-shadow: none
  border-image: none
  z-index: 2
  pointer-events: none
  &::before
    display: none
  .au-pip
    animation: au-pip-drop 0.25s cubic-bezier(0.5, 0, 0.9, 0.5) forwards
@keyframes au-plate-in
  from
    opacity: 0
    transform: translateX(-50%) scaleX(0.7)
  to
    opacity: 1
    transform: translateX(-50%) scaleX(1)
@keyframes au-pip-in
  0%
    opacity: 0
    transform: scale(0)
  65%
    opacity: 1
    transform: scale(1.18)
  100%
    opacity: 1
    transform: rotate(45deg) scale(1)
// down and out to its own side, away from the plate, gone in a quarter second
@keyframes au-pip-drop
  0%
    opacity: 1
    transform: translate(0, 0)
  100%
    opacity: 0
    transform: translate(calc(var(--dir) * var(--u, 56px) * 0.34), calc(var(--u, 56px) * 0.2)) rotate(calc(var(--dir) * 120deg)) scale(0.7)
// The celebration, centred on the body.
.au-rankup
  position: absolute
  left: 50%
  top: 50%
  width: 0
  height: 0
  z-index: 5
  pointer-events: none
  // the base sheet's img { max-width: 100% } would size them to this 0 px box
  img
    max-width: none
.au-rankup-streak
  position: absolute
  left: -1px
  top: 0
  width: 2px
  height: calc(var(--u, 56px) * 0.16)
  border-radius: 2px
  background: linear-gradient(180deg, #fffbe0 0%, #ffd23a 50%, rgba(255, 150, 40, 0))
  transform-origin: 50% 0
  opacity: 0
  animation: au-streak 0.5s cubic-bezier(0.2, 0.7, 0.4, 1) both
  animation-delay: var(--d)
.au-rankup-star
  position: absolute
  left: calc(var(--u, 56px) * var(--s) * -0.5)
  top: calc(var(--u, 56px) * var(--s) * -0.5)
  width: calc(var(--u, 56px) * var(--s))
  height: calc(var(--u, 56px) * var(--s))
  // the white twinkle, warmed to gold once (a static filter, never animated)
  filter: sepia(1) saturate(3.2) hue-rotate(-8deg) brightness(1.15)
  &.is-gold
    filter: none
  opacity: 0
  animation: au-star 0.66s cubic-bezier(0.2, 0.7, 0.4, 1) both
  animation-delay: var(--d)
// streaks run from just outside the body to a unit away
@keyframes au-streak
  0%
    opacity: 0
    transform: rotate(var(--a)) translateY(calc(var(--u, 56px) * -0.58)) scaleY(0.4)
  25%
    opacity: 1
  100%
    opacity: 0
    transform: rotate(var(--a)) translateY(calc(var(--u, 56px) * -1.05)) scaleY(1)
@keyframes au-star
  0%
    opacity: 0
    transform: rotate(var(--a)) translateY(calc(var(--u, 56px) * -0.62)) rotate(calc(-1 * var(--a))) scale(0.4)
  25%
    opacity: 1
    transform: rotate(var(--a)) translateY(calc(var(--u, 56px) * -0.8)) rotate(calc(-1 * var(--a) + 20deg)) scale(1)
  100%
    opacity: 0
    transform: rotate(var(--a)) translateY(calc(var(--u, 56px) * -1.15)) rotate(calc(-1 * var(--a) + 70deg)) scale(0.75)
@media (prefers-reduced-motion: reduce)
  .au-pips.is-rankup, .au-pips.is-rankup .au-pip
    animation: none
.au-battle .au-pips
  opacity: 0.9
  top: 95%
// The rank-battle lesson lights the strongest unit's diamonds at the bell. In
// battle nothing animates a filter (PERF-LEDGER): a pre-drawn glow behind the
// plate fades in and out, the row swells (compositor-only).
.au-pips::before
  content: ''
  position: absolute
  inset: -9px -14px
  border-radius: 999px
  background: radial-gradient(closest-side, rgba(255, 248, 210, 1) 0%, rgba(255, 226, 122, 0.95) 38%, color-mix(in srgb, var(--fc) 75%, transparent) 62%, transparent)
  box-shadow: 0 0 0 1.5px rgba(255, 255, 255, 0.85)
  opacity: 0
  z-index: -1
.au-pips[data-lesson-beckon]::before
  animation: au-pips-glow 1.6s ease-in-out infinite
@keyframes au-pips-glow
  0%, 100%
    opacity: 0
  50%
    opacity: 1

// ── HP bar (the battle view clips the fill at the health line: a flat edge) ──
.au-hp
  // Owner 2026-12-16 ("not clean, make it more fancy"): the kit 17 frames — bronze
  // with cyan end gems for the player, spiked iron with red gems for foes —
  // LIE OVER the groove (::after), so the fill tucks under the rim instead of
  // butting against a 2 px edge. 9-sliced at one small scale (≈ 0.14 of the
  // 512×83 art): rim and gems keep their shape, the groove stretches to a
  // readable 4–5 px (⅔ height since the owner's "too chunky"). Without the art: the old capsule frame round the groove.
  position: absolute
  // Owner 2026-12-16: "too chunky" — ⅔ the height, the rim and caps scaled
  // with it so the groove keeps its share; centred where the old bar was.
  left: 12%
  right: 12%
  top: -10.7%
  height: max(9.5px, 13.4%)
  z-index: 4
  transition: opacity 0.25s ease
  &::after
    content: ''
    position: absolute
    inset: 0
    z-index: 2
    pointer-events: none
    border-image: var(--rk-unitbar-frame-hero, var(--rk-unitbar-frame)) 36% 9.2% 37% fill / 3px 4.4px stretch
.au-side-enemy .au-hp::after
  border-image: var(--rk-unitbar-frame-foe, var(--rk-unitbar-frame)) 36% 9.2% 37% fill / 3px 4.4px stretch
.au-hp-groove
  position: absolute
  // just under the painted rim's inner edge (3 px / 4.4 px drawn)
  inset: 2.3px 3.4px
  border-radius: 2px
  overflow: hidden
  background: rgba(8, 6, 14, 0.92)
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.8)
.au-hp-marks
  // the quarter marks, kept (owner: the 25/50/75 % reads) but hairline-soft
  position: absolute
  inset: 0
  pointer-events: none
  background: linear-gradient(90deg, transparent calc(25% - 0.5px), rgba(10, 6, 12, 0.32) calc(25% - 0.5px) calc(25% + 0.5px), transparent calc(25% + 0.5px) calc(50% - 0.5px), rgba(10, 6, 12, 0.42) calc(50% - 0.5px) calc(50% + 0.5px), transparent calc(50% + 0.5px) calc(75% - 0.5px), rgba(10, 6, 12, 0.32) calc(75% - 0.5px) calc(75% + 0.5px), transparent calc(75% + 0.5px))
.au-boss .au-hp
  left: 26%
  right: 26%
  top: -5.3%
  height: max(10px, 6.7%)
.au-hp-fill, .au-hp-shield
  position: absolute
  inset: 0
  transform-origin: 0 50%
  border-radius: inherit
.au-hp-fill
  // a red health gem like the army bars (the painted fill, else a glossy crimson);
  // the foe's runs a shade deeper so the sides still read apart
  background: var(--rk-hp-fill, none) center / 100% 100%, var(--rk-hp-fill-clear, linear-gradient(180deg, #ffb3a6 0%, #ff4d4d 38%, #c41e2a 72%, #7a0f1c 100%))
.au-side-enemy .au-hp-fill
  filter: saturate(1.15) brightness(0.86)
.au-v-corrupted .au-hp-fill
  background: linear-gradient(180deg, #e0a0ff 0%, #b04bff 60%, #6a1fb8 100%)
.au-summoned .au-hp-fill
  background: linear-gradient(90deg, #3fd8ff, #b8f6ff)
.au-hp-shield
  background: linear-gradient(180deg, #ffffff, #bfe6ff)
  transform: scaleX(0)

// ── Status overlays: hidden until the battle view toggles `st-*` on the root ──
.au-burn, .au-poison, .au-ice, .au-shield, .au-stun, .au-mark, .au-crest, .au-slow-ring, .au-taunt-ring, .au-warcry, .au-wings
  display: none
  pointer-events: none

.st-burn .au-burn, .st-poison .au-poison, .st-frozen .au-ice, .st-shield .au-shield, .st-stun .au-stun,
.st-marked .au-mark, .st-taunt .au-crest, .st-slow .au-slow-ring, .st-taunt .au-taunt-ring, .st-warcry .au-warcry,
.st-revive .au-wings
  display: block

// Status tint on the bobbing wrapper (the hit flash lives on .au-body, the
// variant filter on .au-art — three wrappers, so the filters compose). Only
// cheap colour-matrix filters here: burn / poison read through their overlays.
.st-frozen .au-bob
  filter: saturate(0.3) brightness(1.2)
.st-frozen .au-bob, .st-stun .au-bob
  animation-play-state: paused
.st-slow .au-bob
  animation-duration: 4.8s

// Burn — three flame tongues licking up from the feet.
.au-burn
  position: absolute
  left: 18%
  right: 18%
  bottom: 10%
  height: 46%
  opacity: 0.92
.au-flame
  position: absolute
  bottom: 0
  width: 38%
  height: 100%
  border-radius: 50% 50% 45% 45% / 62% 62% 38% 38%
  background: radial-gradient(ellipse at 50% 80%, #fff6c0 0%, #ffcf3a 22%, #ff7a1f 55%, rgba(255, 60, 0, 0) 75%)
  transform-origin: 50% 100%
  animation: au-flame 0.46s ease-in-out infinite alternate
  &:nth-child(1)
    left: 0
    height: 70%
    animation-delay: -0.12s
  &:nth-child(2)
    left: 31%
    animation-duration: 0.38s
  &:nth-child(3)
    right: 0
    height: 62%
    animation-delay: -0.3s
@keyframes au-flame
  from
    transform: scale(0.85, 0.8) translateY(4%)
    opacity: 0.75
  to
    transform: scale(1.05, 1.15) translateY(-6%)
    opacity: 1

// The painted flame: same box, same flicker; the painting carries its own
// colour, so the gradient and the rounded clip go.
.au-flame--art
  background: none
  border-radius: 0
  object-fit: contain
  object-position: 50% 100%
  -webkit-user-drag: none

// Poison — sickly bubbles rising.
.au-poison
  position: absolute
  inset: 20% 22% 12% 22%
.au-bubble
  position: absolute
  bottom: 0
  width: 18%
  aspect-ratio: 1
  border-radius: 50%
  border: 1.5px solid #b6ff5c
  background: radial-gradient(circle at 35% 35%, rgba(230, 255, 180, 0.8), rgba(120, 220, 40, 0.25) 60%, transparent 72%)
  animation: au-bubble 1.1s ease-in infinite
  &:nth-child(1)
    left: 8%
  &:nth-child(2)
    left: 44%
    animation-delay: -0.4s
    width: 13%
  &:nth-child(3)
    left: 74%
    animation-delay: -0.75s
@keyframes au-bubble
  0%
    transform: translateY(0) scale(0.5)
    opacity: 0
  20%
    opacity: 1
  100%
    transform: translateY(-260%) scale(1.1)
    opacity: 0

.au-bubble--art
  border: 0
  background: none
  height: auto
  object-fit: contain
  -webkit-user-drag: none

// Frozen — a translucent ice block with facets.
.au-ice
  position: absolute
  inset: 10% 12% 8% 12%
  border-radius: 18% 22% 14% 20%
  background: linear-gradient(135deg, rgba(235, 250, 255, 0.62) 0%, rgba(160, 220, 255, 0.34) 38%, rgba(110, 185, 245, 0.48) 70%, rgba(220, 245, 255, 0.55) 100%)
  border: 2px solid rgba(235, 250, 255, 0.85)
  box-shadow: inset 0 0 10px rgba(255, 255, 255, 0.6), 0 0 8px rgba(140, 210, 255, 0.8)
  animation: au-ice-in 0.22s cubic-bezier(0.2, 1.6, 0.4, 1)
  &::before, &::after
    content: ''
    position: absolute
    background: rgba(255, 255, 255, 0.75)
    border-radius: 2px
    transform: rotate(35deg)
  &::before
    left: 18%
    top: 10%
    width: 8%
    height: 42%
  &::after
    left: 34%
    top: 8%
    width: 4%
    height: 22%
@keyframes au-ice-in
  from
    transform: scale(1.3)
    opacity: 0

// The painted ice: a FRAME of crystals with an empty middle (the unit shows
// through it), drawn a little outside the body so it closes around it.
.au-ice--art
  inset: auto
  left: -12%
  top: -12%
  width: 124%
  height: 124%
  border: 0
  border-radius: 0
  background: none
  box-shadow: none
  object-fit: contain
  opacity: 0.95
  -webkit-user-drag: none

// Shield — a shimmering bubble.
.au-shield
  position: absolute
  left: 50%
  top: 50%
  width: 118%
  height: 118%
  transform: translate(-50%, -50%)
  border-radius: 50%
  background: radial-gradient(circle at 50% 50%, rgba(160, 220, 255, 0) 56%, rgba(160, 220, 255, 0.18) 66%, rgba(215, 240, 255, 0.7) 76%, rgba(215, 240, 255, 0) 80%)
  box-shadow: 0 0 10px rgba(140, 200, 255, 0.45)
  &::after
    content: ''
    position: absolute
    inset: 8%
    border-radius: 50%
    background: conic-gradient(from 0deg, transparent 0deg, rgba(255, 255, 255, 0.55) 30deg, transparent 70deg, transparent 180deg, rgba(200, 235, 255, 0.35) 220deg, transparent 260deg)
    mask-image: radial-gradient(circle, transparent 60%, #000 68%)
    -webkit-mask-image: radial-gradient(circle, transparent 60%, #000 68%)
    animation: au-spin 2.6s linear infinite

.au-shield--art
  background: none
  border-radius: 0
  box-shadow: none
  object-fit: contain
  opacity: 0.9
  -webkit-user-drag: none

// Stunned — stars circling the head.
.au-stun
  position: absolute
  left: 50%
  top: -4%
  width: 70%
  height: 24%
  transform: translateX(-50%)
  svg
    width: 100%
    height: 100%
    overflow: visible
    animation: au-stars 0.9s linear infinite
    filter: drop-shadow(0 0 2px rgba(255, 230, 90, 0.9))
// Painted: three stars in the SVG's three slots, turning the same way.
.au-stun-row
  display: flex
  align-items: center
  justify-content: space-around
  width: 100%
  height: 100%
  animation: au-stars 0.9s linear infinite
  img
    height: 100%
    aspect-ratio: 1
    object-fit: contain
    -webkit-user-drag: none
@keyframes au-stars
  0%
    transform: rotateY(0deg) translateY(0)
  50%
    transform: rotateY(180deg) translateY(-6%)
  100%
    transform: rotateY(360deg) translateY(0)

// Executioner's Mark — MIW's two crimson rune rings turning against each other.
.au-mark
  position: absolute
  left: 50%
  top: 46%
  width: 136%
  height: 136%
  transform: translate(-50%, -50%)
  z-index: 3
  svg
    position: absolute
    inset: 0
    width: 100%
    height: 100%
    filter: drop-shadow(0 0 3px rgba(255, 45, 74, 0.95))
.au-mark-outer
  animation: au-spin 3.2s linear infinite
.au-mark-inner
  animation: au-spin 2.2s linear infinite reverse

// Taunt — the shield crest in front + a hazard ring pulsing at the feet.
.au-crest
  position: absolute
  left: 50%
  bottom: 4%
  width: 52%
  height: auto
  transform: translateX(-50%)
  z-index: 4
  filter: drop-shadow(0 0 4px rgba(159, 216, 255, 0.9))
.au-taunt-ring
  position: absolute
  left: 50%
  top: 88%
  width: 120%
  height: 32%
  transform: translate(-50%, -50%)
  border-radius: 50%
  border: 2px solid rgba(255, 170, 60, 0.95)
  box-shadow: 0 0 10px rgba(255, 120, 40, 0.8), inset 0 0 8px rgba(255, 120, 40, 0.6)
  animation: au-taunt 1s ease-in-out infinite
  z-index: -1
@keyframes au-taunt
  0%, 100%
    transform: translate(-50%, -50%) scale(0.92)
    opacity: 0.65
  50%
    transform: translate(-50%, -50%) scale(1.06)
    opacity: 1

// Slow — a cold dashed ring winding slowly at the feet.
.au-slow-ring
  position: absolute
  left: 50%
  top: 88%
  width: 104%
  height: 28%
  transform: translate(-50%, -50%)
  border-radius: 50%
  border: 2px dashed rgba(150, 215, 255, 0.95)
  box-shadow: 0 0 8px rgba(120, 200, 255, 0.7)
  z-index: -1
  animation: au-slow 2.4s linear infinite
@keyframes au-slow
  from
    transform: translate(-50%, -50%) rotate(0deg)
  to
    transform: translate(-50%, -50%) rotate(360deg)

// Warcry — a war-red aura throbbing behind the unit.
.au-warcry
  position: absolute
  left: 50%
  top: 55%
  width: 160%
  height: 160%
  border-radius: 50%
  background: radial-gradient(circle, rgba(255, 120, 40, 0.55) 0%, rgba(255, 60, 30, 0.26) 40%, rgba(255, 60, 30, 0) 68%)
  z-index: -1
  animation: au-warcry 0.5s ease-in-out infinite alternate
@keyframes au-warcry
  from
    transform: translate(-50%, -50%) scale(0.86)
    opacity: 0.7
  to
    transform: translate(-50%, -50%) scale(1.08)
    opacity: 1

// Revive Guard — the wings, behind the unit while its revive is pending.
.au-wings
  position: absolute
  left: 50%
  top: 44%
  width: 250%
  height: auto
  z-index: -1
  filter: brightness(1.3) contrast(1.08) drop-shadow(0 0 7px rgba(150, 210, 255, 0.95))
  transform: translate(-50%, -50%)
  animation: au-wings 1.3s ease-in-out infinite alternate
@keyframes au-wings
  from
    transform: translate(-50%, -50%) scale(0.95)
  to
    transform: translate(-50%, -50%) scale(1.06)

@keyframes au-spin
  to
    rotate: 360deg

@media (prefers-reduced-motion: reduce)
  .au-bob
    animation: none
  .au-shield::after, .au-mark-outer, .au-mark-inner, .au-slow-ring, .au-warcry, .au-wings, .au-stun svg, .au-stun-row
    animation: none
</style>
