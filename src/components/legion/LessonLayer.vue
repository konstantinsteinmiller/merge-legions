<script setup lang="ts">
/**
 * LessonLayer — draws the wordless lessons (GDD §9) and the reveal-pop sparkle.
 *
 * Mounted ONCE by the scene, anywhere (it teleports itself to <body>, fixed,
 * full-screen, `pointer-events: none` all the way down — it can never eat a
 * tap). Its setup installs the lesson engine AND the progressive-reveal rules,
 * so the scene needs no other wiring.
 *
 * It is not a tutorial overlay: nothing dims, nothing blocks, there is no hand
 * and no text. The target element itself breathes (a `data-lesson-beckon`
 * attribute → the individual `scale` property, composing with its own
 * transform); around it a halo glows; for anything you drag, an arc of light
 * draws itself from source to target while a faint echo of the unit glides
 * along it. The one sentence per lesson goes to a polite live region for
 * screen readers — nothing visible.
 *
 * Targets are resolved from `[data-lesson]` anchors (see `lessons/anchors.ts`)
 * and re-measured on resize / scroll / orientation change and on a slow
 * interval, so a layout shift or a phone rotation never leaves a halo behind.
 */
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BeckonMode, LessonPlan } from '@/use/lessons/plan'
import { baseAnchor } from '@/use/lessons/plan'
import type { Box, Pt } from '@/use/lessons/geometry'
import { boxCenter } from '@/use/lessons/geometry'
import { anchorBox, clearBeckons, findAnchor, syncBeckons } from '@/use/lessons/anchors'
import { activeLesson, installLessons } from '@/use/useLessons'
import { installFeatureRevealRules, featureRevealRules } from '@/use/useFeatureRevealRules'
import { liveLessonWorld } from '@/use/lessons/runWorld'
import type { LessonWorld } from '@/use/lessons/world'
import { onLegionEvent } from '@/game/legion/events'
import { WINS_TO_CROWN } from '@/game/legion/constants'
import type { FeatureId } from '@/game/legion/types'
import LessonHalo from '@/components/legion/lessons/LessonHalo.vue'
import LessonArc from '@/components/legion/lessons/LessonArc.vue'
import LessonRipple from '@/components/legion/lessons/LessonRipple.vue'
import LessonGlint from '@/components/legion/lessons/LessonGlint.vue'
import LessonSparks from '@/components/legion/lessons/LessonSparks.vue'
import LessonZone from '@/components/legion/lessons/LessonZone.vue'
import LessonThread from '@/components/legion/lessons/LessonThread.vue'
import LessonMoment from '@/components/legion/lessons/LessonMoment.vue'
import LessonTraitGlyph from '@/components/legion/lessons/LessonTraitGlyph.vue'
import LessonTraitFx from '@/components/legion/lessons/LessonTraitFx.vue'
import LessonRankUp from '@/components/legion/lessons/LessonRankUp.vue'
import LessonFreeze from '@/components/legion/lessons/LessonFreeze.vue'
import LessonReroll from '@/components/legion/lessons/LessonReroll.vue'
import RevealBurst from '@/components/legion/lessons/RevealBurst.vue'
import useLegionText from '@/use/useLegionText'
import type { FamilyId } from '@/game/legion/types'

const props = withDefaults(defineProps<{
  /** Where the lessons read the game from (default: the live run). The dev lab passes a fake. */
  world?: () => LessonWorld | null
  /** Install the progressive-reveal rules too (the lab turns this off). */
  rules?: boolean
  /** Which features count as revealed (default: the real store; the lab fakes it). */
  visible?: (f: FeatureId) => boolean
}>(), { rules: true })

const { t } = useI18n()
const { familyName, traitDesc } = useLegionText()

// ── Install (the scene needs no wiring) ─────────────────────────────────────
const source = props.world ?? liveLessonWorld
const uninstallRules = props.rules ? installFeatureRevealRules({ world: source }) : null
const uninstallLessons = installLessons({
  world: source,
  visible: props.visible,
  // Reveal pops go first; a lesson never shares the stage with one.
  revealPending: props.rules ? () => featureRevealRules()?.pendingNow() ?? false : undefined
})

// ── Viewport + reduced motion ───────────────────────────────────────────────
const view = ref({ w: typeof window !== 'undefined' ? window.innerWidth : 390, h: typeof window !== 'undefined' ? window.innerHeight : 844 })
const reducedMq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
const reduced = ref(!!reducedMq?.matches)
const onReducedChange = (): void => { reduced.value = !!reducedMq?.matches }

// ── The lesson on screen, measured ──────────────────────────────────────────
const lesson = activeLesson
const boxes = shallowRef<Record<string, Box | undefined>>({})
/** performance.now() at the start of this exposure — every animated piece shares it. */
const epoch = ref(0)

