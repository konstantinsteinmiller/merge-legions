<script lang="ts">
/** Which won round's pay already bounced the wallet (module-wide, see below). */
const bounce: { seen: number | null } = { seen: null }
</script>

<script setup lang="ts">
/**
 * The top HUD (GDD §11): hearts · win pips → crown · global rank · league
 * badge · round gold · mute · settings. Icons and numbers only.
 *
 * The global rank (`RankBadge`, chip variant; on live-board builds a tap opens the top 100): always
 * on screen once the `leaderboard` feature is revealed (the first run's end),
 * It glows when the placing improves.
 *
 * Juice lives here too:
 *   • a heart CRACKS into shards on `lifeLost`, and cracks-then-HEALS on
 *     `lossForgiven` (the first-run forgiven loss);
 *   • a win fills the next pip with a spark that flies in from the arena
 *     (`[data-legion-arena]`) — the pip stays empty until the spark lands;
 *   • gold counts to its new value; spending throws a few coin chips off the
 *     counter, floats a "−N" up off it and dips the coin (owner 2026-12-21),
 *     gaining glints it.
 * Pips of wins earned in boss rounds carry a gem; while the CURRENT round is a
 * boss round the next pip smoulders crimson.
 *
 * Painted art (art-todo.md): the heart and the crown draw their painting once
 * `icon-heart` / `icon-crown` land (an empty heart and an unearned crown are
 * the same painting, dimmed by a STATIC filter); the gear and the mute button
 * wear the settings / sound bitmaps that already ship. Every SVG stays as the
 * fallback.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import useLegionRun from '@/use/useLegionRun'
import useSounds from '@/use/useSound'
import { pipPitch } from '@/use/legionSfxPitch'
import IconCoin from '@/components/icons/IconCoin.vue'
import FMuteButton from '@/components/atoms/FMuteButton.vue'
import LeagueBadge from '@/components/legion/meta/LeagueBadge.vue'
import RankBadge from '@/components/atoms/RankBadge.vue'
import { leaderboardEnabled } from '@/use/useLeaderboard'
import { rankedTrophies } from '@/use/useLegionMeta'
import { featureVisible, featureFresh, markFeatureSeen } from '@/use/useFeatureReveal'
import { onLegionEvent } from '@/game/legion/events'
import { WINS_TO_CROWN, isBossRound } from '@/game/legion/constants'
import { emitSparkle, emitConfetti } from '@/use/usePrismParticles'
import { flyToken, elRect, centerOf, reducedMotion } from '@/use/useLegionFx'
import { haptic } from '@/use/useHaptics'
import { isCrazyWeb, isCompactHud, isRoomyHud, windowWidth, windowHeight } from '@/use/useUser'
import { artSrc, shippedSrc } from '@/use/useArtOverrides'
import { SHIPPED_ICON } from '@/game/legionArtKeys'
import { adChordAvailable, registerRankChordTap } from '@/use/useAdDebugChord'
// The trained bot's touch trigger: 30 taps on the hearts within 30 s (src/game/bot/state.ts).
import { registerBotTap } from '@/game/bot/state'

defineProps<{ stacked: boolean }>()
const emit = defineEmits<{ (e: 'settings'): void }>()

const { t } = useI18n()
const legion = useLegionRun()
const { playSound } = useSounds()

// ─── Hearts ─────────────────────────────────────────────────────────────────
const lives = computed(() => legion.lives.value)
const maxLives = computed(() => Math.max(lives.value, legion.run.value.maxLives ?? 5))
/** heart index → nonce, for the break / forgive one-shots. */
const breaking = ref<Record<number, number>>({})
const forgiving = ref<Record<number, number>>({})
let fxNonce = 0
const heartEls: HTMLElement[] = []
const setHeartEl = (i: number, el: unknown): void => { if (el instanceof HTMLElement) heartEls[i] = el }

const flash = (map: typeof breaking, i: number, ms: number): void => {
  const n = ++fxNonce
  map.value = { ...map.value, [i]: n }
  window.setTimeout(() => {
    if (map.value[i] !== n) return
    const next = { ...map.value }
    delete next[i]
    map.value = next
  }, ms)
}

// ─── Win pips ───────────────────────────────────────────────────────────────
const wins = computed(() => legion.wins.value)
/** Wins actually DRAWN filled — lags `wins` while a spark is in flight. */
const shownWins = ref(wins.value)
const popPip = ref(-1)
const pipEls: HTMLElement[] = []
const setPipEl = (i: number, el: unknown): void => { if (el instanceof HTMLElement) pipEls[i] = el }
const crownEl = ref<HTMLElement | null>(null)

const bossWinIdx = computed(() => {
  const set = new Set<number>()
  let w = 0
  for (const r of legion.run.value.history ?? []) {
    if (r.outcome !== 'win') continue
    if (r.bossRound) set.add(w)
    w++
  }
  return set
})
const bossNext = computed(() => isBossRound(legion.round.value) && (legion.phase.value === 'shop' || legion.phase.value === 'battle'))
const crowned = computed(() => shownWins.value >= WINS_TO_CROWN)

// Idea 7 (0.6.1 analysis, owner 2026-12-21, an "unsure" experiment): from round 1 the HUD counts
// down to the next boss — Egg Snap's painted skull sign on its brick badge, cream ink-outlined
// text. In the shop only (the battle owns the arena's attention); "Boss!" on the boss round.
const BOSS_EVERY = 5
const bossIn = computed(() => {
  const r = legion.round.value
  return Math.ceil(r / BOSS_EVERY) * BOSS_EVERY - r
})
// Not on a phone, either way up (owner 2026-12-26): it never fitted the plate, and in portrait it slid
// under the league chip.
const phoneHud = computed(() => windowWidth.value < 600 || windowHeight.value <= 500)
const showBossIn = computed(() => !phoneHud.value && legion.phase.value === 'shop' && !legion.battleFirst.value && !legion.run.value.showOff && !crowned.value)
const bossMarkerArt = shippedSrc('images/legion/ui/snap/boss-marker.webp')
const bossBadgeArt = shippedSrc('images/legion/ui/snap/turn-badge-npc.webp')
const bossBadgeStyle = bossBadgeArt ? { backgroundImage: `url("${bossBadgeArt}")` } : undefined
const bossLabel = computed(() => (bossIn.value === 0 ? t('legion.boss.now') : t('legion.boss.in', { n: bossIn.value })))

