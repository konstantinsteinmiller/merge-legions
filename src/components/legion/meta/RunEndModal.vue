<script setup lang="ts">
import { runeIconSrc } from '@/use/useRuneKit'
/**
 * The run-end screen (GDD §7 / §10, plan §3.5). Self-shows on `phase === 'ended'`.
 *
 * ORDER OF EVENTS — each step is a playbook Phase 6 rule:
 *   1. The `ended` edge takes a modal hold (`acquireModalOpen`) at once: the
 *      sim is frozen and the portal gameplay bracket stops (CrazyGames
 *      `gameplayStop`, Poki / Playgama via `usePortalGameplay`) — one stop per
 *      run end, one start when the next run begins.
 *   2. The between-runs interstitial plays FIRST (`playRunEndInterstitial`):
 *      waits for any ad another placement has in flight, skips the first run,
 *      respects the shared pacing clock, and every await is capped (≈6 s
 *      never-opened / ≈60 s opened) — so the screen ALWAYS appears. Nothing but
 *      an invisible tap-blocker is on screen meanwhile.
 *   3. THEN the moment: crown burst or broken banner, win pips, trophy count-up,
 *      the league bar (promotion celebration when a floor is crossed), the
 *      war-chest payout with the rewarded 2× (before claiming), unlock cards,
 *      early-unlock offers, the global rank, and "Next run".
 *   4. No dead end (event analysis 0.2.6, item D, 2026-12-15 — 35 % of players
 *      left right where the first run ended): the unlock cards flip in and the
 *      big "Next run" stands there from the moment the panel opens. Claim and
 *      2× are optional (Next claims the plain chest). A run that unlocked
 *      nothing shows the next unlock on its way instead.
 */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import CoinBadge from '@/components/organisms/CoinBadge.vue'
import IconWarChest from '@/components/icons/IconWarChest.vue'
import IngredientUnit from '@/components/organisms/IngredientUnit.vue'
import RankBadge from '@/components/atoms/RankBadge.vue'
import LeagueEmblem from '@/components/legion/meta/LeagueEmblem.vue'
import RewardButton from '@/components/legion/meta/RewardButton.vue'
import FeatureGlyph from '@/components/legion/meta/FeatureGlyph.vue'
import useLegionMeta, {
  COIN_MODE_COST, metaPreview, playRunEndInterstitial, rankedTrophies, type RunEndUnlock
} from '@/use/useLegionMeta'
import useReward from '@/use/useReward'
import { acquireModalOpen } from '@/use/useModalState'
import { spawnCoinExplosion } from '@/use/useCoinExplosion'
import { leaderboardEnabled } from '@/use/useLeaderboard'
import { featureVisible } from '@/use/useFeatureReveal'
import { artSrc, shippedSrc } from '@/use/useArtOverrides'
import { SHIPPED_ICON } from '@/game/legionArtKeys'
import { leagueFor, LEAGUES } from '@/game/legion/leagues'
import { FAMILIES, FUSION_ORDER, type FamilyId } from '@/game/legion/families'
import { runeKitSrc } from '@/use/useRuneKit'
import { RELIC_DEFS } from '@/game/legion/relics'
import { WINS_TO_CROWN } from '@/game/legion/constants'
import { nextUnlocks } from '@/game/legion/profile'
import useLegionRun from '@/use/useLegionRun'
import type { FeatureId, RelicId } from '@/game/legion/types'
import { familyName, featureName, relicName } from '@/components/legion/meta/metaText'
import useSounds from '@/use/useSound'

const i18n = useI18n()
const { t } = i18n
const { playSound } = useSounds()
// The painted gold play glyph (kit sheet 12).
const playArt = runeIconSrc('play')
const meta = useLegionMeta()
const legion = useLegionRun()
const { redeem } = useReward()

const view = meta.runEndView

// ─── Stage machine ───────────────────────────────────────────────────────────
type Stage = 'hidden' | 'ad' | 'moment' | 'panel'
const stage = ref<Stage>('hidden')
const shownRunId = ref<string | null>(null)
const pipsShown = ref(0)
const displayTrophies = ref(0)
const promoted = ref(false)
const busy = ref(false)
const cardsShown = ref(0)
const bought = ref<Set<string>>(new Set())
/** The unlock cards have flipped in for this run end (once). */
let flipped = false

let releaseHold: (() => void) | null = null
const hold = (): void => { if (!releaseHold) releaseHold = acquireModalOpen() }
const unhold = (): void => { releaseHold?.(); releaseHold = null }

const timers = new Set<ReturnType<typeof setTimeout>>()
const later = (ms: number, fn: () => void): void => {
  const id = setTimeout(() => { timers.delete(id); fn() }, ms)
  timers.add(id)
}
const clearTimers = (): void => { for (const id of timers) clearTimeout(id); timers.clear() }
let raf = 0

const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const countUp = (from: number, to: number, ms: number): void => {
  cancelAnimationFrame(raf)
  if (from === to || reducedMotion) { displayTrophies.value = to; return }
  const start = performance.now()
  let lastTick = 0
  const step = (now: number): void => {
    const k = Math.min(1, (now - start) / ms)
    const eased = 1 - Math.pow(1 - k, 3)
    const v = Math.round(from + (to - from) * eased)
    if (v !== displayTrophies.value && now - lastTick > 70) {
      lastTick = now
      playSound('combo-tick', 0.02, 1 + Math.min(0.6, Math.abs(v - from) * 0.02))
    }
    displayTrophies.value = v
    if (k < 1) raf = requestAnimationFrame(step)
  }
  raf = requestAnimationFrame(step)
}

const begin = async (): Promise<void> => {
  const v = view.value
  if (!v || shownRunId.value === v.runId) return
  shownRunId.value = v.runId
  clearTimers()
  hold()
  stage.value = 'ad'
  if (!v.preview) await playRunEndInterstitial(v.runIndex)
  // The run may have been left while the ad played (should not happen — the
  // hold blocks input — but never reveal onto a different state).
  if (!view.value || view.value.runId !== v.runId) return
  reveal()
}

// ─── No layout shift: the moment is placed by a transform ──────────────────
// The panel is laid out (invisible) from the first frame of the moment, so nothing ever re-flows when it shows:
// the moment sits in its final slot and is only MOVED to the screen centre (and its hero scaled up) by a
// transform, measured here before the first paint, which then glides back to none. Mounting the panel with v-if
// and shrinking the hero's width made the whole screen jump ~330 px and then wobble twice (owner, 2026-12-22).
const momentRef = ref<HTMLElement | null>(null)
const heroRef = ref<HTMLElement | null>(null)
const momentShift = ref({ x: 0, y: 0 })
const placeMoment = (): void => {
  const m = momentRef.value
  const root = m?.closest('.run-end')
  if (!m || !root) return
  const r = m.getBoundingClientRect()
  const box = root.getBoundingClientRect()
  const hero = heroRef.value
  // The hero is scaled from its bottom edge during the moment: it grows upward by (s - 1) × its height.
  const s = hero ? parseFloat(getComputedStyle(hero).getPropertyValue('--hero-s')) || 1 : 1
  const grow = hero ? hero.offsetHeight * (s - 1) : 0
  momentShift.value = {
    x: Math.round(box.left + box.width / 2 - (r.left + r.width / 2)),
    y: Math.round(box.top + box.height / 2 - (r.top + r.height / 2 - grow / 2))
  }
}

const reveal = (): void => {
  const v = view.value
  if (!v) return
  momentShift.value = { x: 0, y: 0 }
  stage.value = 'moment'
  void nextTick(placeMoment)
  pipsShown.value = 0
  displayTrophies.value = v.trophiesBefore
  promoted.value = false
  cardsShown.value = v.claimed ? v.unlocks.length : 0
  flipped = !!v.claimed
  // One stinger per ending: the crown's fanfare, or a proud cadence for a run
  // that fell short (not a defeat sting — the run is over, the player did well).
  playSound(v.crowned ? 'crown-fanfare' : 'run-end', 0.05)
  // Win pips fill one by one.
  for (let i = 1; i <= Math.min(WINS_TO_CROWN, v.wins); i++) {
    later(500 + i * (reducedMotion ? 0 : 70), () => { pipsShown.value = i })
  }
  later(reducedMotion ? 200 : 1100, () => {
    stage.value = 'panel'
    later(250, () => countUp(v.trophiesBefore, v.trophiesAfter, 1200))
    later(300, flipCards)
    later(1600, revealClaim)
  })
}

