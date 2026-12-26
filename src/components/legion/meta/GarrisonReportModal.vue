<script setup lang="ts">
/**
 * The Garrison report (GDD §7 — the D1 hook): "Your Legion defended N times
 * and won M" + war-chest gold, with a rewarded 2× claim.
 *
 * Self-shows once per return when ALL hold:
 *   • the `garrison` feature is revealed (the lessons workstream reveals it at
 *     the first run end),
 *   • a report is pending (`useGarrison`),
 *   • the splash is gone and no ad is on screen,
 *   • the run is in its SHOP phase — never on top of a battle, a recap or the
 *     run-end screen.
 * It is an `FModal`, so the modal gate freezes the sim and stops the portal
 * gameplay bracket while it is up. EXCEPT at boot: a report that pops within
 * the first seconds of a session opts out of the gameplay lifecycle, exactly
 * like MIW's welcome-back (CG QA flagged the stop/start pair stacked onto the
 * launch `gameplayStart` as overkill); a report after a long mid-session hide
 * does stop / restart gameplay like any other modal.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import FModal from '@/components/molecules/FModal.vue'
import CoinBadge from '@/components/organisms/CoinBadge.vue'
import IconWarChest from '@/components/icons/IconWarChest.vue'
import IngredientUnit from '@/components/organisms/IngredientUnit.vue'
import RewardButton from '@/components/legion/meta/RewardButton.vue'
import useLegionRun from '@/use/useLegionRun'
import useReward from '@/use/useReward'
import { COIN_MODE_COST, installLegionMeta } from '@/use/useLegionMeta'
import { garrison, garrisonReport, claimGarrison, installGarrison, type GarrisonReport } from '@/use/useGarrison'
import { featureVisible } from '@/use/useFeatureReveal'
import { isAdShowing } from '@/use/useGamePause'
import { spawnCoinExplosion } from '@/use/useCoinExplosion'
import { artSrc } from '@/use/useArtOverrides'
import useAssets from '@/use/useAssets'
import { FAMILIES, portraitTier } from '@/game/legion/families'
import useSounds from '@/use/useSound'

const { t } = useI18n()
const { playSound } = useSounds()
const legion = useLegionRun()
const { redeem } = useReward()
const { loadingProgress } = useAssets()

installLegionMeta()
installGarrison()

// ─── Splash gate ─────────────────────────────────────────────────────────────
// FLogoProgress removes `.splash-backdrop` once its fade finishes; poll that
// (cheap) rather than import the splash component's private state.
const splashGone = ref(false)
let splashPoll: ReturnType<typeof setInterval> | null = null
const checkSplash = (): void => {
  if (loadingProgress.value < 100) return
  if (typeof document !== 'undefined' && document.querySelector('.splash-backdrop, #static-splash')) return
  splashGone.value = true
  if (splashPoll) { clearInterval(splashPoll); splashPoll = null }
}

// ─── Show / hide ─────────────────────────────────────────────────────────────
const isOpen = ref(false)
/** Opened during the boot window → keep out of the gameplay lifecycle. */
const BOOT_WINDOW_MS = 20_000
const bootOpen = ref(false)
/** The report on screen (frozen while open, so the claim animates it). */
const shown = ref<GarrisonReport | null>(null)
const busy = ref(false)
const claimedGold = ref(0)

const canShow = computed(() =>
  splashGone.value
  && featureVisible('garrison')
  && !!garrisonReport.value
  && legion.run.value?.phase === 'shop'
  && !isAdShowing.value)

let openTimer: ReturnType<typeof setTimeout> | null = null
watch(canShow, (ok) => {
  if (openTimer) { clearTimeout(openTimer); openTimer = null }
  if (!ok || isOpen.value) return
  // A beat after the scene settles, like MIW's welcome-back.
  openTimer = setTimeout(() => {
    if (!canShow.value || isOpen.value) return
    shown.value = garrisonReport.value
    bootOpen.value = performance.now() < BOOT_WINDOW_MS
    claimedGold.value = 0
    displayed.value = { defended: 0, won: 0 }
    isOpen.value = true
    playSound('garrison-report', 0.04)
    tally()
  }, 900)
}, { immediate: true })