const fillPip = (i: number): void => {
  shownWins.value = Math.max(shownWins.value, i + 1)
  popPip.value = i
  window.setTimeout(() => { if (popPip.value === i) popPip.value = -1 }, 600)
  const r = elRect(pipEls[i])
  if (r) {
    const c = centerOf(r)
    emitSparkle(c.x, c.y, '#ffe27a', reducedMotion() ? 4 : 12)
  }
  // Each pip rings a step higher up the D-major pentatonic; the tenth crowns.
  playSound('win-pip', 0.04, pipPitch(i))
  if (i + 1 >= WINS_TO_CROWN) {
    const cr = elRect(crownEl.value)
    if (cr) {
      const c = centerOf(cr)
      emitConfetti(c.x, c.y, 30, 1.3)
      emitSparkle(c.x, c.y, '#ffd23a', 18)
    }
    playSound('crown-fanfare', 0.05)
  }
}

watch(wins, (now, before) => {
  if (now < before) { shownWins.value = now; return }
  if (now !== before + 1) { shownWins.value = now; return }
  const i = now - 1
  const pip = pipEls[i]
  const arena = document.querySelector<HTMLElement>('[data-legion-arena]')
  const from = elRect(arena)
  const to = elRect(pip)
  if (!from || !to || reducedMotion()) { fillPip(i); return }
  const c = centerOf(from)
  const s = Math.max(18, to.width * 2.2)
  window.setTimeout(() => {
    void flyToken({
      kind: 'spark',
      color: '#ffe27a',
      from: { left: c.x - s, top: c.y - s, width: s * 2, height: s * 2 },
      to: { left: to.left + to.width / 2 - s / 2, top: to.top + to.height / 2 - s / 2, width: s, height: s },
      duration: 620,
      arc: 60
    }).then(() => fillPip(i))
  }, 280)
})

// ─── Gold ───────────────────────────────────────────────────────────────────
const gold = computed(() => legion.gold.value)
const shownGold = ref(gold.value)
const goldEl = ref<HTMLElement | null>(null)
const goldGlint = ref(0)
interface Chip { id: number; dx: number; rot: number; delay: number }
const chips = ref<Chip[]>([])
/** The "−N" that rises off the counter on every spend (several quick buys stack upward). */
interface Minus { id: number; n: number; lift: number }
const minuses = ref<Minus[]>([])
/** The counter's last juice: the win bounce or the spend dip (re-keyed per play). */
const goldFx = ref<'bounce' | 'spend' | null>(null)
const goldFxKey = ref(0)
let chipSeq = 0
let goldRaf = 0

const tweenGold = (from: number, to: number): void => {
  cancelAnimationFrame(goldRaf)
  if (reducedMotion()) { shownGold.value = to; return }
  const t0 = performance.now()
  const dur = Math.min(520, 160 + Math.abs(to - from) * 40)
  const step = (now: number): void => {
    const k = Math.min(1, (now - t0) / dur)
    const e = 1 - Math.pow(1 - k, 3)
    shownGold.value = Math.round(from + (to - from) * e)
    if (k < 1) goldRaf = requestAnimationFrame(step)
  }
  goldRaf = requestAnimationFrame(step)
}

watch(gold, (now, before) => {
  tweenGold(shownGold.value, now)
  if (now < before) {
    const n = Math.min(5, Math.max(2, before - now))
    const add: Chip[] = []
    for (let i = 0; i < n; i++) add.push({ id: ++chipSeq, dx: (Math.random() - 0.5) * 46, rot: (Math.random() - 0.5) * 540, delay: i * 45 })
    chips.value = [...chips.value, ...add]
    const ids = new Set(add.map((c) => c.id))
    window.setTimeout(() => { chips.value = chips.value.filter((c) => !ids.has(c.id)) }, 900)
    const m: Minus = { id: ++chipSeq, n: before - now, lift: Math.min(2, minuses.value.length) }
    minuses.value = [...minuses.value, m]
    goldFx.value = 'spend'
    goldFxKey.value++
    window.setTimeout(() => { minuses.value = minuses.value.filter((x) => x.id !== m.id) }, 1100)
  } else if (now > before) {
    goldGlint.value++
    bounceAfterWin()
  }
})

// After every won round the refreshed wallet bounces once — coin and number —
// to pull the eye to the new gold (owner 2026-12-14). Fired by the first gold
// rise after a win (the round's pay), or on the next shop if no gold came.
// The HUD is re-created between battle and shop, so which win already bounced
// lives on the module (`bounce` below): seeded once per PAGE LOAD with the
// save's last win, so a reload mid-shop never bounces for an old win.
const lastWinIdx = (): number => {
  const h = legion.run.value.history ?? []
  return h.length && h[h.length - 1]!.outcome === 'win' ? h.length : -1
}
if (bounce.seen === null) bounce.seen = lastWinIdx()
const bounceAfterWin = (): void => {
  const idx = lastWinIdx()
  if (idx < 0 || idx === bounce.seen) return
  bounce.seen = idx
  goldFx.value = 'bounce'
  goldFxKey.value++
}
watch(() => legion.phase.value, (p) => { if (p === 'shop') window.setTimeout(bounceAfterWin, 450) })
onMounted(() => { if (legion.phase.value === 'shop') window.setTimeout(bounceAfterWin, 450) })

// ─── Global rank ────────────────────────────────────────────────────────────
// The chip renders nothing until there is a placing to show (see RankBadge's
// three states), so the gate here is only "does this build have a board" and
// "has the player earned the feature".
const showRank = computed(() => leaderboardEnabled && featureVisible('leaderboard'))
const rankFresh = computed(() => featureFresh('leaderboard'))
const rankEl = ref<HTMLElement | null>(null)
// There is nothing to tap, so "first use" is having SEEN a placing: the
// reveal glow runs for a few seconds once the chip shows a number, then stops.
let rankSeenTimer = 0
const settleRankFresh = (): void => {
  window.clearTimeout(rankSeenTimer)
  if (!showRank.value || !rankFresh.value) return
  rankSeenTimer = window.setTimeout(() => {
    if (rankEl.value?.querySelector('.rank-badge')) markFeatureSeen('leaderboard')
    else settleRankFresh()
  }, 3500)
}
watch([showRank, rankFresh], settleRankFresh, { immediate: true })