const anchorsOf = (p: LessonPlan): string[] => {
  const out = new Set<string>()
  p.beckon?.forEach((b) => out.add(b.anchor))
  p.arcs?.forEach((a) => { out.add(a.from); out.add(a.to) })
  p.ripples?.forEach((r) => out.add(r.anchor))
  p.glints?.forEach((g) => out.add(g.anchor))
  p.sparks?.forEach((s) => out.add(s.anchor))
  p.zones?.forEach((z) => out.add(z.anchor))
  p.thread?.anchors.forEach((a) => out.add(a))
  const m = p.moment
  if (m?.kind === 'heart') out.add(m.anchor)
  if (m?.kind === 'crown') { out.add(m.from); out.add(m.to) }
  if (m?.kind === 'boss') out.add('@portal')
  if (m?.kind === 'traitGlyph') out.add(m.chip)
  if (m?.kind === 'freeze') { out.add(m.button); out.add(m.card); m.others.forEach((o) => out.add(o)) }
  if (m?.kind === 'reroll') { out.add(m.button); m.cards.forEach((o) => out.add(o)) }
  // traitFx / rankUp follow their own anchors (they move / need the pip row).
  return [...out]
}

const sameBox = (a: Box | undefined, b: Box | undefined): boolean =>
  !!a && !!b && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5

const measure = (): void => {
  if (typeof window !== 'undefined') {
    const w = window.innerWidth
    const h = window.innerHeight
    if (w !== view.value.w || h !== view.value.h) view.value = { w, h }
  }
  const l = lesson.value
  if (!l) {
    clearBeckons()
    if (Object.keys(boxes.value).length) boxes.value = {}
    return
  }
  const next: Record<string, Box | undefined> = {}
  let changed = false
  for (const name of anchorsOf(l.plan)) {
    const b = anchorBox(name) ?? undefined
    next[name] = b
    if (!sameBox(b, boxes.value[name])) changed = true
  }
  if (changed || Object.keys(next).length !== Object.keys(boxes.value).length) boxes.value = next

  // The target elements themselves breathe.
  const want = new Map<Element, BeckonMode>()
  for (const b of l.plan.beckon ?? []) {
    const mode = b.mode ?? 'breathe'
    if (mode === 'still' || reduced.value) continue
    const el = findAnchor(b.anchor)
    if (el) want.set(el, mode)
  }
  syncBeckons(want)
}

// ── Screen reader: one sentence per lesson, once per session ────────────────
const liveText = ref('')
const announced = new Set<string>()
const announce = (): void => {
  const l = lesson.value
  if (!l) return
  const variant = l.plan.moment?.kind === 'heart' && l.plan.moment.variant === 'forgiven' ? 'heartsForgiven' : l.id === 'mergeLine' ? 'merge' : l.id
  if (announced.has(variant)) return
  announced.add(variant)
  // Per-family trait lessons share one sentence each, filled with the family
  // and what its trait does (`traitOn-ember` → legionLessons.traitOn).
  const fam = /^trait(On|Fx)-(\w+)$/.exec(variant)
  if (fam) {
    const family = fam[2] as FamilyId
    const level = l.plan.moment?.kind === 'traitGlyph' ? l.plan.moment.level : 2
    liveText.value = t(`legionLessons.trait${fam[1]}`, { name: familyName(family), effect: traitDesc(family, level) })
    return
  }
  liveText.value = t(`legionLessons.${variant}`, { n: WINS_TO_CROWN })
}

// A new lesson (or new targets): restart the shared timeline and measure now,
// in the same tick Vue renders the halos — so element and halo start breathing
// in the same frame.
/** One exposure: the plan's targets + when it (re)started showing. */
const exposureKey = computed(() => (lesson.value ? `${lesson.value.key}|${lesson.value.since}` : null))
watch(exposureKey, (key) => {
  epoch.value = typeof performance !== 'undefined' ? performance.now() : Date.now()
  if (key) announce()
  measure()
}, { immediate: true })
watch(reduced, measure)

