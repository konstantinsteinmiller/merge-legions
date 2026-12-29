<script setup lang="ts">
/**
 * Merge Legions — the one scene (GDD §11). Boots straight into the run: no
 * menu, the shop of the current round is the first thing on screen.
 *
 *   ┌ HUD — hearts · win pips → crown · round gold · league · mute · ⚙
 *   ├ ARENA (self-driving `LegionArena`) — 29–46 % tall in the shop (what the
 *   │   controls leave), growing to 60 % in battle while the shop folds away;
 *   │   trait chips + relic strip ride its top edge, the meta buttons its right
 *   │   edge (shop only)
 *   ├ BENCH — 2×4 merge grid
 *   ├ SHOP — unit cards + relic card: one row of 3 in rounds 1–2, two rows
 *   │   (3 + 2, 3 + 3) on a phone from round 3 (morphs into the sell zone
 *   │   while an owned unit is in hand)
 *   └ [⟳] [   F I G H T   ] [▶⟳] — the thumb zone
 *
 * Landscape / desktop: arena left, a controls console right (bench · shop ·
 * FIGHT). A short landscape (a phone on its side) gets the compact console
 * instead: bench 2 × 4 beside a 2 × 3 shop, the FIGHT row under the arena.
 * Sizes come from the measured stage, not fixed px: the arena takes what the
 * controls leave (within a band), the bench is the largest 2×4 that fits its
 * box. Safe-area insets all round; the Android nav-bar strip is reserved at
 * the bottom (`androidNavBarPx`, a floor over the reported inset).
 *
 * All pointer input for units / cards goes through ONE pipeline
 * (`useLegionDrag`, installed on this root). Mounted once here: ParticleCanvas,
 * TierRevealFx, the FX layer (ghost, flights, tips), LessonLayer, RunEndModal,
 * GarrisonReportModal, MetaButtons and the Options modal.
 */
import { lowFx as lowFxRef, startPlayFpsWatch } from '@/use/useQuality'
import { startPlayClock } from '@/use/usePlayClock'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import useLegionRun from '@/use/useLegionRun'
import useLegionDrag from '@/use/useLegionDrag'
import { installLegionAnalytics } from '@/use/useLegionAnalytics'
import useLegionText from '@/use/useLegionText'
import { useMusic } from '@/use/useSound'
import useScreenshake from '@/use/useScreenshake'
import { showTip } from '@/use/useLegionFx'
import { sourceFromKey } from '@/use/legionDragIntent'
import { FAMILIES, portraitTier } from '@/game/legion/families'
import { previewOpponent } from '@/game/legion/opponents'
import { bossFor } from '@/game/legion/bots'
import { leagueFor, arenaArtKey } from '@/game/legion/leagues'
import { bossArt, WALKER_ART } from '@/components/legion/arena/arenaLook'
import type { BattleUnitSpec, UnitRef } from '@/game/legion/types'
import type { FamilyId } from '@/game/legion/types'
import { useI18n } from 'vue-i18n'
import { unitStatLines } from '@/use/unitStatLines'
import type { ArtKey } from '@/game/artCatalogue'
import { demandedArtKeys, probeArtKeys, shippedSrc, whenArtSettled } from '@/use/useArtOverrides'
import { img as primeCanvasImage } from '@/components/legion/arena/arenaCanvas'
import { preloadFirstScreenKit, PROLOGUE_GATE_KIT, runeKitSrc } from '@/use/useRuneKit'
import { garrisonReport } from '@/use/useGarrison'
import { releaseDeferredLoading, trackSplashAsset, markSceneReady, decodeSrc, SPLASH_CAP_MS } from '@/use/useAssets'
import { loaderGone, whenLoaderGone } from '@/use/useLoaderGone'
import { lateComponent, loadRecapCard, loadRunEndModal, loadGarrisonReportModal, loadOptionsModal, loadLeaderboardModal } from '@/use/useLateUi'
import { leaderboardListEnabled } from '@/use/useLeaderboard'
import { INTRO_ENABLED, isIntroCandidate, installIntroTriggers } from '@/use/useIntro'
import { introArtSrcs } from '@/use/introArt'
import { RELIC_OFFER_FROM_ROUND, RELIC_SLOTS, unitOffersForRound } from '@/game/legion/constants'
import { featureVisible } from '@/use/useFeatureReveal'
import { windowWidth, windowHeight, androidNavBarPx, isRoomyHud } from '@/use/useUser'
import { isAwaitingPlayer, isGamePaused } from '@/use/useGamePause'

import LegionHud from '@/components/legion/LegionHud.vue'
import LegionArena from '@/components/legion/LegionArena.vue'
import TraitChips from '@/components/legion/TraitChips.vue'
import RelicStrip from '@/components/legion/RelicStrip.vue'
import BenchGrid from '@/components/legion/BenchGrid.vue'
import ShopBar from '@/components/legion/ShopBar.vue'
import FightButton, { nudgeFight, requestFight } from '@/components/legion/FightButton.vue'
import { onLegionEvent } from '@/game/legion/events'
import { isAnyModalOpen } from '@/use/useModalState'
import RerollButton from '@/components/legion/RerollButton.vue'
import KitFrame from '@/components/legion/KitFrame.vue'
import PadCounter from '@/components/legion/PadCounter.vue'
const RecapCard = lateComponent(loadRecapCard)
import ResumeBanner from '@/components/legion/ResumeBanner.vue'
import FusionTease from '@/components/legion/FusionTease.vue'
import MergeHint from '@/components/legion/MergeHint.vue'
import LegionFxLayer from '@/components/legion/LegionFxLayer.vue'
import LessonLayer from '@/components/legion/LessonLayer.vue'
import IntroOverlay from '@/components/legion/IntroOverlay.vue'
import AdRerollButton from '@/components/legion/meta/AdRerollButton.vue'
import MetaButtons from '@/components/legion/meta/MetaButtons.vue'
const RunEndModal = lateComponent(loadRunEndModal)
/** The global board, opened from any rank badge (HUD chip, run-end card) — live-board builds only. */
const LeaderboardModal = lateComponent(loadLeaderboardModal)
const lbList = leaderboardListEnabled
const GarrisonReportModal = lateComponent(loadGarrisonReportModal)
import ParticleCanvas from '@/components/organisms/ParticleCanvas.vue'
// Merge celebrations: nothing to celebrate before the first merge — after the loading screen.
const TierRevealFx = lateComponent(() => import('@/components/organisms/TierRevealFx.vue'))
const OptionsModal = lateComponent(loadOptionsModal)

const legion = useLegionRun()
// Poki fit-test events: here, so it hears the boot events (they go out a microtask after setup).
if (import.meta.env.VITE_APP_POKI === 'true') installLegionAnalytics()
// The story intro waits for the first run's round 3 (useIntro).
const uninstallIntroTriggers = installIntroTriggers()
onBeforeUnmount(() => uninstallIntroTriggers())
const { unitName, familyName, relicName, relicDesc } = useLegionText()
const { startBattleMusic, stopBattleMusic } = useMusic()
const { shakeStyle } = useScreenshake()

const rootEl = ref<HTMLElement | null>(null)
const stageEl = ref<HTMLElement | null>(null)
const showOptions = ref(false)

const phase = computed(() => legion.phase.value)
const inBattle = computed(() => phase.value === 'battle')
/** The fight is won or lost and its banner is about to go (LegionArena `wrapUp`): the stage moves back to its shop
 *  shape NOW, so the recap opens over a still scene instead of a sliding one (owner 2026-12-29). */
const settled = ref(false)
const onWrapUp = (): void => { settled.value = true }
watch(phase, () => { settled.value = false }, { flush: 'sync' })
const fighting = computed(() => inBattle.value && !settled.value)
/** The console makes room for the recap card: its bench, shop and FIGHT row are out of sight. */
const recapStage = computed(() => phase.value === 'recap' || settled.value)
/** The first run's show-off prologue: one Ember, the shop folded away, FIGHT bouncing. Only
 *  FIGHT starts it (event analysis 0.3.4 item B, 2026-12-16): a tap anywhere used to start it
 *  too, so a click into the frame or to unmute counted as "started the fight". A tap elsewhere
 *  now makes FIGHT jump instead — except on a control of its own or while a modal is up. */