// Row or tucked. The chip sits in the row beside the league badge wherever the
// row has room (desktop, landscape, tablets). A portrait phone's row does not
// (measured: 56 px short at 430 wide with a five-digit rank), so there it
// hangs from BEHIND the league badge, over the empty strip at the top of the
// arena, instead of crushing the hearts and pips. MEASURED, not a breakpoint:
// the chip's width moves with the locale ("of" / "VON" / "人中") and the
// digits. Both placements draw the chip at the same width, so the decision
// reads the same number either way and cannot flip-flop.
const hudEl = ref<HTMLElement | null>(null)
const leftEl = ref<HTMLElement | null>(null)
const rightEl = ref<HTMLElement | null>(null)
const rankTucked = ref(false)
const leagueCx = ref(0)
// Tucked, the chip hangs over the arena's top strip, between the trait chips
// (left, one per family on the line) and the relic strip (right). Centred on
// the league badge it reached the 4th trait chip on a 320-px phone (measured:
// 8 px), so it slides sideways into the free gap between the two — read
// through their lesson anchors — and, with no gap wide enough, centres in what
// there is. Never needed where the chip sits in the row.
const rankShift = ref(0)
const OVERLAY_AIR = 4
const clearOfOverlays = (right: HTMLElement, chip: number): number => {
  const natural = right.getBoundingClientRect().left + leagueCx.value - chip / 2
  let lo = OVERLAY_AIR
  let hi = window.innerWidth - OVERLAY_AIR
  // Arena | console side by side: the league badge sits over the console, whose
  // top strip is empty — hang there, never back over the arena's trait chips
  // (owner 2026-12-14: on a short desktop window it slid onto them).
  const consoleBox = document.querySelector('.legion-scene.is-sbs .controls')?.getBoundingClientRect()
  if (consoleBox && consoleBox.width > chip) {
    lo = Math.max(lo, consoleBox.left + OVERLAY_AIR)
    const left = Math.min(Math.max(natural, lo), hi - chip)
    return Math.round(left - natural)
  }
  const traits = document.querySelector('[data-lesson="trait-chips"]')
  const traitsBox = traits && traits.childElementCount ? traits.getBoundingClientRect() : null
  if (traitsBox && traitsBox.width > 0) lo = Math.max(lo, traitsBox.right + OVERLAY_AIR)
  const relicsBox = document.querySelector('[data-lesson="relic-strip"]')?.getBoundingClientRect()
  if (relicsBox && relicsBox.width > 0) hi = Math.min(hi, relicsBox.left - OVERLAY_AIR)
  const left = hi - lo >= chip ? Math.min(Math.max(natural, lo), hi - chip) : (lo + hi - chip) / 2
  return Math.round(left - natural)
}
const fitRank = (): void => {
  const hud = hudEl.value
  const left = leftEl.value
  const right = rightEl.value
  const slot = rankEl.value
  if (!hud || !left || !right || !slot) return
  const chip = slot.offsetWidth
  if (chip === 0) return // no placing on screen yet — keep the current mode
  const gap = parseFloat(getComputedStyle(right).columnGap) || 0
  const rightBase = right.offsetWidth - (rankTucked.value ? 0 : chip + gap)
  const hudGap = parseFloat(getComputedStyle(hud).columnGap) || 0
  // `scrollWidth`: the left cluster's natural width even while it is squeezed.
  rankTucked.value = left.scrollWidth + hudGap + rightBase + gap + chip > hud.clientWidth
  const anchor = right.querySelector<HTMLElement>('.league-badge-wrap') ?? right.querySelector<HTMLElement>('.hud-gold')
  leagueCx.value = anchor ? anchor.offsetLeft + anchor.offsetWidth / 2 : chip / 2
  rankShift.value = rankTucked.value ? clearOfOverlays(right, chip) : 0
}
let rankRo: ResizeObserver | null = null
watch(rankEl, (el) => {
  rankRo?.disconnect()
  rankRo = null
  if (!el || typeof ResizeObserver === 'undefined') return
  rankRo = new ResizeObserver(fitRank)
  for (const target of [hudEl.value, leftEl.value, rightEl.value, el]) if (target) rankRo.observe(target)
}, { flush: 'post' })
// The overlays it steers clear of change with the line (a trait chip per
// family) and the relic reveal — re-fit once they have re-rendered.
watch(
  () => [legion.lineTraits.value.filter((x) => x.count > 0).length, featureVisible('relics'), legion.relics.value.length],
  () => requestAnimationFrame(fitRank),
  { flush: 'post' }
)

// ─── Bus: hearts ────────────────────────────────────────────────────────────
const off = onLegionEvent((e) => {
  if (e.type === 'lifeLost') {
    const i = Math.max(0, Math.min(maxLives.value - 1, e.lives))
    flash(breaking, i, 1100)
    playSound('heart-crack', 0.045)
    haptic('heavy')
    const r = elRect(heartEls[i])
    if (r) {
      const c = centerOf(r)
      window.setTimeout(() => emitSparkle(c.x, c.y, '#ff4d6d', reducedMotion() ? 3 : 10), 220)
    }
  } else if (e.type === 'lossForgiven') {
    const i = Math.max(0, lives.value - 1)
    flash(forgiving, i, 1900)
    // The crack draws in softer than a real loss; then the heal. Its bloom
    // (0.28 s in) lands on the heart's brightness peak: 62 % of 1.9 s ≈ 0.9 + 0.28 s.
    playSound('heart-crack', 0.03)
    window.setTimeout(() => {
      playSound('heart-heal', 0.045)
      const r = elRect(heartEls[i])
      if (r) {
        const c = centerOf(r)
        emitSparkle(c.x, c.y, '#7dffb0', reducedMotion() ? 4 : 12)
        emitSparkle(c.x, c.y, '#fff7b0', 6)
      }
    }, 900)
  }
})

onMounted(() => { shownWins.value = wins.value; shownGold.value = gold.value })
onBeforeUnmount(() => { off(); cancelAnimationFrame(goldRaf); window.clearTimeout(rankSeenTimer); rankRo?.disconnect() })

const HEART = 'M12 21 C12 21 3 14.6 3 8.6 C3 5.6 5.3 3.5 8 3.5 C9.8 3.5 11.2 4.5 12 5.9 C12.8 4.5 14.2 3.5 16 3.5 C18.7 3.5 21 5.6 21 8.6 C21 14.6 12 21 12 21 Z'
const heartArt = computed(() => artSrc('icon-heart'))
const crownArt = computed(() => artSrc('icon-crown'))
const gearArt = shippedSrc(SHIPPED_ICON.settings)

