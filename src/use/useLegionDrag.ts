/**
 * Merge Legions — the scene's ONE pointer pipeline (drag + tap-to-select).
 *
 * Mounted once by `LegionScene` on its root element. Every draggable carries
 * `data-drag-src` (`bench-i`, `line-i` — the arena renders those — and
 * `shop-i`), every target `data-drop` (`bench-i`, `line-i`, `sell`, `relics`).
 * Nothing else in the scene handles pointer input for units or cards.
 *
 *   pointerdown on a source → a pending gesture (window listeners from here on:
 *     pointer capture is unreliable on mobile — MergeGrid's lesson — and a drop
 *     that lands on another control must still end the drag)
 *   moved past a few px     → DRAG: a floating ghost follows the pointer, lifted
 *     above the fingertip on touch so the thumb never hides it; the drop target
 *     under the ghost and the live intent (merge / place / swap / move / buy /
 *     sell / pact / invalid) are published in `useLegionDragState` for the arena
 *     and the lessons
 *   released                → the intent is executed through `useLegionRun`
 *   released without moving → a TAP (tap-to-select, see `resolveTap`)
 *   held still ~0.5 s       → long-press → the scene's info tip
 *
 * The decisions themselves are pure (`legionDragIntent.ts`, unit-tested); this
 * file is gestures, ghost motion and bookkeeping. Blocked actions shake their
 * source, play a soft deny and buzz (`useHaptics`).
 */
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch, watchEffect, type Ref } from 'vue'
import useLegionRun from '@/use/useLegionRun'
import useSounds from '@/use/useSound'
import { haptic } from '@/use/useHaptics'
import { featureVisible } from '@/use/useFeatureReveal'
import { revealTargets, retargetReveal } from '@/use/useTierReveal'
import {
  dragActive, dragUnit, dragRelic, dragFrom, hoverDrop, hoverIntent,
  noteInteraction, resetDragState, type DropIntent
} from '@/use/useLegionDragState'
import {
  resolveDropIntent, resolveTap, sourceFromKey, validTargets, keyLoc, refusalReason, fuseBlock, intentWeight,
  type DragSourceInfo, type IntentBoard, type RefusalReason
} from '@/use/legionDragIntent'
import { denyShake, srcElFor, slotElFor, hideTip, showTip, reducedMotion } from '@/use/useLegionFx'
import useLegionText from '@/use/useLegionText'
import { FAMILIES, familyOfTier, isFusion } from '@/game/legion/families'
import { CROSS_MERGE_FROM_ROUND, crossPartners } from '@/game/legion/shop'
import { RELIC_SLOTS } from '@/game/legion/constants'
import type { RelicId, UnitRef } from '@/game/legion/types'

// ─── Shared, read-only for the rest of the scene ────────────────────────────

/** Source key lifted by a TAP (tap-to-select), or null. */
export const selectedKey = ref<string | null>(null)
/** Valid targets of the current drag / selection with their intents. The
 *  bench lights from this; the arena MAY too (`dragTargets.value.get('line-2')`). */
export const dragTargets = shallowRef<Map<string, DropIntent>>(new Map())

export interface GhostState {
  key: string
  unit: UnitRef | null
  relic: RelicId | null
  size: number
}
/** The floating drag ghost (rendered by LegionFxLayer). */
export const ghost = shallowRef<GhostState | null>(null)

/** The action being executed right now, so the bus-driven juice (LegionFxLayer)
 *  knows whether a `buy` / `merge` came from a drop (already at its slot) or a
 *  tap (needs a flight). Set synchronously around the `useLegionRun` call —
 *  the run emits its events inside that call. */
export interface PendingAction {
  origin: 'drag' | 'tap'
  from: string
  to: string | null
  intent: DropIntent | 'buyDefault' | 'buyRelic'
  /** The unit carried from `from` (owned or offered), captured before the run
   *  changes — flights draw it. */
  unit?: UnitRef | null
  /** The unit that stood at `to` (swap / merge partner), if any. */
  other?: UnitRef | null
}
let pending: PendingAction | null = null
export const currentAction = (): PendingAction | null => pending

let ghostEl: HTMLElement | null = null
let ghostInner: HTMLElement | null = null
let ghostPos = { x: 0, y: 0 }
/** Where the ghost's centre sits from the pointer: the spot the player grabbed
 *  the unit or card by, held for the whole drag (owner, 2026-12-14: no lift
 *  above the finger). */
