/**
 * Merge Legions — the META layer (meta workstream, plan §3.5): everything that
 * lives BETWEEN runs and around them.
 *
 *   • meta-only stats + the per-run ledger (`legion_meta`; core owns the
 *     `legion_stats` counters) from the event bus
 *   • battle-pass XP from legion events (`LEGION_XP_SOURCES`)
 *   • run-end rewards: war-chest gold per win + crown bonus, the 2× claim,
 *     early family / relic unlocks bought with war-chest gold
 *   • the between-runs interstitial (plays BEFORE the run-end screen, capped)
 *     and the shared interstitial clock's active-play tick
 *   • the global leaderboard: best trophies through the existing board stack
 *
 * MONETIZATION RULES (user playbook Phase 6 — each came from a portal QA
 * rejection):
 *   1. Every ad goes through `useAds` (`showMidgameAd` / `useReward().redeem`),
 *      which hard-stops music + kills in-flight SFX before the request and
 *      restarts music in its own `finally` (no-fill and throw included).
 *   2. The run-end interstitial is awaited BEFORE the run-end screen renders,
 *      the world frozen behind a modal hold. It waits on the shared ad gate
 *      (`isAdShowing`) for an ad some OTHER placement has in flight, and every
 *      await is capped: never-opened ≈ 6 s, opened-never-finished ≈ 60 s — so
 *      the screen ALWAYS appears.
 *   3. No interstitial during (or at the end of) the first run; only between
 *      runs; paced by the shared clock (`useBreakInterstitial`): this module
 *      ticks it with ACTIVE play seconds (shop + battle, not paused) and
 *      charges every run-end ad to it (`noteExternalInterstitial`).
 *   4. Rewarded buttons are gated by `useReward().rewardAvailable` (=
 *      `isRewardedReady` incl. the throttle, or coin mode).
 *   5. gameplayStart/Stop: the run-end screen takes a modal hold
 *      (`acquireModalOpen`) on the state machine's `ended` edge, so the existing
 *      gates (`useModalGameplayGate`, `usePortalGameplay`) stop gameplay once
 *      and restart it once when the next run starts.
 */
import { computed, reactive, ref, shallowRef, watch, type ComputedRef } from 'vue'
import useLegionRun from '@/use/useLegionRun'
import useEpicConfig from '@/use/useEpicConfig'
import useBattlePass, { LEGION_XP_SOURCES } from '@/use/useBattlePass'
import { onLegionEvent, type LegionEvent } from '@/game/legion/events'
import { leagueFor } from '@/game/legion/leagues'
import { FAMILIES, FAMILY_UNLOCK_ORDER, type BaseFamilyId, type FamilyId } from '@/game/legion/families'
import { RELIC_UNLOCK_ORDER, type RunEndSummary } from '@/game/legion/profile'
import { WINS_TO_CROWN } from '@/game/legion/constants'
import { FAMILY_UNLOCK_PRICE, RELIC_UNLOCK_PRICE } from '@/game/legion/armory'
import type { BossId, FeatureId, LegionProfile, RelicId, RunState } from '@/game/legion/types'
import {
  legionStats, legionMetaStats, legionProfileBlob, updateLegionStats, emptyRunLedger, type LegionRunLedger
} from '@/use/useLegionStats'
import { showMidgameAd } from '@/use/useAds'
import { isAdShowing, isGamePaused, isPlatformPaused, isVisibilityHidden, onGameSuspended } from '@/use/useGamePause'
import { noteRoundBattled, tickSpeedBoost } from '@/use/useBattleSpeed'
import { isBreakAdDue, noteExternalInterstitial, tickBreakInterstitial } from '@/use/useBreakInterstitial'
import { leaderboardEnabled, reportRun } from '@/use/useLeaderboard'
import { submitBestScore } from '@/platforms/leaderboard'
import { setSdkNameSource } from '@/use/usePlayerIdentity'
import { crazyPlayerName } from '@/use/useCrazyGames'
import { flushSaveNow } from '@/use/useSaveStatus'
import { isDebug } from '@/use/useMatch'