const sizeTier = computed(() => (isRoomyHud.value ? 'roomy' : isCompactHud.value ? 'compact' : 'normal'))
defineExpose({ goldEl })
</script>

<template lang="pug">
  div.legion-hud(ref="hudEl" :class="['hud--' + sizeTier, { 'hud--stacked': stacked }]")
    //- ── Left: hearts + the road to the crown ──
    div.hud-left.hud-plate(ref="leftEl")
      div.hud-row
        div.hud-hearts(data-lesson="hearts" role="img" :aria-label="t('legion.aria.hearts', { n: lives, max: maxLives })" @pointerdown="registerBotTap()")
          span.heart(
            v-for="i in maxLives"
            :key="i"
            :ref="(el) => setHeartEl(i - 1, el)"
            :class="{ 'is-full': i - 1 < lives, 'is-breaking': breaking[i - 1], 'is-forgiving': forgiving[i - 1] }"
          )
            img.heart__img(v-if="heartArt" :src="heartArt" alt="" draggable="false")
            svg.heart__svg(viewBox="0 0 24 24")
              template(v-if="!heartArt")
                path.heart__back(:d="HEART")
                path.heart__fill(:d="HEART")
                path.heart__gloss(d="M7 6.5 C5.8 7 5.2 8 5.3 9.4" fill="none")
              path.heart__crack(d="M12 6 L10.6 9.6 L13 11.6 L10.8 14.4 L12.4 16.8 L12 20.5" fill="none")
            //- Break: two halves fall apart + shards.
            template(v-if="breaking[i - 1]")
              template(v-if="heartArt")
                img.heart__half.heart__half--l(:key="'l' + breaking[i - 1]" :src="heartArt" alt="" draggable="false")
                img.heart__half.heart__half--r(:key="'r' + breaking[i - 1]" :src="heartArt" alt="" draggable="false")
              template(v-else)
                svg.heart__half.heart__half--l(viewBox="0 0 24 24" :key="'l' + breaking[i - 1]")
                  path(:d="HEART")
                svg.heart__half.heart__half--r(viewBox="0 0 24 24" :key="'r' + breaking[i - 1]")
                  path(:d="HEART")
              span.heart__shard(v-for="s in 4" :key="'s' + s" :class="'heart__shard--' + s")
        span.hud-tag.hud-tag--word.game-text {{ t('legion.hud.lives') }}
      div.hud-row
        div.hud-pips(data-lesson="wins" role="img" :aria-label="t('legion.aria.wins', { n: wins, max: WINS_TO_CROWN })")
          span.pip(
            v-for="i in WINS_TO_CROWN"
            :key="i"
            :ref="(el) => setPipEl(i - 1, el)"
            :class="{\
              'is-won': i - 1 < shownWins,\
              'is-boss-win': i - 1 < shownWins && bossWinIdx.has(i - 1),\
              'is-boss-next': bossNext && i - 1 === shownWins && !crowned,\
              'is-pop': popPip === i - 1\
            }"
          )
          span.crown(ref="crownEl" :class="{ 'is-crowned': crowned }")
            img.crown__img(v-if="crownArt" :src="crownArt" alt="" draggable="false")
            svg(v-else viewBox="0 0 24 18" aria-hidden="true")
              path(d="M2 16 L3.4 5 L8.4 10 L12 2.5 L15.6 10 L20.6 5 L22 16 Z" stroke-linejoin="round")
              circle(cx="12" cy="2.5" r="1.6")
        span.hud-tag.hud-tag--word.game-text {{ t('legion.hud.wins', { n: Math.min(wins, WINS_TO_CROWN), max: WINS_TO_CROWN }) }}
        span.hud-tag.hud-tag--num.game-text(aria-hidden="true") {{ Math.min(wins, WINS_TO_CROWN) }}/{{ WINS_TO_CROWN }}
        //- Idea 7: the boss countdown (Egg Snap's skull sign on its brick badge).
        span.hud-boss(v-if="showBossIn" :class="{ 'is-now': bossIn === 0, 'is-painted': !!bossBadgeArt }" :style="bossBadgeStyle" role="img" :aria-label="bossLabel" data-lesson="boss-countdown")
          img.hud-boss__skull(v-if="bossMarkerArt" :src="bossMarkerArt" alt="" draggable="false")
          span.hud-boss__text.hud-tag--word.game-text(aria-hidden="true") {{ bossLabel }}
          span.hud-boss__text.hud-tag--num.game-text(aria-hidden="true") {{ bossIn === 0 ? '!' : bossIn }}
    //- ── Right: rank · league · gold · mute · settings ──
    div.hud-right(ref="rightEl")
      div.hud-rank(
        v-if="showRank"
        ref="rankEl"
        :class="{ 'reveal-pop reveal-fresh': rankFresh, 'is-tucked': rankTucked, 'is-chord': adChordAvailable }"
        :style="{ '--league-cx': leagueCx + 'px', '--rank-shift': rankShift + 'px' }"
        @pointerdown="adChordAvailable && registerRankChordTap()"
        @touchstart.passive="adChordAvailable && registerRankChordTap()"
        @click="adChordAvailable && registerRankChordTap()"
      )
        RankBadge(variant="chip" :tucked="rankTucked" :score="rankedTrophies")
      LeagueBadge.hud-league
      div.hud-gold(ref="goldEl" data-lesson="gold" data-legion-gold role="img" :aria-label="t('legion.aria.gold', { n: gold })")
        span.hud-gold__glint(:key="goldGlint" v-if="goldGlint")
        IconCoin.hud-gold__coin(:key="'c' + goldFxKey" :class="{ 'is-bounce': goldFx === 'bounce', 'is-spend': goldFx === 'spend' }")
        span.hud-gold__num.game-text(:key="'n' + goldFxKey" :class="{ 'is-bounce': goldFx === 'bounce', 'is-spend': goldFx === 'spend' }") {{ shownGold }}
        //- The spend: "−N" rises off the counter (a number, no words).
        span.hud-gold__minus.game-text(
          v-for="m in minuses"
          :key="m.id"
          :style="{ '--lift': m.lift }"
          aria-hidden="true"
        ) −{{ m.n }}
        span.hud-gold__chip(
          v-for="c in chips"
          :key="c.id"
          :style="{ '--dx': c.dx + 'px', '--rot': c.rot + 'deg', animationDelay: c.delay + 'ms' }"
        )
          IconCoin.hud-gold__chip-img
      FMuteButton.hud-mute(v-if="!isCrazyWeb" painted)
      button.hud-gear(type="button" :aria-label="t('options.title')" @click="emit('settings')")
        img.hud-gear__img(v-if="gearArt" :src="gearArt" alt="" draggable="false")
        svg(v-else viewBox="0 0 24 24" aria-hidden="true")
          path(fill="currentColor" d="M12 4 a1 1 0 0 1 1 1 v1.6 a6 6 0 0 1 1.8 0.7 l1.1 -1.1 a1 1 0 0 1 1.4 1.4 l -1.1 1.1 a6 6 0 0 1 0.7 1.8 H18 a1 1 0 1 1 0 2 h-1.6 a6 6 0 0 1 -0.7 1.8 l1.1 1.1 a1 1 0 0 1 -1.4 1.4 l-1.1 -1.1 a6 6 0 0 1 -1.8 0.7 V18 a1 1 0 1 1 -2 0 v -1.6 a6 6 0 0 1 -1.8 -0.7 l-1.1 1.1 a1 1 0 0 1 -1.4 -1.4 l1.1 -1.1 a6 6 0 0 1 -0.7 -1.8 H6 a1 1 0 1 1 0 -2 h1.6 a6 6 0 0 1 0.7 -1.8 L7.2 7.6 a1 1 0 0 1 1.4 -1.4 l1.1 1.1 a6 6 0 0 1 1.8 -0.7 V5 a1 1 0 0 1 1 -1 Z M12 9 a3 3 0 1 0 0 6 a3 3 0 0 0 0 -6 Z")
