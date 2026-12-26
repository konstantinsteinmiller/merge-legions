<script setup lang="ts">
/**
 * The shop row (GDD §11): this round's unit cards, then the relic card(s).
 *
 * Two ways to size the cards:
 *   - `sized` (portrait, compact landscape): the scene has already budgeted the
 *     shop's height from a card width and hands it down as `--shop-card-w` /
 *     `--shop-gap`; `rows > 1` wraps the cards into centred rows of up to
 *     `cols` (portrait 3 + 2, 3 + 3; landscape 2 + 2 + 2). The box is exactly:
 *     7 px badge overhang · rows of cards with the chip's + the badge's
 *     overhang + 1 px between them · the chip's overhang + 2 px (LegionScene
 *     `shopHeight`).
 *   - otherwise (the classic landscape console): by the row's own box
 *     (container units), one row, never wider than an even share of the width.
 *
 * Card positions never change inside a shop phase (sold cards stay), so the
 * row breaks sit after fixed indices.
 *
 * While the player carries (or tap-selects) an OWNED unit and `sell` has been
 * revealed, the whole shop area morphs into a sell zone — `data-drop="sell"`, a
 * coin glyph and `+N` — and morphs back the moment the unit is put down.
 *
 * Reroll / a new shop re-keys the cards (offer ids change) so they flip in with
 * a stagger; frozen cards keep their id and stay put.
 */
import { computed } from 'vue'
import useLegionRun from '@/use/useLegionRun'
import useSounds from '@/use/useSound'
import { FOURTH_DOWN } from '@/use/legionSfxPitch'
import OfferCard from '@/components/legion/OfferCard.vue'
import RerollButton from '@/components/legion/RerollButton.vue'
import IconCoin from '@/components/icons/IconCoin.vue'
import { haptic } from '@/use/useHaptics'
import { denyShake, srcElFor } from '@/use/useLegionFx'
import { featureVisible, markFeatureSeen } from '@/use/useFeatureReveal'
import { dragActive, dragFrom, dragUnit, hoverDrop } from '@/use/useLegionDragState'
import { ghost, selectedKey } from '@/use/useLegionDrag'
import { sellValue } from '@/game/legion/constants'

const props = withDefaults(defineProps<{
  /** Card rows the box is sized for (2 on a portrait phone from round 3, 3 in
   *  the compact landscape console). */
  rows?: number
  /** Cards in the widest row when `rows > 1`. */
  cols?: number
  /** The scene sizes the cards (`--shop-card-w`, `--shop-gap`) — see header. */
  sized?: boolean
  /** The reroll button stands behind the offers as a card of its own (the compact console). */
  reroll?: boolean
}>(), { rows: 1, cols: 3, sized: false, reroll: false })

const legion = useLegionRun()
const { playSound } = useSounds()

const offers = computed(() => legion.offers.value)
/** Indices after which a row ends. As few rows as `cols` allows, filled as
 *  evenly as possible, the short row last: with 3 columns 4 → 2 + 2,
 *  5 → 3 + 2, 6 → 3 + 3; with 2 columns 3 → 2 + 1, 5 → 2 + 2 + 1. */
const breaks = computed(() => {
  const n = offers.value.length + (props.reroll ? 1 : 0)
  const out = new Set<number>()
  if (props.rows < 2 || n <= props.cols) return out
  const perRow = Math.ceil(n / Math.ceil(n / props.cols))
  for (let i = perRow - 1; i < n - 1; i += perRow) out.add(i)
  return out
})
const gold = computed(() => legion.gold.value)
const firstRelicIdx = computed(() => {
  const list = offers.value
  const i = list.findIndex((o) => o.kind === 'relic')
  return i > 0 ? i : -1
})

const sellMode = computed(() =>
  legion.phase.value === 'shop'
  && dragActive.value
  && featureVisible('sell')
  && /^(bench|line)-/.test(dragFrom.value ?? ''))