// ─── Economy (war-chest gold) ────────────────────────────────────────────────

/** War-chest gold per round win in a finished run. */
export const GOLD_PER_WIN = 12
/** Extra war-chest gold for the crown (10 wins). */
export const CROWN_BONUS = 100
/** A run that won nothing still pays a little — never a zero screen. */
export const MIN_RUN_GOLD = 5

/** Run-end war-chest payout (before the optional 2×). */
export const runRewardGold = (end: { crowned: boolean; wins: number }): number =>
  Math.max(MIN_RUN_GOLD, Math.max(0, Math.floor(end.wins)) * GOLD_PER_WIN + (end.crowned ? CROWN_BONUS : 0))

/** Early-unlock prices (war-chest gold). Families also unlock for free by
 *  runs / trophies (`profile.ts`); gold only buys time, never power in a run.
 *  Owned by the pure `armory.ts` (the reveal rules read them too); re-exported
 *  here so existing importers keep working. */
export { FAMILY_UNLOCK_PRICE, RELIC_UNLOCK_PRICE }

/** Coin-mode prices (`buffsCostCoins` builds replace every rewarded ad with a
 *  war-chest gold cost — `useReward`). A 2× costs half the base, so it is
 *  always a net gain; the in-run placements are priced to stay a choice. */
export const COIN_MODE_COST = {
  secondChance: 60,
  adReroll: 12,
  double: (base: number): number => Math.max(5, Math.ceil(base / 2))
} as const

// ─── Ad caps (playbook Phase 6 rule 2) ──────────────────────────────────────

/** An ad that never reports opening is treated as a no-fill after this. */
export const AD_NEVER_OPENED_MS = 6_000
/** An ad that opened but never finished is abandoned after this. */
export const AD_OPENED_MAX_MS = 60_000

const dlog = (...args: unknown[]): void => {
  if (isDebug.value) console.info('[legion-meta]', ...args)
}

/**
 * Detect that an ad actually OPENED. `useAds` flips `isAdShowing` before the
 * request (for the audio kill), so it cannot tell "opened" from "requested".
 * The signals an opened ad leaves behind: the portal's pause callback
 * (`isPlatformPaused` — CrazyGames / GamePix / Playgama / GD fire it on
 * open), the page losing visibility or focus (full-screen ad windows), or an
 * overlay node appended to `<body>` (in-page SDK containers). Returns a
 * disposer; `onOpen` fires at most once.
 */
const watchAdOpen = (onOpen: () => void): (() => void) => {
  let fired = false
  const fire = (): void => {
    if (fired) return
    fired = true
    onOpen()
  }
  const stops: (() => void)[] = []
  stops.push(watch([isPlatformPaused, isVisibilityHidden], ([p, h]) => { if (p || h) fire() }, { flush: 'sync' }))
  if (typeof window !== 'undefined') {
    const onBlur = (): void => fire()
    window.addEventListener('blur', onBlur)
    stops.push(() => window.removeEventListener('blur', onBlur))
    if (typeof MutationObserver !== 'undefined' && document.body) {
      const mo = new MutationObserver((records) => {
        for (const r of records) {
          for (const n of Array.from(r.addedNodes)) {
            // Our own coin VFX go into #app; an SDK overlay lands on <body>.
            if (n.nodeType === 1 && (n as Element).id !== 'app') { fire(); return }
          }
        }
      })
      mo.observe(document.body, { childList: true })
      stops.push(() => mo.disconnect())
    }
  }
  return () => { for (const s of stops) s() }
}

/**
 * Race `p` against the two caps. Resolves 'done' when `p` settles, 'capped'
 * when a cap fired first (the ad may still be in flight — the caller reveals
 * anyway). Never rejects.
 */