</template>

<style scoped lang="sass">
.legion-hud
  --heart: 21px
  --pip: 11px
  --crown: 23px
  --btn: 40px
  --gold-h: var(--btn)
  display: flex
  align-items: center
  justify-content: space-between
  gap: 8px
  width: 100%
.hud--compact
  --heart: 18px
  --pip: 9px
  --crown: 18px
  --btn: 36px
  --gold-h: var(--btn)
  gap: 6px
  .hud-right
    gap: calc(var(--btn) * 0.26)
// A narrow phone: at 320 px the bar has 304 px for ~355 px of plate + buttons
// (measured), and the squeezed plate let the fifth heart and the crown spill
// onto the coin badge; at 360 the hearts still ran 13 px into the plate's
// painted end. Every piece steps down once, the hearts overlap a hair.
@media (max-width: 379.98px)
  .legion-hud.hud--compact
    --heart: 16px
    --pip: 8px
    --crown: 16px
    --btn: 32px
    --gold-h: var(--btn)
    gap: 4px
    .hud-right
      gap: 6px
    .hud-hearts
      gap: 0
    .heart + .heart
      margin-left: -1px
    .hud-left
      padding: 4px 15px 5px 13px
.hud--roomy
  --heart: 28px
  --pip: 14px
  --crown: 30px
  --btn: 48px
  --gold-h: var(--btn)

.hud-left
  display: flex
  align-items: center
  gap: 14px
  min-width: 0
.hud--stacked .hud-left
  flex-direction: column
  align-items: flex-start
  gap: 2px
// ── Rune Forge plate (roadmap #1, Phase B): the painted HUD plate, or a
// slate + bronze fallback without the art.
.hud-plate
  // The painted ends are 16 px wide (border-image below): the content keeps
  // clear of both, or the last label ("4/10") ran into the bronze (owner
  // 2026-12-14).
  padding: 4px 20px 5px 17px
  background: linear-gradient(180deg, rgba(44, 60, 88, 0.94), rgba(22, 30, 46, 0.96))
  border: 2px solid #b47a36
  border-radius: 12px
  border-image: var(--rk-hud-plate) 32% 9% fill / 12px 16px stretch
  box-shadow: 0 3px 8px rgba(0, 0, 0, 0.45)
.hud-row
  display: flex
  align-items: center
  gap: 7px
.hud-tag
  font-size: clamp(9px, calc(var(--heart) * 0.52), 13px)
  line-height: 1
  letter-spacing: 0.05em
  text-transform: uppercase
  color: #9fe7ff
  white-space: nowrap
  text-shadow: 0 1px 0 #061420, 0 0 4px rgba(0, 0, 0, 0.6)
// The labels teach the first minute; the rank chip only arrives after the
// first win. On a narrow bar, once it is there, the plate makes room: "Lives"
// goes and "Wins 1/10" shortens to "1/10" (no clipped words).
.hud-tag--num
  display: none

// ── Idea 7: the boss countdown ──
.hud-boss
  display: inline-flex
  align-items: center
  gap: 3px
  margin-left: 4px
  height: calc(var(--heart) * 1.25)
  padding: 0 calc(var(--heart) * 0.5) 0 calc(var(--heart) * 0.2)
  border-radius: 999px
  // Egg Snap's painted brick badge, stretched; a drawn brick pill without it
  background: linear-gradient(180deg, #c4502e, #8a2a1a) center / 100% 100% no-repeat
  box-shadow: inset 0 0 0 1.5px #e0a050
  white-space: nowrap
  &.is-painted
    background-color: transparent
    box-shadow: none
  &.is-now .hud-boss__skull
    animation: hud-boss-pulse 0.9s ease-in-out infinite
.hud-boss__skull
  height: calc(var(--heart) * 1.15)
  width: auto
  margin-top: -1px
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.6))
  animation: hud-boss-pulse 2.4s ease-in-out infinite
// cream on brick with a thick ink outline (≥ 4.5:1 against the badge and anything behind)
.hud-boss__text
  font-size: clamp(9px, calc(var(--heart) * 0.55), 13px)
  font-weight: 900
  letter-spacing: 0.04em
  text-transform: uppercase
  color: #fff1c8
  text-shadow: 1.5px 0 0 #1a0d05, -1.5px 0 0 #1a0d05, 0 1.5px 0 #1a0d05, 0 -1.5px 0 #1a0d05, 1px 1px 0 #1a0d05, -1px 1px 0 #1a0d05, 1px -1px 0 #1a0d05, -1px -1px 0 #1a0d05
.hud-boss__text.hud-tag--num
  display: none
