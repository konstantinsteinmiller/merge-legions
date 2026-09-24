<script setup lang="ts">
/**
 * "Welcome back — your run is still here": a brief, NON-blocking banner when
 * the run was resumed from a previous session (GDD §2: "6 wins, 3 hearts").
 * Icons + numbers only; it floats in over the arena's top edge, holds ~2.6 s
 * and leaves. Driven by `runStart{ resumed: true }` — and, because that event
 * can fire while the run hydrates BEFORE the scene mounts, also by a one-time
 * check on mount (a run with history, or mid-battle / recap, is a resumed one).
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import useLegionRun from '@/use/useLegionRun'
import { onLegionEvent } from '@/game/legion/events'
import { WINS_TO_CROWN } from '@/game/legion/constants'
import { artSrc } from '@/use/useArtOverrides'

const { t } = useI18n()
const legion = useLegionRun()
const heartArt = computed(() => artSrc('icon-heart'))
const crownArt = computed(() => artSrc('icon-crown'))

const shown = ref(false)
let timer = 0
let done = false

const show = (): void => {
  if (done) return
  done = true
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    shown.value = true
    timer = window.setTimeout(() => { shown.value = false }, 2600)
  }, 450)
}

const off = onLegionEvent((e) => {
  if (e.type === 'runStart' && e.resumed) show()
})

onMounted(() => {
  const r = legion.run.value
  const progressed = (r.history?.length ?? 0) > 0 || r.phase === 'battle' || r.phase === 'recap'
  if (progressed && r.phase !== 'ended') show()
})
onBeforeUnmount(() => { off(); window.clearTimeout(timer) })

const lives = computed(() => legion.lives.value)
const wins = computed(() => legion.wins.value)
</script>

<template lang="pug">
  Transition(name="resume")
    div.resume-banner(
      v-if="shown"
      role="status"
      :aria-label="t('legion.aria.resumed', { hearts: lives, wins })"
    )
      svg.resume-icon(viewBox="0 0 24 24" aria-hidden="true")
        path(d="M12 5 A7 7 0 1 1 5.6 9" fill="none" stroke="#bfe8ff" stroke-width="2.6" stroke-linecap="round")
        path(d="M3 5.5 L5.8 10 L10 7.4 Z" fill="#bfe8ff")
      span.resume-part
        img(v-if="heartArt" :src="heartArt" alt="" draggable="false")
        svg(v-else viewBox="0 0 24 24" aria-hidden="true")
          path(d="M12 21 C12 21 3 14.6 3 8.6 C3 5.6 5.3 3.5 8 3.5 C9.8 3.5 11.2 4.5 12 5.9 C12.8 4.5 14.2 3.5 16 3.5 C18.7 3.5 21 5.6 21 8.6 C21 14.6 12 21 12 21 Z" fill="#ff3d5e" stroke="#5a0616" stroke-width="1.6")
        span.game-text {{ lives }}
      span.resume-part
        img(v-if="crownArt" :src="crownArt" alt="" draggable="false")
        svg(v-else viewBox="0 0 24 18" aria-hidden="true")
          path(d="M2 16 L3.4 5 L8.4 10 L12 2.5 L15.6 10 L20.6 5 L22 16 Z" fill="#ffd23a" stroke="#6a3a00" stroke-width="1.6" stroke-linejoin="round")
        span.game-text {{ wins }}
        span.resume-of /{{ WINS_TO_CROWN }}
</template>

<style scoped lang="sass">
.resume-banner
  display: flex
  align-items: center
  gap: 12px
  padding: 6px 16px 6px 10px
  border-radius: 999px
  background: linear-gradient(180deg, rgba(20, 40, 80, 0.95), rgba(8, 16, 36, 0.95))
  box-shadow: inset 0 0 0 1.5px rgba(160, 210, 255, 0.55), 0 6px 18px rgba(0, 0, 0, 0.5)
  pointer-events: none
.resume-icon
  width: 22px
  height: 22px
  animation: resume-spin 1.2s ease-out
@keyframes resume-spin
  from
    transform: rotate(-270deg)
.resume-part
  display: flex
  align-items: center
  gap: 4px
  color: #fff
  font-weight: 900
  font-size: 18px
  line-height: 1
  svg, img
    width: 22px
    height: 22px
  img
    object-fit: contain
.resume-of
  color: rgba(255, 255, 255, 0.55)
  font-size: 13px
.resume-enter-active
  transition: opacity 0.3s ease, transform 0.4s cubic-bezier(0.3, 1.5, 0.5, 1)
.resume-leave-active
  transition: opacity 0.35s ease, transform 0.35s ease
.resume-enter-from
  opacity: 0
  transform: translateY(-16px) scale(0.8)
.resume-leave-to
  opacity: 0
  transform: translateY(-10px)
@media (prefers-reduced-motion: reduce)
  .resume-icon
    animation: none
</style>
