<script setup lang="ts">
/**
 * The scene's juice layer — mounted once by LegionScene, teleported to <body>
 * above everything but modals' own overlays. It renders:
 *
 *   • the DRAG GHOST (positioned by `useLegionDrag` directly, held
 *     under the spot the finger grabbed), tinted by the live intent;
 *   • FLIGHTS (`flyToken`): a bought unit arcing from its card to its slot, a
 *     tap-moved unit hopping across, a relic flying to the strip, sparks;
 *   • the INFO TIP bubble (long-press a card / tap a chip or relic).
 *
 * …and it turns the run's bus events into feel, whatever started them (drag,
 * tap, a lesson): buy · merge (squish, confetti, pitch-climbing pop, shake on
 * high ranks, the full new-form reveal via `announceNewTier`) · move / place
 * (hop + dust ring) · sell (coins to the purse) · relic buy · Soul Pact.
 * `currentAction()` says whether an event came from a drop (the unit is
 * already where it lands) or a tap (it needs to travel there).
 */
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import useLegionRun from '@/use/useLegionRun'
import useSounds from '@/use/useSound'
import useScreenshake from '@/use/useScreenshake'
import UnitToken from '@/components/legion/UnitToken.vue'
import RelicIcon from '@/components/legion/RelicIcon.vue'
import UnitStatGrid from '@/components/legion/UnitStatGrid.vue'
import IconCoin from '@/components/icons/IconCoin.vue'
import { onLegionEvent } from '@/game/legion/events'
import { FAMILIES, portraitTier } from '@/game/legion/families'
import { hoverIntent } from '@/use/useLegionDragState'
import { ghost, setGhostEl, currentAction } from '@/use/useLegionDrag'
import { locKey } from '@/use/legionDragIntent'
import {
  flights, runFlight, flyToken, tip, hideTip, markLanded, incomingKeys,
  unitElFor, slotElFor, srcElFor, elRect, centerOf, squish, popIn, liftCard, reducedMotion,
  type Flight, type RectLike
} from '@/use/useLegionFx'
import { emitConfetti, emitSparkle, emitSplash } from '@/use/usePrismParticles'
import { announceNewTier, claimRevealSound } from '@/use/useTierReveal'
import { placeTipElement } from '@/use/tipPlacement'
import { spawnCoinExplosion } from '@/use/useCoinExplosion'
import { haptic } from '@/use/useHaptics'
import { mergePitch } from '@/use/legionSfxPitch'
import type { UnitLoc, UnitRef } from '@/game/legion/types'


const legion = useLegionRun()
const { playSound } = useSounds()
const { triggerShake } = useScreenshake()

// ─── Ghost ──────────────────────────────────────────────────────────────────
const ghostOuter = ref<HTMLElement | null>(null)
const ghostInner = ref<HTMLElement | null>(null)
watch(ghost, async (g) => {
  if (!g) { setGhostEl(null, null); return }
  await nextTick()
  setGhostEl(ghostOuter.value, ghostInner.value)
}, { flush: 'post' })

// ─── Flights ────────────────────────────────────────────────────────────────
const started = new WeakSet<Element>()
const onFlightEl = (el: unknown, f: Flight): void => {
  if (!(el instanceof HTMLElement) || started.has(el)) return
  started.add(el)
  runFlight(el, f)
}
const flightStyle = (f: Flight): Record<string, string> => ({
  left: `${f.to.left}px`,
  top: `${f.to.top}px`,
  width: `${f.to.width}px`,
  height: `${f.to.height}px`,
  '--fc': f.color ?? '#ffe27a'
})

/** Keys with a flight still landing → the promise that resolves on arrival. */
const landing = new Map<string, Promise<void>>()
const afterLanding = (key: string): Promise<void> => landing.get(key) ?? Promise.resolve()

/** The rect a unit occupies in its holder (the slot, slightly inset). */
const holderRect = (key: string): RectLike | null => {
  const r = elRect(slotElFor(key)) ?? elRect(unitElFor(key))
  if (!r) return null
  const inset = r.width * 0.06
  return { left: r.left + inset, top: r.top + inset, width: r.width - inset * 2, height: r.height - inset * 2 }
}

