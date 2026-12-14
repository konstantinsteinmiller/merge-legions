<script setup lang="ts">
/**
 * Roadmap #13: the wordless freeze demo. The snowflake pill on a shop card was
 * a control nobody explained, so the first shop it shows up in plays what it
 * does, in one loop (≈ 5 s):
 *
 *   0.00–0.75  a ghost hand drifts onto the snowflake and PRESSES it;
 *   0.75–1.35  frost spreads over the card from the button's corner, a big
 *              snowflake stamps in and shrinks back into the pill, snow bursts;
 *   1.60–2.90  "next round": every OTHER card turns away and a fresh one turns
 *              in (a gold flash) — the frozen card does not move, it glints;
 *   2.90–3.90  hold: the frozen card is still there, frosted;
 *   3.90–4.50  everything fades, a short rest, and again.
 *
 * Nothing touches the real cards: every piece is an overlay at the measured
 * boxes, `pointer-events: none` (the layer guarantees it). Reduced motion: the
 * frost sits on the card and the hand rests on the pill, still.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { Box } from '@/use/lessons/geometry'
import { easeInOutCubic, easeOutCubic, unit01 } from '@/use/lessons/geometry'
import { onLessonFrame, frozenLessonTime } from '@/use/lessons/frameLoop'

const props = defineProps<{
  button: Box
  card: Box
  others: Box[]
  epoch: number
  reduced?: boolean
}>()

const PERIOD = 5000
const T = { handIn: 0, onBtn: 420, press: 560, release: 760, frostEnd: 1350, handOut: 1500, flipStart: 1600, flipEnd: 2900, fadeStart: 3900, fadeEnd: 4500 }

const btnC = computed(() => ({ x: props.button.x + props.button.w / 2, y: props.button.y + props.button.h / 2 }))
const handSize = computed(() => Math.max(30, Math.min(58, Math.min(props.card.w, props.card.h) * 0.46)))
const flakeSize = computed(() => Math.min(props.card.w, props.card.h) * 0.62)
/** The frost spreads from the button's corner of the card, as a circle that covers the whole card. */
const origin = computed(() => ({
  x: Math.max(0, Math.min(props.card.w, btnC.value.x - props.card.x)),
  y: Math.max(0, Math.min(props.card.h, btnC.value.y - props.card.y))
}))
const reach = computed(() => Math.hypot(Math.max(origin.value.x, props.card.w - origin.value.x), Math.max(origin.value.y, props.card.h - origin.value.y)) + 4)

const hand = ref<HTMLElement | null>(null)
const frost = ref<HTMLElement | null>(null)
const flake = ref<HTMLElement | null>(null)
const ring = ref<HTMLElement | null>(null)
const glint = ref<HTMLElement | null>(null)
const flips = ref<HTMLElement[]>([])
const flashes = ref<HTMLElement[]>([])
const snow = ref<HTMLElement | null>(null)

let stop: (() => void) | null = null

