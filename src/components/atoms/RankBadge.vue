<script setup lang="ts">
import { shippedSrc } from '@/use/useArtOverrides'
import { SHIPPED_ICON } from '@/game/legionArtKeys'
/**
 * ─── "#1,130 of 2,345" — the global rank ─────────────────────────────────────
 *
 * The whole leaderboard, reduced to one small badge. There is no list and no
 * modal: the placing and the population are the part players read, and "of
 * 2,345" is what makes the placing mean something.
 *
 * Two shapes (`variant`), one layout — the trophy, then the rank over a small
 * "of 2,345":
 *   • `tag`  — the run-end card's badge;
 *   • `chip` — the HUD pill beside the league badge (`LegionHud`), on the
 *              painted `chip` plate like the gold badge beside it.
 * Every placement wears the painted leaderboard plate (`rank-plate`, kit
 * sheet 11: bronze, a gold laurel round its left end, the trophy set in the
 * laurel's curl). The HUD row once used the round-ended chip pill, whose
 * bronze end sat behind the trophy like a second disc (owner, 2026-12-13).
 *
 * THREE STATES, and only one of them is a number:
 *
 *   • a rank         → `#1,130`, plus `of 2,345` once the population is known
 *   • still waiting  → `…`, only while a request can still bring an answer
 *   • nothing to say → the badge does not render AT ALL — no board on this
 *                      build, nothing ranked yet, or the fetch failed with no
 *                      cached or baked board to fall back on
 *
 * There is no "#100+" state and adding one is a regression: `rankFor` returns
 * an exact rank from the histogram, an estimate, or 0 — never a sentinel.
 *
 * `score` is a PROP (the same number `reportRun` gets — `rankedTrophies` from
 * `useLegionMeta`), so this component knows nothing about trophies.
 */
import { computed, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  leaderboardEnabled, leaderboardFailed, leaderboardListEnabled, openLeaderboard, playerTotal, rankFor
} from '@/use/useLeaderboard'
/** On a build with a LIVE board the badge opens it (2026-12-17); a baked board has no list to show. */
const opens = leaderboardListEnabled

const props = withDefaults(defineProps<{
  /** The ranked lifetime best, else 0 (= not ranked). */
  score: number
  variant?: 'tag' | 'chip'
  /** Chip only: hanging from behind the badge above it (LegionHud, when the
   *  HUD row has no room) — flat top, rounded bottom. Same width as the pill,
   *  so the HUD's fit measurement reads one number in both placements. */
  tucked?: boolean
}>(), { variant: 'tag', tucked: false })

const { t, locale } = useI18n()

const rank = computed<number>(() =>
  leaderboardEnabled && props.score > 0 ? rankFor(props.score) : 0)

/** `…` while the first answer is still on its way. Once the endpoint has
 *  actually failed the slot is given back — a permanent ellipsis on a player
 *  with no connection reads as a broken game. */
const waiting = computed<boolean>(() =>
  leaderboardEnabled && props.score > 0 && rank.value === 0 && !leaderboardFailed.value)

/**
 * The "of N" — never smaller than the player's own rank.
 *
 * The player is part of the population they are ranked in, but the board in
 * hand may not count them yet: a `/score` reply built from a cached board
 * (5-minute clock) or a histogram fetched before their first post both rank
 * them correctly — everyone above + 1 — against a total that is missing them.
 * Seen live as "#3 of 2". Clamping to the rank is the honest lower bound.
 */
const population = computed<number>(() => Math.max(playerTotal.value, rank.value))

const showTotal = computed<boolean>(() => rank.value > 0 && population.value > 0)

/** Grouped digits (`2,345` / `2.345`), but always LATIN digits: every other
 *  number in this HUD is `String(n)`, and an Arabic-Indic rank beside a Latin
 *  trophy counter would read as two different fonts. */
const numberFormat = computed<Intl.NumberFormat | null>(() => {
  try {
    return new Intl.NumberFormat(locale.value, { numberingSystem: 'latn' })
  } catch {
    return null
  }
})
const num = (n: number): string => numberFormat.value?.format(n) ?? String(n)