const fly = (key: string, o: Parameters<typeof flyToken>[0]): Promise<void> => {
  const p = flyToken({ ...o, hideKey: key })
  landing.set(key, p)
  void p.then(() => { if (landing.get(key) === p) landing.delete(key) })
  return p
}

const isLine = (key: string): boolean => key.startsWith('line-')

// ─── Buying feels like something (onboarding report §3) ─────────────────────
/** The price leaves the purse: one coin per gold piece arcs from the HUD's gold
 *  chip into the card, staggered, so a buy reads as "I paid for this". */
const spendCoins = (to: RectLike | null, n: number): void => {
  if (!to || n <= 0 || reducedMotion()) return
  const chip = document.querySelector<HTMLElement>('[data-legion-gold]')
  const icon = chip?.querySelector<HTMLElement>('svg, img') ?? chip
  const a = elRect(icon)
  if (!a) return
  const size = Math.max(14, Math.min(26, a.height * 0.9))
  const box = (c: { x: number; y: number }): RectLike => ({ left: c.x - size / 2, top: c.y - size / 2, width: size, height: size })
  const from = box(centerOf(a))
  const dst = centerOf(to)
  for (let i = 0; i < Math.min(n, 5); i++) {
    const jitter = (i - (n - 1) / 2) * size * 0.35
    void flyToken({ kind: 'coin', from, to: box({ x: dst.x + jitter, y: dst.y }), duration: 360, delay: i * 70, spin: 300, arc: 50 })
  }
}

/** A bought unit lands with weight: a squish, a ring of dust in its colour and a
 *  pinch of confetti — the moment the purchase becomes part of the legion. */
const buyImpact = (key: string, color: string): void => {
  if (reducedMotion()) return
  void nextTick(() => {
    const el = unitElFor(key)
    if (!isLine(key)) squish(el, 1.16)
    const r = elRect(el) ?? elRect(slotElFor(key))
    if (!r) return
    const c = centerOf(r)
    emitSplash(c.x, r.top + r.height * 0.8, color)
    emitConfetti(c.x, c.y, 6, 0.7)
  })
}

/** A unit arrived at `key` by a drop or a flight: pop / hop + sparkle. */
const arrive = (key: string, color: string, opts: { dust?: boolean; quiet?: boolean } = {}): void => {
  void nextTick(() => {
    const el = unitElFor(key)
    // The arena animates its own line landings (LineView `fx-land`); the bench
    // pops its unit in through `landedKeys`.
    if (!isLine(key)) {
      if (!incomingKeys.value.has(key)) markLanded(key)
      else popIn(el)
    }
    const r = elRect(el) ?? elRect(slotElFor(key))
    if (!r) return
    const c = centerOf(r)
    if (opts.dust && !reducedMotion()) {
      emitSplash(c.x, r.top + r.height * 0.85, '#d9c9a3')
      emitSparkle(c.x, r.top + r.height * 0.85, '#f5e6c0', 6)
    } else {
      emitSparkle(c.x, c.y, color, reducedMotion() ? 3 : 7)
    }
    if (!opts.quiet) playSound(opts.dust ? 'deploy-land' : 'unit-spawn', 0.03)
  })
}