export const awaitAdCapped = async (
  p: Promise<unknown>,
  caps: { neverOpenedMs?: number; openedMaxMs?: number; alreadyOpen?: boolean } = {}
): Promise<'done' | 'capped'> => {
  const neverOpenedMs = caps.neverOpenedMs ?? AD_NEVER_OPENED_MS
  const openedMaxMs = caps.openedMaxMs ?? AD_OPENED_MAX_MS
  // Held in one object so the callbacks' assignments survive TS narrowing.
  const h: {
    opened: boolean
    short: ReturnType<typeof setTimeout> | null
    long: ReturnType<typeof setTimeout> | null
    stopWatch: (() => void) | null
  } = { opened: !!caps.alreadyOpen, short: null, long: null, stopWatch: null }
  try {
    return await new Promise<'done' | 'capped'>((resolve) => {
      p.then(() => resolve('done'), () => resolve('done'))
      h.long = setTimeout(() => resolve('capped'), openedMaxMs)
      if (!h.opened) {
        h.short = setTimeout(() => { if (!h.opened) resolve('capped') }, neverOpenedMs)
        h.stopWatch = watchAdOpen(() => {
          h.opened = true
          if (h.short) { clearTimeout(h.short); h.short = null }
        })
      }
    })
  } finally {
    if (h.short) clearTimeout(h.short)
    if (h.long) clearTimeout(h.long)
    h.stopWatch?.()
  }
}

/** Wait for an ad some OTHER placement has in flight (the shared gate), capped. */
export const waitForAdGate = async (): Promise<void> => {
  if (!isAdShowing.value) return
  const h: { stop: (() => void) | null } = { stop: null }
  const cleared = new Promise<void>((resolve) => {
    h.stop = watch(isAdShowing, (v) => { if (!v) resolve() }, { flush: 'sync' })
  })
  try {
    await awaitAdCapped(cleared)
  } finally {
    h.stop?.()
  }
}

/** Is the between-runs interstitial owed at the end of THIS run? Pure over its
 *  inputs so the rule is pinned by tests. */
export const runEndAdEligible = (o: { runIndex: number; due: boolean }): boolean =>
  o.runIndex > 1 && o.due

/**
 * The between-runs interstitial. Resolves when the run-end screen may appear:
 * after any in-flight ad cleared, and after our own ad played / no-filled /
 * hit a cap. Called by `RunEndModal` on the `ended` edge while the world is
 * frozen behind its modal hold. Never rejects.
 */
export const playRunEndInterstitial = async (runIndex: number): Promise<'played' | 'skipped' | 'capped'> => {
  try {
    await waitForAdGate()
    if (!runEndAdEligible({ runIndex, due: isBreakAdDue() })) {
      dlog('run-end interstitial skipped', { runIndex })
      return 'skipped'
    }
    // Charge it to the shared clock BEFORE the request so a concurrent
    // placement can't double up inside the portal's rate-limit window.
    noteExternalInterstitial()
    dlog('▶ run-end interstitial')
    const r = await awaitAdCapped(showMidgameAd())
    dlog('⏹ run-end interstitial', r)
    return r === 'done' ? 'played' : 'capped'
  } catch (e) {
    console.warn('[legion-meta] run-end interstitial failed — revealing', e)
    return 'skipped'
  }
}

// ─── Run-end view ────────────────────────────────────────────────────────────

export interface RunEndUnlock { kind: 'family' | 'relic' | 'feature'; id: string }

export interface RunEndView {
  runId: string
  runIndex: number
  crowned: boolean
  wins: number
  rounds: number
  trophiesBefore: number
  trophiesAfter: number
  gold: number
  claimed: null | { gold: number; doubled: boolean }
  unlocks: RunEndUnlock[]
  /** Tiers discovered this run (codex progress line). */
  discovered: number
  preview?: boolean
}

