<script setup lang="ts">
/**
 * The meta corner stack (plan §3.5): codex · achievements · battle pass ·
 * daily rewards. Every button is self-gated by its progressive reveal
 * (`featureVisible`) — a first-time player sees NONE of them — enters with
 * `.reveal-pop`, glows (`.reveal-fresh`) until first tapped
 * (`markFeatureSeen`), and carries a red dot / count for claimable rewards.
 *
 * The global rank is deliberately NOT a button here: it is always on screen as
 * the HUD's rank chip (`RankBadge` in `LegionHud`), which opens the board itself on live-board builds.
 *
 * The codex button shows the next undiscovered form of the player's most-used
 * family as a ghosting silhouette — a curiosity hook, not a label.
 *
 * Achievement completions surface as a short toast chip beside the stack.
 */
import { cssUrl } from '@/utils/function'
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import useTreasureChest, { formatChestTime } from '@/use/useTreasureChest'
import { spawnCoinExplosion } from '@/use/useCoinExplosion'
import { useI18n } from 'vue-i18n'
import IngredientUnit from '@/components/organisms/IngredientUnit.vue'
const AchievementsModal = lateComponent(loadAchievementsModal)
const BattlePass = lateComponent(loadBattlePass)
const DailyRewards = lateComponent(loadDailyRewards)
const LegionCodexModal = lateComponent(loadCodexModal)
// The Armory: its own chunk, fetched only when this save has unlocked it (or it is opened).
const ArmoryModal = defineAsyncComponent(() => import('@/components/legion/meta/ArmoryModal.vue'))
import IconWarChest from '@/components/icons/IconWarChest.vue'
import { armoryAffordable } from '@/game/legion/armory'
import { emitLegionEvent } from '@/game/legion/events'
import { formatBig } from '@/utils/bigNumber'
import useLegionMeta, { codexTeaseTier } from '@/use/useLegionMeta'
import useAchievements, { achievementToast } from '@/use/useAchievements'
import useBattlePass, { onBattlePassTier } from '@/use/useBattlePass'
import { isDailyCollectable } from '@/use/useDailyRewards'
import { featureVisible, featureFresh, markFeatureSeen } from '@/use/useFeatureReveal'
import { loaderGone } from '@/use/useLoaderGone'
import { lateComponent, loadAchievementsModal, loadBattlePass, loadDailyRewards, loadCodexModal } from '@/use/useLateUi'
import { FAMILIES, familyOfTier } from '@/game/legion/families'
import type { FeatureId } from '@/game/legion/types'
import useSounds from '@/use/useSound'
import { artSrc, shippedSrc } from '@/use/useArtOverrides'
import { FEATURE_ART, SHIPPED_ICON } from '@/game/legionArtKeys'

const props = withDefaults(defineProps<{
  /** Stack direction (the scene picks per layout). */
  direction?: 'column' | 'row'
  /** Which side the toast chip slides out to (away from the screen edge). */
  toastSide?: 'left' | 'right'
  /** Column stack: at most this many buttons per column — more wrap into a
   *  second column to the LEFT (the stack hugs the right edge). 0 = no limit. */
  maxRows?: number
}>(), { direction: 'column', toastSide: 'left', maxRows: 0 })

const { t } = useI18n()
const { playSound } = useSounds()
const meta = useLegionMeta()
const { pendingCount } = useAchievements()
const { pendingClaimCount } = useBattlePass()

type MetaKey = 'codex' | 'achievements' | 'battlePass' | 'dailyRewards' | 'armory'
const open = ref<MetaKey | null>(null)

/** The painted icon for a button, once one exists (the `legion-meta-icons`
 *  set); achievements wears the trophy bitmap that already ships. Null → the
 *  button keeps its SVG glyph. */
const TROPHY = shippedSrc(SHIPPED_ICON.trophy)
const ARMORY_ART = shippedSrc(SHIPPED_ICON.armory)
const glyphArt = (key: MetaKey): string | null => {
  if (key === 'achievements') return TROPHY
  const painted = FEATURE_ART[key]
  return painted ? artSrc(painted.key) : null
}