// ─── Tally animation ─────────────────────────────────────────────────────────
const displayed = ref({ defended: 0, won: 0 })
let raf = 0
const tally = (): void => {
  const r = shown.value
  if (!r) return
  const start = performance.now()
  const ms = 900 + Math.min(900, r.defended * 40)
  let last = 0
  const step = (now: number): void => {
    const k = Math.min(1, (now - start) / ms)
    const d = Math.round(r.defended * k)
    const w = Math.round(r.won * k)
    if ((d !== displayed.value.defended || w !== displayed.value.won) && now - last > 60) {
      last = now
      playSound('combo-tick', 0.02, 1 + k * 0.5)
    }
    displayed.value = { defended: d, won: w }
    if (k < 1) raf = requestAnimationFrame(step)
  }
  raf = requestAnimationFrame(step)
}

/** One shield per defence: gold = held, cracked = fell. */
const shields = computed(() => {
  const r = shown.value
  if (!r) return []
  return Array.from({ length: r.defended }, (_, i) => ({ won: i < r.won, shown: i < displayed.value.defended }))
})

const line = computed(() => (garrison.value?.line ?? []).map((u) => (u ? { tier: portraitTier(u.family, u.rank), color: FAMILIES[u.family].color } : null)))
const hours = computed(() => {
  const ms = shown.value?.awayMs ?? 0
  const h = Math.floor(ms / 3_600_000)
  const m = Math.floor((ms % 3_600_000) / 60_000)
  return h > 0 ? t('legionMeta.garrison.awayHours', { h, m }) : t('legionMeta.garrison.awayMinutes', { m })
})

// ─── Claim ───────────────────────────────────────────────────────────────────
const goldRef = ref<HTMLElement | null>(null)
const walletRef = ref<InstanceType<typeof CoinBadge> | null>(null)
const doubleCost = computed(() => COIN_MODE_COST.double(shown.value?.gold ?? 0))

const pay = (doubled: boolean): void => {
  const gold = claimGarrison(doubled)
  if (gold <= 0) { isOpen.value = false; return }
  claimedGold.value = gold
  const src = goldRef.value
  const dst = walletRef.value?.rootEl
  if (src && dst) spawnCoinExplosion({ sourceEl: src, targetEl: dst, count: Math.min(32, 8 + Math.round(gold / 4)), variant: 'warChest' })
  else playSound('coin-pickup', 0.04)
  if (doubled) playSound('celebration-1', 0.05)
  setTimeout(() => { isOpen.value = false }, 1500)
}

const onClaim = (): void => {
  if (busy.value || claimedGold.value) return
  pay(false)
}

const onDouble = async (): Promise<void> => {
  if (busy.value || claimedGold.value) return
  busy.value = true
  try {
    const ok = await redeem(doubleCost.value)
    // Never punish a no-fill: the base claim stays on the button row.
    if (ok) pay(true)
  } finally {
    busy.value = false
  }
}

const bgArt = computed(() => artSrc('legion-garrison-bg'))
/** A won defence wears the painted shield, a lost one the cracked shield
 *  (drained) — once they land; the SVG shields until then. */
const shieldArt = computed(() => artSrc('icon-shield'))
const crackedArt = computed(() => artSrc('icon-shield-cracked'))

onMounted(() => {
  checkSplash()
  if (!splashGone.value) splashPoll = setInterval(checkSplash, 400)
})
onUnmounted(() => {
  if (splashPoll) clearInterval(splashPoll)
  if (openTimer) clearTimeout(openTimer)
  cancelAnimationFrame(raf)
})
</script>

