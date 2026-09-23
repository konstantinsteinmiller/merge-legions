<script setup lang="ts">
/**
 * HUD league badge (GDD §7, reveal `league` on the first round win). A
 * league-coloured shield emblem + the trophy count; tap for a tooltip with the
 * progress to the next league. Glints when trophies rise, bursts on a
 * promotion. Hidden until revealed — a first-time player never sees it.
 */
import { computed, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import LeagueEmblem from '@/components/legion/meta/LeagueEmblem.vue'
import useLegionRun from '@/use/useLegionRun'
import { featureVisible, featureFresh, markFeatureSeen } from '@/use/useFeatureReveal'
import { leagueFor, LEAGUES } from '@/game/legion/leagues'
import useSounds from '@/use/useSound'

const { t } = useI18n()
const { playSound } = useSounds()
const legion = useLegionRun()

const trophies = computed(() => Math.max(0, Math.floor(legion.profile.value.trophies)))
const standing = computed(() => leagueFor(trophies.value))
const nextLeague = computed(() => LEAGUES[standing.value.index + 1] ?? null)
const toNext = computed(() => (standing.value.next === null ? 0 : standing.value.next - trophies.value))
const leagueName = computed(() => t(`legionMeta.leagues.${standing.value.league.id}`))
const ariaLabel = computed(() => t('legionMeta.leagueBadge.aria', { league: leagueName.value, n: trophies.value }))

const open = ref(false)
const glint = ref(false)
const promoted = ref(false)
let closeTimer: ReturnType<typeof setTimeout> | null = null
let glintTimer: ReturnType<typeof setTimeout> | null = null

const onDocPointer = (ev: PointerEvent): void => {
  const el = rootEl.value
  if (el && ev.target instanceof Node && el.contains(ev.target)) return
  open.value = false
}
watch(open, (v) => {
  if (closeTimer) { clearTimeout(closeTimer); closeTimer = null }
  if (v) {
    closeTimer = setTimeout(() => { open.value = false }, 4500)
    document.addEventListener('pointerdown', onDocPointer, true)
  } else {
    document.removeEventListener('pointerdown', onDocPointer, true)
  }
})

const rootEl = ref<HTMLElement | null>(null)

const toggle = (): void => {
  markFeatureSeen('league')
  open.value = !open.value
  playSound('modal-open', 0.04)
}

watch(trophies, (next, prev) => {
  if (!(next > prev)) return
  glint.value = false
  requestAnimationFrame(() => { glint.value = true })
  if (glintTimer) clearTimeout(glintTimer)
  glintTimer = setTimeout(() => { glint.value = false }, 900)
})
watch(() => standing.value.index, (next, prev) => {
  if (next <= prev) return
  promoted.value = true
  playSound('level-up', 0.06)
  setTimeout(() => { promoted.value = false }, 1600)
})

onUnmounted(() => {
  if (closeTimer) clearTimeout(closeTimer)
  if (glintTimer) clearTimeout(glintTimer)
  document.removeEventListener('pointerdown', onDocPointer, true)
})
</script>

<template lang="pug">
  div.league-badge-wrap(
    v-if="featureVisible('league')"
    ref="rootEl"
  )
    button.league-badge(
      type="button"
      data-lesson="league-badge"
      :class="{ 'reveal-pop reveal-fresh': featureFresh('league'), 'is-glint': glint, 'is-promoted': promoted }"
      :style="{ '--lg': standing.league.color, '--lg-deep': standing.league.colorDeep }"
      :aria-label="ariaLabel"
      :aria-expanded="open"
      @click="toggle"
    )
      span.league-badge__emblem
        LeagueEmblem(:league="standing.index")
        span.league-badge__burst(v-if="promoted" aria-hidden="true")
      span.league-badge__count.game-text {{ trophies }}
    Transition(name="lg-tip")
      div.league-tip(v-if="open" role="status")
        div.league-tip__head
          span.league-tip__emblem
            LeagueEmblem(:league="standing.index")
          div.league-tip__names
            span.league-tip__name.game-text(:style="{ color: standing.league.color }") {{ leagueName }}
            span.league-tip__trophies.game-text {{ t('legionMeta.leagueBadge.trophies', { n: trophies }) }}
        template(v-if="nextLeague")
          div.league-tip__bar
            div.league-tip__fill(:style="{ width: (standing.progress * 100) + '%', background: `linear-gradient(90deg, ${standing.league.color}, ${nextLeague.color})` }")
          div.league-tip__next.game-text
            span {{ t('legionMeta.leagueBadge.toNext', { n: toNext, league: t(`legionMeta.leagues.${nextLeague.id}`) }) }}
            span.league-tip__next-emblem
              LeagueEmblem(:league="standing.index + 1" dim)
        div.league-tip__next.game-text(v-else) {{ t('legionMeta.leagueBadge.top') }}
</template>

<style scoped lang="sass">
.league-badge-wrap
  position: relative
  display: inline-flex
  pointer-events: auto

.league-badge
  display: inline-flex
  align-items: center
  gap: 0.2em
  min-height: 44px
  min-width: 44px
  padding: 0.15em 0.55em 0.15em 0.2em
  border-radius: 999px
  border: 2px solid var(--lg)
  background: linear-gradient(180deg, rgba(10, 16, 34, 0.92), rgba(24, 34, 62, 0.88))
  box-shadow: 0 3px 0 rgba(0, 0, 0, 0.4), 0 0 10px color-mix(in srgb, var(--lg) 35%, transparent)
  color: #fff
  font-size: clamp(12px, 3.6vw, 17px)
  cursor: pointer
  touch-action: manipulation
  -webkit-tap-highlight-color: transparent
  transition: transform 0.12s ease

  &:active
    transform: scale(0.94)

  &.is-glint
    animation: lg-glint 0.9s ease-out

  &.is-promoted
    animation: lg-promote 1.2s cubic-bezier(0.34, 1.56, 0.64, 1)

.league-badge__emblem
  position: relative
  width: 2.1em
  height: 2.1em
  flex: 0 0 auto

.league-badge__burst
  position: absolute
  inset: -60%
  border-radius: 50%
  background: radial-gradient(circle, color-mix(in srgb, var(--lg) 80%, white) 0%, transparent 60%)
  animation: lg-burst 1.2s ease-out forwards
  pointer-events: none

.league-badge__count
  font-weight: 900
  font-variant-numeric: tabular-nums
  line-height: 1

.league-tip
  position: absolute
  top: calc(100% + 8px)
  left: 50%
  transform: translateX(-50%)
  z-index: 60
  width: max-content
  min-width: 12.5rem
  max-width: min(78vw, 18rem)
  padding: 0.6rem 0.7rem 0.55rem
  border-radius: 0.9rem
  border: 2px solid rgba(255, 210, 58, 0.7)
  background: linear-gradient(180deg, rgba(12, 18, 38, 0.97), rgba(26, 38, 70, 0.96))
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55)
  color: #fff
  font-size: 0.8rem

  &::before
    content: ''
    position: absolute
    top: -7px
    left: 50%
    width: 12px
    height: 12px
    transform: translateX(-50%) rotate(45deg)
    background: rgba(12, 18, 38, 0.97)
    border-left: 2px solid rgba(255, 210, 58, 0.7)
    border-top: 2px solid rgba(255, 210, 58, 0.7)