const codexOpen = computed({ get: () => open.value === 'codex', set: (v: boolean) => { open.value = v ? 'codex' : null } })
const achOpen = computed({ get: () => open.value === 'achievements', set: (v: boolean) => { open.value = v ? 'achievements' : null } })
const bpOpen = computed({ get: () => open.value === 'battlePass', set: (v: boolean) => { open.value = v ? 'battlePass' : null } })
const dailyOpen = computed({ get: () => open.value === 'dailyRewards', set: (v: boolean) => { open.value = v ? 'dailyRewards' : null } })
const armoryOpen = computed({ get: () => open.value === 'armory', set: (v: boolean) => { open.value = v ? 'armory' : null } })

// The Armory wears the war chest itself (the painted chest on royal violet)
// and its balance, so the persistent wallet is visible in the shop — and can
// never be mistaken for the round gold in the HUD. A dot when it can buy.
const warChest = computed(() => meta.coins.value)
const warChestLabel = computed(() => formatBig(warChest.value, { decimals: 1, floor: true, trim: true, lower: true }))
const armoryNeeded = computed(() => featureVisible('armory') || armoryOpen.value)
const canBuyInArmory = computed(() => armoryAffordable(meta.legion.profile.value, warChest.value))

const tease = computed(() => codexTeaseTier(meta.legion.profile.value, meta.stats.value.familyUse))
const teaseColor = computed(() => {
  const f = tease.value !== null ? familyOfTier(tease.value) : null
  return f ? FAMILIES[f.family].color : '#ffd23a'
})

// ─── The timed treasure chest (useTreasureChest) ────────────────────────────
// It stands at the top of the stack once daily rewards are revealed: a tap
// collects it directly (no modal), its gems fly to the Armory's balance.
const chest = useTreasureChest()
const CHEST_ART = shippedSrc(SHIPPED_ICON.chest)
const chestTime = computed(() => formatChestTime(chest.remaining.value))
const chestLabel = computed(() => chest.phase.value === 'cooldown'
  ? t('legionMeta.armory.chestWait', { time: chestTime.value })
  : t('legionMeta.armory.chestReady', { n: chest.reward.value }))
let unmountChest: (() => void) | null = null
onMounted(() => { unmountChest = chest.mount() })
onUnmounted(() => { unmountChest?.() })
const collectChest = (el: HTMLElement | null): void => {
  const n = chest.collect()
  if (n <= 0) {
    playSound('ui-deny', 0.025)
    el?.animate?.([{ translate: '0 0' }, { translate: '-3px 0' }, { translate: '3px 0' }, { translate: '0 0' }], { duration: 240 })
    return
  }
  playSound('chest-open', 0.05)
  const target = document.querySelector<HTMLElement>('[data-war-chest]')
  if (el && target) spawnCoinExplosion({ sourceEl: el, targetEl: target, count: Math.min(20, 6 + Math.round(n / 3)), burstRadius: 70, variant: 'warChest' })
}

interface Btn { key: MetaKey | 'chest'; feature: FeatureId; badge: number; dot: boolean; label: string }
const buttons = computed<Btn[]>(() => {
  const all: Btn[] = [
    { key: 'codex', feature: 'codex', badge: 0, dot: false, label: t('battle.codex.title') },
    { key: 'armory', feature: 'armory', badge: 0, dot: canBuyInArmory.value, label: t('legionMeta.armory.title') },
    { key: 'achievements', feature: 'achievements', badge: pendingCount.value, dot: false, label: t('achievements.title') },
    { key: 'battlePass', feature: 'battlePass', badge: pendingClaimCount.value, dot: false, label: t('battlePass.title') },
    { key: 'dailyRewards', feature: 'dailyRewards', badge: 0, dot: isDailyCollectable.value, label: t('dailyRewards.title') }
  ]
  if (featureVisible('dailyRewards')) all.unshift({ key: 'chest', feature: 'dailyRewards', badge: 0, dot: false, label: chestLabel.value })
  return all.filter((b) => featureVisible(b.feature))
})

