<script setup lang="ts">
/**
 * The round recap (GDD §2 / §8) — shown in phase 'recap', over the shop, so the
 * next shop is "already open" underneath when it closes.
 *
 *   1. the outcome MOMENT — a crown slams down in a burst of gold rays (win), a
 *      heart cracks (loss; it cracks and HEALS when the loss was forgiven, and
 *      stays whole behind a shield on a boss round), crossed blades (draw);
 *   2. who it was — source glyph (player ghost / bot / boss), name, trophies;
 *   3. hearts and wins, counting to their new values;
 *   4. the MVP's portrait and damage, and a WORDLESS "why" row built from
 *      `lastResult`: the side that decided it — its trait chips, shield
 *      absorbed and healing (icon + number), and its relics;
 *   5. on a boss win, the relic reward flips in;
 *   6. `SecondChanceOffer` (meta, self-gated to 0 hearts), and one big
 *      Continue → `closeRecap()`.
 * After a reload `lastResult` is gone (in-memory only): 4 simply shows less.
 *
 * The first run's first two wins are BRIEF (onboarding report §3: the recap is
 * a full stop between the player and the next shop): only the moment, hearts +
 * wins and Continue, and a tap anywhere on it continues once the crown is down.
 *
 * Every icon here draws its painting once it lands (the `legion-hud-icons` and
 * `legion-result-emblems` sets, the shield bubble from the status sprites) and
 * keeps its SVG until then; the heart's crack stays drawn over the painting.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import useLegionRun from '@/use/useLegionRun'
import useLegionText from '@/use/useLegionText'
import useSounds from '@/use/useSound'
import UnitToken from '@/components/legion/UnitToken.vue'
import RelicIcon from '@/components/legion/RelicIcon.vue'
import FamilyGlyph from '@/components/legion/FamilyGlyph.vue'
import SecondChanceOffer from '@/components/legion/meta/SecondChanceOffer.vue'
import ArenaUnit from '@/components/legion/arena/ArenaUnit.vue'
import FProgressBar from '@/components/atoms/FProgressBar.vue'
import { previewOpponent } from '@/game/legion/opponents'
import { isRunOver } from '@/game/legion/run'
import { isAnyModalOpen } from '@/use/useModalState'
import { activeReveal } from '@/use/useTierReveal'
import { isGamePaused } from '@/use/useGamePause'
import { featureFresh, featureVisible } from '@/use/useFeatureReveal'
import { emitLegionEvent } from '@/game/legion/events'
import { FAMILIES, familyOfTier, portraitTier } from '@/game/legion/families'
import { WINS_TO_CROWN, isBossRound } from '@/game/legion/constants'
import { emitConfetti, emitSparkle } from '@/use/usePrismParticles'
import { elRect, centerOf, reducedMotion } from '@/use/useLegionFx'
import { haptic } from '@/use/useHaptics'
import { prependBaseUrl } from '@/utils/function'
import { artSrc, shippedSrc } from '@/use/useArtOverrides'
import { runeIconSrc } from '@/use/useRuneKit'
import type { BattleUnitSpec, FamilyId, RelicId, Side, UnitLook } from '@/game/legion/types'
// The painted family medallions (kit sheet 9) the trait chips wear: the "why"
// row shows the same medal, not a drawn disc in a white ring.
const medalFor = (f: FamilyId): string | null => shippedSrc(`images/legion/ui/families/${f}.webp`)

const legion = useLegionRun()
const { t, opponentName } = useLegionText()
const { playSound } = useSounds()

const record = computed(() => legion.lastRound.value)
const result = computed(() => legion.lastResult.value)
const outcome = computed(() => record.value?.outcome ?? 'draw')
const boss = computed(() => !!record.value?.bossRound)
/** The first run's opening wins: the short version (see the header). */
const brief = computed(() => legion.run.value.runIndex === 1 && outcome.value === 'win' && (record.value?.round ?? 99) <= 2)
/** A tap on a brief recap continues — once the crown has landed. */
const BRIEF_TAP_MS = 700
let mountedAt = 0
const onBriefTap = (): void => {
  if (!(brief.value || autoAdvance.value) || performance.now() - mountedAt < BRIEF_TAP_MS) return
  onContinue()
}

// ─── Idea 6 (0.6.1 analysis, owner 2026-12-21, an "unsure" experiment) ──────
// A round-1–4 victory is a cliff-hanger: the next opponent stands under the crown, and the
// Continue button fills for AUTO_CONTINUE_MS and goes on by itself (a tap skips it). Boss
// rounds, losses, a boss relic, the run's end and the first relic reveal still wait for a tap.
const AUTO_CONTINUE_MS = 5000
const AUTO_START_MS = 600
const AUTO_UNTIL_ROUND = 4
const runOver = computed(() => isRunOver(legion.run.value))
const autoAdvance = computed(() =>
  outcome.value === 'win' && !boss.value && !relicReward.value && !runOver.value && (record.value?.round ?? 99) <= AUTO_UNTIL_ROUND)
/** The next round's opponent (the untuned side), for the cliff-hanger strip. */
const nextUp = computed(() => {
  if (!autoAdvance.value) return null
  const run = legion.run.value
  const round = run.round + 1
  try {
    const p = previewOpponent({ ...run, phase: 'shop', round }, legion.profile.value)
    const units = (p.units ?? []).flatMap((u, i) => (u ? [{ u, key: `${i}-${u.kind}` }] : []))
    return { round, boss: isBossRound(round), units, unknown: !p.units }
  } catch {
    return null
  }
})
const lookOf = (u: BattleUnitSpec): UnitLook =>
  u.kind === 'fighter' ? { kind: 'fighter', tier: portraitTier(u.family, u.rank), corrupted: !!u.corrupted }
    : u.kind === 'walker' ? { kind: 'walker', walker: u.walker } : { kind: 'boss', boss: u.boss }
const plankArt = shippedSrc('images/legion/ui/snap/sign-plank.webp')
const bossBadgeArt = shippedSrc('images/legion/ui/snap/turn-badge-npc.webp')
const bossMarkerArt = shippedSrc('images/legion/ui/snap/boss-marker.webp')
const fill = ref(0)
let fillRaf = 0
let fillLast = 0
/** Hold the fill while something else owns the moment: a modal, a discovery, a pause, the first relic's reveal. */
const held = (): boolean => isAnyModalOpen.value || !!activeReveal.value || isGamePaused.value || (featureVisible('relics') && featureFresh('relics'))
const stepFill = (now: number): void => {
  const dt = fillLast ? Math.min(100, now - fillLast) : 0
  fillLast = now
  if (closing.value) return
  if (!held()) fill.value = Math.min(1, fill.value + dt / AUTO_CONTINUE_MS)
  if (fill.value >= 1) {
    emitLegionEvent({ type: 'recapAuto', round: record.value?.round ?? 0, how: 'auto' })
    onContinue()
    return
  }
  fillRaf = requestAnimationFrame(stepFill)
}
const forgiven = computed(() => outcome.value === 'loss' && !record.value?.lifeLost && !boss.value)

const trophySrc = prependBaseUrl('images/icons/trophy_128x128.webp')

