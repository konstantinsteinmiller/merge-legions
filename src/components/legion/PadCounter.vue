<script setup lang="ts">
/**
 * How full the battle line is: a pad medallion with "3/5" under it, in the
 * arena's top-left band beside the trait chips (playtest 2026-12-19: nobody
 * counted the pads, and nothing said why there are only five). A tap explains
 * the rule — only the line fights, the bench waits, merging is how a full line
 * grows stronger — in the scene's one info tip.
 *
 * Shop phase only (in battle the line is the army). Reuses the painted front pad
 * inside the painted round form socket (ui-todo 2026-12-20), so it needs no new kit part.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import useLegionRun from '@/use/useLegionRun'
import { showTip } from '@/use/useLegionFx'
import { runeKitSrc } from '@/use/useRuneKit'

const { t } = useI18n()
const legion = useLegionRun()

const filled = computed(() => legion.line.value.filter(Boolean).length)
/** The run's own line: 5 pads, 6 once a run was won (owner 2026-12-21). */
const lineSize = computed(() => legion.line.value.length)
const full = computed(() => filled.value >= lineSize.value)
const benchWaiting = computed(() => legion.bench.value.some(Boolean))
const visible = computed(() => legion.phase.value === 'shop')
const padArt = runeKitSrc('pad-front')
const socketArt = runeKitSrc('form-socket')
const discStyle = socketArt ? { backgroundImage: `url("${socketArt}")` } : undefined

const onTap = (ev: MouseEvent): void => {
  showTip(ev.currentTarget as HTMLElement, t('legion.pads.title', { n: filled.value, max: lineSize.value }), t('legion.pads.body', { max: lineSize.value }), '#e6b45a')
}
</script>

<template lang="pug">
  button.pad-counter(
    v-if="visible"
    type="button"
    data-lesson="pad-counter"
    :class="{ 'is-full': full, 'is-open': !full && benchWaiting }"
    :aria-label="t('legion.pads.aria', { n: filled, max: lineSize })"
    @click="onTap"
  )
    span.pad-counter__disc(:class="{ 'is-painted': !!socketArt }" :style="discStyle")
      img.pad-counter__pad(v-if="padArt" :src="padArt" alt="" draggable="false")
      span.pad-counter__dot(v-else)
    //- says what the number means (playtest 0.6.0: "3/5" alone read as nothing)
    span.pad-counter__count.game-text {{ t('legion.pads.short', { n: filled, max: lineSize }) }}
</template>

<style scoped lang="sass">
.pad-counter
  pointer-events: auto
  position: relative
  display: flex
  flex-direction: column
  align-items: center
  gap: 2px
  padding: 0
  border: 0
  background: none
  cursor: pointer
  -webkit-tap-highlight-color: transparent
  min-width: var(--chip, 28px)
  border-radius: 999px
.pad-counter__disc
  position: relative
  width: var(--chip, 28px)
  aspect-ratio: 1 / 1
  border-radius: 50%
  display: grid
  place-items: center
  overflow: hidden
  // the trait chip's slate medallion in the kit's bronze ring
  background: radial-gradient(circle at 40% 30%, #3e5170, #141d2c 75%)
  box-shadow: 0 0 0 1.5px var(--rk-bronze, #b47a36), 0 0 0 2.5px var(--rk-ink, #0b0f18), 0 2px 0 rgba(3, 6, 12, 0.5)
// The painted bronze socket (form-socket) carries the ring; the pad sits in its hollow.
.pad-counter__disc.is-painted
  background-size: 100% 100%
  background-repeat: no-repeat
  background-color: transparent
  box-shadow: none
  overflow: visible
  filter: drop-shadow(0 2px 0 rgba(3, 6, 12, 0.5))
  .pad-counter__pad
    width: 66%
    margin-top: 12%
.pad-counter__pad
  width: 92%
  height: auto
  margin-top: 18%
  -webkit-user-drag: none
.pad-counter__dot
  width: 60%
  height: 30%
  border-radius: 50%
  background: radial-gradient(ellipse, #ffd27a, #8a5a1c)
.pad-counter__count
  font-size: clamp(9px, calc(var(--chip, 28px) * 0.36), 13px)
  font-weight: 900
  line-height: 1
  color: #ffe2a0
  // a ring of dark ink so the label reads over any arena backdrop
  text-shadow: 1px 0 0 #0b0f18, -1px 0 0 #0b0f18, 0 1px 0 #0b0f18, 0 -1px 0 #0b0f18, 0 0 4px rgba(0, 0, 0, 0.9)
  white-space: nowrap
// An empty pad while units wait on the bench: the count glows, "room to fill".
.pad-counter.is-open .pad-counter__disc
  box-shadow: 0 0 0 1.5px #ffd27a, 0 0 0 2.5px var(--rk-ink, #0b0f18), 0 0 8px 2px rgba(255, 200, 90, 0.7)
.pad-counter.is-open .pad-counter__disc.is-painted
  box-shadow: none
  filter: drop-shadow(0 0 4px rgba(255, 200, 90, 0.95)) drop-shadow(0 0 2px rgba(255, 220, 140, 0.9))
.pad-counter.is-open .pad-counter__count
  color: #fff3c4
.pad-counter.is-full .pad-counter__count
  color: #9cf0a8
</style>