// ── Derived render lists ────────────────────────────────────────────────────
const plan = computed(() => lesson.value?.plan ?? null)
const moment = computed(() => plan.value?.moment ?? null)
const classicMoment = computed(() => {
  const m = moment.value
  return m && (m.kind === 'heart' || m.kind === 'crown' || m.kind === 'boss') ? m : null
})
/** The activation glyph's chip, measured (null until it is on screen). */
const glyphMoment = computed(() => {
  const m = moment.value
  if (!m || m.kind !== 'traitGlyph') return null
  const chip = boxes.value[m.chip]
  return chip ? { family: m.family, level: m.level, chip } : null
})
const fxMoment = computed(() => {
  const m = moment.value
  return m && m.kind === 'traitFx' ? m : null
})
const rankMoment = computed(() => {
  const m = moment.value
  return m && m.kind === 'rankUp' ? m : null
})
/** Roadmap #13: the freeze demo, once its pill and card are measured. */
const freezeMoment = computed(() => {
  const m = moment.value
  if (!m || m.kind !== 'freeze') return null
  const button = boxes.value[m.button]
  const card = boxes.value[m.card]
  if (!button || !card) return null
  return { button, card, others: m.others.map((o) => boxes.value[o]).filter((b): b is Box => !!b) }
})
/** The reroll demo, once its button and cards are measured. */
const rerollMoment = computed(() => {
  const m = moment.value
  if (!m || m.kind !== 'reroll') return null
  const button = boxes.value[m.button]
  if (!button) return null
  const cards = m.cards.map((o) => boxes.value[o]).filter((b): b is Box => !!b)
  return cards.length ? { button, cards } : null
})
const box = (name: string): Box | undefined => boxes.value[name]

// The painted arrow points at a drop SLOT, at the FIGHT button's bounce, or at
// the one thing to tap (a lone beckon with no drag to show) — never at a twin
// pair, where the ghost hand already shows the move.
const halos = computed(() => {
  const list = (plan.value?.beckon ?? []).filter((b) => b.halo !== false)
  const lone = list.length === 1 && !(plan.value?.arcs?.length)
  return list
    .map((b) => ({ ...b, box: box(b.anchor), arrow: b.mode === 'slot' || b.mode === 'bounce' || (lone && b.mode !== 'twin') }))
    .filter((b): b is typeof b & { box: Box } => !!b.box)
})
const arcs = computed(() => (plan.value?.arcs ?? [])
  .map((a) => ({ spec: a, from: box(a.from), to: box(a.to) }))
  .filter((a): a is { spec: typeof a.spec; from: Box; to: Box } => !!a.from && !!a.to))
/** Attach each spec's measured box; drop the ones not on screen. */
const withBoxes = <T extends { anchor: string }>(list: readonly T[] | undefined): (T & { box: Box })[] =>
  (list ?? []).flatMap((x) => {
    const b = box(x.anchor)
    return b ? [{ ...x, box: b }] : []
  })
const ripples = computed(() => withBoxes(plan.value?.ripples))
const glints = computed(() => withBoxes(plan.value?.glints))
const sparks = computed(() => withBoxes(plan.value?.sparks))
const zones = computed(() => withBoxes(plan.value?.zones))
const thread = computed(() => {
  const th = plan.value?.thread
  if (!th) return null
  const pts: Pt[] = th.anchors.map((a) => box(a)).filter((b): b is Box => !!b).map(boxCenter)
  return pts.length >= 2 ? { points: pts, color: th.color } : null
})

// ── Reveal-pop sparkle bursts ───────────────────────────────────────────────
// Components put `.reveal-pop` on a control as it mounts fresh; the scale pop
// is CSS on the element, the burst of stars is drawn here. Every NEW element
// wearing the class gets one burst (a remount while still fresh pops again,
// and so does its burst).
interface Burst { id: number; box: Box }
const bursts = ref<Burst[]>([])
const burstSeen = new WeakSet<Element>()
let burstSeq = 0
let scanQueued = false
const scanPops = (): void => {
  scanQueued = false
  if (typeof document === 'undefined') return
  for (const el of document.querySelectorAll('.reveal-pop')) {
    if (burstSeen.has(el)) continue
    // The pop starts at scale 0, so the bounding rect is a point at the
    // element's centre: take the SIZE from the layout box (unscaled) and the
    // centre from the rect (a centred scale never moves it).
    const r = el.getBoundingClientRect()
    const w = (el as HTMLElement).offsetWidth ?? r.width
    const h = (el as HTMLElement).offsetHeight ?? r.height
    if (w < 2 || h < 2) continue
    burstSeen.add(el)
    const cx = r.left + r.width / 2
    const cy = r.top + r.height / 2
    const id = ++burstSeq
    bursts.value = [...bursts.value, { id, box: { x: cx - w / 2, y: cy - h / 2, w, h } }]
    setTimeout(() => { bursts.value = bursts.value.filter((b) => b.id !== id) }, 1400)
  }
}
const queueScan = (): void => {
  if (scanQueued) return
  scanQueued = true
  requestAnimationFrame(scanPops)
}

// ── Lifecycle ───────────────────────────────────────────────────────────────
let measureTimer = 0
let observer: MutationObserver | null = null
let offBus: (() => void) | null = null
const onViewport = (): void => measure()