/** The paintings standing in for this card's SVG icons (null → the SVG). */
// The painted gold play glyph (kit sheet 12).
const playArt = runeIconSrc('play')
// The painted heart states (kit sheet 6): a heart broken in two, and a heart
// in front of a shield — they replace the drawn crack line and the shield
// overlay, which read as foreign next to the painted heart.
const heartBrokenArt = runeIconSrc('heart-broken')
const heartShieldArt = runeIconSrc('heart-shield')
// ui-todo (kit 25, 2026-12-20): the close-fight pill is the painted amber
// ribbon, tinted red on a loss; the CSS capsule stays while the file is absent.
const closeRibbon = shippedSrc('images/legion/ui/ribbon-amber.webp')
// Absolute: a relative url() in a custom property resolves against the built CSS file's folder.
const closeRibbonStyle = closeRibbon ? { '--ribbon': `url("${new URL(closeRibbon, document.baseURI).href}")` } : undefined
const art = computed(() => ({
  crown: artSrc('icon-crown'),
  heart: artSrc('icon-heart'),
  swords: artSrc('icon-crossed-swords'),
  skull: artSrc('icon-skull'),
  star: artSrc('icon-star'),
  sword: artSrc('icon-sword'),
  shield: artSrc('icon-shield'),
  heal: artSrc('icon-heal'),
  bubble: artSrc('status-shield'),
  // ui-todo UI-08 (kit17): the painted opponent marks (a live player's ghost, a bot)
  live: runeIconSrc('opp-live'),
  bot: runeIconSrc('opp-bot')
}))

// ── Hearts / wins, counted from where they were ──
const livesNow = computed(() => legion.lives.value)
const winsNow = computed(() => legion.wins.value)
const livesBefore = computed(() => livesNow.value + (record.value?.lifeLost ? 1 : 0))
const winsBefore = computed(() => Math.max(0, winsNow.value - (outcome.value === 'win' ? 1 : 0)))
const shownLives = ref(livesBefore.value)
const shownWins = ref(winsBefore.value)
const tickLives = ref(false)
const tickWins = ref(false)

// ── MVP ──
const mvp = computed(() => {
  const m = result.value?.mvp.player
  if (!m || m.look.kind !== 'fighter') return null
  const fr = familyOfTier(m.look.tier)
  if (!fr) return null
  return { family: fr.family, rank: fr.rank, damage: Math.round(m.damage) }
})
const shownDmg = ref(0)

// ── Why: the side that decided it ──
interface WhyItem { kind: 'trait' | 'shield' | 'heal' | 'relic'; key: string; family?: FamilyId; level?: 2 | 4 | 5; value?: number; relic?: RelicId }
const whySide = computed<Side>(() => (outcome.value === 'win' ? 'player' : 'enemy'))
const why = computed<WhyItem[]>(() => {
  const r = result.value
  const side = whySide.value
  const out: WhyItem[] = []
  if (r) {
    for (const tr of r.traits[side] ?? []) out.push({ kind: 'trait', key: `t-${tr.family}`, family: tr.family, level: tr.level })
    const sh = Math.round(r.shieldAbsorbed[side] ?? 0)
    if (sh > 0) out.push({ kind: 'shield', key: 'shield', value: sh })
    const he = Math.round(r.healed[side] ?? 0)
    if (he > 0) out.push({ kind: 'heal', key: 'heal', value: he })
  }
  const relics = side === 'enemy' ? (legion.run.value.opponent?.side.relics ?? []) : legion.relics.value
  for (const id of relics) if (id !== 'soulPact') out.push({ kind: 'relic', key: `r-${id}`, relic: id })
  return out.slice(0, 6)
})

const oppName = computed(() => opponentName(record.value?.opponent))
const oppSource = computed(() => record.value?.opponent.source ?? 'bot')
// the kit 17 rival medallions (stone golem = computer, knight helm = a real
// player's ghost) carry their own bronze ring: shown, they replace the socket
const oppMedal = computed(() => oppSource.value === 'ghost' ? !!art.value.live : oppSource.value !== 'boss' && !!art.value.bot)
const relicReward = computed(() => record.value?.relicReward ?? null)

const titleKey = computed(() => {
  if (outcome.value === 'win') return boss.value ? 'legion.recap.bossWin' : 'legion.recap.win'
  if (outcome.value === 'loss') return 'legion.recap.loss'
  return 'legion.recap.draw'
})

/** A fight decided by a hair (roadmap #19, the director keeps them coming): won with ≤ 20 % of the line's HP, or
 *  lost with the enemy at ≤ 25 % — said under the title, so a near miss reads as one and not as a plain defeat. */
const CLOSE_WIN_HP = 0.2
const CLOSE_LOSS_HP = 0.25
const closeKey = computed<string | null>(() => {
  const r = result.value
  if (!r || brief.value) return null
  if (outcome.value === 'win' && r.hpFrac.player > 0 && r.hpFrac.player <= CLOSE_WIN_HP) return 'legion.recap.closeWin'
  if (outcome.value === 'loss' && r.hpFrac.enemy > 0 && r.hpFrac.enemy <= CLOSE_LOSS_HP) return 'legion.recap.closeLoss'
  return null
})

const fmt = (n: number): string => (n >= 10000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : String(n))

// ── The moment ──
const heroEl = ref<HTMLElement | null>(null)
const rootEl = ref<HTMLElement | null>(null)
const timers: number[] = []
const later = (ms: number, fn: () => void): void => { timers.push(window.setTimeout(fn, reducedMotion() ? Math.min(ms, 60) : ms)) }
let raf = 0

const countTo = (target: number, set: (v: number) => void, ms: number): void => {
  const t0 = performance.now()
  const step = (now: number): void => {
    const k = Math.min(1, (now - t0) / ms)
    set(Math.round(target * (1 - Math.pow(1 - k, 3))))
    if (k < 1) raf = requestAnimationFrame(step)
  }
  raf = requestAnimationFrame(step)
}

onMounted(async () => {
  mountedAt = performance.now()
  await nextTick()
  const r = elRect(heroEl.value)
  const c = r ? centerOf(r) : null
  if (outcome.value === 'win') {
    // Light: the arena's victory fanfare is still ringing out (~1.3 s ago).
    playSound('recap-win', boss.value ? 0.045 : 0.04)
    haptic('merge')
    later(220, () => {
      if (!c || reducedMotion()) return
      emitConfetti(c.x, c.y, boss.value ? 40 : 26, 1.35)
      emitSparkle(c.x, c.y, '#ffd23a', 14)
    })
  } else if (outcome.value === 'loss') {
    playSound('recap-loss', 0.035)
    if (forgiven.value) later(1100, () => { if (c) emitSparkle(c.x, c.y, '#7dffb0', 12) })
  } else {
    playSound('recap-draw', 0.035)
  }
  later(650, () => {
    if (shownLives.value !== livesNow.value) { shownLives.value = livesNow.value; tickLives.value = true }
    if (shownWins.value !== winsNow.value) { shownWins.value = winsNow.value; tickWins.value = true }
  })
  if (mvp.value) later(500, () => countTo(mvp.value!.damage, (v) => { shownDmg.value = v }, 700))
  if (relicReward.value) later(900, () => {
    playSound('chest-open', 0.05)
    const rr = elRect(rootEl.value?.querySelector('.recap-reward__icon'))
    if (rr) { const cc = centerOf(rr); emitSparkle(cc.x, cc.y, '#ffd23a', 16) }
  })
  if (autoAdvance.value) later(AUTO_START_MS, () => { fillLast = 0; fillRaf = requestAnimationFrame(stepFill) })
})
onBeforeUnmount(() => { timers.forEach((id) => window.clearTimeout(id)); cancelAnimationFrame(raf); cancelAnimationFrame(fillRaf) })

const closing = ref(false)
const onContinue = (): void => {
  if (closing.value) return
  if (autoAdvance.value && fill.value < 1) emitLegionEvent({ type: 'recapAuto', round: record.value?.round ?? 0, how: 'tap' })
  closing.value = true
  cancelAnimationFrame(fillRaf)
  playSound('reward-continue', 0.04)
  haptic('tick')
  legion.closeRecap()
}
</script>

