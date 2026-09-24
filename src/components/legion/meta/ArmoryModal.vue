<script setup lang="ts">
/**
 * The Armory (GDD §7) — where WAR-CHEST gold is spent. Opened from the meta
 * corner stack (`MetaButtons`, revealed when the chest can first afford an
 * unlock or at the first run end).
 *
 * Every family and relic that is still locked, each with BOTH ways in:
 *   • buy it now — the war-chest price on a violet chest button (the missing
 *     amount under it when the chest is short);
 *   • or wait — its free route from `profile.ts` ("or free at 30 trophies",
 *     "… or after run 2") with a bar for how close the profile is.
 * A family card shows its first form on its family ring, its role and both
 * trait lines; a relic card its icon and effect.
 *
 * Buying (`useLegionMeta().buyEarlyUnlock` → core's `unlockFamily` /
 * `unlockRelic`): violet gems leave the chest badge for the card, the card
 * flips over to its unlocked face, sparks burst in its colour. Gold only buys
 * time — nothing here adds power to a fight.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import FModal from '@/components/molecules/FModal.vue'
import CoinBadge from '@/components/organisms/CoinBadge.vue'
import IconWarChest from '@/components/icons/IconWarChest.vue'
import UnitToken from '@/components/legion/UnitToken.vue'
import RelicIcon from '@/components/legion/RelicIcon.vue'
import FamilyGlyph from '@/components/legion/FamilyGlyph.vue'
import useLegionMeta from '@/use/useLegionMeta'
import { armoryItems, type ArmoryItem } from '@/game/legion/armory'
import { FAMILIES, type FamilyId } from '@/game/legion/families'
import type { RelicId } from '@/game/legion/types'
import { familyName, relicDesc, relicName, traitLine } from '@/components/legion/meta/metaText'
import { spawnCoinExplosion } from '@/use/useCoinExplosion'
import { emitConfetti, emitSparkle } from '@/use/usePrismParticles'
import { artSrc } from '@/use/useArtOverrides'
import useSounds from '@/use/useSound'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ (e: 'update:modelValue', v: boolean): void }>()

const i18n = useI18n()
const { t } = i18n
const { playSound } = useSounds()
const meta = useLegionMeta()

const isOpen = computed({
  get: () => props.modelValue,
  set: (v: boolean) => emit('update:modelValue', v)
})

const RELIC_COLOR = '#c77dff'
const lockArt = computed(() => artSrc('icon-padlock'))
const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// The list is snapshotted when the Armory opens, so a card just bought stays
// (flipped to its unlocked face) instead of vanishing from under the finger.
const snapshot = ref<ArmoryItem[]>([])
const bought = ref<Set<string>>(new Set())
const flipping = ref<Set<string>>(new Set())
const keyOf = (it: Pick<ArmoryItem, 'kind' | 'id'>): string => `${it.kind}:${it.id}`

watch(isOpen, (v) => {
  if (v) {
    snapshot.value = armoryItems(meta.legion.profile.value)
    bought.value = new Set()
    flipping.value = new Set()
  }
}, { immediate: true })

interface CardView {
  key: string
  item: ArmoryItem
  /** Typed ids for the template (a family card has `family`, a relic card `relic`). */
  family: FamilyId | null
  relic: RelicId | null
  name: string
  color: string
  role: string
  lines: { level: 2 | 4; text: string }[]
  desc: string
  free: string
  progress: number
  affordable: boolean
  missing: number
  /** The free route is already met (trophies reached mid-run): it arrives at
   *  this run's end — the Armory does not sell what is already earned. */
  freeSoon: boolean
  unlocked: boolean
  flipping: boolean
}

const freeLine = (it: ArmoryItem): string => {
  if (it.trophies !== null && it.runs !== null) return t('legionMeta.armory.freeRunsOrTrophies', { n: it.trophies, runs: it.runs })
  if (it.trophies !== null) return t('legionMeta.armory.freeTrophies', { n: it.trophies })
  return ''
}