/** On a short landscape screen the chest's Claim sits just under the sticky "Next run": once the trophy count-up has
 *  played, scroll the panel so Claim is in view (owner, 2026-12-17: "elements off-screen"). */
const actionsRef = ref<HTMLElement | null>(null)
/** The actions row's height. Claiming keeps the row in layout (invisible) so the chest keeps its height and
 *  nothing under it jumps (owner, 2026-12-22); the claimed amount slides down by half of it, into the middle. */
const actionsH = ref(0)
let actionsRo: ResizeObserver | null = null
watch(actionsRef, (el) => {
  actionsRo?.disconnect()
  actionsRo = null
  if (!el) return
  actionsH.value = el.offsetHeight
  if (typeof ResizeObserver === 'undefined') return
  actionsRo = new ResizeObserver(() => { actionsH.value = el.offsetHeight })
  actionsRo.observe(el)
})
onUnmounted(() => actionsRo?.disconnect())
const revealClaim = (): void => {
  const el = actionsRef.value
  if (!el || !shortLandscape.value || claimed.value) return
  // the panel's own scroller only (scrollIntoView would also shift the overflow-hidden layout around it)
  const sc = el.closest('.run-end__scroll')
  if (!sc) return
  const over = el.getBoundingClientRect().bottom + 6 - sc.getBoundingClientRect().bottom
  if (over > 0) sc.scrollBy({ top: over, behavior: reducedMotion ? 'auto' : 'smooth' })
}

/** Tap on the moment → skip straight to the panel. */
const skipMoment = (): void => {
  if (stage.value !== 'moment') return
  const v = view.value
  if (!v) return
  clearTimers()
  pipsShown.value = Math.min(WINS_TO_CROWN, v.wins)
  stage.value = 'panel'
  countUp(v.trophiesBefore, v.trophiesAfter, 600)
  flipCards()
  later(900, revealClaim)
}

// Promotion: the displayed trophies crossing a league floor.
const displayStanding = computed(() => leagueFor(displayTrophies.value))
watch(() => displayStanding.value.index, (next, prev) => {
  if (stage.value !== 'panel' || next <= prev) return
  promoted.value = true
  playSound('league-up', 0.05)
})

watch(view, (v) => {
  if (v && v.runId !== shownRunId.value) void begin()
  if (!v && stage.value !== 'hidden') close()
}, { immediate: true })

const close = (): void => {
  clearTimers()
  cancelAnimationFrame(raf)
  stage.value = 'hidden'
  shownRunId.value = null
  unhold()
}

// ─── Rewards ─────────────────────────────────────────────────────────────────
const goldRef = ref<HTMLElement | null>(null)
const walletRef = ref<InstanceType<typeof CoinBadge> | null>(null)
const claimed = computed(() => view.value?.claimed ?? null)
const doubleCost = computed(() => COIN_MODE_COST.double(view.value?.gold ?? 0))

const flyCoins = (amount: number): void => {
  const src = goldRef.value
  const dst = walletRef.value?.rootEl
  if (src && dst) spawnCoinExplosion({ sourceEl: src, targetEl: dst, count: Math.min(36, 10 + Math.round(amount / 8)), variant: 'warChest' })
  else playSound('coin-pickup', 0.04)
}

const flipCards = (): void => {
  const v = view.value
  if (!v || flipped) return
  flipped = true
  for (let i = 1; i <= v.unlocks.length; i++) {
    later(reducedMotion ? 0 : 350 + i * 260, () => {
      cardsShown.value = i
      playSound('card-flip', 0.035)
    })
  }
}

const onClaim = (): void => {
  if (busy.value || claimed.value) return
  const paid = meta.claimRunRewards(false)
  if (paid > 0) flyCoins(paid)
}

const onDouble = async (): Promise<void> => {
  if (busy.value || claimed.value) return
  busy.value = true
  try {
    const ok = await redeem(doubleCost.value)
    if (!ok || claimed.value) return
    const paid = meta.claimRunRewards(true)
    if (paid > 0) {
      playSound('celebration-1', 0.05)
      flyCoins(paid)
    }
  } finally {
    busy.value = false
  }
}

// ─── Unlock cards ────────────────────────────────────────────────────────────
interface Card { key: string; kind: RunEndUnlock['kind']; title: string; label: string; color: string; tier?: number; art?: string | null; feature?: string }
const cards = computed<Card[]>(() => (view.value?.unlocks ?? []).map((u): Card => {
  if (u.kind === 'family') {
    const f = FAMILIES[u.id as FamilyId]
    return { key: `f:${u.id}`, kind: 'family', title: t('legionMeta.runEnd.newFamily'), label: familyName(i18n, u.id as FamilyId), color: f?.color ?? '#ffd23a', tier: f?.forms[0] }
  }
  if (u.kind === 'relic') {
    const def = RELIC_DEFS[u.id as RelicId]
    return { key: `r:${u.id}`, kind: 'relic', title: t('legionMeta.runEnd.newRelic'), label: relicName(i18n, u.id as RelicId), color: '#c77dff', art: def ? artSrc(def.artKey) : null }
  }
  return { key: `x:${u.id}`, kind: 'feature', title: t('legionMeta.runEnd.newFeature'), label: featureName(i18n, u.id as FeatureId), color: '#7fe8d8', feature: u.id }
}))

/** A run that unlocked nothing: the next family / relic on its way (a goal for the next run). */
const teaser = computed(() => {
  if (cards.value.length) return null
  const n = nextUnlocks(legion.profile.value)[0]
  if (!n) return null
  if (n.kind === 'family') {
    const f = FAMILIES[n.id as FamilyId]
    return { key: 'f:' + n.id, name: familyName(i18n, n.id as FamilyId), color: f?.color ?? '#ffd23a', tier: f?.forms[0], art: null, progress: n.progress }
  }
  const def = RELIC_DEFS[n.id as RelicId]
  return { key: 'r:' + n.id, name: relicName(i18n, n.id as RelicId), color: '#c77dff', tier: undefined, art: def ? artSrc(def.artKey) : null, progress: n.progress }
})

// ─── The 6th line slot (owner 2026-12-21) ───────────────────────────────────
/** The first crowned run opens the 6th line slot for every run after it. */
const slotUnlocked = computed(() => crowned.value && legion.profile.value.crowns === 1)
const padArt = runeKitSrc('pad-front')
/** The fusion recipes' glyphs: the kit's painted plus and arrow (ui-todo, 0.6.1). */
const plusArt = runeKitSrc('plus')
const arrowArt = runeKitSrc('arrow')

// ─── Fusions to find (owner 2026-12-21) ─────────────────────────────────────
// Most players end their first runs before they find a cross-family merge: every fusion's
// first form over the two T1 parents (with their element medals) that make it — a goal
// for the next run. Found ones keep their place with a tick.
const medalFor = (f: FamilyId): string | null => shippedSrc(`images/legion/ui/families/${f}.webp`)
const fusionGoals = computed(() => {
  const seen = new Set(legion.profile.value.discovered)
  return FUSION_ORDER.map((id) => {
    const f = FAMILIES[id]
    const [a, b] = f.parents!
    return {
      id,
      name: familyName(i18n, id),
      tier: f.forms[1]!,
      color: f.color,
      found: f.forms.some((tier) => seen.has(tier)),
      parents: [a, b].map((p) => ({ id: p, name: familyName(i18n, p), tier: FAMILIES[p].forms[0]!, medal: medalFor(p), color: FAMILIES[p].color }))
    }
  })
})
const showFusionGoals = computed(() => fusionGoals.value.some((g) => !g.found))

