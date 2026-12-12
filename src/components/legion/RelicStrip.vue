<script setup lang="ts">
/**
 * The relic strip — RELIC_SLOTS sockets over the arena's top edge. Owned relics
 * sit in them; empty sockets are faint rings. A newly gained relic (bought, or
 * a boss win's reward) drops in with a flare. It is also the drop target for a
 * dragged relic card (`data-drop="relics"`). Tap a relic for its effect.
 * Hidden until `relics` is revealed (GDD §9) unless something already sits here.
 */
import { computed, ref, watch } from 'vue'
import useLegionRun from '@/use/useLegionRun'
import useLegionText from '@/use/useLegionText'
import RelicIcon from '@/components/legion/RelicIcon.vue'
import { featureVisible, featureFresh } from '@/use/useFeatureReveal'
import { dragRelic, dragActive, hoverDrop } from '@/use/useLegionDragState'
import { dragTargets } from '@/use/useLegionDrag'
import { showTip } from '@/use/useLegionFx'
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
watch(relics, (now, before) => {
  if (!before) return
  for (let i = 0; i < now.length; i++) {
    if (before[i] !== now[i] && now[i]) arrived.value = { ...arrived.value, [i]: ++nonce }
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
      :data-relic-slot="i"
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
  padding: 3px
  border-radius: 999px
  background: linear-gradient(180deg, rgba(20, 29, 44, 0.85), rgba(11, 17, 27, 0.85))
  box-shadow: inset 0 0 0 1.5px var(--rk-bronze-deep), 0 0 0 1px var(--rk-ink)
  transition: box-shadow 0.15s ease, background 0.15s ease
  &.is-target
    box-shadow: inset 0 0 0 2px var(--rk-gold), 0 0 12px rgba(255, 200, 70, 0.5)
  &.is-hover
    background: rgba(60, 40, 6, 0.75)
    box-shadow: inset 0 0 0 2.5px #fff4b0, 0 0 18px rgba(255, 210, 60, 0.85)

.relic-socket
  position: relative
  width: var(--relic, 30px)
  height: var(--relic, 30px)
  padding: 2px
  border: 0
  border-radius: 50%
  cursor: pointer
  // the bench's painted socket (round), or a drawn hollow
  +rk-art-whole(socket)
  background: var(--rk-socket-clear, radial-gradient(circle, #1f2c42, #0b111b))
  box-shadow: var(--rk-socket-clear, inset 0 0 0 1.5px var(--rk-bronze-deep), inset 0 2px 3px rgba(0, 0, 0, 0.5))
  -webkit-tap-highlight-color: transparent
  &.is-filled
    background: radial-gradient(circle at 45% 35%, rgba(255, 215, 90, 0.4), transparent 72%), var(--rk-socket-clear, radial-gradient(circle, #1f2c42, #0b111b))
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
