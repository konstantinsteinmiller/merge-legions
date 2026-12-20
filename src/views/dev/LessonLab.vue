<script setup lang="ts">
/**
 * /legion-lessons-lab — DEV ONLY (router `devRoutes`).
 *
 * A stand-in portrait scene that renders every `data-lesson` anchor of
 * game-implementation-plan §3.3 (shop cards, freeze snowflakes, relic card,
 * bench, line slots, FIGHT, speed, meteor, hearts, win pips, trait chips, relic
 * strip, reroll, codex, league badge) so each wordless lesson and every
 * reveal-pop can be verified in isolation before — and independently of — the
 * real scene.
 *
 *   Scenario buttons   set the board for a lesson and FORCE it on screen
 *   Reveal buttons     mount a control with `.reveal-pop .reveal-fresh`
 *   Live mode          the real engine on a tap-to-play fake run (tap a card to
 *                      buy, tap a unit then a unit/slot to merge/move, FIGHT)
 *
 * Query: `?lesson=<id>` `?variant=forgiven` `?reveal=<feature>` `?live=1`
 *        `?panel=0` (hide the panel for clean screenshots).
 *
 * Learned lessons are restored on leave; reveal state here is local (the real
 * reveal store only moves forward, so the lab never touches it). Dev text here
 * is deliberately not i18n'd (dev tooling).
 */
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import type { FeatureId, LessonId, ShopOffer, UnitRef, RelicId, RunPhase } from '@/game/legion/types'
import { BENCH_SIZE, LINE_SIZE, WINS_TO_CROWN, START_LIVES, goldForRound, unitCost, RELIC_COST } from '@/game/legion/constants'
import { FAMILIES, portraitTier, maxRank } from '@/game/legion/families'
import { PLAYER_SLOT_POS } from '@/game/legion/layout'
import { emitLegionEvent } from '@/game/legion/events'
import { noteInteraction } from '@/use/useLegionDragState'
import { forceLesson, resetLessons, learnedLessons, activeLessonId, tickLessons } from '@/use/useLessons'
import { LESSON_IDS, RELIC_ART } from '@/use/lessons/definitions'
import { familySlots, type LessonWorld } from '@/use/lessons/world'
import { artSrc } from '@/use/useArtOverrides'
import LessonLayer from '@/components/legion/LessonLayer.vue'
import IngredientUnit from '@/components/organisms/IngredientUnit.vue'

const route = useRoute()

// ── The fake run ────────────────────────────────────────────────────────────
const empty = <T,>(n: number): (T | null)[] => Array.from({ length: n }, () => null)
const uo = (id: number, family: UnitRef['family'], rank = 1, extra: Partial<ShopOffer> = {}): ShopOffer =>
  ({ id, kind: 'unit', unit: { family, rank }, cost: unitCost(rank), frozen: false, sold: false, ...extra })
const ro = (id: number, relic: RelicId): ShopOffer => ({ id, kind: 'relic', relic, cost: RELIC_COST, frozen: false, sold: false })
const put = (size: number, fill: Record<number, UnitRef>): (UnitRef | null)[] => Array.from({ length: size }, (_, i) => fill[i] ?? null)
const U = (family: UnitRef['family'], rank = 1): UnitRef => ({ family, rank })

const baseWorld = (over: Partial<LessonWorld> = {}): LessonWorld => ({
  phase: 'shop', round: 1, runIndex: 1, gold: goldForRound(1), wins: 0, lives: START_LIVES,
  bench: empty(BENCH_SIZE), line: empty(LINE_SIZE), offers: [], relics: [], speed: 1,
  profile: { runsStarted: 1, runsFinished: 0, trophies: 0, discovered: [] },
  ...over
})
const firstShop = (): LessonWorld => baseWorld({ offers: [uo(1, 'ember'), uo(2, 'ember'), uo(3, 'ember')] })

const w = ref<LessonWorld>(firstShop())
const revealed = reactive(new Set<FeatureId>())
const seen = reactive(new Set<FeatureId>())
const visible = (f: FeatureId): boolean => revealed.has(f)
const fresh = (f: FeatureId): boolean => revealed.has(f) && !seen.has(f)
const touchFeature = (f: FeatureId): void => { seen.add(f) }

