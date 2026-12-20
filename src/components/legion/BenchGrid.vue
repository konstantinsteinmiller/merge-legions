<script setup lang="ts">
/**
 * The bench — a 2×4 merge grid (GDD §11). Presentational: every gesture is
 * read by the scene's pointer pipeline (`useLegionDrag`) through the anchors
 * each slot carries (plan §3.3):
 *
 *   data-drop="bench-i"        always           (drop target)
 *   data-drag-src="bench-i"    when occupied    (draggable)
 *   data-lesson="bench-i"      always           (lesson anchor)
 *   data-reveal-key="bench-i"  on the unit      (TierRevealFx 'el' target)
 *
 * Feedback drawn here: twins you own pulse softly in sync (`mergeTargets`,
 * phase-locked with the arena's), harder while you carry one of them; valid
 * targets light up by intent while a unit is carried or tap-selected; the
 * selected unit lifts and glows; a carried unit leaves a faint echo; units
 * pop in when they land (`landedKeys`) and hide while still in flight
 * (`incomingKeys`); a freshly discovered form plays MIW's reveal float.
 *
 * `cols` only re-flows the same 8 slots (the compact landscape console stands
 * the bench as 2 wide × 4 tall); slot keys and order never change.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import useLegionRun from '@/use/useLegionRun'
import { benchCapFor } from '@/game/legion/run'
import UnitToken from '@/components/legion/UnitToken.vue'
import { artSrc } from '@/use/useArtOverrides'
import { BENCH_COLS, BENCH_SIZE } from '@/game/legion/constants'
import { dragActive, dragFrom, hoverDrop, hoverIntent } from '@/use/useLegionDragState'
import { dragTargets, ghost, selectedKey } from '@/use/useLegionDrag'
import { incomingKeys, landedKeys, twinPulseDelay } from '@/use/useLegionFx'
import { activeReveal, revealAnimationDelay } from '@/use/useTierReveal'
import { runeKitSrc } from '@/use/useRuneKit'

const props = withDefaults(defineProps<{
  /** Grid columns (default the bench's 4; 2 in the compact landscape console). */
  cols?: number
}>(), { cols: BENCH_COLS })

const legion = useLegionRun()

// Rune Forge's bench slot: the bronze-clawed sapphire "Gem Cradle" (owner's
// pick, 2026-12-15), dark in the middle so the unit reads on top; the plain
// recessed socket, the older crystal cell, then CSS, are fallbacks.
const socketArt = runeKitSrc('bench-slot') ?? runeKitSrc('socket')
const slotFrameStyle = computed<Record<string, string>>(() => {
  const art = socketArt ?? artSrc('slot-frame')
  const style: Record<string, string> = {}
  // Sized to the BORDER box and not repeated: the frame keeps its (transparent)
  // 2 px border, and a repeating padding-box background showed a sliver of the
  // slot's top rim under its bottom edge and vice versa (a stray bar per row).
  if (art) Object.assign(style, { backgroundImage: `url(${art})`, backgroundSize: '100% 100%', backgroundOrigin: 'border-box', backgroundRepeat: 'no-repeat', borderColor: 'transparent' })
  return style
})

const inShop = computed(() => legion.phase.value === 'shop')

// The bench grows with the run (owner 2026-12-20): 4 slots for rounds 1-3, 6 on
// round 4, all 8 from round 5. A locked slot is dim, padlocked and no drop target;
// the slots that open pop in once.
const cap = computed(() => benchCapFor(legion.round.value))
const padlockArt = computed(() => artSrc('icon-padlock'))
const freshKeys = ref<Set<string>>(new Set())
let freshTimer: ReturnType<typeof setTimeout> | null = null
watch(cap, (n, o) => {
  if (o === undefined || n <= o) return
  const keys = new Set<string>()
  for (let i = o; i < n; i++) keys.add(`bench-${i}`)
  freshKeys.value = keys
  if (freshTimer) clearTimeout(freshTimer)
  freshTimer = setTimeout(() => { freshKeys.value = new Set() }, 1600)
})
onBeforeUnmount(() => { if (freshTimer) clearTimeout(freshTimer) })

interface SlotView {
  key: string
  unit: { uid: number; family: import('@/game/legion/types').FamilyId; rank: number } | null
  incoming: boolean
  landed: number | undefined
  twin: boolean
  hotTwin: boolean
  intent: string | null
  hovered: boolean
  carried: boolean
  selected: boolean
  revealed: boolean
  locked: boolean
  fresh: boolean
}

