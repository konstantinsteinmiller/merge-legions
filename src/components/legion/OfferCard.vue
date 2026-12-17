<script setup lang="ts">
/**
 * One shop offer (GDD §2 / §11). A unit card shows the unit token (family ring
 * + rank pips); a relic card its skill icon on a gold socket; Soul Pact wears
 * violet and is DRAGGED onto a unit. Under every card hangs its BUY button: a
 * green coin + price pill, no words (onboarding report §3: a quarter of the
 * first-timers saw the buy hint and never bought — a card does not look like
 * something you press, a green price pill does). It buys exactly like a tap
 * on the card: it IS part of the card's tap target (`data-buy-btn` only lets
 * the analytics tell the two apart); a unit lands on the merge board. Sold cards stay where they were and dim (positions never jump);
 * frozen ones carry an ice overlay; unaffordable ones desaturate, never hide.
 *
 * Tap / drag are read by the scene's pointer pipeline through
 * `data-drag-src="shop-i"`; only the freeze toggle is a real button here.
 *
 * Touch targeting: Chrome snaps a touch that lands on nothing "tappable" to
 * the nearest thing that is. A plain div is not, the freeze <button> is, so a
 * finger on the card body used to become a FREEZE (measured: every card-centre
 * touch on a 44 px card, the upper third of a 90 px one). The card therefore
 * declares a (no-op) click listener — that alone makes it a tap target of its
 * own — the badge's widened hit area only grows outward, off the card, and
 * the pointer pipeline hands back any touch the browser still moves onto the
 * badge from outside it (`useLegionDrag` onDown).
 */
import { cssUrl } from '@/utils/function'
import { computed } from 'vue'
import useLegionText from '@/use/useLegionText'
import UnitToken from '@/components/legion/UnitToken.vue'
import RelicIcon from '@/components/legion/RelicIcon.vue'
import IconCoin from '@/components/icons/IconCoin.vue'
import FamilyGlyph from '@/components/legion/FamilyGlyph.vue'
import { FAMILIES } from '@/game/legion/families'
import { featureVisible, featureFresh } from '@/use/useFeatureReveal'
import type { ShopOffer } from '@/game/legion/types'
import { runeIconSrc, runeKitSrc } from '@/use/useRuneKit'
import { shippedSrc } from '@/use/useArtOverrides'
import { vFitText, softHyphenate } from '@/use/useFitText'
import type { FamilyId } from '@/game/legion/types'
import useLegionRun from '@/use/useLegionRun'
import { twinBadge } from '@/use/evolutionPath'
import IngredientUnit from '@/components/organisms/IngredientUnit.vue'
/** The painted snowflake (Rune Forge helper icons); the SVG stays the fallback. */
const freezeArt = runeIconSrc('freeze')
/** The kit's emerald gem button frames the price (the CSS pill is the fallback). */
const buyArt = !!runeKitSrc('btn-buy')
/** kit 21: the twin badge's painted socket and tag plate (#17). */
const badgeArt = !!runeKitSrc('form-socket') && !!runeKitSrc('evo-plate')

const props = defineProps<{
  offer: ShopOffer
  index: number
  affordable: boolean
  selected?: boolean
  carried?: boolean
  /** First relic card in the row gets a little breathing room. */
  firstRelic?: boolean
}>()

const emit = defineEmits<{ (e: 'freeze', index: number): void }>()

const { t, unitName, relicName } = useLegionText()

const isUnit = computed(() => props.offer.kind === 'unit' && !!props.offer.unit)
const isPact = computed(() => props.offer.kind === 'relic' && props.offer.relic === 'soulPact')
const lessonAnchor = computed(() => (isUnit.value ? `shop-card-${props.index}` : 'shop-relic'))
/** The painted card per family, and one for skills (`reports/smash-b/kit7.mjs`).
 *  ABSOLUTE: a custom property's relative url() resolves against the stylesheet
 *  that uses it, which a `--base=./` portal build moves (see useRuneKit). */