interface Scenario { world: () => LessonWorld; features?: FeatureId[]; pending?: { variant?: string; lives?: number; level?: 2 | 4 } }
const fullBoard = (twins: boolean): Pick<LessonWorld, 'bench' | 'line'> => ({
  bench: put(BENCH_SIZE, {
    0: U('ember', 2), 1: U('frost', 2), 2: U('stone', 2), 3: U('sky', 2),
    4: U('ember', 3), 5: twins ? U('frost', 2) : U('sky', 1), 6: U('stone', 3), 7: U('sky', 3)
  }),
  line: put(LINE_SIZE, { 0: U('stone', 4), 1: U('ember', 4), 2: U('frost', 3), 3: U('sky', 4), 4: U('void', 3) })
})
// Battle-only / per-family lessons the mock scene cannot stage (their anchors
// live in the real battle view) have no scenario: verify those on the scene.
const SCENARIOS: Partial<Record<LessonId, Scenario>> = {
  buy: { world: firstShop },
  merge: { world: () => baseWorld({ gold: 4, bench: put(BENCH_SIZE, { 0: U('ember'), 1: U('ember') }), offers: [uo(1, 'ember', 1, { sold: true }), uo(2, 'ember', 1, { sold: true }), uo(3, 'ember')] }) },
  mergeLine: { world: () => baseWorld({ gold: 4, line: put(LINE_SIZE, { 0: U('stone', 2) }), offers: [uo(1, 'stone', 2), uo(2, 'ember', 1, { sold: true }), uo(3, 'frost')] }) },
  deploy: { world: () => baseWorld({ gold: 1, bench: put(BENCH_SIZE, { 0: U('ember', 2) }), offers: [uo(1, 'ember', 1, { sold: true }), uo(2, 'ember', 1, { sold: true }), uo(3, 'ember', 1, { sold: true })] }) },
  fight: { world: () => baseWorld({ gold: 1, line: put(LINE_SIZE, { 0: U('ember', 2) }), bench: put(BENCH_SIZE, { 0: U('ember') }), offers: [uo(1, 'ember', 1, { sold: true }), uo(2, 'ember', 1, { sold: true }), uo(3, 'ember', 1, { sold: true })] }) },
  arrange: { world: () => baseWorld({ round: 2, gold: 0, line: put(LINE_SIZE, { 0: U('frost'), 1: U('ember', 2), 2: U('stone') }), offers: [uo(1, 'frost', 1, { sold: true }), uo(2, 'stone', 1, { sold: true }), uo(3, 'sky', 1, { sold: true })] }), features: ['league', 'codex'] },
  'traitOn-frost': { world: () => baseWorld({ round: 2, gold: 1, line: put(LINE_SIZE, { 0: U('ember', 2), 1: U('frost'), 2: U('frost') }), offers: [uo(1, 'frost', 1, { sold: true }), uo(2, 'frost', 1, { sold: true }), uo(3, 'sky')] }), features: ['league', 'codex'], pending: { level: 2 } },
  traitHint: { world: () => baseWorld({ round: 2, gold: 10, line: put(LINE_SIZE, { 0: U('ember', 2) }), offers: [uo(1, 'frost'), uo(2, 'frost'), uo(3, 'ember')] }), features: ['league', 'codex'] },
  traitHint4: { world: () => baseWorld({ round: 6, gold: 10, line: put(LINE_SIZE, { 0: U('ember', 2), 1: U('ember'), 2: U('ember', 2) }), offers: [uo(1, 'frost'), uo(2, 'ember', 2), uo(3, 'sky')] }), features: ['league', 'codex'] },
  speed: { world: () => baseWorld({ phase: 'battle', round: 2, wins: 1, line: put(LINE_SIZE, { 0: U('ember', 2), 1: U('frost'), 2: U('frost') }) }), features: ['speed', 'league', 'codex'] },
  meteor: { world: () => baseWorld({ phase: 'battle', round: 4, wins: 2, relics: ['meteor'], line: put(LINE_SIZE, { 0: U('stone', 2), 1: U('ember', 2), 2: U('frost', 2) }) }), features: ['speed', 'relics', 'league', 'codex'] },
  relic: { world: () => baseWorld({ round: 3, wins: 1, lives: 5, line: put(LINE_SIZE, { 0: U('ember', 2), 1: U('frost'), 2: U('frost') }), offers: [uo(1, 'stone'), uo(2, 'sky'), uo(3, 'frost', 2), uo(4, 'ember'), ro(5, 'warcry')] }), features: ['speed', 'relics', 'league', 'codex'] },
  soulPact: { world: () => baseWorld({ round: 7, wins: 4, gold: 8, line: put(LINE_SIZE, { 0: U('stone', 3), 1: U('ember', 3), 2: U('frost', 2) }), bench: put(BENCH_SIZE, { 0: U('sky'), 1: U('ember') }), offers: [uo(1, 'stone', 2), uo(2, 'sky', 2), uo(3, 'void'), uo(4, 'frost', 3), ro(5, 'soulPact')] }), features: ['speed', 'relics', 'league', 'codex', 'reroll'] },
  reroll: { world: () => baseWorld({ round: 6, wins: 3, gold: 2, line: put(LINE_SIZE, { 0: U('stone', 2), 1: U('ember', 3) }), offers: [uo(1, 'sky'), uo(2, 'void'), uo(3, 'frost', 3, { sold: true }), uo(4, 'curio')] }), features: ['speed', 'relics', 'league', 'codex', 'reroll'] },
  sell: { world: () => baseWorld({ round: 8, wins: 5, gold: 5, ...fullBoard(false), offers: [uo(1, 'stone', 3), uo(2, 'curio', 2), uo(3, 'sky', 3), uo(4, 'ember', 3), uo(5, 'void', 2)] }), features: ['speed', 'relics', 'league', 'codex', 'reroll', 'sell'] },
  freeze: { world: () => baseWorld({ runIndex: 3, round: 4, wins: 2, gold: 1, line: put(LINE_SIZE, { 0: U('stone', 2), 1: U('frost', 2) }), bench: put(BENCH_SIZE, { 0: U('ember') }), offers: [uo(1, 'sky'), uo(2, 'stone', 2), uo(3, 'ember', 1, { sold: true }), uo(4, 'void')] }), features: ['speed', 'relics', 'league', 'codex', 'reroll', 'sell', 'freeze'] },
  hearts: { world: () => baseWorld({ phase: 'recap', round: 4, wins: 2, lives: 4, line: put(LINE_SIZE, { 0: U('ember', 2), 1: U('frost', 2) }) }), features: ['speed', 'relics', 'league', 'codex'], pending: { variant: 'lost', lives: 4 } },
  crownPath: { world: () => baseWorld({ phase: 'recap', wins: 1, line: put(LINE_SIZE, { 0: U('ember', 2) }) }), pending: {} },
  boss: { world: () => baseWorld({ round: 5, wins: 3, lives: 4, line: put(LINE_SIZE, { 0: U('stone', 2), 1: U('ember', 3), 2: U('frost', 2) }), offers: [uo(1, 'stone', 2), uo(2, 'sky', 2), uo(3, 'ember'), uo(4, 'frost', 3)] }), features: ['speed', 'relics', 'league', 'codex'] },
  benchFull: { world: () => baseWorld({ round: 8, wins: 5, gold: 5, ...fullBoard(true), offers: [uo(1, 'stone', 3), uo(2, 'curio', 2), uo(3, 'sky', 3), uo(4, 'ember', 3), uo(5, 'void', 2)] }), features: ['speed', 'relics', 'league', 'codex', 'reroll'], pending: {} }
}