const battleFirst = computed(() => legion.battleFirst.value)
/** #16: the prologue opens on its free card — the shop row shows it, FIGHT waits for the merge. */
const prologueCard = computed(() => legion.prologueCard.value)
const onSceneTap = (e: MouseEvent): void => {
  if (!battleFirst.value || prologueCard.value || isAnyModalOpen.value) return
  const t = e.target as Element | null
  const control = t?.closest?.('button, a, [role="button"], input, select, label')
  if (control) return // the FIGHT button fights itself; any other control does its own job
  nudgeFight()
}
/** The battle layout (a tall arena, no shop row): every battle, and the battle-first round, whose
 *  folded shop would otherwise leave an empty strip — the show-off fight gets the room instead. */
// Idea 2 (0.6.1, owner 2026-12-21): the prologue's free card now stands in the arena over its twin
// (PrologueCard), so the shop row stays folded for the whole prologue.
const bigArena = computed(() => fighting.value || battleFirst.value)
/** Idea 1 + 2 (0.6.1): the whole stage — the console slides away in battle and for the prologue
 *  (its free card stands in the arena; nothing on the console is needed there). */
const stage = computed(() => fighting.value || battleFirst.value)
// #16: the prologue's merge starts its fight by itself, once the line's rank-up has had its beat
// (the drag was the player's gesture; FIGHT_REQUEST runs the same press as the button).
const PROLOGUE_FIGHT_AFTER_MERGE_MS = 900
/** A discovery merge (a first-time player's, always) shows the "NEW UNIT!" reveal with the #17
 *  evolution strip (on screen from 0.6 s): the fight waits until the "?" has been seen ~2 s. */
const PROLOGUE_FIGHT_AFTER_DISCOVERY_MS = 2700
const offPrologueMerge = onLegionEvent((e) => {
  if (e.type !== 'merge' || !legion.run.value.showOff) return
  const wait = e.discovered ? PROLOGUE_FIGHT_AFTER_DISCOVERY_MS : PROLOGUE_FIGHT_AFTER_MERGE_MS
  window.setTimeout(() => { if (battleFirst.value && phase.value === 'shop') requestFight() }, wait)
})
onBeforeUnmount(offPrologueMerge)
// #perf-1: a weak device pauses the ambient CSS animations while a battle runs
const lowFx = lowFxRef
/** The recap card: built out of sight while the battle still ends (`prepareRecap`), opened by the recap phase. */
const showRecap = computed(() => {
  const r = legion.recapRun.value
  return r.phase === 'recap' && r.history.length > 0 && !r.showOff
})
const recapKey = computed(() => `${legion.recapRun.value.round}-${legion.recapRun.value.history.length}`)
// The show-off prologue counts nothing, so its recap (a "+1" on a crown track that stays 0/10) only
// stood between a first-time player and the game (owner, 2026-12-16: "not so lengthy until the player
// can finally play"): it closes itself once the victory banner has had its moment (the arena's
// walk-back to the line needs the battle's finish sequence done, as after a tapped recap).
// 2026-12-17: 1100 → 500 ms, part of the owner's "prologue fight max 10 s" (FIGHT → round 1 shop).
const PROLOGUE_RECAP_MS = 500
watch(() => phase.value === 'recap' && !!legion.run.value.showOff, (prologueDone) => {
  if (!prologueDone) return
  window.setTimeout(() => { if (phase.value === 'recap' && legion.run.value.showOff) legion.closeRecap() }, PROLOGUE_RECAP_MS)
})
// Poki playtest recorder (utils/pokiRecording.ts): its DOM snapshots freeze the main thread for a second or more, so they are
// taken while the game waits for the player — the shop or the recap, and no press for AWAIT_QUIET_MS (never mid-drag).
const AWAIT_QUIET_MS = 2500
let lastPressAt = 0
let awaitTimer = 0
const onAnyPress = (): void => { lastPressAt = performance.now(); isAwaitingPlayer.value = false }
const updateAwaiting = (): void => {
  isAwaitingPlayer.value = phase.value !== 'battle' && performance.now() - lastPressAt >= AWAIT_QUIET_MS
}
if (import.meta.env.VITE_APP_POKI === 'true') {
  watch(phase, updateAwaiting, { immediate: true })
  onMounted(() => {
    window.addEventListener('pointerdown', onAnyPress, true)
    awaitTimer = window.setInterval(updateAwaiting, 500)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('pointerdown', onAnyPress, true)
    window.clearInterval(awaitTimer)
  })
}

// ─── Drag / tap pipeline + long-press tips ──────────────────────────────────
const { t, locale } = useI18n()
/** A unit's info tip: name, family, and its stat grid (owner 2026-12-20). */
const showUnitTip = (u: UnitRef, el: HTMLElement): void => {
  showTip(el, unitName(u), familyName(u.family), FAMILIES[u.family].color, {
    stats: unitStatLines(u, locale.value, t),
    bodyIcon: shippedSrc(`images/legion/ui/families/${u.family}.webp`)
  })
}
useLegionDrag(rootEl, {
  // A tap that picks up an owned unit (tap-to-move) shows what it is, too.
  onSelect: (key, el) => {
    const src = sourceFromKey(key, {
      phase: legion.phase.value,
      gold: legion.gold.value,
      bench: legion.bench.value,
      line: legion.line.value,
      offers: legion.offers.value,
      sellEnabled: featureVisible('sell'),
      relics: legion.relics.value,
      relicSlots: RELIC_SLOTS
    })
    if (src?.kind === 'owned') showUnitTip(src.unit, el)
  },
  onLongPress: (key, el) => {
    const src = sourceFromKey(key, {
      phase: legion.phase.value,
      gold: legion.gold.value,
      bench: legion.bench.value,
      line: legion.line.value,
      offers: legion.offers.value,
      sellEnabled: featureVisible('sell'),
      relics: legion.relics.value,
      relicSlots: RELIC_SLOTS
    })
    if (!src) return
    if (src.kind === 'owned' || src.offer.unit) {
      showUnitTip(src.kind === 'owned' ? src.unit : src.offer.unit!, el)
      return
    }
    if (src.offer.relic) showTip(el, relicName(src.offer.relic), relicDesc(src.offer.relic))
  }
})

// ─── Layout ─────────────────────────────────────────────────────────────────
/** Arena | console side by side whenever the viewport is clearly landscape. */
const sideBySide = computed(() => windowWidth.value > windowHeight.value * 1.15)
/**
 * Where the reroll button stands (owner 2026-12-26: beside FIGHT nobody looking at the shop
 * saw it on a phone on its side either):
 *   `head`  a strip over the cards — portrait; the compact console when its six places are full
 *   `card`  a card of its own in the shop's next free place — the compact console
 *   `row`   beside FIGHT — the roomy landscape console, where the two are neighbours
 */
const rerollPlace = computed<'head' | 'card' | 'row'>(() => {
  if (!featureVisible('reroll')) return 'row' // (the button hides itself)
  if (!sideBySide.value) return 'head'
  if (!dims.value.compact) return 'row'
  return shopFull.value ? 'head' : 'card'
})
/** The compact console's 2 × 3 places all hold an offer (five units and a relic). */
const shopFull = computed(() => legion.offers.value.length >= COMPACT_PLACES)
const COMPACT_PLACES = 6
/**
 * Phone portrait (owner, 2026-12-13): the meta buttons covered most of the
 * arena there. They move to a right sidebar beside the bench and the shop,
 * which are sized from the width that is left. Every other layout keeps them
 * on the arena's right edge (tablets have the room).
 */
const metaSide = computed(() => !sideBySide.value && windowWidth.value < 600)
/** MetaButtons' own size: clamp(44px, 10.5vw, 50px); the sidebar is one button wide. */
const metaSize = computed(() => clamp(windowWidth.value * 0.105, 44, 50))

const stageW = ref(0)
const stageH = ref(0)
let ro: ResizeObserver | null = null
const measure = (): void => {
  const el = stageEl.value
  if (!el) return
  stageW.value = el.clientWidth
  stageH.value = el.clientHeight
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))

