<script setup lang="ts">
/**
 * LegionArena — the arena half of the Merge Legions scene. SELF-DRIVING
 * (game-implementation-plan.md §3.2c): no props, it reads `useLegionRun()`.
 *
 *   shop    → the player's line stands in its five slots (LineView — the drop
 *             targets of §3.3), the portal sleeps in the fog; on boss rounds a
 *             boss silhouette looms inside it.
 *   battle  → `createBattle(battleInit)` (once per run + round), the portal
 *             intro, the fight at 1× / 2× (frozen by `isGamePaused`), meteor
 *             taps forwarded to `recordMeteor`, the result banner, then
 *             `finishBattle(result)` — exactly once.
 *   recap   → the final frame holds.
 *   shop    → survivors walk back to their slots, the fallen rise in theirs,
 *             the opponent withdraws into the portal; then the line view.
 *
 * A reload that lands in `battle` replays the fight from t = 0 (with the
 * run's recorded meteor inputs, so the deterministic outcome cannot change);
 * one that lands in `recap` rebuilds the final frame silently.
 */
import { ref, shallowRef, computed, watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import ArenaFilters from '@/components/legion/arena/ArenaFilters.vue'
import ArenaBackdrop from '@/components/legion/arena/ArenaBackdrop.vue'
import LineView from '@/components/legion/arena/LineView.vue'
import EnemyPreview from '@/components/legion/arena/EnemyPreview.vue'
import RivalBanner from '@/components/legion/RivalBanner.vue'
import BattleView from '@/components/legion/arena/BattleView.vue'
import { createBattleFn, useLegionRunFn } from '@/components/legion/arena/arenaSources'
import { heroSlot } from '@/use/evolutionPath'
import type { ArenaBattle, ArenaBattleInit, ArenaOpponent, PortalState } from '@/components/legion/arena/arenaTypes'
import { bossForRound } from '@/components/legion/arena/arenaLook'
import { leagueFor, arenaArtKey } from '@/game/legion/leagues'
import { isBossRound } from '@/game/legion/constants'
import { bossFor } from '@/game/legion/bots'
import { arenaCamera, cameraTransform } from '@/use/useArenaCamera'
import { emitLegionEvent } from '@/game/legion/events'
import type { BattleInput, BattleResult, BossId, LegionUnit } from '@/game/legion/types'
import { isGamePaused } from '@/use/useGamePause'
import { featureVisible, featureFresh, markFeatureSeen } from '@/use/useFeatureReveal'
import useSounds from '@/use/useSound'
import { FOURTH_UP } from '@/use/legionSfxPitch'
import { speedPref, selectBattleSpeed, refreshBattleSpeed, type BattleSpeed } from '@/use/useBattleSpeed'

const emit = defineEmits<{
  /** The fight's result banner is about to go: the scene may move back to its shop shape, before the recap opens. */
  (e: 'wrapUp'): void
}>()

const { t, te } = useI18n()
const runApi = useLegionRunFn ? useLegionRunFn() : null

const rootEl = ref<HTMLElement | null>(null)
const battleView = ref<InstanceType<typeof BattleView> | null>(null)

// ─── Run state (tolerant while core is still being built) ───────────────────
const phase = computed(() => runApi?.phase.value ?? 'shop')
const round = computed(() => runApi?.round.value ?? 1)
const line = computed<readonly (LegionUnit | null)[]>(() => runApi?.line.value ?? [])
const mergeTargets = computed(() => runApi?.mergeTargets?.value ?? null)
const trophies = computed(() => runApi?.profile.value.trophies ?? 0)
const bossRound = computed(() => isBossRound(round.value))
const artKey = computed(() => arenaArtKey(leagueFor(trophies.value).index, bossRound.value))
// The boss now stands in front of the portal during the shop (EnemyPreview); the
// silhouette inside the rift stays only as the fallback when no preview shows.
const showPreview = computed(() => phase.value === 'shop')
const silhouette = computed<BossId | null>(() => (bossRound.value && phase.value === 'shop' && !showPreview.value ? bossForRound(round.value) : null))

const opponent = computed<ArenaOpponent | null>(() => {
  const o = runApi?.run.value.opponent
  if (!o) return null
  const boss: BossId | null = o.banner.kind === 'boss' ? o.banner.boss : null
  let name = o.name
  if (o.nameIsKey) {
    if (te(o.name)) name = t(o.name)
    else if (boss && te(`legionData.bosses.${boss}`)) name = t(`legionData.bosses.${boss}`)
  }
  return { source: o.source, name, trophies: o.trophies, boss, banner: o.banner }
})

// ─── Battle speed (revealed from the 2nd battle, remembered) ────────────────
// The pick and the 2× bank live in `useBattleSpeed` (2× is a rewarded video on
// ad builds — owner decision 2026-12-13).
const showSpeed = computed(() => featureVisible('speed'))
const speed = computed(() => (showSpeed.value ? speedPref.value : 1))
const { playSound } = useSounds()
const onPickSpeed = async (want: BattleSpeed): Promise<void> => {
  if (want === speedPref.value) return
  const got = await selectBattleSpeed(want)
  if (got !== want) return
  // The same tap as every other control; 2× answers a fourth higher (A → D).
  playSound('ui-tap', 0.025, speedPref.value === 2 ? FOURTH_UP : 1)
  emitLegionEvent({ type: 'battleSpeed', speed: speedPref.value })
  markFeatureSeen('speed')
}

// ─── Battle lifecycle ────────────────────────────────────────────────────────
const view = ref<'line' | 'battle'>('line')
const battle = shallowRef<ArenaBattle | null>(null)
const battleKey = ref<string | null>(null)
const hold = ref(false)
const replay = shallowRef<BattleInput[]>([])
const meteorLocked = ref(false)
/** The show-off prologue's fight: its one-time meteor is coached (BattleView). */
const showOffFight = computed(() => !!runApi?.run.value.showOff)
// Idea 7 (0.6.1 analysis, owner 2026-12-21, an "unsure" experiment): the round-5 boss stands as a
// dark shape inside the rift behind every round-1–4 fight; in the first run's round 3 it steps
// forward for a second with a roar (BOSS_STEP_AT s into the fight).
const TEASE_UNTIL_ROUND = 4
const BOSS_STEP_ROUND = 3
const BOSS_STEP_AT_MS = 1600
const teaseBoss = computed<BossId | null>(() => {
  const r = runApi?.run.value
  if (!r || r.showOff || r.round > TEASE_UNTIL_ROUND || (phase.value !== 'battle' && phase.value !== 'recap')) return null
  return bossFor(r.runIndex, 5)
})
const teaseStep = ref(false)
let stepTimer = 0
watch([phase, round] as const, ([ph, rd]) => {
  window.clearTimeout(stepTimer)
  teaseStep.value = false
  const r = runApi?.run.value
  if (ph !== 'battle' || rd !== BOSS_STEP_ROUND || !r || r.runIndex !== 1 || r.showOff) return
  stepTimer = window.setTimeout(() => {
    if (phase.value !== 'battle') return
    teaseStep.value = true
    playSound('boss-incoming', 0.05)
    emitLegionEvent({ type: 'bossTease', round: rd, kind: 'step' })
    stepTimer = window.setTimeout(() => { teaseStep.value = false }, 1100)
  }, BOSS_STEP_AT_MS)
}, { immediate: true })
onBeforeUnmount(() => window.clearTimeout(stepTimer))

/** The win push-in moves the painted ground with the battle world (useArenaCamera). */
const camStyle = computed(() => {
  const tf = cameraTransform(arenaCamera.value)
  return tf ? { transform: tf, transition: 'transform 0.3s cubic-bezier(0.2, 0.9, 0.3, 1)' } : { transition: 'transform 0.35s cubic-bezier(0.2, 0.8, 0.3, 1)' }
})

/** #18: the line slot of this shop's freshly merged unit — its first hit is a hero beat. */
const heroBeatSlot = computed(() => (runApi ? heroSlot(runApi.run.value) : null))
const portal = ref<PortalState>('dormant')
let finishedKey: string | null = null
let returning: Promise<void> | null = null

const keyOf = (): string | null => {
  const r = runApi?.run.value
  return r ? `${r.runId}:${r.round}` : null
}

const startBattle = (key: string, init: ArenaBattleInit, holdFinal: boolean): void => {
  if (!createBattleFn) return
  const inputs = [...(runApi?.run.value.battleInputs ?? [])]
  let b: ArenaBattle
  try {
    b = createBattleFn(init, inputs.length ? inputs : undefined)
  } catch (err) {
    console.error('[legion-arena] createBattle failed', err)
    return
  }
  refreshBattleSpeed()
  replay.value = inputs
  meteorLocked.value = inputs.some((i) => i.action === 'meteor')
  hold.value = holdFinal
  // In recap the run already knows this result — never report it twice.
  finishedKey = holdFinal ? key : null
  battleKey.value = key
  battle.value = b
  view.value = 'battle'
  // DEV: the video seam (src/dev/videoSeam.ts) watches the live fight to time its cuts.
  if (import.meta.env.DEV) (window as unknown as { __videoBattleHook?: (b: unknown) => void }).__videoBattleHook?.(b)
}

const returnToLine = (): Promise<void> => {
  if (returning) return returning
  const bv = battleView.value
  returning = (bv ? bv.walkBack() : Promise.resolve()).then(() => {
    view.value = 'line'
    battle.value = null
    battleKey.value = null
    portal.value = 'dormant'
    returning = null
  })
  return returning
}

watch(
  [phase, () => runApi?.battleInit.value ?? null] as const,
  ([ph, init]) => {
    if ((ph === 'battle' || ph === 'recap') && init) {
      const key = keyOf()
      // Guard: one battle per run + round, however often the watcher fires.
      if (key && key !== battleKey.value) startBattle(key, init, ph === 'recap')
    } else if ((ph === 'shop' || ph === 'ended') && view.value === 'battle') {
      void returnToLine()
    }
  },
  { immediate: true }
)

// The result is final ≈ 2 s before the run is told (bullet time, banner). The recap is worked out and built in that
// time, out of sight, so it only has to open (owner 2026-12-29). In an idle moment: never on the killing blow's frame.
const PREPARE_IDLE_MS = 500
let cancelPrepare: (() => void) | null = null
const onDecided = (result: BattleResult): void => {
  const key = battleKey.value
  cancelPrepare?.()
  const run = (): void => {
    cancelPrepare = null
    if (key && key === battleKey.value) runApi?.prepareRecap(result)
  }
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(run, { timeout: PREPARE_IDLE_MS })
    cancelPrepare = () => window.cancelIdleCallback(id)
  } else {
    const id = window.setTimeout(run, 150)
    cancelPrepare = () => window.clearTimeout(id)
  }
}
onBeforeUnmount(() => cancelPrepare?.())
const onWrapUp = (): void => {
  if (runApi && !showOffFight.value && phase.value === 'battle') emit('wrapUp')
}

