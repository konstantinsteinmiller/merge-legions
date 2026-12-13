<script setup lang="ts">
/**
 * A trait at work in battle (the payoff beat): the family's effect glyph pops
 * over the unit it just happened to — the burning enemy, the slowed one, our
 * shielded front — and a thread of the family's light draws itself FROM the
 * trait chip in the arena's top corner TO that glyph, a spark running along
 * it: chip → effect. ≈2.4 s, once per family.
 *
 * Units move mid-fight, so this piece follows its two anchors itself every
 * animation frame (the layer's boxes re-measure only every 400 ms). It writes
 * transforms and one path `d` per frame — nothing else.
 */
import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { FamilyId } from '@/game/legion/types'
import { FAMILIES } from '@/game/legion/families'
import { findAnchor } from '@/use/lessons/anchors'
import { onLessonFrame, frozenLessonTime } from '@/use/lessons/frameLoop'
import TraitEffectGlyph from '@/components/legion/TraitEffectGlyph.vue'

const props = defineProps<{
  family: FamilyId
  /** Anchor of the unit (`entity-<id>`). */
  target: string
  /** Anchor of the trait chip (`trait-chip-<family>`). */
  chip: string
  view: { w: number; h: number }
  epoch: number
  reduced?: boolean
}>()

const color = computed(() => FAMILIES[props.family]?.color ?? '#ffd23a')

const glyphEl = ref<HTMLElement | null>(null)
const pathEl = ref<SVGPathElement | null>(null)
const sparkEl = ref<SVGCircleElement | null>(null)
const size = ref(56)

let targetEl: Element | null = null
let chipEl: Element | null = null
let last = { gx: -1, gy: -1, cx: -1, cy: -1 }
let chipBox: DOMRect | null = null
let chipAt = 0
const DRAW_START = 280
const DRAW_MS = 520

const resolve = (): void => {
  if (!targetEl || !targetEl.isConnected) targetEl = findAnchor(props.target)
  if (!chipEl || !chipEl.isConnected) chipEl = findAnchor(props.chip)
}

const frame = (now: number): void => {
  resolve()
  const glyph = glyphEl.value
  const path = pathEl.value
  if (!glyph || !path || !chipEl) return
  if (!targetEl) {
    if (last.gx < 0) return
    targetEl = glyph // gone from the DOM: keep the last position (zero box below)
  }
  const t = frozenLessonTime() ?? now - props.epoch
  // The unit: the glyph floats just above its head (a unit that fell mid-beat
  // leaves no box — the glyph holds where it last stood).
  const body = targetEl.querySelector('.au-body') ?? targetEl
  const tr = body.getBoundingClientRect()
  // The chip sits still in the arena's corner: re-measure it twice a second, not
  // every frame (each read forces a layout of the whole battle — measured as the
  // biggest single cost of a battle frame while this beat plays).
  if (!chipBox || now - chipAt > 500) { chipBox = chipEl.getBoundingClientRect(); chipAt = now }
  const cr = chipBox
  const s = size.value
  const alive = tr.width >= 2 && tr.height >= 2
  const gx = alive ? tr.left + tr.width / 2 : last.gx
  const gy = alive ? Math.max(s * 0.55 + 6, tr.top + tr.height * 0.12 - s * 0.35) : last.gy
  if (gx < 0) return
  const cx = cr.left + cr.width / 2
  const cy = cr.top + cr.height / 2
  if (Math.abs(gx - last.gx) > 0.3 || Math.abs(gy - last.gy) > 0.3) glyph.style.transform = `translate3d(${gx}px, ${gy}px, 0)`
  if (Math.abs(gx - last.gx) > 0.3 || Math.abs(gy - last.gy) > 0.3 || Math.abs(cx - last.cx) > 0.3 || Math.abs(cy - last.cy) > 0.3) {
    // A soft bow from the chip down to the glyph (bulging toward the arena centre).
    const mx = (cx + gx) / 2 + (gy - cy) * 0.18
    const my = (cy + gy) / 2 - Math.abs(gx - cx) * 0.12
    path.setAttribute('d', `M${cx.toFixed(1)} ${cy.toFixed(1)}Q${mx.toFixed(1)} ${my.toFixed(1)} ${gx.toFixed(1)} ${(gy - s * 0.3).toFixed(1)}`)
    last = { gx, gy, cx, cy }
  }
  // The thread draws chip → glyph, then a spark keeps running along it.
  const k = Math.max(0, Math.min(1, (t - DRAW_START) / DRAW_MS))
  path.style.strokeDashoffset = String(1 - k)
  const spark = sparkEl.value
  if (spark && !props.reduced) {
    const phase = t < DRAW_START ? 0 : ((t - DRAW_START) % 900) / 900
    const total = path.getTotalLength()
    if (total > 0) {
      const p = path.getPointAtLength(total * (t < DRAW_START + DRAW_MS ? k : phase))
      spark.setAttribute('cx', p.x.toFixed(1))
      spark.setAttribute('cy', p.y.toFixed(1))
    }
  }
}