// ─── Portrait shop geometry ─────────────────────────────────────────────────
// The scene sizes the shop cards itself in portrait and in the compact
// landscape console, and budgets the shop's height from them; ShopBar's
// `.is-sized` rules draw exactly this box.
/** The freeze badge overhangs a card's top edge by this much (OfferCard). */
const SHOP_BADGE_TOP = 7
/** Card height per px of card width (cards are 4:5). */
const CARD_ASPECT = 1.25
/** The cost chip hangs 9 % of the card height below it, per px of card width. */
const CHIP_HANG = 0.09 * CARD_ASPECT
/** Side padding of the shop row (room for the freeze badge on the right card). */
const SHOP_PAD_X = 8
/** Height of the shop box for `rows` rows of `cw`-wide cards: the badge
 *  overhang above, the chip overhang (+2 px ring) below, and between two rows
 *  the chip's overhang + the badge's + 1 px (in a 3 + 2 the lower row's badges
 *  sit right under the upper row's chips). Keep in step with ShopBar `.is-sized`. */
/** Portrait: the strip over the cards that holds the reroll button (owner 2026-12-19:
 *  left of FIGHT a first-timer never saw it; over the cards it reads as "new cards"). */
const SHOP_HEAD = 36
/** The same strip in the compact console, where the cards pay for it. */
const SHOP_HEAD_COMPACT = 30
const shopHeight = (cw: number, rows: number): number =>
  SHOP_BADGE_TOP + rows * cw * CARD_ASPECT + (rows - 1) * (cw * CHIP_HANG + SHOP_BADGE_TOP + 1) + cw * CHIP_HANG + 2

/**
 * How many card places the shop is laid out for. Rounds 1–2 offer 3 units;
 * from round 3 on the shop holds 4–5 units + a relic, and every one of those
 * shops is laid out for the largest (6), so the grid and the card size never
 * change between rounds 3 … end. The class switches with the round-2 FIGHT
 * (battle / recap already make room for the NEXT shop): the switch rides the
 * arena's battle → shop resize, and the recap closes onto a shop that is
 * already the right shape.
 */
const shopSlots = computed(() => {
  const s = legion.run.value
  const round = s.phase === 'shop' ? s.round : s.round + 1
  const cards = unitOffersForRound(round) + (round >= RELIC_OFFER_FROM_ROUND ? 1 : 0)
  const n = legion.offers.value.length
  return cards <= 3 && n <= 3 ? 3 : Math.max(6, n)
})

/** Every size the stage needs, from its measured box. */
const dims = computed(() => {
  const W = stageW.value || windowWidth.value
  const H = stageH.value || windowHeight.value * 0.9
  const roomy = isRoomyHud.value
  // Big screens grow the bench with the viewport instead of floating it in space.
  const cellMax = roomy ? clamp(windowHeight.value * 0.13, 134, 172) : 108
  const cardMax = roomy ? clamp(windowHeight.value * 0.12, 118, 156) : 104
  if (sideBySide.value) {
    const gap = clamp(H * 0.018, 5, 14)
    const benchGap = clamp(H * 0.012, 4, 10)
    const shopH = clamp(H * 0.19, 56, roomy ? cardMax * 1.3 : 104)
    const fightH = clamp(H * 0.13, 42, roomy ? clamp(windowHeight.value * 0.075, 66, 92) : 66)
    if (shopH * 0.84 * 0.8 < 64) {
      // ── Compact console: a phone on its side (stage under ~500 px tall) ──
      // The classic console below would give its one shop row cards under
      // 64 px (84 % of the row, 4:5). Here the bench stands as 2 × 4 beside a
      // 2 × 3 shop, both the full stage height, and the ⟳ · FIGHT · ▶⟳ row
      // moves under the arena. Both are sized by the height; the arena keeps
      // ≥ 52 % of the width — past that, the bigger of cell / card gives first
      // until they match, then both. The console never changes inside a run
      // (3 cards sit as 2 + 1 in the same 2 × 3 column).
      const pad = 6
      const inner = H - pad * 2
      // The painted panel's rim (its border-image width, clamp(16px, 3.6vmin, 26px)):
      // the bench keeps off it at the sides, and its cells give up 10 % so the top
      // and bottom rows sit inside the rim too (owner 2026-12-20, small phones).
      const rim = clamp(Math.min(windowWidth.value, windowHeight.value) * 0.036, 16, 26)
      const padX = Math.round(rim * 0.7)
      const seam = Math.max(2, benchGap * 0.4)
      const cardGap = clamp(H * 0.03, 10, 14)
      // The row stands alone under the arena here: tall enough for the stacked
      // ad-reroll button (≈ 49 px), which would otherwise spill off the screen.
      const rowH = Math.max(fightH, 50)
      const perCardW = shopHeight(1, 3) - shopHeight(0, 3)
      let cell = Math.min(cellMax, (inner - benchGap * 3) / 4) * 0.9
      let cardW = Math.min(cardMax, (inner - shopHeight(0, 3)) / perCardW)
      const benchColW = (): number => cell * 2 + benchGap
      // The meta buttons get their own column at the console's right edge
      // (owner 2026-12-14: on the arena they wrapped into a 3 × 2 block over
      // the units). Sized from the stage height so six fit in one column.
      const metaW = clamp((inner - 5 * 6) / 6, 30, 44)
      // (+1 px: the CSS gets these rounded to 0.1 px, and a row a hair too
      // narrow for its two cards would wrap them into one column.)
      const shopColW = (): number => cardW * 2 + cardGap + SHOP_PAD_X * 2 + 1
      const consoleW = (): number => padX * 2 + benchColW() + seam + shopColW() + seam + metaW
      let over = consoleW() - (W * 0.48 - gap)
      if (over > 0) {
        const first = Math.min(Math.abs(cell - cardW), over / 2)
        if (cell > cardW) cell -= first
        else cardW -= first
        over -= first * 2
        if (over > 0) {
          cell -= over / 4
          cardW -= over / 4
        }
      }
      const cw = consoleW()
      const colW = shopColW()
      // All six places taken: the reroll strip goes over the cards, which give up its height.
      // The columns keep their width, so the arena never changes size between two shops.
      const head = shopFull.value && featureVisible('reroll') ? SHOP_HEAD_COMPACT : 0
      if (head) cardW = Math.min(cardW, (inner - head - shopHeight(0, 3)) / perCardW)
      // The row under the arena shrinks to 72 % in battle (as in portrait) and
      // the arena takes that back; in the recap it is full height again, so
      // closing the recap moves nothing.
      const arenaShop = H - rowH - gap
      // Idea 1 (event analysis 0.6.1, owner 2026-12-21): in battle the console slides off and
      // the row under the arena fades — the fight gets the whole stage.
      return {
        sbs: true, compact: true, sized: true, gap, benchGap, shopH: shopHeight(cardW, 3) + head, fightH: rowH, cellMax, cardMax, cw,
        head, blockW: cardW * 2 + cardGap,
        arenaH: stage.value ? H : bigArena.value ? H - rowH * 0.72 - gap : arenaShop, arenaW: stage.value ? W : W - cw - gap, arenaShop,
        rows: 3, cols: 2, cardW, cardGap, benchCols: 2, benchColW: benchColW(), shopColW: colW, metaW, padX, seam
      }
    }
    const benchBox = H - shopH - fightH - gap * 2
    const cell = Math.min(cellMax, (benchBox - benchGap) / 2)
    // The console is as wide as its 2×4 needs (+ breathing room), within a band.
    const cw = clamp(Math.max(cell * 4 + benchGap * 3 + 24, W * 0.36), 280, Math.min(W * 0.46, 780))
    const flat = { sbs: true, compact: false, sized: false, gap, benchGap, shopH, fightH, cellMax, cardMax, cw, arenaH: H, arenaW: stage.value ? W : W - cw - gap, arenaShop: H, rows: 1, cols: 0, cardW: 0, cardGap: 0, benchCols: 4, benchColW: 0, shopColW: 0 }
    // A squarer screen (a tablet on its side, 4:3) leaves the console tall and
    // narrow: one shop row of six would shrink the cards to ~70 px under a
    // band of empty panel. When the height left over below the bench holds
    // bigger cards, the scene sizes them itself, as in portrait: one row of
    // three (rounds 1–2), or 3 + 3 from round 3.
    const padC = clamp(Math.min(windowWidth.value, windowHeight.value) * 0.03, 14, 22)
    const rowW = cw - padC * 2 - SHOP_PAD_X * 2
    const roomFor = (c: number): number => H - padC * 2 - fightH - gap * 2 - (c * 2 + benchGap + 8)
    const slots = shopSlots.value
    const sGap = clamp(W * 0.012, 8, 14)
    const fitW = (rows: number, c = cell): number => {
      const cols = rows === 1 ? slots : Math.ceil(slots / 2)
      const byW = (rowW - (cols - 1) * sGap - (rows === 1 && slots > 3 ? sGap : 0)) / cols
      const byH = (roomFor(c) - 9 - 8 * (rows - 1)) / (rows * (CARD_ASPECT + CHIP_HANG))
      return Math.min(cardMax, byW, byH)
    }
    // What the unsized single row gives today (its height band, or the width).
    const flatW = Math.min((shopH - 9) / (CARD_ASPECT + CHIP_HANG), (rowW - slots * sGap) / slots)
    // A short wide screen (playtest 2026-12-19, 1100 × 620): six cards in one
    // row came out ~65 px under bench tiles of 100+. The bench may give up to
    // 30 % of its cell so the shop's 3 + 3 gets real cards: the cell that
    // best balances the two (cards as big as a bench tile) wins.
    let benchCell = cell
    if (slots > 3) {
      let best = Math.min(cell, fitW(2, cell))
      for (let c = cell - 2; c >= cell * 0.7; c -= 2) {
        const score = Math.min(c, fitW(2, c))
        if (score > best + 0.5) { best = score; benchCell = c }
      }
    }
    const rows = slots > 3 && fitW(2, benchCell) > fitW(1, benchCell) ? 2 : 1
    const cardW = fitW(rows, benchCell)
    if (cardW < flatW * 1.15) return flat
    return { ...flat, sized: true, cellMax: benchCell, shopH: shopHeight(cardW, rows), rows, cols: rows === 1 ? slots : Math.ceil(slots / 2), cardW, cardGap: sGap }
  }
  // Portrait: the stage is shared out between arena · bench · shop · FIGHT.
  // The shop cards get a real size first (≈ the bench cell), the arena takes
  // what is left within [29 %, 46 %] of the stage (see the give-back ladder
  // below for a short stage).
  const gap = clamp(H * 0.011, 4, 9)
  const benchGap = clamp(W * 0.016, 4, 8)
  const fightH = clamp(H * 0.075, 46, 66)
  // Bench and shop share the width the meta sidebar leaves (phone portrait).
  const side = metaSide.value ? metaSize.value + 6 : 0
  const Wc = W - side
  const cellFull = Math.min(cellMax, (Math.min(Wc, 520) - benchGap * 3) / 4)
  const cellMin = Math.min(cellFull, Math.max(60, Wc * 0.2))

  // Shop grid: one row while every card still gets a real size (3 cards, or a
  // tablet), otherwise two rows of up to ⌈slots / 2⌉ (3 + 3, 3 + 2).
  const slots = shopSlots.value
  const rowW = Wc - 2 * SHOP_PAD_X
  const cardGap = clamp(W * 0.03, 6, 14)
  const floorW = Math.min(cardMax, Wc * 0.236)
  const oneRowW = (rowW - (slots - 1) * cardGap - (slots > 3 ? cardGap : 0)) / slots
  const rows = oneRowW >= Math.min(floorW, 96) ? 1 : 2
  const cols = rows === 1 ? slots : Math.ceil(slots / 2)
  // Two rows: the relic takes no extra gap, so the columns line up.
  const capW = Math.min(cardMax, rows === 1 ? oneRowW : (rowW - (cols - 1) * cardGap) / cols)
  const wantW = rows === 1 ? capW : Math.min(capW, Wc * 0.24)
  const lowW = Math.min(wantW, floorW)
  const perCardW = shopHeight(1, rows) - shopHeight(0, rows)

  const head = featureVisible('reroll') ? SHOP_HEAD : 0
  const avail = H - fightH - gap * 3 - head
  const arenaMin = H * 0.29
  const arenaMax = H * 0.46
  let cardW = wantW
  let cell = cellFull
  const arenaLeft = (): number => avail - (cell * 2 + benchGap) - shopHeight(cardW, rows)
  // Short of room: give back in order until the arena reaches its floor — the
  // cards down to their target (≈ 0.236 W), the bench down to 0.2 W, the cards
  // down to the bench's size, then both together (not under 52 px).
  const giveBack = (take: (short: number) => void): void => {
    const short = arenaMin - arenaLeft()
    if (short > 0) take(short)
  }
  giveBack((s) => { cardW = Math.max(lowW, cardW - s / perCardW) })
  giveBack((s) => { cell = Math.max(cellMin, cell - s / 2) })
  giveBack((s) => { cardW = Math.max(Math.min(cardW, cell), cardW - s / perCardW) })
  giveBack((s) => {
    const d = s / (perCardW + 2)
    cardW = Math.max(Math.min(cardW, 52), cardW - d)
    cell = Math.max(Math.min(cell, 52), cell - d)
  })
  let arena = arenaLeft()
  if (arena > arenaMax && cardW < capW) {
    // A tall phone: the cards grow before the arena outgrows its band.
    cardW = Math.min(capW, cardW + (arena - arenaMax) / perCardW)
    arena = arenaLeft()
  }
  // Below the floor even so (a tiny viewport): the bench box absorbs it.
  const arenaShop = clamp(arena, arenaMin, arenaMax)
  const shopH = shopHeight(cardW, rows) + head
  const arenaBattle = H * 0.6
  const blockW = cols * cardW + (cols - 1) * cardGap + (rows === 1 && slots > 3 ? cardGap : 0)
  return { sbs: false, compact: false, sized: true, gap, benchGap, shopH, fightH, head, blockW, cellMax, cardMax, cw: W, arenaH: bigArena.value ? arenaBattle : arenaShop, arenaW: W, arenaShop, rows, cols, cardW, cardGap, benchCols: 4, benchColW: 0, shopColW: 0, side }
})