const cardArtUrl = (name: FamilyId | 'skill'): string | null => {
  const src = shippedSrc(`images/legion/ui/cards/${name}.webp`)
  if (!src) return null
  try { return new URL(src, document.baseURI).href } catch { return src }
}
const famStyle = computed(() => {
  const u = props.offer.unit
  const art = cardArtUrl(u ? u.family : 'skill')
  const vars: Record<string, string> = art ? { '--card-art': cssUrl(art) } : {}
  if (!u) return vars
  const f = FAMILIES[u.family]
  return { ...vars, '--fc': f.color, '--fd': f.colorDeep }
})
const hasArt = computed(() => '--card-art' in famStyle.value)

const ariaLabel = computed(() => {
  const o = props.offer
  const name = o.unit ? unitName(o.unit) : o.relic ? relicName(o.relic) : ''
  return o.sold ? t('legion.aria.sold', { name }) : t('legion.aria.offer', { name, cost: o.cost })
})

// #17: "1/2 → evolves" — in run 1's first shops a card that twins an owned unit shows the
// dark silhouette of the form the pair would make (the open loop of the evolution strip).
const legion = useLegionRun()
const badge = computed(() => twinBadge(props.offer, [...legion.line.value, ...legion.bench.value], legion.run.value.runIndex, legion.round.value))

const canFreeze = computed(() => featureVisible('freeze') && !props.offer.sold)

/** The pointer pipeline does the work; the listener only marks the card as a
 *  tap target for the browser's touch adjustment (see the header). */
const markTappable = (): void => {}
</script>

