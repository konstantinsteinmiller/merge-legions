<script setup lang="ts">
/**
 * The merge chain, shown BEFORE the first merge (roadmap #1, Phase C: "the
 * core verb is never shown"): two of the unit on offer → the bigger form they
 * become. A Rune Forge plate on the arena frame's bottom edge during the shop, until
 * the `merge` lesson is learned. Since 2026-12-16 (owner) it is a banner: the headline
 * "Merge Units to rank up!" on the Rune Forge plate, the chain under it. It must fit every
 * viewport and orientation: the plate never exceeds the arena's width and the headline
 * wraps (balanced) before it would overflow.
 */
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import useLegionRun from '@/use/useLegionRun'
import IngredientUnit from '@/components/organisms/IngredientUnit.vue'
import { activeLesson } from '@/use/useLessons'
import { dragActive } from '@/use/useLegionDragState'
import { runeKitSrc } from '@/use/useRuneKit'
import { familyOfTier, maxRank, portraitTier } from '@/game/legion/families'
import { onLegionEvent } from '@/game/legion/events'
import type { FamilyId, UnitRef } from '@/game/legion/types'

const { t } = useI18n()
/** Painted Rune Forge glyphs; the SVG / "+" stay as the fallback. */
const plusArt = runeKitSrc('plus')
const arrowArt = runeKitSrc('arrow')
const legion = useLegionRun()

const same = (a: UnitRef, b: UnitRef): boolean => a.family === b.family && a.rank === b.rank

/**
 * The pair to show — the SAME pair the ghost hand shows (playtest 2026-12-19: the
 * caption named one family while the hand dragged another): the unit the active
 * merge demo carries; else an owned twin pair; else a card that twins an owned
 * unit; else the first card on offer.
 */
const pick = computed<{ family: FamilyId; rank: number } | null>(() => {
  const arc = activeLesson.value?.plan.arcs?.find((a) => a.demo && !a.demo.place && a.echo?.kind === 'unit')
  const demoed = arc?.echo?.kind === 'unit' ? familyOfTier(arc.echo.tier) : null
  const owned = [...legion.line.value, ...legion.bench.value].filter((u): u is NonNullable<typeof u> => !!u)
  const offers = legion.offers.value.flatMap((o) => (o.unit && !o.sold ? [o.unit] : []))
  const u: UnitRef | undefined = demoed
    ?? owned.find((a, i) => owned.some((b, j) => j !== i && same(a, b)))
    ?? offers.find((o) => owned.some((b) => same(o, b)))
    ?? offers[0]
    ?? owned[0]
  if (!u || u.rank >= maxRank(u.family)) return null
  return { family: u.family, rank: u.rank }
})

// Retired by the run's first merge (playtest 2026-12-19: it stayed up after the
// merge it advertised and sat over the lower pads). The plate holds a beat in its
// "solved" glow so the leave reads as a tick, not a blink. The hand demos keep
// coming back through round 3 on their own (lessons `holdUntil`).
const mergedRun = ref<string | null>(null)
const solved = ref(false)
const offBus = onLegionEvent((e) => {
  if (e.type !== 'merge' || legion.phase.value !== 'shop') return
  const id = legion.run.value.runId
  if (mergedRun.value === id) return
  mergedRun.value = id
  solved.value = true
  window.setTimeout(() => { solved.value = false }, 650)
})
onBeforeUnmount(offBus)
const learned = computed(() => mergedRun.value === legion.run.value.runId)

// Out of the way while a unit is carried (the row tags use the arena's foot then),
// and in the battle-first round once its free card is merged (#16: until then the merge IS the move).
// Never from round 3 on (owner 2026-12-16): by then a player merges all the time,
// whatever the lesson store says.
const SHOW_UNTIL_ROUND = 2
// One instruction at a time (playtest 0.6.0): while a buy or deploy arc is up the
// banner steps aside, and comes back when that hint rests. A merge demo keeps it
// (the banner captions exactly that move).
// (Not in the prologue's battle-first shop: that screen stays exactly as it is — owner.)
const inPrologue = computed(() => legion.battleFirst.value && !!legion.prologueCard.value)
const otherArcUp = computed(() => !inPrologue.value && !!activeLesson.value?.plan.arcs?.some((a) => !a.once && !(a.demo && !a.demo.place)))
const show = computed(() => legion.phase.value === 'shop' && legion.round.value <= SHOW_UNTIL_ROUND && (!legion.battleFirst.value || legion.prologueCard.value) && !dragActive.value && !otherArcUp.value && (!learned.value || solved.value) && !!pick.value)
</script>