/** Features worth a card on the run-end screen (in display order). */
const CARD_FEATURES: readonly FeatureId[] = [
  'codex', 'league', 'relics', 'reroll', 'sell', 'freeze', 'speed',
  'garrison', 'armory', 'battlePass', 'leaderboard', 'achievements', 'dailyRewards'
]

/** Estimate the trophies a run started with when the ledger missed the start
 *  (the run began before this layer was installed). Mirrors `profile.ts`:
 *  +1 per win live, +5 crown / −2 under 3 wins at the end. */
export const estimateTrophiesAtStart = (trophiesNow: number, wins: number, ended: boolean): number => {
  let d = Math.max(0, wins)
  if (ended) d += wins >= WINS_TO_CROWN ? 5 : wins < 3 ? -2 : 0
  return Math.max(0, trophiesNow - d)
}

export const buildRunEndView = (
  run: RunState,
  profile: LegionProfile,
  ledger: LegionRunLedger,
  summary?: Pick<RunEndSummary, 'newFamilies' | 'newRelics'> | null
): RunEndView => {
  const end = run.end ?? { crowned: run.wins >= WINS_TO_CROWN, wins: run.wins, rounds: run.history.length }
  const sameRun = ledger.runId === run.runId
  const before = sameRun && ledger.trophiesAtStart !== null
    ? ledger.trophiesAtStart
    : estimateTrophiesAtStart(profile.trophies, end.wins, true)
  const unlocks: RunEndUnlock[] = []
  // Families / relics: core's run-end summary when it is in memory, else the
  // ledger's before/after diff (a reload onto the run-end screen). Bought
  // early unlocks are the player's purchase, not this run's reward.
  const bought = sameRun ? ledger.boughtUnlocks : []
  const families = summary
    ? summary.newFamilies
    : sameRun ? profile.unlockedFamilies.filter((f) => !ledger.familiesAtStart.includes(f)) : []
  const relics = summary
    ? summary.newRelics
    : sameRun ? profile.unlockedRelics.filter((r) => !ledger.relicsAtStart.includes(r)) : []
  for (const f of families) if (!bought.includes(`family:${f}`)) unlocks.push({ kind: 'family', id: f })
  for (const r of relics) if (!bought.includes(`relic:${r}`)) unlocks.push({ kind: 'relic', id: r })
  if (sameRun) for (const f of CARD_FEATURES) if (ledger.revealed.includes(f)) unlocks.push({ kind: 'feature', id: f })
  return {
    runId: run.runId,
    runIndex: run.runIndex,
    crowned: end.crowned,
    wins: end.wins,
    rounds: end.rounds,
    trophiesBefore: before,
    trophiesAfter: profile.trophies,
    gold: runRewardGold(end),
    claimed: sameRun ? ledger.claimed : null,
    unlocks,
    discovered: sameRun ? ledger.discovered.length : 0
  }
}

/** The next early-unlock offers: first locked family and first locked relic. */
export const earlyUnlockOffers = (profile: LegionProfile): { kind: 'family' | 'relic'; id: FamilyId | RelicId; price: number }[] => {
  const out: { kind: 'family' | 'relic'; id: FamilyId | RelicId; price: number }[] = []
  const fam = FAMILY_UNLOCK_ORDER.find((f) => !profile.unlockedFamilies.includes(f))
  if (fam) out.push({ kind: 'family', id: fam, price: FAMILY_UNLOCK_PRICE[fam] })
  const rel = RELIC_UNLOCK_ORDER.find((r) => !profile.unlockedRelics.includes(r))
  if (rel) out.push({ kind: 'relic', id: rel, price: RELIC_UNLOCK_PRICE[rel] })
  return out
}

/**
 * The codex button's tease (GDD §7): the next undiscovered form of the
 * player's most-used family (by units bought / merged), falling through to
 * the next family when that one is complete. Null when everything unlocked is
 * discovered.
 */