/** Meta buttons the arena's right edge has room for in one column (below the
 *  relic strip); more wrap into a second column instead of spilling onto the
 *  bench. MetaButtons: size clamp(44px, 10.5vw, 50px), gap clamp(6px, 1.4vh, 10px). */
const metaRows = computed(() => {
  const size = clamp(windowWidth.value * 0.105, 44, 50)
  const g = clamp(windowHeight.value * 0.014, 6, 10)
  return Math.max(1, Math.floor((dims.value.arenaShop - 50 - 6 + g) / (size + g)))
})

/** The phone-portrait sidebar: as many buttons per column as fit beside the
 *  bench and the shop (above the FIGHT row). */
const metaSideRows = computed(() => {
  const d = dims.value
  const H = stageH.value || windowHeight.value * 0.9
  const g = clamp(windowHeight.value * 0.014, 6, 10)
  const room = H - d.arenaShop - d.gap * 2 - d.fightH
  return Math.max(1, Math.floor((room + g) / (metaSize.value + g)))
})

/** The compact console's meta column: buttons per column in the stage height. */
const compactMetaRows = computed(() => {
  const d = dims.value
  const H = stageH.value || windowHeight.value * 0.9
  const w = 'metaW' in d ? (d.metaW as number) : 44
  return Math.max(1, Math.floor((H - 12 + 6) / (w + 6)))
})

const stageStyle = computed<Record<string, string>>(() => {
  const d = dims.value
  return {
    '--gap': `${d.gap.toFixed(1)}px`,
    '--bench-gap': `${d.benchGap.toFixed(1)}px`,
    '--shop-h': `${bigArena.value ? 0 : d.shopH.toFixed(1)}px`,
    '--shop-h-full': `${d.shopH.toFixed(1)}px`,
    '--shop-head': `${'head' in d ? (d.head as number) : 0}px`,
    '--shop-block-w': `${'blockW' in d ? (d.blockW as number).toFixed(1) : 0}px`,
    '--fight-h': `${d.fightH.toFixed(1)}px`,
    '--cell-max': `${d.cellMax.toFixed(1)}px`,
    '--card-max': `${d.cardMax.toFixed(1)}px`,
    '--cw': `${d.cw.toFixed(1)}px`,
    '--arena-h': `${d.arenaH.toFixed(1)}px`,
    '--arena-shop-h': `${d.arenaShop.toFixed(1)}px`,
    '--arena-w': `${d.arenaW.toFixed(1)}px`,
    '--meta-side': `${(('side' in d ? d.side : 0) as number).toFixed(1)}px`,
    ...(!d.sized ? {} : { '--shop-card-w': `${d.cardW.toFixed(1)}px`, '--shop-gap': `${d.cardGap.toFixed(1)}px` }),
    ...(d.compact ? { '--bench-col-w': `${d.benchColW.toFixed(1)}px`, '--shop-col-w': `${d.shopColW.toFixed(1)}px`, '--meta-w': `${(('metaW' in d ? d.metaW : 44) as number).toFixed(1)}px`, '--console-pad-x': `${('padX' in d ? d.padX : 6) as number}px`, '--console-seam': `${(('seam' in d ? d.seam : 4) as number).toFixed(1)}px` } : {})
  }
})