let off: (() => void) | null = null
onMounted(() => {
  size.value = Math.max(52, Math.min(92, Math.min(props.view.w, props.view.h) * 0.145))
  resolve()
  frame(typeof performance !== 'undefined' ? performance.now() : Date.now())
  off = onLessonFrame(frame)
})
onUnmounted(() => off?.())
</script>

<template lang="pug">
  div.ltf(:class="{ 'ltf--reduced': reduced }" :style="{ '--c': color, '--s': size + 'px' }" aria-hidden="true")
    svg.ltf-thread(:width="view.w" :height="view.h" :viewBox="`0 0 ${view.w} ${view.h}`")
      path.ltf-haze(ref="pathEl" pathLength="1")
      circle.ltf-spark(ref="sparkEl" r="4")
    div.ltf-at(ref="glyphEl")
      div.ltf-pop
        div.ltf-glow
        div.ltf-glyph
          TraitEffectGlyph(:family="family")
</template>

<style scoped lang="sass">
.ltf
  position: absolute
  inset: 0
  pointer-events: none
  animation: ltf-life 2.6s linear both

.ltf-thread
  position: absolute
  inset: 0
  overflow: visible
.ltf-haze
  fill: none
  stroke: color-mix(in srgb, var(--c) 70%, #fff 30%)
  stroke-width: 3
  stroke-linecap: round
  stroke-dasharray: 1 1
  stroke-dashoffset: 1
  filter: drop-shadow(0 0 4px var(--c))
.ltf-spark
  fill: #fff
  filter: drop-shadow(0 0 5px var(--c))

.ltf-at
  position: absolute
  left: 0
  top: 0
  width: 0
  height: 0
  will-change: transform

.ltf-pop
  position: absolute
  left: calc(var(--s) * -0.5)
  top: calc(var(--s) * -0.5)
  width: var(--s)
  height: var(--s)
  animation: ltf-pop 0.5s cubic-bezier(0.3, 1.6, 0.5, 1) both, ltf-beat 1.1s ease-in-out 0.5s infinite

.ltf-glow
  position: absolute
  inset: -30%
  border-radius: 50%
  background: radial-gradient(circle, rgba(255, 255, 255, 0.85) 0%, color-mix(in srgb, var(--c) 55%, transparent) 38%, transparent 70%)

.ltf-glyph
  position: absolute
  inset: 8%
  filter: drop-shadow(0 0 5px rgba(255, 255, 255, 0.85))

@keyframes ltf-life
  0%, 88%
    opacity: 1
  100%
    opacity: 0
@keyframes ltf-pop
  0%
    scale: 0.2
    opacity: 0
  60%
    scale: 1.2
    opacity: 1
  100%
    scale: 1
@keyframes ltf-beat
  0%, 100%
    scale: 1
  50%
    scale: 1.08

.ltf--reduced
  .ltf-pop
    animation: none
  .ltf-spark
    display: none
</style>