const frame = (now: number): void => {
  const t = (frozenLessonTime() ?? now - props.epoch) % PERIOD
  const fade = 1 - unit01((t - T.fadeStart) / (T.fadeEnd - T.fadeStart))
  const frozen = t >= T.release

  // The hand: in from below-right, onto the pill, press, lift away.
  if (hand.value) {
    const hs = handSize.value
    const inA = unit01((t - T.handIn) / 300)
    const travel = easeOutCubic(unit01((t - T.handIn) / T.onBtn))
    const press = t < T.press ? 0 : t < T.release ? unit01((t - T.press) / 120) : 1 - unit01((t - T.release) / 160)
    const out = unit01((t - T.handOut) / 320)
    // the fingertip (10.5, 3 of 24) on the pill's centre
    const tipX = btnC.value.x + (1 - travel) * hs * 0.9 + out * hs * 0.5
    const tipY = btnC.value.y + (1 - travel) * hs * 1.1 + out * hs * 0.7
    hand.value.style.transform = `translate3d(${tipX - hs * (10.5 / 24)}px, ${tipY - hs * (3 / 24)}px, 0) scale(${1 - 0.16 * press})`
    hand.value.style.opacity = String(inA * (1 - out))
  }

  // The tap ring on the pill.
  if (ring.value) {
    const r = unit01((t - T.release) / 520)
    ring.value.style.transform = `translate(-50%, -50%) scale(${0.6 + 1.6 * easeOutCubic(r)})`
    ring.value.style.opacity = String(r > 0 && r < 1 ? 1 - r : 0)
  }

  // Frost spreads over the card, then stays until the loop fades.
  if (frost.value) {
    const f = easeInOutCubic(unit01((t - T.release) / (T.frostEnd - T.release)))
    const o = origin.value
    frost.value.style.clipPath = `circle(${(f * reach.value).toFixed(1)}px at ${o.x.toFixed(1)}px ${o.y.toFixed(1)}px)`
    frost.value.style.opacity = String(frozen ? fade : 0)
  }

  // The big snowflake stamps in over the card and shrinks back into the pill.
  if (flake.value) {
    const s = unit01((t - T.release) / 900)
    const pop = s < 0.35 ? easeOutCubic(s / 0.35) * 1.1 : 1.1 - 0.1 * unit01((s - 0.35) / 0.2)
    const back = easeInOutCubic(unit01((s - 0.6) / 0.4))
    const cx = props.card.x + props.card.w / 2
    const cy = props.card.y + props.card.h / 2
    const x = cx + (btnC.value.x - cx) * back
    const y = cy + (btnC.value.y - cy) * back
    const sc = pop * (1 - 0.72 * back)
    const half = flakeSize.value / 2
    flake.value.style.transform = `translate3d(${x - half}px, ${y - half}px, 0) scale(${sc}) rotate(${s * 70}deg)`
    flake.value.style.opacity = String(s > 0 && s < 1 ? Math.min(1, s / 0.1, (1 - s) / 0.15) : 0)
  }

  // Snow drifts off the frozen card once it is frozen.
  if (snow.value) snow.value.style.opacity = String(frozen ? fade * 0.9 : 0)

  // "Next round": the other cards turn away and fresh ones turn in.
  const n = flips.value.length
  for (let i = 0; i < n; i++) {
    const el = flips.value[i]
    const fl = flashes.value[i]
    const start = T.flipStart + i * 110
    const p = unit01((t - start) / (T.flipEnd - T.flipStart - n * 110))
    // 0 → 0.5: the card turns away under a dark veil; 0.5 → 1: a fresh one turns in.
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
  }

  // The frozen card glints while the others change: "this one stays".
  if (glint.value) {
    const g = unit01((t - T.flipStart) / (T.fadeStart - T.flipStart))
    glint.value.style.transform = `translateX(${(-120 + 240 * easeInOutCubic((g * 2) % 1)).toFixed(1)}%) skewX(-18deg)`
    glint.value.style.opacity = String(g > 0 && g < 1 ? 0.85 * fade : 0)
  }
}

