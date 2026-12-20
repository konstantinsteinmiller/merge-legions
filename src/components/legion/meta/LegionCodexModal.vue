<script setup lang="ts">
/**
 * The Legion Codex (GDD §7): the 50 forms by family — portraits for every tier
 * in `profile.discovered`, silhouettes otherwise. Each family row carries its
 * trait lines and a found/total count; tapping a form names it (or hints how
 * to reach it). Locked families show when they join the pool.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import FModal from '@/components/molecules/FModal.vue'
import IngredientUnit from '@/components/organisms/IngredientUnit.vue'
import useLegionRun from '@/use/useLegionRun'
import { ALL_FAMILY_ORDER, FAMILIES, ALL_FORM_TIERS, familyOfTier, minRank, type FamilyId } from '@/game/legion/families'
import { FAMILY_UNLOCK_RULES } from '@/game/legion/profile'
import { familyName, formName, traitLine } from '@/components/legion/meta/metaText'
import useSounds from '@/use/useSound'
import UnitStatGrid from '@/components/legion/UnitStatGrid.vue'
import { unitStatLines } from '@/use/unitStatLines'
/** The painted family medallions (trait chips, battle chips, codex heads). */
// a fusion line has no painted medal: its first form's portrait stands in
const medalFor = (f: FamilyId): string | null => shippedSrc(`images/legion/ui/families/${f}.webp`)
  ?? (FAMILIES[f].parents ? shippedSrc(`images/units/fighter-${FAMILIES[f].forms[1]}.webp`) : null)
import { artSrc, shippedSrc } from '@/use/useArtOverrides'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ (e: 'update:modelValue', v: boolean): void }>()

const i18n = useI18n()
const { t } = i18n
const { playSound } = useSounds()
/** The painted padlock (`icon-padlock`) once it lands; the SVG until then. */
const lockArt = computed(() => artSrc('icon-padlock'))
const legion = useLegionRun()

const isOpen = computed({
  get: () => props.modelValue,
  set: (v: boolean) => emit('update:modelValue', v)
})

const discovered = computed(() => new Set(legion.profile.value.discovered))
const total = ALL_FORM_TIERS.length
const found = computed(() => ALL_FORM_TIERS.filter((tier) => discovered.value.has(tier)).length)

const unlockHint = (id: FamilyId): string => {
  const rule = FAMILY_UNLOCK_RULES.find((r) => r.id === id)
  if (!rule) return ''
  if (rule.trophies !== null && rule.runs !== null) return t('legionMeta.codex.unlockRunsOrTrophies', { runs: rule.runs, n: rule.trophies })
  if (rule.trophies !== null) return t('legionMeta.codex.unlockTrophies', { n: rule.trophies })
  return ''
}

const rows = computed(() => ALL_FAMILY_ORDER.map((id) => {
  const fam = FAMILIES[id]
  const lo = minRank(id)
  const forms = fam.forms.slice(lo - 1).map((tier, i) => ({ tier, rank: i + lo, found: discovered.value.has(tier) }))
  const owned = legion.profile.value.unlockedFamilies
  // A fusion line opens with both of its families; its hint says how it is made.
  const unlocked = fam.parents ? fam.parents.every((p) => owned.includes(p)) : owned.includes(id)
  const fusionHint = fam.parents ? t('legionMeta.codex.fusionHint', { a: familyName(i18n, fam.parents[0]), b: familyName(i18n, fam.parents[1]) }) : ''
  return {
    id,
    name: familyName(i18n, id),
    color: fam.color,
    deep: fam.colorDeep,
    forms,
    count: forms.filter((f) => f.found).length,
    unlocked,
    hint: fam.parents ? fusionHint : unlocked ? '' : unlockHint(id),
    fusion: !!fam.parents,
    l2: traitLine(i18n, id, 2),
    l4: traitLine(i18n, id, 4),
    l5: traitLine(i18n, id, 5)
  }
}))

const selected = ref<number | null>(null)
watch(isOpen, (v) => { if (!v) selected.value = null })