const current = ref<string>('')
const live = ref(false)
const showPanel = ref(route.query.panel !== '0')
const forgivenHeart = ref(false)

const setFeatures = (list: FeatureId[] = []): void => {
  revealed.clear()
  seen.clear()
  for (const f of list) { revealed.add(f); seen.add(f) }
}

const showLesson = (id: LessonId, variant?: string): void => {
  live.value = false
  quiet.value = false
  const sc = SCENARIOS[id]
  if (!sc) { current.value = `${id} (scene only)`; forceLesson(null); return }
  w.value = sc.world()
  if (id === 'hearts' && variant === 'forgiven') w.value = { ...w.value, lives: 5 }
  setFeatures(sc.features)
  current.value = variant ? `${id} (${variant})` : id
  forgivenHeart.value = variant === 'forgiven'
  const pending = id === 'hearts' && variant === 'forgiven' ? { variant: 'forgiven' } : sc.pending
  // Let the mock scene render its anchors first.
  requestAnimationFrame(() => forceLesson(id, pending))
}

/** The reveal demo runs on a quiet board: no lesson competes with the pop. */
const quiet = ref(false)

const popReveal = (f: FeatureId): void => {
  forceLesson(null)
  quiet.value = true
  seen.delete(f)
  revealed.delete(f)
  if (f === 'speed' || f === 'relics') {
    // Controls that live in the battle HUD / shop need a board that shows them.
    w.value = (f === 'speed' ? SCENARIOS.speed : SCENARIOS.relic)!.world()
  }
  requestAnimationFrame(() => {
    revealed.add(f)
    emitLegionEvent({ type: 'featureRevealed', feature: f })
  })
}

// ── Live mode: the real engine on a tap-to-play fake run ────────────────────
let learnedBefore: LessonId[] = []
const selected = ref<string | null>(null)
let battleTimer = 0

const startLive = (): void => {
  forceLesson(null)
  quiet.value = false
  live.value = true
  current.value = 'live'
  setFeatures([])
  resetLessons([])
  selected.value = null
  w.value = firstShop()
  emitLegionEvent({ type: 'runStart', runIndex: 1, resumed: false })
  emitLegionEvent({ type: 'shopOpen', round: 1 })
}

const locOf = (key: string): { zone: 'bench' | 'line'; index: number } => {
  const [zone, i] = key.split('-') as ['bench' | 'line', string]
  return { zone, index: Number(i) }
}
const unitAt = (key: string): UnitRef | null => {
  const l = locOf(key)
  return (l.zone === 'bench' ? w.value.bench : w.value.line)[l.index] ?? null
}
const setAt = (next: LessonWorld, key: string, u: UnitRef | null): void => {
  const l = locOf(key)
  const arr = l.zone === 'bench' ? next.bench : next.line
  arr[l.index] = u
}
const cloneWorld = (): LessonWorld => ({ ...w.value, bench: [...w.value.bench], line: [...w.value.line], offers: w.value.offers.map((o) => ({ ...o })) })

const tap = (): void => { noteInteraction() }

const tapCard = (i: number): void => {
  tap()
  if (!live.value || w.value.phase !== 'shop') return
  const o = w.value.offers[i]
  if (!o || o.sold) return
  if (o.cost > w.value.gold) { emitLegionEvent({ type: 'buyBlocked', reason: 'gold' }); return }
  const next = cloneWorld()
  if (o.kind === 'relic') {
    next.relics = [...next.relics, o.relic!]
    next.gold -= o.cost
    next.offers[i]!.sold = true
    w.value = next
    emitLegionEvent({ type: 'relicBuy', relic: o.relic! })
    return
  }
  const b = next.bench.findIndex((x) => !x)
  const l = next.line.findIndex((x) => !x)
  if (b < 0 && l < 0) { emitLegionEvent({ type: 'buyBlocked', reason: 'full' }); return }
  const to = b >= 0 ? { zone: 'bench' as const, index: b } : { zone: 'line' as const, index: l }
  setAt(next, `${to.zone}-${to.index}`, { ...o.unit! })
  next.gold -= o.cost
  next.offers[i]!.sold = true
  w.value = next
  emitLegionEvent({ type: 'buy', unit: { ...o.unit! }, to, offerIndex: i })
}

