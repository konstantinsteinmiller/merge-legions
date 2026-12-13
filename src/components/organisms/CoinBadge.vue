<script setup lang="ts">
/**
 * The wallet badge (`epic_coins`). Two looks for the one wallet:
 *   variant 'coin'  (default) — the predecessor game's gold badge, kept as-is
 *                   for the dormant MIW screens;
 *   variant 'chest' — Merge Legions' WAR CHEST: the painted chest on a royal
 *                   violet plate (art-style §4 "war chest"), so it can never be
 *                   mistaken for the round gold coin of the shop. It swells and
 *                   rings when gold arrives (the fly-in lands on it).
 */
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCoin from '@/components/icons/IconCoin.vue'
import IconWarChest from '@/components/icons/IconWarChest.vue'
import useEpicConfig from '@/use/useEpicConfig'
import { isCompactHud } from '@/use/useUser'
import { formatBig } from '@/utils/bigNumber'
import {
  registerAdChordTap, adChordTapCount,
  AD_CHORD_TAP_THRESHOLD, AD_CHORD_HINT_AT
} from '@/use/useAdDebugChord'

const props = withDefaults(defineProps<{ variant?: 'coin' | 'chest' }>(), { variant: 'coin' })
const isChest = computed(() => props.variant === 'chest')
const { t } = useI18n()

const { coins } = useEpicConfig()

// War chest: a swell + ring each time gold lands in it — timed to when the
// fly-in's first gems arrive (useCoinExplosion: 600 ms burst + ~500 ms flight),
// not to the instant the balance changed.
const GEMS_LAND_MS = 1050
const gain = ref(0)
let gainTimer: ReturnType<typeof setTimeout> | null = null
let landTimer: ReturnType<typeof setTimeout> | null = null
watch(coins, (now, before) => {
  if (!isChest.value || !(now > before)) return
  if (landTimer) clearTimeout(landTimer)
  landTimer = setTimeout(() => {
    gain.value++
    if (gainTimer) clearTimeout(gainTimer)
    gainTimer = setTimeout(() => { gain.value = 0 }, 900)
  }, GEMS_LAND_MS)
})
onBeforeUnmount(() => {
  if (gainTimer) clearTimeout(gainTimer)
  if (landTimer) clearTimeout(landTimer)
})

// Abbreviate big wallets: 1435 → "1.4k", 4.5m, 1.2b, 1.3t, 2.5qa … One
// decimal, FLOORED so the badge never shows more than the player actually has;
// trailing ".0" dropped (2000 → "2k"). Under 1000 shows the exact count.
const display = computed(() => formatBig(coins.value, { decimals: 1, floor: true, trim: true, lower: true }))

// Exposed so siblings (e.g. TreasureChest) can target the badge for fly-to VFX.
// Stays on `.coin-badge` itself, NOT on the positioning wrapper added for the
// chord readout — the coin-fly animations aim at this rect.
const rootEl = ref<HTMLElement | null>(null)
defineExpose({ rootEl })

// Hidden debug chord: 20 taps here inside 30 s force a midgame interstitial.
// See `useAdDebugChord.ts` for why it ships in every build. The readout only
// appears once a chord is clearly under way, so it is invisible to a player who
// happens to poke their gold counter.
const showChordCount = computed(() => adChordTapCount.value >= AD_CHORD_HINT_AT)
</script>

<template lang="pug">
  //- Compact mode shrinks the REAL box (padding, icon size, font), never a
  //- transform: a scaled badge keeps its original footprint in the top bar and
  //- the merge grid gets none of the room back. See `isCompactHud`.
  //- The wrapper exists only to anchor the chord readout: `.coin-badge` itself
  //- is `overflow: hidden` (the shine sweep), so an absolutely-positioned child
  //- of it would be clipped.
  div.coin-badge-wrap.relative.flex.items-center
    //- Chord taps are read on pointerdown AND touchstart AND click — one of the
    //- three is missing or unreliable depending on the WebView (the CG mobile
    //- app, the GD iframe, …), and `useAdDebugChord` coalesces the duplicates a
    //- single physical tap produces. No `cursor-pointer`: the badge must not
    //- advertise itself as interactive.
    div.coin-badge.relative.flex.items-center.rounded-full.font-bold(
      ref="rootEl"
      @pointerdown="registerAdChordTap"
      @touchstart="registerAdChordTap"
      @click="registerAdChordTap"
      style="touch-action: manipulation; -webkit-tap-highlight-color: transparent;"
      :role="isChest ? 'img' : undefined"
      :aria-label="isChest ? t('legionMeta.armory.balanceAria', { n: coins }) : undefined"
      :data-war-chest="isChest ? '' : undefined"
      :class="[isCompactHud\
        ? 'gap-1 pl-0.5 pr-1.5 py-0 text-[11px] coin-badge--compact'\
        : 'gap-2 pl-1 pr-3 py-1 text-sm sm:text-base', { 'coin-badge--chest': isChest, 'is-gain': gain > 0 }]"
    )
      div.coin-badge__icon.flex.items-center.justify-center.rounded-full
        IconWarChest.coin-badge__chest(v-if="isChest")
        IconCoin(
          v-else
          class="drop-shadow"
          class="coin-badge__coin"
        )
      span.game-text.coin-badge__value {{ display }}
      span.coin-badge__ring(v-if="gain" :key="gain" aria-hidden="true")

    //- Debug readout — exempt from i18n (a debug overlay, not player copy).
    div.coin-badge__chord.absolute.pointer-events-none(
      v-if="showChordCount"
    ) {{ adChordTapCount }}/{{ AD_CHORD_TAP_THRESHOLD }}
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