// ─── Safe areas ─────────────────────────────────────────────────────────────
const bottomInset = computed(() => androidNavBarPx.value > 0
  ? `max(env(safe-area-inset-bottom, 0px), ${androidNavBarPx.value}px)`
  : 'env(safe-area-inset-bottom, 0px)')
/**
 * Side insets only when the game owns the screen edges. Inside a portal's iframe the host lays its own bar along the
 * notch side (CrazyGames' landscape sidebar), yet iOS still reports the full landscape inset to the frame — 59 px of
 * camera cut-out on a Dynamic Island phone, reserved a second time, which squeezed the arena and shop right with an
 * empty band on the left (owner, 2026-12-17). Top and bottom stay: the home bar and the status bar are ours to clear.
 */
const inFrame = ((): boolean => { try { return window.self !== window.top } catch { return true } })()
const sideInset = (side: 'left' | 'right'): string => inFrame ? '8px' : `calc(8px + env(safe-area-inset-${side}, 0px))`
const padStyle = computed(() => ({
  paddingTop: 'calc(4px + env(safe-area-inset-top, 0px))',
  paddingBottom: `calc(6px + ${bottomInset.value})`,
  paddingLeft: sideInset('left'),
  paddingRight: sideInset('right')
}))

// ─── Rune Forge UI kit (roadmap #1, Phase B): painted parts as CSS variables ──

// ─── Backdrop ───────────────────────────────────────────────────────────────
// No painted backdrop: the arena, the bench and the shop cover nearly all of
// it, so a 1080×1920 / 1920×1080 painting was a big download and a full-screen
// layer for a few visible pixels. The scene draws a cheap slate gradient in
// CSS instead (the paintings stay on disk for the promotion art).
const bgStyle = computed<Record<string, string>>(() => ({}))

// #hot-1: the units this save shows are fetched first; the rest of the art and
// the SFX warm-up follow once the scene has painted and the link is quiet.
const specArt = (u: BattleUnitSpec): ArtKey | null => {
  if (u.kind === 'fighter') return FAMILIES[u.family] ? `fighter-${portraitTier(u.family, u.rank)}` as ArtKey : null
  if (u.kind === 'walker') return WALKER_ART[u.walker] ?? null
  if (u.kind === 'boss') return bossArt(u.boss)
  return null
}
/** Art the coming battle shows, for the save the scene opens on. */
const battleArtKeys = (): Set<ArtKey> => {
  const s = legion.run.value
  const profile = legion.profile.value
  const out = new Set<ArtKey>()
  try {
    for (const u of previewOpponent(s, profile).units ?? []) {
      const k = u ? specArt(u) : null
      if (k) out.add(k)
    }
  } catch { /* the preview is a nicety here */ }
  const league = leagueFor(profile.trophies).index
  out.add(arenaArtKey(league, false))
  const round = Math.max(1, s.round)
  const nextBoss = Math.ceil(round / 5) * 5
  if (nextBoss - round <= 2) {
    out.add(arenaArtKey(league, true))
    out.add(bossArt(bossFor(s.runIndex, nextBoss)))
  }
  return out
}

const dressing = ref(true)
const releaseWhenSettled = (): void => {
  const s = legion.run.value
  const keys = new Set<ArtKey>()
  const fams = new Set<FamilyId>()
  const add = (u: { family: FamilyId; rank: number } | null | undefined): void => {
    if (u && FAMILIES[u.family]) {
      keys.add(`fighter-${portraitTier(u.family, u.rank)}` as ArtKey)
      fams.add(u.family)
    }
  }
  for (const u of s.line) add(u)
  for (const u of s.bench) add(u)
  for (const o of s.shop.offers) {
    add(o.unit)
    // …and the form it merges into: the first merge lesson shows it as the hint's result.
    if (o.unit) add({ family: o.unit.family, rank: o.unit.rank + 1 })
  }
  probeArtKeys(keys)
  // The coming battle too (owner 2026-12-14: a returning player can open on a
  // boss round, and Glorp's tower drew late): the opponent the shop previews —
  // its fighters, walkers and boss —, the boss of a boss round within two
  // rounds, and the league's arena backdrop (and the boss arena).
  const battle = battleArtKeys()
  probeArtKeys(battle)
  // The painted ground sigils of every family on screen and in the coming
  // battle, into the battle canvas's own image cache (the DOM line reuses the
  // HTTP cache): no unit stands on the drawn fallback ring for a frame.
  try {
    for (const u of previewOpponent(s, legion.profile.value).units ?? []) {
      if (u && 'family' in u && u.family && FAMILIES[u.family as FamilyId]) fams.add(u.family as FamilyId)
    }
  } catch { /* the preview is a nicety here */ }
  const sigils: Promise<void>[] = []
  for (const f of fams) {
    const src = shippedSrc(`images/legion/ui/ground/${f}.webp`)
    primeCanvasImage(src)
    if (src) sigils.push(decodeSrc(src))
  }
  // (The other walkers no longer load before the first frame — report F,
  // 2026-12-15: the arena previews the COMING foes, already in `battle`; the
  // rest follow `releaseArtProbe`.)
  // #14 — the splash stays up until all of this is in (the loader counts each
  // one into its bar): the kit parts, every portrait the line, bench and shop
  // show, the walkers, the coming battle and its arena, the sigils, the fonts,
  // and for a first-timer the intro story that plays the moment it goes.
  const tracked: Promise<unknown>[] = []
  const track = (p: Promise<unknown>): void => { tracked.push(trackSplashAsset(p)) }
  // The prologue's first screen lifts the splash on what the first tap needs (PROLOGUE_GATE_KIT).
  const prologueGate = !!s.showOff && s.phase === 'shop'
  track(preloadFirstScreenKit(prologueGate ? PROLOGUE_GATE_KIT : undefined))
  for (const k of new Set<ArtKey>([...keys, ...battle])) track(whenArtSettled([k]))
  for (const p of sigils) track(p)
  if (typeof document !== 'undefined' && document.fonts?.ready) track(document.fonts.ready)
  // The story intro plays before round 3 (useIntro): its ~26 bitmaps (the rivals,
  // the dragon, the rank ladder, the big logo) load once round 2's shop opens —
  // never in front of the first screen or the show-off fight (report F, 2026-12-15:
  // they were decoded before the splash lifted, ~300 kB a first-timer never saw).
  if (INTRO_ENABLED && isIntroCandidate()) {
    const stopIntroArt = watch(() => legion.round.value >= 2 && !legion.battleFirst.value, (due) => {
      if (!due) return
      queueMicrotask(() => stopIntroArt())
      for (const src of introArtSrcs()) void decodeSrc(src).catch(() => {})
    }, { immediate: true })
  }
  // A returning player's garrison report opens the moment the splash goes.
  if (garrisonReport.value) {
    const garrisonArt: ArtKey[] = ['legion-garrison-bg', 'icon-shield', 'icon-shield-cracked']
    probeArtKeys(garrisonArt)
    for (const k of garrisonArt) track(whenArtSettled([k]))
    for (const part of ['modal', 'title-plaque', 'btn-primary', 'btn-secondary'] as const) {
      const src = runeKitSrc(part)
      if (src) track(decodeSrc(src))
    }
  }
  void dressScene(tracked, prologueGate)
}