const tapSlot = (key: string): void => {
  tap()
  if (!live.value || w.value.phase !== 'shop') return
  const here = unitAt(key)
  const from = selected.value
  if (!from) { if (here) selected.value = key; return }
  selected.value = null
  if (from === key) return
  const moving = unitAt(from)
  if (!moving) return
  const next = cloneWorld()
  if (here && here.family === moving.family && here.rank === moving.rank && here.rank < maxRank(here.family)) {
    const result = { family: here.family, rank: here.rank + 1 }
    setAt(next, key, result)
    setAt(next, from, null)
    w.value = next
    emitLegionEvent({ type: 'merge', result, at: locOf(key), discovered: true })
    return
  }
  setAt(next, key, moving)
  setAt(next, from, here)
  w.value = next
  const a = locOf(from)
  const b = locOf(key)
  emitLegionEvent({ type: 'move', from: a, to: b, swapped: !!here })
  if (a.zone === 'bench' && b.zone === 'line') emitLegionEvent({ type: 'place', unit: moving, to: b })
}

const rollOffers = (round: number): ShopOffer[] => {
  const fams = ['ember', 'frost', 'stone', 'sky'] as const
  const n = round <= 2 ? 3 : 4
  const out: ShopOffer[] = Array.from({ length: n }, (_, i) => uo(round * 10 + i, fams[(round + i * 3) % 4]!, round >= 3 ? 1 + ((round + i) % 2) : 1))
  if (round >= 3 && revealed.has('relics')) out.push(ro(round * 10 + 9, round === 3 ? 'warcry' : 'meteor'))
  return out
}

const tapFight = (): void => {
  tap()
  if (!live.value || w.value.phase !== 'shop' || !w.value.line.some(Boolean)) return
  w.value = { ...w.value, phase: 'battle' }
  emitLegionEvent({ type: 'fight', round: w.value.round, opponent: 'scripted' })
  if (w.value.round >= 2 && !revealed.has('speed')) setTimeout(() => popReveal('speed'), 2200)
  window.clearTimeout(battleTimer)
  battleTimer = window.setTimeout(() => {
    const win = w.value.round !== 3
    const next = { ...w.value, phase: 'recap' as RunPhase, wins: w.value.wins + (win ? 1 : 0) }
    w.value = next
    emitLegionEvent({ type: 'battleEnd', round: next.round, outcome: win ? 'win' : 'loss', boss: false })
    if (!win) emitLegionEvent({ type: 'lossForgiven' })
    if (win && !revealed.has('league')) setTimeout(() => popReveal('league'), 1400)
    if (next.round === 2 && !revealed.has('relics')) revealed.add('relics')
  }, 6500)
}

const closeRecap = (): void => {
  tap()
  if (!live.value || w.value.phase !== 'recap') return
  const round = w.value.round + 1
  w.value = { ...w.value, phase: 'shop', round, gold: goldForRound(round), offers: rollOffers(round) }
  emitLegionEvent({ type: 'recapClosed', round: round - 1 })
  emitLegionEvent({ type: 'shopOpen', round })
}

const tapSpeed = (): void => {
  tap()
  touchFeature('speed')
  w.value = { ...w.value, speed: w.value.speed === 2 ? 1 : 2 }
  emitLegionEvent({ type: 'battleSpeed', speed: w.value.speed })
}
const tapMeteor = (): void => { tap(); emitLegionEvent({ type: 'meteorCast' }) }
const tapReroll = (): void => {
  tap()
  touchFeature('reroll')
  if (!live.value || w.value.gold < 1) return
  w.value = { ...w.value, gold: w.value.gold - 1, offers: rollOffers(w.value.round + 7) }
  emitLegionEvent({ type: 'reroll', paidWith: 'gold' })
}
const tapFreeze = (i: number): void => {
  tap()
  touchFeature('freeze')
  const next = cloneWorld()
  const o = next.offers[i]
  if (!o) return
  o.frozen = !o.frozen
  w.value = next
  emitLegionEvent({ type: 'freeze', offerIndex: i, frozen: o.frozen })
}

// ── View helpers ────────────────────────────────────────────────────────────
const tierOf = (u: UnitRef): number => portraitTier(u.family, u.rank)
const famColor = (u: UnitRef | null | undefined): string => (u ? FAMILIES[u.family].color : 'transparent')
const traits = computed(() => [...familySlots(w.value.line).entries()].map(([family, slots]) => ({ family, slots })))
const relicIcon = (r: RelicId): string | null => artSrc(RELIC_ART[r])
const inBattle = computed(() => w.value.phase === 'battle')
const relicOfferIndex = computed(() => w.value.offers.findIndex((o) => o.kind === 'relic'))
const relicOffer = computed(() => w.value.offers[relicOfferIndex.value] ?? null)
const relicOfferIcon = computed(() => (relicOffer.value?.relic ? relicIcon(relicOffer.value.relic) : null))
const stripIcon = (i: number): string | null => {
  const r = w.value.relics[i]
  return r ? relicIcon(r) : null
}
const unitOffers = computed(() => w.value.offers.map((o, i) => ({ o, i })).filter((x) => x.o.kind === 'unit'))
const lineSlotStyle = (i: number): Record<string, string> => {
  const p = PLAYER_SLOT_POS[i]!
  return { left: `${p.x}%`, top: `${p.y}%` }
}
const ENEMY_TIERS = [3, 7, 9]
const meteorArt = computed(() => artSrc('meteor-button'))
const learnedList = computed(() => [...learnedLessons.value].join(' · ') || '—')