const tap = (b: Btn, ev?: MouseEvent): void => {
  if (b.key === 'chest') { collectChest((ev?.currentTarget as HTMLElement | null) ?? null); return }
  markFeatureSeen(b.feature)
  open.value = b.key
  emitLegionEvent({ type: 'metaOpen', panel: b.key })
}

// ─── Toasts: achievement complete / battle-pass tier ────────────────────────
const toast = ref<{ text: string; kind: 'ach' | 'bp'; nonce: number } | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | null = null
let nonce = 0
const showToast = (text: string, kind: 'ach' | 'bp'): void => {
  toast.value = { text, kind, nonce: ++nonce }
  playSound('reward-continue', 0.045)
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = null }, 2800)
}
watch(achievementToast, (v) => {
  if (!v) return
  showToast(t(`legionMeta.achievements.${v.id}.name`), 'ach')
})
const offTier = onBattlePassTier((stage) => {
  if (!featureVisible('battlePass')) return
  showToast(t('legionMeta.battlePass.tierUp', { n: stage }), 'bp')
})
onUnmounted(() => {
  offTier()
  if (toastTimer) clearTimeout(toastTimer)
})

const isRow = computed(() => props.direction === 'row')

/** Grid placement once the column wraps (a short arena): first column on the
 *  right, filled top-down, the columns as even as possible. Null = one stack. */
const wrap = computed(() => {
  const n = buttons.value.length
  if (isRow.value || props.maxRows < 1 || n <= props.maxRows) return null
  const cols = Math.ceil(n / props.maxRows)
  return { cols, rows: Math.ceil(n / cols) }
})
const cellStyle = (i: number): Record<string, string> | undefined => {
  const w = wrap.value
  if (!w) return undefined
  return { gridRow: String((i % w.rows) + 1), gridColumn: String(w.cols - Math.floor(i / w.rows)) }
}
</script>