export const codexTeaseTier = (
  profile: Pick<LegionProfile, 'discovered' | 'unlockedFamilies'>,
  familyUse: Partial<Record<FamilyId, number>>
): number | null => {
  const found = new Set(profile.discovered)
  const fams = [...profile.unlockedFamilies].sort((a, b) => (familyUse[b] ?? 0) - (familyUse[a] ?? 0))
  for (const f of fams) {
    const next = FAMILIES[f].forms.find((tier) => !found.has(tier))
    if (next !== undefined) return next
  }
  return null
}

// ─── DEV preview (screenshots / QA without playing a whole run) ──────────────

export const metaPreview = reactive<{ runEnd: RunEndView | null }>({ runEnd: null })

// ─── Singleton install ───────────────────────────────────────────────────────

let installed = false
const stopFns: (() => void)[] = []

const bossOf = (run: RunState | null | undefined): BossId | null => {
  const b = run?.opponent?.banner
  return b && b.kind === 'boss' ? b.boss : null
}

/**
 * Wire the meta layer once (idempotent). Called from the meta components'
 * setup — the scene mounts them at boot, which is after the save hydrate.
 */
export const installLegionMeta = (): void => {
  if (installed) return
  installed = true
  const legion = useLegionRun()
  const { awardXp } = useBattlePass()

  // Ledger: key it to the run id so a new run (startNextRun, a fresh profile's
  // first run, a resumed run from before this layer existed) always gets one.
  const ensureLedger = (): void => {
    const run = legion.run.value
    if (!run) return
    if (legionMetaStats.value.run.runId === run.runId) return
    const p = legion.profile.value
    updateLegionStats((x) => {
      x.run = {
        ...emptyRunLedger(),
        runId: run.runId,
        // Round wins pay +1 trophy live (profile.ts), so a run caught mid-way
        // started `wins` trophies ago; an already-ended one also carries the
        // end adjustment.
        trophiesAtStart: run.phase === 'ended'
          ? estimateTrophiesAtStart(p.trophies, run.wins, true)
          : Math.max(0, p.trophies - run.wins),
        bestTrophiesAtStart: p.bestTrophies,
        familiesAtStart: [...p.unlockedFamilies],
        relicsAtStart: [...p.unlockedRelics]
      }
    })
  }
  ensureLedger()
  stopFns.push(watch(() => legion.run.value?.runId, ensureLedger))

  // Core counts battles / wins / merges / crowns / streaks in `legion_stats`;
  // this layer only adds what core does not track, plus the battle-pass XP.
  const onEvent = (e: LegionEvent): void => {
    switch (e.type) {
      case 'runStart':
        if (!e.resumed) ensureLedger()
        break
      case 'buy':
        updateLegionStats((s) => { s.familyUse[e.unit.family] = (s.familyUse[e.unit.family] ?? 0) + 1 })
        break
      case 'merge':
        updateLegionStats((s) => { s.familyUse[e.result.family] = (s.familyUse[e.result.family] ?? 0) + 2 })
        awardXp(LEGION_XP_SOURCES.merge)
        break
      case 'reroll':
        if (e.paidWith === 'ad') updateLegionStats((s) => { s.adRerolls++ })
        break
      case 'relicBuy':
        updateLegionStats((s) => { s.relicsBought++ })
        break
      case 'soulPact':
        updateLegionStats((s) => { s.soulPacts++ })
        break
      case 'meteorCast':
        updateLegionStats((s) => { s.meteorCasts++ })
        break
      case 'discover':
        ensureLedger()
        updateLegionStats((s) => { if (!s.run.discovered.includes(e.tier)) s.run.discovered.push(e.tier) })
        awardXp(LEGION_XP_SOURCES.discover)
        break
      case 'featureRevealed':
        ensureLedger()
        updateLegionStats((s) => { if (!s.run.revealed.includes(e.feature)) s.run.revealed.push(e.feature) })
        break
      case 'battleEnd': {
        if (!e.showOff) noteRoundBattled()
        if (e.outcome !== 'win' || e.showOff) break
        const boss = e.boss ? bossOf(legion.run.value) : null
        const trait4 = legion.lineTraits.value.some((t) => t.level === 4)
        if (trait4 || boss) {
          updateLegionStats((s) => {
            if (trait4) s.trait4Wins++
            if (boss && !s.bossesBeaten.includes(boss)) s.bossesBeaten.push(boss)
          })
        }
        awardXp(LEGION_XP_SOURCES.win + (e.boss ? LEGION_XP_SOURCES.boss : 0))
        break
      }
      case 'runEnd':
        awardXp(LEGION_XP_SOURCES.run + (e.crowned ? LEGION_XP_SOURCES.crown : 0))
        void flushSaveNow()
        break
      default:
        break
    }
  }
  stopFns.push(onLegionEvent(onEvent))

  installBreakClock(legion)
  installTrophyLeaderboard(legion)
  installDevHooks()
}