const sellGain = computed(() => (dragUnit.value ? sellValue(dragUnit.value.rank) : 0))
const sellHover = computed(() => hoverDrop.value === 'sell')

const onFreeze = (i: number): void => {
  if (legion.toggleFreeze(i)) {
    const frozen = legion.offers.value[i]?.frozen ?? false
    // Ice crystallising; the thaw is the same ice a fourth lower.
    playSound('freeze', 0.03, frozen ? 1 : FOURTH_DOWN)
    haptic('tick')
    markFeatureSeen('freeze')
  } else {
    denyShake(srcElFor(`shop-${i}`))
    playSound('ui-deny', 0.025)
    haptic('blocked')
  }
}
</script>

<template lang="pug">
  div.shop-bar(data-lesson="shop-area" :class="{ 'is-selling': sellMode }")
    div.shop-row(
      :class="{ 'is-sized': sized, 'is-wrapped': sized && rows > 1 }"
      :style="{ '--n': Math.max(3, offers.length), '--has-relic': firstRelicIdx > 0 ? 1 : 0 }"
    )
      template(v-for="(o, i) in offers" :key="o.id")
        OfferCard(
          :offer="o"
          :index="i"
          :affordable="gold >= o.cost"
          :selected="selectedKey === 'shop-' + i"
          :carried="ghost?.key === 'shop-' + i"
          :first-relic="i === firstRelicIdx"
          :style="{ '--card-delay': i * 55 + 'ms' }"
          @freeze="onFreeze"
        )
        div.shop-break(v-if="breaks.has(i)" aria-hidden="true")
      RerollButton(v-if="reroll" card)
    //- The sell zone: only while an owned unit is in the hand.
    Transition(name="sell-morph")
      div.sell-zone(
        v-if="sellMode"
        data-drop="sell"
        :class="{ 'is-hover': sellHover }"
      )
        div.sell-zone__ring
        div.sell-zone__coin
          IconCoin.sell-zone__coin-img
        span.sell-zone__gain.game-text +{{ sellGain }}
</template>

<style scoped lang="sass">
.shop-bar
  position: relative
  width: 100%
  height: 100%

.shop-row
  --gap: clamp(4px, 1.6cqw, 10px)
  --relic-gap: clamp(4px, 2cqw, 14px)
  container-type: size
  position: relative
  width: 100%
  height: 100%
  // Room at the sides for the freeze badges that overhang the outer cards.
  padding: 0 9px
  box-sizing: border-box
  display: flex
  align-items: center
  justify-content: center
  gap: var(--gap)
  transition: opacity 0.18s ease, transform 0.22s ease, filter 0.22s ease
  // Card box from the row's own size: as tall as the row allows (with the
  // cost chip's overhang), never wider than an even share of the width.
  // (84 % tall, centred: the price tags hanging off the cards use the 8 % below.)
  --card-w: min(calc(84cqh * 0.8), calc((100cqw - (var(--n) - 1) * var(--gap) - var(--has-relic) * var(--relic-gap)) / var(--n)), var(--card-max, 104px))
  --card-h: min(84cqh, calc(var(--card-w) / 0.8))
// Scene-sized (portrait): the card width comes from LegionScene, which has
// budgeted this box for it — 7 px above for the freeze badges, the cost chip's
// overhang (9 % of the card height) + 2 px below. Keep in step with its
// `shopHeight`.
.shop-row.is-sized
  --gap: var(--shop-gap, 8px)
  --relic-gap: var(--shop-gap, 8px)
  --card-w: var(--shop-card-w, 64px)
  --card-h: calc(var(--shop-card-w, 64px) * 1.25)
  padding: 7px 8px calc(var(--shop-card-w, 64px) * 0.1125 + 2px)
  row-gap: 0
// Rows: each break is a full-width line as tall as the chip's overhang + the
// badge's 7 px + 1 (a 3 + 2 puts the lower badges right under the upper chips;
// a flex row-gap would count twice around it). The relic takes no extra gap
// here so the columns line up.
.shop-row.is-wrapped
  --relic-gap: 0px
  flex-wrap: wrap
  align-content: center