// ─── Merge ──────────────────────────────────────────────────────────────────
const mergeJuice = (key: string, result: UnitRef, discovered: boolean): void => {
  void nextTick(() => {
    const el = unitElFor(key)
    const rank = result.rank
    // Line merges squish in the arena (LineView `fx-merge`).
    if (!isLine(key)) squish(el, Math.min(1.4, 0.9 + rank * 0.08))
    haptic('merge')
    if (discovered) {
      announceNewTier(portraitTier(result.family, result.rank), { kind: 'el', key })
      // The reveal sting REPLACES the pop; its bloom brings the confetti.
      if (claimRevealSound({ kind: 'el', key })) {
        playSound('new-tier-reveal', 0.07)
        return
      }
    }
    // A line merge celebrates on the unit itself (ArenaUnit's rank-up: the old diamonds fall
    // away, painted stars and a few firework streaks): no paper confetti on top (owner 2026-12-16).
    const r = isLine(key) ? null : elRect(el) ?? elRect(slotElFor(key))
    if (r) {
      const c = centerOf(r)
      emitConfetti(c.x, c.y, 10 + Math.min(rank * 2, 14), 0.9 + rank * 0.06)
      emitSparkle(c.x, c.y, FAMILIES[result.family].color, reducedMotion() ? 3 : 8)
    }
    // The pop climbs the D-major pentatonic with the rank (in key with the music).
    playSound('merge-pop', 0.05, mergePitch(rank))
    if (rank >= 6) triggerShake('strong')
    else if (rank >= 4) triggerShake('small')
  })
}

/** The unit whose flight carries it from `from` to `to` (tap-driven moves). */
const flyBetween = (from: string, to: string, unit: UnitRef | null | undefined, ms = 280): Promise<void> => {
  const a = holderRect(from)
  const b = holderRect(to)
  if (!a || !b || !unit) return Promise.resolve()
  return fly(to, { kind: 'unit', unit, from: a, to: b, duration: reducedMotion() ? 120 : ms, arc: 26 + Math.abs(a.top - b.top) * 0.12 })
}

// ─── Bus ────────────────────────────────────────────────────────────────────
/** One move/place juice per action (a run may emit both for one gesture). */
let movedFor: object | null = null

const onMoveLike = (from: UnitLoc, to: UnitLoc, swapped: boolean, place: boolean): void => {
  const action = currentAction()
  if (action && movedFor === action) return
  movedFor = action
  const fromKey = locKey(from)
  const toKey = locKey(to)
  const unit = action?.unit ?? null
  const other = action?.other ?? null
  const color = unit ? FAMILIES[unit.family].color : '#fff7b0'
  if (action?.origin === 'tap') {
    void flyBetween(fromKey, toKey, unit).then(() => arrive(toKey, color, { dust: place }))
  } else {
    arrive(toKey, color, { dust: place })
  }
  // A swap: the displaced unit was never in a hand — it always travels.
  if (swapped && other) void flyBetween(toKey, fromKey, other, 300).then(() => arrive(fromKey, FAMILIES[other.family].color, { quiet: true, dust: isLine(fromKey) }))
  playSound('unit-move', 0.025, place ? 0.95 : 1.1)
  haptic(place ? 'place' : 'tick')
}