const applyStatic = (): void => {
  if (hand.value) {
    const hs = handSize.value
    hand.value.style.transform = `translate3d(${btnC.value.x - hs * (10.5 / 24)}px, ${btnC.value.y - hs * (3 / 24)}px, 0)`
    hand.value.style.opacity = '0.85'
  }
  if (frost.value) { frost.value.style.clipPath = 'none'; frost.value.style.opacity = '1' }
  for (const el of [flake.value, ring.value, glint.value, snow.value, ...flips.value, ...flashes.value]) if (el) el.style.opacity = '0'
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

// Template refs for the v-for overlays (kept here: the pug template compiles as JS, no `as` casts).
const setFlip = (i: number) => (el: unknown): void => { if (el instanceof HTMLElement) flips.value[i] = el }
const setFlash = (i: number) => (el: unknown): void => { if (el instanceof HTMLElement) flashes.value[i] = el }

const boxStyle =(b: Box): Record<string, string> => ({ left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' })
</script>

<template lang="pug">
  //- The other cards: turn away, a fresh one turns in.
  div.lsf-flip(
    v-for="(b, i) in others" :key="'f' + i" :ref="setFlip(i)"
    :style="boxStyle(b)"
  )
    div.lsf-flash(:ref="setFlash(i)")
  //- The frozen card: frost, its glint, drifting snow.
  div.lsf-card(:style="boxStyle(card)")
    div.lsf-frost(ref="frost")
      span.lsf-shard.lsf-shard--a
      span.lsf-shard.lsf-shard--b
      span.lsf-shard.lsf-shard--c
      div.lsf-glint-clip
        div.lsf-glint(ref="glint")
    div.lsf-snow(ref="snow")
      span(v-for="k in 6" :key="k" :style="{ '--k': k }")
  div.lsf-ring(ref="ring" :style="{ left: btnC.x + 'px', top: btnC.y + 'px', width: button.w * 1.3 + 'px', height: button.h * 1.3 + 'px' }")
  div.lsf-flake(ref="flake" :style="{ width: flakeSize + 'px', height: flakeSize + 'px' }")
    svg(viewBox="0 0 24 24")
      g(stroke="#eaf8ff" stroke-width="1.9" stroke-linecap="round" fill="none")
        path(d="M12 2.5 V21.5 M3.8 7.2 L20.2 16.8 M3.8 16.8 L20.2 7.2")
        path(d="M9.3 4 L12 6.6 L14.7 4 M9.3 20 L12 17.4 L14.7 20 M4.6 11 L7.4 9.6 L6.6 6.6 M19.4 13 L16.6 14.4 L17.4 17.4 M4.6 13 L7.4 14.4 L6.6 17.4 M19.4 11 L16.6 9.6 L17.4 6.6")
  div.lsf-hand(ref="hand" :style="{ width: handSize + 'px', height: handSize + 'px' }")
    svg(viewBox="0 0 24 24")
      path(d="M9 11V4.5a1.5 1.5 0 0 1 3 0V10h.5V8.5a1.5 1.5 0 0 1 3 0V10h.5V9.5a1.5 1.5 0 0 1 3 0V15c0 3.3-2.2 6-5.5 6h-1.2c-1.8 0-3.2-.8-4.2-2.2L5 15.2a1.4 1.4 0 0 1 2.2-1.7L9 15Z" fill="#fffaf0" stroke="#141a26" stroke-width="1.5" stroke-linejoin="round")
      path(d="M12 10v3.2M15.5 10v3.2" stroke="#141a26" stroke-width="0.9" stroke-linecap="round" opacity="0.45")
</template>

<style scoped lang="sass">
.lsf-card, .lsf-flip
  position: absolute
  pointer-events: none
  border-radius: 10px
.lsf-frost
  position: absolute
  inset: 0
  border-radius: inherit
  opacity: 0
  overflow: hidden
  background: linear-gradient(160deg, rgba(220, 245, 255, 0.62) 0%, rgba(140, 200, 255, 0.26) 42%, rgba(180, 225, 255, 0.5) 100%)
  box-shadow: inset 0 0 0 2.5px #c8ecff, inset 0 0 18px rgba(190, 235, 255, 0.9), 0 0 14px rgba(150, 215, 255, 0.55)
  will-change: clip-path, opacity
.lsf-shard
  position: absolute
  width: 36%
  height: 36%
  background: linear-gradient(135deg, rgba(255, 255, 255, 0.95), rgba(170, 225, 255, 0.35))
  clip-path: polygon(0 0, 100% 0, 60% 22%, 45% 55%, 22% 45%, 0 100%)
.lsf-shard--a
  left: 0
  top: 0
.lsf-shard--b
  right: 0
  bottom: 0
  rotate: 180deg
  opacity: 0.8
.lsf-shard--c
  right: 0
  top: 0
  width: 24%
  height: 24%
  rotate: 90deg
  opacity: 0.7
.lsf-glint-clip
  position: absolute
  inset: 0
  overflow: hidden
.lsf-glint
  position: absolute
  top: -10%
  bottom: -10%
  width: 34%
  left: 33%
  opacity: 0
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.85), transparent)
  will-change: transform, opacity
.lsf-snow
  position: absolute
  inset: 0
  opacity: 0
  span
    position: absolute
    top: 8%
    left: calc(8% + (var(--k) - 1) * 16%)
    width: 5px
    height: 5px
    border-radius: 50%
    background: #fff
    box-shadow: 0 0 6px 2px rgba(190, 235, 255, 0.9)
    animation: lsf-snow 1.9s linear infinite
    animation-delay: calc(var(--k) * -0.33s)
@keyframes lsf-snow
  0%
    transform: translate(0, 0) scale(0.6)
    opacity: 0
  20%
    opacity: 1
  100%
    transform: translate(6px, 120%) scale(1)
    opacity: 0
// A card turning away: a dark veil with a gold rim, then the fresh one's flash.
.lsf-flip
  opacity: 0
  transform-origin: 50% 50%
  background: radial-gradient(ellipse at 50% 40%, rgba(60, 74, 104, 0.96), rgba(18, 24, 38, 0.98))
  box-shadow: inset 0 0 0 2px rgba(240, 200, 110, 0.85), 0 0 10px rgba(0, 0, 0, 0.5)
  will-change: transform, opacity
.lsf-flash
  position: absolute
  inset: -6%
  border-radius: 12px
  opacity: 0
  background: radial-gradient(closest-side, rgba(255, 244, 210, 0.95), rgba(255, 210, 120, 0.4) 60%, transparent)
  mix-blend-mode: screen
.lsf-ring
  position: absolute
  border-radius: 50%
  opacity: 0
  border: 2.5px solid #d8f3ff
  box-shadow: 0 0 12px 3px rgba(160, 220, 255, 0.8), inset 0 0 8px 2px rgba(160, 220, 255, 0.6)
  will-change: transform, opacity
.lsf-flake
  position: absolute
  left: 0
  top: 0
  opacity: 0
  filter: drop-shadow(0 0 6px rgba(150, 215, 255, 0.95)) drop-shadow(0 0 2px #fff)
  will-change: transform, opacity
  svg
    width: 100%
    height: 100%
    display: block
.lsf-hand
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
