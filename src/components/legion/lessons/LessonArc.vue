<script setup lang="ts">
/**
 * A luminous arc from where a thing is to where it wants to go.
 *
 * The timeline (one loop ≈ 3.4 s, soft arcs slower):
 *   0.00–0.90  the dashed arc DRAWS itself (a mask's stroke-dashoffset), a
 *              bright spark riding its head with a short comet trail;
 *   0.45–1.95  a faint translucent echo of the unit lifts off the source and
 *              glides along the arc (ease in/out), settling onto the target;
 *   1.90–2.40  a ring of light lands on the target; the arrowhead glows;
 *   2.40–3.00  rest — the dashes keep flowing gently toward the target;
 *   3.00–3.40  fade, and begin again.
 * `once` arcs (the crown fly-in) draw, land with a burst, and fade.
 *
 * The merge DEMO (`spec.demo`, the buy & merge lesson) is the one a six-year-old
 * must read without words, so it is bolder and slower: the arc steps back
 * (fainter), a big ghost hand presses the card (a ripple at the press), carries
 * a SOLID copy of the unit with a shadow under it along the arc, lets go on the
 * twin — a flash and a starburst — and the next tier pops out and holds.
 *
 * The stroke, glow and dashes are static SVG (painted once per geometry); only
 * the mask offset, the trail dash and the transforms of three tiny elements
 * change per frame, from one shared rAF. Reduced motion: the arc sits drawn and
 * still, no spark, no echo.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { Box } from '@/use/lessons/geometry'
import { boxCenter, buildArc, pointAt, easeInOutCubic, easeInOutSine, easeOutCubic, unit01 } from '@/use/lessons/geometry'
import type { ArcSpec } from '@/use/lessons/plan'
import { onLessonFrame, frozenLessonTime } from '@/use/lessons/frameLoop'
import { artSrc } from '@/use/useArtOverrides'
import IngredientUnit from '@/components/organisms/IngredientUnit.vue'

const props = defineProps<{
  from: Box
  to: Box
  spec: ArcSpec
  view: { w: number; h: number }
  /** performance.now() when this lesson exposure started. */
  epoch: number
  reduced?: boolean
  /** Hide the arrowhead (the crown fly-in lands in a burst instead). */
  noArrow?: boolean
}>()

const emit = defineEmits<{ (e: 'landed'): void }>()

let seq = 0
const uid = `lsa${Date.now().toString(36)}${(seq++).toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`

const soft = computed(() => !!props.spec.soft)
const demo = computed(() => !!props.spec.demo && !props.spec.once)
// The merge demo holds its result a beat longer before the loop fades.
const DEMO_HOLD = 1100
const PERIOD = computed(() => (props.spec.once ? 2600 : soft.value ? 4200 : 3400) * (demo.value ? 1.2 : 1) + (demo.value ? DEMO_HOLD : 0))
const T = computed(() => {
  // The demo runs 20 % slower: the carry must be easy to follow.
  const k = soft.value ? 1.2 : demo.value ? 1.2 : 1
  const hold = demo.value ? DEMO_HOLD : 0
  return {
    drawEnd: 900 * k,
    echoStart: 450 * k,
    echoEnd: 1950 * k,
    // A fly-in lands the moment the spark arrives; a suggestion lands with the echo.
    landStart: props.spec.once ? 840 : 1880 * k,
    landEnd: props.spec.once ? 1500 : 2450 * k,
    fadeStart: props.spec.once ? 1900 : 3000 * k + hold,
    fadeEnd: props.spec.once ? 2500 : 3380 * k + hold
  }
})

const src = computed(() => boxCenter(props.from))
const dst = computed(() => boxCenter(props.to))
const arc = computed(() => buildArc(src.value, dst.value, {
  bow: props.spec.bow ?? 1,
  view: props.view,
  trimStart: Math.min(props.from.w, props.from.h) * 0.46,
  trimEnd: Math.min(props.to.w, props.to.h) * 0.5 + 6,
  size: Math.max(Math.min(props.from.w, props.from.h), Math.min(props.to.w, props.to.h))
}))