// The `#` lives in the i18n message (`#{n}` in en, `{n}位` in ja, …), never in
// the pug template, where `#{…}` is interpolation rather than a hash sign.
const rankText = computed(() => t('leaderboard.rank', { n: num(rank.value) }))
const ofText = computed(() => t('leaderboard.of', { n: num(population.value) }))
const ariaLabel = computed(() => showTotal.value
  ? t('leaderboard.aria', { rank: num(rank.value), n: num(population.value) })
  : t('leaderboard.ariaRank', { rank: num(rank.value) }))

// ── A glow when the placing improves ──
// A new best usually moves the rank; making that visible is the point of
// having a rank on screen during play rather than on a result screen. The glow
// is pre-drawn and only its OPACITY animates, plus a transform bump — both on
// the compositor (PERF-LEDGER "idle-shop": an animated box-shadow re-blurs on
// the main thread every frame).
const GLINT_MS = 1100
const glint = ref(false)
let glintTimer = 0
let glintRaf = 0
watch(rank, (next, prev) => {
  if (!(prev > 0 && next > 0 && next < prev)) return
  glint.value = false
  window.clearTimeout(glintTimer)
  cancelAnimationFrame(glintRaf)
  // Next frame, so a second improvement mid-animation restarts it.
  glintRaf = requestAnimationFrame(() => {
    glint.value = true
    glintTimer = window.setTimeout(() => { glint.value = false }, GLINT_MS)
  })
})
onUnmounted(() => {
  window.clearTimeout(glintTimer)
  cancelAnimationFrame(glintRaf)
})
// The Rune Forge trophy (kit sheet 5 recut the shipped trophy).
const trophyArt = shippedSrc(SHIPPED_ICON.trophy)
</script>

<template lang="pug">
  Transition(:name="variant === 'chip' ? 'rank-pop' : 'rank-hang'" appear)
    div.rank-badge(
      v-if="rank > 0 || waiting"
      :class="[`rank-badge--${variant}`, { 'rank-badge--tucked': tucked && variant === 'chip', 'rank-badge--plate': true, 'rank-badge--glint': glint }]"
      :role="opens ? 'button' : 'img'"
      :tabindex="opens ? 0 : undefined"
      :aria-label="rank > 0 ? (opens ? `${ariaLabel}. ${t('leaderboard.open')}` : ariaLabel) : undefined"
      :aria-hidden="rank > 0 ? undefined : 'true'"
      :data-opens="opens ? '' : undefined"
      @click="opens && openLeaderboard()"
      @keydown.enter.prevent="opens && openLeaderboard()"
      @keydown.space.prevent="opens && openLeaderboard()"
    )
      span.rank-badge__glow(aria-hidden="true")
      div.rank-badge__row
        //- Inline so it inherits nothing it should not and costs no request.
        img.rank-badge__icon.rank-badge__icon--art(v-if="trophyArt" :src="trophyArt" alt="" draggable="false")
        svg.rank-badge__icon(v-else viewBox="0 0 24 24" fill="currentColor" aria-hidden="true")
          path(d="M6 3h12v2h3v3a5 5 0 0 1-4.6 5A6 6 0 0 1 13 16.9V19h3.5v2h-9v-2H11v-2.1a6 6 0 0 1-3.4-3.9A5 5 0 0 1 3 8V5h3V3Zm0 4H5v1a3 3 0 0 0 1.6 2.7A8 8 0 0 1 6 8V7Zm12 0v1a8 8 0 0 1-.6 2.7A3 3 0 0 0 19 8V7h-1Z")
        span.rank-badge__text
          span.rank-badge__rank.game-text {{ rank > 0 ? rankText : '…' }}
          span.rank-badge__of.game-text(v-if="showTotal") {{ ofText }}
      //- Ranked up: a small chevron drifts off the badge.
      svg.rank-badge__up(v-if="glint" viewBox="0 0 12 8" aria-hidden="true")
        path(d="M1 7 L6 2 L11 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round")
</template>

