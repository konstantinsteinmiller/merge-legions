<script setup lang="ts">
/**
 * Trait chips (GDD §4) — one per family standing in the LINE: the family's
 * glyph on a disc of its colour, and pips counting toward the next level
 * (2 → level 2, 4 → level 4). Wordless: dim = not yet, lit + shimmer = active,
 * blazing ring = level 4. When a level switches on (`traitActive` on the bus)
 * the chip IGNITES — a family-colour flare, sparks and a soft chime — and for
 * a moment wears its EFFECT glyph (flame, snowflake, shield, …) instead of the
 * family glyph: what the trait does, said without words.
 * Tap a chip for the trait's effect (info tip).
 *
 * Lesson hooks: each chip is anchor `trait-chip-<family>`; the first empty pip
 * (`.is-next`) glows while the chip beckons (the trait anticipation: "1/2").
 */
import { cssUrl } from '@/utils/function'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import useLegionRun from '@/use/useLegionRun'
import useLegionText from '@/use/useLegionText'
import useSounds from '@/use/useSound'
import { FOURTH_UP } from '@/use/legionSfxPitch'
import { onLegionEvent } from '@/game/legion/events'
import { ALL_FAMILY_ORDER, FAMILIES, FUSION_ORDER } from '@/game/legion/families'
import { emitSparkle } from '@/use/usePrismParticles'
import { showTip, elRect, centerOf, reducedMotion, PINNED_TIP_MS } from '@/use/useLegionFx'
import { activeLessonId } from '@/use/useLessons'
import FamilyGlyph from '@/components/legion/FamilyGlyph.vue'
import { shippedSrc } from '@/use/useArtOverrides'
import TraitEffectGlyph from '@/components/legion/TraitEffectGlyph.vue'
import type { FamilyId } from '@/game/legion/types'

// The painted family medallions (kit sheet 9): a bronze ring with the family's
// symbol; where one ships it stands in for the drawn disc + glyph.
// The fusion lines get their own medallions (kit 26) the same way.
const medals = Object.fromEntries(ALL_FAMILY_ORDER.map((f) => [f, shippedSrc(`images/legion/ui/families/${f}.webp`)])) as Record<string, string | null>
// A fusion chip without its medallion yet wears its line's first portrait inside the slate disc.
const fusionFace = Object.fromEntries(FUSION_ORDER.filter((f) => !medals[f]).map((f) => [f, shippedSrc(`images/units/fighter-${FAMILIES[f].forms[1]}.webp`)])) as Record<string, string | null>
const legion = useLegionRun()
const { t, familyName, traitDesc } = useLegionText()
const { playSound } = useSounds()

interface ChipView { family: FamilyId; count: number; level: 0 | 2 | 4 | 5; slots: number; color: string; deep: string }

const chips = computed<ChipView[]>(() => {
  const list = legion.lineTraits.value.filter((x) => x.count > 0)
  return list
    .map((x) => ({
      family: x.family as FamilyId,
      count: x.count,
      level: x.level as 0 | 2 | 4 | 5,
      // pips up to the next step: 2, then 4, then 5 (the whole line)
      slots: x.count >= 4 ? 5 : x.count >= 2 ? 4 : 2,
      color: FAMILIES[x.family as FamilyId].color,
      deep: FAMILIES[x.family as FamilyId].colorDeep
    }))
    .sort((a, b) => b.level - a.level || b.count - a.count || ALL_FAMILY_ORDER.indexOf(a.family) - ALL_FAMILY_ORDER.indexOf(b.family))
})

/** family → ignition nonce (restarts the flare when it changes). */
const ignite = ref<Record<string, number>>({})
let nonce = 0
const chipEls = new Map<string, HTMLElement>()
const setChipEl = (family: string, el: unknown): void => {
  if (el instanceof HTMLElement) chipEls.set(family, el)
  else chipEls.delete(family)
}

const off = onLegionEvent((e) => {
  if (e.type !== 'traitActive') return
  ignite.value = { ...ignite.value, [e.family]: ++nonce }
  const n = nonce
  window.setTimeout(() => {
    if (ignite.value[e.family] !== n) return
    const next = { ...ignite.value }
    delete next[e.family]
    ignite.value = next
  }, 1500)
  // A D-major chord; the 4-trait plays it a fourth up (G major) — still in key.
  playSound('trait-ignite', 0.035, e.level >= 4 ? FOURTH_UP : 1)
  // Sparks once the chip has rendered (it may be brand new this frame).
  requestAnimationFrame(() => {
    const el = chipEls.get(e.family)
    const r = elRect(el)
    if (!r) return
    const c = centerOf(r)
    const fam = FAMILIES[e.family as FamilyId]
    emitSparkle(c.x, c.y, fam?.color ?? '#fff7b0', reducedMotion() ? 4 : (e.level >= 4 ? 18 : 10))
    if (!reducedMotion()) emitSparkle(c.x, c.y, '#fff7b0', 6)
  })
})
onBeforeUnmount(off)