// ─── Shared interstitial clock: ACTIVE play seconds ─────────────────────────

let clockTimer: ReturnType<typeof setInterval> | null = null
const installBreakClock = (legion: ReturnType<typeof useLegionRun>): void => {
  if (clockTimer || typeof window === 'undefined') return
  clockTimer = setInterval(() => {
    const phase = legion.phase.value
    if ((phase === 'shop' || phase === 'battle') && !isGamePaused.value) tickBreakInterstitial(1)
    // A switched-on 2× runs off in the shop and the recap too (the battle drains per frame).
    if ((phase === 'shop' || phase === 'recap') && !isGamePaused.value) tickSpeedBoost(1000)
  }, 1000)
}

// ─── Global leaderboard: best trophies ──────────────────────────────────────

/** The run composable once the layer is installed (a shallow ref so the
 *  computeds below re-evaluate the moment it lands). */
const legionApi = shallowRef<ReturnType<typeof useLegionRun> | null>(null)

/** The score the board ranks: best trophies, 0 = not on the board yet. */
export const rankedTrophies: ComputedRef<number> = computed(() =>
  Math.max(0, (legionApi.value?.profile.value ?? legionProfileBlob.value).bestTrophies))

const installTrophyLeaderboard = (legion: ReturnType<typeof useLegionRun>): void => {
  legionApi.value = legion
  const flair = (): number => new Set(legion.profile.value.discovered).size
  // Platform boards (Yandex / Playgama / GamePix) — personal records only.
  stopFns.push(watch(rankedTrophies, (v) => { if (v > 0) submitBestScore(v) }, { immediate: true }))
  if (!leaderboardEnabled) return
  // CrazyGames hands over a username; other builds use the generated name.
  setSdkNameSource(() => crazyPlayerName.value)
  const report = (force: boolean): void => {
    const best = rankedTrophies.value
    if (best <= 0) return
    // Never awaited: the board is a decoration (see useLeaderboard's header).
    void reportRun(best, flair(), { force })
  }
  report(false)
  stopFns.push(watch(rankedTrophies, () => report(false)))
  stopFns.push(onLegionEvent((e) => { if (e.type === 'runEnd') report(true) }))
  stopFns.push(onGameSuspended(() => report(true)))
}

// ─── Composable ──────────────────────────────────────────────────────────────

const busyUnlock = ref(false)