<template lang="pug">
  div.recap(ref="rootEl" :class="['recap--' + outcome, { 'recap--boss': boss, 'recap--forgiven': forgiven, 'recap--brief': brief }]" @click="onBriefTap")
    //- the shell holds the fill and the frame and never scrolls; the card inside scrolls
    div.recap-shell
      div.recap-card
        //- ── 1. The moment ──
        div.recap-hero(ref="heroEl")
          div.hero-rays(v-if="outcome === 'win'")
          //- Crown (win)
          img.hero-icon.hero-crown.hero-art(v-if="outcome === 'win' && art.crown" :src="art.crown" alt="" draggable="false")
          svg.hero-icon.hero-crown(v-else-if="outcome === 'win'" viewBox="0 0 48 36" aria-hidden="true")
            path(d="M4 32 L6.5 10 L16.5 20 L24 5 L31.5 20 L41.5 10 L44 32 Z" fill="#ffd23a" stroke="#6a3a00" stroke-width="2.6" stroke-linejoin="round")
            path(d="M6 32 H42" stroke="#6a3a00" stroke-width="2.6")
            circle(cx="24" cy="5" r="3" fill="#fff4b0" stroke="#6a3a00" stroke-width="2")
            circle(cx="6.5" cy="10" r="2.4" fill="#ff5a78" stroke="#6a3a00" stroke-width="1.8")
            circle(cx="41.5" cy="10" r="2.4" fill="#5ab8ff" stroke="#6a3a00" stroke-width="1.8")
            path(d="M12 27 H36" stroke="rgba(255,255,255,0.7)" stroke-width="2" stroke-linecap="round")
          //- Heart (loss): cracks; heals when forgiven; shielded on a boss round.
          div.hero-heart(v-else-if="outcome === 'loss' && boss && heartShieldArt")
            img.hero-icon.hero-art.hero-shielded(:src="heartShieldArt" alt="" draggable="false")
          //- Broken in two; when the loss was forgiven the whole heart fades back in over it.
          div.hero-heart(v-else-if="outcome === 'loss' && heartBrokenArt")
            img.hero-icon.hero-art.hero-broken(:src="heartBrokenArt" alt="" draggable="false")
            img.hero-icon.hero-art.hero-mended(v-if="forgiven && art.heart" :src="art.heart" alt="" draggable="false")
          div.hero-heart(v-else-if="outcome === 'loss'")
            img.hero-icon.hero-art(v-if="art.heart" :src="art.heart" alt="" draggable="false")
            svg.hero-icon(:class="{ 'hero-heart__over': art.heart }" viewBox="0 0 24 24" aria-hidden="true")
              path.hh-fill(v-if="!art.heart" d="M12 21 C12 21 3 14.6 3 8.6 C3 5.6 5.3 3.5 8 3.5 C9.8 3.5 11.2 4.5 12 5.9 C12.8 4.5 14.2 3.5 16 3.5 C18.7 3.5 21 5.6 21 8.6 C21 14.6 12 21 12 21 Z")
              path.hh-crack(v-if="!boss" d="M12 6 L10.6 9.6 L13 11.6 L10.8 14.4 L12.4 16.8 L12 20.5" fill="none")
            img.hero-shield.hero-art(v-if="boss && art.bubble" :src="art.bubble" alt="" draggable="false")
            svg.hero-shield(v-else-if="boss" viewBox="0 0 24 24" aria-hidden="true")
              path(d="M12 2.5 L20 5.5 V11.5 C20 16.5 16.5 20 12 21.5 C7.5 20 4 16.5 4 11.5 V5.5 Z" fill="rgba(120,200,255,0.35)" stroke="#bfe8ff" stroke-width="1.8" stroke-linejoin="round")
          //- Draw: crossed blades.
          img.hero-icon.hero-draw.hero-art(v-else-if="art.swords" :src="art.swords" alt="" draggable="false")
          svg.hero-icon.hero-draw(v-else viewBox="0 0 32 32" aria-hidden="true")
            g(stroke="#0f1a30" stroke-width="2.2" stroke-linejoin="round")
              path(d="M5 5 L18 18 L20.5 15.5 L8 3 L4 3 Z" fill="#cfd8ff")
              path(d="M27 5 L14 18 L11.5 15.5 L24 3 L28 3 Z" fill="#cfd8ff")
              path(d="M18.5 22.5 L22.5 26.5 L25.5 23.5 L21.5 19.5 Z" fill="#9aa6c8")
              path(d="M13.5 22.5 L9.5 26.5 L6.5 23.5 L10.5 19.5 Z" fill="#9aa6c8")
          div.hero-title.game-text {{ t(titleKey) }}
          div.hero-close.game-text(v-if="closeKey" :class="{ 'is-ribbon': !!closeRibbon }" :style="closeRibbonStyle") {{ t(closeKey) }}

        //- ── 2. Who ──
        div.recap-opp(v-if="record && !brief")
          span.opp-source(:class="['opp-source--' + oppSource, { 'opp-source--medal': oppMedal }]" aria-hidden="true")
            img(v-if="oppSource === 'ghost' && art.live" :src="art.live" alt="" draggable="false")
            svg(v-else-if="oppSource === 'ghost'" viewBox="0 0 24 24")
              circle(cx="12" cy="8" r="4.2" fill="currentColor")
              path(d="M4 21 C4 16 7.6 13.5 12 13.5 C16.4 13.5 20 16 20 21 Z" fill="currentColor")
            img(v-else-if="oppSource === 'boss' && art.skull" :src="art.skull" alt="" draggable="false")
            svg(v-else-if="oppSource === 'boss'" viewBox="0 0 24 24")
              path(d="M12 3 C7 3 4 6.5 4 10.5 C4 13 5.3 14.7 7 15.4 V19 H17 V15.4 C18.7 14.7 20 13 20 10.5 C20 6.5 17 3 12 3 Z" fill="currentColor")
              circle(cx="9" cy="11" r="2" fill="#1a0610")
              circle(cx="15" cy="11" r="2" fill="#1a0610")
            img(v-else-if="oppSource !== 'boss' && art.bot" :src="art.bot" alt="" draggable="false")
            svg(v-else viewBox="0 0 24 24")
              rect(x="5" y="7" width="14" height="11" rx="3" fill="currentColor")
              circle(cx="9.5" cy="12.5" r="1.7" fill="#0f1a30")
              circle(cx="14.5" cy="12.5" r="1.7" fill="#0f1a30")
              path(d="M12 7 V4 M10 3.5 H14" stroke="currentColor" stroke-width="2" stroke-linecap="round")
          span.opp-name.game-text {{ oppName }}
          span.opp-trophies
            img(:src="trophySrc" alt="" draggable="false")
            span.game-text {{ record.opponent.trophies }}

        //- ── 3. Hearts & wins ──
        div.recap-stats
          div.stat.stat--hearts(:class="{ 'is-tick': tickLives, 'is-down': record?.lifeLost }" role="img" :aria-label="t('legion.aria.hearts', { n: livesNow, max: legion.run.value.maxLives })")
            img.stat__icon(v-if="art.heart" :src="art.heart" alt="" draggable="false")
            svg.stat__icon(v-else viewBox="0 0 24 24" aria-hidden="true")
              path(d="M12 21 C12 21 3 14.6 3 8.6 C3 5.6 5.3 3.5 8 3.5 C9.8 3.5 11.2 4.5 12 5.9 C12.8 4.5 14.2 3.5 16 3.5 C18.7 3.5 21 5.6 21 8.6 C21 14.6 12 21 12 21 Z" fill="#ff3d5e" stroke="#5a0616" stroke-width="1.6")
            span.stat__num.game-text {{ shownLives }}
            span.stat__delta.stat__delta--bad(v-if="record?.lifeLost") −1
          div.stat.stat--wins(:class="{ 'is-tick': tickWins, 'is-up': outcome === 'win' }" role="img" :aria-label="t('legion.aria.wins', { n: winsNow, max: WINS_TO_CROWN })")
            img.stat__icon(v-if="art.crown" :src="art.crown" alt="" draggable="false")
            svg.stat__icon(v-else viewBox="0 0 24 18" aria-hidden="true")
              path(d="M2 16 L3.4 5 L8.4 10 L12 2.5 L15.6 10 L20.6 5 L22 16 Z" fill="#ffd23a" stroke="#6a3a00" stroke-width="1.6" stroke-linejoin="round")
            span.stat__num.game-text {{ shownWins }}
            span.stat__of /{{ WINS_TO_CROWN }}
            span.stat__delta.stat__delta--good(v-if="outcome === 'win'") +1

        //- ── 3b. Next up (idea 6): the next opponent under the crown, on the painted plank ──
        div.recap-next(v-if="nextUp" :class="{ 'is-boss': nextUp.boss }")
          div.recap-next__plate(:style="nextUp.boss ? (bossBadgeArt ? { backgroundImage: `url(${bossBadgeArt})` } : undefined) : (plankArt ? { backgroundImage: `url(${plankArt})` } : undefined)")
            img.recap-next__skull(v-if="nextUp.boss && bossMarkerArt" :src="bossMarkerArt" alt="" draggable="false")
            span.recap-next__title.game-text {{ nextUp.boss ? t('legion.recap.nextBoss', { n: nextUp.round }) : t('legion.recap.nextUp', { n: nextUp.round }) }}
          div.recap-next__units(v-if="!nextUp.unknown" aria-hidden="true")
            span.recap-next__unit(v-for="x in nextUp.units" :key="x.key" :class="{ 'is-boss': x.u.kind === 'boss' }")
              span.recap-next__feet
                ArenaUnit(:look="lookOf(x.u)" side="enemy" :facing="-1" :ring="false")
          div.recap-next__units(v-else aria-hidden="true")
            span.recap-next__unknown.game-text ?

        //- ── 4. MVP + why ──
        div.recap-why(v-if="!brief && (mvp || why.length)")
          div.mvp(v-if="mvp" role="img" :aria-label="t('legion.aria.mvp', { n: mvp.damage })")
            div.mvp__token
              UnitToken(:family="mvp.family" :rank="mvp.rank" :still="true")
              img.mvp__star(v-if="art.star" :src="art.star" alt="" draggable="false")
              svg.mvp__star(v-else viewBox="0 0 24 24" aria-hidden="true")
                path(d="M12 2 L14.6 9.1 L22 9.4 L16.2 14 L18.2 21.3 L12 17.1 L5.8 21.3 L7.8 14 L2 9.4 L9.4 9.1 Z" fill="#ffd23a" stroke="#6a3a00" stroke-width="1.6" stroke-linejoin="round")
            span.mvp__dmg
              img(v-if="art.sword" :src="art.sword" alt="" draggable="false")
              svg(v-else viewBox="0 0 24 24" aria-hidden="true")
                path(d="M3 3 L6.5 3 L17 13.5 L13.5 17 L3 6.5 Z" fill="#f4f7ff" stroke="#0f1a30" stroke-width="1.6" stroke-linejoin="round")
                path(d="M12 18.5 L18.5 12 L20 13.5 L13.5 20 Z" fill="#ffcf2e" stroke="#0f1a30" stroke-width="1.4" stroke-linejoin="round")
                path(d="M16.2 17.2 L19.5 20.5" stroke="#0f1a30" stroke-width="3.2" stroke-linecap="round")
                path(d="M16.2 17.2 L19.5 20.5" stroke="#b8742a" stroke-width="1.6" stroke-linecap="round")
              span.game-text {{ fmt(shownDmg) }}
          div.why(v-if="why.length" :class="'why--' + whySide")
            div.why-item(
              v-for="(w, i) in why"
              :key="w.key"
              :style="{ animationDelay: 700 + i * 110 + 'ms' }"
            )
              template(v-if="w.kind === 'trait' && w.family")
                span.why-trait(:class="{ 'has-medal': !!medalFor(w.family) }" :style="{ '--fc': FAMILIES[w.family].color, '--fd': FAMILIES[w.family].colorDeep }")
                  img.why-trait__medal(v-if="medalFor(w.family)" :src="medalFor(w.family) ?? ''" alt="" draggable="false")
                  FamilyGlyph.why-trait__glyph(v-else :family="w.family")
                span.why-level.game-text(v-if="w.level") {{ w.level }}
              template(v-else-if="w.kind === 'shield'")
                img.why-icon(v-if="art.shield" :src="art.shield" alt="" draggable="false")
                svg.why-icon(v-else viewBox="0 0 24 24" aria-hidden="true")
                  path(d="M12 2.5 L20 5.5 V11.5 C20 16.5 16.5 20 12 21.5 C7.5 20 4 16.5 4 11.5 V5.5 Z" fill="#6fc3ff" stroke="#0c3f6a" stroke-width="1.8" stroke-linejoin="round")
                  path(d="M12 5.5 V18.5" stroke="rgba(255,255,255,0.7)" stroke-width="1.6")
                span.why-num.game-text {{ fmt(w.value || 0) }}
              template(v-else-if="w.kind === 'heal'")
                img.why-icon(v-if="art.heal" :src="art.heal" alt="" draggable="false")
                svg.why-icon(v-else viewBox="0 0 24 24" aria-hidden="true")
                  path(d="M9 3 H15 V9 H21 V15 H15 V21 H9 V15 H3 V9 H9 Z" fill="#6dff9c" stroke="#0c5a2a" stroke-width="1.8" stroke-linejoin="round")
                span.why-num.game-text {{ fmt(w.value || 0) }}
              template(v-else-if="w.kind === 'relic' && w.relic")
                span.why-relic
                  RelicIcon(:relic="w.relic")

        //- ── 5. Boss relic reward ──
        div.recap-reward(v-if="relicReward")
          div.recap-reward__rays
          div.recap-reward__icon
            RelicIcon(:relic="relicReward")
          span.recap-reward__plus.game-text +1

        //- ── 6. Second chance ──
        SecondChanceOffer
      //- ── 7. Continue ── docked on the frame's bottom edge, outside the scrolling card: a long recap scrolls
      //- under it, never pushes it out of view (owner, 2026-12-22).
      div.recap-dock
        button.recap-continue(type="button" :disabled="closing" @click.stop="onContinue")
          span.recap-continue__base
          span.recap-continue__face
            span.game-text {{ t('continue') }}
            //- idea 6: the button fills and goes on by itself (Egg Snap's painted bar)
            FProgressBar.recap-continue__fill(v-if="autoAdvance" :value="fill" aria-hidden="true")
            img.recap-continue__play(v-if="playArt" :src="playArt" alt="" draggable="false")
            svg(v-else viewBox="0 0 24 24" aria-hidden="true")
              path(d="M8 4 L18 12 L8 20 Z" fill="#fff" stroke="#0f1a30" stroke-width="2" stroke-linejoin="round")