const onKey = (e: KeyboardEvent): void => { if (e.key === 'p') showPanel.value = !showPanel.value }

onMounted(() => {
  learnedBefore = [...learnedLessons.value]
  // Capture hook for the screenshot script (this view is DEV-only anyway).
  ;(window as unknown as { __lessonLab?: unknown }).__lessonLab = { show: showLesson, pop: popReveal, live: startLive, world: () => w.value }
  window.addEventListener('keydown', onKey)
  const q = route.query
  if (typeof q.lesson === 'string' && (LESSON_IDS as readonly string[]).includes(q.lesson)) {
    showLesson(q.lesson as LessonId, typeof q.variant === 'string' ? q.variant : undefined)
  } else if (typeof q.reveal === 'string') {
    popReveal(q.reveal as FeatureId)
  } else if (q.live === '1') {
    startLive()
  } else {
    showLesson('buy')
  }
  tickLessons()
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKey)
  window.clearTimeout(battleTimer)
  forceLesson(null)
  resetLessons(learnedBefore)
})

const FEATURES: FeatureId[] = ['speed', 'relics', 'codex', 'league', 'reroll', 'freeze', 'achievements', 'battlePass', 'dailyRewards', 'leaderboard', 'garrison']
const META: FeatureId[] = ['achievements', 'battlePass', 'dailyRewards', 'leaderboard', 'garrison']
const labWorld = (): LessonWorld | null => (quiet.value ? null : w.value)
</script>