const off = onLegionEvent((e) => {
  switch (e.type) {
    case 'buy': {
      const action = currentAction()
      const toKey = locKey(e.to)
      const cardEl = srcElFor(`shop-${e.offerIndex}`)
      const portrait = cardEl?.querySelector<HTMLElement>('[data-ghost-size]') ?? cardEl
      const from = elRect(portrait)
      liftCard(cardEl)
      playSound('ui-buy', 0.04)
      haptic('buy')
      const color = FAMILIES[e.unit.family].color
      const dust = isLine(toKey)
      const cost = legion.offers.value[e.offerIndex]?.cost ?? 0
      // Bought straight into a twin: the merge event that follows owns the moment.
      if (action?.intent === 'merge') return
      if (action?.origin === 'drag') {
        // A drop is already at its slot: the coins pay into the landing spot.
        spendCoins(holderRect(toKey), cost)
        arrive(toKey, color, { dust })
        buyImpact(toKey, color)
        return
      }
      spendCoins(from, cost)
      const to = holderRect(toKey)
      if (!from || !to) { arrive(toKey, color, { dust }); buyImpact(toKey, color); return }
      void fly(toKey, { kind: 'unit', unit: e.unit, from, to, duration: 480 }).then(() => { arrive(toKey, color, { dust }); buyImpact(toKey, color) })
      return
    }
    case 'merge': {
      const action = currentAction()
      const key = locKey(e.at)
      const partner = action?.unit ?? null
      // A tap-driven merge of an owned unit travels to its twin first.
      if (action?.origin === 'tap' && /^(bench|line)-/.test(action.from)) {
        void flyBetween(action.from, key, partner, 240).then(() => mergeJuice(key, e.result, e.discovered))
        movedFor = action
        return
      }
      void afterLanding(key).then(() => mergeJuice(key, e.result, e.discovered))
      if (action) movedFor = action
      return
    }
    case 'move':
      // The run emits `move` and then `place` for a bench → line move: one juice.
      onMoveLike(e.from, e.to, e.swapped, e.from.zone === 'bench' && e.to.zone === 'line')
      return
    case 'place': {
      const action = currentAction()
      // Buys handle their own landing; moves were handled on `move`.
      if (action && (action.from.startsWith('shop-') || movedFor === action)) return
      arrive(locKey(e.to), FAMILIES[e.unit.family].color, { dust: true })
      return
    }
    case 'sell': {
      const action = currentAction()
      const src = action ? srcElFor(action.from) : null
      const target = document.querySelector<HTMLElement>('[data-legion-gold]')
      const sellZone = document.querySelector<HTMLElement>('[data-drop="sell"]')
      const sourceEl = action?.origin === 'drag' && sellZone ? sellZone : src
      if (sourceEl && target) spawnCoinExplosion({ sourceEl, targetEl: target, count: 3 + e.gold * 2, burstRadius: 70, sound: 'ui-sell', volume: 0.04 })
      else playSound('ui-sell', 0.04)
      haptic('sell')
      return
    }
    case 'relicBuy': {
      const action = currentAction()
      const cardEl = action ? srcElFor(action.from) : null
      const portrait = cardEl?.querySelector<HTMLElement>('[data-ghost-size]') ?? cardEl
      const from = elRect(portrait)
      const socket = Array.from(document.querySelectorAll<HTMLElement>('[data-relic-slot]')).find((el) => !el.classList.contains('is-filled'))
      const to = elRect(socket)
      liftCard(cardEl)
      playSound('relic-buy', 0.045)
      haptic('buy')
      if (from && to && action?.origin !== 'drag') void flyToken({ kind: 'relic', relic: e.relic, from, to, duration: 520 })
      return
    }
    case 'soulPact': {
      const action = currentAction()
      playSound('skill-soul-pact', 0.05)
      haptic('merge')
      void nextTick(() => {
        const targetKey = action?.to ?? null
        const keys: string[] = []
        legion.bench.value.forEach((u, i) => { if (u && u.family === e.copied.family && u.rank === e.copied.rank) keys.push(`bench-${i}`) })
        legion.line.value.forEach((u, i) => { if (u && u.family === e.copied.family && u.rank === e.copied.rank) keys.push(`line-${i}`) })
        for (const k of keys) {
          const el = unitElFor(k)
          const r = elRect(el)
          if (!r) continue
          const c = centerOf(r)
          emitSparkle(c.x, c.y, '#c38bff', k === targetKey ? 12 : 16)
          if (k !== targetKey) popIn(el)
          else squish(el)
        }
      })
      return
    }
    case 'featureRevealed':
      // A control earns its place (reroll, sell, the meta buttons…): its
      // `.reveal-pop` entrance gets a sound.
      playSound('feature-reveal', 0.04)
      return
  }
})