const onFinished = (result: BattleResult): void => {
  const key = battleKey.value
  if (!runApi || !key || finishedKey === key || phase.value !== 'battle') return
  finishedKey = key
  runApi.finishBattle(result)
}

const onMeteorCast = (input: BattleInput): void => {
  runApi?.recordMeteor(input)
}

const onPortal = (s: PortalState): void => {
  portal.value = s
}

defineExpose({ rootEl })
</script>

<template lang="pug">
  div.legion-arena(ref="rootEl" :class="'legion-arena--' + view")
    ArenaFilters
    ArenaBackdrop.la-cam(:art-key="artKey" :portal="portal" :boss="bossRound" :boss-silhouette="silhouette" :boss-tease="teaseBoss" :tease-step="teaseStep" :style="camStyle")
    template(v-if="view === 'line'")
      EnemyPreview(v-if="showPreview" :key="'ep-' + round")
      LineView(:line="line" :merge-targets="mergeTargets")
      div.arena-rival(v-if="showPreview")
        RivalBanner(:key="'rb-' + round")
    BattleView(
      v-else-if="battle"
      ref="battleView"
      :key="battleKey ?? 'battle'"
      :battle="battle"
      :speed="speed"
      :paused="isGamePaused"
      :opponent="opponent"
      :factory="createBattleFn"
      :replay="replay"
      :hold="hold"
      :show-speed="showSpeed"
      :speed-fresh="featureFresh('speed')"
      :meteor-locked="meteorLocked"
      :meteor-coach="showOffFight"
      :hero-slot="hold ? null : heroBeatSlot"
      @decided="onDecided"
      @wrap-up="onWrapUp"
      @finished="onFinished"
      @portal="onPortal"
      @pick-speed="onPickSpeed"
      @meteor-cast="onMeteorCast"
    )