.league-tip__head
  display: flex
  align-items: center
  gap: 0.5rem

.league-tip__emblem
  width: 2.6rem
  height: 2.6rem
  flex: 0 0 auto

.league-tip__names
  display: flex
  flex-direction: column
  line-height: 1.15

.league-tip__name
  font-weight: 900
  font-size: 1rem
  text-transform: uppercase

.league-tip__trophies
  opacity: 0.85

.league-tip__bar
  margin-top: 0.45rem
  height: 0.55rem
  border-radius: 999px
  background: rgba(0, 0, 0, 0.45)
  border: 1px solid rgba(255, 255, 255, 0.18)
  overflow: hidden

.league-tip__fill
  height: 100%
  border-radius: 999px
  transition: width 0.6s ease

.league-tip__next
  margin-top: 0.35rem
  display: flex
  align-items: center
  justify-content: space-between
  gap: 0.4rem
  opacity: 0.92

.league-tip__next-emblem
  width: 1.5rem
  height: 1.5rem
  flex: 0 0 auto

.lg-tip-enter-active, .lg-tip-leave-active
  transition: opacity 0.18s ease, transform 0.22s cubic-bezier(0.34, 1.56, 0.64, 1)
.lg-tip-enter-from, .lg-tip-leave-to
  opacity: 0
  transform: translateX(-50%) translateY(-6px) scale(0.92)

@keyframes lg-glint
  0%
    filter: brightness(1)
  25%
    filter: brightness(1.6) drop-shadow(0 0 8px var(--lg))
    transform: scale(1.1)
  100%
    filter: brightness(1)
    transform: scale(1)

@keyframes lg-promote
  0%
    transform: scale(1)
  30%
    transform: scale(1.35) rotate(-4deg)
  60%
    transform: scale(0.95) rotate(2deg)
  100%
    transform: scale(1)

@keyframes lg-burst
  0%
    opacity: 1
    transform: scale(0.3)
  100%
    opacity: 0
    transform: scale(1.6)

@media (prefers-reduced-motion: reduce)
  .league-badge.is-glint, .league-badge.is-promoted
    animation: none
</style>