// ─── Tip: placed inside the safe viewport, any tap elsewhere closes it ──────
// The bubble renders hidden, is measured, then placed (`placeTipElement`:
// 8 px inside the safe viewport, flipped when its preferred side has no room,
// the arrow kept on the anchor) — all in the post-flush before the paint, so
// it never shows a frame hanging off the screen edge.
const tipEl = ref<HTMLElement | null>(null)
const tipSide = ref<'above' | 'below'>('above')
const tipPlaced = ref(false)
const placeTip = (): void => {
  const t = tip.value
  const el = tipEl.value
  if (!t || !el) return
  tipSide.value = placeTipElement(el, t.anchor, t.prefer, { maxWidth: 260 })
  tipPlaced.value = true
}
watch(() => tip.value?.id, async (id) => {
  tipPlaced.value = false
  if (id === undefined) return
  await nextTick()
  placeTip()
}, { flush: 'post' })
// The anchor moved: even a pinned tip would point at nothing.
const onViewportChange = (): void => { if (tip.value) hideTip({ force: true }) }
// A touch closes a tip the player opened; one the game opened (pinned: a new
// skill, a first synergy) keeps its 7 s.
const onAnyDown = (): void => { if (tip.value) hideTip() }
// Shop → battle → recap re-lays the screen out: no tip survives a phase change.
watch(() => legion.phase.value, () => { if (tip.value) hideTip({ force: true }) })
onMounted(() => {
  window.addEventListener('pointerdown', onAnyDown, true)
  window.addEventListener('resize', onViewportChange)
  window.visualViewport?.addEventListener('resize', onViewportChange)
})
onBeforeUnmount(() => {
  off()
  window.removeEventListener('pointerdown', onAnyDown, true)
  window.removeEventListener('resize', onViewportChange)
  window.visualViewport?.removeEventListener('resize', onViewportChange)
  setGhostEl(null, null)
})
</script>

<template lang="pug">
  Teleport(to="body")
    div.legion-fx
      //- Flights
      div.lg-flight(
        v-for="f in flights"
        :key="f.id"
        :ref="(el) => onFlightEl(el, f)"
        :class="'lg-flight--' + f.kind"
        :style="flightStyle(f)"
      )
        UnitToken(v-if="f.kind === 'unit' && f.unit" :family="f.unit.family" :rank="f.unit.rank" :still="true")
        RelicIcon(v-else-if="f.kind === 'relic' && f.relic" :relic="f.relic")
        IconCoin.lg-flight__coin(v-else-if="f.kind === 'coin'")
        span.lg-flight__spark(v-else)

      //- Drag ghost
      div.lg-ghost(
        v-if="ghost"
        ref="ghostOuter"
        :data-drag-ghost="ghost.key"
        :style="{ '--size': ghost.size + 'px' }"
      )
        div.lg-ghost__inner(
          ref="ghostInner"
          :class="hoverIntent ? 'is-' + hoverIntent : ''"
        )
          div.lg-ghost__glow
          UnitToken(v-if="ghost.unit" :family="ghost.unit.family" :rank="ghost.unit.rank" :still="true")
          RelicIcon(v-else-if="ghost.relic" :relic="ghost.relic")

      //- Info tip
      Transition(name="lg-tip")
        div.lg-tip(
          v-if="tip"
          :key="tip.id"
          ref="tipEl"
          role="tooltip"
          :class="[tipSide === 'below' ? 'is-below' : 'is-above', { 'is-placed': tipPlaced }]"
          :style="{ '--tc': tip.color || '#ffd23a' }"
        )
          div.lg-tip__title.game-text(v-if="tip.title")
            img.lg-tip__icon(v-if="tip.titleIcon" :src="tip.titleIcon" alt="" draggable="false")
            span {{ tip.title }}
          //- (a span, not piped text: pug writes a newline before piped text, and the body's pre-line kept it)
          div.lg-tip__body(v-if="tip.body")
            img.lg-tip__icon(v-if="tip.bodyIcon" :src="tip.bodyIcon" alt="" draggable="false")
            span {{ tip.body }}
          UnitStatGrid(v-if="tip.stats" :stats="tip.stats")
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

.legion-fx
  position: fixed
  inset: 0
  pointer-events: none
  z-index: 70

.lg-flight
  position: fixed
  pointer-events: none
  will-change: transform
  z-index: 1
.lg-flight--unit
  filter: drop-shadow(0 10px 8px rgba(0, 0, 0, 0.45))
.lg-flight--relic
  padding: 4%
  filter: drop-shadow(0 0 10px rgba(255, 210, 60, 0.9))
.lg-flight__coin
  width: 100%
  height: 100%