</template>

<style scoped lang="sass">
.recap
  position: absolute
  inset: 0
  z-index: 30
  display: flex
  // the card stands in the middle of the scrimmed zone
  align-items: center
  justify-content: center
  pointer-events: none
  container-type: size
  // No scrim: a slate slab read as a hard square behind the painted frame.
  // The scene fades the next shop out while the recap stands (LegionScene).

// ── The shell: fill + frame (owner 2026-12-16, "fix the clipping for good") ──
// The fill runs UNDER the frame's inner edge and the frame-only painting
// (`panel-frame`, face cut out) lies on top, as on the arena — so no fill
// corner can show past the painted bevel. The card inside scrolls; the shell
// does not, so the frame never scrolls with it.
.recap-shell
  --rim: clamp(12px, 3.2cqmin, 20px)
  // Continue's height: it is docked half over the frame's bottom edge (see .recap-dock)
  --cta-h: clamp(44px, 12cqh, 58px)
  --recap-fill: radial-gradient(120% 60% at 50% 0%, rgba(90, 110, 190, 0.45) 0%, rgba(14, 20, 42, 0.97) 60%), #0b1024
  pointer-events: auto
  position: relative
  display: flex
  width: min(100%, 460px)
  // the docked Continue hangs half its height below the frame: keep that half on screen. A margin, not only a
  // smaller max-height: the recap centres the shell, which would split the reserve between top and bottom.
  margin-bottom: calc(var(--cta-h) * 0.5 + 4px)
  max-height: calc(100% - var(--cta-h) * 0.5 - 4px)
  animation: recap-in 0.45s cubic-bezier(0.25, 1.3, 0.45, 1) both
  filter: drop-shadow(0 6px 14px rgba(0, 0, 0, 0.55))
  // the fill: half a rim in from the outer edge, so it ends under the frame
  // and never reaches the notched outer corners
  &::before
    content: ''
    position: absolute
    inset: calc(var(--rim) * 0.5)
    z-index: 0
    border-radius: var(--rim)
    background: var(--recap-fill)
    box-shadow: var(--rk-panel-frame-clear, inset 0 0 0 2px rgba(255, 255, 255, 0.14))
  // the painted frame over everything at the edge
  &::after
    content: ''
    position: absolute
    inset: 0
    z-index: 2
    pointer-events: none
    // The arena's cut (LegionScene .arena-wrap::after, owner 2026-12-14): 21 % keeps
    // each corner gem AND the bevel beside it whole. The old 12.4 % cut sliced
    // through the gems, threw the inner halves away, and the fill showed in all
    // four corners where the bevel belongs (owner, five times, 2026-12-16).
    // Drawn at rim × 21 / 12.4 so the straight band keeps the --rim thickness.
    border-image: var(--rk-panel-frame) 21% fill / calc(var(--rim) * 1.694) stretch