let ghostGrab = { dx: 0, dy: 0 }
let ghostPickup: { dx: number; dy: number } | null = null

const writeGhost = (): void => {
  if (ghostEl) ghostEl.style.transform = `translate3d(${ghostPos.x}px, ${ghostPos.y}px, 0)`
}

/** LegionFxLayer hands the ghost's elements over as they mount. */
export const setGhostEl = (outer: HTMLElement | null, inner: HTMLElement | null): void => {
  if (outer === ghostEl) return
  ghostEl = outer
  ghostInner = inner
  if (!outer || !inner) return
  writeGhost()
  // Pick-up: start exactly over the source and stay under the same spot of
  // the finger; only the scale eases up.
  const p = ghostPickup
  inner.style.transition = 'none'
  inner.style.setProperty('--ox', `${p ? p.dx : 0}px`)
  inner.style.setProperty('--oy', `${p ? p.dy : 0}px`)
  inner.style.setProperty('--gs', '1')
  void inner.offsetWidth
  inner.style.transition = reducedMotion() ? 'none' : ''
  inner.style.setProperty('--ox', `${ghostGrab.dx}px`)
  inner.style.setProperty('--oy', `${ghostGrab.dy}px`)
  inner.style.setProperty('--gs', '1.12')
}

export interface LegionDragOptions {
  /** Held still on a source: show what it is (the scene builds the tip). */
  onLongPress?: (key: string, el: HTMLElement) => void
  /** A tap picked up an owned unit (tap-to-move): the scene shows its stats. */
  onSelect?: (key: string, el: HTMLElement) => void
}

interface Gesture {
  pointerId: number
  touch: boolean
  startX: number
  startY: number
  srcKey: string | null
  dropKey: string | null
  dragging: boolean
  longPressed: boolean
  /** The press began on a shop card's Buy button (analytics only: it buys like a card tap). */
  onBuyBtn: boolean
  src: DragSourceInfo | null
}

interface DropRect {
  key: string; l: number; t: number; r: number; b: number; area: number
  /** The point a player aims at (a line slot: its unit's body above the pad). */
  ax: number; ay: number; w: number; h: number
}

/**
 * Pick the drop target under (x, y). Line slots overlap (their boxes are wider
 * than the pad spacing on small screens), so "smallest box wins" handed a drop
 * beside an empty pad to the NEIGHBOUR — swapping the player's best unit out
 * (playtest #playtest-flaws, all three devices). Rules:
 *  1. a box nested inside a bigger one wins (a slot inside a zone);
 *  2. otherwise the box whose aim point is nearest, in units of its own size;
 *  3. the dragged unit's own slot only when nothing else is under the point
 *     (a line-to-line merge kept resolving onto the source slot).
 * Pure, so the rule is pinned by a test.
 */
export interface PickOptions {
  /** Pull of each candidate (`intentWeight`; lower wins a close call). */
  weight?: (key: string) => number
  /** Released on the arena ground beside the pads: the nearest pad that would
   *  take the unit as a merge or a free spot (weight < 1) within `radius` box
   *  sizes catches it (playtest 2026-12-19: a card let go a finger's width off
   *  a pad simply flew back, read as "drag does nothing"). */
  magnet?: { area: { l: number; t: number; r: number; b: number }; radius: number; prefix: string }
}

export const pickDropTarget = (
  rects: readonly DropRect[], x: number, y: number, srcKey: string | null = null, opts: PickOptions = {}
): string | null => {
  const dist = (d: DropRect): number => ((x - d.ax) / d.w) ** 2 + ((y - d.ay) / d.h) ** 2
  const weight = (d: DropRect): number => opts.weight?.(d.key) ?? 1
  const under = rects.filter((d) => x >= d.l && x <= d.r && y >= d.t && y <= d.b)
  if (!under.length) {
    const m = opts.magnet
    if (!m || x < m.area.l || x > m.area.r || y < m.area.t || y > m.area.b) return null
    let best: DropRect | null = null
    let bestD = Infinity
    for (const d of rects) {
      if (!d.key.startsWith(m.prefix) || d.key === srcKey || weight(d) >= 1) continue
      const dd = dist(d)
      if (dd <= m.radius * m.radius && dd < bestD) { bestD = dd; best = d }
    }
    return best ? best.key : null
  }
  const others = under.filter((d) => d.key !== srcKey)
  const pool = others.length ? others : under
  const inside = (a: DropRect, b: DropRect): boolean => a !== b && a.l >= b.l && a.r <= b.r && a.t >= b.t && a.b <= b.b
  const innermost = pool.filter((d) => !pool.some((o) => inside(o, d)))
  let best: DropRect | null = null
  let bestD = Infinity
  for (const d of innermost) {
    const dd = dist(d) * weight(d)
    if (dd < bestD) { bestD = dd; best = d }
  }
  return best ? best.key : null
}