const detail = computed(() => {
  const tier = selected.value
  if (tier === null) return null
  const fr = familyOfTier(tier)
  if (!fr) return null
  const isFound = discovered.value.has(tier)
  const lo = minRank(fr.family)
  const prev = fr.rank > lo ? FAMILIES[fr.family].forms[fr.rank - 2]! : null
  const parents = FAMILIES[fr.family].parents
  return {
    tier,
    found: isFound,
    name: isFound ? formName(i18n, tier) : '???',
    family: familyName(i18n, fr.family),
    color: FAMILIES[fr.family].color,
    rank: fr.rank,
    // Its numbers and the family's identity (owner 2026-12-20) — once found.
    stats: isFound ? unitStatLines({ family: fr.family, rank: fr.rank }, i18n.locale.value, t) : null,
    role: t(`legionMeta.codex.role.${fr.family}`),
    hint: isFound
      ? t('legionMeta.codex.rank', { n: fr.rank })
      : prev !== null
        ? t('legionMeta.codex.mergeHint', { name: discovered.value.has(prev) ? formName(i18n, prev) : '???' })
        : parents
          ? t('legionMeta.codex.fusionHint', { a: familyName(i18n, parents[0]), b: familyName(i18n, parents[1]) })
          : t('legionMeta.codex.buyHint')
  }
})

const pick = (tier: number): void => {
  selected.value = selected.value === tier ? null : tier
  playSound('ui-tap', 0.025)
}
</script>

<template lang="pug">
  FModal(v-model="isOpen" :title="t('battle.codex.title')")
    div.codex
      //- Summary + selection detail
      div.codex__top
        div.codex__summary
          span.codex__count.game-text {{ t('legionMeta.codex.found', { n: found, total }) }}
          div.codex__bar
            div.codex__fill(:style="{ width: (found / total * 100) + '%' }")
        Transition(name="codex-detail" mode="out-in")
          div.codex__detail(v-if="detail" :key="detail.tier" :style="{ '--fc': detail.color }")
            div.codex__detail-portrait(:class="{ 'is-silhouette': !detail.found }")
              IngredientUnit(:tier="detail.tier" :still="true" :bare="true")
            div.codex__detail-text
              span.codex__detail-name.game-text {{ detail.name }}
              span.codex__detail-sub.game-text {{ detail.family }} · {{ detail.hint }}
              span.codex__detail-role {{ detail.role }}
              UnitStatGrid.codex__detail-stats(v-if="detail.stats" :stats="detail.stats" :compact="true")
          div.codex__detail.codex__detail--hint.game-text(v-else key="hint") {{ t('legionMeta.codex.tapHint') }}

      //- Family rows
      div.codex__family(
        v-for="row in rows"
        :key="row.id"
        :class="{ 'is-locked': !row.unlocked }"
        :style="{ '--fc': row.color, '--fcd': row.deep }"
      )
        div.codex__family-head
          img.codex__medal(v-if="medalFor(row.id)" :src="medalFor(row.id) ?? undefined" alt="" draggable="false")
          span.codex__chip(v-else aria-hidden="true")
          span.codex__family-name.game-text {{ row.name }}
          span.codex__family-count.game-text {{ row.count }}/{{ row.forms.length }}
          span.codex__fusion.game-text(v-if="row.fusion") {{ row.hint }}
          span.codex__lock.game-text(v-else-if="!row.unlocked")
            img.codex__lock-art(v-if="lockArt" :src="lockArt" alt="" draggable="false")
            svg(v-else viewBox="0 0 24 24" aria-hidden="true")
              path(d="M7 10V7a5 5 0 0 1 10 0v3h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h1Zm2 0h6V7a3 3 0 0 0-6 0v3Z" fill="currentColor")
            | {{ row.hint }}
        div.codex__traits(v-if="row.l2 || row.l4")
          span(v-if="row.l2")
            b 2
            | {{ row.l2 }}
          span(v-if="row.l4")
            b 4
            | {{ row.l4 }}
          span(v-if="row.l5")
            b 5
            | {{ row.l5 }}
        div.codex__forms
          button.codex__form(
            v-for="f in row.forms"
            :key="f.tier"
            type="button"
            :class="{ 'is-found': f.found, 'is-selected': selected === f.tier }"
            :aria-label="f.found ? formName(i18n, f.tier) : t('legionMeta.codex.unknown')"
            @click="pick(f.tier)"
          )
            span.codex__portrait(:class="{ 'is-silhouette': !f.found }")
              IngredientUnit(:tier="f.tier" :still="true" :bare="true")
            //- The rank as the same diamonds every unit wears (up to four a row; 7-8 as a 4x2 block and 9+ as
            //- 5x2, so a high form never stacks three rows deep over its portrait — owner, 2026-12-17).
            span.codex__pips(aria-hidden="true" :class="{ 'is-dim': !f.found, 'is-4x2': f.rank >= 7 && f.rank <= 8, 'is-5x2': f.rank >= 9 }")
              i(v-for="n in f.rank" :key="n")
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