.recap-card
  position: relative
  z-index: 1
  width: 100%
  max-height: 100%
  overflow-y: auto
  overscroll-behavior: contain
  scrollbar-width: none
  display: flex
  flex-direction: column
  align-items: center
  gap: clamp(4px, 1.6cqh, 12px)
  // the bottom keeps the last line clear of the docked Continue's upper half
  padding: clamp(8px, 2.4cqh, 18px) clamp(10px, 3cqw, 18px) calc(clamp(8px, 2cqh, 14px) + var(--cta-h) * 0.5)
  &::-webkit-scrollbar
    display: none
.recap--win .recap-shell
  --recap-fill: radial-gradient(120% 60% at 50% 0%, rgba(255, 196, 60, 0.4) 0%, rgba(24, 20, 40, 0.97) 60%), #0e0c1e
.recap--loss .recap-shell
  --recap-fill: radial-gradient(120% 60% at 50% 0%, rgba(200, 50, 80, 0.35) 0%, rgba(18, 14, 30, 0.97) 60%), #0d0a18
.recap--forgiven .recap-shell
  --recap-fill: radial-gradient(120% 60% at 50% 0%, rgba(90, 220, 150, 0.3) 0%, rgba(14, 20, 32, 0.97) 60%), #0b1220
@keyframes recap-in
  from
    opacity: 0
    transform: translateY(28%) scale(0.96)
  to
    opacity: 1
    transform: none

// ── Hero ──
.recap-hero
  position: relative
  display: flex
  flex-direction: column
  align-items: center
  gap: 2px
.hero-icon
  width: clamp(44px, 15cqh, 92px)
  height: auto
  aspect-ratio: 1 / 1
  overflow: visible
  filter: drop-shadow(0 4px 4px rgba(0, 0, 0, 0.5))
// A painting is a square file with its subject centred: `contain` keeps it
// whole, and the crown's 4:3 box crops only the file's empty top and bottom.
.hero-art
  object-fit: contain
  -webkit-user-drag: none
// The painted crown fills its square's lower 80 % (kit 27, 512 px): the 48:36 centred crop cut its band off. A 6:5
// box cropped from the top keeps it whole, grown upward from the 4:3 so nothing under it moves.
img.hero-crown
  object-fit: cover
  object-position: 50% 100%
  aspect-ratio: 6 / 5
  margin-top: calc(clamp(44px, 15cqh, 92px) * -0.0833)
.hero-heart__over
  position: absolute
  inset: 0
.hero-crown
  aspect-ratio: 48 / 36
  animation: crown-slam 0.6s cubic-bezier(0.3, 1.6, 0.5, 1) 0.1s both
  filter: drop-shadow(0 0 12px rgba(255, 210, 60, 0.85))
@keyframes crown-slam
  0%
    transform: translateY(-60%) scale(2.2) rotate(-12deg)
    opacity: 0
  55%
    transform: translateY(4%) scale(0.9) rotate(3deg)
    opacity: 1
  100%
    transform: none