const cards = computed<CardView[]>(() => {
  const chest = meta.coins.value
  const profile = meta.legion.profile.value
  return snapshot.value.map((it) => {
    const key = keyOf(it)
    const isFam = it.kind === 'family'
    const fam = isFam ? FAMILIES[it.id as FamilyId] : null
    const have = isFam ? profile.unlockedFamilies.includes(it.id as FamilyId) : profile.unlockedRelics.includes(it.id as RelicId)
    return {
      key,
      item: it,
      family: isFam ? it.id as FamilyId : null,
      relic: isFam ? null : it.id as RelicId,
      name: isFam ? familyName(i18n, it.id as FamilyId) : relicName(i18n, it.id as RelicId),
      color: fam?.color ?? RELIC_COLOR,
      role: fam ? t(`legionData.roles.${fam.role}`) : '',
      lines: isFam
        ? ([2, 4] as const).map((level) => ({ level, text: traitLine(i18n, it.id as FamilyId, level) })).filter((l) => !!l.text)
        : [],
      desc: isFam ? '' : relicDesc(i18n, it.id as RelicId),
      free: freeLine(it),
      progress: it.progress,
      affordable: chest >= it.price,
      missing: Math.max(0, it.price - chest),
      freeSoon: it.progress >= 1,
      unlocked: bought.value.has(key) || (have && !flipping.value.has(key)),
      flipping: flipping.value.has(key)
    }
  })
})
const groups = computed(() => [
  { id: 'families', title: t('legionMeta.armory.families'), list: cards.value.filter((c) => c.family) },
  { id: 'relics', title: t('legionMeta.features.relics'), list: cards.value.filter((c) => c.relic) }
].filter((g) => g.list.length))

// ─── Buying ──────────────────────────────────────────────────────────────────
const walletRef = ref<InstanceType<typeof CoinBadge> | null>(null)
const cardEls = new Map<string, HTMLElement>()
const setCardEl = (key: string, el: unknown): void => {
  if (el instanceof HTMLElement) cardEls.set(key, el)
  else cardEls.delete(key)
}

const burst = (key: string, color: string): void => {
  const r = cardEls.get(key)?.getBoundingClientRect()
  if (!r) return
  const x = r.left + r.width * 0.22
  const y = r.top + r.height / 2
  emitSparkle(x, y, color, reducedMotion ? 5 : 18)
  emitSparkle(x, y, '#fff7b0', reducedMotion ? 3 : 10)
  if (!reducedMotion) emitConfetti(x, y, 16, 1.05)
}

const onBuy = (c: CardView, ev: MouseEvent): void => {
  if (c.unlocked || c.flipping || c.freeSoon) return
  if (!c.affordable) {
    playSound('ui-deny', 0.025)
    const el = ev.currentTarget as HTMLElement | null
    el?.animate?.([{ translate: '0 0' }, { translate: '-4px 0' }, { translate: '4px 0' }, { translate: '0 0' }], { duration: 260 })
    return
  }
  const ok = meta.buyEarlyUnlock(c.item.kind, c.item.id as FamilyId & RelicId)
  if (!ok) { playSound('ui-deny', 0.025); return }
  playSound('chest-open', 0.05)
  // Violet gems leave the war chest for the card.
  const src = walletRef.value?.rootEl
  const dst = ev.currentTarget as HTMLElement | null
  if (src && dst) spawnCoinExplosion({ sourceEl: src, targetEl: dst, count: 12, burstRadius: 60, sound: null, variant: 'warChest' })
  // The card flips over: turned away at the halfway point, it comes back unlocked.
  flipping.value = new Set([...flipping.value, c.key])
  const half = reducedMotion ? 0 : 320
  window.setTimeout(() => {
    bought.value = new Set([...bought.value, c.key])
    playSound('card-flip', 0.035)
  }, half)
  window.setTimeout(() => {
    const next = new Set(flipping.value)
    next.delete(c.key)
    flipping.value = next
    playSound('feature-reveal', 0.045)
    burst(c.key, c.color)
  }, half * 2 + 40)
}
</script>

