<script setup lang="ts">
import { shippedSrc } from '@/use/useArtOverrides'
import { SHIPPED_ICON } from '@/game/legionArtKeys'
import { runeIconSrc } from '@/use/useRuneKit'
/**
 * Achievements (Merge Legions) — lifetime milestones off the legion event bus
 * (`useAchievements`). Claimable rows float to the top; a claim flies its
 * war-chest gold into the wallet badge at the top of the modal.
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import FModal from '@/components/molecules/FModal.vue'
import IconCoin from '@/components/icons/IconCoin.vue'
import IconWarChest from '@/components/icons/IconWarChest.vue'
import CoinBadge from '@/components/organisms/CoinBadge.vue'
import useAchievements, { claimableFirst, type AchievementView } from '@/use/useAchievements'
import { spawnCoinExplosion } from '@/use/useCoinExplosion'
import { LEAGUES } from '@/game/legion/leagues'
import useSounds from '@/use/useSound'

const props = withDefaults(defineProps<{
  modelValue: boolean
  /** Merge Legions: this wallet is the WAR CHEST — the chest badge, violet
   *  gems flying into it, the chest on every reward (never the round-gold
   *  coin; art-style §4). The dormant MIW screens keep the coin. */
  warChest?: boolean
}>(), { warChest: false })
const emit = defineEmits<{
  (e: 'update:modelValue', v: boolean): void
  (e: 'coins-awarded', sourceEl: HTMLElement): void
}>()

const { t } = useI18n()
const { playSound } = useSounds()
const { list, claim, pendingCount } = useAchievements()
const walletRef = ref<InstanceType<typeof CoinBadge> | null>(null)

// ─── Claimable first ─────────────────────────────────────────────────────────
// Anything claimable is hoisted to the top; everything else keeps its authored
// order, so the moment a row is claimed it drops back to exactly where it
// belongs. The `<TransitionGroup>` move animates the travel.
const ordered = computed(() => claimableFirst(list.value))

const isOpen = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v)
})

/** League achievements read their target as a league name, not "0 / 3". */
const progressLabel = (a: AchievementView): string => {
  if (a.metric === 'league') {
    const cur = LEAGUES[Math.min(a.current, LEAGUES.length - 1)]!
    return t(`legionMeta.leagues.${cur.id}`)
  }
  return t('achievements.progress', { c: Math.min(a.current, a.target), t: a.target })
}

const onClaim = (id: string, event: MouseEvent): void => {
  const el = event.currentTarget as HTMLElement
  const reward = claim(id)
  if (reward > 0) {
    emit('coins-awarded', el)
    playSound('reward-continue', 0.045)
    const target = walletRef.value?.rootEl
    if (target) spawnCoinExplosion({ sourceEl: el, targetEl: target, count: Math.min(24, 8 + Math.round(reward / 25)), variant: props.warChest ? 'warChest' : 'coin' })
  } else {
    playSound('ui-deny', 0.025)
  }
}
/** War-chest gold the Collect-all button pays out. */
const pendingGold = computed(() => list.value.reduce((sum, a) => sum + (a.claimable ? a.reward : 0), 0))

/** Collect every completed achievement in one tap (as in Merge Idle War):
 *  one gem burst, one cue. */
const onClaimAll = (event: MouseEvent): void => {
  const el = event.currentTarget as HTMLElement
  const total = list.value.filter((a) => a.claimable).reduce((sum, a) => sum + claim(a.id), 0)
  if (total <= 0) return
  emit('coins-awarded', el)
  playSound('reward-continue', 0.05)
  const target = walletRef.value?.rootEl
  if (target) spawnCoinExplosion({ sourceEl: el, targetEl: target, count: Math.min(32, 12 + Math.round(total / 25)), variant: props.warChest ? 'warChest' : 'coin' })
}
// The painted trophy (kit sheet 5 recuts it in the Rune Forge hand) and tick.
const trophyArt = shippedSrc(SHIPPED_ICON.trophy)
const checkArt = runeIconSrc('check')
</script>