.hero-rays
  position: absolute
  left: 50%
  top: 42%
  width: clamp(120px, 40cqh, 230px)
  aspect-ratio: 1 / 1
  translate: -50% -50%
  border-radius: 50%
  background: repeating-conic-gradient(from 0deg, rgba(255, 230, 140, 0) 0deg 9deg, rgba(255, 230, 140, 0.55) 13deg, rgba(255, 230, 140, 0) 17deg 24deg)
  -webkit-mask: radial-gradient(circle closest-side, transparent 0 18%, #000 30%, transparent 100%)
  mask: radial-gradient(circle closest-side, transparent 0 18%, #000 30%, transparent 100%)
  animation: rays-spin 9s linear infinite, rays-in 0.6s ease-out both
@keyframes rays-spin
  to
    rotate: 360deg
@keyframes rays-in
  from
    opacity: 0
    scale: 0.3
  to
    opacity: 1
    scale: 1

.hero-heart
  position: relative
  animation: heart-hit 0.5s cubic-bezier(0.3, 1.6, 0.5, 1) both
.hh-fill
  fill: #ff3d5e
  stroke: #5a0616
  stroke-width: 1.4
.hh-crack
  stroke: #1a0206
  stroke-width: 1.4
  stroke-linejoin: round
  stroke-dasharray: 20
  stroke-dashoffset: 20
  animation: hh-crack 0.5s ease-out 0.35s forwards
@keyframes hh-crack
  to
    stroke-dashoffset: 0
@keyframes heart-hit
  0%
    transform: scale(1.6)
    opacity: 0
  60%
    transform: scale(0.9) rotate(-5deg)
    opacity: 1
  100%
    transform: none
// (the painted broken heart says it by its break, and keeps its own colour)
.recap--loss:not(.recap--forgiven):not(.recap--boss) .hero-heart .hero-icon:not(.hero-broken)
  animation: heart-dim 0.6s ease-out 0.6s forwards
@keyframes heart-dim
  to
    filter: saturate(0.5) brightness(0.7) drop-shadow(0 4px 4px rgba(0, 0, 0, 0.5))
// Forgiven: crack then heal (green wash, the crack fades).
.recap--forgiven .hh-crack
  animation: hh-crack 0.5s ease-out 0.35s forwards, hh-crack-heal 0.6s ease-in 1.2s forwards
@keyframes hh-crack-heal
  to
    opacity: 0
.recap--forgiven .hero-heart .hero-icon
  animation: heart-heal 0.8s ease-out 1.1s both
@keyframes heart-heal
  0%
    filter: drop-shadow(0 4px 4px rgba(0, 0, 0, 0.5))
  40%
    filter: brightness(1.8) drop-shadow(0 0 14px #7dffb0)
  100%
    filter: drop-shadow(0 0 6px rgba(125, 255, 176, 0.6))
.hero-broken
  animation: heart-break 0.55s cubic-bezier(0.3, 1.5, 0.5, 1) 0.2s both
@keyframes heart-break
  0%
    transform: scale(1.25)
    filter: brightness(1.8) drop-shadow(0 4px 4px rgba(0, 0, 0, 0.5))
  100%
    transform: none
    filter: drop-shadow(0 4px 4px rgba(0, 0, 0, 0.5))
.hero-mended
  position: absolute
  inset: 0
  animation: heart-mend 0.7s ease-in 1.2s both
@keyframes heart-mend
  0%
    opacity: 0
    filter: brightness(2) drop-shadow(0 0 14px #7dffb0)
  100%
    opacity: 1
    filter: drop-shadow(0 0 6px rgba(125, 255, 176, 0.6))
.hero-shielded
  animation: shield-in 0.5s ease-out 0.3s both
.hero-shield
  position: absolute
  inset: -18%
  width: 136%
  height: 136%
  animation: shield-in 0.5s ease-out 0.3s both
@keyframes shield-in
  from
    opacity: 0
    transform: scale(1.4)
  to
    opacity: 1
    transform: none
.hero-draw
  animation: heart-hit 0.5s cubic-bezier(0.3, 1.6, 0.5, 1) both

.hero-title
  position: relative
  color: #fff
  font-weight: 900
  text-transform: uppercase
  letter-spacing: 0.04em
  font-size: clamp(18px, 6.5cqh, 34px)
  line-height: 1
  // centred between the crown / heart above and the opponent row below
  margin-top: clamp(4px, 2.6cqh, 16px)
  margin-bottom: clamp(-6px, -1cqh, -2px)
  animation: title-in 0.4s cubic-bezier(0.3, 1.5, 0.5, 1) 0.25s both
.hero-close
  position: relative
  margin-top: clamp(4px, 1.4cqh, 8px)
  padding: 0.12em 0.7em 0.18em
  border-radius: 999px
  font-weight: 900
  font-size: clamp(11px, 3.4cqh, 17px)
  letter-spacing: 0.05em
  text-transform: uppercase
  line-height: 1.1
  color: #fff3c4
  background: linear-gradient(180deg, rgba(120, 40, 20, 0.85), rgba(70, 20, 10, 0.85))
  box-shadow: inset 0 0 0 1px rgba(255, 200, 120, 0.55), 0 2px 6px rgba(0, 0, 0, 0.45)
  animation: close-in 0.5s cubic-bezier(0.3, 1.6, 0.5, 1) 0.55s both
.recap--loss .hero-close
  color: #ffe0d6
  background: linear-gradient(180deg, rgba(150, 30, 40, 0.88), rgba(80, 12, 22, 0.88))
// The painted ribbon: its swallowtails stretch around the localized text
// (longest: "Сәл ғана жетпеді!"), the band in the middle stretches with it.
.hero-close.is-ribbon
  isolation: isolate
  padding: 0.34em 1.45em 0.42em
  border-radius: 0
  background: none
  box-shadow: none
  color: #fff6dc
  text-shadow: 0 1px 0 #3a1c04, 0 0 3px rgba(40, 18, 2, 0.8)
  &::before
    content: ''
    position: absolute
    inset: 0
    z-index: -1
    border-style: solid
    border-color: transparent
    border-width: 0 1.5em
    border-image: var(--ribbon) 0 24% fill / 0 1.5em stretch
    filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.45))
.recap--loss .hero-close.is-ribbon
  background: none
  &::before
    filter: hue-rotate(-38deg) saturate(1.35) brightness(0.9) drop-shadow(0 2px 3px rgba(0, 0, 0, 0.45))
@keyframes close-in
  from
    opacity: 0
    transform: scale(0.4) rotate(-6deg)
  60%
    transform: scale(1.12) rotate(2deg)
  to
    opacity: 1
    transform: scale(1) rotate(0)
.recap--win .hero-title
  color: #ffe27a
.recap--loss .hero-title
  color: #ff9aa8
.recap--forgiven .hero-title
  color: #b8ffd2
@keyframes title-in
  from
    opacity: 0
    transform: scale(0.5)
  to
    opacity: 1
    transform: none

// ── Opponent ──
.recap-opp
  display: flex
  align-items: center
  gap: 6px
  max-width: 100%
  padding: 3px 14px 3px 8px
  border-radius: 999px
  background: var(--rk-chip-clear, rgba(0, 0, 0, 0.35))
  border: 0 solid transparent
  border-image: var(--rk-chip) 0 25% fill / 0 clamp(14px, 4cqh, 20px) stretch
// The opponent's mark in the kit's painted bronze ring (or a drawn one): the
// icon sits inside the ring's opening (≈ 64 % of the art), tinted per source.
.opp-source
  --os: clamp(22px, 6.2cqh, 30px)
  position: relative
  width: var(--os)
  height: var(--os)
  border-radius: 50%
  display: grid
  place-items: center
  flex-shrink: 0
  color: #fff
  background: radial-gradient(circle, var(--os-bg, #2a3658) 0 58%, transparent 60%)
  box-shadow: var(--rk-ring-clear, 0 0 0 1.5px var(--rk-bronze), 0 0 0 2.5px var(--rk-ink))
  // the ring art has an opaque slate centre: it goes UNDER the icon
  isolation: isolate
  &::after
    content: ''
    position: absolute
    z-index: 0
    inset: -6%
    background: var(--rk-ring) center / 100% 100% no-repeat
    pointer-events: none
  svg, img
    position: relative
    z-index: 1
    width: 58%
    height: 58%
  img
    object-fit: contain
    filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.7))
.opp-source--ghost
  --os-bg: #7a1830
.opp-source--medal
  background: none
  box-shadow: none
  &::after
    content: none
  img
    width: 112%
    height: 112%
    max-width: none
    filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.7))
.opp-source--boss
  --os-bg: #3e0e4c
.opp-name
  color: #fff
  font-weight: 900
  font-size: clamp(12px, 3.6cqh, 16px)
  white-space: nowrap
  overflow: hidden
  text-overflow: ellipsis
  min-width: 0
.opp-trophies
  display: flex
  align-items: center
  gap: 2px
  flex-shrink: 0
  color: #ffe27a
  font-weight: 900
  font-size: clamp(11px, 3.4cqh, 15px)
  img
    width: 1.3em
    height: 1.3em

// ── Stats ──
.recap-stats
  display: flex
  gap: 10px
.stat
  position: relative
  display: flex
  align-items: center
  gap: 5px
  // even on both sides: the content (crown + "6 /10") sits in the pill's middle
  padding: 4px 15px
  border-radius: 999px
  background: var(--rk-chip-clear, rgba(0, 0, 0, 0.38))
  box-shadow: var(--rk-chip-clear, inset 0 0 0 1.5px rgba(255, 255, 255, 0.12))
  border: 0 solid transparent
  border-image: var(--rk-chip) 0 25% fill / 0 clamp(18px, 5.5cqh, 26px) stretch