const slots = computed<SlotView[]>(() => {
  const bench = legion.bench.value
  const targets = dragTargets.value
  const twins = legion.mergeTargets.value
  const carrying = dragActive.value
  const reveal = activeReveal.value
  const open = cap.value
  const fresh = freshKeys.value
  const out: SlotView[] = []
  for (let i = 0; i < BENCH_SIZE; i++) {
    const key = `bench-${i}`
    const u = bench[i] ?? null
    const intent = carrying ? (targets.get(key) ?? null) : null
    out.push({
      key,
      unit: u ? { uid: u.uid, family: u.family, rank: u.rank } : null,
      incoming: incomingKeys.value.has(key),
      landed: landedKeys.value[key],
      twin: !!u && inShop.value && twins.has(key) && !carrying,
      hotTwin: !!u && intent === 'merge',
      intent,
      hovered: hoverDrop.value === key,
      carried: ghost.value?.key === key,
      selected: selectedKey.value === key,
      revealed: !!reveal && reveal.target.kind === 'el' && reveal.target.key === key,
      locked: !u && i >= open,
      fresh: fresh.has(key)
    })
  }
  return out
})

/** Shared-epoch phase for every twin glow (re-evaluated when the set changes). */
const pulseDelay = computed(() => {
  void legion.mergeTargets.value
  void dragActive.value
  return twinPulseDelay()
})

const hoverDenied = computed(() => hoverIntent.value === 'invalid')
const isSource = (key: string): boolean => dragFrom.value === key
</script>

<template lang="pug">
  div.bench-grid(
    :class="{ 'is-battle': !inShop }"
    :style="{ '--cols': props.cols }"
  )
    div.bench-slot(
      v-for="(s, i) in slots"
      :key="s.key"
      :data-drop="s.locked ? undefined : s.key"
      :data-drag-src="s.unit ? s.key : undefined"
      :data-lesson="s.key"
      :class="[\
        s.intent ? 'is-target is-target--' + s.intent : '',\
        { 'is-hover': s.hovered && !!s.intent, 'is-hover-deny': s.hovered && hoverDenied, 'is-source': isSource(s.key), 'is-occupied': !!s.unit, 'is-locked': s.locked, 'is-fresh': s.fresh }\
      ]"
    )
      div.slot-frame(:style="slotFrameStyle")
      img.slot-lock(v-if="s.locked && padlockArt" :src="padlockArt" alt="" draggable="false")
      div.slot-light
      //- Twin glow — behind the unit, phase-locked to the shared epoch.
      div.twin-glow(
        v-if="s.twin || s.hotTwin"
        :class="{ 'twin-glow--hot': s.hotTwin }"
        :style="{ animationDelay: pulseDelay }"
      )
      div.unit-holder(
        v-if="s.unit && !s.incoming"
        :key="s.unit.uid"
        :data-reveal-key="s.key"
        :class="{\
          'is-carried': s.carried,\
          'is-selected': s.selected,\
          'is-landed': s.landed !== undefined,\
          'is-twin': s.twin,\
          'unit-revealed': s.revealed && !s.carried\
        }"
        :style="s.revealed ? { animationDelay: revealAnimationDelay(activeReveal) } : (s.twin ? { animationDelay: pulseDelay } : undefined)"
      )
        UnitToken(:family="s.unit.family" :rank="s.unit.rank" :still="s.carried || !inShop")
      //- Selection ring on top of the lifted unit.
      div.select-ring(v-if="s.selected")
</template>

<style scoped lang="sass">
.bench-grid
  display: grid
  grid-template-columns: repeat(var(--cols), minmax(0, 1fr))
  gap: var(--bench-gap, 6px)
  width: 100%
  height: 100%
  transition: filter 0.4s ease, opacity 0.4s ease
  &.is-battle
    filter: saturate(0.75) brightness(0.9)

.bench-slot
  position: relative
  aspect-ratio: 1 / 1
  min-width: 0
  touch-action: none

.slot-frame
  position: absolute
  inset: 0
  border-radius: 18%
  border: 2px dashed rgba(255, 255, 255, 0.14)
  background: radial-gradient(circle at 50% 35%, rgba(90, 120, 190, 0.2), rgba(10, 16, 32, 0.45))
  box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.45)
  transition: filter 0.15s ease
.is-occupied .slot-frame
  filter: brightness(1.08)