<template lang="pug">
  FModal(v-model="isOpen" :title="t('legionMeta.armory.title')")
    div.armory
      div.armory__head
        p.armory__lead.game-text {{ t('legionMeta.armory.lead') }}
        CoinBadge(ref="walletRef" variant="chest")

      p.armory__empty.game-text(v-if="!cards.length") {{ t('legionMeta.armory.allUnlocked') }}

      template(v-for="group in groups" :key="group.id")
        section.armory__section
          h3.armory__title.game-text {{ group.title }}
          div.armory__grid
            div.arm-card(
              v-for="c in group.list"
              :key="c.key"
              :ref="(el) => setCardEl(c.key, el)"
              :class="[`arm-card--${c.item.kind}`, { 'is-unlocked': c.unlocked, 'is-flipping': c.flipping, 'is-poor': !c.affordable && !c.unlocked && !c.freeSoon }]"
              :style="{ '--cc': c.color }"
            )
              div.arm-card__in
                div.arm-card__art
                  UnitToken(v-if="c.family" :family="c.family" :rank="1" :still="true")
                  div.arm-card__relic(v-else-if="c.relic")
                    RelicIcon(:relic="c.relic")
                  span.arm-card__lock(v-if="!c.unlocked" aria-hidden="true")
                    img(v-if="lockArt" :src="lockArt" alt="" draggable="false")
                    svg(v-else viewBox="0 0 24 24")
                      path(d="M7 10V7a5 5 0 0 1 10 0v3h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h1Zm2 0h6V7a3 3 0 0 0-6 0v3Z" fill="#e8ecf5" stroke="#0f1a30" stroke-width="1.2")
                  span.arm-card__check(v-else aria-hidden="true")
                    svg(viewBox="0 0 24 24")
                      circle(cx="12" cy="12" r="11" fill="#10a35a" stroke="#b6ffd9" stroke-width="1.5")
                      path(d="M6.5 12.5 l3.5 3.5 l7.5 -8" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round")
                div.arm-card__body
                  div.arm-card__name.game-text
                    FamilyGlyph.arm-card__glyph(v-if="c.family" :family="c.family")
                    span {{ c.name }}
                    span.arm-card__role(v-if="c.role") {{ c.role }}
                  ul.arm-card__lines(v-if="c.lines.length")
                    li(v-for="l in c.lines" :key="l.level")
                      b.arm-card__lv {{ l.level }}
                      span {{ l.text }}
                  p.arm-card__desc(v-else-if="c.desc") {{ c.desc }}
                  div.arm-card__free(v-if="!c.unlocked && c.free" :class="{ 'is-met': c.freeSoon }")
                    span.game-text {{ c.freeSoon ? t('legionMeta.armory.freeSoon') : c.free }}
                    span.arm-card__bar
                      span.arm-card__fill(:style="{ width: Math.round(c.progress * 100) + '%' }")
                  div.arm-card__done.game-text(v-if="c.unlocked") {{ t('legionMeta.runEnd.unlocked', { name: c.name }) }}
                div.arm-card__buy(v-if="!c.unlocked && !c.freeSoon")
                  button.arm-btn(
                    type="button"
                    :class="{ 'is-poor': !c.affordable }"
                    :aria-disabled="!c.affordable"
                    :aria-label="t('legionMeta.armory.buyAria', { name: c.name, n: c.item.price })"
                    @click="onBuy(c, $event)"
                  )
                    IconWarChest.arm-btn__chest
                    span.game-text {{ c.item.price }}
                  span.arm-card__missing.game-text(v-if="!c.affordable") {{ t('legionMeta.armory.missing', { n: c.missing }) }}
</template>

<style scoped lang="sass">
.armory
  display: flex
  flex-direction: column
  gap: 0.7rem
  padding: 0.1rem 0.15rem 0.6rem
  text-align: left

.armory__head
  display: flex
  align-items: center
  justify-content: space-between
  gap: 0.6rem

.armory__lead
  margin: 0
  font-size: clamp(0.7rem, 2.9vw, 0.85rem)
  line-height: 1.25
  opacity: 0.85

.armory__empty
  margin: 0.6rem 0
  text-align: center
  font-size: 0.95rem
  color: #e0bdff

.armory__section
  display: flex
  flex-direction: column
  gap: 0.4rem

.armory__title
  margin: 0
  font-size: 0.78rem
  font-weight: 900
  text-transform: uppercase
  letter-spacing: 0.05em
  color: #e0bdff

// One card per row on a phone; two side by side once the modal is wide
// (landscape phones, tablets, desktop).
.armory__grid
  display: grid
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr))
  gap: 0.5rem