onMounted(() => {
  measureTimer = window.setInterval(() => {
    if (lesson.value) measure()
    queueScan()
  }, 400)
  window.addEventListener('resize', onViewport)
  window.addEventListener('orientationchange', onViewport)
  window.addEventListener('scroll', onViewport, { capture: true, passive: true })
  window.visualViewport?.addEventListener('resize', onViewport)
  reducedMq?.addEventListener?.('change', onReducedChange)
  // Revealed controls MOUNT (they are `v-if`-gated on featureVisible), so new
  // nodes are the signal; the slow measure tick below is the safety net.
  observer = new MutationObserver(queueScan)
  observer.observe(document.body, { subtree: true, childList: true })
  offBus = onLegionEvent((e) => { if (e.type === 'featureRevealed') setTimeout(queueScan, 30) })
  queueScan()
  measure()
})

onUnmounted(() => {
  window.clearInterval(measureTimer)
  window.removeEventListener('resize', onViewport)
  window.removeEventListener('orientationchange', onViewport)
  window.removeEventListener('scroll', onViewport, { capture: true })
  window.visualViewport?.removeEventListener('resize', onViewport)
  reducedMq?.removeEventListener?.('change', onReducedChange)
  observer?.disconnect()
  offBus?.()
  clearBeckons()
  uninstallLessons()
  uninstallRules?.()
})

/** For templates: a lesson anchor's base name (dev overlays). */
defineExpose({ measure, baseAnchor })
</script>

<template lang="pug">
  Teleport(to="body")
    div.lsn-root(aria-hidden="true")
      Transition(name="lsn-fade")
        div.lsn-lesson(v-if="lesson && plan" :key="exposureKey ?? ''" :data-lesson-active="lesson.id")
          LessonZone(v-for="z in zones" :key="'z' + z.anchor" :box="z.box" :reduced="reduced")
          LessonThread(v-if="thread" :points="thread.points" :color="thread.color" :view="view" :reduced="reduced")
          LessonHalo(v-for="h in halos" :key="'h' + h.anchor" :box="h.box" :color="h.color" :mode="h.mode" :strong="h.strong" :arrow="h.arrow" :view-h="view.h" :reduced="reduced")
          LessonRipple(v-for="r in ripples" :key="'r' + r.anchor" :box="r.box" :color="r.color" :reduced="reduced")
          LessonGlint(v-for="g in glints" :key="'g' + g.anchor" :box="g.box" :tone="g.tone" :reduced="reduced")
          LessonSparks(v-for="s in sparks" :key="'s' + s.anchor" :box="s.box" :tone="s.tone" :reduced="reduced")
          LessonArc(
            v-for="(a, i) in arcs" :key="'a' + i + a.spec.from + a.spec.to"
            :from="a.from" :to="a.to" :spec="a.spec" :view="view" :epoch="epoch" :reduced="reduced"
          )
          LessonMoment(v-if="classicMoment" :moment="classicMoment" :boxes="boxes" :view="view" :epoch="epoch" :reduced="reduced")
          LessonTraitGlyph(
            v-else-if="glyphMoment"
            :family="glyphMoment.family" :level="glyphMoment.level" :chip="glyphMoment.chip" :view="view" :reduced="reduced"
          )
          LessonTraitFx(
            v-else-if="fxMoment"
            :family="fxMoment.family" :target="fxMoment.target" :chip="fxMoment.chip" :view="view" :epoch="epoch" :reduced="reduced"
          )
          LessonRankUp(
            v-else-if="rankMoment"
            :anchor="rankMoment.anchor" :rank="rankMoment.rank" :color="rankMoment.color" :deep="rankMoment.deep" :reduced="reduced"
          )
          LessonFreeze(
            v-else-if="freezeMoment"
            :button="freezeMoment.button" :card="freezeMoment.card" :others="freezeMoment.others" :epoch="epoch" :reduced="reduced"
          )
          LessonReroll(
            v-else-if="rerollMoment"
            :button="rerollMoment.button" :cards="rerollMoment.cards" :epoch="epoch" :reduced="reduced"
          )
      RevealBurst(v-for="b in bursts" :key="'b' + b.id" :box="b.box")
    //- The lesson's sentence, for screen readers only — the screen shows it.
    div.sr-only(aria-live="polite" aria-atomic="true") {{ liveText }}
</template>

<style scoped lang="sass">
.lsn-root
  position: fixed
  inset: 0
  z-index: 48 // above the scene, below FModal (z-50) — lessons hide under modals anyway
  pointer-events: none
  overflow: hidden
  contain: layout style
  *
    pointer-events: none !important
.lsn-lesson
  position: absolute
  inset: 0

// Arrives softly; leaves at once (the hand needs the view).
.lsn-fade-enter-active
  transition: opacity 0.35s ease-out
.lsn-fade-leave-active
  transition: opacity 0.09s linear
.lsn-fade-enter-from, .lsn-fade-leave-to
  opacity: 0
</style>