@keyframes hud-boss-pulse
  0%, 100%
    transform: scale(1)
  50%
    transform: scale(1.14)

// ── Hearts ──
.hud-hearts
  display: flex
  gap: 2px
.heart
  position: relative
  width: var(--heart)
  height: var(--heart)
.heart__svg, .heart__half, .heart__img
  position: absolute
  inset: 0
  width: 100%
  height: 100%
  overflow: visible
img.heart__half, .heart__img
  object-fit: contain
  -webkit-user-drag: none
// The painted heart: an EMPTY heart is the same painting as a dark, drained
// socket — a static filter, never animated (PERF-LEDGER).
.heart__img
  filter: grayscale(1) brightness(0.35)
  opacity: 0.7
  transition: opacity 0.2s ease
.is-full .heart__img
  filter: none
  opacity: 1
.is-forgiving .heart__img
  animation: heart-heal 1.9s ease-in-out
.heart__back
  fill: rgba(10, 14, 28, 0.75)
  stroke: rgba(255, 255, 255, 0.35)
  stroke-width: 1.6
.heart__fill
  fill: #ff3d5e
  stroke: #5a0616
  stroke-width: 1.6
  opacity: 0
  transform-origin: 50% 55%
  transition: opacity 0.2s ease
.is-full .heart__fill
  opacity: 1
  filter: drop-shadow(0 0 3px rgba(255, 60, 90, 0.55))
.heart__gloss
  stroke: rgba(255, 255, 255, 0.8)
  stroke-width: 1.6
  stroke-linecap: round
  opacity: 0
.is-full .heart__gloss
  opacity: 1
.heart__crack
  stroke: #1a0206
  stroke-width: 1.5
  stroke-linejoin: round
  stroke-dasharray: 20
  stroke-dashoffset: 20
  opacity: 0

// Break: the empty heart stays, the halves fall away from it.
.heart__half
  fill: #ff3d5e
  stroke: #5a0616
  stroke-width: 1.6
.heart__half--l
  clip-path: inset(0 50% 0 0)
  animation: half-l 0.95s cubic-bezier(0.4, 0, 0.7, 1) forwards
.heart__half--r
  clip-path: inset(0 0 0 50%)
  animation: half-r 0.95s cubic-bezier(0.4, 0, 0.7, 1) forwards
@keyframes half-l
  0%, 18%
    transform: translate(0, 0) rotate(0)
    opacity: 1
  100%
    transform: translate(-70%, 150%) rotate(-38deg)
    opacity: 0
@keyframes half-r
  0%, 18%
    transform: translate(0, 0) rotate(0)
    opacity: 1
  100%
    transform: translate(70%, 150%) rotate(40deg)
    opacity: 0
.is-breaking
  animation: heart-jolt 0.25s ease-out
@keyframes heart-jolt
  0%
    transform: scale(1.35)
  60%
    transform: scale(0.9) rotate(-6deg)
  100%
    transform: scale(1)
.heart__shard
  position: absolute
  left: 50%
  top: 45%
  width: 32%
  height: 32%
  background: #ff5a78
  clip-path: polygon(50% 0, 100% 100%, 0 80%)
  animation: shard 0.8s cubic-bezier(0.2, 0.7, 0.4, 1) 0.15s both
.heart__shard--1
  --sx: -150%
  --sy: -130%
.heart__shard--2
  --sx: 140%
  --sy: -110%
.heart__shard--3
  --sx: -120%
  --sy: 60%
.heart__shard--4
  --sx: 160%
  --sy: 80%
@keyframes shard
  from
    transform: translate(-50%, -50%) rotate(0)
    opacity: 1
  to
    transform: translate(var(--sx), var(--sy)) rotate(220deg)
    opacity: 0

// Forgiven: crack draws in, the heart shivers, then a warm heal washes it out.
.is-forgiving
  animation: heart-shiver 1.9s ease-in-out
.is-forgiving .heart__crack
  animation: crack-draw 1.9s ease-in-out forwards
.is-forgiving .heart__fill
  animation: heart-heal 1.9s ease-in-out
@keyframes heart-shiver
  0%, 100%
    transform: none
  8%, 16%, 24%, 32%
    transform: translateX(-1px) rotate(-4deg)
  12%, 20%, 28%, 36%
    transform: translateX(1px) rotate(4deg)
  48%
    transform: scale(1)
  62%
    transform: scale(1.4)
  78%
    transform: scale(0.95)
@keyframes crack-draw
  0%
    opacity: 0
    stroke-dashoffset: 20
  10%
    opacity: 1
  40%
    stroke-dashoffset: 0
    opacity: 1
  55%
    opacity: 1
  75%, 100%
    stroke-dashoffset: 0
    opacity: 0