// ── Locked slots (the bench grows on rounds 4 and 5) ──
.is-locked .slot-frame
  filter: grayscale(0.85) brightness(0.45)
  opacity: 0.55
.slot-lock
  position: absolute
  left: 50%
  top: 50%
  width: 34%
  height: auto
  transform: translate(-50%, -50%)
  opacity: 0.75
  pointer-events: none
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.8))
  -webkit-user-drag: none
.is-fresh .slot-frame
  animation: slot-open 1.2s cubic-bezier(0.34, 1.56, 0.64, 1)
@keyframes slot-open
  0%
    transform: scale(0.6)
    filter: brightness(2.2)
  45%
    transform: scale(1.1)
    filter: brightness(1.5)
  100%
    transform: scale(1)
    filter: brightness(1)

// ── Target lighting (while carrying / selecting) ──
.slot-light
  position: absolute
  inset: 2%
  border-radius: 18%
  opacity: 0
  pointer-events: none
  transition: opacity 0.14s ease, box-shadow 0.14s ease
.is-target .slot-light
  opacity: 1
.is-target--place .slot-light, .is-target--move .slot-light, .is-target--buy .slot-light
  box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.55), inset 0 0 14px rgba(160, 210, 255, 0.35)
.is-target--swap .slot-light
  box-shadow: inset 0 0 0 2px rgba(120, 190, 255, 0.7), inset 0 0 14px rgba(80, 150, 255, 0.35)
.is-target--merge .slot-light, .is-target--pact .slot-light
  box-shadow: inset 0 0 0 2.5px #ffe23a, inset 0 0 18px rgba(255, 210, 60, 0.55)
.is-target--pact .slot-light
  box-shadow: inset 0 0 0 2.5px #c38bff, inset 0 0 18px rgba(170, 90, 255, 0.55)
.is-hover .slot-light
  opacity: 1
  box-shadow: inset 0 0 0 3px #fff, inset 0 0 22px rgba(255, 255, 255, 0.55)
.is-hover.is-target--merge .slot-light
  box-shadow: inset 0 0 0 3px #fff4a8, inset 0 0 26px rgba(255, 214, 60, 0.9), 0 0 16px rgba(255, 210, 60, 0.7)
.is-hover-deny .slot-light
  opacity: 1
  box-shadow: inset 0 0 0 2px rgba(255, 90, 90, 0.8), inset 0 0 16px rgba(255, 60, 60, 0.35)
.is-hover .slot-frame
  filter: brightness(1.35)

// ── Twin glow: two identical units breathe together ──
// A halo AROUND the token (its opaque ring would hide a centred glow).
.twin-glow
  position: absolute
  inset: -4% -4% -8% -4%
  border-radius: 50%
  pointer-events: none
  background: radial-gradient(circle, rgba(255, 226, 110, 0) 40%, rgba(255, 222, 100, 0.85) 50%, rgba(255, 190, 40, 0.38) 58%, rgba(255, 170, 0, 0) 70%)
  animation: twin-pulse 1.4s ease-in-out infinite
  will-change: opacity, transform
.twin-glow--hot
  background: radial-gradient(circle, rgba(255, 240, 160, 0.35) 30%, rgba(255, 244, 170, 1) 48%, rgba(255, 200, 40, 0.6) 58%, rgba(255, 170, 0, 0) 72%)
  animation-duration: 0.7s
// …and a soft sync shimmer across the twins themselves (declared before the
// landing / reveal animations so those win on the same element).
// The twin brightens (a filter the compositor can animate) while a pre-drawn
// gold rim pulses its opacity; animating a drop-shadow here re-blurred both
// tokens on the main thread every frame (PERF-LEDGER "idle-shop").
.is-twin
  animation: twin-lift 1.4s ease-in-out infinite
// The rim hugs the token's ring disc (UnitToken .ut-ring: 16% 9% 2% 9%, plus
// its 3.5px outline) — the silhouette the drop-shadow used to follow.
.is-twin:not(.is-landed, .unit-revealed)::before
  content: ''
  position: absolute
  inset: calc(16% - 3.5px) calc(9% - 3.5px) calc(2% - 3.5px)
  border-radius: 50%
  // (drop-shadow 6px ≙ box-shadow 12px)
  box-shadow: 0 0 12px rgba(255, 214, 90, 0.8)
  opacity: 0
  pointer-events: none
  animation: twin-rim 1.4s ease-in-out infinite
  animation-delay: inherit