.stat__icon
  width: clamp(16px, 5.4cqh, 25px)
  height: clamp(16px, 5.4cqh, 25px)
img.stat__icon, img.mvp__star, img.why-icon
  object-fit: contain
.stat__num
  color: #fff
  font-weight: 900
  // the chip plate's slate face is ~60 % of its height: the digits fill about
  // two thirds of that, not the whole plate
  font-size: clamp(13px, 4.2cqh, 20px)
  line-height: 1
  font-variant-numeric: tabular-nums
.stat__of
  color: rgba(255, 255, 255, 0.5)
  font-weight: 900
  font-size: clamp(10px, 3cqh, 13px)
.is-tick .stat__num
  animation: stat-tick 0.45s cubic-bezier(0.3, 1.6, 0.5, 1)
@keyframes stat-tick
  0%
    transform: scale(1.8)
  100%
    transform: none
.is-down.is-tick .stat__icon
  animation: stat-crack 0.5s ease-out
@keyframes stat-crack
  30%
    transform: scale(1.3) rotate(-10deg)
    filter: brightness(1.8)
  100%
    transform: none
.stat__delta
  // A small gem tab set on the pill's top-right shoulder, inside its bronze
  // end: a bronze rim + ink line like every kit part, white digits with an
  // ink drop. Green for a gain (the old gold tab vanished on the gold crown
  // pill), crimson for a loss.
  position: absolute
  right: clamp(4px, 2cqh, 10px)
  top: 0
  translate: 0 -55%
  padding: 0.12em 0.45em 0.16em
  border-radius: 0.55em
  color: #fff
  font-weight: 900
  font-size: clamp(10px, 3cqh, 13px)
  line-height: 1.1
  text-shadow: 0 1px 0 rgba(3, 6, 12, 0.85)
  box-shadow: var(--rk-pill-gain-clear, inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 0 0 1.5px var(--rk-bronze), 0 0 0 2.5px var(--rk-ink), 0 2px 0 2px rgba(3, 6, 12, 0.45))
  filter: drop-shadow(0 2px 0 rgba(3, 6, 12, 0.5))
  animation: delta-in 0.4s cubic-bezier(0.3, 1.6, 0.5, 1) 0.7s both
