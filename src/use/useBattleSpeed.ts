// ─── Battle speed: the arena's 1× / 2× switch ───────────────────────────────
//
// Owner decision (2026-12-13, see memory "2× speed ad on battle toggle"): on a
// build with real rewarded ads, 2× is bought with a rewarded video. Ported from
// MergeIdleWar's `useSimSpeed` without its free 1.5× step:
//
//   • 1× — always free.
//   • 2× on an ad build — one rewarded video banks SPEED_BOOST_MS of 2×; a free
//     grant (a playtest build's no-video reward, and the gift of FREE_BOOST_MS
//     every FREE_BOOST_EVERY rounds battled) banks FREE_BOOST_MS (owner,
//     2026-12-15). The bank drains while 2× is ON in real play time — battles
//     (`tickSpeedBoost` from the battle loop past its pause gate) AND the shop
//     and recap (the meta layer's 1 s clock, unpaused only), so a modal, an ad
//     or a hidden tab never eat it. At 0 the arena drops back to 1×. The switch shows
//     the movie icon on 2× while nothing is banked, and is never a dead button:
//     2× is offered only while a rewarded ad can fill.
//   • 2× on a build without rewarded ads (no provider, or a build that sells
//     rewards for coins) — simply free, as before: speed saves time, it is not
//     a power-up.
//
// The choice is remembered (`legion_speed`), the bank too (`legion_speed_boost`)
// — a player who bought time keeps it across reloads.

import { computed, ref } from 'vue'
import { getState, setState } from '@/use/useEpicState'
import { adProviderName, isRewardedReady, lastRewardWasFree, showRewardedAd } from '@/use/useAds'
import { buffsCostCoins } from '@/use/useUser'
import { LEGION_SPEED_KEY, LEGION_SPEED_BOOST_KEY, LEGION_SPEED_ROUNDS_KEY } from '@/keys'
import { adGraceOver } from '@/use/useAdGrace'
export { AD_GRACE_MS, adGraceOver, __setAdGraceOver } from '@/use/useAdGrace'

export type BattleSpeed = 1 | 2
/** One rewarded video buys this much 2× (battle time actually spent at 2×). */
export const SPEED_BOOST_MS = 3 * 60 * 1000
/** A free 2× grant (no video): one minute. */
export const FREE_BOOST_MS = 60 * 1000
/** One free 2× gift per this many rounds battled. */
export const FREE_BOOST_EVERY = 4
const PERSIST_EVERY_MS = 5_000

/** 2× costs a rewarded ad on this build. Build-time constant in practice. */
export const speedAdGated: boolean = !buffsCostCoins && adProviderName !== 'noop' && adProviderName !== ''

const readBoost = (): number => Math.max(0, Math.min(SPEED_BOOST_MS, Number(getState(LEGION_SPEED_BOOST_KEY, 0)) || 0))
const readPref = (): BattleSpeed => (getState<number>(LEGION_SPEED_KEY, 1) === 2 ? 2 : 1)

/** 2× ms still owed to the player (ad builds only; 0 elsewhere). */
export const speedBoostMs = ref<number>(speedAdGated ? readBoost() : 0)
/** A free gift landed and 2× has not been switched on since (the switch glints). */
export const speedGiftPending = ref(false)
/** The speed the player picked (what the switch shows lit). */
export const speedPref = ref<BattleSpeed>(readPref())

const owns2x = (): boolean => !speedAdGated || speedBoostMs.value > 0
// A remembered 2× with nothing banked (an ad build) starts at 1×.
if (speedPref.value === 2 && !owns2x()) speedPref.value = 1

/** 2× needs a video first (shows the movie icon). */
export const twoXNeedsAd = computed(() => speedAdGated && speedBoostMs.value <= 0)

// The first-touch ad grace (`useAdGrace`) dims a still-unbought 2× too.
/** 2× can be picked right now (owned, or an ad can fill and the grace is over). */
export const canPick2x = computed(() => !twoXNeedsAd.value || (isRewardedReady.value && adGraceOver.value))

/** Re-read both from the save (after a cloud hydrate). */
export const refreshBattleSpeed = (): void => {
  speedBoostMs.value = speedAdGated ? readBoost() : 0
  speedPref.value = readPref()
  if (speedPref.value === 2 && !owns2x()) speedPref.value = 1
}

const apply = (v: BattleSpeed): void => {
  speedPref.value = v
  if (v === 2) speedGiftPending.value = false
  setState(LEGION_SPEED_KEY, v)
}

let buying = false
/**
 * Pick a speed. Resolves to the speed now in force. 2× on an ad build with an
 * empty bank plays a rewarded video first and changes nothing if it is not
 * granted (skipped, no fill, throttled).
 */
export const selectBattleSpeed = async (v: BattleSpeed): Promise<BattleSpeed> => {
  if (v === 1 || owns2x()) { apply(v); return v }
  if (buying || !canPick2x.value) return speedPref.value
  buying = true
  try {
    const granted = await showRewardedAd()
    if (granted) {
      const ms = lastRewardWasFree.value ? FREE_BOOST_MS : SPEED_BOOST_MS
      speedBoostMs.value = ms
      setState(LEGION_SPEED_BOOST_KEY, ms)
      apply(2)
    }
  } finally {
    buying = false
  }
  return speedPref.value
}

let persistDebt = 0
/**
 * Drain the 2× bank by `dtMs` of real battle time. Called from the battle loop
 * past its pause gate, only while the fight runs at 2×. At 0 the arena drops
 * back to 1×.
 */
export const tickSpeedBoost = (dtMs: number): void => {
  if (!speedAdGated || speedPref.value !== 2 || !(dtMs > 0)) return
  const next = Math.max(0, speedBoostMs.value - dtMs)
  speedBoostMs.value = next
  persistDebt += dtMs
  if (next === 0 || persistDebt >= PERSIST_EVERY_MS) {
    persistDebt = 0
    setState(LEGION_SPEED_BOOST_KEY, Math.round(next))
  }
  if (next === 0) apply(1)
}

/**
 * A round was battled (the show-off prologue is not one). Every
 * FREE_BOOST_EVERY-th banks a free FREE_BOOST_MS of 2× (ad builds only; 2× is
 * free elsewhere). It waits in the bank until the player switches 2× on.
 */
export const noteRoundBattled = (): void => {
  if (!speedAdGated) return
  const n = (Math.max(0, Math.floor(Number(getState(LEGION_SPEED_ROUNDS_KEY, 0)) || 0)) + 1) % FREE_BOOST_EVERY
  setState(LEGION_SPEED_ROUNDS_KEY, n)
  if (n !== 0) return
  const next = Math.min(SPEED_BOOST_MS, speedBoostMs.value + FREE_BOOST_MS)
  if (next <= speedBoostMs.value) return
  speedBoostMs.value = next
  setState(LEGION_SPEED_BOOST_KEY, next)
  if (speedPref.value !== 2) speedGiftPending.value = true
}

/** Test seam. */
export const __resetBattleSpeed = (): void => {
  buying = false
  persistDebt = 0
  speedGiftPending.value = false
  refreshBattleSpeed()
}