.coin-badge
  // The painted HUD chip (Rune Forge): a slate plate in a bronze rim with an
  // icon socket on its left, the plate the HUD's rank and gold chips wear.
  // --b is its height; the drawn slate pill stays the fallback without art.
  --b: 40px
  height: var(--b)
  border: 0 solid transparent
  border-image: var(--rk-hud-chip, var(--rk-hud-plate)) 25% 9% 25% 33% fill / calc(var(--b) * 0.25) calc(var(--b) * 0.21) calc(var(--b) * 0.25) calc(var(--b) * 0.75) stretch
  background: var(--rk-hud-plate-clear, linear-gradient(180deg, #2f4262 0%, #1a2436 100%))
  box-shadow: var(--rk-hud-plate-clear, 0 0 0 1px var(--rk-ink), inset 0 0 0 2px var(--rk-bronze))
  padding-top: 0 !important
  padding-bottom: 0 !important
  // the socket (drawn in the plate's left end) holds the icon; the digits start after it
  padding-left: calc(var(--b) * 0.84) !important
  padding-right: calc(var(--b) * 0.32) !important
  filter: drop-shadow(0 2px 1px rgba(3, 6, 12, 0.5))
  // No overflow clip: the icon stands in the plate's socket, which lies in the
  // left BORDER slice (a clip to the padding box cut it off). The shine is a
  // background on its own layer and needs no clip.

  // Thinner frame + tighter tracking on tiny viewports — 2px of border on all
  // four sides is a visible slice of a 20px-tall badge.
  &--compact
    --b: 26px
    letter-spacing: 0

    .coin-badge__value
      letter-spacing: 0

  &::before
    content: ''
    position: absolute
    inset: 0
    background: linear-gradient(115deg, transparent 35%, rgba(255, 255, 255, 0.22) 50%, transparent 65%)
    background-size: 250% 100%
    animation: coin-shine 3.5s linear infinite
    animation-play-state: var(--rk-idle)
    border-radius: calc(var(--b) * 0.3)
    pointer-events: none

  // Centred on the painted socket: 0.486 × the plate's height from its left
  // edge (measured on hud-chip.webp). The plate is a border-image over a
  // ZERO border, so that edge is the padding box's own.
  &__icon
    position: absolute
    left: calc(var(--b) * 0.486)
    top: 50%
    width: calc(var(--b) * 0.56)
    height: calc(var(--b) * 0.56)
    translate: -50% -50%
    background: none

  &__value
    position: relative
    +rk-display
    color: var(--rk-gold-hi)
    letter-spacing: 0.5px

// ── War chest (Merge Legions): the royal violet plate, set in bronze ──
.coin-badge--chest
  // the same painted chip as every wallet (the violet plate was the old skin);
  // the chest in the socket says which purse it is
  // No disc behind the chest: a round, glowing, radially shaded medallion IS the
  // coin's silhouette whatever its colour, and it read as "a coin behind the
  // chest". The painted chest stands on the violet plate on its own.
  .coin-badge__icon
    background: none
    border: 0
    border-radius: 0
    box-shadow: none
  .coin-badge__value
    color: var(--rk-cream)
  &.is-gain
    animation: chest-gain 0.7s cubic-bezier(0.3, 1.5, 0.5, 1)
.coin-badge__coin
  width: 82%
  height: 82%
.coin-badge__chest
  width: 112%
  height: 112%
  max-width: none
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.6))
.coin-badge__ring
  position: absolute
  inset: 0
  border-radius: 999px
  pointer-events: none
  box-shadow: inset 0 0 0 2px var(--rk-gold-hi), inset 0 0 12px 4px rgba(255, 200, 80, 0.6)
  animation: chest-ring 0.8s ease-out forwards
@keyframes chest-gain
  0%
    scale: 1
  35%
    scale: 1.14
  65%
    scale: 0.97
  100%
    scale: 1
@keyframes chest-ring
  0%
    opacity: 1
  100%
    opacity: 0
@media (prefers-reduced-motion: reduce)
  .coin-badge--chest.is-gain, .coin-badge__ring
    animation: none

// Hidden-chord progress readout. Sits UNDER the badge (outside its
// `overflow: hidden`), right-aligned so it can't push the top bar wider.
.coin-badge__chord
  top: 100%
  right: 0
  margin-top: 2px
  padding: 0 4px
  border-radius: 4px
  background: rgba(4, 8, 18, 0.82)
  color: #9fd8ff
  font-size: 9px
  font-weight: 700
  line-height: 13px
  letter-spacing: 0.5px
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace

@keyframes coin-shine
  0%
    background-position: 200% 0
  100%
    background-position: -100% 0
</style>