const traitTipBody = (family: FamilyId): string => {
  const marks = ['②', '④', '⑤']
  return ([2, 4, 5] as const).map((lv, i) => [marks[i], traitDesc(family, lv)] as const)
    .filter(([, l]) => !!l).map(([m, l]) => `${m} ${l}`).join('\n')
}

const onTap = (c: ChipView, ev: Event): void => {
  showTip(ev.currentTarget as HTMLElement, familyName(c.family), traitTipBody(c.family), c.color, { titleIcon: medals[c.family] })
}

// A family's FIRST synergy (owner 2026-12-19): its tip opens by itself for 7 s,
// so the player sees there is more to the game than merging. "First" is the
// family's `traitOn-<family>` lesson — it shows once ever (it persists as
// learned), at the moment the chip ignites; the tip rides along with it.
const explained = new Set<string>()
watch(activeLessonId, (id) => {
  const m = id ? /^traitOn-(.+)$/.exec(id) : null
  if (!m) return
  const family = m[1] as FamilyId
  if (explained.has(family)) return
  const el = chipEls.get(family)
  if (!el) return
  explained.add(family)
  showTip(el, familyName(family), traitTipBody(family), FAMILIES[family]?.color, { ms: PINNED_TIP_MS, pinned: true, titleIcon: medals[family] })
})
// The medal's CSS url, built here: in the template a `url(&quot;…&quot;)` inside a JS
// string kept the literal `&quot;` (entities are not decoded there) — a broken request.
const medalStyle = (src: string | null | undefined): Record<string, string> | undefined =>
  (src ? { '--medal': cssUrl(src) } : undefined)
</script>

<template lang="pug">
  div.trait-chips(data-lesson="trait-chips" :aria-label="t('legion.aria.traits')")
    TransitionGroup(name="chip")
      button.trait-chip(
        v-for="c in chips"
        :key="c.family"
        :ref="(el) => setChipEl(c.family, el)"
        type="button"
        :data-lesson="'trait-chip-' + c.family"
        :aria-label="t('legion.aria.trait', { name: familyName(c.family) || c.family, n: c.count })"
        :class="['lv-' + c.level, { 'is-igniting': ignite[c.family] }]"
        :style="{ '--fc': c.color, '--fd': c.deep }"
        @click="onTap(c, $event)"
      )
        span.trait-chip__disc(:class="{ 'has-medal': !!medals[c.family], 'is-fusion': !!fusionFace[c.family] }" :style="medalStyle(medals[c.family])")
          span.trait-chip__ring(v-if="c.level === 4 && !medals[c.family]")
          span.trait-chip__flare(v-if="ignite[c.family]" :key="ignite[c.family]")
          TraitEffectGlyph.trait-chip__glyph.trait-chip__effect(v-if="ignite[c.family]" :key="'fx' + ignite[c.family]" :family="c.family")
          img.trait-chip__medal(v-else-if="medals[c.family]" :src="medals[c.family]" alt="" draggable="false")
          img.trait-chip__face(v-else-if="fusionFace[c.family]" :src="fusionFace[c.family]" alt="" draggable="false")
          span.trait-chip__gleam(v-if="medals[c.family] && c.level >= 2 && !ignite[c.family]" aria-hidden="true")
          FamilyGlyph.trait-chip__glyph(v-else-if="!fusionFace[c.family]" :family="c.family")
        span.trait-chip__pips
          span.trait-pip(v-for="i in c.slots" :key="i" :class="{ 'is-on': i <= c.count, 'is-next': i === c.count + 1 }")
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

.trait-chips
  display: flex
  align-items: flex-start
  gap: clamp(3px, 1vw, 6px)
  pointer-events: none

.trait-chip
  pointer-events: auto
  position: relative
  display: flex
  flex-direction: column
  align-items: center
  gap: 2px
  padding: 0
  border: 0
  background: none
  cursor: pointer
  -webkit-tap-highlight-color: transparent
  width: var(--chip, 28px)
  // Transparent; the radius shapes a lesson halo round the chip (a pill).
  border-radius: 999px