/** A frame, or 120 ms when the page gets none (a hidden tab, a capture tool). */
const afterFrame = (): Promise<void> => new Promise((done) => {
  const t = window.setTimeout(done, 120)
  requestAnimationFrame(() => { clearTimeout(t); done() })
})
/** Every bitmap the rendered page shows that is not decoded yet: <img>s and
 *  CSS backgrounds / border-images / masks of laid-out, on-screen elements
 *  (opacity is ignored: the scene is still transparent while it dresses). */
const seenSrcs = new Set<string>()
const urlRe = /url\(["']?([^"')]+)["']?\)/g
/** The chrome around the prologue's first tap — the HUD, the bench — loads right behind the splash. */
const PROLOGUE_LATE_CHROME = '.legion-hud, .bench-grid'
const scanScreen = (skip?: string): Promise<void>[] => {
  const out: Promise<void>[] = []
  const add = (raw: string): void => {
    if (!raw || raw.startsWith('data:')) return
    let abs = raw
    try { abs = new URL(raw, document.baseURI).href } catch { /* keep raw */ }
    if (seenSrcs.has(abs)) return
    seenSrcs.add(abs)
    out.push(decodeSrc(abs))
  }
  const W = window.innerWidth
  const H = window.innerHeight
  for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
    if (el.closest('.splash-backdrop, .splash-logo')) continue
    if (skip && el.closest(skip)) continue
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.right < 0 || r.top > H || r.left > W) continue
    if (el instanceof HTMLImageElement) {
      if (!(el.complete && el.naturalWidth > 0)) add(el.currentSrc || el.src)
      continue
    }
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden') continue
    for (const v of [cs.backgroundImage, cs.borderImageSource, cs.webkitMaskImage]) {
      if (!v || v === 'none') continue
      for (const m of v.matchAll(urlRe)) add(m[1]!)
    }
  }
  return out
}
const dressScene = async (explicit: Promise<unknown>[], prologueGate = false): Promise<void> => {
  const skip = prologueGate ? PROLOGUE_LATE_CHROME : undefined
  const cap = new Promise<void>((done) => window.setTimeout(done, SPLASH_CAP_MS))
  const settle = (ps: Promise<unknown>[]): Promise<unknown> => Promise.race([Promise.allSettled(ps), cap])
  // Two passes over what actually rendered. The first runs right away, beside
  // the list above, so the backdrop, the chrome and the icons load in parallel
  // and count into the bar from the start (run after it, the bar stood at 99 %
  // for ~9 s on Fast 3G while they loaded). The second catches what appeared
  // once the portraits resolved (by then mostly in the cache).
  // Slots the rendered screen asked for on demand (`artSrc`) count too.
  const demandedSeen = new Set<ArtKey>()
  const demandedNow = (): Promise<unknown>[] => demandedArtKeys()
    .filter((k) => !demandedSeen.has(k) && demandedSeen.add(k))
    .map((k) => trackSplashAsset(whenArtSettled([k])))
  await nextTick()
  await afterFrame()
  await settle([...explicit, ...demandedNow(), ...scanScreen(skip).map((p) => trackSplashAsset(p))])
  await nextTick()
  await afterFrame()
  await afterFrame()
  await settle([...demandedNow(), ...scanScreen(skip).map((p) => trackSplashAsset(p))])
  dressing.value = false
  markSceneReady()
  // The rest of the art and the SFX follow once the scene shows and the link is
  // quiet: two frames, then the first idle slot (or 2.5 s), then 1.2 s.
  await afterFrame()
  await afterFrame()
  const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback
  const go = (): void => { window.setTimeout(releaseDeferredLoading, 1200) }
  if (ric) ric(go, { timeout: 2500 }); else go()
}

onMounted(() => {
  releaseWhenSettled()
  // Not before the loading screen is gone: the track is 1.5 MB, and started
  // here it shared the link with the first screen's art (measured: the largest
  // single download of the first load). It cannot sound before the first tap anyway.
  void whenLoaderGone.then(() => startBattleMusic())
  startPlayClock()
  // any gameplay under 20 fps (shop or battle) turns the light tier on for good (useQuality `notePlayFrame`)
  void whenLoaderGone.then(() => { stopFpsWatch = startPlayFpsWatch(() => !isGamePaused.value) })
  // DEV only: `window.__video`, the gameplay-video pipeline's scripting seam.
  if (import.meta.env.DEV) void import('@/dev/videoSeam')
  measure()
  if (typeof ResizeObserver !== 'undefined' && stageEl.value) {
    ro = new ResizeObserver(measure)
    ro.observe(stageEl.value)
  }
})
let stopFpsWatch: (() => void) | null = null
onBeforeUnmount(() => {
  stopFpsWatch?.()
  stopBattleMusic()
  ro?.disconnect()
  ro = null
})
</script>

<template lang="pug">
  div.legion-scene.relative.w-screen.overflow-hidden(
    ref="rootEl"
    class="h-screen h-dvh"
    :class="['phase-' + phase, sideBySide ? 'is-sbs' : 'is-stacked', { 'is-stage': stage, 'is-recap': recapStage, 'is-sbs-compact': dims.compact, 'has-art': !!bgStyle.backgroundImage, 'is-lowfx': lowFx && inBattle, 'is-dressing': dressing, 'has-meta-side': metaSide }]"
    :style="[shakeStyle, bgStyle]"
    @contextmenu.prevent
    @click="onSceneTap"
  )
    div.scene-atmos(aria-hidden="true")
    div.scene-inner(:style="padStyle")
      LegionHud.scene-hud(:stacked="!sideBySide" @settings="showOptions = true")

      div.stage(ref="stageEl" :style="stageStyle")
        //- ── Arena ──
        div.arena-wrap(data-legion-arena :class="{ 'is-battle-first': battleFirst }")
          div.arena-frame
            LegionArena.arena-comp(@wrap-up="onWrapUp")
          KitFrame.arena-rim-art
          //- Overlays riding the arena's top edge.
          div.arena-top
            div.arena-top-left
              PadCounter
              TraitChips
            //- the battle puts the enemy's name and trait chips here (BattleView teleport)
            div.arena-top-foe(data-arena-foe)
            RelicStrip
          //- the merge chain, on the frame's bottom edge (outside the arena's own clip)
          div.arena-hint(v-if="phase === 'shop'")
            MergeHint
          Transition(name="fade")
            div.arena-meta(v-if="!metaSide && !dims.compact" v-show="phase === 'shop'")
              MetaButtons(:max-rows="metaRows")
          div.arena-banner
            ResumeBanner
          //- Idea 8 (0.6.1): the fusion silhouette medallion over the player's half.
          div.arena-tease
            FusionTease

        //- ── Controls ──
        div.controls
          Transition(name="fade")
            div.controls-meta(v-if="metaSide || dims.compact" v-show="phase === 'shop'")
              MetaButtons(:max-rows="dims.compact ? compactMetaRows : metaSideRows")
          div.bench-box
            div.bench-fit
              BenchGrid(:cols="dims.benchCols")
          div.shop-box(:class="{ 'is-folded': inBattle || battleFirst, 'has-head': rerollPlace === 'head' }")
            div.shop-head(v-if="rerollPlace === 'head'")
              div.shop-head__row
                RerollButton(pill)
            div.shop-inner
              ShopBar(:rows="dims.rows" :cols="dims.cols" :sized="dims.sized" :reroll="rerollPlace === 'card'")
          div.bottom-row
            div.bottom-side.bottom-side--l
              RerollButton(v-if="rerollPlace === 'row'")
            div.fight-cell
              FightButton
            div.bottom-side.bottom-side--r
              AdRerollButton

        //- ── Recap (over the shop; the next shop is already underneath) ──
        div.recap-zone(v-if="showRecap")
          RecapCard(:key="recapKey" :open="phase === 'recap'")

    //- ── Mounted once ──
    ParticleCanvas
    TierRevealFx(v-if="loaderGone")
    LegionFxLayer
    LessonLayer
    //- the late UI bundle (useLateUi): mounted once the loading screen is gone
    RunEndModal(v-if="loaderGone")
    GarrisonReportModal(v-if="loaderGone")
    LeaderboardModal(v-if="loaderGone && lbList")
    OptionsModal(v-if="loaderGone" :is-open="showOptions" @close="showOptions = false")
    //- #intro: the story before the first run's round 3, and Options → Watch intro (flag VITE_APP_INTRO_ENABLED)
    IntroOverlay