<template lang="pug">
  div.meta-buttons(:class="{ 'is-row': isRow }")
    TransitionGroup(name="meta-btn" tag="div" class="meta-buttons__stack" :class="{ 'is-wrapped': !!wrap }")
      button.meta-btn(
        v-for="(b, i) in buttons"
        :key="b.key"
        type="button"
        :style="cellStyle(i)"
        :class="[`meta-btn--${b.key}`, b.key === 'chest' ? { 'is-ready': chest.phase.value !== 'cooldown', 'is-big': chest.phase.value === 'big' } : { 'reveal-pop reveal-fresh': featureFresh(b.feature), 'has-claim': b.badge > 0 || b.dot }]"
        :data-lesson="b.key === 'codex' ? 'codex-btn' : b.key === 'armory' ? 'armory-btn' : undefined"
        :aria-label="b.label"
        @click="tap(b, $event)"
      )
        span.meta-btn__disc
          //- Codex: the next form to discover, as a ghosting silhouette.
          //- The timed treasure chest: the dark sweep runs out over the cooldown.
          template(v-if="b.key === 'chest'")
            img.meta-btn__glyph.meta-btn__glyph--treasure(v-if="CHEST_ART" :src="CHEST_ART" alt="" draggable="false")
            IconWarChest.meta-btn__glyph.meta-btn__glyph--chest(v-else)
            span.meta-btn__sweep(v-if="chest.phase.value === 'cooldown' && CHEST_ART" :style="{ '--cd': chest.cooldownLeft.value.toFixed(3), '--chest-url': cssUrl(CHEST_ART) }" aria-hidden="true")
          template(v-else-if="b.key === 'codex'")
            span.meta-btn__tease(v-if="tease !== null" :style="{ '--tc': teaseColor }")
              IngredientUnit(:tier="tease" :still="true" :bare="true")
            img.meta-btn__glyph.meta-btn__glyph--art(v-else-if="glyphArt('codex')" :src="glyphArt('codex') ?? ''" alt="" draggable="false")
            svg.meta-btn__glyph(v-else viewBox="0 0 24 24" aria-hidden="true")
              path(d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5a1.5 1.5 0 0 0 0 3H20v1H6.5A2.5 2.5 0 0 1 4 19.5Z" fill="currentColor")
            img.meta-btn__corner.meta-btn__corner--art(v-if="glyphArt('codex')" :src="glyphArt('codex') ?? ''" alt="" draggable="false")
            svg.meta-btn__corner(v-else viewBox="0 0 24 24" aria-hidden="true")
              path(d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5a1.5 1.5 0 0 0 0 3H20v1H6.5A2.5 2.5 0 0 1 4 19.5Z" fill="currentColor")
          //- Armory: its weapon-chamber icon (kit sheet 8); the gem before it ships.
          img.meta-btn__glyph.meta-btn__glyph--art(v-else-if="b.key === 'armory' && ARMORY_ART" :src="ARMORY_ART" alt="" draggable="false")
          IconWarChest.meta-btn__glyph.meta-btn__glyph--chest(v-else-if="b.key === 'armory'")
          img.meta-btn__glyph.meta-btn__glyph--art(v-else-if="glyphArt(b.key)" :src="glyphArt(b.key) ?? ''" alt="" draggable="false")
          svg.meta-btn__glyph(v-else-if="b.key === 'achievements'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true")
            path(d="M7 4 h10 v3 a5 5 0 0 1 -10 0 Z" fill="currentColor" fill-opacity="0.25")
            path(d="M7 5 H4 v1 a3 3 0 0 0 3 3")
            path(d="M17 5 h3 v1 a3 3 0 0 1 -3 3")
            path(d="M12 12 v4")
            path(d="M9 20 h6 l-1 -4 h-4 Z")
          svg.meta-btn__glyph(v-else-if="b.key === 'battlePass'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true")
            path(d="M5 10 L12 5 L19 10")
            path(d="M5 15 L12 10 L19 15")
            path(d="M5 20 L12 15 L19 20" fill="currentColor" fill-opacity="0.3")
          svg.meta-btn__glyph(v-else-if="b.key === 'dailyRewards'" viewBox="0 0 24 24" aria-hidden="true")
            rect(x="3" y="5" width="18" height="16" rx="2.5" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.8")
            rect(x="3" y="5" width="18" height="4.5" rx="1.5" fill="currentColor")
            rect(x="6.5" y="2" width="2.2" height="5" rx="1" fill="currentColor")
            rect(x="15.3" y="2" width="2.2" height="5" rx="1" fill="currentColor")
            path(d="M9.2 15.2 l2 2 l3.8 -4.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round")
        span.meta-btn__badge.game-text(v-if="b.badge > 0") {{ b.badge > 9 ? '9+' : b.badge }}
        span.meta-btn__dot(v-else-if="b.dot" aria-hidden="true")
        //- The war chest's balance, on its own violet plate (never the coin).
        span.meta-btn__chest.game-text(v-if="b.key === 'armory'" :key="'wc' + warChest" data-war-chest) {{ warChestLabel }}
        //- The chest's label: the countdown, or the gems it holds (+ the time to the big one).
        span.meta-btn__timer.game-text(v-if="b.key === 'chest'" :class="`is-${chest.phase.value}`")
          template(v-if="chest.phase.value === 'cooldown'") {{ chestTime }}
          template(v-else)
            IconWarChest.meta-btn__timer-gem
            | +{{ chest.reward.value }}

    Transition(name="meta-toast")
      div.meta-toast(v-if="toast" :key="toast.nonce" :class="[`meta-toast--${toast.kind}`, `meta-toast--${toastSide}`]" role="status")
        img.meta-toast__icon.meta-toast__icon--art(v-if="toast.kind === 'ach' && TROPHY" :src="TROPHY" alt="" draggable="false")
        svg.meta-toast__icon(v-else-if="toast.kind === 'ach'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true")
          path(d="M7 4 h10 v3 a5 5 0 0 1 -10 0 Z" fill="currentColor")
          path(d="M12 12 v4")
          path(d="M9 20 h6 l-1 -4 h-4 Z")
        img.meta-toast__icon.meta-toast__icon--art(v-else-if="glyphArt('battlePass')" :src="glyphArt('battlePass') ?? ''" alt="" draggable="false")
        svg.meta-toast__icon(v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true")
          path(d="M5 12 L12 7 L19 12")
          path(d="M5 17 L12 12 L19 17")
        span.game-text {{ toast.text }}

    //- the late UI bundle (useLateUi): mounted once the loading screen is gone
    template(v-if="loaderGone")
      LegionCodexModal(v-model="codexOpen")
      AchievementsModal(v-model="achOpen" war-chest)
      BattlePass(buttonless v-model:open="bpOpen" war-chest)
      DailyRewards(buttonless v-model:open="dailyOpen" war-chest)
      //- the Armory only once this save has it
      ArmoryModal(v-if="armoryNeeded" v-model="armoryOpen")
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

.meta-buttons
  position: relative
  display: inline-flex
  pointer-events: none

.meta-buttons__stack
  display: flex
  flex-direction: column
  gap: clamp(6px, 1.4vh, 10px)

.meta-buttons.is-row .meta-buttons__stack
  flex-direction: row

.meta-buttons__stack.is-wrapped
  display: grid
  gap: clamp(6px, 1.4vh, 10px)

.meta-btn
  --size: clamp(44px, 10.5vw, 50px)
  position: relative
  width: var(--size)
  height: var(--size)
  // Transparent; the radius makes a lesson halo (codex, armory) a ring.
  border-radius: 50%
  padding: 0
  border: 0
  background: none
  pointer-events: auto
  cursor: pointer
  -webkit-tap-highlight-color: transparent
  touch-action: manipulation
  transition: transform 0.12s ease

  &:active
    transform: scale(0.9)

.meta-btn__disc
  position: absolute
  inset: 0
  display: flex
  align-items: center
  justify-content: center
  border-radius: 50%
  // one look for every menu button: the painted round slate gem in its
  // bronze ring (btn-round), or the drawn one
  +rk-art-whole(btn-round)
  background: var(--rk-btn-round-clear, radial-gradient(circle at 50% 38%, #3e5170, #1a2436 72%))
  box-shadow: var(--rk-btn-round-clear, inset 0 0 0 0.16rem var(--rk-bronze), inset 0 0 0 0.26rem var(--rk-bronze-deep), 0 0 0 1px var(--rk-ink), 0 3px 0 rgba(3, 6, 12, 0.5))
  color: var(--rk-bronze-hi)

.meta-btn--codex
  --tint: var(--rk-rune)

.meta-btn--achievements
  --tint: var(--rk-gold)

.meta-btn--battlePass
  --tint: var(--rk-violet)

.meta-btn--dailyRewards
  --tint: var(--rk-sky)

// The Armory = the war chest (art-style §4 "war chest": royal violet).
.meta-btn--armory
  --tint: var(--rk-violet)

.meta-btn__glyph--chest
  width: 78%
  height: 78%
  margin-top: -8%

// The Armory's weapon-chamber icon sits a touch high: its balance plate hangs below.
.meta-btn--armory .meta-btn__glyph--art
  width: 70%
  height: 70%
  margin-top: -10%

// ── The timed treasure chest ──
.meta-btn--chest
  --tint: var(--rk-gold, #ffd23a)
.meta-btn__glyph--treasure
  width: 74%
  height: 74%
  margin-top: -10%
  object-fit: contain
  -webkit-user-drag: none
// The cooldown: a dark sweep cut to the chest's own silhouette, running out
// clockwise (repaints once a second, nothing animates).
.meta-btn__sweep
  position: absolute
  left: 13%
  top: 3%
  width: 74%
  height: 74%
  background: conic-gradient(rgba(6, 9, 18, 0.62) calc(var(--cd, 0) * 1turn), transparent 0)
  -webkit-mask: var(--chest-url) center / contain no-repeat
  mask: var(--chest-url) center / contain no-repeat
  pointer-events: none
// Ready: a static warm light (silver for the small one, amber for the big one)
// and a hop every few seconds — transform only, on the compositor.
.meta-btn--chest.is-ready .meta-btn__glyph--treasure
  filter: drop-shadow(0 0 5px rgba(200, 215, 230, 0.85))
.meta-btn--chest.is-big .meta-btn__glyph--treasure
  filter: drop-shadow(0 0 6px rgba(255, 170, 30, 0.95))
.meta-btn--chest.is-ready .meta-btn__disc
  animation: chest-hop 2.6s ease-in-out 0.4s infinite
@keyframes chest-hop
  0%, 70%, 100%
    transform: translateY(0) scale(1)
  78%
    transform: translateY(-14%) scale(1.06, 0.96)
  86%
    transform: translateY(0) scale(1.04, 0.94)
  92%
    transform: translateY(-4%) scale(1)
.meta-btn__timer
  position: absolute
  left: 50%
  bottom: -7px
  translate: -50% 0
  min-width: 82%
  padding: 0 4px
  display: inline-flex
  align-items: center
  justify-content: center
  gap: 1px
  +rk-chip(17px)
  font-size: 10px
  line-height: 1
  color: #f4ead2
  white-space: nowrap
  pointer-events: none
  &.is-small
    color: #e7ecf5
  &.is-big
    color: var(--rk-gold-hi, #ffe08a)
.meta-btn__timer-gem
  width: 11px
  height: 11px
@media (prefers-reduced-motion: reduce)
  .meta-btn--chest.is-ready .meta-btn__disc
    animation: none

// The war chest's balance on its violet plate, hanging off the disc's bottom.
// Re-keyed on every change, so it pops when gold lands or is spent.
.meta-btn__chest
  position: absolute
  left: 50%
  bottom: -7px
  translate: -50% 0
  min-width: 78%
  padding: 0 4px
  // the painted chip plate (Rune Forge), not the old violet pill
  +rk-chip(17px)
  display: grid
  place-items: center
  filter: drop-shadow(0 2px 0 rgba(3, 6, 12, 0.55))
  +rk-display(10px)
  color: var(--rk-gold-hi)
  line-height: 1
  text-align: center
  white-space: nowrap
  font-variant-numeric: tabular-nums
  pointer-events: none
  animation: meta-chest-pop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1)

@keyframes meta-chest-pop
  0%
    scale: 0.6
  60%
    scale: 1.2
  100%
    scale: 1

// A claim waiting: the gold glow is pre-drawn behind the disc and its OPACITY
// pulses (compositor). An animated box-shadow re-blurred on the main thread
// every frame and kept the idle shop awake (PERF-LEDGER "idle-shop").
.meta-btn.has-claim::before
  content: ''
  position: absolute
  inset: 0
  border-radius: 50%
  box-shadow: 0 0 14px rgba(255, 210, 90, 0.85)
  opacity: 0
  pointer-events: none
  animation: meta-claim 1.6s ease-in-out infinite

.meta-btn__glyph
  width: 56%
  height: 56%
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.6))
// A painted icon carries its own margin and outline: a touch bigger.
.meta-btn__glyph--art, .meta-btn__corner--art, .meta-toast__icon--art
  object-fit: contain
  -webkit-user-drag: none
.meta-btn__glyph--art
  width: 66%
  height: 66%

.meta-btn__tease
  position: absolute
  inset: 10%
  filter: brightness(0) drop-shadow(0 0 3px var(--tc)) drop-shadow(0 0 6px var(--tc))
  opacity: 0.9
  animation: meta-ghost 2.8s ease-in-out infinite

.meta-btn__corner
  position: absolute
  right: 8%
  bottom: 8%
  width: 32%
  height: 32%
  color: var(--rk-rune)
  filter: drop-shadow(0 1px 1px #000)

.meta-btn__badge
  position: absolute
  top: -4px
  right: -4px
  min-width: 20px
  height: 20px
  padding: 0 4px
  display: grid
  place-items: center
  // the painted ember gem (badge-dot), or a drawn one
  +rk-art-whole(badge-dot)
  border-radius: 999px
  background: var(--rk-badge-dot-clear, radial-gradient(circle at 40% 35%, #ff9a6a, #d6361c 70%))
  box-shadow: var(--rk-badge-dot-clear, inset 0 0 0 1.5px var(--rk-bronze), 0 0 0 1px var(--rk-ink))
  +rk-display(10px)
  color: #fff
  line-height: 1

.meta-btn__dot
  position: absolute
  top: -1px
  right: -1px
  width: 14px
  height: 14px
  border-radius: 50%
  +rk-art-whole(badge-dot)
  background: var(--rk-badge-dot-clear, radial-gradient(circle at 40% 35%, #ff9a6a, #d6361c 70%))
  box-shadow: var(--rk-badge-dot-clear, inset 0 0 0 1.5px var(--rk-bronze), 0 0 0 1px var(--rk-ink))
  animation: meta-dot 1.2s ease-in-out infinite

.meta-toast
  position: absolute
  top: 0
  left: calc(100% + 8px)
  display: inline-flex
  align-items: center
  gap: 0.35rem
  max-width: min(60vw, 16rem)
  padding: 0.35rem 0.7rem 0.35rem 0.45rem
  +rk-plate
  box-shadow: var(--rk-plate-rim, inset 0 0 0 0.09em var(--rk-gold), inset 0 0.16em 0 rgba(255, 255, 255, 0.1)), var(--rk-depth-1), 0 0 12px rgba(255, 210, 90, 0.35)
  +rk-display(0.78rem)
  white-space: nowrap
  pointer-events: none
  z-index: 40

  span
    overflow: hidden
    text-overflow: ellipsis

  &--left
    left: auto
    right: calc(100% + 8px)

  &--bp
    box-shadow: inset 0 0 0 0.09em var(--rk-violet), inset 0 0.16em 0 rgba(255, 255, 255, 0.1), var(--rk-depth-1), 0 0 12px rgba(185, 140, 255, 0.35)

.meta-toast__icon
  width: 1.3rem
  height: 1.3rem
  flex: 0 0 auto
  color: var(--rk-gold)

.meta-toast--bp .meta-toast__icon
  color: var(--rk-violet)

.meta-toast-enter-active
  transition: opacity 0.2s ease, transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1)
.meta-toast-leave-active
  transition: opacity 0.3s ease, transform 0.3s ease
.meta-toast-enter-from
  opacity: 0
  transform: translateX(-12px) scale(0.85)
.meta-toast-leave-to
  opacity: 0
  transform: translateX(-6px)

.meta-btn-enter-active
  transition: transform 0.45s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.25s ease
.meta-btn-enter-from
  transform: scale(0.2)
  opacity: 0
.meta-btn-move
  transition: transform 0.35s ease

@keyframes meta-claim
  0%, 100%
    opacity: 0
  50%
    opacity: 1

@keyframes meta-ghost
  0%, 100%
    opacity: 0.55
    transform: scale(0.96)
  50%
    opacity: 0.95
    transform: scale(1.04)

@keyframes meta-dot
  0%, 100%
    transform: scale(1)
  50%
    transform: scale(1.25)

@media (prefers-reduced-motion: reduce)
  .meta-btn__tease, .meta-btn.has-claim::before, .meta-btn__dot, .meta-btn__chest
    animation: none

// Weak devices (useQuality `fxCalm`, 2026-12-15): no glow and no loop on the meta
// buttons — the claim glow is gone, the red pin and the chest stand still, the
// teased feature is a plain silhouette. (Whole selector inside :global, see LineView.)
:global(html.fx-calm .meta-btn.has-claim::before)
  display: none
:global(html.fx-calm .meta-btn__dot), :global(html.fx-calm .meta-btn--chest.is-ready .meta-btn__disc)
  animation: none
:global(html.fx-calm .meta-btn__tease)
  animation: none
  filter: brightness(0)
  opacity: 0.75
:global(html.fx-calm .meta-btn--chest.is-ready .meta-btn__glyph--treasure), :global(html.fx-calm .meta-btn--chest.is-big .meta-btn__glyph--treasure)
  filter: none
</style>