// ── Card ──
// The card is the size container; its inner grid folds the buy button under
// the text when the card is narrow (a 320 px phone).
.arm-card
  position: relative
  container-type: inline-size
  border-radius: 0.9rem
  border: 1.5px solid color-mix(in srgb, var(--cc) 55%, transparent)
  background: radial-gradient(circle at 12% 50%, color-mix(in srgb, var(--cc) 26%, transparent), rgba(8, 12, 26, 0.72) 62%)
  box-shadow: 0 3px 0 rgba(0, 0, 0, 0.35)
  transition: border-color 0.25s ease, box-shadow 0.25s ease
  // A flap flip about its own middle (its own perspective, so a wide card
  // turns in place instead of swinging off toward the grid's centre).
  &.is-flipping
    animation: arm-flip 0.68s cubic-bezier(0.45, 0, 0.3, 1)
  &.is-unlocked
    border-color: var(--cc)
    background: radial-gradient(circle at 12% 50%, color-mix(in srgb, var(--cc) 40%, transparent), rgba(8, 12, 26, 0.6) 70%)
    box-shadow: 0 3px 0 rgba(0, 0, 0, 0.35), 0 0 16px color-mix(in srgb, var(--cc) 50%, transparent)

@keyframes arm-flip
  0%
    transform: perspective(700px) rotateX(0deg) scale(1)
  47%
    transform: perspective(700px) rotateX(88deg) scale(1.03)
  53%
    transform: perspective(700px) rotateX(-88deg) scale(1.03)
  85%
    transform: perspective(700px) rotateX(10deg) scale(1.02)
  100%
    transform: perspective(700px) rotateX(0deg) scale(1)

.arm-card__in
  display: grid
  grid-template-columns: auto minmax(0, 1fr) auto
  grid-template-areas: 'art body buy'
  align-items: center
  gap: 0.55rem
  padding: 0.5rem 0.55rem
@container (max-width: 290px)
  .arm-card__in
    grid-template-columns: auto minmax(0, 1fr)
    grid-template-areas: 'art body' 'art buy'
    row-gap: 0.35rem
  .arm-card__buy
    flex-direction: row
    justify-content: flex-start
    gap: 0.5rem

.arm-card__art
  grid-area: art
  position: relative
  width: clamp(3.2rem, 15vw, 4rem)
  aspect-ratio: 1
  flex: 0 0 auto
.is-poor .arm-card__art :deep(.unit-token), .is-poor .arm-card__relic
  filter: saturate(0.55) brightness(0.85)

.arm-card__relic
  position: absolute
  inset: 6%
  border-radius: 50%
  background: radial-gradient(circle at 40% 30%, #3a2466, #120a24 75%)
  box-shadow: 0 0 0 2px var(--cc), 0 0 10px color-mix(in srgb, var(--cc) 40%, transparent)
  padding: 10%

.arm-card__lock, .arm-card__check
  position: absolute
  right: -6%
  top: -6%
  width: 38%
  height: 38%
  img, svg
    width: 100%
    height: 100%
    object-fit: contain
    filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.7))
.arm-card__check
  animation: arm-check 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) both