<template lang="pug">
  Transition(name="mh-solved")
    div.mh(v-if="show && pick" :class="{ 'is-solved': solved }" role="status")
      span.mh-title.game-text {{ t('legion.hint.mergeRankUp') }}
      div.mh-row(aria-hidden="true")
        IngredientUnit.mh-u(:tier="portraitTier(pick.family, pick.rank)" :still="true" :bare="true")
        img.mh-plus.mh-plus--art(v-if="plusArt" :src="plusArt" alt="" draggable="false")
        span.mh-plus(v-else) +
        IngredientUnit.mh-u(:tier="portraitTier(pick.family, pick.rank)" :still="true" :bare="true")
        img.mh-arrow.mh-arrow--art(v-if="arrowArt" :src="arrowArt" alt="" draggable="false")
        svg.mh-arrow(v-else viewBox="0 0 24 16")
          path(d="M2 8 H17 M12 2.5 L19 8 L12 13.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round")
        IngredientUnit.mh-u.mh-u--big(:tier="portraitTier(pick.family, pick.rank + 1)" :still="true" :bare="true")
</template>

<style scoped lang="sass">
.mh
  --s: clamp(20px, 8cqmin, 40px)
  display: flex
  flex-direction: column
  align-items: center
  gap: 2px
  box-sizing: border-box
  max-width: 92cqw
  padding: 4px clamp(10px, 4cqmin, 22px) 5px
  background: linear-gradient(180deg, rgba(44, 60, 88, 0.92), rgba(22, 30, 46, 0.94))
  border: 2px solid #b47a36
  border-radius: 10px
  border-image: var(--rk-hud-plate) 32% 9% fill / 10px 14px stretch
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.45)
  animation: mh-in 0.6s 0.8s cubic-bezier(0.2, 1.3, 0.4, 1) both
.mh-row
  display: flex
  align-items: center
  gap: 3px
.mh-u
  width: var(--s)
  height: var(--s)
.mh-u--big
  width: calc(var(--s) * 1.3)
  height: calc(var(--s) * 1.3)
  filter: drop-shadow(0 0 6px rgba(255, 210, 90, 0.85))
  animation: mh-pulse 1.6s ease-in-out infinite
.mh-plus
  color: #ffe2a0
  font-weight: 900
  font-size: calc(var(--s) * 0.5)
.mh-plus--art
  width: calc(var(--s) * 0.5)
  height: auto
.mh-arrow--art
  height: calc(var(--s) * 0.55)
  filter: none
.mh-arrow
  width: calc(var(--s) * 0.7)
  color: #ffd75a
  filter: drop-shadow(0 1px 0 #3a2000)
// RTL (ar): the chain row mirrors with the text, so the arrow must point left too,
// or it reads "result ← ingredients" backwards
.mh-arrow:dir(rtl)
  transform: scaleX(-1)
// The headline: forge gold on the plate, the scene's game face.
.mh-title
  max-width: 100%
  font-size: clamp(12px, 5.2cqmin, 24px)
  font-weight: 900
  line-height: 1.1
  letter-spacing: 0.03em
  text-align: center
  text-wrap: balance
  overflow-wrap: anywhere
  color: #ffe2a0
  text-shadow: 0 2px 0 #3a2000, 0 0 8px rgba(0, 0, 0, 0.6)
.mh.is-solved
  border-color: #ffe27a
  box-shadow: 0 0 18px 4px rgba(255, 220, 110, 0.75), 0 4px 10px rgba(0, 0, 0, 0.45)
  animation: mh-tick 0.45s cubic-bezier(0.3, 1.6, 0.5, 1)
  .mh-u--big
    filter: drop-shadow(0 0 10px rgba(255, 236, 150, 1))
@keyframes mh-tick
  50%
    transform: scale(1.1)
.mh-solved-leave-active
  transition: opacity 0.35s ease, transform 0.35s ease
.mh-solved-leave-to
  opacity: 0
  transform: translateY(-40%) scale(0.85)
// A narrow arena (phone portrait, the compact console): one row — the headline beside
// the chain — so the plate stays low on the arena's foot, under the back-row pads
// instead of over them (playtest 2026-12-19, 390 × 844).
@container (max-width: 500px) or (max-height: 400px)
  .mh
    --s: clamp(18px, 5.6cqmin, 24px)
    flex-direction: row
    gap: 8px
    padding: 2px 12px 3px
  .mh-title
    flex: 1 1 auto
    min-width: 0
    max-width: 58cqw
    font-size: clamp(10px, 3.1cqw, 14px)
    text-align: start
  .mh-row
    flex: none
@keyframes mh-in
  from
    opacity: 0
    transform: translateY(30%) scale(0.85)
@keyframes mh-pulse
  50%
    transform: scale(1.1)
@media (prefers-reduced-motion: reduce)
  .mh, .mh-u--big, .mh.is-solved
    animation: none
</style>
