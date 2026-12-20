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
import { findAnchor } from '@/use/lessons/anchors'
import { artSrc } from '@/use/useArtOverrides'
import { runeKitSrc } from '@/use/useRuneKit'
/** kit 21: the painted rank-up plate and chevron (the CSS plate / inline SVG stay the fallback). */
const plateArt = runeKitSrc('evo-plate')
const chevronArt = runeKitSrc('rankup-chevron')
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
// A buy onto a free pad (playtest 0.6.0): the hand sets the unit down, no fusion.
const place = computed(() => demo.value && !!props.spec.demo?.place)
// A ghost stands on the target the whole hint (place demos always).
const hold = computed(() => (place.value || !!props.spec.hold) && props.spec.echo?.kind === 'unit' && !props.spec.once)
// The merge demo (owner 2026-12-17) runs its own, longer beat sheet, ms:
//      0–520  the hand flies in over the source and PRESSES (a ripple);
//    520–2000 it carries the ghost (a card turns into its unit over the last third);
//   2000–2300 the ghost sinks into its twin — both quiver;
//   2300      FUSION: flash + starburst, the next tier pops out;
//   2650–3050 two rows of the old diamonds slide together under it…
//   3050      …fuse, and the NEW diamond stamps in, huge, with a gold ring + rays;
//   3100–3900 a gold chevron rises beside the row: ranked UP;
//   until 5200 hold — then fade and begin again.
const DEMO = { press: 300, carry: 520, arrive: 2000, fuse: 2300, pips: 2650, stamp: 3050, fadeStart: 5200, fadeEnd: 5600, period: 5800 }
const PERIOD = computed(() => (demo.value ? DEMO.period : (props.spec.once ? 2600 : soft.value ? 4200 : 3400)))
const T = computed(() => {
  if (demo.value) {
    return { drawEnd: 700, echoStart: DEMO.carry, echoEnd: DEMO.arrive, landStart: DEMO.fuse, landEnd: DEMO.fuse + 520, fadeStart: DEMO.fadeStart, fadeEnd: DEMO.fadeEnd }
  }
  const k = soft.value ? 1.2 : 1
  return {
    drawEnd: 900 * k,
    echoStart: 450 * k,
    echoEnd: 1950 * k,
    // A fly-in lands the moment the spark arrives; a suggestion lands with the echo.
    landStart: props.spec.once ? 840 : 1880 * k,
    landEnd: props.spec.once ? 1500 : 2450 * k,
    fadeStart: props.spec.once ? 1900 : 3000 * k,
    fadeEnd: props.spec.once ? 2500 : 3380 * k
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
const standSize = computed(() => Math.max(34, Math.min(130, Math.min(props.to.w, props.to.h) * 0.95)))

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
const cardEl = ref<HTMLElement | null>(null)
const oldL = ref<HTMLElement | null>(null)
const oldR = ref<HTMLElement | null>(null)
const newRow = ref<HTMLElement | null>(null)
const newPip = ref<HTMLElement | null>(null)
const pipRing = ref<HTMLElement | null>(null)
const pipRays = ref<HTMLElement | null>(null)
const chevron = ref<HTMLElement | null>(null)
const stand = ref<HTMLElement | null>(null)

// ── The ghost CARD: a live copy of the shop card, stripped of its anchors ──
const cardGhostOn = ref(false)
const cardHost = ref<HTMLElement | null>(null)
const mountCardGhost = (): void => {
  cardGhostOn.value = false
  const host = cardHost.value
  if (!host) return
  host.replaceChildren()
  if (!props.spec.demo?.card) return
  const src = findAnchor(props.spec.from)
  if (!src) return
  const copy = src.cloneNode(true) as HTMLElement
  for (const el of [copy, ...Array.from(copy.querySelectorAll<HTMLElement>('*'))]) {
    for (const at of Array.from(el.attributes)) if (at.name.startsWith('data-lesson') || at.name === 'id') el.removeAttribute(at.name)
  }
  copy.style.position = 'absolute'
  copy.style.inset = '0'
  copy.style.width = '100%'
  copy.style.height = '100%'
  copy.style.margin = '0'
  copy.style.transform = 'none'
  copy.style.scale = 'none'
  copy.style.translate = 'none'
  copy.style.rotate = 'none'
  copy.style.animation = 'none'
  copy.setAttribute('aria-hidden', 'true')
  host.appendChild(copy)
  cardGhostOn.value = true
}

// ── The rank-up row: sizes from the landing unit ──
const pipInfo = computed(() => props.spec.demo?.pips ?? null)
const pipsRow = computed(() => {
  const pi = pipInfo.value
  if (!pi || !demo.value) return null
  const from = Math.max(1, Math.min(7, pi.from))
  const size = Math.round(Math.max(13, Math.min(24, landSize.value * 0.17)))
  const step = size * 1.5
  return {
    from,
    size,
    step,
    // each old row starts this far off centre, then they slide together
    gap: (from * step) / 2 + size * 1.6,
    x: dst.value.x,
    y: dst.value.y + resultSize.value * 0.34,
    newW: (from + 1) * step
  }
})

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

  if (demo.value) {
    demoFrame(t, fade)
  } else if (echo.value) {
    // Echo: lifts, glides centre → centre, settles.
    const e = unit01((t - k.echoStart) / (k.echoEnd - k.echoStart))
    const s = easeInOutCubic(e)
    const p = pointAt(a.full, a.table, s)
    const held = hold.value && e >= 1
    const vis = held ? fade : e <= 0 || e >= 1 ? 0 : Math.min(1, e / 0.14, hold.value ? 1 : (1 - e) / 0.16)
    const lift = Math.sin(Math.PI * e)
    const sc = 0.86 + 0.2 * lift
    const half = echoSize.value / 2
    echo.value.style.transform = `translate3d(${p.x - half}px, ${p.y - half - 6 * lift}px, 0) scale(${sc})`
    echo.value.style.opacity = String(vis)
  }

  // The ghost standing on the target, faint until the carried one lands there.
  if (stand.value) {
    const arrived = demo.value ? t >= DEMO.arrive : t >= k.echoEnd
    stand.value.style.opacity = String(arrived ? 0 : 0.42 * fade)
  }

  // Landing ring (the demo lands its own).
  if (land.value && !demo.value) {
    const l = unit01((t - k.landStart) / (k.landEnd - k.landStart))
    const on = l > 0 && l < 1 ? 1 - easeOutCubic(l) : 0
    land.value.style.transform = `translate(-50%, -50%) scale(${0.55 + 0.75 * easeOutCubic(l)})`
    land.value.style.opacity = String(on * 0.95)
    if (props.spec.once && l > 0 && !landedFired) { landedFired = true; emit('landed') }
  }
}

/** One shot of a 0→1 window that starts at `at` and lasts `ms` (0 before, 1 after). */
const win = (t: number, at: number, ms: number): number => unit01((t - at) / ms)
const pulse = (v: number): number => (v > 0 && v < 1 ? 1 - easeOutCubic(v) : 0)
const backOut = (v: number): number => { const c = 1.9; return 1 + (c + 1) * Math.pow(v - 1, 3) + c * Math.pow(v - 1, 2) }

/** The merge demo (owner 2026-12-17) — see the DEMO beat sheet at the top. */
const demoFrame = (t: number, fade: number): void => {
  const a = arc.value
  const D = DEMO
  const carry = win(t, D.carry, D.arrive - D.carry)
  const sCarry = easeInOutCubic(carry)
  const p = t < D.carry ? pointAt(a.full, a.table, 0) : pointAt(a.full, a.table, sCarry)
  const lift = Math.sin(Math.PI * carry)
  const placing = place.value
  // a placed unit does not sink into anything: it settles and stays
  const sink = placing ? 0 : win(t, D.arrive, D.fuse - D.arrive)
  const quiver = !placing && t >= D.arrive && t < D.fuse ? Math.sin(t * 0.11) * 2.6 * (0.4 + sink) : 0
  // A shop card is carried as a ghost of the CARD, turning into its unit over the last third.
  const morph = cardGhostOn.value ? easeInOutSine(unit01((carry - 0.6) / 0.34)) : 1

  // The ghost card: lifts off the shop with a tilt, shrinks toward the unit's size.
  if (cardEl.value) {
    const on = t >= D.press && t < D.arrive + 60
    const grab = win(t, D.press, 220)
    const fb = props.from
    const sc = (1 + 0.06 * grab) * (1 - (1 - echoSize.value / Math.max(fb.w, fb.h)) * easeInOutCubic(unit01(carry / 0.9)))
    const tilt = -9 * lift
    cardEl.value.style.transform = `translate3d(${p.x - fb.w / 2}px, ${p.y - fb.h / 2 - 10 * lift}px, 0) rotate(${tilt}deg) scale(${sc})`
    cardEl.value.style.opacity = String(on ? Math.min(0.94 * grab, 1 - morph) * fade : 0)
  }
  // The unit ghost: carried (a unit) or born out of the card, then sinks into its twin.
  if (echo.value) {
    const half = echoSize.value / 2
    const carried = cardGhostOn.value ? morph : win(t, D.press, 200)
    const vis = t < D.press ? 0 : placing ? (t < D.arrive ? carried : 1) : t < D.fuse ? carried * (1 - 0.55 * sink) : 0
    // set down with a little bounce, then stands at the size of a unit on that pad
    const settle = placing && t >= D.arrive ? 1 + 0.12 * pulse(win(t, D.arrive, 360)) : 1
    const sc = placing && t >= D.arrive ? (standSize.value / echoSize.value) * settle : (0.92 + 0.16 * lift) * (1 - 0.35 * sink)
    echo.value.style.transform = `translate3d(${p.x - half + quiver}px, ${p.y - half - 8 * lift + 6 * sink}px, 0) scale(${sc})`
    echo.value.style.opacity = String(vis * fade)
  }
  // The hand: in over the source, PRESSES, rides with the ghost, lets go on the twin, lifts away.
  if (hand.value) {
    const inA = win(t, D.press - 300, 220)
    const outA = 1 - win(t, D.arrive + 140, 260)
    const press = t < D.carry ? win(t, D.press - 120, 180) : 1 - win(t, D.arrive, 160)
    const hs = handSize.value
    // the fingertip (10.5, 3 of 24) sits on the carried thing's centre
    const x = p.x - hs * (10.5 / 24) + hs * 0.08
    const y = p.y - hs * (3 / 24) - 8 * lift + hs * 0.06 + (1 - outA) * -16
    hand.value.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${1 - 0.14 * press})`
    hand.value.style.opacity = String(Math.min(inA, outA) * fade)
  }
  if (pressRing.value) {
    const r = win(t, D.press - 60, 520)
    pressRing.value.style.transform = `translate(-50%, -50%) scale(${0.5 + 0.9 * easeOutCubic(r)})`
    pressRing.value.style.opacity = String(pulse(r) * fade)
  }
  if (placing) {
    if (land.value) {
      const l = win(t, D.arrive, 520)
      land.value.style.transform = `translate(-50%, -50%) scale(${0.55 + 0.75 * easeOutCubic(l)})`
      land.value.style.opacity = String(pulse(l) * 0.95 * fade)
    }
    for (const el of [fuse.value, burst.value]) if (el) el.style.opacity = '0'
    return
  }
  // FUSION: the flash and the starburst…
  if (fuse.value) {
    const f = win(t, D.fuse, 380)
    fuse.value.style.transform = `translate(-50%, -50%) scale(${0.4 + 1.3 * easeOutCubic(f)})`
    fuse.value.style.opacity = String(pulse(f))
  }
  if (burst.value) {
    const b = win(t, D.fuse, 640)
    burst.value.style.transform = `translate(-50%, -50%) scale(${0.45 + 1.25 * easeOutCubic(b)}) rotate(${28 * b}deg)`
    burst.value.style.opacity = String(b > 0 && b < 1 ? 1 - easeInOutSine(b) : 0)
  }
  // …the next tier pops out of it, and bumps again when its new diamond stamps in.
  if (resultEl.value) {
    const r = win(t, D.fuse + 100, 420)
    const pop = r <= 0 ? 0 : r < 0.6 ? 0.35 + 0.9 * easeOutCubic(r / 0.6) : 1.25 - 0.25 * easeOutCubic((r - 0.6) / 0.4)
    const bump = 0.12 * pulse(win(t, D.stamp, 420))
    resultEl.value.style.transform = `translate(-50%, -78%) scale(${pop + bump})`
    resultEl.value.style.opacity = String(r > 0 ? fade : 0)
  }
  // THE RANK-UP: two rows of the old diamonds slide together and fuse…
  const pr = pipsRow.value
  if (pr) {
    const come = win(t, D.pips, D.stamp - D.pips)
    const oldOn = t >= D.pips && t < D.stamp ? Math.min(1, come / 0.25) : 0
    const meet = Math.pow(come, 2.2)
    if (oldL.value) {
      oldL.value.style.transform = `translate(calc(-50% - ${pr.gap * (1 - meet)}px), -50%)`
      oldL.value.style.opacity = String(oldOn * fade)
    }
    if (oldR.value) {
      oldR.value.style.transform = `translate(calc(-50% + ${pr.gap * (1 - meet)}px), -50%)`
      oldR.value.style.opacity = String(oldOn * fade)
    }
    // …and the new row stands, its NEW diamond stamping in huge, then settling.
    const st = win(t, D.stamp, 420)
    if (newRow.value) {
      newRow.value.style.opacity = String(t >= D.stamp ? fade : 0)
      newRow.value.style.transform = `translate(-50%, -50%) scale(${1 + 0.18 * pulse(win(t, D.stamp, 300))})`
    }
    if (newPip.value) {
      const sc = t < D.stamp ? 0 : 2.8 - 1.8 * backOut(st)
      newPip.value.style.transform = `scale(${sc})`
      newPip.value.style.filter = `brightness(${1 + 1.4 * pulse(win(t, D.stamp, 500))})`
    }
    if (pipRing.value) {
      const r = win(t, D.stamp + 40, 640)
      pipRing.value.style.transform = `translate(-50%, -50%) scale(${0.4 + 2.4 * easeOutCubic(r)})`
      pipRing.value.style.opacity = String(pulse(r) * fade)
    }
    if (pipRays.value) {
      const r = win(t, D.stamp, 560)
      pipRays.value.style.transform = `translate(-50%, -50%) scale(${0.5 + 1.3 * easeOutCubic(r)}) rotate(${-20 * r}deg)`
      pipRays.value.style.opacity = String(r > 0 && r < 1 ? 1 - easeInOutSine(r) : 0)
    }
    // A gold chevron rises beside the row: ranked UP — and keeps nudging upward.
    if (chevron.value) {
      const c = win(t, D.stamp + 60, 420)
      const bob = t > D.stamp + 480 ? Math.sin((t - D.stamp - 480) / 170) * 3 : 0
      chevron.value.style.transform = `translate(-50%, ${-50 - 60 * easeOutCubic(c)}%) translateY(${-Math.abs(bob)}px) scale(${0.6 + 0.4 * backOut(c)})`
      chevron.value.style.opacity = String(c > 0 ? Math.min(1, c * 2) * fade : 0)
    }
  }
  if (land.value) {
    const l = win(t, D.arrive, 520)
    land.value.style.transform = `translate(-50%, -50%) scale(${0.55 + 0.75 * easeOutCubic(l)})`
    land.value.style.opacity = String(pulse(l) * 0.95 * fade)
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
  for (const el of [cardEl.value, oldL.value, oldR.value, newRow.value, pipRing.value, pipRays.value, chevron.value]) if (el) el.style.opacity = '0'
  // reduced motion: the ghost simply stands on the target
  if (stand.value) stand.value.style.opacity = '0.6'
  if (trail.value) trail.value.style.opacity = '0'
  if (trail2.value) trail2.value.style.opacity = '0'
}

const start = (): void => {
  stop?.()
  stop = null
  if (props.reduced) { applyStatic(); return }
  stop = onLessonFrame(frame)
}

onMounted(() => { mountCardGhost(); start() })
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

  //- The ghost that stands on the target the whole hint (playtest 0.6.0).
  div.lsn-arc-stand(
    v-if="hold && spec.echo && spec.echo.kind === 'unit'" ref="stand"
    :style="{ left: dst.x + 'px', top: dst.y + 'px', width: standSize + 'px', height: standSize + 'px', '--c': spec.color }"
  )
    div.lsn-arc-echo-glow
    div.lsn-arc-stand-body
      IngredientUnit(:tier="spec.echo.tier" bare still)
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
    //- The rank-up: two old rows fuse into one more diamond (the emphasis of the whole demo).
    template(v-if="pipsRow && pipInfo")
      div.lsn-arc-pips(
        :class="{ 'has-plate': !!plateArt }"
        :style="{ left: pipsRow.x + 'px', top: pipsRow.y + 'px', '--fc': pipInfo.color, '--fcd': pipInfo.deep, '--ps': pipsRow.size + 'px', '--step': pipsRow.step + 'px' }"
      )
        div.lsn-arc-pip-row.is-old(ref="oldL")
          span.lsn-arc-pip(v-for="n in pipsRow.from" :key="'l' + n")
        div.lsn-arc-pip-row.is-old(ref="oldR")
          span.lsn-arc-pip(v-for="n in pipsRow.from" :key="'r' + n")
        div.lsn-arc-pip-row.is-new(ref="newRow")
          span.lsn-arc-pip(v-for="n in pipsRow.from" :key="'n' + n")
          span.lsn-arc-pip-slot
            span.lsn-arc-pip-rays(ref="pipRays")
              i(v-for="n in 8" :key="n" :style="{ '--r': `${n * 45}deg` }")
            span.lsn-arc-pip-ring(ref="pipRing")
            span.lsn-arc-pip.is-fresh(ref="newPip")
        div.lsn-arc-chevron(ref="chevron" :style="{ left: pipsRow.newW / 2 + pipsRow.size * 1.4 + 'px' }")
          img.lsn-arc-chevron__art(v-if="chevronArt" :src="chevronArt" alt="" draggable="false")
          svg(v-else viewBox="0 0 24 28")
            path(d="M3 14 L12 5 L21 14 M3 24 L12 15 L21 24" fill="none" stroke="#3a1d05" stroke-width="7" stroke-linecap="round" stroke-linejoin="round")
            path(d="M3 14 L12 5 L21 14 M3 24 L12 15 L21 24" fill="none" stroke="#ffd25a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round")
            path(d="M5 12.5 L12 5.6 L19 12.5" fill="none" stroke="#fff8d8" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round")
    //- The ghost of the shop CARD (a live copy), carried until it turns into its unit.
    div.lsn-arc-card(ref="cardEl" :style="{ width: from.w + 'px', height: from.h + 'px', '--c': spec.color }")
      div.lsn-arc-card-host(ref="cardHost")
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

.lsn-arc-stand
  position: absolute
  transform: translate(-50%, -50%)
  opacity: 0
  pointer-events: none
  .lsn-arc-echo-glow
    opacity: 0.7
.lsn-arc-stand-body
  position: absolute
  inset: 0
  filter: brightness(1.25) saturate(1.1) drop-shadow(0 0 5px #fff4d6)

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

// ── The ghost card ──
.lsn-arc-card
  position: absolute
  left: 0
  top: 0
  opacity: 0
  pointer-events: none
  z-index: 2
  transform-origin: 50% 50%
  will-change: transform, opacity
  filter: drop-shadow(0 10px 10px rgba(0, 0, 0, 0.55)) drop-shadow(0 0 10px color-mix(in srgb, var(--c) 70%, transparent)) brightness(1.08)
.lsn-arc-card-host
  position: absolute
  inset: 0
  container-type: size

// ── The rank-up row ── (the same painted gem as the units' own pips, much bigger)
.lsn-arc-pips
  position: absolute
  width: 0
  height: 0
  pointer-events: none
  z-index: 4
.lsn-arc-pip-row
  position: absolute
  left: 0
  top: 0
  display: flex
  align-items: center
  gap: calc(var(--step) - var(--ps))
  padding: calc(var(--ps) * 0.32) calc(var(--ps) * 0.5)
  opacity: 0
  will-change: transform, opacity
.lsn-arc-pip-row
  border-radius: 999px
  background: linear-gradient(180deg, rgba(18, 26, 40, 0.9), rgba(10, 14, 24, 0.9))
  box-shadow: 0 0 0 1.5px #8a6a3a, 0 0 0 2.5px rgba(0, 0, 0, 0.6)
.lsn-arc-pip-row.is-new
  box-shadow: 0 0 0 2px #e0b25a, 0 0 0 3px rgba(0, 0, 0, 0.7), 0 0 18px 4px color-mix(in srgb, var(--fc) 45%, transparent)
// kit 21: the painted plate (a 3-slice pill: round caps half its height wide)
.has-plate .lsn-arc-pip-row
  border-style: solid
  border-color: transparent
  // the caps take the old side padding's place, so the row keeps its measured width
  border-width: 0 calc(var(--ps) * 0.5)
  border-image: var(--rk-evo-plate) 0 17% fill / 0 calc(var(--ps) * 0.5) stretch
  background: none
  box-shadow: none
  padding-inline: 0
.has-plate .lsn-arc-pip-row.is-new
  filter: drop-shadow(0 0 7px color-mix(in srgb, var(--fc) 60%, transparent)) drop-shadow(0 0 2px #ffd25a)
.lsn-arc-pip
  display: block
  flex: none
  width: calc(var(--ps) * var(--rk-rank-gem-w, 1) * 0.72)
  height: calc(var(--ps) * var(--rk-rank-gem-h, 1) * 0.72)
  rotate: var(--rk-rank-gem-rot, 45deg)
  background: var(--rk-rank-gem-top, linear-gradient(transparent, transparent)), linear-gradient(var(--fc), var(--fc)), var(--rk-rank-gem-img, linear-gradient(135deg, #fff 0%, var(--fc) 40%, var(--fcd) 100%))
  background-size: 100% 100%
  background-blend-mode: normal, color, normal
  background-origin: border-box
  -webkit-mask: var(--rk-rank-gem-mask, none)
  mask: var(--rk-rank-gem-mask, none)
  border: 1px solid rgba(0, 0, 0, 0.75)
  filter: drop-shadow(0 0 4px color-mix(in srgb, var(--fc) 80%, transparent))
.lsn-arc-pip-slot
  position: relative
  display: grid
  place-items: center
  flex: none
.lsn-arc-pip.is-fresh
  will-change: transform, filter
  filter: drop-shadow(0 0 6px #ffe7a0) drop-shadow(0 0 12px var(--fc))
.lsn-arc-pip-ring
  position: absolute
  left: 50%
  top: 50%
  width: calc(var(--ps) * 1.4)
  height: calc(var(--ps) * 1.4)
  border-radius: 50%
  border: 3px solid #ffe08a
  box-shadow: 0 0 12px 3px color-mix(in srgb, var(--fc) 70%, transparent)
  opacity: 0
.lsn-arc-pip-rays
  position: absolute
  left: 50%
  top: 50%
  width: calc(var(--ps) * 4.2)
  height: calc(var(--ps) * 4.2)
  opacity: 0
  i
    position: absolute
    left: 50%
    top: 50%
    width: 10%
    height: 48%
    margin-left: -5%
    transform-origin: 50% 0
    rotate: var(--r)
    border-radius: 999px
    background: linear-gradient(180deg, #fff 0%, #ffe08a 35%, transparent 100%)
    mix-blend-mode: screen
.lsn-arc-chevron
  position: absolute
  top: 0
  width: calc(var(--ps) * 1.7)
  height: calc(var(--ps) * 2)
  opacity: 0
  filter: drop-shadow(0 0 6px rgba(255, 196, 64, 0.9))
  will-change: transform, opacity
  svg, .lsn-arc-chevron__art
    display: block
    width: 100%
    height: 100%
  .lsn-arc-chevron__art
    object-fit: contain
</style>