@keyframes arm-check
  0%
    scale: 0
  100%
    scale: 1

.arm-card__body
  grid-area: body
  min-width: 0
  display: flex
  flex-direction: column
  gap: 0.18rem

.arm-card__name
  display: flex
  align-items: center
  flex-wrap: wrap
  gap: 0.3rem
  font-size: 0.95rem
  font-weight: 900
  line-height: 1.1
  color: #fff
.arm-card__glyph
  width: 1.05rem
  height: 1.05rem
  color: var(--cc)
.arm-card__role
  font-size: 0.62rem
  font-weight: 800
  padding: 0.05rem 0.4rem
  border-radius: 999px
  background: color-mix(in srgb, var(--cc) 25%, rgba(0, 0, 0, 0.4))
  color: color-mix(in srgb, var(--cc) 60%, #fff)
  text-transform: uppercase
  letter-spacing: 0.03em
  text-shadow: none

.arm-card__lines
  margin: 0
  padding: 0
  list-style: none
  display: flex
  flex-direction: column
  gap: 0.1rem
  font-size: 0.68rem
  line-height: 1.2
  color: rgba(255, 255, 255, 0.86)
  li
    display: flex
    gap: 0.3rem
    align-items: baseline
.arm-card__lv
  flex: 0 0 auto
  min-width: 1.05rem
  text-align: center
  font-size: 0.62rem
  font-weight: 900
  border-radius: 0.3rem
  background: var(--cc)
  color: #0b1022

.arm-card__desc
  margin: 0
  font-size: 0.68rem
  line-height: 1.2
  color: rgba(255, 255, 255, 0.86)

.arm-card__free
  display: flex
  flex-direction: column
  gap: 0.15rem
  margin-top: 0.1rem
  font-size: 0.62rem
  color: rgba(255, 255, 255, 0.7)
.arm-card__free.is-met
  color: #7dffb0
.arm-card__bar
  height: 0.3rem
  border-radius: 999px
  background: rgba(0, 0, 0, 0.5)
  overflow: hidden
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12)
.arm-card__fill
  display: block
  height: 100%
  border-radius: 999px
  background: linear-gradient(90deg, #ffb13b, #ffe27a)

.arm-card__done
  margin-top: 0.15rem
  font-size: 0.75rem
  font-weight: 900
  color: #7dffb0

// ── The buy button: paid from the war chest (violet, the chest — never the coin) ──
.arm-card__buy
  grid-area: buy
  display: flex
  flex-direction: column
  align-items: center
  gap: 0.2rem
.arm-btn
  display: inline-flex
  align-items: center
  justify-content: center
  gap: 0.25rem
  min-width: 4.4rem
  min-height: 44px
  padding: 0.3rem 0.6rem
  border-radius: 0.85rem
  border: 2px solid #1e0a3a
  background: linear-gradient(180deg, #a466f5 0%, #6b35c4 55%, #4a1d8c 100%)
  box-shadow: 0 4px 0 #2a0f52, inset 0 1px 0 rgba(255, 255, 255, 0.45), 0 0 12px rgba(199, 125, 255, 0.45)
  color: #fff
  font-size: 1rem
  font-weight: 900
  cursor: pointer
  touch-action: manipulation
  -webkit-tap-highlight-color: transparent
  transition: transform 0.12s ease, filter 0.2s ease
  &:active:not(.is-poor)
    transform: translateY(2px) scale(0.97)
  &.is-poor
    cursor: default
    filter: grayscale(0.55) brightness(0.75)
    box-shadow: 0 4px 0 #2a0f52, inset 0 1px 0 rgba(255, 255, 255, 0.25)
.arm-btn__chest
  width: 1.55rem
  height: 1.55rem
  margin: -0.2rem 0
.arm-card__missing
  font-size: 0.62rem
  font-weight: 800
  color: #ffb3bd
  white-space: nowrap

@media (prefers-reduced-motion: reduce)
  .arm-card.is-flipping, .arm-card__check
    animation: none
</style>