/** How far off a pad (in pad boxes) a unit let go on the arena ground still lands on it. */
const MAGNET_RADIUS = 1.35

const TAP_SLOP_TOUCH = 10
const TAP_SLOP_MOUSE = 5
const LONG_PRESS_MS = 480

export default function useLegionDrag(rootRef: Ref<HTMLElement | null>, opts: LegionDragOptions = {}) {
  const legion = useLegionRun()
  const { playSound } = useSounds()
  const { t, unitName, familyName } = useLegionText()

  const board = (): IntentBoard => ({
    phase: legion.phase.value,
    gold: legion.gold.value,
    bench: legion.bench.value,
    line: legion.line.value,
    offers: legion.offers.value,
    sellEnabled: featureVisible('sell'),
    relics: legion.relics.value,
    relicSlots: RELIC_SLOTS,
    round: legion.round.value
  })

  // Valid targets follow the drag / selection AND the board (a selection
  // survives e.g. a reroll, and its lit targets must follow).
  watchEffect(() => {
    const key = dragActive.value ? dragFrom.value : null
    if (!key) {
      if (dragTargets.value.size) dragTargets.value = new Map()
      return
    }
    const b = board()
    dragTargets.value = validTargets(sourceFromKey(key, b), b)
  })

  let g: Gesture | null = null
  let tapOnBuyButton = false
  let longTimer = 0
  let rects: DropRect[] = []
  /** The line's ground (LineView `data-drop-area="line"`): the pad magnet's reach. */
  let lineArea: { l: number; t: number; r: number; b: number } | null = null
  let rectsAt = 0
  let lastNote = 0

  const note = (): void => {
    const now = performance.now()
    if (now - lastNote < 80) return
    lastNote = now
    noteInteraction()
  }

  // ── Drag-state publishing ──
  const publishSource = (src: DragSourceInfo): void => {
    dragActive.value = true
    dragFrom.value = src.key
    if (src.kind === 'owned') {
      dragUnit.value = { family: src.unit.family, rank: src.unit.rank }
      dragRelic.value = null
    } else {
      dragUnit.value = src.offer.unit ? { ...src.offer.unit } : null
      dragRelic.value = src.offer.relic ?? null
    }
    hoverDrop.value = null
    hoverIntent.value = null
  }

  const clearSelection = (): void => {
    if (selectedKey.value === null) return
    selectedKey.value = null
    if (!g?.dragging) resetDragState()
  }

  const deny = (key: string | null): void => {
    if (key) denyShake(srcElFor(key))
    playSound('ui-deny', 0.025)
    haptic('blocked')
  }

  // ── Hit testing ──
  const collectRects = (): void => {
    const root = rootRef.value
    rects = []
    lineArea = null
    rectsAt = performance.now()
    if (!root) return
    const area = root.querySelector<HTMLElement>('[data-drop-area="line"]')?.getBoundingClientRect()
    if (area && area.width > 0) lineArea = { l: area.left, t: area.top, r: area.right, b: area.bottom }
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-drop]'))) {
      const key = el.dataset.drop
      if (!key) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      // A little forgiveness around small targets.
      const px = Math.min(10, r.width * 0.08)
      const py = Math.min(10, r.height * 0.08)
      // A line slot's box stands on its pad (translate -85 %): aim at the body.
      const ay = key.startsWith('line-') ? r.top + r.height * 0.6 : r.top + r.height / 2
      rects.push({
        key, l: r.left - px, t: r.top - py, r: r.right + px, b: r.bottom + py, area: r.width * r.height,
        ax: r.left + r.width / 2, ay, w: r.width, h: r.height
      })
    }
  }

  const hitAt = (x: number, y: number): string | null => {
    const src = g?.src ?? null
    if (!src) return pickDropTarget(rects, x, y, g?.srcKey ?? null)
    const b = board()
    const carriesUnit = src.kind === 'owned' || src.offer.kind === 'unit'
    return pickDropTarget(rects, x, y, src.key, {
      weight: (key) => intentWeight(resolveDropIntent(src, key, b)),
      ...(carriesUnit && lineArea ? { magnet: { area: lineArea, radius: MAGNET_RADIUS, prefix: 'line-' } } : {})
    })
  }

  const inLineArea = (x: number, y: number): boolean =>
    !!lineArea && x >= lineArea.l && x <= lineArea.r && y >= lineArea.t && y <= lineArea.b

  // ── Saying why (playtest 2026-12-19) ──
  /** A refused drop answers in words, on the spot the player aimed at. */
  const explain = (reason: RefusalReason, at: Element | null): void => {
    showTip(at, '', t(`legion.drop.${reason}`))
  }
  /** The player has met fusions: made one before, or reached the round that shows them. */
  const knowsFusions = (): boolean => legion.round.value >= CROSS_MERGE_FROM_ROUND
    || legion.profile.value.discovered.some((tier) => { const f = familyOfTier(tier)?.family; return !!f && isFusion(f) })

  /** The shop (run + round) that already named a unit's fusion partners on a swap. */
  let partnersToldIn = ''
  /** The last bench pair a tap explained (see the `select` tap). */
  let tapPairTold = ''
  /**
   * Two units of different families met and did not fuse: say why, on the spot.
   * `tried` = the drop can only have been meant as a merge (a shop card onto a
   * unit, bench onto bench). A swap that touches the line may be plain
   * positioning, so "these families never fuse" is said there once per shop,
   * and not at all between two line pads. A player who has not met fusions gets
   * the plain texts ("only identical units merge", "X sits on the bench")
   * instead of a list of families. Returns whether it said anything.
   */
  const explainFuse = (a: UnitRef | null | undefined, b: UnitRef | null | undefined, atKey: string, tried: boolean, withinLine = false): boolean => {
    const why = a && b ? fuseBlock(a, b) : null
    if (!a || !b || !why) return false
    if (why.reason === 'fuseNoPair' && !knowsFusions()) return false
    if (why.reason === 'fuseNoPair' && !tried) {
      const shop = `${legion.run.value.seed}:${legion.round.value}`
      if (withinLine || partnersToldIn === shop) return false
      partnersToldIn = shop
    }
    const body = why.reason === 'fuseNoPair'
      ? t('legion.drop.fuseNoPair', { a: familyName(a.family), b: crossPartners(a.family).map(familyName).join(' / ') })
      : t(`legion.drop.${why.reason}`, { a: familyName(a.family), b: familyName(b.family), n: 'n' in why ? why.n : 0 })
    showTip(slotElFor(atKey), '', body, FAMILIES[a.family]?.color)
    return true
  }

  const explainRefusal = (src: DragSourceInfo, key: string | null): void => {
    const loc = keyLoc(key)
    if (key && loc && src.kind === 'offer' && src.offer.unit && refusalReason(src, key, board()) === 'mismatch') {
      const b = board()
      if (explainFuse(src.offer.unit, (loc.zone === 'bench' ? b.bench : b.line)[loc.index], key, true)) return
    }
    const reason = refusalReason(src, key, board())
    if (reason) explain(reason, (key ? slotElFor(key) : null) ?? srcElFor(src.key))
  }

  /** A unit from the bench took a line pad by swapping: the fighter that stood
   *  there now sits on the bench, out of the fight — say so (playtest
   *  2026-12-19: three silent swaps cost a tester their best unit's place). */
  const noteBenched = (benchKey: string, unit: UnitRef | null | undefined): void => {
    if (!unit) return
    // After the swap flight lands on the bench.
    window.setTimeout(() => {
      showTip(slotElFor(benchKey), '', t('legion.drop.benched', { name: unitName(unit) }), FAMILIES[unit.family]?.color)
    }, reducedMotion() ? 0 : 320)
  }

  /** What is under the carried unit: the ghost's centre first (that is what the
   *  player aims), the fingertip second. */
  const targetUnder = (px: number, py: number): string | null =>
    hitAt(px + ghostGrab.dx, py + ghostGrab.dy) ?? (ghostGrab.dx || ghostGrab.dy ? hitAt(px, py) : null)

  // ── Execution ──
  const run = (action: PendingAction, fn: () => boolean): boolean => {
    pending = action
    try {
      return fn()
    } catch (err) {
      console.error('[legion-drag] action failed', err)
      return false
    } finally {
      pending = null
    }
  }

  const followReveal = (from: string, to: string, swapped: boolean): void => {
    if (revealTargets({ kind: 'el', key: from })) retargetReveal({ kind: 'el', key: from }, { kind: 'el', key: to })
    else if (swapped && revealTargets({ kind: 'el', key: to })) retargetReveal({ kind: 'el', key: to }, { kind: 'el', key: from })
  }

  /** Perform `from` → `to` with a known intent. Returns success. */
  const execute = (fromKey: string, toKey: string, intent: DropIntent, origin: 'drag' | 'tap'): boolean => {
    const b = board()
    const src = sourceFromKey(fromKey, b)
    if (!src || intent === 'invalid') return false
    const toLoc = keyLoc(toKey)
    const carried: UnitRef | null = src.kind === 'owned' ? { family: src.unit.family, rank: src.unit.rank } : (src.offer.unit ? { ...src.offer.unit } : null)
    const there = toLoc ? (toLoc.zone === 'bench' ? b.bench : b.line)[toLoc.index] ?? null : null
    const action: PendingAction = {
      origin, from: fromKey, to: toKey, intent,
      unit: carried,
      other: there ? { family: there.family, rank: there.rank } : null
    }

    if (src.kind === 'owned') {
      if (intent === 'sell') return run(action, () => legion.sell(src.loc))
      if (!toLoc) return false
      return run(action, () => {
        const res = legion.moveUnit(src.loc, toLoc)
        if (res === 'moved' || res === 'swapped') followReveal(fromKey, toKey, res === 'swapped')
        if (res === 'swapped') {
          const bothBench = src.loc.zone === 'bench' && toLoc.zone === 'bench'
          const bothLine = src.loc.zone === 'line' && toLoc.zone === 'line'
          const told = explainFuse(carried, action.other, toKey, bothBench, bothLine)
          if (!told && src.loc.zone === 'bench' && toLoc.zone === 'line') noteBenched(fromKey, action.other)
        }
        return res !== 'invalid'
      })
    }

    const offer = src.offer
    if (offer.kind === 'unit') {
      if (!toLoc || (intent !== 'buy' && intent !== 'merge')) return false
      // Onto an empty slot it lands there; onto its twin, `buy` merges it in.
      return run(action, () => legion.buy(src.index, toLoc, origin))
    }
    if (offer.relic === 'soulPact') {
      if (!toLoc || intent !== 'pact') return false
      return run(action, () => legion.soulPact(src.index, toLoc))
    }
    if (intent === 'buy') return run(action, () => legion.buyRelic(src.index))
    return false
  }

  // ── Ghost ──
  const ghostSizeFor = (el: HTMLElement | null): number => {
    const portrait = el?.querySelector<HTMLElement>('[data-ghost-size]') ?? el
    const r = portrait?.getBoundingClientRect()
    const base = r ? Math.min(r.width, r.height) : 72
    return Math.round(Math.max(56, Math.min(124, base * 1.08)))
  }

  const startDrag = (e: PointerEvent): boolean => {
    if (!g || !g.srcKey) return false
    const b = board()
    const src = sourceFromKey(g.srcKey, b)
    if (!src || b.phase !== 'shop') return false
    // Sold cards are not draggable.
    if (src.kind === 'offer' && src.offer.sold) return false
    g.src = src
    g.dragging = true
    window.clearTimeout(longTimer)
    hideTip()
    selectedKey.value = null
    publishSource(src)

    const el = srcElFor(src.key)
    const size = ghostSizeFor(el)
    const r = el?.getBoundingClientRect()
    ghostPickup = r ? { dx: r.left + r.width / 2 - e.clientX, dy: r.top + r.height / 2 - e.clientY } : null
    // The finger stays on the spot it grabbed; a card grabbed by its price
    // strip still keeps the finger on the ghost (which is the portrait only).
    const half = size * 0.5
    const cl = (v: number): number => Math.round(Math.max(-half, Math.min(half, v)))
    ghostGrab = ghostPickup ? { dx: cl(ghostPickup.dx), dy: cl(ghostPickup.dy) } : { dx: 0, dy: 0 }
    ghostPos = { x: e.clientX, y: e.clientY }
    ghost.value = {
      key: src.key,
      unit: src.kind === 'owned' ? { family: src.unit.family, rank: src.unit.rank } : (src.offer.unit ? { ...src.offer.unit } : null),
      relic: src.kind === 'offer' ? (src.offer.relic ?? null) : null,
      size
    }
    collectRects()
    // The sell zone only renders once the drag has begun — measure again.
    void nextTick(() => requestAnimationFrame(collectRects))
    playSound('ui-tap', 0.022)
    haptic('tick')
    return true
  }

  const moveDrag = (x: number, y: number): void => {
    ghostPos = { x, y }
    writeGhost()
    if (performance.now() - rectsAt > 180) collectRects()
    const key = targetUnder(x, y)
    const intent = g?.src ? resolveDropIntent(g.src, key, board()) : null
    if (hoverDrop.value !== key) hoverDrop.value = key
    if (hoverIntent.value !== intent) hoverIntent.value = intent
  }

  /** The ghost glides back to its source and fades (nothing happened / refused). */
  const returnGhost = (key: string): void => {
    const outer = ghostEl
    const inner = ghostInner
    const r = srcElFor(key)?.getBoundingClientRect()
    if (!outer || !inner || !r || reducedMotion()) {
      ghost.value = null
      return
    }
    outer.style.transition = 'transform 0.2s cubic-bezier(0.3, 0.9, 0.4, 1)'
    outer.style.transform = `translate3d(${r.left + r.width / 2}px, ${r.top + r.height / 2}px, 0)`
    inner.style.setProperty('--oy', '0px')
    inner.style.setProperty('--gs', '1')
    inner.style.opacity = '0.4'
    const mine = ghost.value
    window.setTimeout(() => { if (ghost.value === mine) ghost.value = null }, 210)
  }

  /** A successful drop: the ghost dissolves where it was released. */
  const dropGhost = (): void => {
    const inner = ghostInner
    if (!inner || reducedMotion()) {
      ghost.value = null
      return
    }
    inner.style.transition = 'opacity 0.09s linear, scale 0.09s ease-in'
    inner.style.opacity = '0'
    const mine = ghost.value
    window.setTimeout(() => { if (ghost.value === mine) ghost.value = null }, 95)
  }

  const endDrag = (x: number, y: number, cancelled: boolean): void => {
    if (!g?.src) return
    const src = g.src
    const key = cancelled ? null : targetUnder(x, y)
    const intent = cancelled ? null : resolveDropIntent(src, key, board())
    resetDragState()
    if (!key || intent === null) {
      returnGhost(src.key)
      // Let go on the arena ground, out of every pad's reach: point at the pads
      // (a skill: at the skill bar).
      // (A line unit let go there is a "never mind": it simply goes home.)
      const fromLine = src.kind === 'owned' && src.loc.zone === 'line'
      if (!cancelled && !key && !fromLine && inLineArea(x, y)) {
        const skill = src.kind === 'offer' && src.offer.kind !== 'unit' && src.offer.relic !== 'soulPact'
        showTip(srcElFor(src.key), '', t(skill ? 'legion.drop.skillSlot' : 'legion.drop.onPad'))
      }
      return
    }
    if (intent === 'invalid') {
      returnGhost(src.key)
      deny(src.key)
      explainRefusal(src, key)
      return
    }
    const ok = execute(src.key, key, intent, 'drag')
    if (ok) dropGhost()
    else {
      returnGhost(src.key)
      deny(src.key)
    }
  }

  // ── Taps ──
  const applySelection = (key: string): void => {
    const src = sourceFromKey(key, board())
    if (!src) return
    selectedKey.value = key
    publishSource(src)
    playSound('ui-tap', 0.022)
    haptic('tick')
    const el = srcElFor(key)
    if (el) opts.onSelect?.(key, el)
  }

  const tap = (tappedKey: string | null): void => {
    const b = board()
    const out = resolveTap(selectedKey.value, tappedKey, b)
    switch (out.kind) {
      case 'none':
        return
      case 'select': {
        // Bench unit lifted, another bench unit tapped: it re-selects, but the
        // tap may have been meant as a fusion.
        const from = sourceFromKey(selectedKey.value, b)
        const onto = sourceFromKey(out.key, b)
        applySelection(out.key)
        if (from?.kind === 'owned' && onto?.kind === 'owned') {
          // Once per pair and shop: going through the bench tap by tap is
          // also how a player reads the units' stats, which this tip covers.
          const pair = `${legion.run.value.seed}:${legion.round.value}:${[from.key, onto.key].sort().join()}`
          if (tapPairTold !== pair && explainFuse(from.unit, onto.unit, out.key, false, true)) tapPairTold = pair
        }
        return
      }
      case 'deselect':
        clearSelection()
        return
      case 'deny': {
        deny(out.key)
        const lifted = sourceFromKey(selectedKey.value, b)
        if (lifted && tappedKey) explainRefusal(lifted, tappedKey)
        if (!out.keep) clearSelection()
        return
      }
      case 'drop': {
        clearSelection()
        resetDragState()
        if (!execute(out.from, out.to, out.intent, 'tap')) deny(out.from)
        return
      }
      case 'buy': {
        clearSelection()
        const key = `shop-${out.index}`
        const offered = b.offers[out.index]?.unit
        const ok = run({ origin: 'tap', from: key, to: null, intent: 'buyDefault', unit: offered ? { ...offered } : null }, () => legion.buy(out.index, undefined, tapOnBuyButton ? 'button' : 'tap'))
        if (!ok) {
          deny(key)
          const o = b.offers[out.index]
          if (o && b.gold < o.cost) explain('gold', srcElFor(key))
        }
        return
      }
      case 'buyRelic': {
        clearSelection()
        const key = `shop-${out.index}`
        const ok = run({ origin: 'tap', from: key, to: 'relics', intent: 'buyRelic' }, () => legion.buyRelic(out.index))
        if (!ok) {
          deny(key)
          const src = sourceFromKey(key, b)
          const reason = src ? refusalReason(src, 'relics', b) : null
          if (reason) explain(reason, srcElFor(key))
        }
        return
      }
    }
  }

  // ── Pointer events ──
  /** Drop the next click on `el` (within ~0.8 s): the browser moved a tap
   *  there that the pipeline has already handled as something else. */
  const swallowClickOn = (el: Element): void => {
    const off = (): void => {
      window.removeEventListener('click', onClick, true)
      window.clearTimeout(timer)
    }
    const onClick = (ev: MouseEvent): void => {
      off()
      if (ev.target instanceof Node && el.contains(ev.target)) {
        ev.stopImmediatePropagation()
        ev.preventDefault()
      }
    }
    const timer = window.setTimeout(off, 800)
    window.addEventListener('click', onClick, true)
  }

  const onDown = (e: PointerEvent): void => {
    note()
    if (g) return // one finger at a time
    if (e.pointerType === 'mouse' && e.button !== 0) {
      clearSelection()
      return
    }
    let target = e.target as Element | null
    const root = rootRef.value
    if (!target || !root || !root.contains(target)) return
    // Touch retargeting: Chrome hands a touch that lands on a card body to the
    // freeze badge beside it (a real button) — and moves the click onto the
    // badge too, so a tap meant to BUY froze the card. Pointer events keep the
    // finger's true position: when what is really under it is not the control
    // nested in the card, the press belongs to what is (the card body, a
    // neighbour card…) and the moved click is dropped. Only controls INSIDE a
    // drag source — elsewhere the browser's fat-finger help stays as it is.
    if (e.pointerType !== 'mouse') {
      const nested = target.closest('button, a, input, select, [data-no-drag]')
      if (nested && nested.closest('[data-drag-src]')) {
        const real = document.elementFromPoint(e.clientX, e.clientY)
        if (real && root.contains(real) && !nested.contains(real)) {
          swallowClickOn(nested)
          target = real
        }
      }
    }
    // Real controls inside a card (the freeze toggle) keep their own click.
    const control = target.closest('button, a, input, select, [data-no-drag]')
    const srcEl = target.closest<HTMLElement>('[data-drag-src]')
    const dropEl = target.closest<HTMLElement>('[data-drop]')
    if (control && (!srcEl || srcEl.contains(control))) {
      // A control (FIGHT, reroll, settings, freeze…) — never a drag. A tap on a
      // control outside the shop cards also puts a lifted unit down.
      if (!srcEl && !dropEl) clearSelection()
      return
    }
    const touch = e.pointerType !== 'mouse'
    g = {
      pointerId: e.pointerId,
      touch,
      startX: e.clientX,
      startY: e.clientY,
      srcKey: srcEl?.dataset.dragSrc ?? null,
      dropKey: dropEl?.dataset.drop ?? null,
      dragging: false,
      longPressed: false,
      onBuyBtn: !!target.closest('[data-buy-btn]'),
      src: null
    }
    if (srcEl) {
      // Stops image drag, text selection and the emulated mouse events.
      e.preventDefault()
      if (opts.onLongPress) {
        const key = g.srcKey!
        longTimer = window.setTimeout(() => {
          if (!g || g.dragging || g.srcKey !== key) return
          g.longPressed = true
          opts.onLongPress?.(key, srcEl)
        }, LONG_PRESS_MS)
      }
    }
    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
  }

  const onMove = (e: PointerEvent): void => {
    if (!g || e.pointerId !== g.pointerId) return
    note()
    if (!g.dragging) {
      const slop = g.touch ? TAP_SLOP_TOUCH : TAP_SLOP_MOUSE
      if (Math.hypot(e.clientX - g.startX, e.clientY - g.startY) < slop) return
      if (!g.srcKey || !startDrag(e)) {
        // Moved off a non-draggable: this gesture is no longer a tap either.
        if (!g.srcKey) g.dropKey = null
        window.clearTimeout(longTimer)
        return
      }
    }
    e.preventDefault()
    moveDrag(e.clientX, e.clientY)
  }

  const finishGesture = (): void => {
    window.clearTimeout(longTimer)
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
    g = null
  }

  const onUp = (e: PointerEvent): void => {
    if (!g || e.pointerId !== g.pointerId) return
    note()
    const gest = g
    finishGesture()
    if (gest.dragging) {
      e.preventDefault()
      g = gest
      endDrag(e.clientX, e.clientY, false)
      g = null
      return
    }
    if (gest.longPressed) return
    const moved = Math.hypot(e.clientX - gest.startX, e.clientY - gest.startY) > (gest.touch ? TAP_SLOP_TOUCH : TAP_SLOP_MOUSE) * 2
    if (moved) return
    // A press that began on a card's Buy button (`data-buy-btn`) is the same tap — the card buys —
    // only counted apart for the analytics.
    tapOnBuyButton = gest.onBuyBtn
    try { tap(gest.srcKey ?? gest.dropKey) } finally { tapOnBuyButton = false }
  }

  const onCancel = (e: PointerEvent): void => {
    if (!g || e.pointerId !== g.pointerId) return
    const gest = g
    finishGesture()
    if (gest.dragging) {
      g = gest
      endDrag(e.clientX, e.clientY, true)
      g = null
    }
  }

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') clearSelection()
  }

  /** Abort whatever the pointer is doing (phase change, unmount). */
  const cancel = (): void => {
    if (g?.dragging && g.src) {
      const key = g.src.key
      finishGesture()
      resetDragState()
      returnGhost(key)
    } else {
      finishGesture()
    }
    selectedKey.value = null
    resetDragState()
  }

  // Leaving the shop (FIGHT) drops any lift; a selection whose unit vanished
  // (merged away by a lesson-driven action, sold…) is dropped too.
  watch(() => legion.phase.value, (p) => { if (p !== 'shop') cancel() })
  watch(
    () => [legion.bench.value, legion.line.value, legion.offers.value] as const,
    () => {
      const k = selectedKey.value
      if (k && !sourceFromKey(k, board())) clearSelection()
    }
  )

  onMounted(() => {
    rootRef.value?.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
  })
  onBeforeUnmount(() => {
    rootRef.value?.removeEventListener('pointerdown', onDown)
    window.removeEventListener('keydown', onKey)
    cancel()
    ghost.value = null
  })

  return { cancel, execute, board }
}