<template lang="pug">
  FModal(v-model="isOpen" :title="t('achievements.title')")
    div.ach
      div.ach__head
        p.ach__lead {{ t('legionMeta.achievementsSubtitle') }}
        CoinBadge(ref="walletRef" :variant="warChest ? 'chest' : 'coin'")
      //- Collect all: from two claimable rows up (one row has its own button).
      Transition(name="ach-all")
        button.ach-claim.ach-claim--all(v-if="pendingCount > 1" type="button" @click="onClaimAll")
          span {{ t('achievements.claimAll') }}
          IconWarChest(v-if="warChest" class="w-5 h-5")
          IconCoin(v-else class="w-4 h-4")
          span +{{ pendingGold }}
      TransitionGroup.ach__list(name="ach" tag="div")
        div.ach-row(
          v-for="a in ordered"
          :key="a.id"
          :class="{ 'is-claimable': a.claimable, 'is-claimed': a.claimed }"
        )
          //- The trophy in its socket (painted trophy icon, drawn cup fallback)
          div.ach-row__icon(:class="{ 'is-dim': !a.complete }")
            img(v-if="trophyArt" :src="trophyArt" alt="" draggable="false")
            svg(v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true")
              path(d="M7 4 h10 v3 a5 5 0 0 1 -10 0 Z")
              path(d="M7 5 H4 v1 a3 3 0 0 0 3 3")
              path(d="M17 5 h3 v1 a3 3 0 0 1 -3 3")
              path(d="M12 12 v4")
              path(d="M9 20 h6 l-1 -4 h-4 Z")
          div.ach-row__text
            div.ach-row__name {{ t('legionMeta.achievements.' + a.id + '.name') }}
            div.ach-row__desc {{ t('legionMeta.achievements.' + a.id + '.desc') }}
            div.ach-row__bar
              div.ach-row__fill(:style="{ width: Math.min(100, (a.current / a.target) * 100) + '%' }")
            div.ach-row__count {{ progressLabel(a) }}
          div.ach-row__side
            div.ach-row__done(v-if="a.claimed")
              img(v-if="checkArt" :src="checkArt" alt="" draggable="false")
              span {{ t('achievements.claimed') }}
            button.ach-claim(
              v-else-if="a.claimable"
              type="button"
              @click="onClaim(a.id, $event)"
            )
              IconWarChest(v-if="warChest" class="w-5 h-5")
              IconCoin(v-else class="w-4 h-4")
              span +{{ a.reward }}
            div.ach-row__reward(v-else)
              IconWarChest(v-if="warChest" class="w-5 h-5")
              IconCoin(v-else class="w-4 h-4")
              span +{{ a.reward }}
</template>
<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

.ach
  display: flex
  flex-direction: column
  gap: 0.5rem
  padding: 0.4rem

.ach__head
  display: flex
  align-items: center
  justify-content: space-between
  gap: 0.5rem

.ach__lead
  margin: 0
  text-align: start
  font-size: var(--rk-t-xs)
  +rk-body

.ach__list
  display: flex
  flex-direction: column
  gap: 0.45rem
  container-type: inline-size

.ach-row
  display: flex
  align-items: center
  gap: 0.7rem
  padding: 0.35rem 0.4rem
  text-align: start
  +rk-row
  transition: filter 0.15s ease

  &.is-claimable
    filter: drop-shadow(0 0 0.4rem rgba(255, 210, 90, 0.55))
  &.is-claimed
    opacity: 0.86

.ach-row__icon
  flex: none
  width: 2.7rem
  height: 2.7rem
  display: grid
  place-items: center
  padding: 0.3rem
  +rk-art-whole(socket)
  border-radius: 0.55rem
  background: var(--rk-socket-clear, linear-gradient(180deg, #141d2c, #1f2c42))
  box-shadow: var(--rk-socket-clear, inset 0 0 0 0.1rem var(--rk-bronze-deep))
  color: var(--rk-gold)
  img, svg
    width: 100%
    height: 100%
    object-fit: contain
  &.is-dim img, &.is-dim svg
    filter: grayscale(1) brightness(0.6)
    opacity: 0.7

.ach-row__text
  flex: 1
  min-width: 0

.ach-row__name
  +rk-display(clamp(0.78rem, 2.6vmin, 1rem))
  // one long German compound ("Ereignishorizont") cannot wrap at a space
  min-width: 0
  hyphens: auto
  overflow-wrap: anywhere

.ach-row__desc
  font-size: clamp(0.62rem, 1.9vmin, 0.75rem)
  +rk-body
  opacity: 0.85
  line-height: 1.15

.ach-row__bar
  margin-top: 0.25rem
  height: 0.75rem
  +rk-bar-well
  display: flex
  align-items: center

.ach-row__fill
  height: 0.3rem
  margin: 0 0.1rem
  +rk-bar-fill
  transition: width 0.3s ease

.ach-row__count
  margin-top: 0.1rem
  font-size: clamp(0.56rem, 1.7vmin, 0.65rem)
  color: #9fb0c8

.ach-row__side
  flex: none
  display: flex
  flex-direction: column
  align-items: flex-end
  gap: 0.25rem

// A narrow list (phone portrait, ~210 px of row inside the frame): the claim
// slab took half the row and the text stood one word per line. The reward
// moves under the text, right-aligned.
@container (max-width: 340px)
  .ach-row
    flex-wrap: wrap
    gap: 0.35rem 0.55rem
  .ach-row__text
    flex: 1 1 0
  .ach-row__side
    flex: 1 0 100%
    flex-direction: row
    justify-content: flex-end
  .ach-row__icon
    width: 2.3rem
    height: 2.3rem

.ach-row__done
  display: flex
  flex-direction: column
  align-items: center
  gap: 0.1rem
  +rk-display(clamp(0.6rem, 1.8vmin, 0.72rem))
  color: var(--rk-moss)
  img
    width: 1.5rem
    height: 1.5rem
    object-fit: contain

.ach-claim
  position: relative
  display: inline-flex
  align-items: center
  justify-content: center
  gap: 0.25rem
  min-height: 44px
  padding: 0.3rem 0.8rem 0.4rem
  cursor: pointer
  +rk-candy(0.7rem)
  border-image: var(--rk-btn-primary) 26% 19% fill / 0.5em 1em stretch
  background: var(--rk-btn-primary-clear, var(--rk-grad-gold))
  box-shadow: var(--rk-btn-primary-clear, inset 0 0 0 0.12em #c2700e, inset 0 -0.2em 0 #c2700e, 0 0.16em 0 var(--rk-ink))
  +rk-display(0.8rem)
  color: #fff8e0
  text-shadow: rk-outline(0.08em, #6a2e04), 0 0.1em 0 #4a1e02
  +rk-press
  +rk-focus

.ach-claim--all
  align-self: center
  min-width: min(100%, 15rem)
  padding-inline: 1.2rem
  font-size: 0.9rem
.ach-all-enter-active, .ach-all-leave-active
  transition: opacity 0.2s ease, transform 0.2s ease
.ach-all-enter-from, .ach-all-leave-to
  opacity: 0
  transform: scale(0.9)

.ach-row__reward
  display: flex
  align-items: center
  gap: 0.25rem
  padding: 0 0.6rem
  +rk-chip(1.7em)
  +rk-display(0.75rem)
  color: var(--rk-gold-hi)

// FLIP move for the claimable-first reordering (hoist on complete, slide back
// down on claim). Declared after `.ach-row` so it owns `transition` while the
// row is travelling.
.ach-move
  transition: transform 0.42s cubic-bezier(0.33, 1.06, 0.58, 1)

@media (prefers-reduced-motion: reduce)
  .ach-move
    transition: none
</style>