const color2 = computed(() => props.spec.color2 ?? '#fff4d6')
const endPt = computed(() => arc.value.drawn.p3)
const echoSize = computed(() => Math.max(34, Math.min(demo.value ? 128 : 118, Math.min(props.from.w, props.from.h) * (demo.value ? 1 : 0.92))))
const landSize = computed(() => Math.max(40, Math.min(150, Math.min(props.to.w, props.to.h) * 1.05)))

const echoArt = computed(() => (props.spec.echo?.kind === 'art' ? artSrc(props.spec.echo.key) : null))
const result = computed(() => props.spec.demo?.result ?? null)
const resultSize = computed(() => landSize.value * 1.1)
const handSize = computed(() => Math.max(40, Math.min(84, echoSize.value * 0.8)))
const srcPt = computed(() => boxCenter(props.from))

// ── Per-frame refs ──────────────────────────────────────────────────────────
const maskPath = ref<SVGPathElement | null>(null)
const trail = ref<SVGPathElement | null>(null)
const trail2 = ref<SVGPathElement | null>(null)
const body = ref<SVGGElement | null>(null)
const arrow = ref<SVGGElement | null>(null)
const spark = ref<HTMLElement | null>(null)
const echo = ref<HTMLElement | null>(null)
const land = ref<HTMLElement | null>(null)
const hand = ref<HTMLElement | null>(null)
const fuse = ref<HTMLElement | null>(null)
const resultEl = ref<HTMLElement | null>(null)
const pressRing = ref<HTMLElement | null>(null)
const burst = ref<HTMLElement | null>(null)

let landedFired = false
let stop: (() => void) | null = null