<template lang="pug">
  FModal(
    v-model="isOpen"
    :title="t('legionMeta.garrison.title')"
    :is-closable="false"
    :fires-gameplay-lifecycle="!bootOpen"
  )
    div.garrison(v-if="shown")
      div.garrison__left
        //- The rampart: today's best line, standing guard.
        //- With the painted fortress the line stands guard on the grass in front
        //- of its wall; without it, on a drawn rampart.
        div.garrison__scene(:class="{ 'has-art': !!bgArt }" :style="bgArt ? { backgroundImage: `url(${bgArt})` } : undefined")
          div.garrison__line
            span.garrison__slot(v-for="(u, k) in line" :key="k" :style="u ? { '--fc': u.color } : undefined")
              IngredientUnit(v-if="u" :tier="u.tier" :still="false" :bare="true")
          div.garrison__wall(v-if="!bgArt" aria-hidden="true")
        p.garrison__lead.game-text {{ t('legionMeta.garrison.lead', { time: hours }) }}
        p.garrison__result.game-text
          i18n-t(keypath="legionMeta.garrison.result" tag="span" scope="global")
            template(v-slot:defended)
              b.garrison__num {{ displayed.defended }}
            template(v-slot:won)
              b.garrison__num.garrison__num--won {{ displayed.won }}
        div.garrison__shields(role="img" :aria-label="t('legionMeta.garrison.result', { defended: shown.defended, won: shown.won })")
          span.garrison__shield(v-for="(s, k) in shields" :key="k" :class="{ 'is-won': s.won, 'is-shown': s.shown }")
            img.garrison__shield-art(v-if="s.won ? shieldArt : crackedArt" :src="(s.won ? shieldArt : crackedArt) ?? ''" alt="" draggable="false")
            svg(v-else viewBox="0 0 20 22" aria-hidden="true")
              path(d="M10 1 L18 4 C18 12 15 17 10 21 C5 17 2 12 2 4 Z")
              path.crack(v-if="!s.won" d="M10 3 L8.5 9 L11.5 12 L9 19")
      div.garrison__right
        div.garrison__gold
          div.garrison__amount(ref="goldRef" :class="{ 'is-claimed': claimedGold > 0 }")
            IconWarChest.garrison__coin
            span.game-text +{{ claimedGold || shown.gold }}
          CoinBadge(ref="walletRef" variant="chest")
        div.garrison__actions(v-if="!claimedGold")
          RewardButton(
            :label="t('legionMeta.garrison.double')"
            :cost="doubleCost"
            :busy="busy"
            size="md"
            @redeem="onDouble"
          )
          button.garrison__claim(type="button" :disabled="busy" @click="onClaim")
            span.game-text {{ t('achievements.claim') }}
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

.garrison
  display: flex
  flex-direction: column
  align-items: center
  gap: 0.55rem
  padding: 0.2rem 0.3rem 0.6rem

.garrison__left, .garrison__right
  display: flex
  flex-direction: column
  align-items: center
  gap: 0.55rem
  width: 100%

