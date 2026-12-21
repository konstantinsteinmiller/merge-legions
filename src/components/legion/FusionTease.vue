<script setup lang="ts">
/**
 * Idea 8 of the 0.6.1 event analysis (owner 2026-12-21, an "unsure" experiment): a fusion
 * silhouette medallion. When the player's line (or bench) holds both parent families of a
 * fusion they have not found yet, a small painted plate slides out over the arena —
 * "[Ember] + [Frost] = [dark Frostfire] ?" — for a few seconds, once per fusion per profile.
 * The Codex keeps the slot as a silhouette already.
 *
 * The first run meets it from round 6 at the earliest (owner: after round 5 has introduced
 * the cross-family merge itself); later runs from the round cross-merges open.
 * Painted parts: Egg Snap's sign plank and round number pill (images/legion/ui/snap/);
 * the family medals of the trait chips.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import useLegionRun from '@/use/useLegionRun'
import IngredientUnit from '@/components/organisms/IngredientUnit.vue'
import { FAMILIES, FUSION_ORDER, type FamilyId } from '@/game/legion/families'
import { CROSS_MERGE_FROM_ROUND } from '@/game/legion/shop'
import { shippedSrc } from '@/use/useArtOverrides'
import { getState, setState } from '@/use/useEpicState'
import { LEGION_TEASES_KEY } from '@/keys'
import { emitLegionEvent } from '@/game/legion/events'
import { familyName } from '@/components/legion/meta/metaText'
import { isAnyModalOpen } from '@/use/useModalState'
import { activeReveal } from '@/use/useTierReveal'
import { dragActive } from '@/use/useLegionDragState'

/** Owner 2026-12-21: never before round 6 of the first run. */
const FUSION_TEASE_FIRST_RUN_ROUND = 6
const SHOW_MS = 6500
const DELAY_MS = 1400

const i18n = useI18n()
const { t } = i18n
const legion = useLegionRun()

const plankArt = shippedSrc('images/legion/ui/snap/sign-plank.webp')
const discArt = shippedSrc('images/legion/ui/snap/number-pill.webp')
const medalFor = (f: FamilyId): string | null => shippedSrc(`images/legion/ui/families/${f}.webp`)

const teased = (): string[] => {
  const raw = getState<unknown>(LEGION_TEASES_KEY, [])
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []
}

/** The fusion to tease now, or null. */
const candidate = computed<FamilyId | null>(() => {
  const run = legion.run.value
  if (run.phase !== 'shop' || run.showOff) return null
  const from = run.runIndex === 1 ? FUSION_TEASE_FIRST_RUN_ROUND : CROSS_MERGE_FROM_ROUND
  if (run.round < from) return null
  const owned = new Set<FamilyId>()
  for (const u of [...run.line, ...run.bench]) if (u) owned.add(u.family)
  const seen = new Set(legion.profile.value.discovered)
  const done = new Set(teased())
  for (const id of FUSION_ORDER) {
    const f = FAMILIES[id]
    if (!f.parents || done.has(`fusion:${id}`)) continue
    if (f.forms.some((tier) => seen.has(tier))) continue
    if (f.parents.every((p) => owned.has(p))) return id
  }
  return null
})

const shown = ref<FamilyId | null>(null)
let showTimer = 0
let hideTimer = 0
const hide = (): void => {
  window.clearTimeout(hideTimer)
  shown.value = null
}
watch(candidate, (id) => {
  window.clearTimeout(showTimer)
  if (!id || shown.value) return
  showTimer = window.setTimeout(() => {
    if (candidate.value !== id || isAnyModalOpen.value || activeReveal.value || dragActive.value) return
    shown.value = id
    setState(LEGION_TEASES_KEY, [...teased(), `fusion:${id}`])
    emitLegionEvent({ type: 'fusionTease', fusion: id, round: legion.round.value })
    hideTimer = window.setTimeout(hide, SHOW_MS)
  }, DELAY_MS)
}, { immediate: true })
watch(() => legion.phase.value, (p) => { if (p !== 'shop') hide() })
onBeforeUnmount(() => { window.clearTimeout(showTimer); window.clearTimeout(hideTimer) })

const view = computed(() => {
  const id = shown.value
  if (!id) return null
  const f = FAMILIES[id]
  const [a, b] = f.parents!
  return {
    tier: f.forms[1]!,
    color: f.color,
    parents: [a, b].map((p) => ({ id: p, medal: medalFor(p), color: FAMILIES[p].color, name: familyName(i18n, p) })),
    aria: t('legion.fusionTease.aria', { a: familyName(i18n, a), b: familyName(i18n, b) })
  }
})
</script>

