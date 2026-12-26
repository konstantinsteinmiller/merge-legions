<script setup lang="ts">
/**
 * The wordless reroll demo (owner 2026-12-19: "nobody ever clicks it"). The first
 * shop the button is there (run 1 round 4) plays, in one loop (≈ 4.4 s):
 *
 *   0.00–0.55  a ghost hand drifts onto the reroll button and PRESSES it;
 *   0.55–1.10  a tap ring, the refresh rune spins big over the button;
 *   0.90–2.40  every card turns away under a dark veil and a fresh one turns in
 *              with a gold flash, left to right;
 *   2.40–3.60  hold: the "new" cards glint;
 *   3.60–4.00  everything fades, a short rest, and again.
 *
 * Nothing touches the real cards: every piece is an overlay at the measured
 * boxes, `pointer-events: none` (the layer guarantees it). Reduced motion: the
 * hand rests on the button, still. Same hand and card flip as the freeze demo.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { Box } from '@/use/lessons/geometry'
import { easeInOutCubic, easeOutCubic, unit01 } from '@/use/lessons/geometry'
import { onLessonFrame, frozenLessonTime } from '@/use/lessons/frameLoop'
import { runeKitSrc } from '@/use/useRuneKit'

const props = defineProps<{
  button: Box
  cards: Box[]
  epoch: number
  reduced?: boolean
}>()

const PERIOD = 4400
const T = { onBtn: 420, press: 520, release: 700, handOut: 900, flipStart: 900, flipEnd: 2400, fadeStart: 3600, fadeEnd: 4000 }

const btnC = computed(() => ({ x: props.button.x + props.button.w / 2, y: props.button.y + props.button.h / 2 }))
const handSize = computed(() => Math.max(30, Math.min(56, props.button.h * 1.25)))
const runeSize = computed(() => Math.max(40, Math.min(90, props.button.h * 2)))
/** (Capped: the button is a whole shop card on a phone on its side.) */
const ringSize = computed(() => Math.min(90, props.button.h * 1.6))
const runeArt = runeKitSrc('reroll')

const hand = ref<HTMLElement | null>(null)
const ring = ref<HTMLElement | null>(null)
const rune = ref<HTMLElement | null>(null)
const flips = ref<HTMLElement[]>([])
const flashes = ref<HTMLElement[]>([])
const glints = ref<HTMLElement[]>([])

let stop: (() => void) | null = null

const frame = (now: number): void => {
  const t = (frozenLessonTime() ?? now - props.epoch) % PERIOD
  const fade = 1 - unit01((t - T.fadeStart) / (T.fadeEnd - T.fadeStart))

  // The ghost hand: up from below-right onto the button, press, lift away.
  if (hand.value) {
    const hs = handSize.value
    const inA = unit01(t / 260)
    const travel = easeOutCubic(unit01(t / T.onBtn))
    const press = t < T.press ? 0 : t < T.release ? unit01((t - T.press) / 110) : 1 - unit01((t - T.release) / 150)
    const out = unit01((t - T.handOut) / 320)
    const tipX = btnC.value.x + (1 - travel) * hs * 0.9 + out * hs * 0.5
    const tipY = btnC.value.y + (1 - travel) * hs * 1.1 + out * hs * 0.7
    hand.value.style.transform = `translate3d(${tipX - hs * (10.5 / 24)}px, ${tipY - hs * (3 / 24)}px, 0) scale(${1 - 0.16 * press})`
    hand.value.style.opacity = String(inA * (1 - out) * 0.92)
  }

  // The tap ring on the button.
  if (ring.value) {
    const r = unit01((t - T.release) / 520)
    ring.value.style.transform = `translate(-50%, -50%) scale(${0.6 + 1.5 * easeOutCubic(r)})`
    ring.value.style.opacity = String(r > 0 && r < 1 ? 1 - r : 0)
  }

  // The refresh rune spins up out of the button, big, and back down into it.
  if (rune.value) {
    const s = unit01((t - T.release) / 650)
    const pop = s < 0.4 ? easeOutCubic(s / 0.4) : 1 - easeInOutCubic((s - 0.4) / 0.6) * 0.7
    const half = runeSize.value / 2
    rune.value.style.transform = `translate3d(${btnC.value.x - half}px, ${btnC.value.y - half - pop * half * 0.5}px, 0) scale(${0.4 + 0.8 * pop}) rotate(${(s * 360).toFixed(1)}deg)`
    rune.value.style.opacity = String(s > 0 && s < 1 ? Math.min(1, s / 0.12, (1 - s) / 0.2) : 0)
  }

  // Every card turns away and a fresh one turns in, left to right.
  const n = flips.value.length
  const stagger = n > 1 ? Math.min(140, 600 / (n - 1)) : 0
  for (let i = 0; i < n; i++) {
    const el = flips.value[i]
    const fl = flashes.value[i]
    const gl = glints.value[i]
    const start = T.flipStart + i * stagger
    const p = unit01((t - start) / (T.flipEnd - T.flipStart - (n - 1) * stagger))
    const turn = p < 0.5 ? easeInOutCubic(p / 0.5) : 1 - easeInOutCubic((p - 0.5) / 0.5)
    if (el) {
      el.style.transform = `perspective(600px) rotateY(${(turn * 90).toFixed(1)}deg)`
      el.style.opacity = String(p > 0 && p < 1 ? Math.min(1, p / 0.12, (1 - p) / 0.25) * fade : 0)
    }
    if (fl) {
      const g = unit01((p - 0.5) / 0.4)
      fl.style.opacity = String(g > 0 && g < 1 ? (1 - g) * 0.9 * fade : 0)
      fl.style.transform = `scale(${0.9 + 0.2 * easeOutCubic(g)})`
    }
    if (gl) {
      const g = unit01((t - (T.flipEnd + i * 90)) / 700)
      gl.style.transform = `translateX(${(-120 + 240 * easeInOutCubic(g)).toFixed(1)}%) skewX(-18deg)`
      gl.style.opacity = String(g > 0 && g < 1 ? 0.8 * fade : 0)
    }
  }
}

