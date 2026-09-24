<script setup lang="ts">
/**
 * "A merge adds a diamond" — played on the merged unit's own rank-pip row:
 *
 *   0.00–0.20  two ghost rows of the OLD rank's diamonds (the two units that
 *              just merged) fade in left and right of the row;
 *   0.20–0.70  they slide together and meet in the middle;
 *   0.70       a white flash; the NEW diamond (hidden until now) stamps into
 *              the row — big, then settles — with a sparkle, and the whole
 *              row flashes in the family colour;
 *   0.70–1.30  the unit itself swells and settles, and a family-colour ring
 *              pulses out from it: this one is stronger now.
 *
 * Geometry is read once from the real pip row (`[data-rank-pips]` inside the
 * anchor) — the ghosts are drawn in the diamonds' exact silhouette and size.
 */
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { findAnchor } from '@/use/lessons/anchors'
import { emitSparkle } from '@/use/usePrismParticles'

const props = defineProps<{
  anchor: string
  rank: number
  color: string
  deep: string
  reduced?: boolean
}>()

interface Geo { row: { x: number; y: number; w: number; h: number }; pips: { x: number; y: number; w: number; h: number }[]; unit: { x: number; y: number; w: number; h: number } }
const geo = ref<Geo | null>(null)

let hidden: HTMLElement | null = null
let timers: number[] = []

const rectOf = (el: Element): Geo['row'] => {
  const r = el.getBoundingClientRect()
  return { x: r.left, y: r.top, w: r.width, h: r.height }
}

onMounted(() => {
  const unitEl = findAnchor(props.anchor)
  const rowEl = unitEl?.querySelector('[data-rank-pips]') ?? null
  if (!unitEl || !rowEl) return
  const pips = Array.from(rowEl.children).map(rectOf)
  if (!pips.length) return
  geo.value = { row: rectOf(rowEl), pips, unit: rectOf(unitEl) }
  // Hide the new diamond until it stamps in (restored on unmount, always).
  const newest = rowEl.children[rowEl.children.length - 1] as HTMLElement | undefined
  if (newest && !props.reduced) {
    hidden = newest
    newest.style.visibility = 'hidden'
    timers.push(window.setTimeout(() => { if (hidden) hidden.style.visibility = '' }, 700))
  }
  timers.push(window.setTimeout(() => {
    const g = geo.value
    if (!g) return
    const last = g.pips[g.pips.length - 1]!
    emitSparkle(last.x + last.w / 2, last.y + last.h / 2, props.color, props.reduced ? 3 : 10)
    emitSparkle(last.x + last.w / 2, last.y + last.h / 2, '#fff7b0', props.reduced ? 2 : 6)
    // The unit swells and settles (WAAPI, composited on top of its own transform).
    const holder = unitEl.querySelector<HTMLElement>('.unit-token, .au') ?? (unitEl as HTMLElement)
    if (!props.reduced && typeof holder.animate === 'function') {
      holder.animate(
        [{ scale: '1' }, { scale: '1.14', offset: 0.35 }, { scale: '0.97', offset: 0.7 }, { scale: '1' }],
        { duration: 600, easing: 'cubic-bezier(0.3, 1.4, 0.5, 1)', composite: 'add' }
      )
    }
  }, 700))
})
onUnmounted(() => {
  for (const t of timers) window.clearTimeout(t)
  timers = []
  if (hidden) hidden.style.visibility = ''
  hidden = null
})

/** The old rank's diamonds, relative to the row's left edge (the first r-1 pips). */
const ghost = computed(() => {
  const g = geo.value
  if (!g) return []
  const n = Math.max(1, Math.min(g.pips.length - 1, props.rank - 1))
  return g.pips.slice(0, n).map((p) => ({ x: p.x - g.row.x, y: p.y - g.row.y, w: p.w, h: p.h }))
})
const ghostW = computed(() => {
  const list = ghost.value
  if (!list.length) return 0
  const lastP = list[list.length - 1]!
  return lastP.x + lastP.w - list[0]!.x
})
const rowStyle = computed(() => {
  const g = geo.value
  if (!g) return {}
  return {
    left: `${g.row.x}px`,
    top: `${g.row.y}px`,
    width: `${g.row.w}px`,
    height: `${g.row.h}px`,
    '--c': props.color,
    '--d': props.deep,
    // Each ghost row starts a row-width (and a little) out to its side.
    '--off': `${Math.max(ghostW.value, 12) + g.row.w * 0.5 + 10}px`
  }
})
const stamp = computed(() => {
  const g = geo.value
  if (!g) return null
  const p = g.pips[g.pips.length - 1]!
  return { left: `${p.x - g.row.x}px`, top: `${p.y - g.row.y}px`, width: `${p.w}px`, height: `${p.h}px` }
})
const ringStyle = computed(() => {
  const g = geo.value
  if (!g) return {}
  const s = Math.max(g.unit.w, g.unit.h)
  return { left: `${g.unit.x + g.unit.w / 2 - s / 2}px`, top: `${g.unit.y + g.unit.h / 2 - s / 2}px`, width: `${s}px`, height: `${s}px`, '--c': props.color }
})
/** The ghosts gather at the row's centre: each ghost row is centred on it. */
const ghostCenterShift = computed(() => {
  const g = geo.value
  if (!g || !ghost.value.length) return '0px'
  const first = ghost.value[0]!
  return `${g.row.w / 2 - (first.x + ghostW.value / 2)}px`
})
</script>

