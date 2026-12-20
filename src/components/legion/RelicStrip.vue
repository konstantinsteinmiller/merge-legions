<script setup lang="ts">
/**
 * The relic strip — RELIC_SLOTS sockets over the arena's top edge. Owned relics
 * sit in them; empty sockets are faint rings. A newly gained relic (bought, or
 * a boss win's reward) drops in with a flare. It is also the drop target for a
 * dragged relic card (`data-drop="relics"`). Tap a relic for its effect.
 * Hidden until `relics` is revealed (GDD §9) unless something already sits here.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import useLegionRun from '@/use/useLegionRun'
import useLegionText from '@/use/useLegionText'
import RelicIcon from '@/components/legion/RelicIcon.vue'
import { featureVisible, featureFresh } from '@/use/useFeatureReveal'
import { dragRelic, dragActive, hoverDrop } from '@/use/useLegionDragState'
import { dragTargets } from '@/use/useLegionDrag'
import { showTip, PINNED_TIP_MS } from '@/use/useLegionFx'
import { RELIC_SLOTS } from '@/game/legion/constants'
import type { RelicId } from '@/game/legion/types'

const legion = useLegionRun()
const { t, relicName, relicDesc } = useLegionText()

const relics = computed(() => legion.relics.value)
const visible = computed(() => featureVisible('relics') || relics.value.length > 0)
const sockets = computed(() => Array.from({ length: RELIC_SLOTS }, (_, i) => relics.value[i] ?? null))

/** Socket index → nonce: plays the arrival flare. */
const arrived = ref<Record<number, number>>({})
let nonce = 0
const socketEls = new Map<number, HTMLElement>()
const setSocketEl = (i: number, el: unknown): void => {
  if (el instanceof HTMLElement) socketEls.set(i, el)
  else socketEls.delete(i)
}

/** A skill just took its socket: its tip opens by itself and stays 7 s
 *  (owner 2026-12-19) — the player learns what they got without tapping. Waits
 *  for the bought card's flight to land in the socket. */
const ARRIVAL_TIP_DELAY_MS = 560
let tipTimer = 0
const explainArrival = (i: number, id: RelicId): void => {
  window.clearTimeout(tipTimer)
  tipTimer = window.setTimeout(() => {
    if (legion.relics.value[i] !== id) return
    showTip(socketEls.get(i), relicName(id), relicDesc(id), undefined, { ms: PINNED_TIP_MS, pinned: true })
  }, ARRIVAL_TIP_DELAY_MS)
}
onBeforeUnmount(() => window.clearTimeout(tipTimer))

watch(relics, (now, before) => {
  if (!before) return
  for (let i = 0; i < now.length; i++) {
    if (before[i] !== now[i] && now[i]) {
      arrived.value = { ...arrived.value, [i]: ++nonce }
      explainArrival(i, now[i]!)
    }
  }
}, { deep: false })

const isTarget = computed(() => dragActive.value && !!dragRelic.value && dragTargets.value.get('relics') === 'buy')
const isHover = computed(() => isTarget.value && hoverDrop.value === 'relics')

const onTap = (id: RelicId | null, ev: Event): void => {
  if (!id) return
  showTip(ev.currentTarget as HTMLElement, relicName(id), relicDesc(id))
}
</script>

<template lang="pug">
  div.relic-strip(
    v-if="visible"
    data-lesson="relic-strip"
    data-drop="relics"
    :aria-label="t('legion.aria.relics')"
    :class="{ 'is-target': isTarget, 'is-hover': isHover, 'reveal-pop reveal-fresh': featureFresh('relics') }"
  )
    button.relic-socket(
      v-for="(id, i) in sockets"
      :key="i + '-' + (id || 'empty')"
      type="button"
      :ref="(el) => setSocketEl(i, el)"
      :data-relic-slot="i"
      :data-lesson="id ? undefined : 'relic-slot-' + i"
      :aria-label="id ? relicName(id) || id : t('legion.aria.relicEmpty')"
      :class="{ 'is-filled': !!id, 'is-arrived': !!id && arrived[i] }"
      @click="onTap(id, $event)"
    )
      RelicIcon(v-if="id" :relic="id")
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

.relic-strip
  display: flex
  gap: clamp(3px, 1vw, 6px)
  // the painted HUD plate behind the sockets (Rune Forge), not a drawn pill
  padding: 0 2px
  +rk-art(hud-plate, 30% 10%, 3px 7px)
  border-radius: 999px
  background: var(--rk-hud-plate-clear, linear-gradient(180deg, rgba(20, 29, 44, 0.85), rgba(11, 17, 27, 0.85)))
  box-shadow: var(--rk-hud-plate-clear, inset 0 0 0 1.5px var(--rk-bronze-deep), 0 0 0 1px var(--rk-ink))
  transition: filter 0.15s ease
  &.is-target
    filter: drop-shadow(0 0 6px rgba(255, 200, 70, 0.75))
  &.is-hover
    filter: drop-shadow(0 0 10px rgba(255, 210, 60, 0.95)) brightness(1.15)

.relic-socket
  position: relative
  width: var(--relic, 30px)
  height: var(--relic, 30px)
  padding: 2px
  border: 0
  border-radius: 50%
  cursor: pointer
  // the merge board's Gem Cradle (owner 2026-12-16: "the new slot design like on the merge
  // field slots"), or a drawn hollow
  +rk-art-whole(bench-slot)
  background: var(--rk-bench-slot-clear, radial-gradient(circle, #1f2c42, #0b111b))
  box-shadow: var(--rk-bench-slot-clear, inset 0 0 0 1.5px var(--rk-bronze-deep), inset 0 2px 3px rgba(0, 0, 0, 0.5))
  -webkit-tap-highlight-color: transparent
  &.is-filled
    background: radial-gradient(circle at 45% 35%, rgba(255, 215, 90, 0.4), transparent 72%), var(--rk-bench-slot-clear, radial-gradient(circle, #1f2c42, #0b111b))
    filter: drop-shadow(0 0 4px rgba(255, 200, 70, 0.5))
  &.is-arrived
    animation: relic-arrive 0.7s cubic-bezier(0.3, 1.5, 0.5, 1)

@keyframes relic-arrive
  0%
    transform: scale(0.2) rotate(-40deg)
    filter: brightness(3)
  55%
    transform: scale(1.35) rotate(8deg)
    filter: brightness(1.6)
  100%
    transform: scale(1) rotate(0)
    filter: brightness(1)

@media (prefers-reduced-motion: reduce)
  .relic-socket.is-arrived
    animation: none
</style>