// kit 17 gain / loss pills (ui-todo UI-04): the painted gem capsule, its round
// ends kept whole (50 % of the height each), the middle stretched
.stat__delta--bad
  background: var(--rk-pill-loss-clear, linear-gradient(180deg, #ff5a6e, #b3122c))
  border-image: var(--rk-pill-loss) 50% 30% fill / 50% 0.6em stretch
.stat__delta--good
  background: var(--rk-pill-gain-clear, linear-gradient(180deg, #4fe08a, #13874a))
  border-image: var(--rk-pill-gain) 50% 30% fill / 50% 0.6em stretch
@keyframes delta-in
  from
    opacity: 0
    transform: translateY(6px) scale(0.5)
  to
    opacity: 1
    transform: none

// ── MVP + why ──
.recap-why
  display: flex
  align-items: center
  justify-content: center
  gap: clamp(6px, 2.5cqw, 14px)
  flex-wrap: wrap
  max-width: 100%
.mvp
  display: flex
  align-items: center
  gap: 4px
.mvp__token
  position: relative
  width: clamp(40px, 13cqh, 64px)
  height: clamp(40px, 13cqh, 64px)
.mvp__star
  position: absolute
  left: -8%
  top: -6%
  width: 36%
  height: 36%
  filter: drop-shadow(0 0 4px rgba(255, 210, 60, 0.9))
.mvp__dmg
  display: flex
  align-items: center
  gap: 2px
  color: #fff
  font-weight: 900
  font-size: clamp(13px, 4.4cqh, 20px)
  svg, img
    width: 1.25em
    height: 1.25em
    filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.4))
  img
    object-fit: contain
.why
  // the painted chip plate the hearts / wins pills above wear (bronze ends,
  // slate face), or the drawn pill without the art
  display: flex
  align-items: center
  gap: 5px
  padding: 4px 6px
  border-radius: 999px
  border: 0 solid transparent
  border-image: var(--rk-chip) 0 25% fill / 0 clamp(18px, 5.5cqh, 26px) stretch
  // the plate's bronze ends are as wide as its border: keep the content off them
  padding: 4px clamp(12px, 3.6cqh, 18px)
  min-height: calc(clamp(22px, 7cqh, 32px) + 10px)
  background: var(--rk-chip-clear, rgba(0, 0, 0, 0.32))
  box-shadow: var(--rk-chip-clear, inset 0 0 0 1.5px rgba(255, 255, 255, 0.1))
.why-item
  display: flex
  align-items: center
  gap: 2px
  animation: why-in 0.35s cubic-bezier(0.3, 1.5, 0.5, 1) both
@keyframes why-in
  from
    opacity: 0
    transform: translateY(8px) scale(0.6)
  to
    opacity: 1
    transform: none
.why-trait
  width: clamp(22px, 7cqh, 32px)
  height: clamp(22px, 7cqh, 32px)
  border-radius: 50%
  display: grid
  place-items: center
  color: #fff
  background: radial-gradient(circle at 40% 30%, #fff 0%, var(--fc) 38%, var(--fd) 100%)
  box-shadow: 0 0 0 1.5px #fff, 0 0 8px var(--fc)
.why-trait__glyph
  width: 62%
  height: 62%
// The painted medallion IS the ring.
.why-trait.has-medal
  position: relative
  z-index: 1
  background: none
  box-shadow: none
.why-trait__medal
  width: 100%
  height: 100%
  object-fit: contain
  -webkit-user-drag: none
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.6))
// The trait level on a small slate tab tucked behind the medal (as on the
// battle chips), sized to the medal, never a big circled glyph.
.why-level
  margin-left: calc(clamp(22px, 7cqh, 32px) * -0.22)
  padding: 0 5px 0 calc(clamp(22px, 7cqh, 32px) * 0.26)
  height: calc(clamp(22px, 7cqh, 32px) * 0.62)
  display: inline-flex
  align-items: center
  border-radius: 0 6px 6px 0
  background: var(--rk-level-tag-clear, linear-gradient(180deg, #2f4262, #1a2436))
  box-shadow: var(--rk-level-tag-clear, inset 0 0 0 1px var(--rk-bronze), 0 0 0 1px var(--rk-ink))
  // kit 17 level tag (ui-todo UI-04): the painted slate plate in a bronze rim
  border-image: var(--rk-level-tag) 30% fill / 0.3em stretch
  color: var(--rk-cream, #f4ead2)
  font-size: clamp(10px, 3.2cqh, 13px)
  line-height: 1
.why-icon
  width: clamp(18px, 6cqh, 26px)
  height: clamp(18px, 6cqh, 26px)
.why-num
  color: #fff
  font-weight: 900
  font-size: clamp(12px, 3.8cqh, 16px)
.why-relic
  // the relic in the kit's painted bronze ring (like the opponent's mark)
  width: clamp(22px, 7cqh, 32px)
  height: clamp(22px, 7cqh, 32px)
  border-radius: 50%
  padding: 18%
  background: var(--rk-ring) center / 112% 112% no-repeat, radial-gradient(circle, #2c3a58 0 60%, transparent 62%)
  box-shadow: var(--rk-ring-clear, inset 0 0 0 1.5px #ffd23a)
  object-fit: contain

// ── Relic reward ──
.recap-reward
  position: relative
  display: flex
  align-items: center
  gap: 6px
.recap-reward__rays
  position: absolute
  left: 50%
  top: 50%
  width: clamp(90px, 26cqh, 150px)
  aspect-ratio: 1 / 1
  translate: -50% -50%
  border-radius: 50%
  background: repeating-conic-gradient(from 0deg, rgba(255, 220, 120, 0) 0deg 10deg, rgba(255, 220, 120, 0.5) 14deg, rgba(255, 220, 120, 0) 18deg 30deg)
  -webkit-mask: radial-gradient(circle closest-side, transparent 0 25%, #000 40%, transparent 100%)
  mask: radial-gradient(circle closest-side, transparent 0 25%, #000 40%, transparent 100%)
  animation: rays-spin 7s linear infinite, rays-in 0.5s ease-out 0.9s both
.recap-reward__icon
  position: relative
  width: clamp(40px, 13cqh, 60px)
  height: clamp(40px, 13cqh, 60px)
  padding: 4px
  border-radius: 50%
  background: radial-gradient(circle, rgba(255, 220, 120, 0.5), rgba(60, 36, 4, 0.95) 75%)
  box-shadow: inset 0 0 0 2px #ffd23a, 0 0 16px rgba(255, 200, 60, 0.7)
  animation: reward-flip 0.7s cubic-bezier(0.3, 1.4, 0.5, 1) 0.9s both
@keyframes reward-flip
  0%
    opacity: 0
    transform: perspective(200px) rotateY(180deg) scale(0.4)
  100%
    opacity: 1
    transform: none
.recap-reward__plus
  position: relative
  color: #ffe27a
  font-weight: 900
  font-size: clamp(16px, 5cqh, 24px)
  animation: title-in 0.4s ease-out 1.3s both

// ── Continue ──
// Docked on the shell's bottom edge, centred on the painted frame's band and drawn over it (the frame is the
// shell's ::after, z 2). Outside the scrolling card, so however much the recap shows, Continue stays in view.
.recap-dock
  position: absolute
  z-index: 3
  left: 50%
  bottom: 0
  width: min(calc(100% - var(--rim) * 4), 300px)
  height: var(--cta-h)
  translate: -50% 50%
  display: flex
  justify-content: center
.recap-continue
  position: relative
  width: 100%
  height: var(--cta-h)
  flex-shrink: 0
  padding: 0
  border: 0
  background: none
  cursor: pointer
  // owner 2026-12-16: after 3 s (the player has read the results) Continue
  // bounces very lightly, a short hop then a rest, until it is tapped
  animation: title-in 0.35s ease-out 0.5s both, continue-hop 1.8s ease-in-out 3s infinite
  -webkit-tap-highlight-color: transparent
@keyframes continue-hop
  0%, 30%, 100%
    translate: 0 0
    scale: 1
  10%
    translate: 0 -3px
    scale: 1.015
  20%
    translate: 0 0
    scale: 1.02 0.985
.recap-continue__base
  position: absolute
  inset: 5px 0 -1px 0
  border-radius: 16px
  background: #10357a
.recap-continue__face
  position: absolute
  inset: 0 0 5px 0
  display: flex
  align-items: center
  justify-content: center
  gap: 8px
  border-radius: 16px
  border: 2.5px solid #0f1a30
  background: linear-gradient(180deg, #6ab8ff 0%, #2e7dff 55%, #1f56d6 100%)
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.45)
  color: #fff
  font-weight: 900
  text-transform: uppercase
  letter-spacing: 0.05em
  font-size: clamp(16px, 5cqh, 22px)
  transition: transform 0.08s ease
  svg, img
    width: 1.1em
    height: 1.1em
  img
    object-fit: contain
    filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.6))
.recap-continue:active .recap-continue__face
  transform: translateY(4px)
// Idea 6: the auto-continue fill — Egg Snap's painted bar along the button's foot.
.recap-continue__fill
  --bar-h: clamp(9px, 2.6cqh, 13px)
  position: absolute
  left: 12%
  right: 12%
  bottom: calc(var(--bar-h) * -0.15)
  pointer-events: none

// ── Idea 6: the next opponent, under the crown ──
.recap-next
  display: flex
  align-items: center
  gap: clamp(6px, 2cqh, 10px)
  max-width: 100%
  animation: title-in 0.4s ease-out 0.35s both
.recap-next__plate
  position: relative
  flex: none
  display: flex
  align-items: center
  gap: 4px
  padding: clamp(5px, 1.6cqh, 8px) clamp(14px, 4cqh, 20px)
  // the painted plank (Egg Snap kit); a dark wood pill without the art
  background: #4a2c14 center / 100% 100% no-repeat
  border-radius: 10px
  .is-boss &
    background-color: #8a2a1a
    padding-left: clamp(8px, 2.4cqh, 12px)
.recap-next__plate[style*='background-image']
  background-color: transparent
.recap-next__skull
  width: clamp(20px, 6cqh, 28px)
  height: auto
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.6))
  animation: next-skull 1.3s ease-in-out infinite
@keyframes next-skull
  0%, 100%
    transform: scale(1)
  50%
    transform: scale(1.12)
// cream on the dark plank, thick ink outline (≥ 4.5:1 on wood or brick)
.recap-next__title
  color: #fff1c8
  font-weight: 900
  font-size: clamp(11px, 3.6cqh, 15px)
  letter-spacing: 0.03em
  white-space: nowrap
  text-shadow: 1.5px 0 0 #1a0d05, -1.5px 0 0 #1a0d05, 0 1.5px 0 #1a0d05, 0 -1.5px 0 #1a0d05, 1px 1px 0 #1a0d05, -1px 1px 0 #1a0d05, 1px -1px 0 #1a0d05, -1px -1px 0 #1a0d05
  .is-boss &
    color: #ffd84a
.recap-next__units
  display: flex
  align-items: flex-end
  gap: 2px
  min-width: 0
.recap-next__unit
  --u: clamp(30px, 9.5cqh, 44px)
  position: relative
  flex: none
  width: calc(var(--u) * 0.78)
  height: calc(var(--u) * 0.95)
  &.is-boss
    --u: clamp(40px, 13cqh, 60px)
.recap-next__feet
  position: absolute
  left: 50%
  top: 92%
  width: 0
  height: 0
.recap-next__unknown
  color: #fff1c8
  font-weight: 900
  font-size: clamp(16px, 5cqh, 22px)

// ── Rune Forge kit (roadmap #1, Phase B): the painted frame is the shell's
// ::after (above); the card keeps a transparent rim-wide border so its content
// stays clear of the frame. Continue wears the amber gem slab FIGHT wears.
.recap-card
  border: var(--rim) solid transparent
.recap--win .recap-shell
  filter: drop-shadow(0 6px 14px rgba(0, 0, 0, 0.5)) drop-shadow(0 0 22px rgba(255, 190, 40, 0.28))
.recap-continue__base
  display: var(--rk-btn-base, block)
.recap-continue__face
  background: var(--rk-btn-face-bg, linear-gradient(180deg, #6ab8ff 0%, #2e7dff 55%, #1f56d6 100%))
  box-shadow: var(--rk-btn-face-bg, inset 0 2px 0 rgba(255, 255, 255, 0.45))
  border-image: var(--rk-btn-primary) 26% 19% fill / 12px 26px stretch
  color: #fffaf0
  -webkit-text-stroke: 1.5px #5a2a00
  paint-order: stroke fill
  text-shadow: 0 2px 0 #7a3a00, 0 0 10px rgba(255, 230, 150, 0.55)
.recap-continue:hover .recap-continue__face
  filter: brightness(1.08)

@media (prefers-reduced-motion: reduce)
  .recap-shell, .hero-crown, .hero-rays, .hero-heart, .hero-title, .hero-close, .why-item, .recap-reward__icon, .recap-reward__rays, .recap-continue, .stat__delta
    animation: none !important
</style>