.garrison__scene
  position: relative
  width: 100%
  max-width: 24rem
  height: clamp(5.5rem, 22vw, 8rem)
  border-radius: 1rem
  overflow: hidden
  // the painted frame's drawn width (21 % slice of panel-frame)
  --gf: clamp(17px, 4.4vw, 23.7px)
  background: linear-gradient(180deg, #2a3f73 0%, #1a2748 55%, #3b2f24 56%, #2a2119 100%)
  background-size: cover
  background-position: center 70%
  // The picture ends under the frame's rim, as the recap card's fill does: inset
  // 0.4 × the frame, so its corners can never show past the notched outer
  // corners of the frame (they did: a violet sliver at each corner).
  background-origin: content-box
  background-clip: content-box
  padding: calc(var(--gf) * 0.4)
  border-radius: 0
  border: 2px solid var(--rk-panel-frame-clear, rgba(255, 255, 255, 0.15))
  // the painted arena frame over the picture (ui-todo UI-11), as on the arena
  &::after
    content: ''
    position: absolute
    inset: 0
    z-index: 3
    pointer-events: none
    // 21 % as the arena frame: a 12.4 % cut splits the corner gems and drops the bevel
    border-image: var(--rk-panel-frame) 21% fill / var(--gf) stretch

.garrison__scene.has-art
  height: auto
  aspect-ratio: 2 / 1
  max-height: 12rem
  background-size: cover
  background-position: center

.garrison__line
  position: absolute
  left: 6%
  right: 6%
  bottom: 30%
  display: flex
  justify-content: space-around
  align-items: flex-end
  z-index: 1

.has-art .garrison__line
  left: 7%
  right: 7%
  bottom: 5%

.garrison__slot
  position: relative
  width: 17%
  aspect-ratio: 1
  display: block
  filter: drop-shadow(0 0 6px color-mix(in srgb, var(--fc, transparent) 70%, transparent))

.has-art .garrison__slot::after
  content: ''
  position: absolute
  left: 14%
  right: 14%
  bottom: -4%
  height: 14%
  z-index: -1
  border-radius: 50%
  background: radial-gradient(ellipse, rgba(0, 0, 0, 0.55), transparent 70%)

.garrison__wall
  position: absolute
  left: 0
  right: 0
  bottom: 0
  height: 34%
  z-index: 2
  background: repeating-linear-gradient(90deg, #6b5a44 0 18%, #5a4a38 18% 20%), linear-gradient(180deg, #7a6850, #4a3b2c)
  background-blend-mode: multiply
  border-top: 3px solid #8f7b5e
  -webkit-mask: linear-gradient(#000, #000) bottom / 100% 70% no-repeat, repeating-linear-gradient(90deg, #000 0 9%, transparent 9% 14%) top / 100% 30% no-repeat
  mask: linear-gradient(#000, #000) bottom / 100% 70% no-repeat, repeating-linear-gradient(90deg, #000 0 9%, transparent 9% 14%) top / 100% 30% no-repeat

.garrison__lead
  margin: 0
  font-size: 0.8rem
  +rk-body
  opacity: 0.9

.garrison__result
  margin: 0
  +rk-display(clamp(1rem, 4.4vw, 1.25rem))
  text-align: center
  line-height: 1.25

.garrison__num
  display: inline-block
  min-width: 1.4em
  color: var(--rk-cream)
  font-size: 1.25em
  font-variant-numeric: tabular-nums

  &--won
    color: var(--rk-gold)

.garrison__shields
  display: flex
  flex-wrap: wrap
  justify-content: center
  gap: 3px
  max-width: 22rem

.garrison__shield
  width: clamp(14px, 4.2vw, 19px)
  height: clamp(15px, 4.6vw, 21px)
  opacity: 0
  transform: scale(0.4)
  transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.15s ease

  &.is-shown
    opacity: 1
    transform: scale(1)

  svg
    width: 100%
    height: 100%
    overflow: visible

  path
    fill: #3e5170
    stroke: var(--rk-ink)
    stroke-width: 1.4
    stroke-linejoin: round

  .crack
    fill: none
    stroke: #10131f
    stroke-width: 1.3

  &.is-won path:first-child
    fill: var(--rk-gold)
    filter: drop-shadow(0 0 3px rgba(255, 210, 58, 0.7))

  .garrison__shield-art
    width: 100%
    height: 100%
    object-fit: contain
    -webkit-user-drag: none
    // A lost defence: the cracked shield, drained (static).
    filter: grayscale(1) brightness(0.75)
  &.is-won .garrison__shield-art
    filter: drop-shadow(0 0 3px rgba(255, 210, 58, 0.7))

.garrison__gold
  display: flex
  align-items: center
  justify-content: center
  gap: 0.8rem
  flex-wrap: wrap

.garrison__amount
  display: flex
  align-items: center
  gap: 0.35rem
  +rk-display(clamp(1.5rem, 7vw, 2rem))
  // War-chest gold (art-style §4): the chest and its violet-white, not yellow.
  color: #f6ecff
  text-shadow: rk-outline(0.06em, var(--rk-ink)), 0 0.08em 0 #3c1a78, 0 0 8px rgba(185, 140, 255, 0.6)
  transition: opacity 0.3s ease

  &.is-claimed
    opacity: 0.55

.garrison__coin
  width: 1.25em
  height: 1.25em

.garrison__actions
  display: flex
  gap: 0.5rem
  justify-content: center
  flex-wrap: wrap

.garrison__claim
  position: relative
  min-height: 44px
  min-width: 7rem
  padding: 0.45rem 1.1rem 0.55rem
  cursor: pointer
  touch-action: manipulation
  +rk-candy(0.9rem)
  border-image: var(--rk-btn-primary) 26% 19% fill / 0.55em 1.1em stretch
  background: var(--rk-btn-primary-clear, var(--rk-grad-gold))
  box-shadow: var(--rk-btn-primary-clear, inset 0 0 0 0.12em #c2700e, inset 0 -0.2em 0 #c2700e, 0 0.16em 0 var(--rk-ink), 0 0.3em 0 rgba(3, 6, 12, 0.3))
  +rk-display
  color: #fff8e0
  text-shadow: rk-outline(0.08em, #6a2e04), 0 0.1em 0 #4a1e02
  +rk-press
  +rk-focus

  &:disabled
    opacity: 0.5

  span
    text-transform: uppercase

// Landscape phones: rampart + tally left, payout + buttons right — all in view.
@media (orientation: landscape) and (max-height: 560px)
  .garrison
    flex-direction: row
    align-items: center
    gap: 1rem
    min-height: 100%
    padding: 0 0.2rem 0.3rem

  .garrison__left
    flex: 1.35 1 0
    gap: 0.35rem

  .garrison__right
    flex: 1 1 0
    gap: 0.6rem

  .garrison__scene
    height: clamp(4.2rem, 18vh, 5.6rem)

  .garrison__scene.has-art
    height: clamp(5rem, 30vh, 7.5rem)
    width: auto
    max-width: 100%

  .garrison__lead
    font-size: 0.7rem

  .garrison__result
    font-size: 0.95rem

  .garrison__shield
    width: 13px
    height: 14px

  .garrison__gold
    flex-direction: column
    gap: 0.35rem
</style>