// ─── Early unlocks (war-chest gold) ─────────────────────────────────────────
const offers = computed(() => {
  if (!claimed.value) return []
  return meta.unlockOffers.value
    .filter((o) => bought.value.has(`${o.kind}:${o.id}`) || meta.coins.value >= o.price)
    .map((o) => {
      const isFam = o.kind === 'family'
      const fam = isFam ? FAMILIES[o.id as FamilyId] : null
      const relic = !isFam ? RELIC_DEFS[o.id as RelicId] : null
      return {
        ...o,
        key: `${o.kind}:${o.id}`,
        name: isFam ? familyName(i18n, o.id as FamilyId) : relicName(i18n, o.id as RelicId),
        color: fam?.color ?? '#c77dff',
        tier: fam?.forms[0],
        art: relic ? artSrc(relic.artKey) : null
      }
    })
})

const onBuyUnlock = (o: { kind: 'family' | 'relic'; id: string; key: string }, ev: MouseEvent): void => {
  if (bought.value.has(o.key)) return
  const ok = meta.buyEarlyUnlock(o.kind, o.id as FamilyId & RelicId)
  if (!ok) { playSound('ui-deny', 0.025); return }
  bought.value = new Set([...bought.value, o.key])
  playSound('relic-buy', 0.045)
  const dst = walletRef.value?.rootEl
  const src = ev.currentTarget as HTMLElement | null
  // Coins leave the wallet here — the unlock's own sound carries it.
  if (src && dst) spawnCoinExplosion({ sourceEl: dst, targetEl: src, count: 12, burstRadius: 60, sound: null, variant: 'warChest' })
}

// ─── Next run ────────────────────────────────────────────────────────────────
const onNext = (): void => {
  const v = view.value
  if (!v) return
  if (!claimed.value) meta.claimRunRewards(false)
  playSound('reward-continue', 0.045)
  if (v.preview) {
    metaPreview.runEnd = null
    close()
    return
  }
  close()
  meta.legion.startNextRun()
}

// ─── View helpers ────────────────────────────────────────────────────────────
const crowned = computed(() => !!view.value?.crowned)
const delta = computed(() => (view.value ? view.value.trophiesAfter - view.value.trophiesBefore : 0))
const nextLeague = computed(() => LEAGUES[displayStanding.value.index + 1] ?? null)
const toNext = computed(() => (displayStanding.value.next === null ? 0 : displayStanding.value.next - displayTrophies.value))
const bgArt = computed(() => artSrc('legion-crown-bg'))
/** The moment's hero: the painted crown / broken banner once they land
 *  (`legion-result-emblems`), the SVG until then. The trophy ships. */
const crownArt = computed(() => artSrc('icon-crown'))
const bannerArt = computed(() => artSrc('icon-banner-broken'))
const trophyArt = shippedSrc(SHIPPED_ICON.trophy)
/** "Promoted!" wears the kit's amber ribbon (the recap's close-call banner), not a drawn pill (owner, 2026-12-22).
 *  Absolute URL: a custom property's relative url() would resolve against the stylesheet that uses it. */
const promoRibbon = shippedSrc('images/legion/ui/ribbon-amber.webp')
const promoRibbonStyle = promoRibbon && typeof document !== 'undefined'
  ? { '--ribbon': `url("${new URL(promoRibbon, document.baseURI).href}")` }
  : undefined
const showRank = computed(() => leaderboardEnabled && featureVisible('leaderboard') && rankedTrophies.value > 0)
const confetti = Array.from({ length: 26 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: ((i * 53) % 100) / 60,
  dur: 2.6 + ((i * 29) % 10) / 8,
  color: ['#ffd23a', '#ff6a1f', '#8fd3ff', '#7fd66a', '#c77dff', '#fff'][i % 6],
  rot: (i * 47) % 360,
  w: 6 + (i % 3) * 3
}))
const embers = Array.from({ length: 14 }, (_, i) => ({
  left: 8 + ((i * 61) % 84),
  delay: ((i * 37) % 100) / 30,
  dur: 4 + ((i * 17) % 10) / 3
}))

/** A phone in landscape (the layout's own media query): the war chest's "2× Gold" stacks its price under the label,
 *  so it and Claim share one row in the narrow panel and Claim stays clear of "Next run" (owner, 2026-12-17). */
const SHORT_LANDSCAPE = '(orientation: landscape) and (max-height: 560px)'
const shortLandscapeMq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(SHORT_LANDSCAPE) : null
const shortLandscape = ref(!!shortLandscapeMq?.matches)
const onShortLandscape = (e: MediaQueryListEvent): void => { shortLandscape.value = e.matches }
shortLandscapeMq?.addEventListener?.('change', onShortLandscape)
onUnmounted(() => shortLandscapeMq?.removeEventListener?.('change', onShortLandscape))

onMounted(() => { if (view.value) void begin() })
onUnmounted(() => {
  clearTimers()
  cancelAnimationFrame(raf)
  unhold()
})
</script>