<template lang="pug">
  div.lab-root
    div.lab
      //- ── HUD ──
      div.hud
        div.hearts(data-lesson="hearts")
          svg.heart(v-for="i in START_LIVES" :key="i" viewBox="0 0 24 22" :class="{ empty: i > w.lives }")
            path(d="M12 21 C5 15 1 11.5 1 7 C1 3.5 3.7 1 7 1 C9.2 1 11 2.2 12 4 C13 2.2 14.8 1 17 1 C20.3 1 23 3.5 23 7 C23 11.5 19 15 12 21 Z")
        div.wins
          div.pips(data-lesson="wins")
            span.pip(v-for="i in WINS_TO_CROWN" :key="i" :class="{ on: i <= w.wins }")
          svg.crown(viewBox="0 0 24 18")
            path(d="M2 16 L3 5 L8.5 10 L12 2 L15.5 10 L21 5 L22 16 Z")
        div.gold(data-lesson="gold")
          span.coin
          span.gold-n {{ w.gold }}
        div.league(v-if="visible('league')" data-lesson="league-badge" :class="{ 'reveal-pop reveal-fresh': fresh('league') }" @click="touchFeature('league')")
          span.league-gem
          span.league-n {{ w.wins }}

      //- ── Meta stack (earned buttons) ──
      div.meta-stack
        button.meta-btn(v-if="visible('codex')" data-lesson="codex-btn" :class="{ 'reveal-pop reveal-fresh': fresh('codex') }" @click="touchFeature('codex')")
          svg(viewBox="0 0 24 24"): path(d="M4 4h7a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4z M20 4h-7a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h7z")
        button.meta-btn(v-for="f in META" v-show="visible(f)" :key="f" :class="[`m-${f}`, { 'reveal-pop reveal-fresh': fresh(f) }]" @click="touchFeature(f)")
          span.meta-dot

      //- ── Arena ──
      div.arena(:class="{ battle: inBattle }" @click="closeRecap")
        div.arena-ground
        div.portal
        div.trait-chips(data-lesson="trait-chips")
          span.chip(v-for="t in traits" :key="t.family" :data-lesson="'trait-chip-' + t.family" :style="{ '--fc': FAMILIES[t.family].color }")
            span.chip-dot
            span.chip-n {{ t.slots.length }}
          span.chip.chip-empty(v-if="!traits.length")
        div.relic-strip(v-if="visible('relics')" data-lesson="relic-strip" :class="{ 'reveal-pop reveal-fresh': fresh('relics') }")
          span.relic-slot(v-for="i in 3" :key="i")
            img(v-if="stripIcon(i - 1)" :src="stripIcon(i - 1) ?? ''" alt="")
        div.line-slot(
          v-for="(u, i) in w.line" :key="'l' + i"
          :style="lineSlotStyle(i)" :data-lesson="`line-${i}`" :data-drop="`line-${i}`"
          :class="{ filled: !!u, sel: selected === `line-${i}` }"
          @click.stop="tapSlot(`line-${i}`)"
        )
          div.slot-ring(:style="{ '--fc': famColor(u) }")
          IngredientUnit.slot-unit(v-if="u" :tier="tierOf(u)")
        template(v-if="inBattle")
          div.enemy(v-for="(t, i) in ENEMY_TIERS" :key="'e' + i" :style="{ left: `${[62, 72, 82][i]}%`, top: `${[54, 34, 68][i]}%` }")
            IngredientUnit(:tier="t" still)
          button.speed-btn(v-if="visible('speed')" data-lesson="speed-btn" :class="{ 'reveal-pop reveal-fresh': fresh('speed'), on: w.speed === 2 }" @click.stop="tapSpeed")
            svg(viewBox="0 0 24 24"): path(d="M3 5l8 7-8 7z M12 5l8 7-8 7z")
          button.meteor-btn(v-if="w.relics.includes('meteor')" data-lesson="meteor-btn" @click.stop="tapMeteor")
            img(v-if="meteorArt" :src="meteorArt" alt="")
            span.meteor-fallback(v-else)
        div.recap(v-if="w.phase === 'recap'")

      //- ── Bench ──
      div.bench
        div.bench-slot(
          v-for="(u, i) in w.bench" :key="'b' + i"
          :data-lesson="`bench-${i}`" :data-drop="`bench-${i}`" :data-reveal-key="`bench-${i}`"
          :class="{ filled: !!u, sel: selected === `bench-${i}` }"
          :style="{ '--fc': famColor(u) }"
          @click="tapSlot(`bench-${i}`)"
        )
          IngredientUnit(v-if="u" :tier="tierOf(u)")

      //- ── Shop ──
      div.shop(data-lesson="shop-area" data-drop="sell")
        div.cards
          div.card(
            v-for="{ o, i } in unitOffers" :key="'c' + o.id"
            :data-lesson="`shop-card-${i}`" :data-drag-src="`shop-${i}`"
            :class="{ sold: o.sold, frozen: o.frozen, poor: o.cost > w.gold }"
            :style="{ '--fc': famColor(o.unit) }"
            @click="tapCard(i)"
          )
            IngredientUnit.card-unit(v-if="o.unit && !o.sold" :tier="tierOf(o.unit)")
            span.cost(v-if="!o.sold")
              span.coin.sm
              | {{ o.cost }}
            button.freeze(
              v-if="visible('freeze') && !o.sold" :data-lesson="`freeze-${i}`"
              :class="{ 'reveal-pop reveal-fresh': fresh('freeze'), on: o.frozen }" @click.stop="tapFreeze(i)"
            )
              svg(viewBox="0 0 24 24"): path(d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 4l3 3 3-3M9 20l3-3 3 3")
          div.card.relic-card(
            v-if="visible('relics') && relicOffer"
            data-lesson="shop-relic" :data-drag-src="`shop-${relicOfferIndex}`"
            :class="{ sold: relicOffer.sold, 'reveal-pop reveal-fresh': fresh('relics') }"
            @click="tapCard(relicOfferIndex)"
          )
            img.relic-img(v-if="!relicOffer.sold && relicOfferIcon" :src="relicOfferIcon" alt="")
            span.cost(v-if="!relicOffer.sold")
              span.coin.sm
              | {{ relicOffer.cost }}
        button.reroll(v-if="visible('reroll')" data-lesson="reroll-btn" :class="{ 'reveal-pop reveal-fresh': fresh('reroll') }" @click="tapReroll")
          svg(viewBox="0 0 24 24"): path(d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7")

      button.fight(data-lesson="fight-btn" :class="{ ready: w.line.some(Boolean) }" @click="tapFight")
        span FIGHT

    //- ── The layer under test ──
    LessonLayer(:world="labWorld" :rules="false" :visible="visible")

    //- ── Dev panel ──
    button.panel-toggle(@click="showPanel = !showPanel") {{ showPanel ? '×' : '☰' }}
    div.panel(v-if="showPanel")
      div.panel-row
        b Lessons
        span.muted now: {{ current }} · on screen: {{ activeLessonId ?? '—' }}
      div.panel-grid
        button(v-for="id in LESSON_IDS" :key="id" :class="{ act: current === id }" @click="showLesson(id)") {{ id }}
        button(@click="showLesson('hearts', 'forgiven')") hearts♥
      div.panel-row
        b Reveal pop
      div.panel-grid
        button(v-for="f in FEATURES" :key="f" @click="popReveal(f)") {{ f }}
      div.panel-row
        button.live(:class="{ act: live }" @click="startLive") ▶ live FTUE (real engine)
        span.muted learned: {{ learnedList }}
</template>

<style scoped lang="sass">
.lab-root
  position: fixed
  inset: 0
  background: radial-gradient(ellipse at 50% 30%, #1d2846 0%, #0c1120 58%, #060911 100%)
  color: #fff
  font-family: inherit
  overflow: hidden
  user-select: none
.lab
  position: relative
  height: 100%
  max-width: 520px
  margin: 0 auto
  display: flex
  flex-direction: column
  gap: 1.1vh
  padding: calc(env(safe-area-inset-top, 0px) + 1vh) 12px calc(env(safe-area-inset-bottom, 0px) + 1.4vh)
  box-sizing: border-box

// ── HUD ──
.hud
  display: flex
  align-items: center
  gap: 10px
  height: 34px
  flex: none
.hearts
  display: flex
  gap: 3px
  .heart
    width: 20px
    height: 18px
    fill: #ff4f6d
    filter: drop-shadow(0 1px 0 #7a0f24)
    &.empty
      fill: rgba(255, 255, 255, 0.14)
      filter: none
.wins
  display: flex
  align-items: center
  gap: 5px
  flex: 1
  justify-content: center
.pips
  display: flex
  gap: 3px
  .pip
    width: 9px
    height: 9px
    border-radius: 50%
    background: rgba(255, 255, 255, 0.16)
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.2)
    &.on
      background: radial-gradient(circle at 35% 30%, #fff5c9, #ffc233 60%, #c07800)
      box-shadow: 0 0 6px rgba(255, 190, 50, 0.8)
.crown
  width: 20px
  height: 15px
  fill: #ffc233
  opacity: 0.55
.gold
  display: flex
  align-items: center
  gap: 4px
  font-weight: 800
  font-size: 15px
.coin
  width: 16px
  height: 16px
  border-radius: 50%
  display: inline-block
  background: radial-gradient(circle at 35% 30%, #fffbe0 0 12%, #ffd34d 35%, #d98b00 75%)
  box-shadow: 0 0 0 1px #8a5400
  &.sm
    width: 11px
    height: 11px
.league
  display: flex
  align-items: center
  gap: 4px
  padding: 3px 8px 3px 4px
  border-radius: 99px
  background: rgba(255, 255, 255, 0.08)
  font-size: 12px
  font-weight: 800
.league-gem
  width: 16px
  height: 16px
  background: linear-gradient(135deg, #f3d9a4, #b0762a)
  clip-path: polygon(50% 0, 100% 35%, 80% 100%, 20% 100%, 0 35%)

.meta-stack
  flex: none
  height: 34px
  margin: -0.4vh 0
  display: flex
  justify-content: flex-end
  gap: 6px
.meta-btn
  width: 34px
  height: 34px
  border-radius: 12px
  border: 0
  background: linear-gradient(180deg, #2f3d66, #1b2440)
  box-shadow: 0 3px 0 #0d1326, inset 0 1px 0 rgba(255, 255, 255, 0.18)
  display: grid
  place-items: center
  svg
    width: 20px
    height: 20px
    fill: none
    stroke: #d6e2ff
    stroke-width: 2
.meta-dot
  width: 16px
  height: 16px
  border-radius: 5px
  background: #9bb3ff
.m-achievements .meta-dot
  background: #ffc233
  border-radius: 50%
.m-battlePass .meta-dot
  background: #b784ff
.m-dailyRewards .meta-dot
  background: #7dffb0
.m-leaderboard .meta-dot
  background: #8fd3ff
.m-garrison .meta-dot
  background: #ff9f5a

// ── Arena ──
.arena
  position: relative
  flex: 0 0 37%
  border-radius: 18px
  overflow: hidden
  background: linear-gradient(180deg, #243a5e 0%, #1d3a3a 55%, #20301f 100%)
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08), 0 8px 24px rgba(0, 0, 0, 0.35)
.arena-ground
  position: absolute
  left: 0
  right: 0
  bottom: 0
  height: 55%
  background: radial-gradient(ellipse at 30% 30%, rgba(120, 160, 90, 0.35), transparent 70%)
.portal
  position: absolute
  right: 6%
  top: 26%
  width: 26%
  height: 52%
  border-radius: 50%
  background: radial-gradient(ellipse, rgba(20, 8, 40, 0.8) 30%, rgba(120, 60, 220, 0.25) 60%, transparent 72%)
.trait-chips
  position: absolute
  left: 8px
  top: 8px
  display: flex
  gap: 4px
  min-width: 34px
  min-height: 24px
  z-index: 2
.chip
  display: flex
  align-items: center
  gap: 3px
  padding: 2px 7px 2px 4px
  border-radius: 99px
  background: rgba(10, 16, 30, 0.7)
  box-shadow: inset 0 0 0 1.5px var(--fc)
  font-size: 12px
  font-weight: 800
.chip-dot
  width: 12px
  height: 12px
  border-radius: 50%
  background: var(--fc)
.chip-empty
  width: 34px
  height: 24px
  padding: 0
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12)
.relic-strip
  position: absolute
  right: 8px
  top: 8px
  display: flex
  gap: 4px
  z-index: 2
.relic-slot
  width: 30px
  height: 30px
  border-radius: 9px
  background: rgba(10, 16, 30, 0.65)
  box-shadow: inset 0 0 0 1.5px rgba(255, 210, 110, 0.45)
  display: grid
  place-items: center
  img
    width: 26px
    height: 26px
.line-slot
  position: absolute
  width: 19%
  aspect-ratio: 1
  translate: -50% -50%
  border-radius: 50%
  z-index: 1
  .slot-ring
    position: absolute
    inset: 6%
    border-radius: 50%
    border: 2px dashed rgba(255, 255, 255, 0.28)
    background: radial-gradient(closest-side, rgba(255, 255, 255, 0.07), transparent)
  &.filled .slot-ring
    border: 2px solid color-mix(in srgb, var(--fc) 70%, transparent)
    background: radial-gradient(ellipse at 50% 85%, rgba(0, 0, 0, 0.35), transparent 60%)
  &.sel .slot-ring
    border-color: #fff
    box-shadow: 0 0 12px #fff
  .slot-unit
    position: absolute
    inset: 4%
.enemy
  position: absolute
  width: 15%
  aspect-ratio: 1
  translate: -50% -50%
  scale: -1 1
  filter: saturate(0.4) brightness(0.7) drop-shadow(0 0 4px rgba(160, 80, 255, 0.8))
.speed-btn, .meteor-btn
  position: absolute
  bottom: 8px
  width: 46px
  height: 46px
  border-radius: 50%
  border: 0
  z-index: 3
  display: grid
  place-items: center
.speed-btn
  right: 64px
  background: linear-gradient(180deg, #3a4a78, #1e2847)
  box-shadow: 0 3px 0 #0d1326
  svg
    width: 24px
    height: 24px
    fill: #ffd166
  &.on
    background: linear-gradient(180deg, #ffcf5a, #e39a00)
    svg
      fill: #3a2200
.meteor-btn
  right: 10px
  background: radial-gradient(circle at 35% 30%, #ffb070, #c2410c)
  box-shadow: 0 3px 0 #6b1d05
  img
    width: 40px
    height: 40px
.meteor-fallback
  width: 24px
  height: 24px
  border-radius: 50%
  background: radial-gradient(circle, #fff3c4, #ff7a2f)
.recap
  position: absolute
  inset: 0
  background: rgba(5, 8, 16, 0.25)

// ── Bench ──
.bench
  flex: none
  display: grid
  grid-template-columns: repeat(4, 1fr)
  gap: 8px
.bench-slot
  position: relative
  aspect-ratio: 1
  border-radius: 14px
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.07), rgba(255, 255, 255, 0.03))
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1)
  padding: 5%
  max-height: 11vh
  justify-self: center
  width: 100%
  box-sizing: border-box
  &.filled
    box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--fc) 55%, transparent), inset 0 -10px 18px color-mix(in srgb, var(--fc) 18%, transparent)
  &.sel
    box-shadow: inset 0 0 0 2px #fff, 0 0 12px rgba(255, 255, 255, 0.6)

// ── Shop ──
.shop
  flex: 1
  min-height: 0
  display: flex
  align-items: center
  gap: 8px
  padding: 8px
  border-radius: 16px
  background: rgba(255, 255, 255, 0.04)
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.06)
.cards
  flex: 1
  min-width: 0
  display: flex
  gap: 7px
  justify-content: center
  height: 100%
  max-height: 128px
.card
  position: relative
  flex: 1 1 0
  min-width: 0
  max-width: 88px
  border-radius: 13px
  background: linear-gradient(180deg, #34426e, #202a4a)
  box-shadow: 0 4px 0 #111831, inset 0 0 0 1.5px color-mix(in srgb, var(--fc) 60%, transparent), inset 0 1px 0 rgba(255, 255, 255, 0.2)
  display: flex
  flex-direction: column
  align-items: center
  justify-content: center
  padding: 6px 4px 18px
  &.sold
    opacity: 0.25
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1)
  &.poor .cost
    color: #ff8a8a
  &.frozen
    box-shadow: 0 4px 0 #111831, inset 0 0 0 2px #bfe9ff, inset 0 0 18px rgba(150, 220, 255, 0.45)
.card-unit
  width: 86%
  aspect-ratio: 1
.cost
  position: absolute
  bottom: 4px
  display: flex
  align-items: center
  gap: 3px
  font-weight: 900
  font-size: 13px
.freeze
  position: absolute
  top: -8px
  right: -8px
  width: 26px
  height: 26px
  border-radius: 50%
  border: 0
  background: #1b2a4a
  box-shadow: 0 0 0 1.5px #8fd3ff
  display: grid
  place-items: center
  svg
    width: 16px
    height: 16px
    stroke: #bfe9ff
    stroke-width: 2
    fill: none
    stroke-linecap: round
  &.on
    background: #8fd3ff
    svg
      stroke: #0c2a4a
.relic-card
  --fc: #ffd166
  background: linear-gradient(180deg, #4a3a6e, #2a1f45)
.relic-img
  width: 70%
  aspect-ratio: 1
.reroll
  flex: none
  width: 46px
  height: 46px
  border-radius: 14px
  border: 0
  background: linear-gradient(180deg, #3a4a78, #1e2847)
  box-shadow: 0 3px 0 #0d1326
  display: grid
  place-items: center
  svg
    width: 24px
    height: 24px
    fill: none
    stroke: #ffd166
    stroke-width: 2.4
    stroke-linecap: round
    stroke-linejoin: round

.fight
  flex: none
  align-self: center
  width: 62%
  height: 58px
  border: 0
  border-radius: 18px
  background: linear-gradient(180deg, #ffd166 0%, #ff9f1c 100%)
  box-shadow: 0 5px 0 #a65a00, inset 0 2px 0 rgba(255, 255, 255, 0.55)
  color: #4a2400
  font-weight: 900
  font-size: 24px
  letter-spacing: 0.06em
  opacity: 0.55
  &.ready
    opacity: 1

// ── Dev panel ──
.panel-toggle
  position: fixed
  left: 8px
  bottom: 8px
  z-index: 60
  width: 34px
  height: 34px
  border-radius: 10px
  border: 0
  background: rgba(0, 0, 0, 0.55)
  color: #fff
  font-size: 18px
.panel
  position: fixed
  left: 8px
  right: 8px
  bottom: 48px
  z-index: 60
  max-width: 560px
  margin: 0 auto
  max-height: 46vh
  overflow: auto
  padding: 8px
  border-radius: 12px
  background: rgba(8, 12, 22, 0.92)
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.5)
  font-size: 12px
.panel-row
  display: flex
  align-items: center
  gap: 8px
  margin: 4px 0
  flex-wrap: wrap
.panel-grid
  display: flex
  flex-wrap: wrap
  gap: 4px
  button
    padding: 4px 8px
    border-radius: 7px
    border: 0
    background: #26324f
    color: #dfe7ff
    font-size: 12px
    &.act
      background: #ffd166
      color: #3a2200
.live
  padding: 5px 10px
  border-radius: 7px
  border: 0
  background: #2d6a4f
  color: #fff
  &.act
    background: #52b788
.muted
  opacity: 0.6
</style>