@keyframes heart-heal
  0%, 45%
    filter: brightness(0.7) saturate(0.6)
  62%
    filter: brightness(1.9) drop-shadow(0 0 8px #7dffb0)
  100%
    filter: drop-shadow(0 0 3px rgba(255, 60, 90, 0.55))

// ── Win pips → crown ──
// Two rows of five, a size smaller: ten in a row took half the HUD's width.
.hud-pips
  display: grid
  grid-template-columns: repeat(5, auto) auto
  align-items: center
  justify-items: center
  gap: calc(var(--pip) * 0.42) calc(var(--pip) * 0.38)
  padding: 0 calc(var(--pip) * 0.2)
.pip
  position: relative
  width: calc(var(--pip) * 0.78)
  height: calc(var(--pip) * 0.78)
  rotate: 45deg
  border-radius: 2px
  background: var(--rk-pip-off-clear, rgba(10, 14, 28, 0.8))
  box-shadow: var(--rk-pip-off-clear, inset 0 0 0 1.5px rgba(255, 220, 120, 0.35))
  transition: background 0.2s ease
  &.is-won
    background: var(--rk-pip-on-clear, linear-gradient(135deg, #fff6b8 0%, #ffd23a 45%, #d48a00 100%))
    box-shadow: var(--rk-pip-on-clear, 0 0 0 1px rgba(60, 30, 0, 0.8), 0 0 5px rgba(255, 210, 60, 0.7))
  // Rune Forge gems: the painted part is already a diamond, so it is drawn
  // on an unrotated ::before (the pip itself turns 45°) a size larger.
  &::before
    content: ''
    position: absolute
    inset: -20%
    rotate: -45deg
    background: var(--rk-pip-off, none) center / contain no-repeat
  &.is-won::before
    background-image: var(--rk-pip-on, none)
  &.is-boss-win
    background: radial-gradient(circle, #ff5a78 0 28%, transparent 32%), linear-gradient(135deg, #fff6b8 0%, #ffd23a 45%, #d48a00 100%)
  &.is-boss-next
    box-shadow: inset 0 0 0 1.5px #ff4d6d, 0 0 6px rgba(255, 60, 90, 0.8)
    animation: pip-boss 1.2s ease-in-out infinite alternate
  &.is-pop
    animation: pip-pop 0.55s cubic-bezier(0.3, 1.6, 0.5, 1)
@keyframes pip-boss
  from
    box-shadow: inset 0 0 0 1.5px #ff4d6d, 0 0 2px rgba(255, 60, 90, 0.4)
  to
    box-shadow: inset 0 0 0 1.5px #ff8a9e, 0 0 9px rgba(255, 60, 90, 0.95)
@keyframes pip-pop
  0%
    scale: 0.3
    filter: brightness(3)
  50%
    scale: 1.8
  100%
    scale: 1
    filter: brightness(1)
.crown
  position: relative
  // the crown stands at the end of both pip rows
  grid-column: 6
  grid-row: 1 / span 2
  width: var(--crown)
  height: calc(var(--crown) * 0.75)
  margin-left: 2px
// The painted crown is a square file with the crown in its middle: a square
// box centred on the 4:3 slot, so it draws at the size the SVG did.
.crown__img
  position: absolute
  left: 0
  top: 50%
  width: 100%
  aspect-ratio: 1
  transform: translateY(-50%)
  object-fit: contain
  filter: grayscale(1) brightness(0.45)
  opacity: 0.85
  -webkit-user-drag: none
.crown.is-crowned .crown__img
  filter: drop-shadow(0 0 6px rgba(255, 210, 60, 0.95))
  opacity: 1
  animation: crown-glow 1.2s ease-in-out infinite alternate
  svg
    width: 100%
    height: 100%
    overflow: visible
    fill: rgba(40, 32, 12, 0.85)
    stroke: rgba(255, 220, 120, 0.45)
    stroke-width: 1.4
  &.is-crowned svg
    fill: #ffd23a
    stroke: #6a3a00
    filter: drop-shadow(0 0 6px rgba(255, 210, 60, 0.95))
    animation: crown-glow 1.2s ease-in-out infinite alternate
@keyframes crown-glow
  to
    filter: drop-shadow(0 0 12px rgba(255, 230, 120, 1))

// ── Right cluster ──
.hud-right
  display: flex
  align-items: center
  // room between the painted chips and buttons: their bronze rims touched
  gap: calc(var(--btn, 40px) * 0.26)
  flex-shrink: 0
  position: relative
// The chip is `v-if`-gated inside RankBadge (no placing yet → nothing), so the
// wrapper can be left holding only a comment: take it out of the row's gaps.
.hud-rank
  display: inline-flex
  &:empty
    display: none
// No room in the row: hang from BEHIND the league badge (its top edge tucked
// under the badge's lower rim), centred on it — slid by `--rank-shift` clear
// of the trait chips / relic strip below — over the top strip of the arena.
// `transform`, not `translate`: the reveal pop animates the individual
// properties and must compose with this rather than replace it. It is a
// label, not a control: taps fall through to whatever it hangs over.
.hud-rank.is-tucked
  position: absolute
  top: calc(100% - 8px)
  left: var(--league-cx)
  transform: translateX(calc(-50% + var(--rank-shift, 0px)))
  z-index: -1
  pointer-events: none
// Ad builds only: the tester's rewarded-ad chord (#ad-trigger-1) listens here,
// so the chip takes taps even when tucked. No cursor, no feedback: silent.
.hud-rank.is-chord
  pointer-events: auto
  touch-action: manipulation
  -webkit-tap-highlight-color: transparent
.hud-gold
  position: relative
  display: flex
  align-items: center
  gap: 4px
  height: var(--gold-h)
  padding: 0 14px 0 6px
  border-radius: 999px
  // Rune Forge plate (the same painting as the hearts plate).
  background: linear-gradient(180deg, rgba(44, 60, 88, 0.94), rgba(22, 30, 46, 0.96))
  border: 2px solid #b47a36
  border-image: var(--rk-hud-plate) 32% 9% fill / 9px 14px stretch
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45)
  overflow: visible
.hud-gold__coin
  width: calc(var(--gold-h) - 5px)
  height: calc(var(--gold-h) - 5px)
.hud-gold__num
  color: #ffe9a0
  font-weight: 900
  font-size: calc(var(--gold-h) * 0.58)
  line-height: 1
  min-width: 1.2em
  text-align: center
  font-variant-numeric: tabular-nums
.hud-gold__coin.is-bounce, .hud-gold__num.is-bounce
  animation: gold-bounce 0.62s cubic-bezier(0.3, 1.6, 0.5, 1) both
.hud-gold__num.is-bounce
  animation-delay: 0.06s
// A spend: the coin dips and the number flashes red-gold, while "−N" rises off it.
.hud-gold__coin.is-spend
  animation: gold-spend-coin 0.42s cubic-bezier(0.3, 1.5, 0.5, 1) both
.hud-gold__num.is-spend
  animation: gold-spend-num 0.5s ease-out both
@keyframes gold-spend-coin
  0%
    transform: none
  35%
    transform: translateY(14%) scale(0.82, 0.76) rotate(-10deg)
  100%
    transform: none
@keyframes gold-spend-num
  0%
    color: #ff9f8a
    transform: scale(1.18)
  100%
    color: #ffe9a0
    transform: none
.hud-gold__minus
  position: absolute
  right: 4px
  top: calc(var(--gold-h) * -0.1 - var(--lift, 0) * var(--gold-h) * 0.45)
  pointer-events: none
  z-index: 3
  font-weight: 900
  font-size: calc(var(--gold-h) * 0.56)
  line-height: 1
  white-space: nowrap
  // light warm-red numeral with a thick dark ink outline: readable over any backdrop
  color: #ffd2c2
  -webkit-text-stroke: 0
  text-shadow: 2px 0 0 #1a0d05, -2px 0 0 #1a0d05, 0 2px 0 #1a0d05, 0 -2px 0 #1a0d05, 1.5px 1.5px 0 #1a0d05, -1.5px 1.5px 0 #1a0d05, 1.5px -1.5px 0 #1a0d05, -1.5px -1.5px 0 #1a0d05, 0 3px 4px rgba(0, 0, 0, 0.5)
  animation: gold-minus 1.05s cubic-bezier(0.2, 0.8, 0.3, 1) both
@keyframes gold-minus
  0%
    opacity: 0
    transform: translateY(20%) scale(0.6)
  18%
    opacity: 1
    transform: translateY(-10%) scale(1.15)
  70%
    opacity: 1
    transform: translateY(-90%) scale(1)
  100%
    opacity: 0
    transform: translateY(-150%) scale(0.95)
@media (prefers-reduced-motion: reduce)
  .hud-gold__minus
    animation-duration: 1.4s
@keyframes gold-bounce
  0%
    transform: translateY(0) scale(1)
  30%
    transform: translateY(-38%) scale(1.22)
  55%
    transform: translateY(0) scale(0.94, 1.06)
  75%
    transform: translateY(-8%) scale(1.04)
  100%
    transform: none
.hud-gold__glint
  position: absolute
  inset: 0
  border-radius: inherit
  pointer-events: none
  background: linear-gradient(115deg, transparent 30%, rgba(255, 250, 200, 0.8) 48%, transparent 64%)
  background-size: 260% 100%
  animation: gold-glint 0.6s ease-out forwards
@keyframes gold-glint
  from
    background-position: 140% 0
  to
    background-position: -140% 0
.hud-gold__chip
  position: absolute
  left: calc(var(--gold-h) / 2 - 7px)
  top: calc(50% - 7px)
  width: 14px
  height: 14px
  pointer-events: none
  animation: gold-chip 0.75s cubic-bezier(0.2, 0.6, 0.4, 1) both
.hud-gold__chip-img
  width: 100%
  height: 100%
@keyframes gold-chip
  0%
    transform: translate(0, 0) rotate(0) scale(1)
    opacity: 1
  45%
    transform: translate(calc(var(--dx) * 0.6), 150%) rotate(calc(var(--rot) * 0.5)) scale(1)
    opacity: 1
  100%
    transform: translate(var(--dx), 330%) rotate(var(--rot)) scale(0.6)
    opacity: 0

// ── One HUD chip family ──
// Rank, league and gold are ONE design: the painted HUD plate (the hearts
// plate's painting) at the round buttons' height, an icon socket on the left
// at the same size in each, one numeral size. They were three different pills
// (a bronze pill, a glowing ring, the plate) at three heights.
.hud-league :deep(.league-badge), .hud-gold
  box-sizing: border-box
  height: var(--btn)
  min-height: 0
  min-width: 0
  // the painted HUD chip (332×144: a round socket in its left end, slices
  // 33 % left / 9 % right / 25 % rim); the icon sits centred in that socket
  padding: 0 calc(var(--btn) * 0.3) 0 calc(var(--btn) * 0.2)
  border: 0 solid transparent
  border-radius: 999px
  border-image: var(--rk-hud-chip, var(--rk-hud-plate)) 25% 9% 25% 33% fill / calc(var(--btn) * 0.25) calc(var(--btn) * 0.21) calc(var(--btn) * 0.25) calc(var(--btn) * 0.75) stretch
  background: var(--rk-hud-plate-clear, linear-gradient(180deg, #2f4262, #1a2436))
  box-shadow: var(--rk-hud-plate-clear, inset 0 0 0 2px var(--rk-bronze), 0 0 0 1.5px var(--rk-ink), 0 2px 0 rgba(3, 6, 12, 0.55))
  gap: calc(var(--btn) * 0.1)
  font-size: calc(var(--btn) * 0.42)
// the same icon size in every chip
.hud-gold__coin.hud-gold__coin
  flex: none
  width: calc(var(--btn) * 0.58)
  height: calc(var(--btn) * 0.58)
.hud-league :deep(.league-badge__emblem)
  flex: none
  width: calc(var(--btn) * 0.64)
  height: calc(var(--btn) * 0.64)
  margin: 0 calc(var(--btn) * -0.03)
// one numeral: bold, the HUD's warm white, gold for the gold
.hud-league :deep(.league-badge__count), .hud-gold__num
  font-size: calc(var(--btn) * 0.46)
  font-weight: 900
  line-height: 1
.hud-league :deep(.league-badge__count), .hud-rank:not(.is-tucked) :deep(.rank-badge__rank)
  color: #fffaf0
// The rank in the HUD row wears the painted laurel leaderboard plate (owner,
// 2026-12-13: the HUD chip's round socket sat behind the trophy like a second
// disc). Its rims are em-based, so the font size sets the plate: ~3.1 em tall
// fills the round buttons' height.
.hud-rank:not(.is-tucked) :deep(.rank-badge--plate)
  box-sizing: border-box
  height: var(--btn)
  font-size: calc(var(--btn) * 0.31)

.hud-gear
  width: var(--btn)
  height: var(--btn)
  border-radius: 50%
  border: 0
  display: grid
  place-items: center
  color: #fff
  cursor: pointer
  // Rune Forge round gem button; the dark disc is the fallback.
  background: var(--rk-btn-round, rgba(0, 0, 0, 0.28)) center / 100% 100% no-repeat
  transition: transform 0.12s ease, background 0.12s ease
  svg
    width: 62%
    height: 62%
  &:active
    transform: scale(0.9)
.hud-gear__img
  width: 74%
  height: 74%
  object-fit: contain
  -webkit-user-drag: none
  &:hover
    filter: brightness(1.15)
.hud-mute :deep(button)
  width: var(--btn) !important
  height: var(--btn) !important

@media (prefers-reduced-motion: reduce)
  .heart__half--l, .heart__half--r, .heart__shard, .is-breaking, .is-forgiving, .is-forgiving .heart__crack, .is-forgiving .heart__fill, .is-forgiving .heart__img, .pip, .crown svg, .crown__img, .hud-gold__chip, .hud-gold__glint, .hud-gold__coin.is-bounce, .hud-gold__num.is-bounce
    animation: none !important
</style>

<style lang="sass">
// Unscoped on purpose: scoping would rewrite the selectors inside :has(), and
// the league / rank chips are child components (see the .hud-tag note above).
@media (max-width: 520px)
  .legion-hud:has(.hud-league, .rank-badge)
    .hud-tag--word
      display: none
    .hud-tag--num
      display: inline
</style>