const applyStatic = (): void => {
  if (hand.value) {
    const hs = handSize.value
    hand.value.style.transform = `translate3d(${btnC.value.x - hs * (10.5 / 24)}px, ${btnC.value.y - hs * (3 / 24)}px, 0)`
    hand.value.style.opacity = '0.85'
  }
  for (const el of [ring.value, rune.value, ...flips.value, ...flashes.value, ...glints.value]) if (el) el.style.opacity = '0'
}

const start = (): void => {
  stop?.()
  stop = null
  if (props.reduced) { applyStatic(); return }
  stop = onLessonFrame(frame)
}

onMounted(start)
watch(() => props.reduced, start)
onUnmounted(() => { stop?.(); stop = null })

const setFlip = (i: number) => (el: unknown): void => { if (el instanceof HTMLElement) flips.value[i] = el }
const setFlash = (i: number) => (el: unknown): void => { if (el instanceof HTMLElement) flashes.value[i] = el }
const setGlint = (i: number) => (el: unknown): void => { if (el instanceof HTMLElement) glints.value[i] = el }

const boxStyle = (b: Box): Record<string, string> => ({ left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' })
</script>

<template lang="pug">
  div.lsr-card(v-for="(b, i) in cards" :key="'c' + i" :style="boxStyle(b)")
    div.lsr-glint-clip
      div.lsr-glint(:ref="setGlint(i)")
  div.lsr-flip(v-for="(b, i) in cards" :key="'f' + i" :ref="setFlip(i)" :style="boxStyle(b)")
    div.lsr-flash(:ref="setFlash(i)")
  div.lsr-ring(ref="ring" :style="{ left: btnC.x + 'px', top: btnC.y + 'px', width: ringSize + 'px', height: ringSize + 'px' }")
  div.lsr-rune(ref="rune" :style="{ width: runeSize + 'px', height: runeSize + 'px' }")
    img(v-if="runeArt" :src="runeArt" alt="" draggable="false")
    svg(v-else viewBox="0 0 24 24")
      path(d="M19 8 A8 8 0 1 0 20 13" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round")
      path(d="M20.5 3.5 L20 9 L14.6 8.2 Z" fill="#fff" stroke="#fff" stroke-width="1.5" stroke-linejoin="round")
  div.lsr-hand(ref="hand" :style="{ width: handSize + 'px', height: handSize + 'px' }")
    svg(viewBox="0 0 24 24")
      path(d="M9 11V4.5a1.5 1.5 0 0 1 3 0V10h.5V8.5a1.5 1.5 0 0 1 3 0V10h.5V9.5a1.5 1.5 0 0 1 3 0V15c0 3.3-2.2 6-5.5 6h-1.2c-1.8 0-3.2-.8-4.2-2.2L5 15.2a1.4 1.4 0 0 1 2.2-1.7L9 15Z" fill="#fffaf0" stroke="#141a26" stroke-width="1.5" stroke-linejoin="round")
      path(d="M12 10v3.2M15.5 10v3.2" stroke="#141a26" stroke-width="0.9" stroke-linecap="round" opacity="0.45")
</template>

<style scoped lang="sass">
.lsr-card, .lsr-flip
  position: absolute
  pointer-events: none
  border-radius: 10px
.lsr-glint-clip
  position: absolute
  inset: 0
  overflow: hidden
  border-radius: inherit
.lsr-glint
  position: absolute
  top: -10%
  bottom: -10%
  width: 34%
  left: 33%
  opacity: 0
  background: linear-gradient(90deg, transparent, rgba(255, 240, 200, 0.85), transparent)
  will-change: transform, opacity
// A card turning away: a dark veil with a gold rim, then the fresh one's flash.
.lsr-flip
  opacity: 0
  transform-origin: 50% 50%
  background: radial-gradient(ellipse at 50% 40%, rgba(60, 74, 104, 0.96), rgba(18, 24, 38, 0.98))
  box-shadow: inset 0 0 0 2px rgba(240, 200, 110, 0.85), 0 0 10px rgba(0, 0, 0, 0.5)
  will-change: transform, opacity
.lsr-flash
  position: absolute
  inset: -6%
  border-radius: 12px
  opacity: 0
  background: radial-gradient(closest-side, rgba(255, 244, 210, 0.95), rgba(255, 210, 120, 0.4) 60%, transparent)
  mix-blend-mode: screen
.lsr-ring
  position: absolute
  border-radius: 50%
  opacity: 0
  border: 2.5px solid #ffe7a6
  box-shadow: 0 0 12px 3px rgba(255, 210, 110, 0.8), inset 0 0 8px 2px rgba(255, 210, 110, 0.6)
  will-change: transform, opacity
.lsr-rune
  position: absolute
  left: 0
  top: 0
  opacity: 0
  filter: drop-shadow(0 0 8px rgba(110, 190, 255, 0.95))
  will-change: transform, opacity
  img, svg
    width: 100%
    height: 100%
    display: block
    object-fit: contain
.lsr-hand
  position: absolute
  left: 0
  top: 0
  opacity: 0
  z-index: 3
  transform-origin: 44% 12%
  filter: drop-shadow(0 3px 2px rgba(0, 0, 0, 0.55))
  will-change: transform, opacity
  svg
    width: 100%
    height: 100%
    display: block
</style>