<style scoped lang="sass">
// A tag hung from an edge: flush top, rounded bottom, a gold rim on the three
// sides that show. Sized off its container when that is a `container-type:
// size` box (`cqmin` is its shorter side), clamped so it never drops below
// readable on a phone or grows past a HUD chip on a desktop.
.rank-badge
  position: relative
  display: flex
  flex-direction: column
  align-items: center
  gap: 0.1em
  padding: 0.2em 0.55em 0.3em
  border: 1.5px solid var(--rk-bronze)
  border-top: 0
  border-radius: 0 0 0.7em 0.7em
  background: linear-gradient(180deg, #2f4262, #1a2436)
  box-shadow: inset 0 0 0 1px var(--rk-bronze-deep), 0 0 0 1px var(--rk-ink), 0 2px 0 rgba(3, 6, 12, 0.55)
  font-size: clamp(11px, 3.3cqmin, 16px)
  line-height: 1
  white-space: nowrap
  pointer-events: none
  transform-origin: 50% 0

.rank-badge__row
  display: flex
  align-items: center
  gap: 0.25em

.rank-badge__icon
  flex: 0 0 auto
  width: 1.05em
  height: 1.05em
  color: #ffd23a
  filter: drop-shadow(1px 1px 0 #000)

.rank-badge__rank
  color: #fff
  font-weight: 900
  font-variant-numeric: tabular-nums

.rank-badge__of
  color: #b9cbe8
  font-weight: 900
  font-size: max(8px, 0.68em)
  font-variant-numeric: tabular-nums
  text-transform: uppercase

// ── HUD chip: a pill the height of the league badge it sits beside ──
.rank-badge--chip
  flex-direction: row
  gap: 0
  min-height: 44px
  padding: 0.15em 0.65em 0.15em 0.45em
  // the HUD's painted chip plate (the gold badge beside it wears the same),
  // or the drawn slate pill in bronze
  border: 2px solid var(--rk-bronze)
  border-radius: 999px
  border-image: var(--rk-chip) 0 25% fill / 0 1.5em stretch
  background: var(--rk-chip-clear, linear-gradient(180deg, #2f4262, #1a2436))
  box-shadow: var(--rk-chip-clear, inset 0 0 0 1px var(--rk-bronze-deep), 0 0 0 1px var(--rk-ink), 0 2px 0 rgba(3, 6, 12, 0.55))
  padding-left: 0.75em
  padding-right: 0.95em
  // the painted chip's slate face is ~60 % of its height: two lines of digits
  // must stay inside it (17 px ran over the rim on wide screens, 14 px still
  // touched it with a five-digit "of" line)
  font-size: clamp(10px, 2.55vw, 12.5px)
  transform-origin: 50% 50%

  .rank-badge__row
    gap: 0.3em

  .rank-badge__icon
    width: 1.35em
    height: 1.35em
  .rank-badge__icon--art
    object-fit: contain

  .rank-badge__text
    display: flex
    flex-direction: column
    align-items: flex-start
    gap: 0.14em

  .rank-badge__of
    font-size: max(8px, 0.6em)

// Tucked: hangs from behind the badge above, on the leaderboard plate (below).
.rank-badge--tucked
  min-height: 0

// ── The painted leaderboard plate: the run-end tag and the tucked chip ──
// Slices measured on the painting (516×196): the frame's inner face starts
// 24 % down and ends 22.5 % up; the left 25 % holds the laurel, the right
// 5.5 % the frame. The border widths keep the painting's own proportions at a
// plate ~3 em tall. Without the art, the slate + bronze drawing stands in.
.rank-badge--plate
  flex-direction: row
  gap: 0
  min-height: 0
  border-style: solid
  border-color: var(--rk-bronze)
  border-width: 0.62em 0.42em 0.58em 1.5em
  border-radius: 0.5em
  border-image: var(--rk-rank-plate) 24% 5.5% 22.5% 25% fill / 0.62em 0.42em 0.58em 1.5em stretch
  background: var(--rk-rank-plate-clear, linear-gradient(180deg, #2f4262, #1a2436))
  box-shadow: var(--rk-rank-plate-clear, inset 0 0 0 1px var(--rk-bronze-deep), 0 0 0 1px var(--rk-ink))
  filter: drop-shadow(0 2px 1.5px rgba(3, 6, 12, 0.6))
  padding: 0 calc(0.58em + 4px) 0 0
  transform-origin: 50% 0

  .rank-badge__row
    gap: 0.3em

  // In the laurel's curl.
  .rank-badge__icon
    width: 1.3em
    height: 1.3em
    margin-left: -0.75em
  .rank-badge__icon--art
    object-fit: contain

  .rank-badge__text
    display: flex
    flex-direction: column
    align-items: flex-start
    gap: 0.12em

  .rank-badge__of
    font-size: max(8px, 0.6em)
    color: #c9d8ef

// Tucked: the plate's top frame slides behind the league badge it hangs from.
// Horizontal metrics equal the pill's (border + padding + trophy + gap: 3.35 em
// + 4 px), so the HUD's fit measurement reads one width in both placements.
.rank-badge--plate.rank-badge--tucked
  padding-top: 0
  padding-bottom: 0

// ── Placing improved: a gold bloom + a small bump, then back to rest ──
// The bloom is pre-drawn on its own layer; only its opacity moves.
.rank-badge__glow
  position: absolute
  inset: 0
  border-radius: inherit
  box-shadow: 0 0 16px 3px rgba(255, 210, 58, 0.9), inset 0 0 8px rgba(255, 226, 122, 0.55)
  opacity: 0
  pointer-events: none

.rank-badge--glint
  animation: rank-badge-bump 1.1s cubic-bezier(0.34, 1.56, 0.64, 1)

  .rank-badge__glow
    animation: rank-badge-glow 1.1s ease-out

  .rank-badge__rank
    animation: rank-badge-flash 1.1s ease-out

@keyframes rank-badge-bump
  0%, 100%
    transform: scale(1)
  22%
    transform: scale(1.1)

@keyframes rank-badge-glow
  0%, 100%
    opacity: 0
  20%, 45%
    opacity: 1

@keyframes rank-badge-flash
  0%, 100%
    color: #fff
  20%, 45%
    color: #ffe27a

// The chevron always RISES. Off the top of a chip; beside a hung tag or a
// tucked chip, whose top edge is flush against, or behind, what they hang from.
.rank-badge__up
  position: absolute
  left: 50%
  top: -0.2em
  width: 0.8em
  height: 0.55em
  margin-left: -0.4em
  color: #7dffb0
  filter: drop-shadow(0 1px 0 #000)
  opacity: 0
  animation: rank-badge-up 1.1s ease-out

.rank-badge--tag .rank-badge__up, .rank-badge--tucked .rank-badge__up
  top: auto
  bottom: 0.35em
  left: 100%
  margin-left: 0.2em

@keyframes rank-badge-up
  0%
    opacity: 0
    transform: translateY(0)
  25%
    opacity: 1
  100%
    opacity: 0
    transform: translateY(-160%)

@media (prefers-reduced-motion: reduce)
  .rank-badge--glint, .rank-badge--glint .rank-badge__rank, .rank-badge--glint .rank-badge__glow, .rank-badge__up
    animation: none

// First appearance — tag: drops down from behind the edge it hangs from;
// chip: pops in beside the league badge.
.rank-hang-enter-active
  transition: transform 0.45s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.2s ease
.rank-hang-leave-active
  transition: transform 0.25s ease-in, opacity 0.25s ease-in
.rank-hang-enter-from, .rank-hang-leave-to
  transform: translateY(-110%)
  opacity: 0

.rank-pop-enter-active
  transition: transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.2s ease
.rank-pop-leave-active
  transition: transform 0.2s ease-in, opacity 0.2s ease-in
.rank-pop-enter-from, .rank-pop-leave-to
  transform: scale(0.4)
  opacity: 0

// A badge that opens the board (live-board builds, 2026-12-17): it takes taps — the base rule above lets them fall
// through — and reads as pressable: a pointer, a small lift and a brighter rim on hover / press. Last in the file so
// it wins over the base and tucked rules.
.rank-badge[data-opens]
  cursor: pointer
  pointer-events: auto
  touch-action: manipulation
  -webkit-tap-highlight-color: transparent
  transition: translate 0.12s ease, filter 0.12s ease
  &:hover
    translate: 0 -1px
    filter: brightness(1.1)
  &:active
    translate: 0 1px
    filter: brightness(0.95)
  &:focus-visible
    outline: 2px solid #ffd84a
    outline-offset: 2px
</style>
