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
.relic-strip
  display: flex
  gap: clamp(3px, 1vw, 6px)
  padding: 3px
  border-radius: 999px
  background: rgba(6, 9, 20, 0.55)
  box-shadow: inset 0 0 0 1px rgba(255, 210, 90, 0.25)
  transition: box-shadow 0.15s ease, background 0.15s ease
  &.is-target
    box-shadow: inset 0 0 0 2px rgba(255, 214, 90, 0.9), 0 0 12px rgba(255, 200, 60, 0.5)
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
  background: radial-gradient(circle, rgba(255, 255, 255, 0.05), rgba(0, 0, 0, 0.35))
  box-shadow: inset 0 0 0 1.5px rgba(255, 220, 140, 0.28)
  -webkit-tap-highlight-color: transparent
  &.is-filled
    background: radial-gradient(circle at 45% 35%, rgba(255, 220, 120, 0.45), rgba(40, 24, 4, 0.9) 75%)
    box-shadow: inset 0 0 0 1.5px #ffd23a, 0 0 8px rgba(255, 200, 60, 0.45)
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