<template lang="pug">
  Transition(name="ft")
    button.fusion-tease(
      v-if="view"
      type="button"
      :aria-label="view.aria"
      :style="{ '--fc': view.color, ...(plankArt ? { backgroundImage: `url(${plankArt})` } : {}) }"
      :class="{ 'is-painted': !!plankArt }"
      @click="hide"
    )
      span.ft-row(aria-hidden="true")
        template(v-for="(p, k) in view.parents" :key="p.id")
          span.ft-op.game-text(v-if="k === 1") +
          span.ft-medal(:style="{ '--pc': p.color }")
            img(v-if="p.medal" :src="p.medal" alt="" draggable="false")
            span.ft-medal__dot(v-else)
        span.ft-op.game-text =
        span.ft-disc(:style="discArt ? { backgroundImage: `url(${discArt})` } : undefined")
          span.ft-sil
            IngredientUnit(:tier="view.tier" :still="true" :bare="true")
          span.ft-q.game-text ?
      span.ft-caption.game-text {{ t('legion.fusionTease.caption') }}
</template>

<style scoped lang="sass">
.fusion-tease
  position: relative
  display: flex
  flex-direction: column
  align-items: center
  gap: 2px
  padding: 8px 20px 9px
  border: 0
  cursor: pointer
  // Egg Snap's painted sign plank, stretched; dark wood without the art
  background: #4a2c14 center / 100% 100% no-repeat
  border-radius: 12px
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.45)
  pointer-events: auto
  -webkit-tap-highlight-color: transparent
  &.is-painted
    background-color: transparent
    box-shadow: none
    filter: drop-shadow(0 6px 10px rgba(0, 0, 0, 0.45))
.ft-row
  display: flex
  align-items: center
  gap: 5px
.ft-medal
  width: clamp(26px, 7vmin, 38px)
  height: clamp(26px, 7vmin, 38px)
  display: grid
  place-items: center
  img
    width: 100%
    height: 100%
    object-fit: contain
.ft-medal__dot
  width: 70%
  height: 70%
  border-radius: 50%
  background: var(--pc)
  box-shadow: 0 0 0 2px #1a0d05
// cream operators with an ink outline
.ft-op, .ft-q, .ft-caption
  color: #fff1c8
  font-weight: 900
  text-shadow: 1.5px 0 0 #1a0d05, -1.5px 0 0 #1a0d05, 0 1.5px 0 #1a0d05, 0 -1.5px 0 #1a0d05, 1px 1px 0 #1a0d05, -1px 1px 0 #1a0d05, 1px -1px 0 #1a0d05, -1px -1px 0 #1a0d05
.ft-op
  font-size: clamp(14px, 4vmin, 20px)
.ft-disc
  position: relative
  width: clamp(40px, 11vmin, 58px)
  height: clamp(40px, 11vmin, 58px)
  display: grid
  place-items: center
  background: radial-gradient(circle, #3a2414 55%, #c08a3a 58%, #6a4a20 70%) center / 100% 100% no-repeat
  border-radius: 50%
.ft-sil
  width: 66%
  height: 66%
  // the fusion as a dark shape with a rim of its colour
  filter: brightness(0) drop-shadow(0 0 2px var(--fc)) drop-shadow(0 0 6px var(--fc))
  > :first-child
    width: 100%
    height: 100%
.ft-q
  position: absolute
  right: 8%
  bottom: 4%
  font-size: clamp(14px, 4vmin, 20px)
  color: #ffd84a
.ft-caption
  font-size: clamp(9px, 2.4vmin, 12px)
  letter-spacing: 0.03em
  white-space: nowrap
.ft-enter-active
  transition: transform 0.45s cubic-bezier(0.3, 1.5, 0.5, 1), opacity 0.25s ease
.ft-leave-active
  transition: transform 0.3s ease-in, opacity 0.3s ease
.ft-enter-from
  opacity: 0
  transform: translateY(-14px) scale(0.85)
.ft-leave-to
  opacity: 0
  transform: translateY(-10px) scale(0.92)
@media (prefers-reduced-motion: reduce)
  .ft-enter-active, .ft-leave-active
    transition: opacity 0.2s ease
  .ft-enter-from, .ft-leave-to
    transform: none
</style>