<template lang="pug">
  Teleport(to="body")
    //- While the between-runs interstitial runs: an invisible tap-blocker only
    //- (the result screen must never be seen before the ad).
    div.run-end-blocker(v-if="stage === 'ad'" aria-hidden="true")
    Transition(name="re-fade")
      div.run-end(
        v-if="view && (stage === 'moment' || stage === 'panel')"
        :class="{ 'is-crowned': crowned, 'is-defeat': !crowned, 'is-panel': stage === 'panel' }"
        role="dialog"
        aria-modal="true"
        :aria-label="crowned ? t('legionMeta.runEnd.crowned') : t('legionMeta.runEnd.defeat')"
      )
        div.run-end__bg(:style="bgArt ? { backgroundImage: `url(${bgArt})` } : undefined")
        div.run-end__rays(v-if="crowned" aria-hidden="true")
        div.run-end__confetti(v-if="crowned" aria-hidden="true")
          i(
            v-for="(c, k) in confetti"
            :key="k"
            :style="{ left: c.left + '%', animationDelay: c.delay + 's', animationDuration: c.dur + 's', background: c.color, width: c.w + 'px', '--r': c.rot + 'deg' }"
          )
        div.run-end__embers(v-else aria-hidden="true")
          i(v-for="(e, k) in embers" :key="k" :style="{ left: e.left + '%', animationDelay: e.delay + 's', animationDuration: e.dur + 's' }")

        div.run-end__layout(@click="skipMoment")
          //- ── The moment ──
          section.run-end__moment(ref="momentRef" :style="{ '--mx': momentShift.x + 'px', '--my': momentShift.y + 'px' }")
            div.run-end__hero(ref="heroRef" aria-hidden="true")
              img.run-end__crown.run-end__art(v-if="crowned && crownArt" :src="crownArt" alt="" draggable="false")
              svg.run-end__crown(v-else-if="crowned" viewBox="0 0 120 96")
                defs
                  linearGradient#re-gold(x1="0" y1="0" x2="0" y2="1")
                    stop(offset="0%" stop-color="#fff6b0")
                    stop(offset="45%" stop-color="#ffd23a")
                    stop(offset="100%" stop-color="#b8740a")
                path(d="M10 78 L4 22 L34 48 L60 8 L86 48 L116 22 L110 78 Z" fill="url(#re-gold)" stroke="#3a2404" stroke-width="4" stroke-linejoin="round")
                rect(x="10" y="76" width="100" height="14" rx="4" fill="url(#re-gold)" stroke="#3a2404" stroke-width="4")
                circle(cx="60" cy="58" r="8" fill="#ff3d5a" stroke="#3a2404" stroke-width="3")
                circle(cx="32" cy="64" r="5.5" fill="#3fd8c0" stroke="#3a2404" stroke-width="2.5")
                circle(cx="88" cy="64" r="5.5" fill="#8fd3ff" stroke="#3a2404" stroke-width="2.5")
                circle(cx="4" cy="22" r="5" fill="#fff6b0" stroke="#3a2404" stroke-width="2.5")
                circle(cx="60" cy="8" r="6" fill="#fff6b0" stroke="#3a2404" stroke-width="2.5")
                circle(cx="116" cy="22" r="5" fill="#fff6b0" stroke="#3a2404" stroke-width="2.5")
                path(d="M20 30 L26 70" stroke="#fff" stroke-width="3" opacity="0.45" stroke-linecap="round")
              img.run-end__banner.run-end__art(v-else-if="bannerArt" :src="bannerArt" alt="" draggable="false")
              svg.run-end__banner(v-else viewBox="0 0 120 120")
                defs
                  linearGradient#re-cloth(x1="0" y1="0" x2="0" y2="1")
                    stop(offset="0%" stop-color="#b3202f")
                    stop(offset="100%" stop-color="#5a0a14")
                //- Snapped pole.
                path(d="M18 10 L96 10" stroke="#5c4a38" stroke-width="7" stroke-linecap="round")
                path(d="M96 10 L112 22" stroke="#5c4a38" stroke-width="7" stroke-linecap="round")
                circle(cx="18" cy="10" r="6" fill="#c8a97e" stroke="#2b1405" stroke-width="2")
                //- Torn cloth, one half hanging askew.
                path.run-end__cloth(d="M26 13 H58 L55 70 L48 62 L42 80 L36 66 L28 76 Z" fill="url(#re-cloth)" stroke="#2b0508" stroke-width="3" stroke-linejoin="round")
                path.run-end__cloth2(d="M62 13 H92 L96 58 L86 50 L80 72 L72 56 L66 92 Z" fill="url(#re-cloth)" stroke="#2b0508" stroke-width="3" stroke-linejoin="round")
                //- The emblem, cracked.
                path(d="M42 26 L50 30 C50 42 47 48 42 52 C37 48 34 42 34 30 Z" fill="#d8b04a" stroke="#2b0508" stroke-width="2")
                path(d="M42 27 L40 36 L44 41 L41 51" fill="none" stroke="#2b0508" stroke-width="2" stroke-linecap="round")
            h1.run-end__title.game-text {{ crowned ? t('legionMeta.runEnd.crowned') : t('legionMeta.runEnd.defeat') }}
            div.run-end__pips(role="img" :aria-label="t('legionMeta.runEnd.winsAria', { n: view.wins, total: WINS_TO_CROWN })")
              span.run-end__pip(
                v-for="n in WINS_TO_CROWN"
                :key="n"
                :class="{ 'is-won': n <= pipsShown, 'is-crown': n === WINS_TO_CROWN }"
              )
            div.run-end__sub.game-text {{ t('legionMeta.runEnd.summary', { wins: view.wins, rounds: view.rounds }) }}

          //- ── The panel ── laid out from the moment's first frame (hidden until the panel stage), so it never
          //- pushes the moment around when it shows.
          section.run-end__panel(:aria-hidden="stage !== 'panel'")
            div.run-end__scroll
              //- League + trophies
              div.re-league(:class="{ 'is-promoted': promoted }" :style="{ '--lg': displayStanding.league.color }")
                div.re-league__emblem
                  LeagueEmblem(:league="displayStanding.index")
                  span.re-league__burst(v-if="promoted" aria-hidden="true")
                div.re-league__body
                  div.re-league__row
                    span.re-league__name.game-text {{ t(`legionMeta.leagues.${displayStanding.league.id}`) }}
                    span.re-league__promo.game-text(v-if="promoted" :class="{ 'is-ribbon': !!promoRibbon }" :style="promoRibbonStyle") {{ t('legionMeta.runEnd.promoted') }}
                  div.re-league__row
                    img.re-league__trophy(v-if="trophyArt" :src="trophyArt" alt="" draggable="false")
                    svg.re-league__trophy(v-else viewBox="0 0 24 24" aria-hidden="true")
                      path(d="M6 3h12v2h3v3a5 5 0 0 1-4.6 5A6 6 0 0 1 13 16.9V19h3.5v2h-9v-2H11v-2.1a6 6 0 0 1-3.4-3.9A5 5 0 0 1 3 8V5h3V3Zm0 4H5v1a3 3 0 0 0 1.6 2.7A8 8 0 0 1 6 8V7Zm12 0v1a8 8 0 0 1-.6 2.7A3 3 0 0 0 19 8V7h-1Z" fill="currentColor")
                    span.re-league__count.game-text {{ displayTrophies }}
                    span.re-league__delta.game-text(:class="{ 'is-neg': delta < 0 }") {{ delta >= 0 ? '+' + delta : delta }}
                  div.re-league__bar
                    div.re-league__fill(:style="{ width: displayStanding.progress * 100 + '%' }")
                  div.re-league__next.game-text(v-if="nextLeague") {{ t('legionMeta.leagueBadge.toNext', { n: toNext, league: t(`legionMeta.leagues.${nextLeague.id}`) }) }}
                  div.re-league__next.game-text(v-else) {{ t('legionMeta.leagueBadge.top') }}

              //- War chest
              div.re-gold(:style="{ '--act-h': actionsH + 'px' }")
                div.re-gold__head
                  span.re-gold__label.game-text {{ t('legionMeta.runEnd.warChest') }}
                  CoinBadge(ref="walletRef" variant="chest")
                div.re-gold__amount(ref="goldRef" :class="{ 'is-claimed': !!claimed }")
                  IconWarChest.re-gold__coin
                  span.game-text +{{ claimed ? claimed.gold : view.gold }}
                  span.re-gold__x2.game-text(v-if="claimed && claimed.doubled") ×2
                  svg.re-gold__check(v-if="claimed" viewBox="0 0 24 24" aria-hidden="true")
                    circle(cx="12" cy="12" r="11" fill="#10a35a" stroke="#b6ffd9" stroke-width="1.5")
                    path(d="M6.5 12.5 l3.5 3.5 l7.5 -8" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round")
                //- stays in layout once claimed (invisible): the chest keeps its height
                div.re-gold__actions(ref="actionsRef" :class="{ 'is-claimed': !!claimed }" :aria-hidden="!!claimed")
                  RewardButton(
                    :label="t('legionMeta.runEnd.double')"
                    :cost="doubleCost"
                    :busy="busy"
                    :stacked="shortLandscape"
                    size="md"
                    @redeem="onDouble"
                  )
                    //- stacked (landscape) shows a glyph over the price instead of the label: the doubling mark
                    template(#glyph)
                      span.re-gold__x2glyph.game-text ×2
                  button.re-btn.re-btn--claim(type="button" :disabled="busy" @click="onClaim")
                    span.game-text {{ t('achievements.claim') }}

              //- Unlocks earned this run
              div.re-cards(v-if="cards.length")
                div.re-card(
                  v-for="(c, k) in cards"
                  :key="c.key"
                  :class="[`re-card--${c.kind}`, { 'is-shown': k < cardsShown }]"
                  :style="{ '--cc': c.color }"
                )
                  span.re-card__art
                    IngredientUnit(v-if="c.tier" :tier="c.tier" :still="true" :bare="true")
                    img(v-else-if="c.art" :src="c.art" alt="" draggable="false")
                    FeatureGlyph(v-else-if="c.feature" :feature="c.feature")
                    svg(v-else viewBox="0 0 24 24" aria-hidden="true")
                      path(d="M12 2 L19 8 L12 22 L5 8 Z" fill="currentColor")
                  span.re-card__title.game-text {{ c.title }}
                  span.re-card__label.game-text {{ c.label }}

              //- Nothing unlocked this run: the next unlock, and how close it is.
              div.re-teaser(v-else-if="teaser" :style="{ '--cc': teaser.color }")
                span.re-teaser__art
                  IngredientUnit(v-if="teaser.tier" :tier="teaser.tier" :still="true" :bare="true")
                  img(v-else-if="teaser.art" :src="teaser.art" alt="" draggable="false")
                div.re-teaser__body
                  span.re-teaser__name.game-text {{ t('legionMeta.runEnd.nextUnlock', { name: teaser.name }) }}
                  div.re-teaser__bar
                    div.re-teaser__fill(:style="{ width: Math.round(teaser.progress * 100) + '%' }")

              //- The first crown opens the 6th line slot.
              div.re-slot(v-if="slotUnlocked")
                span.re-slot__art
                  img(v-if="padArt" :src="padArt" alt="" draggable="false")
                  span.re-slot__plus.game-text +1
                div.re-slot__body
                  span.re-slot__title.game-text {{ t('legionMeta.runEnd.slotTitle') }}
                  span.re-slot__text.game-text {{ t('legionMeta.runEnd.slotBody') }}

              //- Fusions to find: each fusion's first form over the two T1 parents that make it.
              div.re-fusions(v-if="showFusionGoals")
                span.re-fusions__title.game-text {{ t('legionMeta.runEnd.fusionsTitle') }}
                div.re-fusions__row
                  div.re-fusion(
                    v-for="g in fusionGoals" :key="g.id"
                    :class="{ 'is-found': g.found }"
                    :style="{ '--cc': g.color }"
                    role="img"
                    :aria-label="t('legionMeta.runEnd.fusionAria', { name: g.name, a: g.parents[0].name, b: g.parents[1].name })"
                  )
                    //- the recipe reads top-down: parent + parent, the kit's painted arrow, the fusion
                    span.re-fusion__parents(aria-hidden="true")
                      template(v-for="(p, k) in g.parents" :key="p.id")
                        img.re-fusion__plus.re-fusion__plus--art(v-if="k === 1 && plusArt" :src="plusArt" alt="" draggable="false")
                        span.re-fusion__plus.game-text(v-else-if="k === 1") +
                        span.re-fusion__parent
                          IngredientUnit(:tier="p.tier" :still="true" :bare="true")
                          img.re-fusion__medal(v-if="p.medal" :src="p.medal" alt="" draggable="false")
                    img.re-fusion__arrow(v-if="arrowArt" :src="arrowArt" alt="" aria-hidden="true" draggable="false")
                    span.re-fusion__eq(v-else aria-hidden="true") ↓
                    span.re-fusion__top
                      IngredientUnit(:tier="g.tier" :still="true" :bare="true")
                      svg.re-fusion__tick(v-if="g.found" viewBox="0 0 24 24" aria-hidden="true")
                        circle(cx="12" cy="12" r="11" fill="#10a35a" stroke="#b6ffd9" stroke-width="1.5")
                        path(d="M6.5 12.5 l3.5 3.5 l7.5 -8" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round")
                span.re-fusions__hint.game-text {{ t('legionMeta.runEnd.fusionsHint') }}

              //- Early unlocks (war-chest gold) — only what the wallet affords.
              div.re-offers(v-if="offers.length")
                div.re-offer(v-for="o in offers" :key="o.key" :style="{ '--cc': o.color }" :class="{ 'is-bought': bought.has(o.key) }")
                  span.re-offer__art
                    IngredientUnit(v-if="o.tier" :tier="o.tier" :still="true" :bare="true")
                    img(v-else-if="o.art" :src="o.art" alt="" draggable="false")
                    svg(v-else viewBox="0 0 24 24" aria-hidden="true")
                      path(d="M12 2 L19 8 L12 22 L5 8 Z" fill="currentColor")
                  span.re-offer__text.game-text {{ bought.has(o.key) ? t('legionMeta.runEnd.unlocked', { name: o.name }) : t('legionMeta.runEnd.unlockNow', { name: o.name }) }}
                  button.re-btn.re-btn--buy(v-if="!bought.has(o.key)" type="button" @click="onBuyUnlock(o, $event)")
                    IconWarChest.re-btn__coin
                    span.game-text {{ o.price }}

              div.re-rank(v-if="showRank && claimed")
                RankBadge(:score="rankedTrophies")

            //- Primary CTA
            div.run-end__cta
              button.re-btn.re-btn--next(type="button" @click="onNext")
                span.game-text {{ t('legionMeta.runEnd.next') }}
                img.re-btn__play(v-if="playArt" :src="playArt" alt="" draggable="false")
                svg(v-else viewBox="0 0 24 24" aria-hidden="true")
                  path(d="M8 5 L19 12 L8 19 Z" fill="currentColor")
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

.run-end-blocker
  position: fixed
  inset: 0
  z-index: 80
  background: transparent

.run-end
  position: fixed
  inset: 0
  z-index: 80
  display: flex
  overflow: hidden
  color: #fff
  padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px)

.run-end__bg
  position: absolute
  inset: 0
  background: radial-gradient(ellipse at 50% 28%, #3a2a66 0%, #16143a 45%, #07060f 100%)
  background-size: cover
  background-position: center

// The defeat reuses the one painted backdrop, drained and darkened so its
// golden rays read as dusk over a lost field rather than a celebration.
.run-end.is-defeat .run-end__bg
  background-color: #0a0710
  filter: grayscale(0.75) brightness(0.38) sepia(0.25) hue-rotate(-18deg)

.run-end.is-defeat .run-end__bg:not([style])
  background-image: radial-gradient(ellipse at 50% 30%, #4a1422 0%, #1a0a18 50%, #050308 100%)
  filter: none

.run-end.is-defeat::before
  content: ''
  position: absolute
  inset: 0
  z-index: 0
  pointer-events: none
  background: radial-gradient(ellipse at 50% 32%, rgba(160, 20, 40, 0.28) 0%, rgba(40, 0, 10, 0) 60%)

.run-end__bg::after
  content: ''
  position: absolute
  inset: 0
  background: linear-gradient(180deg, rgba(0, 0, 0, 0.1) 0%, rgba(0, 0, 0, 0.55) 70%, rgba(0, 0, 0, 0.75) 100%)

.run-end__rays
  position: absolute
  left: 50%
  top: 19%
  width: 160vmax
  height: 160vmax
  margin: -80vmax 0 0 -80vmax
  background: repeating-conic-gradient(from 0deg, rgba(255, 214, 90, 0.16) 0deg 9deg, transparent 9deg 22deg)
  mask-image: radial-gradient(circle, #000 0%, transparent 42%)
  -webkit-mask-image: radial-gradient(circle, #000 0%, transparent 42%)
  animation: re-spin 26s linear infinite
  pointer-events: none

.run-end__confetti, .run-end__embers
  position: absolute
  inset: 0
  pointer-events: none
  overflow: hidden

.run-end__confetti i
  position: absolute
  top: -4%
  height: 12px
  border-radius: 2px
  opacity: 0
  animation: re-confetti linear infinite
  will-change: transform, opacity

.run-end__embers i
  position: absolute
  bottom: -2%
  width: 4px
  height: 4px
  border-radius: 50%
  background: #ff7a3a
  box-shadow: 0 0 6px #ff7a3a
  opacity: 0
  animation: re-ember ease-out infinite
  will-change: transform, opacity

.run-end__layout
  position: relative
  z-index: 1
  flex: 1
  display: flex
  flex-direction: column
  align-items: center
  justify-content: center
  gap: 1.6vh
  min-height: 0
  width: 100%
  max-width: 34rem
  margin: 0 auto
  padding: 3vh 4vw 2.5vh

.run-end__moment
  flex: 0 0 auto
  display: flex
  flex-direction: column
  align-items: center
  gap: 0.4rem

// Layout never changes between the moment and the panel: during the moment the block is only translated to the
// screen centre (--mx / --my, measured by placeMoment) and its hero scaled up; both glide back to none — no
// overshoot, so nothing bounces.
.run-end:not(.is-panel) .run-end__moment
  transform: translate(var(--mx, 0px), var(--my, 0px))
.run-end.is-panel .run-end__moment
  transition: transform 0.55s cubic-bezier(0.22, 1, 0.36, 1)

.run-end__hero
  // the moment's hero is this much bigger than the panel's (was a width change, which re-flowed the screen)
  --hero-s: 1.45
  width: clamp(72px, 22vw, 120px)
  aspect-ratio: 1.2
  display: flex
  align-items: center
  justify-content: center
  transform-origin: 50% 100%

.run-end:not(.is-panel) .run-end__hero
  transform: scale(var(--hero-s))
.run-end.is-panel .run-end__hero
  transition: transform 0.55s cubic-bezier(0.22, 1, 0.36, 1)

.run-end__crown
  width: 100%
  filter: drop-shadow(0 0 18px rgba(255, 210, 58, 0.75)) drop-shadow(0 6px 6px rgba(0, 0, 0, 0.5))
  animation: re-crown 0.9s cubic-bezier(0.34, 1.56, 0.64, 1) both, re-bob 3.2s ease-in-out 0.9s infinite

// A painted hero is a square file with its subject centred. The crown keeps
// a 6:5 box, near the SVG's 5:4 (`cover` crops only the file's empty top).
.run-end__art
  aspect-ratio: 1
  object-fit: contain
  -webkit-user-drag: none
img.run-end__crown
  aspect-ratio: 1.2
  object-fit: cover
  // The painted crown sits low in its square (the 512 px repaint, kit 27: 19.5 % empty above, 2 % below): a centred
  // crop took the bottom off and cut the band flat (owner, 2026-12-17). Crop from the top only, and 6:5 rather than
  // 5:4, which clipped the repaint's taller centre spike.
  object-position: 50% 100%
.run-end__banner
  width: 90%
  filter: drop-shadow(0 6px 8px rgba(0, 0, 0, 0.6))
  transform-origin: 15% 8%
  animation: re-banner 1.2s cubic-bezier(0.25, 1.4, 0.5, 1) both

.run-end__cloth2
  transform-origin: 62px 13px
  animation: re-sway 3.4s ease-in-out 1.2s infinite

.run-end__title
  margin: 0
  font-size: clamp(1.7rem, 8.5vw, 2.8rem)
  font-weight: 900
  line-height: 1
  letter-spacing: 0.03em
  text-transform: uppercase
  text-align: center
  animation: re-title 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) 0.15s both

.run-end.is-crowned .run-end__title
  +rk-display-gold
  font-size: clamp(1.7rem, 8.5vw, 2.8rem)
  text-shadow: rk-outline(0.06em, var(--rk-ink)), 0 0.08em 0 var(--rk-gold-lip), 0 0 18px rgba(255, 200, 70, 0.65)

.run-end.is-defeat .run-end__title
  +rk-display
  font-size: clamp(1.7rem, 8.5vw, 2.8rem)
  color: #ffc2b8
  text-shadow: rk-outline(0.06em, var(--rk-ink)), 0 0.08em 0 var(--rk-threat-deep)

.run-end__pips
  display: flex
  gap: clamp(3px, 1.2vw, 6px)
  align-items: center

.run-end__pip
  position: relative
  width: clamp(14px, 4.4vw, 20px)
  height: clamp(14px, 4.4vw, 20px)
  transform: rotate(45deg) scale(0.8)
  border-radius: 3px
  // the HUD's painted pips (pip-off / pip-on), or the drawn diamonds
  border: 2px solid var(--rk-pip-off-clear, var(--rk-bronze-deep))
  background: var(--rk-pip-off-clear, var(--rk-night-0))
  transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1), background 0.2s ease, box-shadow 0.2s ease
  &::before
    content: ''
    position: absolute
    inset: -24%
    rotate: -45deg
    +rk-art-whole(pip-off)

  &.is-won
    transform: rotate(45deg) scale(1)
    border-color: var(--rk-pip-on-clear, var(--rk-gold-hi))
    background: var(--rk-pip-on-clear, linear-gradient(135deg, #fff6b0, #ffd75a 50%, #c07a08))
    box-shadow: 0 0 8px rgba(255, 210, 90, 0.8)
    &::before
      border-image-source: var(--rk-pip-on)

  &.is-crown
    width: clamp(18px, 5.5vw, 25px)
    height: clamp(18px, 5.5vw, 25px)

.run-end__sub
  font-size: clamp(0.8rem, 3.4vw, 1rem)
  +rk-body
  opacity: 0.92

.run-end__panel
  flex: 0 1 auto
  min-height: 0
  max-height: 100%
  width: 100%
  display: flex
  flex-direction: column
  +rk-window
  overflow: hidden
  transition: opacity 0.3s ease, transform 0.5s cubic-bezier(0.22, 1, 0.36, 1), visibility 0s

// Hidden but laid out during the moment (see placeMoment), so its arrival moves nothing else.
.run-end:not(.is-panel) .run-end__panel
  visibility: hidden
  opacity: 0
  transform: translateY(28px)
  transition: none

.run-end.is-defeat .run-end__panel
  filter: saturate(0.85)

.run-end__scroll
  flex: 1 1 auto
  min-height: 0
  overflow-y: auto
  padding: 0.8rem 0.9rem 0.9rem
  display: flex
  flex-direction: column
  gap: 0.75rem
  overscroll-behavior: contain
  // A soft fade on the last line hints that the panel scrolls when it must.
  -webkit-mask-image: linear-gradient(180deg, #000 calc(100% - 14px), transparent)
  mask-image: linear-gradient(180deg, #000 calc(100% - 14px), transparent)

// League block
.re-league
  display: flex
  align-items: center
  gap: 0.7rem

.re-league__emblem
  position: relative
  width: clamp(52px, 15vw, 68px)
  height: clamp(52px, 15vw, 68px)
  flex: 0 0 auto

.re-league.is-promoted .re-league__emblem
  animation: re-promote 0.9s cubic-bezier(0.34, 1.56, 0.64, 1)

.re-league__burst
  position: absolute
  inset: -50%
  border-radius: 50%
  background: radial-gradient(circle, color-mix(in srgb, var(--lg) 75%, white) 0%, transparent 62%)
  animation: re-burst 1.1s ease-out forwards
  pointer-events: none

.re-league__body
  flex: 1
  min-width: 0
  display: flex
  flex-direction: column
  gap: 0.2rem

.re-league__row
  display: flex
  align-items: center
  gap: 0.4rem

.re-league__name
  +rk-display(1.05rem)
  text-transform: uppercase
  color: color-mix(in srgb, var(--lg) 70%, #fff)

.re-league__promo
  font-size: 0.7rem
  padding: 0.12rem 0.5rem
  // it pops in mid count-up: it must not grow the row (it did by 2 px and nudged everything under it)
  line-height: 1.1
  margin-block: -0.3rem
  border-radius: 999px
  background: var(--rk-grad-gold)
  box-shadow: inset 0 0 0 1px var(--rk-bronze-deep), 0 0 0 1px var(--rk-ink)
  color: var(--rk-gold-lip)
  font-weight: 900
  text-shadow: none
  animation: re-title 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) both

// The painted amber ribbon (kit, the recap's close-call banner): tails kept whole, band stretched. A light
// plate, so dark ink letters with a pale lip (≥ 4.5:1); the drawn pill above stays only as the no-art fallback.
.re-league__promo.is-ribbon
  position: relative
  isolation: isolate
  // the art's tails (24 % of 768 px) are ~1.5 × its 124 px height: 2.3 em tails on a ~1.55 em tall ribbon keep
  // them unsquashed. Taller than the row, so the negative margin keeps the row's height (no shift on pop-in).
  font-size: 0.8rem
  line-height: 1.1
  padding: 0.4em 2.3em 0.44em
  margin-block: -0.5rem
  border-radius: 0
  background: none
  box-shadow: none
  color: #2e1602
  text-shadow: 0 1px 0 rgba(255, 236, 180, 0.6)
  white-space: nowrap
  &::before
    content: ''
    position: absolute
    inset: 0
    z-index: -1
    border-style: solid
    border-color: transparent
    border-image: var(--ribbon) 0 24% fill / 0 2.3em stretch
    filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.5))

.re-league__trophy
  width: 1.2rem
  height: 1.2rem
  color: #ffd23a
img.re-league__trophy
  object-fit: contain

.re-league__count
  +rk-display-gold(1.35rem)
  font-variant-numeric: tabular-nums

.re-league__delta
  +rk-display(0.85rem)
  color: var(--rk-moss)

  &.is-neg
    color: var(--rk-ember)

.re-league__bar
  height: 0.95rem
  +rk-bar-well
  display: flex
  align-items: center

.re-league__fill
  height: 0.38rem
  margin: 0 0.12rem
  // the painted liquid in the league's colour (the drawn bar read pale white)
  +rk-bar-fill-tint(var(--lg))

.re-league__next
  font-size: 0.7rem
  +rk-body
  opacity: 0.85

// War chest — royal violet, the persistent wallet (art-style §4), never the
// round-gold yellow.
.re-gold
  --gold-gap: 0.45rem
  display: flex
  flex-direction: column
  gap: var(--gold-gap)
  padding: 0.6rem 0.7rem
  +rk-panel(0.9rem)
  // the war chest's violet as a wash under the slate
  background: radial-gradient(120% 80% at 50% 0%, rgba(150, 90, 240, 0.32), transparent 70%), var(--rk-grad-panel)

.re-gold__head
  display: flex
  align-items: center
  justify-content: space-between
  gap: 0.5rem

.re-gold__label
  +rk-label
  font-size: 0.8rem
  text-transform: uppercase
  color: #e0c8ff

.re-gold__amount
  display: flex
  align-items: center
  justify-content: center
  gap: 0.4rem
  +rk-display(clamp(1.6rem, 7.5vw, 2.2rem))
  color: #f6ecff
  transition: opacity 0.3s ease, transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)

  // the claimed amount moves into the middle of the space the (now invisible) actions keep
  &.is-claimed
    color: #d8f5e4
    transform: translateY(calc((var(--act-h, 0px) + var(--gold-gap)) / 2))

.re-gold__check
  width: 0.8em
  height: 0.8em
  animation: re-title 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) both

.re-gold__coin
  width: 1.25em
  height: 1.25em

.re-gold__x2
  font-size: 0.6em
  padding: 0.05em 0.4em
  border-radius: 0.4em
  background: var(--rk-grad-moss)
  box-shadow: inset 0 0 0 1px var(--rk-bronze), 0 0 0 1px var(--rk-ink)
  transform: rotate(-8deg)

.re-gold__x2glyph
  font-size: 1.1em
  line-height: 1
  color: #fff6d6

.re-gold__actions
  display: flex
  gap: 0.5rem
  justify-content: center
  flex-wrap: wrap

  &.is-claimed
    visibility: hidden

// Buttons
.re-btn
  position: relative
  display: inline-flex
  align-items: center
  justify-content: center
  gap: 0.35rem
  min-height: 44px
  padding: 0.45rem 1.1rem 0.55rem
  cursor: pointer
  -webkit-tap-highlight-color: transparent
  touch-action: manipulation
  +rk-candy(0.9rem)
  +rk-display
  +rk-press
  +rk-focus

  &:disabled
    opacity: 0.5

  span
    text-transform: uppercase

.re-btn--claim
  min-width: 7rem
  border-image: var(--rk-btn-primary) 26% 19% fill / 0.55em 1.1em stretch
  background: var(--rk-btn-primary-clear, var(--rk-grad-gold))
  box-shadow: var(--rk-btn-primary-clear, inset 0 0 0 0.12em #c2700e, inset 0 -0.2em 0 #c2700e, 0 0.16em 0 var(--rk-ink), 0 0.3em 0 rgba(3, 6, 12, 0.3))
  color: #fff8e0
  text-shadow: rk-outline(0.08em, #6a2e04), 0 0.1em 0 #4a1e02

.re-btn--buy
  flex: 0 0 auto
  padding: 0.3rem 0.7rem 0.4rem
  // Paid from the war chest: its violet gem, set in bronze.
  --rk-fill: var(--rk-grad-violet)
  --rk-lip: #5a2eaa
  box-shadow: inset 0 0 0 0.1em var(--rk-bronze), inset 0 -0.2em 0 #5a2eaa, 0 0.16em 0 var(--rk-ink), 0 0.3em 0 rgba(3, 6, 12, 0.3)

.re-btn__coin
  width: 1.3rem
  height: 1.3rem

.re-btn--next
  width: 100%
  font-size: 1.15rem
  padding: 0.65rem 1rem 0.75rem
  // the big "next" — the painted amber slab, the one action of the screen
  border-image: var(--rk-btn-primary) 26% 19% fill / 0.7em 1.4em stretch
  background: var(--rk-btn-primary-clear, var(--rk-grad-gold))
  box-shadow: var(--rk-btn-primary-clear, inset 0 0 0 0.12em #c2700e, inset 0 -0.2em 0 #c2700e, 0 0.16em 0 var(--rk-ink), 0 0.3em 0 rgba(3, 6, 12, 0.3))
  color: #fff8e0
  text-shadow: rk-outline(0.08em, #6a2e04), 0 0.1em 0 #4a1e02
  animation: re-next 1.6s ease-in-out infinite
  animation-play-state: var(--rk-idle)

  svg
    width: 1.1rem
    height: 1.1rem

// Unlock cards
.re-cards
  display: grid
  grid-template-columns: repeat(auto-fill, minmax(5.4rem, 1fr))
  gap: 0.5rem
  perspective: 600px

.re-card
  display: flex
  flex-direction: column
  align-items: center
  gap: 0.2rem
  padding: 0.5rem 0.35rem 0.55rem
  min-width: 0
  // the title and name size from the CARD's width (cqi), so "FREIGESCHALTET"
  // fits a 4.6 rem landscape card and a wide tablet one alike
  container-type: inline-size
  +rk-tile(0.8rem)
  background: radial-gradient(circle at 50% 30%, color-mix(in srgb, var(--cc) 34%, transparent), transparent 72%), var(--rk-reward-tile-clear, var(--rk-grad-stone))
  opacity: 0
  transform: rotateY(90deg) scale(0.8)
  transition: transform 0.55s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.2s ease

  &.is-shown
    opacity: 1
    transform: rotateY(0) scale(1)

.re-card__art
  width: 2.8rem
  height: 2.8rem
  color: var(--cc)
  display: flex
  align-items: center
  justify-content: center

  img, svg
    width: 100%
    height: 100%
    object-fit: contain

.re-card__title
  +rk-label
  // after the mixin, which sets its own size: ~14 capitals across the card
  font-size: clamp(7px, 10.5cqi, 0.72rem)
  letter-spacing: 0.02em
  max-width: 100%
  white-space: nowrap
  text-transform: uppercase
  color: color-mix(in srgb, var(--cc) 65%, #fff)
  text-align: center

.re-card__label
  +rk-display(clamp(8px, 12.5cqi, 0.8rem))
  max-width: 100%
  overflow-wrap: anywhere
  text-align: center
  line-height: 1.1

// The next unlock on its way (a run that unlocked nothing)
.re-teaser
  display: flex
  align-items: center
  gap: 0.55rem
  padding: 0.4rem 0.6rem
  +rk-row
.re-teaser__art
  flex: none
  width: 2.3rem
  height: 2.3rem
  img
    width: 100%
    height: 100%
    object-fit: contain
.re-teaser__body
  flex: 1
  min-width: 0
  display: flex
  flex-direction: column
  gap: 0.25rem
.re-teaser__name
  +rk-display(0.8rem)
  overflow: hidden
  text-overflow: ellipsis
  white-space: nowrap
.re-teaser__bar
  height: 0.45rem
  border-radius: 0.3rem
  background: rgba(0, 0, 0, 0.45)
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12)
  overflow: hidden
.re-teaser__fill
  height: 100%
  border-radius: inherit
  background: linear-gradient(90deg, color-mix(in srgb, var(--cc) 70%, #000), var(--cc))

// The 6th line slot, opened by the first crown
.re-slot
  display: flex
  align-items: center
  gap: 0.6rem
  padding: 0.45rem 0.6rem
  +rk-row
  animation: re-slot-in 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) both
.re-slot__art
  position: relative
  flex: none
  width: 2.8rem
  height: 2.2rem
  display: flex
  align-items: center
  justify-content: center
  img
    width: 100%
    height: auto
    object-fit: contain
.re-slot__plus
  position: absolute
  inset: auto 0 0.1rem 0
  text-align: center
  +rk-display(0.85rem)
  color: #ffe9a8
.re-slot__body
  flex: 1
  min-width: 0
  display: flex
  flex-direction: column
  gap: 0.1rem
.re-slot__title
  +rk-display(0.85rem)
  color: #ffd68a
.re-slot__text
  +rk-label
  font-size: 0.7rem
  color: #f4ead2
  text-transform: none
@keyframes re-slot-in
  from
    opacity: 0
    transform: scale(0.85)

// Fusions to find: fusion on top, its two T1 parents (element medals) under it
.re-fusions
  display: flex
  flex-direction: column
  gap: 0.35rem
  padding: 0.45rem 0.5rem 0.5rem
  +rk-row
.re-fusions__title
  +rk-display(0.8rem)
  color: #ffd68a
.re-fusions__hint
  +rk-label
  font-size: 0.66rem
  color: #f4ead2
  text-transform: none
.re-fusions__row
  display: grid
  grid-template-columns: repeat(6, minmax(0, 1fr))
  gap: 0.3rem
.re-fusion
  display: flex
  flex-direction: column
  align-items: center
  min-width: 0
  padding: 0.25rem 0.1rem 0.3rem
  border-radius: 0.6rem
  background: radial-gradient(circle at 50% 28%, color-mix(in srgb, var(--cc) 30%, transparent), transparent 70%)
  &.is-found
    opacity: 0.55
.re-fusion__top
  position: relative
  width: min(3rem, 100%)
  aspect-ratio: 1
.re-fusion__tick
  position: absolute
  right: -0.15rem
  top: -0.15rem
  width: 0.95rem
  height: 0.95rem
.re-fusion__eq
  font-weight: 900
  line-height: 1
  font-size: 0.7rem
  color: #f4ead2
  opacity: 0.8
.re-fusion__parents
  display: flex
  align-items: flex-start
  justify-content: center
  width: 100%
.re-fusion__arrow
  width: 0.9rem
  height: auto
  margin: 0.05rem 0
  rotate: 90deg
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.6))
.re-fusion__plus--art
  width: 0.6rem
  height: auto
  flex: none
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.6))
.re-fusion__plus
  align-self: center
  font-size: 0.7rem
  color: #ffe9a8
  margin: 0 -0.05rem
.re-fusion__parent
  position: relative
  display: flex
  flex-direction: column
  align-items: center
  width: 48%
  > :first-child
    width: 100%
    aspect-ratio: 1
.re-fusion__medal
  width: 62%
  height: auto
  margin-top: -0.2rem
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.6))

// Early unlock offers
.re-offers
  display: flex
  flex-direction: column
  gap: 0.4rem

.re-offer
  display: flex
  align-items: center
  gap: 0.55rem
  padding: 0.4rem 0.5rem
  +rk-row
  opacity: 0.9

  &.is-bought
    opacity: 1
    filter: drop-shadow(0 0 0.35rem color-mix(in srgb, var(--cc) 60%, transparent))

.re-offer__art
  width: 2.3rem
  height: 2.3rem
  flex: 0 0 auto
  color: var(--cc)

  img, svg
    width: 100%
    height: 100%
    object-fit: contain

.re-offer__text
  flex: 1
  +rk-display(0.8rem)
  line-height: 1.15

.re-rank
  display: flex
  justify-content: center

  :deep(.rank-badge)
    font-size: 14px

.run-end__cta
  flex: 0 0 auto
  padding: 0 0.9rem 0.8rem

  &:empty
    display: none

// ── Landscape phones: moment left, panel right ──
@media (orientation: landscape) and (max-height: 560px)
  .run-end__layout
    flex-direction: row
    align-items: stretch
    max-width: 60rem
    gap: 3vw
    padding: 2.5vh 3vw

  .run-end__moment
    flex: 0 0 40%
    justify-content: center

  .run-end__hero
    --hero-s: 1.25
    width: clamp(70px, 16vh + 4vw, 120px)

  .run-end__title
    font-size: clamp(1.4rem, 4.6vw, 2.4rem)

  .run-end__panel
    flex: 1 1 0
    align-self: center
    max-height: 100%

  .run-end__scroll
    display: grid
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)
    align-items: start
    gap: 0.55rem
    padding: 0.6rem 0.7rem 0.8rem

  // The league and the war chest each take the full row: side by side at half a phone's landscape panel (~130 px)
  // the chest's wallet chip and its "2× Gold" price ran out of the panel, and Claim slid under "Next run"
  // (owner, 2026-12-17). The league keeps its compact emblem-beside-text row.
  .re-cards, .re-offers, .re-rank, .re-teaser, .re-league, .re-gold
    grid-column: 1 / -1

  .re-league__emblem
    width: 40px
    height: 40px

  .re-gold
    --gold-gap: 0.3rem
    padding: 0.4rem 0.55rem

  .re-gold__amount
    font-size: 1.35rem

  // "2× Gold" and "Claim" on ONE row, so Claim never wraps under the sticky "Next run" on a short screen
  .re-gold__actions
    flex-wrap: nowrap
    gap: 0.35rem
    :deep(.reward-btn)
      font-size: 0.78rem
  .re-gold__actions .re-btn--claim
    min-height: 38px
    padding: 0.3rem 0.75rem 0.4rem
    font-size: 0.85rem

  // flat tiles (art beside the text): every card stays above "Next run"
  .re-cards
    grid-template-columns: repeat(auto-fill, minmax(7.2rem, 1fr))
    gap: 0.4rem

  .re-card
    display: grid
    grid-template-columns: auto minmax(0, 1fr)
    grid-template-rows: auto auto
    align-items: center
    column-gap: 0.35rem
    row-gap: 0
    padding: 0.3rem 0.45rem

  .re-card__art
    grid-row: 1 / 3
    width: 1.9rem
    height: 1.9rem

  .re-card__title, .re-card__label
    text-align: left
    justify-self: start

  // long names ("Wiederbelebungswacht") hyphenate at a syllable where the browser
  // has a dictionary (Android / macOS Chrome), else wrap anywhere rather than overflow
  .re-card__label
    font-size: clamp(8px, 9cqi, 0.72rem)
    overflow-wrap: anywhere
    hyphens: auto

  .run-end__cta
    padding: 0 0.7rem 0.6rem

  .re-btn--next
    font-size: 1rem
    padding: 0.45rem 1rem

// ── Transitions ──
.re-fade-enter-active
  transition: opacity 0.35s ease
.re-fade-leave-active
  transition: opacity 0.25s ease
.re-fade-enter-from, .re-fade-leave-to
  opacity: 0

// ── Keyframes ──
@keyframes re-spin
  to
    transform: rotate(360deg)

@keyframes re-confetti
  0%
    opacity: 0
    transform: translate3d(0, 0, 0) rotate(var(--r))
  8%
    opacity: 1
  100%
    opacity: 0.9
    transform: translate3d(3vw, 108vh, 0) rotate(calc(var(--r) + 540deg))

@keyframes re-ember
  0%
    opacity: 0
    transform: translate3d(0, 0, 0) scale(1)
  15%
    opacity: 0.9
  100%
    opacity: 0
    transform: translate3d(2vw, -70vh, 0) scale(0.4)

@keyframes re-crown
  0%
    transform: translateY(-40%) scale(0.2) rotate(-20deg)
    opacity: 0
  60%
    transform: translateY(4%) scale(1.15) rotate(4deg)
    opacity: 1
  100%
    transform: translateY(0) scale(1) rotate(0)

@keyframes re-bob
  0%, 100%
    transform: translateY(0)
  50%
    transform: translateY(-4%)

@keyframes re-banner
  0%
    transform: rotate(-30deg) translateY(-30%)
    opacity: 0
  60%
    transform: rotate(10deg)
    opacity: 1
  100%
    transform: rotate(4deg)

@keyframes re-sway
  0%, 100%
    transform: rotate(0deg)
  50%
    transform: rotate(5deg)

@keyframes re-title
  0%
    transform: scale(0.4)
    opacity: 0
  100%
    transform: scale(1)
    opacity: 1

@keyframes re-promote
  0%
    transform: scale(1)
  35%
    transform: scale(1.35) rotate(-6deg)
  70%
    transform: scale(0.95) rotate(3deg)
  100%
    transform: scale(1)

@keyframes re-burst
  0%
    opacity: 1
    transform: scale(0.3)
  100%
    opacity: 0
    transform: scale(1.7)

@keyframes re-next
  0%, 100%
    box-shadow: 0 5px 0 #0d1f55, 0 0 12px rgba(80, 170, 255, 0.35)
  50%
    box-shadow: 0 5px 0 #0d1f55, 0 0 24px rgba(80, 170, 255, 0.8)

@media (prefers-reduced-motion: reduce)
  .run-end__rays, .run-end__confetti i, .run-end__embers i, .run-end__crown, .run-end__cloth2, .re-btn--next
    animation: none !important
  .run-end__moment, .run-end__hero, .run-end__panel, .re-gold__amount
    transition: none !important
.re-btn__play
  width: 1.1em
  height: 1.1em
  object-fit: contain
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.6))
</style>
