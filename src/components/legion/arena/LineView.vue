<script setup lang="ts">
/**
 * The shop-phase line: the player's five slots standing on the arena ground at
 * `PLAYER_SLOT_POS`, facing the fog. Occupied slots show the unit (idle bob,
 * family ground ring, rank pips); empty slots glow as summoning sigils.
 *
 * DOM anchors (plan §3.3) on every slot: `data-drop="line-i"`,
 * `data-drag-src="line-i"` (occupied only), `data-lesson="line-i"`,
 * `data-reveal-key="line-i"`. This component NEVER handles pointer events —
 * `useLegionDrag` (scene-ui) owns input and publishes what the finger is over
 * through `useLegionDragState`, which lights the slots:
 *
 *   merge → gold · place / move → the dragged unit's family colour ·
 *   swap → white arrows · pact → violet · invalid → nothing
 *
 * plus a soft "candidate" glow on every slot the carried unit could land on.
 * Landing / merge juice plays off the legion event bus.
 */
import { computed, onMounted, onUnmounted, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ArenaUnit from '@/components/legion/arena/ArenaUnit.vue'
import { PLAYER_SLOT_POS } from '@/game/legion/layout'
import { SMALL_SLOT_POS } from '@/components/legion/arena/arenaFit'
import { maxRank, portraitTier } from '@/game/legion/families'
import { unitScale } from '@/game/legion/stats'
import { onLegionEvent } from '@/game/legion/events'
import type { LegionUnit } from '@/game/legion/types'
import { dragActive, dragUnit, dragRelic, dragFrom, hoverDrop, hoverIntent } from '@/use/useLegionDragState'
import { incomingKeys, landedKeys } from '@/use/useLegionFx'
import { fighterLook, familyColor } from '@/components/legion/arena/arenaLook'
import { isFrontSlot, LINE_BASE } from '@/game/legion/constants'
import { runeKitSrc } from '@/use/useRuneKit'
import { artSrc } from '@/use/useArtOverrides'
import useLegionRun from '@/use/useLegionRun'
import PrologueCard from '@/components/legion/arena/PrologueCard.vue'
import { SHOP_HINTS_UNTIL_ROUND } from '@/use/lessons/definitions'

const props = withDefaults(defineProps<{
  line: readonly (LegionUnit | null)[]
  /** Drop keys that hold a twin of some owned unit (`useLegionRun().mergeTargets`). */
  mergeTargets?: ReadonlySet<string> | null
}>(), { mergeTargets: null })

const { t } = useI18n()
const legion = useLegionRun()

/**
 * The line reads as the playfield (playtest 0.6.0: two players merged on the
 * bench and never used the field). Through the first run's hint window an empty
 * pad carries a small "Drag here" plate while nothing is carried; not on the
 * prologue's battle-first screen, which stays exactly as it is.
 */
const showDragPlates = computed(() => legion.phase.value === 'shop' && legion.isFirstRun.value
  && legion.round.value <= SHOP_HINTS_UNTIL_ROUND && !legion.battleFirst.value && !dragActive.value)

/** Every pad of the 6-slot layout; the ones past the run's own line (`line.length` 5 until the
 *  profile has won a run, owner 2026-12-21) stand padlocked: no drop target, no unit. */
/** Idea 2 (0.6.1): the prologue's free card hovers over its twin on the line. */
const prologueSlot = computed<number | null>(() => {
  if (!legion.battleFirst.value || !legion.prologueCard.value) return null
  const o = legion.offers.value.find((x) => x.kind === 'unit' && !!x.unit && !x.sold)?.unit
  if (!o) return null
  const i = props.line.findIndex((u) => !!u && u.family === o.family && u.rank === o.rank)
  const twin = PLAYER_SLOT_POS[i]
  // beside the twin, on the back pad of its row (the open ground), pointing at it
  // (the back pad that shares the twin's y — the rows are a chevron, so not every back pad has the same x)
  if (!twin) return null
  const back = PLAYER_SLOT_POS.findIndex((p, k) => !isFrontSlot(k) && p.y === twin.y)
  return back >= 0 ? back : LINE_BASE
})
const slots = computed(() => PLAYER_SLOT_POS.map((_, i) => ({ i, key: `line-${i}`, unit: props.line[i] ?? null, locked: i >= props.line.length })))
const lockedSlots = computed(() => slots.value.filter((x) => x.locked && x.i !== prologueSlot.value))
const openSlots = computed(() => slots.value.filter((x) => !x.locked))
/** The occupied slots, unit typed non-null (the pip layer). */
const unitSlots = computed(() => openSlots.value.flatMap((x) => (x.unit ? [{ key: x.key, i: x.i, unit: x.unit }] : [])))
const padlockArt = computed(() => artSrc('icon-padlock'))

/** Colour the carried thing paints its targets with. */
const dragColor = computed(() => {
  if (dragRelic.value) return '#c084fc'
  return dragUnit.value ? familyColor(dragUnit.value.family) : '#ffffff'
})

const canMergeWith = (u: LegionUnit | null): boolean => {
  const d = dragUnit.value
  return !!(d && u && d.family === u.family && d.rank === u.rank && u.rank < maxRank(u.family))
}

/** Row tags (ROWS) appear while a unit is carried: where it lands matters then. */
const showRows = computed(() => dragActive.value && !!dragUnit.value)
const rowFrontArt = runeKitSrc('row-front')
const rowBackArt = runeKitSrc('row-back')
// Roadmap #7: the painted stone pads (amber front, cyan back) under every slot.
const padFrontArt = runeKitSrc('pad-front')
const padBackArt = runeKitSrc('pad-back')
const padFor = (slot: number): string | null => (isFrontSlot(slot) ? padFrontArt : padBackArt)
// Owner 2026-12-14 (kit sheet 8): a drop-target pad lights up with a PAINTED
// rune circle (amber front, cyan back) instead of a drawn coloured ring.
const circleFrontArt = runeKitSrc('pad-circle-front')
const circleBackArt = runeKitSrc('pad-circle-back')
const circleFor = (slot: number): string | null => (isFrontSlot(slot) ? circleFrontArt : circleBackArt)
const FRONT_TAG = { x: 30, y: 95 }
const BACK_TAG = { x: 15, y: 85 }
/** A tag never passes under the scene's painted arena frame (clamp(14px, 3.6vmin, 24px)): on a short phone
 *  arena 95 % put "Front +20% HP" half under it (owner 2026-12-21). */
const tagTop = (y: number, above = 0): string => `min(${y}%, calc(100% - clamp(14px, 3.6vmin, 24px) - ${(1.15 + above * 2.2).toFixed(2)}em))`

const slotClass = (key: string, u: LegionUnit | null): Record<string, boolean> => {
  const dragging = dragActive.value
  const isSrc = dragging && dragFrom.value === key
  const hovered = dragging && hoverDrop.value === key
  const intent = hovered ? hoverIntent.value : null
  const pactDrag = dragging && dragRelic.value === 'soulPact'
  const slot = Number(key.slice(5))
  return {
    'lv-occupied': !!u,
    'lv-row-front': isFrontSlot(slot),
    'lv-row-back': !isFrontSlot(slot),
    'is-drag-src': isSrc,
    'hl-merge': intent === 'merge',
    'hl-place': intent === 'place' || intent === 'move',
    'hl-swap': intent === 'swap',
    'hl-pact': intent === 'pact',
    'hl-cand-merge': dragging && !hovered && !isSrc && canMergeWith(u),
    'hl-cand-place': dragging && !hovered && !isSrc && !u && !!dragUnit.value,
    'hl-cand-pact': pactDrag && !hovered && !!u,
    // every other pad answers a carried unit too (a swap): the whole line lights up
    'hl-cand-swap': dragging && !hovered && !isSrc && !!u && !!dragUnit.value && !canMergeWith(u),
    'is-twin': !dragging && !!u && !!props.mergeTargets?.has(key),
    // Still flying in from the shop / bench (scene-ui's flight token): hide it.
    'is-incoming': !!u && incomingKeys.value.has(key),
    'fx-land': fx[key] === 'land',
    'fx-merge': fx[key] === 'merge',
    'has-rankup': fx[key] === 'merge' && !!rankUp[key]
  }
}

// The back-row edge pad (x 9 %) put its unit half under the arena's left frame
// on phones (playtest 2026-12-19, mobile): it looked like a unit standing off
// its pad. The slot keeps its spot unless that would cut the unit, then it
// steps in just far enough (≈ 3.5 % rim + half a unit body). The sim's positions
// never move (layout.ts); the battle view squeezes its x mapping to the same spot
// (BattleView `X`), so the unit does not jump at FIGHT.
// A phone's arena has its own spots (arenaFit.ts): both go to the CSS, the
// container query in `.lv-at` picks one.
const slotStyle = (slot: number): Record<string, string> => {
  const pos = PLAYER_SLOT_POS[slot]!
  const small = SMALL_SLOT_POS[slot]!
  return {
    zIndex: String(100 + Math.round(pos.y * 10)),
    '--dc': dragColor.value,
    '--x': String(pos.x),
    '--y': String(pos.y),
    '--xs': String(small.x),
    '--ys': String(small.y)
  }
}

/** The slot states that move or hide the unit — the pip copy (`.lv-pipslot`) follows them. */
const PIP_STATES = ['hl-merge', 'hl-pact', 'is-incoming', 'is-drag-src', 'fx-land', 'fx-merge', 'has-rankup'] as const
const pipSlotClass = (key: string, u: LegionUnit | null): Record<string, boolean> => {
  const all = slotClass(key, u)
  return Object.fromEntries(PIP_STATES.map((k) => [k, !!all[k]]))
}

const unitName = (u: LegionUnit): string => t(`battle.codex.names.t${portraitTier(u.family, u.rank)}`)
const ariaFor = (i: number, u: LegionUnit | null): string =>
  u ? t('legionArena.slotUnit', { n: i + 1, name: unitName(u), rank: u.rank }) : t('legionArena.emptySlot', { n: i + 1 })

// ─── Landing / merge juice (legion bus) ─────────────────────────────────────
const fx = reactive<Record<string, 'land' | 'merge' | null>>({})
const fxTimers = new Map<string, number>()
const playFx = (key: string, kind: 'land' | 'merge'): void => {
  window.clearTimeout(fxTimers.get(key))
  fx[key] = null
  // Next frame so a re-trigger restarts the CSS animation.
  requestAnimationFrame(() => {
    fx[key] = kind
    fxTimers.set(key, window.setTimeout(() => { fx[key] = null }, kind === 'merge' ? 700 : 480))
  })
}

/** The rank-up a merge hands to the unit it made (ArenaUnit `rankUp`): the old row falls away. */
const rankUp = reactive<Record<string, { from: number; id: number } | null>>({})
let rankUpSeq = 0

/** A landing thump — unless the unit is still flying in: then the scene's
 *  `landedKeys` plays it the moment the token touches down. */
const land = (key: string): void => {
  requestAnimationFrame(() => { if (!incomingKeys.value.has(key)) playFx(key, 'land') })
}
watch(landedKeys, (now, before) => {
  for (const key in now) if (key.startsWith('line-') && now[key] !== before?.[key]) playFx(key, 'land')
})

let offBus: (() => void) | null = null
onMounted(() => {
  offBus = onLegionEvent((e) => {
    if ((e.type === 'place' || e.type === 'buy') && e.to.zone === 'line') land(`line-${e.to.index}`)
    else if (e.type === 'move' && e.to.zone === 'line') {
      land(`line-${e.to.index}`)
      if (e.swapped && e.from.zone === 'line') land(`line-${e.from.index}`)
    } else if (e.type === 'merge' && e.at.zone === 'line') {
      playFx(`line-${e.at.index}`, 'merge')
      const k = `line-${e.at.index}`
      const id = ++rankUpSeq
      rankUp[k] = { from: e.result.rank - 1, id }
      // one-shot: a later remount of this slot (back from a battle) must not replay it
      window.setTimeout(() => { if (rankUp[k]?.id === id) rankUp[k] = null }, 1200)
    }
    else if (e.type === 'soulPact') {
      for (let i = 0; i < props.line.length; i++) {
        const u = props.line[i]
        if (u && u.family === e.copied.family && u.rank === e.copied.rank) playFx(`line-${i}`, 'merge')
      }
    }
  })
})
onUnmounted(() => {
  offBus?.()
  for (const id of fxTimers.values()) window.clearTimeout(id)
})
</script>

<template lang="pug">
  //- `data-drop-area`: the ground the drag pipeline's pad magnet reaches over.
  div.lv(data-drop-area="line")
    //- The 6th pad, padlocked until a run is won (owner 2026-12-21): the painted pad, dim, with the bench's padlock.
    div.lv-slot.lv-at.lv-locked(
      v-for="s in lockedSlots" :key="s.key"
      :style="slotStyle(s.i)"
      role="img"
      :aria-label="t('legionArena.lockedSlot')"
    )
      div.lv-anchor
        img.lv-pad.is-empty(v-if="padFor(s.i)" :src="padFor(s.i)" alt="" draggable="false")
        img.lv-lock(v-if="padlockArt" :src="padlockArt" alt="" draggable="false")
    PrologueCard.lv-at(v-if="prologueSlot !== null" :style="slotStyle(prologueSlot)")
    div.lv-slot.lv-at(
      v-for="s in openSlots" :key="s.key"
      :class="slotClass(s.key, s.unit)"
      :style="slotStyle(s.i)"
      :data-drop="s.key"
      :data-drag-src="s.unit ? s.key : undefined"
      :data-lesson="s.key"
      :data-reveal-key="s.key"
      role="img"
      :aria-label="ariaFor(s.i, s.unit)"
    )
      div.lv-anchor
        //- The painted ground pad (roadmap #7), under everything in the slot.
        img.lv-pad(v-if="padFor(s.i)" :src="padFor(s.i)" alt="" draggable="false" :class="{ 'is-empty': !s.unit }")
        //- Ground glow for the merge / swap / pact states.
        div.lv-glow
        //- The landing / merge ring on the ground: before the unit, so it rings the feet
        //- instead of cutting across the legs (owner 2026-12-16).
        div.lv-burst
        //- A place target: the painted rune circle on the pad, turning slowly
        //- (every free pad while a unit is carried; bright and big under it).
        div.lv-circle(v-if="dragActive && !s.unit && circleFor(s.i)" aria-hidden="true")
          img(:src="circleFor(s.i) ?? ''" alt="" draggable="false")
        //- Empty: a summoning sigil on the ground (with a pad: its beam only).
        //- The first shops: "Drag here" over an empty pad (kit chip plate, cream on ink).
        span.lv-drop-plate.game-text(v-if="!s.unit && showDragPlates" aria-hidden="true") {{ t('legion.pads.dragHere') }}
        div.lv-sigil(v-if="!s.unit" :class="{ 'on-pad': !!padFor(s.i) }")
          svg(viewBox="0 0 100 30" preserveAspectRatio="none")
            ellipse.lv-sigil-outer(cx="50" cy="15" rx="47" ry="13")
            ellipse.lv-sigil-inner(cx="50" cy="15" rx="34" ry="9")
            path.lv-sigil-rune(d="M50 4 L58 15 L50 26 L42 15 Z")
          div.lv-sigil-beam
        ArenaUnit.lv-unit(
          v-else
          :key="s.unit.uid"
          :look="fighterLook(s.unit.family, s.unit.rank)"
          :family="s.unit.family"
          :rank="s.unit.rank"
          :rank-up="rankUp[s.key] ?? null"
          :scale="unitScale(s.unit)"
          side="player"
          :facing="1"
          pips-mode="ghost"
        )
        //- Swap: white arrows over the target.
        div.lv-swap(v-if="slotClass(s.key, s.unit)['hl-swap']")
          svg(viewBox="0 0 48 24")
            path(d="M6 8 H36 L30 3 M6 8" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round")
            path(d="M42 16 H12 L18 21 M42 16" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round")
    //- The rank pips of every unit, in one layer above all units (owner 2026-12-21: a unit one row lower
    //- covered the pips of the one above on phones). Same box, same slot state classes as the slot, so they
    //- land, lift, fade with a carried unit and play the rank-up exactly with it.
    div.lv-pips-layer(aria-hidden="true")
      div.lv-pipslot.lv-at(
        v-for="s in unitSlots" :key="'p-' + s.key"
        :class="pipSlotClass(s.key, s.unit)"
        :style="slotStyle(s.i)"
      )
        div.lv-anchor
          ArenaUnit.lv-unit(
            :key="s.unit.uid"
            :look="fighterLook(s.unit.family, s.unit.rank)"
            :family="s.unit.family"
            :rank="s.unit.rank"
            :rank-up="rankUp[s.key] ?? null"
            :scale="unitScale(s.unit)"
            side="player"
            :facing="1"
            pips-mode="only"
          )
    //- Row tags (front: +health, back: +damage, takes more) while carrying a unit.
    Transition(name="lv-tag")
      div.lv-tags(v-if="showRows")
        span.lv-tag.lv-tag--front.game-text(:style="{ left: FRONT_TAG.x + '%', top: tagTop(FRONT_TAG.y) }")
          img.lv-tag__icon(v-if="rowFrontArt" :src="rowFrontArt" alt="" draggable="false")
          | {{ t('legion.rows.front') }}
        span.lv-tag.lv-tag--back.game-text(:style="{ left: BACK_TAG.x + '%', top: tagTop(BACK_TAG.y, 1) }")
          img.lv-tag__icon(v-if="rowBackArt" :src="rowBackArt" alt="" draggable="false")
          | {{ t('legion.rows.back') }}
</template>

<style scoped lang="sass">
.lv
  position: absolute
  inset: 0
  z-index: 1
  pointer-events: none
  --u: clamp(36px, min(17.5cqw, 21cqh), 120px)

// Where a slot stands: the sim's spot, stepped in off the left frame; on a phone's arena its own spot.
.lv-at
  --px: var(--x)
  --py: var(--y)
  left: max(calc(var(--px) * 1%), calc(3.5cqw + var(--u, 56px) * 0.45))
  top: calc(var(--py) * 1%)
// Mirrors arenaFit.ts (`isSmallArena`, `shopUnitPx`).
@container (max-width: 500px) or (max-height: 400px)
  .lv
    --u: clamp(36px, min(15cqw, 18.5cqh), 120px)
  .lv-at
    --px: var(--xs)
    --py: var(--ys)

// The slot is the drop / drag hit box: a little larger than the unit, feet at 85%.
.lv-slot
  position: absolute
  width: calc(var(--u, 56px) * 1.2)
  height: calc(var(--u, 56px) * 1.32)
  // Transparent hit box; the radius shapes the lesson halos around a unit.
  border-radius: 40%
  transform: translate(-50%, -85%)
  pointer-events: auto
  touch-action: none
  -webkit-tap-highlight-color: transparent
  user-select: none
  -webkit-user-select: none
.lv-anchor
  position: absolute
  left: 50%
  top: 85%
  width: 0
  height: 0
  pointer-events: none

// ── Painted pad (roadmap #7) ──
// 512×292: the top face's centre sits ~40 % down the image; the foot point
// (the anchor) lands there. A filled pad dims a little so the unit leads.
.lv-pad
  position: absolute
  left: 0
  top: 0
  // never wider than twice the room to the arena's left frame (≈ 3.5 % rim)
  width: min(calc(var(--u, 56px) * 1.12), calc((max(var(--px, 50) * 1cqw, 3.5cqw + var(--u, 56px) * 0.45) - 3.5cqw) * 2))
  // the anchor is 0 px wide: the global img max-width would clamp it to 0
  max-width: none
  height: auto
  transform: translate(-50%, -40%)
  pointer-events: none
  -webkit-user-drag: none
  filter: brightness(0.82) saturate(0.9) drop-shadow(0 3px 3px rgba(0, 0, 0, 0.45))
  // (no animated filter: it repaints every frame — the beam carries the pulse)
  &.is-empty
    filter: drop-shadow(0 3px 3px rgba(0, 0, 0, 0.45))
// The padlocked 6th pad: dim stone, the bench's painted padlock standing on it.
.lv-locked
  pointer-events: none
  .lv-pad
    filter: brightness(0.45) saturate(0.5) drop-shadow(0 3px 3px rgba(0, 0, 0, 0.45))
.lv-lock
  position: absolute
  left: 0
  top: 0
  width: calc(var(--u, 56px) * 0.42)
  max-width: none
  height: auto
  transform: translate(-50%, -78%)
  opacity: 0.9
  filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.6))
// On a pad the drawn ellipses step aside (the pad has its own rune circle).
.lv-sigil.on-pad svg
  display: none

// ── Empty sigil ──
.lv-sigil
  position: absolute
  left: 0
  top: 0
  width: calc(var(--u, 56px) * 1.05)
  height: calc(var(--u, 56px) * 0.32)
  transform: translate(-50%, -50%)
  svg
    width: 100%
    height: 100%
    overflow: visible
    filter: drop-shadow(0 0 4px rgba(140, 200, 255, 0.8))
    animation: lv-sigil 2.8s ease-in-out infinite
.lv-sigil-outer
  fill: rgba(120, 180, 255, 0.1)
  stroke: rgba(170, 215, 255, 0.85)
  stroke-width: 1.6
  stroke-dasharray: 7 4
  vector-effect: non-scaling-stroke
.lv-sigil-inner
  fill: none
  stroke: rgba(170, 215, 255, 0.5)
  stroke-width: 1
  vector-effect: non-scaling-stroke
.lv-sigil-rune
  fill: rgba(190, 225, 255, 0.35)
  stroke: rgba(210, 235, 255, 0.8)
  stroke-width: 1
  vector-effect: non-scaling-stroke
.lv-sigil-beam
  position: absolute
  left: 22%
  right: 22%
  bottom: 50%
  height: calc(var(--u, 56px) * 0.9)
  background: linear-gradient(0deg, rgba(150, 205, 255, 0.28) 0%, rgba(150, 205, 255, 0.08) 55%, transparent 100%)
  border-radius: 40% 40% 0 0
  animation: lv-beam 2.8s ease-in-out infinite
// Rows (ROWS): front pads glow amber, back pads cyan.
.lv-row-front
  .lv-sigil svg
    filter: drop-shadow(0 0 4px rgba(255, 196, 90, 0.85))
  .lv-sigil-outer
    fill: rgba(255, 190, 80, 0.12)
    stroke: rgba(255, 214, 140, 0.9)
  .lv-sigil-inner, .lv-sigil-rune
    stroke: rgba(255, 220, 150, 0.6)
  .lv-sigil-rune
    fill: rgba(255, 220, 150, 0.35)
  .lv-sigil-beam
    background: linear-gradient(0deg, rgba(255, 200, 110, 0.3) 0%, rgba(255, 200, 110, 0.08) 55%, transparent 100%)
.lv-pips-layer
  position: absolute
  inset: 0
  pointer-events: none
  // above every slot (100 + y·10 ≤ 810), under the row tags (900)
  z-index: 850
.lv-pipslot
  position: absolute
  width: calc(var(--u, 56px) * 1.2)
  height: calc(var(--u, 56px) * 1.32)
  transform: translate(-50%, -85%)
  pointer-events: none
.lv-tags
  position: absolute
  inset: 0
  pointer-events: none
  z-index: 900
.lv-tag
  position: absolute
  transform: translate(-50%, -50%)
  display: inline-flex
  align-items: center
  gap: 0.3em
  height: 1.9em
  padding: 0 0.9em 0 0.6em
  border-radius: 6px
  white-space: nowrap
  font-size: clamp(9px, 2.8cqmin, 13px)
  background: var(--rk-chip-clear, rgba(14, 20, 34, 0.86))
  box-shadow: var(--rk-chip-clear, inset 0 0 0 1.5px currentColor)
  // The painted chip (~2.2:1): its round caps are ~25 % of its width, about
  // half a plate-height — so the cap is drawn 0.55 × the tag's height wide.
  border: 0 solid transparent
  border-image: var(--rk-chip) 0 25% fill / 0 1.05em stretch
// A phone's lower pads stand where the two staggered tags would hang: they share one line on the arena's foot.
@container (max-width: 500px) or (max-height: 400px)
  .lv-tags
    display: flex
    flex-direction: row-reverse
    align-items: flex-end
    justify-content: flex-end
    gap: 4px
    padding: 0 0 calc(clamp(14px, 3.6vmin, 24px) + 1px) calc(clamp(14px, 3.6vmin, 24px) + 4px)
  .lv-tag
    position: static
    transform: none
.lv-tag__icon
  height: 1.5em
  width: auto
  filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.5))
