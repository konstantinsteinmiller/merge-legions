<script setup lang="ts">
/**
 * ─── The global board (2026-12-17) ──────────────────────────────────────────
 *
 * Opened from the rank badge on builds with a LIVE board (`leaderboardListEnabled`); a baked board's rows would be
 * invented people, so there the badge stays a badge. Ported from Speed Miner's modal, dressed in the Rune Forge kit.
 *
 *   - Your standing first, on an inset panel: "#9,686 of 15,876", and what the climb costs: the trophies to pass the
 *     next tenth of the board, and to reach the top 100. Players who want to be the best read this, not the list.
 *   - The top 100: rank (gold / silver / bronze for the podium), name, trophies, and how many unit forms they have
 *     discovered (`flair`, `useLegionMeta`: the codex count), a second thing to compare beside the trophies.
 *   - Loading, failed and empty each say so plainly: a board that opens onto a blank rectangle reads as broken.
 *
 * The player's row is matched by NAME (the board publishes no ids: a public id would be a public write key).
 * Every message that holds two numbers stays one message (word order differs by language, see Speed Miner's notes).
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import FModal from '@/components/molecules/FModal.vue'
import { playerDisplayName } from '@/use/usePlayerIdentity'
import {
  ensureBoard, leaderboard, leaderboardFailed, leaderboardOpen, leaderboardPending, playerTotal, rankFor, scoreForRank
} from '@/use/useLeaderboard'
import { rankedTrophies } from '@/use/useLegionMeta'

const { t, locale } = useI18n()

const nf = computed<Intl.NumberFormat | null>(() => {
  try { return new Intl.NumberFormat(locale.value, { numberingSystem: 'latn' }) } catch { return null }
})
const fmt = (n: number): string => nf.value?.format(n) ?? String(n)

const score = computed(() => rankedTrophies.value)
const entries = computed(() => leaderboard.value?.entries ?? [])

const ownName = ref('')
const isYou = (name: string): boolean => ownName.value.length > 0 && name === ownName.value

const ownRank = computed(() => rankFor(score.value))
const population = computed(() => Math.max(playerTotal.value, ownRank.value))

/** The climb: trophies to the next tenth of the board, and to the top 100 (each only when it is a real step up). */
const climb = computed(() => {
  const r = ownRank.value
  if (r <= 1 || score.value <= 0) return []
  const out: { key: string; text: string }[] = []
  const step = Math.max(1, Math.floor(r * 0.9))
  if (step < r && step > 100) {
    const s = scoreForRank(step, score.value)
    if (s !== null) out.push({ key: 'step', text: t('leaderboard.climbRank', { n: fmt(s - score.value), rank: fmt(step) }) })
  }
  if (r > 100) {
    const s = scoreForRank(100, score.value)
    if (s !== null) out.push({ key: 'top', text: t('leaderboard.climbTop', { n: fmt(s - score.value) }) })
  } else if (r > 1) {
    const s = scoreForRank(r - 1, score.value)
    if (s !== null) out.push({ key: 'next', text: t('leaderboard.climbRank', { n: fmt(s - score.value), rank: fmt(r - 1) }) })
  }
  return out
})

const showLoading = computed(() => leaderboardPending.value && entries.value.length === 0)
const showFailed = computed(() => !leaderboardPending.value && leaderboardFailed.value && entries.value.length === 0)
const showEmpty = computed(() => !leaderboardPending.value && !leaderboardFailed.value && leaderboard.value !== null && entries.value.length === 0)


// Fetched on OPEN: `ensureBoard` is cached and idempotent, and reopening after a failure is the retry.
watch(leaderboardOpen, (open) => {
  if (!open) return
  void ensureBoard()
  void playerDisplayName().then((name) => { ownName.value = name })
}, { immediate: true })
</script>