export default function useLegionMeta() {
  installLegionMeta()
  const legion = useLegionRun()
  const { coins, addCoins, spendCoins } = useEpicConfig()

  const runEndView = computed<RunEndView | null>(() => {
    if (metaPreview.runEnd) return metaPreview.runEnd
    const run = legion.run.value
    if (!run || run.phase !== 'ended') return null
    return buildRunEndView(run, legion.profile.value, legionMetaStats.value.run, legion.lastRunEnd.value)
  })

  /** Pay the run-end reward (idempotent per run). Returns the gold paid, 0 if
   *  already claimed. `doubled` only after a GRANTED rewarded ad / coin spend. */
  const claimRunRewards = (doubled: boolean): number => {
    const view = runEndView.value
    if (!view || view.claimed) return 0
    const gold = view.gold * (doubled ? 2 : 1)
    if (view.preview) {
      metaPreview.runEnd = { ...view, claimed: { gold, doubled } }
      addCoins(gold)
      return gold
    }
    updateLegionStats((s) => { if (s.run.runId === view.runId) s.run.claimed = { gold, doubled } })
    addCoins(gold)
    void flushSaveNow()
    return gold
  }

  const unlockOffers = computed(() => earlyUnlockOffers(legion.profile.value))

  /** Buy an early unlock with war-chest gold (core records it on the profile). */
  const buyEarlyUnlock = (kind: 'family' | 'relic', id: FamilyId | RelicId): boolean => {
    if (busyUnlock.value) return false
    const price = kind === 'family' ? FAMILY_UNLOCK_PRICE[id as BaseFamilyId] : RELIC_UNLOCK_PRICE[id as RelicId]
    if (!(price > 0) || coins.value < price) return false
    busyUnlock.value = true
    try {
      if (!spendCoins(price)) return false
      const ok = kind === 'family' ? legion.unlockFamily(id as FamilyId) : legion.unlockRelic(id as RelicId)
      if (!ok) { addCoins(price); return false }
      updateLegionStats((s) => { s.run.boughtUnlocks.push(`${kind}:${id}`) })
      void flushSaveNow()
      return true
    } finally {
      busyUnlock.value = false
    }
  }

  const league = computed(() => leagueFor(legion.profile.value.trophies))

  return {
    legion,
    stats: legionStats,
    runEndView,
    claimRunRewards,
    unlockOffers,
    buyEarlyUnlock,
    league,
    coins
  }
}

// ─── DEV hooks (dead-code-eliminated from every production build) ──────────

const installDevHooks = (): void => {
  if (!import.meta.env.DEV || typeof window === 'undefined') return
  const w = window as unknown as Record<string, unknown>
  const prev = (w.__legionMeta ?? {}) as Record<string, unknown>
  w.__legionMeta = {
    ...prev,
    /** Show the run-end screen with fake data: `__legionMeta.previewRunEnd({ crowned: true })`. */
    previewRunEnd: (o: Partial<RunEndView> = {}) => {
      const crowned = o.crowned ?? true
      const wins = o.wins ?? (crowned ? 10 : 6)
      metaPreview.runEnd = {
        runId: 'preview',
        runIndex: 2,
        crowned,
        wins,
        rounds: o.rounds ?? (crowned ? 12 : 11),
        trophiesBefore: o.trophiesBefore ?? 24,
        trophiesAfter: o.trophiesAfter ?? (24 + wins + (crowned ? 5 : 0)),
        gold: runRewardGold({ crowned, wins }),
        claimed: null,
        unlocks: o.unlocks ?? [{ kind: 'family', id: 'curio' }, { kind: 'relic', id: 'reviveGuard' }, { kind: 'feature', id: 'leaderboard' }],
        discovered: o.discovered ?? 3,
        preview: true,
        ...o
      }
    },
    closePreview: () => { metaPreview.runEnd = null },
    /** Open the global board modal (live-board builds only). */
    openBoard: () => { void import('@/use/useLeaderboard').then((m) => { m.leaderboardOpen.value = true }) },
    stats: () => legionStats.value,
    /** The live run composable (QA scripts drive whole runs through it). */
    legion: useLegionRun()
  }
}

/** Test-only. */
export const __resetLegionMetaInstall = (): void => {
  for (const s of stopFns.splice(0)) s()
  if (clockTimer) clearInterval(clockTimer)
  clockTimer = null
  installed = false
  metaPreview.runEnd = null
}