.lv-tag--front
  color: #ffd68a
.lv-tag--back
  color: #8fe6ff
.lv-tag-enter-active, .lv-tag-leave-active
  transition: opacity 0.2s ease
.lv-tag-enter-from, .lv-tag-leave-to
  opacity: 0
@keyframes lv-sigil
  0%, 100%
    opacity: 0.6
  50%
    opacity: 1
@keyframes lv-beam
  0%, 100%
    opacity: 0.45
    transform: scaleY(0.9)
  50%
    opacity: 0.85
    transform: scaleY(1.05)

// ── Highlight glow (ground disc + column) ──
.lv-glow
  position: absolute
  left: 0
  top: 0
  width: calc(var(--u, 56px) * 1.25)
  height: calc(var(--u, 56px) * 0.42)
  transform: translate(-50%, -50%) scale(0.6)
  border-radius: 50%
  opacity: 0
  --gc: var(--dc, #fff)
  background: radial-gradient(ellipse at center, color-mix(in srgb, var(--gc) 75%, transparent) 0%, color-mix(in srgb, var(--gc) 30%, transparent) 45%, transparent 72%)
  // (no drawn ring around it: owner 2026-12-14)
  transition: opacity 0.15s ease, transform 0.18s cubic-bezier(0.3, 1.6, 0.5, 1)
  &::after
    // A light column rising from the disc.
    content: ''
    position: absolute
    left: 18%
    right: 18%
    bottom: 50%
    height: 280%
    border-radius: 40% 40% 0 0
    background: linear-gradient(0deg, color-mix(in srgb, var(--gc) 45%, transparent) 0%, transparent 100%)
    opacity: 0
    transition: opacity 0.15s ease

.hl-cand-place .lv-glow, .hl-cand-merge .lv-glow, .hl-cand-pact .lv-glow
  opacity: 0.55
  transform: translate(-50%, -50%) scale(0.85)
  animation: lv-cand 1.1s ease-in-out infinite
.hl-cand-merge .lv-glow
  --gc: #ffd23c
.hl-cand-pact .lv-glow
  --gc: #c084fc
.hl-place .lv-glow, .hl-merge .lv-glow, .hl-swap .lv-glow, .hl-pact .lv-glow
  opacity: 1
  transform: translate(-50%, -50%) scale(1.08)
  &::after
    opacity: 1
.hl-merge .lv-glow
  --gc: #ffd23c
.hl-swap .lv-glow
  --gc: #ffffff
.hl-pact .lv-glow
  --gc: #c084fc
.hl-merge .lv-unit, .hl-pact .lv-unit
  animation: lv-lift 0.5s ease-in-out infinite alternate
.hl-place .lv-sigil svg
  filter: drop-shadow(0 0 6px var(--dc))
@keyframes lv-cand
  0%, 100%
    opacity: 0.35
  50%
    opacity: 0.75
@keyframes lv-lift
  from
    translate: 0 0
    filter: brightness(1)
  to
    translate: 0 -5%
    filter: brightness(1.25) drop-shadow(0 0 6px rgba(255, 210, 60, 0.9))

.is-incoming .lv-unit
  opacity: 0
// The unit being carried away stays as a faint ghost.
.is-drag-src .lv-unit
  opacity: 0.3
  filter: grayscale(0.6)
  transition: opacity 0.12s ease

// Merge-able twin: a slow gold shimmer on its ring. The glow is a STATIC
// box-shadow on a pseudo-element whose opacity pulses (#perf-2): an animated
// box-shadow repaints every frame on the main thread (≈ 230 ms/s at 4× CPU in
// a shop with a twin pair), an opacity pulse runs on the compositor.
.is-twin .lv-unit :deep(.au-ring)
  border-color: #ffd23c
  box-shadow: 0 0 6px rgba(255, 210, 60, 0.5)
  &::after
    content: ''
    position: absolute
    inset: -2px
    border-radius: inherit
    box-shadow: 0 0 14px rgba(255, 210, 60, 0.95)
    opacity: 0
    animation: lv-twin 1.6s ease-in-out infinite
    will-change: opacity
@keyframes lv-twin
  0%, 100%
    opacity: 0
  50%
    opacity: 1

// Swap arrows.
.lv-swap
  position: absolute
  left: 0
  top: calc(var(--u, 56px) * -0.55)
  width: calc(var(--u, 56px) * 0.7)
  transform: translate(-50%, -50%)
  animation: lv-swap 0.6s ease-in-out infinite alternate
  svg
    width: 100%
    height: auto
    filter: drop-shadow(0 0 3px rgba(0, 0, 0, 0.9)) drop-shadow(0 0 6px rgba(255, 255, 255, 0.7))
@keyframes lv-swap
  from
    scale: 0.92
  to
    scale: 1.08

// ── Juice: landing thump / merge burst ──
.lv-burst
  position: absolute
  left: 0
  top: 0
  width: calc(var(--u, 56px) * 1.3)
  height: calc(var(--u, 56px) * 0.42)
  transform: translate(-50%, -50%)
  border-radius: 50%
  opacity: 0
.fx-land .lv-burst
  border: 2px solid rgba(255, 255, 255, 0.85)
  animation: lv-dust 0.45s ease-out forwards
.fx-land .lv-unit
  animation: lv-land 0.45s cubic-bezier(0.3, 1.5, 0.5, 1)
.fx-merge .lv-burst
  border: 3px solid #ffe23a
  box-shadow: 0 0 16px 4px rgba(255, 210, 60, 0.85)
  animation: lv-dust 0.6s ease-out forwards
.fx-merge .lv-unit
  animation: lv-merge 0.6s cubic-bezier(0.34, 1.56, 0.64, 1)
@keyframes lv-dust
  0%
    opacity: 1
    transform: translate(-50%, -50%) scale(0.3)
  100%
    opacity: 0
    transform: translate(-50%, -50%) scale(1.5)
@keyframes lv-land
  0%
    translate: 0 -40%
    scale: 0.9 1.1
  55%
    translate: 0 0
    scale: 1.15 0.85
  100%
    translate: 0 0
    scale: 1
// A merge that ranks a unit up: the squash only. The unit's own rank-up (ArenaUnit) is the
// flash, and a filter here would wash its stars and diamonds yellow too (owner 2026-12-16).
.fx-merge.has-rankup .lv-unit
  animation: lv-rankup 0.5s cubic-bezier(0.34, 1.56, 0.64, 1)
@keyframes lv-rankup
  0%
    scale: 1
  30%
    scale: 0.88
  65%
    scale: 1.08
  100%
    scale: 1
@keyframes lv-merge
  0%
    scale: 1
    filter: brightness(1)
  25%
    scale: 0.75
    filter: brightness(2.2)
  60%
    scale: 1.22
    filter: brightness(1.5) drop-shadow(0 0 10px rgba(255, 220, 90, 1))
  100%
    scale: 1
    filter: brightness(1)

// ── Painted rune circle (a place target) ──
// A square laid flat onto the pad (scaleY), the image turning inside it, so
// only transform and opacity ever change: compositor work, no repaint.
.lv-circle
  position: absolute
  left: 0
  top: 0
  width: calc(var(--u, 56px) * 1.18)
  aspect-ratio: 1
  transform: translate(-50%, -50%) scaleY(0.34) scale(0.86)
  opacity: 0
  pointer-events: none
  transition: opacity 0.16s ease, transform 0.22s cubic-bezier(0.3, 1.6, 0.5, 1)
  img
    display: block
    width: 100%
    height: 100%
    max-width: none
    -webkit-user-drag: none
    animation: lv-circle-turn 14s linear infinite
// With a painted circle the empty pad needs no beam or flat disc of its own.
.hl-cand-place, .hl-place
  .lv-glow, .lv-sigil-beam
    display: none
.hl-cand-place .lv-circle
  opacity: 0.7
  // pulses while any unit is carried (opacity only: compositor work)
  animation: lv-cand-circle 1.1s ease-in-out infinite
@keyframes lv-cand-circle
  0%, 100%
    opacity: 0.5
  50%
    opacity: 1
// An occupied pad lights up too (a swap target).
.hl-cand-swap .lv-pad
  filter: brightness(1.12) drop-shadow(0 0 5px rgba(255, 236, 190, 0.8))
.hl-cand-swap .lv-glow
  --gc: #fff4d6
  opacity: 0.35
  transform: translate(-50%, -50%) scale(0.8)
  animation: lv-cand 1.1s ease-in-out infinite

// A lesson points at this pad (`line-i~pad`, playtest 0.6.0): the disc itself lights up
// (a static glow; the lesson's own breath is a compositor `scale`), and its plate steps
// aside for the ghost that stands on it.
.lv-pad[data-lesson-beckon]
  filter: brightness(1.35) saturate(1.15) drop-shadow(0 0 7px rgba(255, 214, 110, 0.95)) drop-shadow(0 3px 3px rgba(0, 0, 0, 0.45))
.lv-anchor:has(.lv-pad[data-lesson-beckon]) .lv-drop-plate
  display: none

// "Drag here" over an empty pad in the first shops: the kit's chip plate (as the
// row tags), cream text with a dark ink ring, hovering where the unit would stand.
.lv-drop-plate
  position: absolute
  left: 0
  top: calc(var(--u, 56px) * -0.62)
  transform: translate(-50%, -50%)
  display: inline-flex
  align-items: center
  height: 1.8em
  padding: 0 0.85em
  white-space: nowrap
  font-size: clamp(8px, 2.4cqmin, 12px)
  font-weight: 900
  color: #ffeec2
  text-shadow: 1px 0 0 #0b0f18, -1px 0 0 #0b0f18, 0 1px 0 #0b0f18, 0 -1px 0 #0b0f18
  background: var(--rk-chip-clear, rgba(14, 20, 34, 0.86))
  border: 0 solid transparent
  border-image: var(--rk-chip) 0 25% fill / 0 1em stretch
  pointer-events: none
  animation: lv-plate-bob 1.8s ease-in-out infinite
@keyframes lv-plate-bob
  0%, 100%
    translate: 0 0
  50%
    translate: 0 -3px
.hl-place .lv-circle
  opacity: 1
  transform: translate(-50%, -50%) scaleY(0.34) scale(1.12)
  img
    animation-duration: 4s
.hl-place .lv-pad
  filter: brightness(1.18) drop-shadow(0 3px 3px rgba(0, 0, 0, 0.45))
@keyframes lv-circle-turn
  to
    rotate: 360deg

// Weak devices (useQuality `fxCalm` = `lowFx`: software raster, ~6–12 fps):
// no light pillars over the pads and no animated glow on the sigils — each one
// is a translucent layer repainted every frame, eight of them on the line alone
// — and the line's twins shimmer no more (their gold ring stays).
// (the whole selector inside :global — Vue drops anything after a closing
// `:global(…)`, and `:global(html.x) .y` compiled to `html.x`: a blank page)
:global(html.fx-calm .lv-sigil-beam)
  display: none
:global(html.fx-calm .lv-sigil svg)
  animation: none
  filter: none
:global(html.fx-calm .lv-circle img)
  animation: none
:global(html.fx-calm .lv-drop-plate)
  animation: none
:global(html.fx-calm .hl-cand-place .lv-circle)
  animation: none
:global(html.fx-calm .is-twin .lv-unit .au-ring::after)
  animation: none
  opacity: 0

@media (prefers-reduced-motion: reduce)
  .lv-sigil svg, .lv-sigil-beam, .lv-swap, .lv-circle img, .hl-merge .lv-unit, .hl-pact .lv-unit, .is-twin .lv-unit :deep(.au-ring)
    animation: none
  .fx-land .lv-unit, .fx-merge .lv-unit
    animation-duration: 0.01s
</style>