<template lang="pug">
  //- Above the run-end card (z 80): its rank badge opens this board too.
  FModal(v-model="leaderboardOpen" :title="t('leaderboard.title')" :style="{ zIndex: 85 }")
    div.lb
      //- Where you stand, and what the next step costs.
      div.lb-you(v-if="ownRank > 0")
        div.lb-you__rank.game-text {{ population > 0 ? t('leaderboard.yourRank', { n: fmt(ownRank), total: fmt(population) }) : t('leaderboard.rank', { n: fmt(ownRank) }) }}
        div.lb-you__climb(v-if="climb.length")
          span.lb-you__step.game-text(v-for="c in climb" :key="c.key") {{ c.text }}

      div.lb-head
        span.lb-col.is-rank {{ t('leaderboard.colRank') }}
        span.lb-col.is-name {{ t('leaderboard.colPlayer') }}
        span.lb-col.is-score {{ t('leaderboard.colTrophies') }}
        span.lb-col.is-flair {{ t('leaderboard.colUnits') }}

      div.lb-state(v-if="showLoading") {{ t('leaderboard.loading') }}
      div.lb-state.is-failed(v-else-if="showFailed") {{ t('leaderboard.failed') }}
      div.lb-state(v-else-if="showEmpty") {{ t('leaderboard.empty') }}

      div.lb-list(v-else)
        div.lb-row(
          v-for="(e, i) in entries"
          :key="`${e.rank}-${e.name}-${i}`"
          :class="{ 'is-you': isYou(e.name), 'is-gold': e.rank === 1, 'is-silver': e.rank === 2, 'is-bronze': e.rank === 3 }"
        )
          span.lb-row__rank.game-text {{ fmt(e.rank) }}
          span.lb-row__name
            span.lb-row__name-text {{ e.name }}
            span.lb-row__you.game-text(v-if="isYou(e.name)") {{ t('leaderboard.you') }}
          span.lb-row__score.game-text {{ fmt(e.score) }}
          span.lb-row__flair.game-text {{ e.flair > 0 ? fmt(e.flair) : '' }}
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *
// One grid for the head and every row: rank, name (the only flexible column), trophies, best unit.
$cols: clamp(2rem, 9vw, 2.8rem) minmax(0, 1fr) clamp(3rem, 13vw, 4.4rem) clamp(2rem, 9vw, 2.6rem)

.lb
  display: flex
  flex-direction: column
  gap: 0.35rem
  width: min(34rem, 100%)
  margin: 0 auto
  text-align: left

.lb-you
  +rk-panel
  display: flex
  flex-direction: column
  align-items: center
  gap: 0.2rem
  padding: 0.55rem 0.8rem
  margin-bottom: 0.3rem
.lb-you__rank
  +rk-display-gold(clamp(1rem, 4.4vw, 1.35rem))
  text-align: center
.lb-you__climb
  display: flex
  flex-wrap: wrap
  justify-content: center
  gap: 0.2rem 0.9rem
.lb-you__step
  +rk-body
  font-size: clamp(0.68rem, 2.9vw, 0.85rem)
  color: #bfe6ff
  text-align: center

.lb-head
  display: grid
  grid-template-columns: $cols
  gap: 0.5rem
  padding: 0 0.7rem 0.15rem
.lb-col
  +rk-label
  font-size: clamp(0.55rem, 2.3vw, 0.7rem)
  text-align: right
  &.is-rank, &.is-name
    text-align: left
  &.is-flair
    text-align: center

.lb-list
  display: flex
  flex-direction: column
  gap: 0.28rem

.lb-row
  +rk-row
  // The wide painted row (kit 22): at 1200 px it is only ever scaled DOWN, where the kit `row` stretched 1.6x.
  border-image-source: var(--rk-board-row, var(--rk-row))
  border-image-slice: 22% 6% fill
  display: grid
  grid-template-columns: $cols
  align-items: center
  gap: 0.5rem
  min-height: 2.3rem
  padding: 0.15rem 0.7rem
  &.is-you
    filter: drop-shadow(0 0 6px rgba(255, 210, 90, 0.85))
    .lb-row__name-text
      color: #ffe08a

.lb-row__rank
  font-size: clamp(0.72rem, 3vw, 0.95rem)
  color: #e8edf6
  -webkit-text-stroke: 2px #10141e
  paint-order: stroke fill
.is-gold .lb-row__rank
  color: #ffd84a
.is-silver .lb-row__rank
  color: #dfe7f2
.is-bronze .lb-row__rank
  color: #e09a5a

.lb-row__name
  display: flex
  align-items: baseline
  gap: 0.4em
  min-width: 0
.lb-row__name-text
  +rk-body
  overflow: hidden
  text-overflow: ellipsis
  white-space: nowrap
  color: #fff
  font-size: clamp(0.7rem, 2.9vw, 0.9rem)
.lb-row__you
  flex: none
  font-size: clamp(0.5rem, 2.1vw, 0.65rem)
  color: #ffd84a
  text-transform: uppercase

.lb-row__score
  text-align: right
  font-size: clamp(0.72rem, 3vw, 0.95rem)
  color: #ffe08a
  -webkit-text-stroke: 2px #2a1604
  paint-order: stroke fill

.lb-row__flair
  text-align: center
  font-size: clamp(0.66rem, 2.7vw, 0.85rem)
  color: #9fd8ff
  -webkit-text-stroke: 2px #0a1a2a
  paint-order: stroke fill

.lb-state
  +rk-body
  padding: 2rem 1rem
  text-align: center
  color: #cfe0f5
  &.is-failed
    color: #ff9a8a
</style>