// Weak devices (useQuality `fxCalm`, 2026-12-15): twins stop growing and
// shrinking — a still halo and rim keep the merge cue, nothing loops.
:global(html.fx-calm .twin-glow)
  animation: none
  opacity: 0.8
  transform: none
:global(html.fx-calm .is-twin:not(.is-landed, .unit-revealed))
  animation: none
:global(html.fx-calm .is-twin:not(.is-landed, .unit-revealed)::before)
  animation: none
  opacity: 0.8
:global(html.fx-calm .select-ring)
  animation: none
@keyframes twin-lift
  0%, 100%
    filter: brightness(1)
  50%
    filter: brightness(1.18)
@keyframes twin-rim
  0%, 100%
    opacity: 0
  50%
    opacity: 1
@keyframes twin-pulse
  0%, 100%
    opacity: 0.35
    transform: scale(0.9)
  50%
    opacity: 1
    transform: scale(1.04)

// ── The unit ──
.unit-holder
  position: absolute
  inset: 6%
  // The token's ring sits above its rank pips, so a centred token puts the
  // ring ~6.5 % of the slot low: lift it so the ring centres in the slot art
  // (the standalone `translate` composes with the transforms below).
  translate: 0 -7.5%
  transition: opacity 0.12s ease, transform 0.18s cubic-bezier(0.3, 1.4, 0.5, 1)
  will-change: transform
.is-carried
  opacity: 0.22
  filter: grayscale(0.4)
.is-selected
  transform: translateY(-9%) scale(1.08)
  z-index: 2
  filter: drop-shadow(0 8px 6px rgba(0, 0, 0, 0.45)) brightness(1.12)
.select-ring
  position: absolute
  inset: 1%
  border-radius: 18%
  pointer-events: none
  box-shadow: 0 0 0 2.5px #fff, 0 0 16px 3px rgba(255, 238, 150, 0.85)
  animation: select-breathe 0.9s ease-in-out infinite alternate
@keyframes select-breathe
  from
    opacity: 0.65
  to
    opacity: 1

.is-landed
  animation: unit-land 0.42s cubic-bezier(0.34, 1.56, 0.64, 1)
@keyframes unit-land
  0%
    transform: scale(0.5) translateY(-12%)
    filter: brightness(1.8)
  55%
    transform: scale(1.14) translateY(0)
    filter: brightness(1.25)
  100%
    transform: scale(1)
    filter: brightness(1)

// MIW's new-tier float (MergeGrid `.unit-revealed`), on the 5 s reveal clock.
.unit-revealed
  z-index: 3
  animation: unit-revealed 5s ease-in-out both
@keyframes unit-revealed
  0%
    transform: scale(0.82)
    filter: brightness(1)
  7%
    transform: scale(1.34) translateY(-6%)
    filter: brightness(2.1) drop-shadow(0 0 12px rgba(255, 244, 190, 1))
  11%
    transform: scale(0.96) translateY(0)
  15%
    transform: scale(1.08) translateY(-3%)
    filter: brightness(1.35) drop-shadow(0 0 9px rgba(255, 220, 110, 0.95))
  30%
    transform: scale(1.04) translateY(-6%)
  45%
    transform: scale(1.06) translateY(-1%)
    filter: brightness(1.1) drop-shadow(0 0 4px rgba(255, 220, 110, 0.6))
  60%
    transform: scale(1.04) translateY(-6%)
    filter: brightness(1.3) drop-shadow(0 0 9px rgba(255, 220, 110, 0.95))
  75%
    transform: scale(1.05) translateY(-1%)
    filter: brightness(1.1) drop-shadow(0 0 4px rgba(255, 220, 110, 0.6))
  90%
    transform: scale(1.02) translateY(-4%)
    filter: brightness(1.2) drop-shadow(0 0 7px rgba(255, 220, 110, 0.8))
  100%
    transform: scale(1) translateY(0)
    filter: brightness(1)

@media (prefers-reduced-motion: reduce)
  .twin-glow, .twin-glow--hot
    animation: none
    opacity: 0.8
  .is-twin, .is-twin:not(.is-landed, .unit-revealed)::before
    animation: none
  .select-ring
    animation: none
  .is-landed
    animation: none
  .unit-revealed
    animation-name: unit-revealed-still
  @keyframes unit-revealed-still
    0%, 100%
      filter: none
    10%, 90%
      filter: brightness(1.3) drop-shadow(0 0 8px rgba(255, 220, 110, 0.9))
</style>