</template>

<style scoped lang="sass">
// ─── Scene & backdrop ───────────────────────────────────────────────────────
.legion-scene
  touch-action: none
  user-select: none
  -webkit-user-select: none
  -webkit-touch-callout: none
  background-color: #0b111b
  // Rune Forge slate: a deep blue-black stone with a faint warm forge glow
  // low and a cold rune glow high (cheap gradients, no painting to load).
  background-image: radial-gradient(ellipse 70% 45% at 15% 92%, rgba(224, 164, 86, 0.14) 0%, rgba(224, 164, 86, 0) 70%), radial-gradient(ellipse 60% 40% at 88% 8%, rgba(95, 230, 255, 0.1) 0%, rgba(95, 230, 255, 0) 70%), linear-gradient(180deg, #1a2436 0%, #121a28 50%, #0b111b 100%)
  img
    -webkit-user-drag: none
    user-select: none
.scene-atmos
  position: absolute
  inset: 0
  pointer-events: none
  background: radial-gradient(ellipse at 50% 45%, rgba(0, 0, 0, 0) 55%, rgba(0, 0, 0, 0.55) 100%), repeating-linear-gradient(115deg, rgba(255, 255, 255, 0.012) 0 2px, rgba(255, 255, 255, 0) 2px 9px)
.has-art .scene-atmos
  background: radial-gradient(ellipse at 50% 45%, rgba(0, 0, 0, 0) 60%, rgba(0, 0, 0, 0.45) 100%)

.scene-inner
  position: absolute
  inset: 0
  display: flex
  flex-direction: column
  gap: 4px
  min-height: 0

.scene-hud
  flex: 0 0 auto
  position: relative
  z-index: 20

// ─── Stage ──────────────────────────────────────────────────────────────────
.stage
  position: relative
  flex: 1 1 0
  min-height: 0
  display: flex
  flex-direction: column
  gap: var(--gap)
.is-sbs .stage
  flex-direction: row

// ── Arena ──
.arena-wrap
  // the army bars' row in battle (BattleView `.bv-face`): the overlays below hang under it
  --army-h: clamp(22px, 6.4vmin, 40px)
  position: relative
  flex: 0 0 auto
  height: var(--arena-h)
  transition: height 0.55s cubic-bezier(0.22, 0.9, 0.24, 1)
  will-change: height
  // Battle-first: the whole arena is a FIGHT button.
  &.is-battle-first
    cursor: pointer
.is-sbs .arena-wrap
  height: auto
  flex: 1 1 0
  min-width: 0
.arena-frame
  position: absolute
  inset: 0
  // A small radius: the painted frame covers the corners, and a large clip
  // left the page showing inside the frame's square inner corner.
  border-radius: 18px
  overflow: hidden
  // Its own stacking context: the battle's layers (z 1200+) stay INSIDE it,
  // under the painted frame (.arena-rim-art, z 4) — they painted over the
  // frame's inner rim and its corners looked cut out.
  isolation: isolate
  z-index: 0
  background: radial-gradient(ellipse at 50% 70%, #1d2a4a 0%, #0c1222 75%)
  box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.1), inset 0 -18px 30px rgba(0, 0, 0, 0.35), 0 8px 22px rgba(0, 0, 0, 0.45)
.arena-comp
  width: 100%
  height: 100%
// Rune Forge frame over the arena edge (roadmap #1, Phase B): bronze rim, gem corners, cyan
// runes. Drawn over the picture (KitFrame), never catching a tap. Width × 21 / 12.4 of the rim.
.arena-rim-art
  --kf: clamp(23.7px, 6.1vmin, 40.6px)
  --kf-z: 4
  --kf-inset: -3px
.arena-top
  // inside the painted frame's rim, never on its corner gems
  --arena-rim: clamp(14px, 3.6vmin, 24px)
  position: absolute
  left: calc(var(--arena-rim) + 2px)
  right: calc(var(--arena-rim) + 2px)
  top: calc(var(--arena-rim) + 2px)
  transition: top 0.4s cubic-bezier(0.22, 0.9, 0.24, 1)
  display: flex
  align-items: flex-start
  justify-content: space-between
  gap: 6px
  z-index: 6
  pointer-events: none
  :deep(.relic-strip)
    pointer-events: auto
    flex: none
// A phone, either way up: medallions sized from the arena's width, so six traits, the pad counter
// and the relic strip fit one row, and the row ends above the line's heads.
.has-meta-side .arena-top, .is-sbs-compact .arena-top
  --chip: clamp(18px, calc(var(--arena-w) * 0.062), 28px)
  --relic: clamp(20px, calc(var(--arena-w) * 0.066), 30px)
  gap: 3px
  .arena-top-left, :deep(.trait-chips), :deep(.relic-strip)
    gap: 3px
.arena-top-foe
  flex: 1 1 0
  min-width: 0
  display: flex
  justify-content: flex-end
// The merge hint rides the frame's bottom rim, over it (owner 2026-12-26). A size container of
// the arena's own box, so the hint's measures stay relative to the arena; it is never clipped.
.arena-hint
  position: absolute
  inset: 0 0 -9px
  container-type: size
  z-index: 7
  display: flex
  align-items: flex-end
  justify-content: center
  pointer-events: none
// While it shows, the rival's banner steps up (or, on a very short arena, aside): LegionArena `.arena-rival`.
// the prologue's stage reaches the screen's foot: less room under the frame
.is-stage .arena-hint
  bottom: -3px
.arena-wrap:has(> .arena-hint > .mh)
  --rival-lift: 26px
  --rival-tight: hidden
// In battle the army bars take the top rim (owner 2026-12-26): the overlays hang under them in the
// corners, smaller. Real sizes, not a scale: the enemy's name gets the room they give up.
.arena-top-left
  display: flex
  align-items: flex-start
  gap: clamp(3px, 1vw, 6px)
  pointer-events: none
.legion-scene.phase-battle .arena-top.arena-top, .legion-scene.phase-recap .arena-top.arena-top
  --chip: clamp(18px, calc(var(--arena-w) * 0.055), 22px)
  --relic: clamp(19px, calc(var(--arena-w) * 0.057), 23px)
  top: calc(var(--arena-rim) + var(--army-h) + 4px)
// a phone upright: the recap leaves the arena a strip, which belongs to the survivors
.legion-scene.is-stacked.has-meta-side.is-recap .arena-top.arena-top
  visibility: hidden
.arena-meta
  position: absolute
  right: calc(clamp(14px, 3.6vmin, 24px) + 2px)
  top: calc(clamp(14px, 3.6vmin, 24px) + 46px)
  z-index: 6
.arena-tease
  position: absolute
  left: 0
  width: 50%
  top: calc(clamp(14px, 3.6vmin, 24px) + 44px)
  display: flex
  justify-content: center
  z-index: 7
  pointer-events: none
.arena-banner
  position: absolute
  left: 0
  right: 0
  // mid-arena: the VS card and the army bars own the top band
  top: 44%
  display: flex
  justify-content: center
  z-index: 7
  pointer-events: none

// ── Controls ──
// Phone portrait: the meta sidebar on the right of the bench and the shop.
.controls-meta
  position: absolute
  right: 0
  top: 0
  bottom: calc(var(--fight-h) + var(--gap))
  width: var(--meta-side)
  display: flex
  justify-content: flex-end
  align-items: flex-start
  z-index: 6
  pointer-events: none
.has-meta-side
  .bench-box, .shop-box
    margin-right: var(--meta-side)
.controls
  position: relative
  flex: 1 1 0
  min-height: 0
  display: flex
  flex-direction: column
  gap: var(--gap)
.is-sbs .controls
  flex: 0 0 var(--cw)
  width: var(--cw)
  justify-content: center
  padding: 8px
  border-radius: clamp(12px, 3vmin, 22px)
  background: linear-gradient(180deg, rgba(20, 28, 54, 0.55), rgba(8, 12, 26, 0.65))
  box-shadow: inset 0 0 0 1.5px rgba(255, 255, 255, 0.07)
// Idea 1 (event analysis 0.6.1, owner 2026-12-21): the fight gets the whole stage. In battle the
// console slides out past the stage's right edge (a negative margin, so its bench and shop keep
// their size instead of reflowing on the way) and the arena (flex 1) grows into the room; the
// recap brings it back. BattleView sizes the units from the wider box.
.is-sbs .controls
  transition: margin-right 0.55s cubic-bezier(0.22, 0.9, 0.24, 1), opacity 0.35s ease
.is-sbs.is-stage .controls
  margin-right: calc(-1 * (var(--cw) + var(--gap)))
  opacity: 0
  pointer-events: none
.is-sbs-compact.is-stage .bottom-row
  opacity: 0
  pointer-events: none
// Over the painted plaza the console is a light glass: the dusk sky and the
// banners show through at the top, the controls sit on a darker floor.
.has-art.is-sbs .controls
  background: linear-gradient(180deg, rgba(14, 18, 38, 0.12) 0%, rgba(10, 14, 30, 0.3) 45%, rgba(6, 9, 20, 0.55) 100%)
  box-shadow: inset 0 0 0 1.5px rgba(255, 255, 255, 0.09), 0 10px 30px rgba(0, 0, 0, 0.25)
// Rune Forge console panel (roadmap #1, Phase B): the painted slate panel,
// stretched; the glass above stays the fallback without the art.
.is-sbs .controls
  border: 0 solid transparent
  border-image: var(--rk-panel) 13% fill / clamp(16px, 3.6vmin, 26px) stretch
  padding: clamp(14px, 3vmin, 22px)

.bench-box
  position: relative
  transition: opacity 0.3s ease
  flex: 1 1 0
  min-height: 0
  container-type: size
  display: grid
  place-items: center
.is-sbs .bench-box
  flex: 1 1 auto
  max-height: calc(var(--cell-max) * 2 + var(--bench-gap) + 8px)
.bench-fit
  // The largest 2×4 of square cells that fits the box (and never bloats).
  --cell: min(calc((100cqw - 3 * var(--bench-gap)) / 4), calc((100cqh - var(--bench-gap)) / 2), var(--cell-max))
  width: calc(var(--cell) * 4 + var(--bench-gap) * 3)
  height: calc(var(--cell) * 2 + var(--bench-gap))

// ── Compact console (a phone on its side, see `dims`) ──
// Arena over the ⟳ · FIGHT · ▶⟳ row on the left; the console holds the bench
// (2 wide × 4 tall) beside the shop (2 × 3), each the full stage height.
.is-sbs-compact .arena-wrap
  align-self: flex-start
  height: var(--arena-h)
.is-sbs-compact .controls
  // Static, so the bottom row below is placed on the stage, under the arena.
  position: static
  flex-direction: row
  align-items: center
  // a narrow seam between the bench and the cards, and off the panel's side rims
  gap: var(--console-seam, var(--bench-gap))
  padding: 6px var(--console-pad-x, 6px)
.is-sbs-compact .bench-box
  flex: 0 0 var(--bench-col-w)
  height: 100%
  max-height: none
.is-sbs-compact .bench-fit
  --cell: min(calc((100cqw - var(--bench-gap)) / 2), calc((100cqh - 3 * var(--bench-gap)) / 4), var(--cell-max))
  width: calc(var(--cell) * 2 + var(--bench-gap))
  height: calc(var(--cell) * 4 + var(--bench-gap) * 3)
// The shop column keeps its place in battle (it only fades), so the bench
// never shifts sideways.
.is-sbs-compact .shop-box
  flex: 0 0 var(--shop-col-w)
  height: var(--shop-h-full)
.is-sbs-compact .controls-meta
  position: static
  order: 3
  flex: 0 0 var(--meta-w)
  width: var(--meta-w)
  height: 100%
  align-items: center
  justify-content: center
  :deep(.meta-btn)
    --size: var(--meta-w)
.is-sbs-compact .bottom-row
  position: absolute
  left: 0
  bottom: 0
  width: var(--arena-w)
  // Over the arena's painted frame (.arena-rim-art, z 4): the eager FIGHT
  // hop jumps into the arena, and under the frame its rim cut the slab in two
  // (CG check at 800×450). Still under the recap (z 25).
  z-index: 5
.is-sbs-compact.is-recap .bottom-row
  height: var(--fight-h)

.shop-box
  position: relative
  flex: 0 0 auto
  height: var(--shop-h)
  transition: height 0.5s cubic-bezier(0.22, 0.9, 0.24, 1), opacity 0.3s ease, transform 0.45s ease
  &.is-folded
    opacity: 0
    pointer-events: none
.shop-inner
  position: absolute
  left: 0
  right: 0
  top: 0
  height: var(--shop-h-full)
  transition: transform 0.45s ease
// The reroll strip over the cards (portrait; a full compact console); the pill sits flush with the cards' right edge.
.shop-head
  position: absolute
  left: 0
  right: 0
  top: 0
  height: var(--shop-head)
  display: flex
  justify-content: center
  align-items: center
.shop-head__row
  width: min(100%, var(--shop-block-w))
  height: 100%
  display: flex
  justify-content: flex-end
  align-items: center
  padding: 2px 0 0
  box-sizing: border-box
  :deep(.reroll-btn)
    width: clamp(84px, 26vw, 112px)
    height: calc(100% - 2px)
.has-head .shop-inner
  top: var(--shop-head)
  height: calc(var(--shop-h-full) - var(--shop-head))
.is-folded .shop-inner
  transform: translateY(45%) scale(0.94)

.bottom-row
  flex: 0 0 auto
  height: var(--fight-h)
  display: grid
  grid-template-columns: 1fr minmax(0, 3.2fr) 1fr
  align-items: stretch
  gap: var(--gap)
  transition: height 0.4s ease, opacity 0.3s ease
.phase-battle .bottom-row, .phase-recap .bottom-row
  height: calc(var(--fight-h) * 0.72)
.bottom-side
  display: flex
  align-items: stretch
  min-width: 0
.bottom-side--l
  justify-content: flex-end
.bottom-side--r
  justify-content: flex-start
.fight-cell
  position: relative
  min-width: 0

// ── Recap zone: over the shop, reaching a little into the arena ──
.recap-zone
  position: absolute
  left: 0
  right: 0
  bottom: 0
  top: calc(var(--arena-shop-h) * 0.8)
  z-index: 25
.is-sbs .recap-zone
  top: 0
  left: auto
  width: var(--cw)
// No scrim (a dark slab covered the arena frame's rim and showed hard square
// edges round the painted card): the next shop fades out under the recap and
// back in when it closes, so only the card stands on the console.
.is-recap .bench-box, .is-recap .shop-box, .is-recap .bottom-row
  opacity: 0
  pointer-events: none
// Already gone while the console is away: it comes back empty, and the card opens on it.
.is-sbs.phase-battle .bench-box
  opacity: 0

.fade-enter-active, .fade-leave-active
  transition: opacity 0.3s ease
.fade-enter-from, .fade-leave-to
  opacity: 0

@media (prefers-reduced-motion: reduce)
  .arena-wrap, .shop-box, .bottom-row, .controls
    transition: none
</style>

<style lang="sass">
// #perf-1 — weak devices during a battle: every ambient, looping CSS animation
// around the fight holds still (backdrop fog / haze / portal, HUD chips, the
// folded side panels, the in-arena HUD). The fight's own transient effects
// (impacts, numbers, banners, relic pops) keep playing: they are short, and a
// frozen impact sprite would read as a bug. Unscoped: it reaches into children.
// #hot-1: invisible until the first screen's art has decoded (capped), then a
// short fade — the splash backdrop shows through meanwhile, so nothing pops in.
.legion-scene
  transition: opacity 0.22s ease-out
.legion-scene.is-dressing
  opacity: 0
.legion-scene.is-lowfx
  .scene-atmos, .scene-atmos *, .ab, .ab *, .scene-hud, .scene-hud *, .controls *, .arena-top *, .bv-top *, .bv-speed, .bv-speed *, .bv-speed::before, .bv-meteor, .bv-meteor *, .trait-chip__disc
    animation-play-state: paused !important
  // …but never an ENTRANCE: `reveal-pop` starts at scale 0, so held still it hid the control for good
  // (owner 2026-12-29: no speed switch in any fight). The pop runs; the glow and the lesson breath behind it hold.
  .reveal-pop
    animation-play-state: running, paused, paused !important
</style>