.lg-flight__spark
  display: block
  width: 100%
  height: 100%
  border-radius: 50%
  background: radial-gradient(circle, #ffffff 0%, var(--fc) 30%, rgba(255, 200, 60, 0) 70%)
  filter: drop-shadow(0 0 8px var(--fc))

// ── Ghost ──
.lg-ghost
  position: fixed
  left: 0
  top: 0
  width: 0
  height: 0
  z-index: 3
  pointer-events: none
.lg-ghost__inner
  position: absolute
  left: 0
  top: 0
  width: var(--size)
  height: var(--size)
  --ox: 0px
  --oy: 0px
  --gs: 1
  transform: translate(-50%, -50%) translate(var(--ox), var(--oy)) scale(var(--gs))
  transition: transform 0.16s cubic-bezier(0.3, 1.3, 0.5, 1), opacity 0.2s ease, filter 0.12s ease
  filter: drop-shadow(0 14px 10px rgba(0, 0, 0, 0.5))
.lg-ghost__glow
  position: absolute
  inset: -18%
  border-radius: 50%
  opacity: 0
  transition: opacity 0.12s ease
.is-merge .lg-ghost__glow, .is-pact .lg-ghost__glow
  opacity: 1
  background: radial-gradient(circle, rgba(255, 240, 160, 0.9) 0%, rgba(255, 200, 40, 0.45) 40%, rgba(255, 180, 0, 0) 70%)
  animation: ghost-glow 0.5s ease-in-out infinite alternate
.is-pact .lg-ghost__glow
  background: radial-gradient(circle, rgba(230, 200, 255, 0.9) 0%, rgba(170, 90, 255, 0.5) 40%, rgba(140, 60, 255, 0) 70%)
.is-merge
  --gs: 1.22 !important
.is-sell
  --gs: 0.9 !important
  filter: drop-shadow(0 0 10px rgba(255, 210, 60, 0.9)) sepia(0.5) saturate(1.6)
.is-invalid
  filter: drop-shadow(0 10px 8px rgba(0, 0, 0, 0.5)) grayscale(0.6) brightness(0.8)
@keyframes ghost-glow
  from
    transform: scale(0.9)
  to
    transform: scale(1.08)

// ── Tip ──
// Placed in px by `placeTipElement` (left / top / max-width / --arrow-x);
// hidden until then so the first frame is never off-screen.
.lg-tip
  position: fixed
  left: 0
  top: 0
  width: max-content
  max-width: min(260px, calc(100vw - 16px))
  // Rune Forge: the painted panel frame; the family colour lives in the title.
  +rk-tip(10px)
  padding: 2px 4px 3px
  color: #fff
  z-index: 4
  visibility: hidden
  overflow-wrap: anywhere
  &.is-placed
    visibility: visible
  &.is-above
    transform-origin: var(--arrow-x, 50%) 100%
  &.is-below
    transform-origin: var(--arrow-x, 50%) 0
  +rk-tip-arrow(10px)
.lg-tip__title
  +rk-display(14px)
  color: var(--tc)
  line-height: 1.15
.lg-tip__icon
  // the family medallion before its name: sits on the text's middle, a touch larger than the caps
  // (inline-block: the global img reset makes images blocks)
  display: inline-block
  width: 1.5em
  height: 1.5em
  margin: -0.25em 0.3em -0.25em 0
  vertical-align: middle
  object-fit: contain
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.6))
  pointer-events: none
.lg-tip__body
  margin-top: 2px
  font-size: 12px
  line-height: 1.3
  white-space: pre-line
  opacity: 0.92
.lg-tip-enter-active
  transition: opacity 0.15s ease, scale 0.18s cubic-bezier(0.3, 1.5, 0.5, 1)
.lg-tip-leave-active
  transition: opacity 0.12s ease
.lg-tip-enter-from
  opacity: 0
  scale: 0.8
.lg-tip-leave-to
  opacity: 0

@media (prefers-reduced-motion: reduce)
  .lg-ghost__glow
    animation: none !important
  .lg-ghost__inner
    transition: none
</style>