<template lang="pug">
  div.offer-card(
    role="button"
    :aria-label="ariaLabel"
    :data-drag-src="'shop-' + index"
    :data-lesson="lessonAnchor"
    :style="famStyle"
    :class="{\
      'is-unit': isUnit,\
      'is-relic': !isUnit && !isPact,\
      'is-pact': isPact,\
      'is-sold': offer.sold,\
      'is-frozen': offer.frozen && !offer.sold,\
      'is-poor': !affordable && !offer.sold,\
      'is-selected': selected,\
      'is-carried': carried,\
      'is-first-relic': firstRelic,\
      'has-art': hasArt\
    }"
    @click="markTappable"
  )
    div.card-base
    div.card-face
      div.card-shine
      //- Nameplate (roadmap #1, Phase B): name + family glyph, so three cards
      //- read as three units and twins read as twins.
      div.card-name(v-if="isUnit && offer.unit && !offer.sold")
        FamilyGlyph.card-glyph(:family="offer.unit.family")
        span.card-name__txt.game-text(v-fit-text="unitName(offer.unit)") {{ softHyphenate(unitName(offer.unit)) }}
      //- The portrait area — `data-ghost-size` inside the token / icon sizes
      //- the drag ghost from it.
      div.card-portrait
        template(v-if="!offer.sold")
          UnitToken(v-if="isUnit && offer.unit" :family="offer.unit.family" :rank="offer.unit.rank" :still="true")
          div.relic-socket(v-else-if="offer.relic")
            RelicIcon(:relic="offer.relic")
        div.sold-socket(v-else)
      //- #17: one more of these and it evolves — "1/2" + the next form, dark.
      div.twin-badge(v-if="badge" aria-hidden="true" :class="{ 'is-painted': badgeArt }")
        span.twin-badge__unit
          IngredientUnit(:tier="badge.nextTier" bare still)
        span.twin-badge__n.game-text 1/2
      //- Ice: frost gradient + crystal shards in two corners.
      div.ice(v-if="offer.frozen && !offer.sold" aria-hidden="true")
        span.ice-shard.ice-shard--a
        span.ice-shard.ice-shard--b
    //- The BUY button hangs off the card's bottom edge: coin + price inside the
    //- kit's painted emerald gem button (slate when too poor).
    div.buy-btn(v-if="!offer.sold" data-buy-btn aria-hidden="true" :class="{ 'is-painted': buyArt }")
      span.buy-btn__face
        IconCoin.cost-coin
        span.cost-num.game-text {{ offer.cost }}
    button.freeze-btn(
      v-if="canFreeze"
      type="button"
      :data-lesson="'freeze-' + index"
      :aria-label="offer.frozen ? t('legion.aria.unfreeze') : t('legion.aria.freeze')"
      :aria-pressed="offer.frozen"
      :class="{ 'is-on': offer.frozen, 'reveal-pop reveal-fresh': featureFresh('freeze') }"
      @click.stop="emit('freeze', index)"
    )
      img.freeze-btn__art(v-if="freezeArt" :src="freezeArt" alt="" draggable="false")
      svg(v-else viewBox="0 0 24 24" aria-hidden="true")
        g(stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none")
          path(d="M12 3 V21 M4.2 7.5 L19.8 16.5 M4.2 16.5 L19.8 7.5")
          path(d="M9.5 4.6 L12 6.8 L14.5 4.6 M9.5 19.4 L12 17.2 L14.5 19.4")
</template>

<style scoped lang="sass">
@property --cw
  syntax: '<length>'
  inherits: true
  initial-value: 64px
.offer-card
  position: relative
  container: offer-card / inline-size
  // --card-w is the shop row's formula in cq units, meant to resolve against
  // the row (.shop-row is the size container). Resolved HERE, on the card,
  // that still holds (an element never queries itself); the children below
  // sit inside the card's own `offer-card` container, where the same formula
  // would measure the card. So they read --cw: a registered length, i.e. the
  // pixels computed here, inherited (2026-12-14: names at 6 px, small coins).
  --cw: var(--card-w, 64px)
  width: var(--cw)
  height: var(--card-h, 80px)
  flex: 0 0 auto
  touch-action: none
  cursor: pointer
  -webkit-tap-highlight-color: transparent
  transition: filter 0.2s ease, opacity 0.2s ease, transform 0.18s cubic-bezier(0.3, 1.4, 0.5, 1)
  animation: card-in 0.42s cubic-bezier(0.3, 1.3, 0.5, 1) backwards
  animation-delay: var(--card-delay, 0ms)
  &.is-first-relic
    margin-left: var(--relic-gap, 6px)

@keyframes card-in
  0%
    opacity: 0
    transform: perspective(300px) rotateY(80deg) translateY(10%) scale(0.85)
  60%
    opacity: 1
    transform: perspective(300px) rotateY(-8deg) translateY(-2%) scale(1.03)
  100%
    opacity: 1
    transform: none

// The 3D plate: a darker base the face sits on.
.card-base
  position: absolute
  inset: 3px 0 -3px 0
  border-radius: 16%/13%
  background: #070b18
.card-face
  position: absolute
  inset: 0
  border-radius: 16%/13%
  overflow: hidden
  background: radial-gradient(120% 70% at 50% 0%, rgba(120, 150, 220, 0.3) 0%, rgba(20, 28, 54, 0.95) 60%), linear-gradient(180deg, #1c2748 0%, #0f1630 100%)
  box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.12), inset 0 -8px 14px rgba(0, 0, 0, 0.35)
.is-unit .card-face
  // Rune Forge card frame over a soft family glow (the gradient is the
  // fallback without the art).
  background: radial-gradient(70% 45% at 50% 55%, color-mix(in srgb, var(--fd) 75%, transparent) 0%, rgba(20, 28, 54, 0) 70%), var(--rk-card, none) center / 100% 100% no-repeat, linear-gradient(180deg, #24324e 0%, #141c30 100%)
  box-shadow: inset 0 0 0 2px var(--fc), inset 0 0 0 3.5px rgba(0, 0, 0, 0.45), inset 0 -8px 14px rgba(0, 0, 0, 0.35)
.is-relic .card-face
  background: radial-gradient(110% 70% at 50% 10%, #6a4a10 0%, #22170a 65%), #140e06
  box-shadow: inset 0 0 0 2px #ffd23a, inset 0 0 0 3.5px rgba(0, 0, 0, 0.5), inset 0 -8px 14px rgba(0, 0, 0, 0.35)
.is-pact .card-face
  background: radial-gradient(110% 70% at 50% 10%, #5a2a9a 0%, #1a0c30 65%), #12081f
  box-shadow: inset 0 0 0 2px #c38bff, inset 0 0 0 3.5px rgba(0, 0, 0, 0.5), inset 0 -8px 14px rgba(0, 0, 0, 0.35)

// ── Painted cards (owner, 2026-12-13): each family wears its own painted card,
// skills (Soul Pact too) the golden one. The art IS the frame, so the drawn
// coloured borders go; the gradients above stay the fallback without it.
.has-art
  .card-base
    border-radius: 9%/7%
  .card-face
    border-radius: 9%/7%
    background: var(--card-art) center / 100% 100% no-repeat
    box-shadow: none
  // the nameplate sits in the painted top band, over the notch
  .card-name
    top: 5%
    left: 7%
    right: 7%
    height: 14%
    background: linear-gradient(180deg, rgba(20, 28, 44, 0.86), rgba(10, 15, 26, 0.86))
    box-shadow: inset 0 0 0 1px rgba(224, 164, 86, 0.75), 0 1px 2px rgba(0, 0, 0, 0.5)
  .relic-socket
    background: radial-gradient(circle, rgba(255, 220, 120, 0.22), rgba(0, 0, 0, 0) 70%)
  &.is-pact .relic-socket
    background: radial-gradient(circle, rgba(200, 140, 255, 0.45), rgba(0, 0, 0, 0) 70%)
  &.is-pact .card-face
    // the skill card, but Soul Pact keeps its violet: a soft inner light
    box-shadow: inset 0 0 18px rgba(170, 110, 255, 0.55)
  &.is-selected .card-face
    box-shadow: 0 0 18px 4px rgba(255, 210, 90, 0.85)

// A slow diagonal glint across relic cards — they are the special offer.
.card-shine
  position: absolute
  inset: 0
  pointer-events: none
  opacity: 0
// Swept by a TRANSFORM (composited) — see TraitChips' shimmer; ∓80 % of 2.6 W
// is the old background-position ±130 % of a 260 % image.
.is-relic .card-shine, .is-pact .card-shine
  inset: 0 auto 0 0
  width: 260%
  opacity: 1
  background: linear-gradient(115deg, transparent 35%, rgba(255, 255, 255, 0.35) 48%, transparent 60%)
  animation: card-glint 3.2s ease-in-out infinite
// Weak devices (useQuality `fxCalm`): no shine sweeping the relic cards.
:global(html.fx-calm .card-shine)
  display: none
@keyframes card-glint
  0%, 55%
    transform: translateX(-80%)
  100%
    transform: translateX(80%)

.card-portrait
  position: absolute
  left: 5%
  right: 5%
  top: 4%
  bottom: 17%
.is-unit .card-portrait
  top: 19%
  bottom: 15%

// ── Nameplate: a dark slate tab with a bronze rim across the card's top ──
.card-name
  position: absolute
  left: 4%
  right: 4%
  top: 3.5%
  height: 15%
  z-index: 1
  display: flex
  align-items: center
  justify-content: center
  gap: 3%
  // the freeze badge overhangs the plate's right end (badge − its 7 px
  // overhang − the plate's 4 % inset): keep the name clear of it
  --pr: max(5cqw, calc(clamp(15px, var(--cw) * 0.36, 26px) - 7px - 4cqw + 1px))
  padding: 0 var(--pr) 0 5%
  border-radius: 6px
  background: linear-gradient(180deg, #2c3c58, #182234)
  box-shadow: inset 0 0 0 1.5px #b47a36, 0 1px 2px rgba(0, 0, 0, 0.5)
.card-glyph
  flex: none
  width: auto
  height: 82%
  aspect-ratio: 1
.card-name__txt
  min-width: 0
  overflow: hidden
  white-space: nowrap
  text-overflow: ellipsis
  // The LARGEST size, from the card's width (100cqw, the `offer-card` container).
  // `v-fit-text` measures the name and steps it down (or onto two lines) to fit:
  // the old estimate from the name's length (0.5 em a letter) under-sized the
  // wide capitals and cut "Magma Moth" at both ends (owner 2026-12-16).
  font-size: clamp(6px, 11.5cqw, 13px)
  line-height: 1
  color: #ffe2a0
  text-shadow: 0 1px 0 #2a1806
  // A centred BLOCK, not a centred flex box: an overflowing flex line spilled out
  // on both sides and cut the first letter ("agma Moti", owner 2026-12-16), and
  // ellipsis never worked on it. `v-fit-text` measures the name and shrinks it
  // to fit; the font size above is only its maximum.
  display: block
  text-align: center
  // the plate centres it vertically (align-items); room for the text shadow
  padding-bottom: 1px
  // a long name the fit could only keep readable on two lines (German compounds)
  &.is-fit-2line
    white-space: normal
    text-overflow: clip
    // break at the soft hyphens softHyphenate() put in (Windows Chrome has no
    // dictionary for `auto`); `anywhere` only as the last resort
    hyphens: manual
    overflow-wrap: anywhere
    line-height: 1
    padding-bottom: 0
// A card too narrow for any legible name (the compact landscape console on a
// short window): the family glyph alone tells the cards apart.
@container offer-card (max-width: 46px)
  .card-name__txt
    display: none
// A phone-sized card (under 100 px): the family glyph would take a third of
// the plate and leave the name at 6 px. The card's painted frame and the
// portrait already carry the family there, so the name gets the room.
@container offer-card (min-width: 46.01px) and (max-width: 100px)
  .card-glyph
    display: none
  .card-name__txt
    font-size: clamp(6px, 13cqw, 13px)
.relic-socket
  // centred in the portrait box both ways (it hugged the box's top-left: the
  // box is not a flex container, so the spare 14 % all went to the right)
  position: absolute
  left: 50%
  top: 50%
  translate: -50% -50%
  width: 86%
  max-height: 100%
  aspect-ratio: 1 / 1
  border-radius: 50%
  padding: 8%
  background: radial-gradient(circle, rgba(255, 220, 120, 0.35), rgba(0, 0, 0, 0) 70%)
.is-pact .relic-socket
  background: radial-gradient(circle, rgba(200, 140, 255, 0.4), rgba(0, 0, 0, 0) 70%)
.sold-socket
  width: 58%
  aspect-ratio: 1 / 1
  border-radius: 50%
  border: 2px dashed rgba(255, 255, 255, 0.18)

.buy-btn
  // The Rune Forge emerald gem button (`--rk-btn-buy`, already 2.6 : 1, so a
  // plain 100 % background — the Poki recorder's DOM snapshot drops
  // border-image). Without the painted kit: the chunky green CSS pill.
  --bh: clamp(20px, calc(var(--cw) * 0.32), 36px)
  position: absolute
  left: 50%
  bottom: calc(var(--bh) * -0.62)
  translate: -50% 0
  z-index: 2
  width: calc(var(--bh) * 2.6)
  height: var(--bh)
  padding-bottom: calc(var(--bh) * 0.12)
  border-radius: 999px
  background: #0c3a20
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.55), 0 0 0 1.5px rgba(5, 18, 10, 0.9)
  line-height: 1
  cursor: pointer
.buy-btn__face
  display: flex
  align-items: center
  justify-content: center
  gap: 3px
  width: 100%
  height: 100%
  border-radius: 999px
  background: linear-gradient(180deg, #8af0a4 0%, #3ccb6c 42%, #1f9a4e 100%)
  box-shadow: inset 0 1.5px 0 rgba(255, 255, 255, 0.65), inset 0 -2px 0 rgba(8, 60, 30, 0.45)
  transition: transform 0.08s ease, filter 0.12s ease
// The painted gem: the art IS the face; no rim, the text sits in the gem.
.buy-btn.is-painted
  padding-bottom: 0
  border-radius: 0
  background: var(--rk-btn-buy) center / 100% 100% no-repeat
  box-shadow: none
  filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.55))
  .buy-btn__face
    background: none
    box-shadow: none
    padding: 0 18% 4%
    gap: 4%
  .cost-coin
    filter: drop-shadow(0 1px 1px rgba(4, 40, 18, 0.85))
  .cost-num
    text-shadow: 0 1px 0 #05381a, 0 0 4px rgba(4, 50, 20, 0.85), 0 0 1px #05381a
.is-poor .buy-btn.is-painted
  background: var(--rk-btn-buy-off) center / 100% 100% no-repeat
  .buy-btn__face
    background: none
  .cost-num
    color: #ffc0c0
    text-shadow: 0 1px 0 #2a0c0c, 0 0 4px rgba(30, 8, 8, 0.9)
.offer-card:active:not(.is-sold) .buy-btn__face
  transform: translateY(calc(var(--bh) * 0.1))
  filter: brightness(1.08)
@media (hover: hover) and (pointer: fine)
  .offer-card:hover:not(.is-sold):not(.is-poor) .buy-btn__face
    filter: brightness(1.12)
.cost-coin
  width: clamp(12px, calc(var(--cw) * 0.22), 20px)
  height: clamp(12px, calc(var(--cw) * 0.22), 20px)
  filter: drop-shadow(0 1px 0 rgba(8, 50, 24, 0.7))
.cost-num
  color: #fff
  font-weight: 900
  font-size: clamp(11px, calc(var(--cw) * 0.2), 17px)
  text-shadow: 0 1px 0 #0b4a25, 0 0 3px rgba(8, 60, 30, 0.6)
// Too poor: the pill turns slate, the price red (the card dims around it).
.is-poor .buy-btn__face
  background: linear-gradient(180deg, #8a96a8 0%, #5c6678 55%, #424a58 100%)
.is-poor .buy-btn
  background: #1e232c
.is-poor .cost-num
  color: #ffb0b0
  text-shadow: 0 1px 0 #3a1414

// ── States ──
.is-poor
  filter: saturate(0.45) brightness(0.82)
.is-sold
  animation: none
  opacity: 0.4
  filter: saturate(0.2)
  cursor: default
  .card-face
    box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.08)
// The painted empty slot (Rune Forge): a sold card leaves a calm recess.
.is-sold:has(.sold-socket)
  .card-face
    background: var(--rk-card-slot, none) center / 100% 100% no-repeat, var(--rk-card-slot-clear, linear-gradient(180deg, #1c2748 0%, #0f1630 100%))
    box-shadow: var(--rk-card-slot-clear, inset 0 0 0 2px rgba(255, 255, 255, 0.08))
  .sold-socket
    display: var(--rk-card-slot-clear, block)
  .card-base
    display: var(--rk-card-slot-clear, block)
.is-selected
  transform: translateY(-8%) scale(1.06)
  z-index: 2
  .card-face
    box-shadow: inset 0 0 0 2.5px #fff, 0 0 18px 4px rgba(200, 140, 255, 0.8)
.is-carried .card-portrait
  opacity: 0.25

// ── Ice ──
.ice
  position: absolute
  inset: 0
  pointer-events: none
  border-radius: inherit
  background: linear-gradient(160deg, rgba(210, 240, 255, 0.5) 0%, rgba(140, 200, 255, 0.18) 40%, rgba(170, 220, 255, 0.35) 100%)
  box-shadow: inset 0 0 0 2px #bfe8ff, inset 0 0 14px rgba(190, 235, 255, 0.8)
  animation: ice-in 0.35s ease-out both
.ice-shard
  position: absolute
  width: 34%
  height: 34%
  background: linear-gradient(135deg, rgba(255, 255, 255, 0.95), rgba(170, 225, 255, 0.4))
  clip-path: polygon(0 0, 100% 0, 60% 22%, 45% 55%, 22% 45%, 0 100%)
.ice-shard--a
  left: 0
  top: 0
.ice-shard--b
  right: 0
  bottom: 0
  rotate: 180deg
  opacity: 0.8
@keyframes ice-in
  from
    opacity: 0
    transform: scale(1.12)
  to
    opacity: 1
    transform: scale(1)

// ── Freeze toggle: a small snowflake badge on the corner (44px hit area) ──
.freeze-btn
  position: absolute
  top: -7px
  right: -7px
  // (its ::before keeps the bigger hit area; the badge itself stays a corner
  // badge on a narrow card instead of covering half of it)
  width: clamp(15px, calc(var(--cw) * 0.36), 26px)
  height: clamp(15px, calc(var(--cw) * 0.36), 26px)
  opacity: 0.82
  border-radius: 50%
  display: grid
  place-items: center
  color: #bfe8ff
  // the painted bronze ring (Rune Forge) round the painted snowflake
  border-image: var(--rk-ring) 50% fill / 50% stretch
  background: var(--rk-ring-clear, rgba(8, 20, 40, 0.92))
  box-shadow: var(--rk-ring-clear, 0 0 0 1.5px rgba(160, 215, 255, 0.55))
  filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.5))
  cursor: pointer
  z-index: 3
  transition: transform 0.15s ease, background 0.15s ease
  svg
    width: 64%
    height: 64%
  .freeze-btn__art
    width: 72%
    height: 72%
    object-fit: contain
    filter: grayscale(0.5) brightness(0.85)
  // A bigger target for a finger aimed at the badge — outward only (up into
  // the gap above the card, a little to the right), never over the card body
  // it sits on nor into the neighbour card. The pointer pipeline treats this
  // box as the badge's whole claim: a touch outside it is the card's.
  &::before
    content: ''
    position: absolute
    inset: -8px -3px 0 0
  &:active
    transform: scale(0.88)
  &.is-on
    opacity: 1
    color: #0b2a44
    background: radial-gradient(circle at 40% 35%, #ffffff, #9fdcff 70%)
    filter: drop-shadow(0 0 6px rgba(160, 220, 255, 0.95))
    .freeze-btn__art
      filter: none

@media (prefers-reduced-motion: reduce)
  .offer-card
    animation: none
  .card-shine
    animation: none !important
  .ice
    animation: none
// ── #17 twin badge: the next form, dark, with "1/2" ──
.twin-badge
  position: absolute
  top: 22%
  right: 4%
  z-index: 3
  width: 34%
  aspect-ratio: 1
  pointer-events: none
  border-radius: 50%
  background: radial-gradient(closest-side, rgba(10, 14, 24, 0.9), rgba(10, 14, 24, 0.75) 70%, transparent 72%)
  box-shadow: 0 0 0 1.5px #e0b25a, 0 0 8px 2px color-mix(in srgb, var(--fc, #ffd25a) 55%, transparent)
  animation: twin-badge-bob 1.6s ease-in-out infinite
.twin-badge__unit
  position: absolute
  inset: 10%
  filter: brightness(0) drop-shadow(0 0 1px color-mix(in srgb, var(--fc, #ffd25a) 90%, #fff))
.twin-badge__n
  position: absolute
  left: 50%
  bottom: -18%
  translate: -50% 0
  padding: 0 4px
  border-radius: 6px
  font-size: clamp(9px, 2.6cqh, 13px)
  line-height: 1.25
  color: #ffe08a
  background: rgba(10, 14, 24, 0.92)
  box-shadow: 0 0 0 1px #b98a3e
  white-space: nowrap
.twin-badge.is-painted
  background: var(--rk-form-socket) center / 100% 100% no-repeat
  box-shadow: none
  filter: drop-shadow(0 0 5px color-mix(in srgb, var(--fc, #ffd25a) 60%, transparent))
  .twin-badge__unit
    inset: 20%
  .twin-badge__n
    background: none
    box-shadow: none
    border-style: solid
    border-color: transparent
    border-width: 0 0.6em
    border-image: var(--rk-evo-plate) 0 17% fill / 0 0.6em stretch
    padding: 0.1em 0
@keyframes twin-badge-bob
  0%, 100%
    translate: 0 0
  50%
    translate: 0 -2px
@media (prefers-reduced-motion: reduce)
  .twin-badge
    animation: none
</style>