<template lang="pug">
  template(v-if="geo")
    div.lru-ring(:style="ringStyle" :class="{ 'is-reduced': reduced }")
    div.lru(:style="rowStyle" :class="{ 'is-reduced': reduced }" aria-hidden="true")
      div.lru-ghosts.lru-ghosts--l(:style="{ '--shift': ghostCenterShift }")
        svg.lru-d(v-for="(p, i) in ghost" :key="'l' + i" :style="{ left: p.x + 'px', top: p.y + 'px', width: p.w + 'px', height: p.h + 'px' }" viewBox="0 0 10 10")
          polygon(points="5,0 10,5 5,10 0,5")
      div.lru-ghosts.lru-ghosts--r(:style="{ '--shift': ghostCenterShift }")
        svg.lru-d(v-for="(p, i) in ghost" :key="'r' + i" :style="{ left: p.x + 'px', top: p.y + 'px', width: p.w + 'px', height: p.h + 'px' }" viewBox="0 0 10 10")
          polygon(points="5,0 10,5 5,10 0,5")
      div.lru-flash
      div.lru-rowglow
      svg.lru-stamp(v-if="stamp" :style="stamp" viewBox="0 0 10 10")
        defs
          linearGradient(:id="'lru-g-' + anchor" x1="0" y1="0" x2="1" y2="1")
            stop(offset="0%" stop-color="#ffffff")
            stop(offset="45%" :stop-color="color")
            stop(offset="100%" :stop-color="deep")
        polygon(points="5,0.4 9.6,5 5,9.6 0.4,5" :fill="`url(#lru-g-${anchor})`" stroke="#0a0f1e" stroke-width="0.9")
</template>

<style scoped lang="sass">
.lru
  position: absolute
  pointer-events: none
  overflow: visible

.lru-ghosts
  position: absolute
  inset: 0
  opacity: 0
.lru-ghosts--l
  animation: lru-in-l 0.72s cubic-bezier(0.55, 0, 0.9, 0.5) both
.lru-ghosts--r
  animation: lru-in-r 0.72s cubic-bezier(0.55, 0, 0.9, 0.5) both

.lru-d
  position: absolute
  overflow: visible
  polygon
    fill: color-mix(in srgb, var(--c) 70%, #fff 30%)
    stroke: #0a0f1e
    stroke-width: 1
  filter: drop-shadow(0 0 3px var(--c))

// Both rows start out at their side and meet in the row's middle.
@keyframes lru-in-l
  0%
    opacity: 0
    translate: calc(var(--off) * -1) 0
  25%
    opacity: 0.95
    translate: calc(var(--off) * -1) 0
  100%
    opacity: 0.95
    translate: var(--shift) 0
@keyframes lru-in-r
  0%
    opacity: 0
    translate: var(--off) 0
  25%
    opacity: 0.95
    translate: var(--off) 0
  100%
    opacity: 0.95
    translate: var(--shift) 0

// The meeting: a white flash, the ghosts gone.
.lru-flash
  position: absolute
  left: 50%
  top: 50%
  width: calc(100% + 26px)
  aspect-ratio: 1
  translate: -50% -50%
  border-radius: 50%
  background: radial-gradient(circle, #fff 0%, color-mix(in srgb, var(--c) 60%, #fff) 30%, transparent 68%)
  opacity: 0
  animation: lru-flash 0.5s ease-out 0.68s both
@keyframes lru-flash
  0%
    opacity: 0
    scale: 0.3
  25%
    opacity: 1
  100%
    opacity: 0
    scale: 1.3

// The whole row lights up in the family colour.
.lru-rowglow
  position: absolute
  inset: -3px -5px
  border-radius: 999px
  box-shadow: 0 0 0 1.5px #fff, 0 0 10px 3px var(--c)
  opacity: 0
  animation: lru-rowglow 0.9s ease-out 0.72s both
@keyframes lru-rowglow
  0%
    opacity: 0
  20%
    opacity: 1
  100%
    opacity: 0

// The new diamond stamps in: big, then home.
.lru-stamp
  position: absolute
  overflow: visible
  opacity: 0
  filter: drop-shadow(0 0 4px var(--c))
  animation: lru-stamp 0.5s cubic-bezier(0.3, 1.5, 0.5, 1) 0.7s both
@keyframes lru-stamp
  0%
    opacity: 0
    scale: 2.6
  30%
    opacity: 1
  100%
    opacity: 0
    scale: 1

// The unit's power ring.
.lru-ring
  position: absolute
  border-radius: 50%
  pointer-events: none
  box-shadow: 0 0 0 3px var(--c), 0 0 14px 4px color-mix(in srgb, var(--c) 60%, transparent)
  opacity: 0
  animation: lru-ring 0.7s ease-out 0.75s both
@keyframes lru-ring
  0%
    opacity: 0.95
    scale: 0.7
  100%
    opacity: 0
    scale: 1.45

.is-reduced .lru-ghosts, .is-reduced .lru-stamp, .is-reduced.lru-ring
  display: none
</style>