</template>

<style scoped lang="sass">
.legion-arena
  position: relative
  width: 100%
  height: 100%
  overflow: hidden
  border-radius: inherit
  // Size container: every arena measure (units, portal, numbers) is relative
  // to the arena box, so it reflows as the scene grows it for the battle.
  container-type: size
  // Own stacking context: the depth-sorted entity band never competes with HUD
  // z-values outside the arena.
  isolation: isolate
  touch-action: none
  user-select: none
  -webkit-user-select: none
  -webkit-touch-callout: none
  background: #070a14
  // One unit's box edge (the battle view mirrors it in JS).
  --u: clamp(36px, min(17.5cqw, 21cqh), 120px)
.arena-rival
  position: absolute
  top: calc(clamp(14px, 3.6vmin, 24px) + 2px)
  left: 50%
  transform: translateX(-50%)
  z-index: 5
  max-width: 64cqw
  pointer-events: none
// A narrow arena (phone portrait, the compact landscape console) has no room
// for trait chips · banner · relic strip in one band: they overlapped (owner
// 2026-12-14). Under the chips it covered the back row, so the banner moves
// to the empty ground at the arena's foot — above the merge hint while that
// first-run card is up (the hint rides the frame's bottom edge: LegionScene `.arena-hint`
// sets `--rival-lift` / `--rival-tight` while it shows).
// On the enemy's half (owner 2026-12-21): centred, it sat on the front pads' rank pips and the row tags.
@container (max-width: 500px)
  .arena-rival
    top: auto
    bottom: calc(clamp(14px, 3.6vmin, 24px) + 4px + var(--rival-lift, 0px))
    left: auto
    right: calc(clamp(14px, 3.6vmin, 24px) + 2px)
    transform: none
    max-width: 58cqw
// A short narrow arena (360×640 phones) has no ground left above the banner: the
// raised plate would sit on the line — on the very unit the banner says to merge.
// The rival steps aside until the first merge is learned and the banner goes.
@container (max-width: 500px) and (max-height: 420px)
  .arena-rival
    visibility: var(--rival-tight, visible)
</style>
