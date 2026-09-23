<script setup lang="ts">
/**
 * The global board (best trophies): the published top rows plus the player's
 * own placing. Reads through the existing board stack (`useLeaderboard` — live
 * → per-device cache → baked snapshot), so it works on zero-request builds too
 * and never shows "couldn't reach the leaderboard". With no endpoint configured
 * (`VITE_LEADERBOARD_URL` blank) nothing is requested at all: the baked board
 * answers, and `MetaButtons` hides the button when there is no board.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import FModal from '@/components/molecules/FModal.vue'
import LeagueEmblem from '@/components/legion/meta/LeagueEmblem.vue'
import { ensureBoard, leaderboard, leaderboardPending, playerTotal, rankFor } from '@/use/useLeaderboard'
import { rankedTrophies } from '@/use/useLegionMeta'
import { leagueFor } from '@/game/legion/leagues'
import { resolveIdentity } from '@/use/usePlayerIdentity'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ (e: 'update:modelValue', v: boolean): void }>()
const { t, locale } = useI18n()

const isOpen = computed({
  get: () => props.modelValue,
  set: (v: boolean) => emit('update:modelValue', v)
})

const myName = ref('')
watch(isOpen, (v) => {
  if (!v) return
  void ensureBoard()
  void resolveIdentity().then((id) => { myName.value = id.name }).catch(() => undefined)
}, { immediate: true })

const fmt = computed(() => {
  try { return new Intl.NumberFormat(locale.value, { numberingSystem: 'latn' }) } catch { return null }
})
const num = (n: number): string => fmt.value?.format(n) ?? String(n)

const rows = computed(() => (leaderboard.value?.entries ?? []).slice(0, 50).map((e) => ({
  ...e,
  league: leagueFor(e.score).index,
  me: !!myName.value && e.name === myName.value && e.score === rankedTrophies.value
})))

const myRank = computed(() => (rankedTrophies.value > 0 ? rankFor(rankedTrophies.value) : 0))
const population = computed(() => Math.max(playerTotal.value, myRank.value, leaderboard.value?.total ?? 0))
const meInList = computed(() => rows.value.some((r) => r.me))
</script>

<template lang="pug">
  FModal(v-model="isOpen" :title="t('legionMeta.leaderboard.title')")
    div.lb.flex.flex-col.gap-2
      div.lb__me(v-if="myRank > 0")
        span.lb__me-emblem
          LeagueEmblem(:league="leagueFor(rankedTrophies).index")
        div.lb__me-text
          span.lb__me-rank.game-text {{ t('leaderboard.rank', { n: num(myRank) }) }}
          span.lb__me-of.game-text {{ t('leaderboard.of', { n: num(population) }) }}
        span.lb__me-score.game-text {{ t('legionMeta.leaderboard.trophies', { n: num(rankedTrophies) }) }}
      div.lb__me.lb__me--empty.game-text(v-else) {{ t('legionMeta.leaderboard.unranked') }}

      div.lb__list(v-if="rows.length")
        div.lb__row(v-for="r in rows" :key="r.rank + ':' + r.name" :class="{ 'is-me': r.me, 'is-top': r.rank <= 3 }")
          span.lb__rank.game-text {{ r.rank }}
          span.lb__emblem
            LeagueEmblem(:league="r.league")
          span.lb__name.game-text {{ r.name }}
          span.lb__score.game-text {{ num(r.score) }}
        div.lb__row.is-me(v-if="myRank > 0 && !meInList && myRank > rows.length")
          span.lb__rank.game-text {{ num(myRank) }}
          span.lb__emblem
            LeagueEmblem(:league="leagueFor(rankedTrophies).index")
          span.lb__name.game-text {{ myName || t('legionMeta.leaderboard.you') }}
          span.lb__score.game-text {{ num(rankedTrophies) }}
      //- A baked / seeded board may carry no rows at all (only the histogram
      //- that ranks the player) — then the placing above is the whole board.
      div.lb__empty.game-text(v-else-if="leaderboardPending") {{ t('legionMeta.leaderboard.loading') }}
</template>

<style scoped lang="sass">
.lb
  padding: 0.25rem 0.2rem 0.5rem
  text-align: left

.lb__me
  display: flex
  align-items: center
  gap: 0.6rem
  padding: 0.5rem 0.7rem
  border-radius: 0.9rem
  border: 2px solid rgba(255, 210, 58, 0.75)
  background: linear-gradient(180deg, rgba(40, 32, 8, 0.7), rgba(12, 18, 38, 0.85))

  &--empty
    justify-content: center
    font-size: 0.8rem
    opacity: 0.85

.lb__me-emblem
  width: 2.6rem
  height: 2.6rem
  flex: 0 0 auto

.lb__me-text
  display: flex
  flex-direction: column
  line-height: 1.05

.lb__me-rank
  font-size: 1.3rem
  font-weight: 900
  color: #ffd23a

.lb__me-of
  font-size: 0.7rem
  opacity: 0.8
  text-transform: uppercase

.lb__me-score
  margin-left: auto
  font-weight: 900
  font-size: 0.9rem

.lb__list
  display: flex
  flex-direction: column
  gap: 0.2rem

.lb__row
  display: grid
  grid-template-columns: 2.2rem 1.7rem 1fr auto
  align-items: center
  gap: 0.4rem
  min-height: 2.2rem
  padding: 0.2rem 0.5rem
  border-radius: 0.6rem
  background: rgba(0, 0, 0, 0.28)
  font-size: 0.8rem

  &.is-top .lb__rank
    color: #ffd23a

  &.is-me
    background: rgba(255, 210, 58, 0.18)
    outline: 1.5px solid rgba(255, 210, 58, 0.7)

.lb__rank
  font-weight: 900
  text-align: right
  font-variant-numeric: tabular-nums

.lb__emblem
  width: 1.6rem
  height: 1.6rem

.lb__name
  overflow: hidden
  text-overflow: ellipsis
  white-space: nowrap

.lb__score
  font-weight: 900
  font-variant-numeric: tabular-nums

.lb__empty
  text-align: center
  opacity: 0.7
  font-size: 0.8rem
  padding: 1rem 0
</style>