.shop-break
  flex: 0 0 100%
  height: calc(var(--shop-card-w, 64px) * 0.1125 + 8px)
.is-selling .shop-row
  opacity: 0.18
  transform: scale(0.94) translateY(6%)
  filter: blur(1px) saturate(0.4)
// (A two-row shop is tall: 6 % would push the faded chips out under the zone.)
.is-selling .shop-row.is-sized
  transform: scale(0.94) translateY(6px)

// ── The sell zone ──
.sell-zone
  position: absolute
  inset: 0
  border-radius: 18px
  display: flex
  align-items: center
  justify-content: center
  gap: 0.6rem
  // the shop panel turned to a gold well inside the kit's bronze rim
  background: radial-gradient(ellipse at 50% 60%, rgba(255, 196, 60, 0.32), transparent 70%), linear-gradient(180deg, rgba(42, 58, 82, 0.92), rgba(20, 29, 44, 0.95))
  box-shadow: inset 0 0 0 2.5px var(--rk-bronze), inset 0 0 0 4px var(--rk-bronze-deep), inset 0 0 30px rgba(255, 190, 60, 0.3)
  transition: box-shadow 0.15s ease, background 0.15s ease, transform 0.15s ease
  touch-action: none
  // kit 17 `sell-panel` (ui-todo UI-05): the carved slab with gold coin corners;
  // the gold glow moves onto the ring, which lies over the slab's face
  border: 0 solid transparent
  border-image: var(--rk-sell-panel) 21% 11% fill / clamp(18px, 6cqh, 28px) stretch
  &.is-hover
    transform: scale(1.02)
    background: radial-gradient(ellipse at 50% 60%, rgba(255, 220, 100, 0.55), transparent 72%), linear-gradient(180deg, rgba(42, 58, 82, 0.92), rgba(20, 29, 44, 0.95))
    box-shadow: inset 0 0 0 3px var(--rk-gold-hi), inset 0 0 0 4.5px var(--rk-bronze-deep), inset 0 0 40px rgba(255, 210, 70, 0.6), 0 0 22px rgba(255, 200, 60, 0.55)
.sell-zone__ring
  position: absolute
  inset: var(--rk-sell-panel-ring-inset, 8px)
  border-radius: 14px
  border: var(--rk-sell-panel-clear, 2px dashed rgba(246, 205, 140, 0.6))
  // with the painted slab: a soft gold glow on its face instead of dashes
  background: var(--rk-sell-panel-glow, none)
  animation: sell-dash 1.6s linear infinite
@keyframes sell-dash
  from
    opacity: 0.4
  50%
    opacity: 1
  to
    opacity: 0.4
.sell-zone__coin
  width: clamp(34px, 40cqh, 56px)
  aspect-ratio: 1 / 1
  animation: sell-coin 0.9s ease-in-out infinite alternate
.is-hover .sell-zone__coin
  animation-duration: 0.3s
.sell-zone__coin-img
  width: 100%
  height: 100%
  filter: drop-shadow(0 0 8px rgba(255, 210, 60, 0.9))
@keyframes sell-coin
  from
    transform: translateY(0) rotate(-8deg) scale(1)
  to
    transform: translateY(-8%) rotate(8deg) scale(1.08)
.sell-zone__gain
  color: #ffe27a
  font-weight: 900
  font-size: clamp(20px, 5vh, 34px)
  line-height: 1

.sell-morph-enter-active
  transition: opacity 0.16s ease, transform 0.2s cubic-bezier(0.3, 1.4, 0.5, 1)
.sell-morph-leave-active
  transition: opacity 0.12s ease, transform 0.12s ease
.sell-morph-enter-from, .sell-morph-leave-to
  opacity: 0
  transform: scale(0.9)

@media (prefers-reduced-motion: reduce)
  .sell-zone__ring, .sell-zone__coin
    animation: none
  .is-selling .shop-row, .is-selling .shop-row.is-sized
    transform: none
</style>