.codex
  display: grid
  // One family per row on a phone, two side by side once the modal is wide
  // (landscape / tablet) — a 390 px tall screen should not scroll eight rows.
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr))
  align-items: start
  gap: 0.5rem
  padding: 0.25rem 0.1rem 0.5rem
  text-align: left

.codex__top
  grid-column: 1 / -1
  position: sticky
  top: -0.5rem
  z-index: 2
  display: flex
  flex-direction: column
  gap: 0.35rem
  padding: 0.45rem 0.55rem 0.5rem
  +rk-panel

.codex__summary
  display: flex
  align-items: center
  gap: 0.6rem

.codex__count
  +rk-display-gold(0.9rem)
  white-space: nowrap

.codex__bar
  flex: 1
  height: 1.05rem
  +rk-bar-well
  display: flex
  align-items: center

.codex__fill
  height: 0.42rem
  margin: 0 0.12rem
  +rk-bar-fill
  transition: width 0.5s ease

.codex__detail
  display: flex
  align-items: center
  gap: 0.55rem
  min-height: 2.9rem

  &--hint
    justify-content: center
    min-height: 1.6rem
    font-size: 0.75rem
    opacity: 0.7

.codex__detail-portrait
  width: 2.8rem
  height: 2.8rem
  flex: 0 0 auto
  +rk-art-whole(socket)
  border-radius: 0.6rem
  background: var(--rk-socket-clear, radial-gradient(circle at 50% 40%, color-mix(in srgb, var(--fc) 40%, #22304a), #141d2c 70%))
  box-shadow: var(--rk-socket-clear, var(--rk-rim-thin))

.codex__detail-text
  display: flex
  flex-direction: column
  min-width: 0
  line-height: 1.15

.codex__detail-name
  +rk-display(0.95rem)

.codex__detail-sub
  font-size: 0.7rem
  color: color-mix(in srgb, var(--fc) 70%, #fff)

.codex__detail-role
  margin-top: 0.1rem
  font-size: 0.68rem
  opacity: 0.85

.codex__detail-text
  flex: 1 1 auto

.codex__family
  position: relative
  container: codex-card / inline-size
  padding: 0.45rem 0.55rem 0.55rem
  +rk-panel
  // the family's colour as a soft wash under the slate, never the frame
  background: radial-gradient(120% 70% at 0% 0%, color-mix(in srgb, var(--fc) 26%, transparent), transparent 62%), var(--rk-grad-panel)

  &.is-locked
    filter: saturate(0.35)
    opacity: 0.8

.codex__family-head
  display: flex
  align-items: center
  gap: 0.4rem
  flex-wrap: wrap

.codex__chip
  width: 0.85rem
  height: 0.85rem
  border-radius: 50%
  background: radial-gradient(circle at 40% 35%, #fff 0 12%, var(--fc) 30%, var(--fcd) 100%)
  box-shadow: 0 0 0 0.12rem var(--rk-bronze), 0 0 0 0.2rem var(--rk-ink)
  flex: 0 0 auto

.codex__medal
  width: 1.6rem
  height: 1.6rem
  margin: -0.2rem 0
  object-fit: contain
  flex: 0 0 auto
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.6))

.codex__family-name
  +rk-display(0.92rem)
  text-transform: uppercase
  letter-spacing: 0.03em

.codex__family-count
  +rk-display(0.78rem)
  color: color-mix(in srgb, var(--fc) 75%, #fff)
  font-variant-numeric: tabular-nums

.codex__lock
  display: inline-flex
  align-items: center
  gap: 0.2rem
  margin-left: auto
  font-size: 0.65rem
  opacity: 0.85

  svg, .codex__lock-art
    width: 0.9rem
    height: 0.9rem
  .codex__lock-art
    object-fit: contain

// a fusion line says how it is made (light cream on the dark row, like the lock line)
.codex__fusion
  margin-left: auto
  max-width: 55%
  font-size: 0.62rem
  line-height: 1.15
  text-align: right
  color: #f6e7c4
  opacity: 0.9

.codex__traits
  display: flex
  flex-direction: column
  gap: 0.15rem
  margin: 0.25rem 0 0.35rem
  font-size: 0.66rem
  line-height: 1.2
  +rk-body

  b
    display: inline-flex
    align-items: center
    justify-content: center
    width: 1.1rem
    height: 1.1rem
    margin-right: 0.3rem
    border-radius: 50%
    background: radial-gradient(circle at 40% 35%, color-mix(in srgb, var(--fc) 60%, #fff), var(--fc) 60%)
    box-shadow: 0 0 0 0.1rem var(--rk-bronze-deep)
    color: var(--rk-ink)
    text-shadow: none
    font-size: 0.6rem

.codex__forms
  display: grid
  // Ten forms per family as two even rows of five (8 columns left a 2-tile
  // orphan row; owner 2026-12-14), one row of ten where the card is wide.
  grid-template-columns: repeat(5, minmax(0, 3.4rem))
  gap: 3px
@container codex-card (min-width: 36.5rem)
  .codex__forms
    grid-template-columns: repeat(10, minmax(0, 3.4rem))

.codex__form
  position: relative
  aspect-ratio: 1
  min-width: 36px
  padding: 0
  cursor: pointer
  -webkit-tap-highlight-color: transparent
  // the bench's painted socket: one look for every unit cell in the game
  +rk-art-whole(socket)
  border-radius: 0.55rem
  background: var(--rk-socket-clear, linear-gradient(180deg, #141d2c, #1f2c42))
  box-shadow: var(--rk-socket-clear, inset 0 0 0 0.1rem var(--rk-bronze-deep), inset 0 0.2rem 0.3rem rgba(0, 0, 0, 0.5))
  opacity: 0.82
  transition: transform 0.12s ease, opacity 0.12s ease, filter 0.12s ease

  &.is-found
    opacity: 1
    background: radial-gradient(circle at 50% 45%, color-mix(in srgb, var(--fc) 34%, transparent), transparent 66%), var(--rk-socket-clear, linear-gradient(180deg, #141d2c, #1f2c42))

  &.is-selected
    transform: scale(1.08)
    filter: drop-shadow(0 0 0.35rem var(--rk-rune))

  &:active
    transform: scale(0.94)

.codex__portrait
  position: absolute
  inset: 8%
  display: block

.is-silhouette
  filter: brightness(0) opacity(0.55)

.codex__pips
  position: absolute
  left: 50%
  bottom: -3px
  translate: -50% 0
  display: flex
  flex-wrap: wrap
  justify-content: center
  gap: 1.5px 2px
  // Four diamonds a row: rank 5–8 read as a 4 + n block. (max-content, or the
  // absolute box shrinks to the half-cell `left: 50%` leaves it and wraps 1/row.)
  width: max-content
  max-width: calc(4 * 5px + 3 * 2px + 6px)
  padding: 1.5px 3px
  &.is-4x2, &.is-5x2
    display: grid
    grid-template-columns: repeat(4, auto)
    max-width: none
    border-radius: 6px
  &.is-5x2
    grid-template-columns: repeat(5, auto)
    gap: 1.5px 1.5px
    padding: 1.5px 2.5px
    // five a row must stay inside the tile: slightly smaller gems
    i
      width: calc(4.2px * var(--rk-rank-gem-w, 1))
      height: calc(4.2px * var(--rk-rank-gem-h, 1))
  border-radius: 999px
  background: var(--rk-rank-capsule-clear, var(--rk-ink))
  box-shadow: var(--rk-rank-capsule-clear, 0 0 0 1px var(--rk-bronze-deep))
  // the painted bronze rank capsule (kit 17, ui-todo UI-03), else the drawn dark pill
  border-image: var(--rk-rank-capsule) 50% 24% fill / 50% 5px stretch
  i
    width: calc(5px * var(--rk-rank-gem-w, 1))
    height: calc(5px * var(--rk-rank-gem-h, 1))
    rotate: var(--rk-rank-gem-rot, 45deg)
    border-radius: var(--rk-rank-gem-radius, 1px)
    // the painted rank gem (ui-todo UI-03, the HUD pip's art): a grey gem tinted by a
    // `color` layer, its bronze setting on top, both as the mask; else the drawn diamond
    background: var(--rk-rank-gem-top, linear-gradient(transparent, transparent)), linear-gradient(var(--fc), var(--fc)), var(--rk-rank-gem-img, linear-gradient(135deg, #fff 0%, var(--fc) 40%, var(--fcd) 100%))
    background-size: 100% 100%
    background-blend-mode: normal, color, normal
    -webkit-mask: var(--rk-rank-gem-mask, none)
    mask: var(--rk-rank-gem-mask, none)
    box-shadow: 0 0 0 0.75px rgba(0, 0, 0, 0.8)
  &.is-dim
    opacity: 0.55
    i
      background: rgba(255, 255, 255, 0.45)

.codex-detail-enter-active, .codex-detail-leave-active
  transition: opacity 0.15s ease, transform 0.15s ease
.codex-detail-enter-from, .codex-detail-leave-to
  opacity: 0
  transform: translateY(3px)
</style>