const frame = (now: number): void => {
  const t0 = (frozenLessonTime() ?? now - props.epoch) - (props.spec.delayMs ?? 0)
  if (t0 < 0) {
    if (body.value) body.value.style.opacity = '0'
    return
  }
  const P = PERIOD.value
  const t = props.spec.once ? Math.min(t0, P) : t0 % P
  const k = T.value
  const a = arc.value

  // Draw-on.
  const draw = easeInOutSine(unit01(t / k.drawEnd))
  maskPath.value?.setAttribute('stroke-dashoffset', String(1 - draw))

  // Whole-arc fade at the end of the loop.
  const fade = 1 - unit01((t - k.fadeStart) / (k.fadeEnd - k.fadeStart))
  if (body.value) body.value.style.opacity = String(fade)

  // Spark + comet trail at the drawing head.
  const sparkOn = t < k.drawEnd + 120
  const head = draw
  if (trail.value && trail2.value) {
    const len = soft.value ? 0.16 : 0.22
    const on = sparkOn ? unit01(t / 120) * (1 - unit01((t - k.drawEnd) / 120)) : 0
    trail.value.setAttribute('stroke-dasharray', `${len} 3`)
    trail.value.setAttribute('stroke-dashoffset', String(-(head - len)))
    trail.value.style.opacity = String(on * 0.95)
    trail2.value.setAttribute('stroke-dasharray', `${len * 0.45} 3`)
    trail2.value.setAttribute('stroke-dashoffset', String(-(head - len * 0.45)))
    trail2.value.style.opacity = String(on)
  }
  if (spark.value) {
    const p = pointAt(a.drawn, a.drawnTable, head)
    const on = sparkOn ? unit01(t / 90) * (1 - unit01((t - k.drawEnd) / 140)) : 0
    spark.value.style.transform = `translate3d(${p.x}px, ${p.y}px, 0) scale(${0.7 + 0.5 * on})`
    spark.value.style.opacity = String(on)
  }

  // Arrowhead: blooms in as the stroke arrives.
  if (arrow.value) {
    const on = unit01((t - k.drawEnd + 160) / 260) * fade
    arrow.value.style.opacity = String(on)
  }

  // Echo: lifts, glides centre → centre, settles.
  if (echo.value) {
    const e = unit01((t - k.echoStart) / (k.echoEnd - k.echoStart))
    const s = easeInOutCubic(e)
    const p = pointAt(a.full, a.table, s)
    const vis = e <= 0 || e >= 1 ? 0 : Math.min(1, e / 0.14, (1 - e) / 0.16)
    const lift = Math.sin(Math.PI * e)
    const sc = 0.86 + 0.2 * lift
    const half = echoSize.value / 2
    echo.value.style.transform = `translate3d(${p.x - half}px, ${p.y - half - 6 * lift}px, 0) scale(${sc})`
    echo.value.style.opacity = String(vis)
  }

  // ── The merge demo (roadmap #4) ──
  // The hand: in over the source, PRESSES (the pick-up), rides with the echo,
  // lets go on the target (the drop), then lifts away.
  if (hand.value) {
    const appear = k.echoStart - 320
    const e = unit01((t - k.echoStart) / (k.echoEnd - k.echoStart))
    const p = t < k.echoStart ? pointAt(a.full, a.table, 0) : pointAt(a.full, a.table, easeInOutCubic(e))
    const inA = unit01((t - appear) / 220)
    const outA = 1 - unit01((t - k.echoEnd - 260) / 260)
    const press = t < k.echoStart ? unit01((t - appear - 120) / 180) : 1 - unit01((t - k.echoEnd) / 160)
    const lift = Math.sin(Math.PI * e)
    const hs = handSize.value
    // the fingertip (10.5, 3 of 24) sits on the carried unit's centre
    const x = p.x - hs * (10.5 / 24) + hs * 0.08
    const y = p.y - hs * (3 / 24) - 6 * lift + hs * 0.06 + (1 - outA) * -14
    hand.value.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${1 - 0.14 * press})`
    hand.value.style.opacity = String(Math.min(inA, outA) * fade)
  }
  // The fusion: a white flash where the twins meet…
  if (fuse.value) {
    const f = unit01((t - k.landStart) / 380)
    const on = f > 0 && f < 1 ? 1 - easeOutCubic(f) : 0
    fuse.value.style.transform = `translate(-50%, -50%) scale(${0.4 + 1.1 * easeOutCubic(f)})`
    fuse.value.style.opacity = String(on)
  }
  // The press: a ripple where the finger picks the card up.
  if (pressRing.value) {
    const r = unit01((t - k.echoStart + 200) / 520)
    const on = r > 0 && r < 1 ? 1 - easeOutCubic(r) : 0
    pressRing.value.style.transform = `translate(-50%, -50%) scale(${0.5 + 0.9 * easeOutCubic(r)})`
    pressRing.value.style.opacity = String(on * fade)
  }
  // The fusion's starburst: rays spin out of the flash.
  if (burst.value) {
    const b = unit01((t - k.landStart) / 640)
    const on = b > 0 && b < 1 ? 1 - easeInOutSine(b) : 0
    burst.value.style.transform = `translate(-50%, -50%) scale(${0.45 + 1.15 * easeOutCubic(b)}) rotate(${28 * b}deg)`
    burst.value.style.opacity = String(on)
  }
  // …and the next tier pops out of it, held until the loop fades.
  if (resultEl.value) {
    const r = unit01((t - k.landStart - 120) / 420)
    const pop = r <= 0 ? 0 : r < 0.6 ? 0.35 + 0.85 * easeOutCubic(r / 0.6) : 1.2 - 0.2 * easeOutCubic((r - 0.6) / 0.4)
    resultEl.value.style.transform = `translate(-50%, -78%) scale(${pop})`
    resultEl.value.style.opacity = String(r > 0 ? fade * 0.9 : 0)
  }

  // Landing ring.
  if (land.value) {
    const l = unit01((t - k.landStart) / (k.landEnd - k.landStart))
    const on = l > 0 && l < 1 ? 1 - easeOutCubic(l) : 0
    land.value.style.transform = `translate(-50%, -50%) scale(${0.55 + 0.75 * easeOutCubic(l)})`
    land.value.style.opacity = String(on * 0.95)
    if (props.spec.once && l > 0 && !landedFired) { landedFired = true; emit('landed') }
  }
}

const applyStatic = (): void => {
  if (pressRing.value) pressRing.value.style.opacity = '0'
  if (burst.value) burst.value.style.opacity = '0'
  maskPath.value?.setAttribute('stroke-dashoffset', '0')
  if (body.value) body.value.style.opacity = '0.95'
  if (arrow.value) arrow.value.style.opacity = '1'
  if (spark.value) spark.value.style.opacity = '0'
  if (echo.value) echo.value.style.opacity = '0'
  if (land.value) land.value.style.opacity = '0'
  if (hand.value) hand.value.style.opacity = '0'
  if (fuse.value) fuse.value.style.opacity = '0'
  if (resultEl.value) resultEl.value.style.opacity = '0'
  if (trail.value) trail.value.style.opacity = '0'
  if (trail2.value) trail2.value.style.opacity = '0'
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
</script>

<template lang="pug">
  svg.lsn-arc-svg(
    :width="view.w" :height="view.h" :viewBox="`0 0 ${view.w} ${view.h}`"
    :class="{ 'lsn-arc--soft': soft, 'lsn-arc--demo': demo }" aria-hidden="true"
  )
    defs
      linearGradient(:id="uid + 'g'" gradientUnits="userSpaceOnUse" :x1="arc.drawn.p0.x" :y1="arc.drawn.p0.y" :x2="arc.drawn.p3.x" :y2="arc.drawn.p3.y")
        stop(offset="0" :stop-color="spec.color" stop-opacity="0.55")
        stop(offset="0.45" :stop-color="spec.color")
        stop(offset="1" :stop-color="color2")
      mask(:id="uid + 'm'" maskUnits="userSpaceOnUse" x="0" y="0" :width="view.w" :height="view.h")
        path(ref="maskPath" :d="arc.d" pathLength="1" fill="none" stroke="#fff" stroke-width="34" stroke-linecap="round" stroke-dasharray="1 2" stroke-dashoffset="1")
    g(ref="body")
      g(:mask="`url(#${uid}m)`")
        //- Light, in three layers: a wide haze, a glow, then the dashed core with a white-hot centre.
        path(:d="arc.d" fill="none" :stroke="`url(#${uid}g)`" :stroke-width="soft ? 11 : 16" stroke-linecap="round" :opacity="soft ? 0.09 : 0.13")
        path(:d="arc.d" fill="none" :stroke="`url(#${uid}g)`" :stroke-width="soft ? 5 : 7" stroke-linecap="round" :opacity="soft ? 0.2 : 0.3")
        path.lsn-arc-dash(:d="arc.d" fill="none" :stroke="`url(#${uid}g)`" :stroke-width="soft ? 2.4 : 3.4" stroke-linecap="round" stroke-dasharray="10 9")
        path.lsn-arc-dash(:d="arc.d" fill="none" stroke="#fff" :stroke-width="soft ? 0.9 : 1.3" stroke-linecap="round" stroke-dasharray="10 9" opacity="0.85")
      //- Arrowhead at the landing end.
      g(v-if="!noArrow" ref="arrow" :transform="`translate(${endPt.x} ${endPt.y}) rotate(${arc.endAngle})`" style="opacity: 0")
        path(d="M-11 -8 L0 0 L-11 8" fill="none" :stroke="color2" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" opacity="0.28")
        path(d="M-11 -8 L0 0 L-11 8" fill="none" :stroke="color2" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round")
        path(d="M-11 -8 L0 0 L-11 8" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round")
    //- The comet trail behind the spark (outside the mask: it IS the drawing head).
    path(ref="trail" :d="arc.d" pathLength="1" fill="none" :stroke="spec.color" :stroke-width="soft ? 5 : 7" stroke-linecap="round" stroke-dasharray="0 3" style="opacity: 0")
    path(ref="trail2" :d="arc.d" pathLength="1" fill="none" stroke="#fffbe8" :stroke-width="soft ? 2.2 : 3" stroke-linecap="round" stroke-dasharray="0 3" style="opacity: 0")

  //- The spark at the head of the drawing stroke.
  div.lsn-arc-spark(ref="spark" :style="{ '--c': spec.color, '--c2': color2 }")
  //- The echo: a faint translucent copy of what moves.
  div.lsn-arc-echo(
    v-if="spec.echo" ref="echo"
    :class="{ 'is-demo': demo }"
    :style="{ width: echoSize + 'px', height: echoSize + 'px', '--c': spec.color }"
  )
    div.lsn-arc-echo-shadow(v-if="demo")
    div.lsn-arc-echo-glow
    div.lsn-arc-echo-body
      IngredientUnit(v-if="spec.echo.kind === 'unit'" :tier="spec.echo.tier" bare still)
      img.lsn-arc-echo-img(v-else-if="echoArt" :src="echoArt" alt="" draggable="false")
      div.lsn-arc-echo-orb(v-else)
  //- Roadmap #4 merge demo: the fusion flash, the next tier, the ghost hand.
  template(v-if="demo")
    div.lsn-arc-press(ref="pressRing" :style="{ left: srcPt.x + 'px', top: srcPt.y + 'px', width: echoSize * 0.9 + 'px', height: echoSize * 0.9 + 'px', '--c': spec.color }")
    div.lsn-arc-burst(ref="burst" :style="{ left: dst.x + 'px', top: dst.y + 'px', width: landSize * 1.7 + 'px', height: landSize * 1.7 + 'px', '--c': spec.color }")
      i(v-for="n in 8" :key="n" :style="{ '--r': `${n * 45}deg` }")
    div.lsn-arc-fuse(ref="fuse" :style="{ left: dst.x + 'px', top: dst.y + 'px', width: landSize + 'px', height: landSize + 'px', '--c': spec.color }")
    div.lsn-arc-result(
      v-if="result" ref="resultEl"
      :style="{ left: dst.x + 'px', top: dst.y + 'px', width: resultSize + 'px', height: resultSize + 'px', '--c': spec.color }"
    )
      div.lsn-arc-result-glow
      div.lsn-arc-result-body
        IngredientUnit(v-if="result.kind === 'unit'" :tier="result.tier" bare still)
    div.lsn-arc-hand(ref="hand" :style="{ width: handSize + 'px', height: handSize + 'px' }")
      svg(viewBox="0 0 24 24")
        path(d="M9 11V4.5a1.5 1.5 0 0 1 3 0V10h.5V8.5a1.5 1.5 0 0 1 3 0V10h.5V9.5a1.5 1.5 0 0 1 3 0V15c0 3.3-2.2 6-5.5 6h-1.2c-1.8 0-3.2-.8-4.2-2.2L5 15.2a1.4 1.4 0 0 1 2.2-1.7L9 15Z" fill="#fffaf0" stroke="#141a26" stroke-width="1.5" stroke-linejoin="round")
        path(d="M12 10v3.2M15.5 10v3.2" stroke="#141a26" stroke-width="0.9" stroke-linecap="round" opacity="0.45")
  //- A ring of light lands on the target.
  div.lsn-arc-land(
    ref="land"
    :style="{ left: dst.x + 'px', top: dst.y + 'px', width: landSize + 'px', height: landSize + 'px', '--c': color2 }"
  )
</template>

<style scoped lang="sass">
.lsn-arc-svg
  position: absolute
  inset: 0
  overflow: visible
  pointer-events: none

// The dashes flow toward the target.
.lsn-arc-dash
  animation: lsn-arc-flow 0.7s linear infinite
.lsn-arc--soft .lsn-arc-dash
  animation-duration: 1.1s
@keyframes lsn-arc-flow
  to
    stroke-dashoffset: -19

.lsn-arc-spark
  position: absolute
  left: -9px
  top: -9px
  width: 18px
  height: 18px
  border-radius: 50%
  opacity: 0
  pointer-events: none
  will-change: transform, opacity
  background: radial-gradient(circle, #fff 0 22%, var(--c2) 38%, color-mix(in srgb, var(--c) 70%, transparent) 55%, transparent 72%)
  box-shadow: 0 0 14px 5px color-mix(in srgb, var(--c) 60%, transparent), 0 0 30px 10px color-mix(in srgb, var(--c) 25%, transparent)

.lsn-arc-echo
  position: absolute
  left: 0
  top: 0
  opacity: 0
  pointer-events: none
  will-change: transform, opacity
.lsn-arc-echo-glow
  position: absolute
  inset: -18%
  border-radius: 50%
  background: radial-gradient(closest-side, color-mix(in srgb, var(--c) 55%, transparent), transparent)
  opacity: 0.55
.lsn-arc-echo-body
  position: absolute
  inset: 0
  opacity: 0.4
  filter: brightness(1.3) saturate(1.15)
.lsn-arc-echo.is-demo
  z-index: 2
  .lsn-arc-echo-body
    opacity: 0.95
    filter: brightness(1.08) saturate(1.1) drop-shadow(0 0 4px #fff4d6)
  .lsn-arc-echo-glow
    opacity: 0.8
// The lifted unit's shadow, on the "ground" below it.
.lsn-arc-echo-shadow
  position: absolute
  left: 14%
  right: 14%
  bottom: -12%
  height: 16%
  border-radius: 50%
  background: radial-gradient(closest-side, rgba(0, 0, 0, 0.5), transparent)
.lsn-arc--demo
  opacity: 0.62
.lsn-arc-press
  position: absolute
  opacity: 0
  pointer-events: none
  border-radius: 50%
  border: 3px solid #fff4d6
  box-shadow: 0 0 10px 3px color-mix(in srgb, var(--c) 70%, transparent)
  will-change: transform, opacity
.lsn-arc-burst
  position: absolute
  opacity: 0
  pointer-events: none
  z-index: 1
  will-change: transform, opacity
  i
    position: absolute
    left: 50%
    top: 50%
    width: 9%
    height: 46%
    margin-left: -4.5%
    transform-origin: 50% 0
    rotate: var(--r)
    border-radius: 999px
    background: linear-gradient(180deg, #fff 0%, color-mix(in srgb, var(--c) 70%, #fff4d6) 40%, transparent 100%)
    mix-blend-mode: screen
.lsn-arc-echo-img
  width: 100%
  height: 100%
  object-fit: contain
.lsn-arc-echo-orb
  position: absolute
  inset: 22%
  border-radius: 50%
  background: radial-gradient(circle at 35% 30%, #fff, var(--c) 55%, transparent 75%)

.lsn-arc-land
  position: absolute
  border-radius: 50%
  opacity: 0
  pointer-events: none
  border: 2.5px solid var(--c)
  box-shadow: 0 0 12px 3px color-mix(in srgb, var(--c) 70%, transparent), inset 0 0 10px 2px color-mix(in srgb, var(--c) 45%, transparent)
  will-change: transform, opacity
.lsn-arc-hand
  position: absolute
  left: 0
  top: 0
  opacity: 0
  pointer-events: none
  z-index: 3
  transform-origin: 44% 12%
  filter: drop-shadow(0 3px 2px rgba(0, 0, 0, 0.55))
  will-change: transform, opacity
  svg
    width: 100%
    height: 100%
    display: block
.lsn-arc-fuse
  position: absolute
  opacity: 0
  pointer-events: none
  border-radius: 50%
  background: radial-gradient(closest-side, #fff 0%, color-mix(in srgb, var(--c) 80%, white) 35%, transparent 72%)
  mix-blend-mode: screen
  will-change: transform, opacity
.lsn-arc-result
  position: absolute
  opacity: 0
  pointer-events: none
  z-index: 2
  will-change: transform, opacity
.lsn-arc-result-glow
  position: absolute
  inset: -14%
  border-radius: 50%
  background: radial-gradient(closest-side, color-mix(in srgb, var(--c) 60%, transparent), transparent)
.lsn-arc-result-body
  position: absolute
  inset: 0
  opacity: 0.78
  filter: brightness(1.25) saturate(1.1) drop-shadow(0 0 6px #fff4d6)
</style>