.trait-chip__disc
  position: relative
  width: var(--chip, 28px)
  aspect-ratio: 1 / 1
  border-radius: 50%
  display: grid
  place-items: center
  // a slate medallion in the kit's bronze ring; the family colour lights it
  background: radial-gradient(circle at 40% 30%, #3e5170, #141d2c 75%)
  box-shadow: 0 0 0 1.5px var(--rk-bronze), 0 0 0 2.5px var(--rk-ink), 0 2px 0 rgba(3, 6, 12, 0.5)
  filter: saturate(0.4) brightness(0.8)
  transition: filter 0.3s ease, box-shadow 0.3s ease
// the medallion covers the drawn disc and its ring (it IS the ring)
.trait-chip__medal
  position: absolute
  inset: -8%
  width: 116%
  height: 116%
  object-fit: contain
  -webkit-user-drag: none
.trait-chip__disc.has-medal
  box-shadow: 0 2px 0 rgba(3, 6, 12, 0.5)
  background: none
// a fusion: its portrait in the slate disc, the bronze ring kept, both families' colours in the rim
.trait-chip__face
  position: absolute
  inset: 6%
  width: 88%
  height: 88%
  object-fit: contain
  -webkit-user-drag: none
.trait-chip__disc.is-fusion
  box-shadow: 0 0 0 1.5px var(--fc), 0 0 0 3px var(--rk-bronze), 0 0 0 4px var(--rk-ink), 0 2px 0 rgba(3, 6, 12, 0.5)
.trait-chip__glyph
  width: 62%
  height: 62%
  color: #fff
// The effect glyph pops in while the chip ignites, then gives way to the family glyph.
.trait-chip__effect
  position: relative
  z-index: 1
  width: 74%
  height: 74%
  animation: chip-effect 1.5s cubic-bezier(0.3, 1.5, 0.5, 1) both
@keyframes chip-effect
  0%
    scale: 0.2
    opacity: 0
  25%
    scale: 1.25
    opacity: 1
  45%
    scale: 1
  85%
    scale: 1
    opacity: 1
  100%
    scale: 0.6
    opacity: 0

// Active levels: the family colour, a travelling shimmer.
.lv-2 .trait-chip__disc, .lv-4 .trait-chip__disc
  filter: none
  background: radial-gradient(circle at 40% 30%, #ffffff 0%, var(--fc) 38%, var(--fd) 100%)
  box-shadow: 0 0 0 1.5px var(--rk-bronze-hi), 0 0 0 2.5px var(--rk-ink), 0 0 10px 1px var(--fc), 0 2px 0 rgba(3, 6, 12, 0.5)
  overflow: hidden
// The shimmer: a 2.6×-wide gradient swept across the disc by a TRANSFORM, so
// it runs on the compositor. (A background-position sweep repainted the chip
// on the main thread every frame — in battle too — and kept main frames coming
// in an idle shop; PERF-LEDGER "shimmer".) translateX ∓86.15 % of 2.6 W is the
// old background-position ±140 % of a 260 % image.
.lv-2 .trait-chip__disc::after, .lv-4 .trait-chip__disc::after
  content: ''
  position: absolute
  inset: 0 auto 0 0
  width: 260%
  background: linear-gradient(115deg, transparent 30%, rgba(255, 255, 255, 0.75) 48%, transparent 64%)
  animation: chip-shimmer 2.4s ease-in-out infinite
@keyframes chip-shimmer
  0%, 45%
    transform: translateX(-86.1538%)
  100%
    transform: translateX(86.1538%)
.lv-4 .trait-chip__disc
  box-shadow: 0 0 0 2px var(--rk-gold-hi), 0 0 0 3px var(--rk-ink), 0 0 16px 4px var(--fc), 0 2px 0 rgba(3, 6, 12, 0.5)
// ── The painted medal (owner 2026-12-14: the drawn disc, bronze/ink rings and
// the boxy glow behind it looked low-effort). No drawn layer at any level: the
// medal is the chip. Lit = a glow around its OWN silhouette (drop-shadow) and
// the shimmer clipped to the medal's shape; level 4 glows harder and pulses.
.trait-chip__disc.has-medal, .lv-2 .trait-chip__disc.has-medal, .lv-4 .trait-chip__disc.has-medal
  background: none
  box-shadow: none
  overflow: visible
.lv-2 .trait-chip__disc.has-medal, .lv-4 .trait-chip__disc.has-medal
  filter: drop-shadow(0 0 2px var(--fc)) drop-shadow(0 0 6px var(--fc)) drop-shadow(0 2px 1px rgba(3, 6, 12, 0.6))
.lv-4 .trait-chip__disc.has-medal
  animation: medal-pulse 1.6s ease-in-out infinite
@keyframes medal-pulse
  50%
    filter: drop-shadow(0 0 9px var(--fc)) drop-shadow(0 0 3px #fff6c8) drop-shadow(0 2px 1px rgba(3, 6, 12, 0.6))
.lv-2 .trait-chip__disc.has-medal::after, .lv-4 .trait-chip__disc.has-medal::after
  content: none
// the sweep's holder: exactly the medal's box, masked by the medal once; the
// gradient runs inside it (by transform, on the compositor)
.trait-chip__gleam
  position: absolute
  inset: -8%
  z-index: 1
  overflow: hidden
  pointer-events: none
  -webkit-mask: var(--medal) center / contain no-repeat
  mask: var(--medal) center / contain no-repeat
  &::after
    content: ''
    position: absolute
    inset: 0 auto 0 0
    width: 260%
    background: linear-gradient(115deg, transparent 30%, rgba(255, 255, 255, 0.6) 48%, transparent 64%)
    animation: chip-shimmer 2.4s ease-in-out infinite
.trait-chip__ring
  position: absolute
  inset: -3px
  border-radius: 50%
  background: conic-gradient(from 0deg, transparent 0 20%, rgba(255, 255, 255, 0.9) 30%, transparent 40% 70%, var(--fc) 80%, transparent 90%)
  -webkit-mask: radial-gradient(circle, transparent 60%, #000 62%)
  mask: radial-gradient(circle, transparent 60%, #000 62%)
  animation: chip-ring 1.6s linear infinite
@keyframes chip-ring
  to
    rotate: 360deg

// Ignition flare.
.is-igniting .trait-chip__disc
  animation: chip-ignite 0.9s cubic-bezier(0.3, 1.5, 0.5, 1)
@keyframes chip-ignite
  0%
    transform: scale(0.6)
  35%
    transform: scale(1.45)
  60%
    transform: scale(0.92)
  100%
    transform: scale(1)
.trait-chip__flare
  position: absolute
  inset: -60%
  border-radius: 50%
  pointer-events: none
  background: radial-gradient(circle, rgba(255, 255, 255, 0.95) 0%, var(--fc) 30%, transparent 65%)
  animation: chip-flare 1.1s ease-out forwards
@keyframes chip-flare
  0%
    opacity: 0
    transform: scale(0.3)
  20%
    opacity: 1
  100%
    opacity: 0
    transform: scale(1.4)

.trait-chip__pips
  display: flex
  gap: 2px
.trait-pip
  width: 5px
  height: 5px
  border-radius: 50%
  background: rgba(10, 14, 28, 0.85)
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.25)
  &.is-on
    background: var(--fc)
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.6), 0 0 4px var(--fc)

// The anticipation lesson beckons the chip: its first EMPTY pip wants filling —
// a ghost of the family colour breathing in the chip's twin rhythm.
.trait-chip[data-lesson-beckon] .trait-pip.is-next
  animation: pip-want 1.6s ease-in-out infinite
@keyframes pip-want
  0%, 100%
    background: rgba(10, 14, 28, 0.85)
    box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.35)
    scale: 1
  50%
    background: color-mix(in srgb, var(--fc) 55%, transparent)
    box-shadow: 0 0 0 1.5px #fff, 0 0 6px var(--fc)
    scale: 1.45

.chip-enter-active
  transition: transform 0.3s cubic-bezier(0.3, 1.5, 0.5, 1), opacity 0.2s ease
.chip-leave-active
  transition: transform 0.18s ease, opacity 0.18s ease
  position: absolute
.chip-enter-from, .chip-leave-to
  opacity: 0
  transform: scale(0.3)
.chip-move
  transition: transform 0.25s ease

@media (prefers-reduced-motion: reduce)
  .trait-chip__disc::after, .trait-chip__ring, .is-igniting .trait-chip__disc, .trait-chip__flare, .trait-chip__effect, .trait-pip.is-next, .trait-chip__gleam::after, .lv-4 .trait-chip__disc.has-medal
    animation: none !important
// weak devices: no sweep, no pulse (the glow stays)
:global(html.fx-calm .trait-chip__gleam)
  display: none
:global(html.fx-calm .lv-4 .trait-chip__disc.has-medal)
  animation: none
</style>
