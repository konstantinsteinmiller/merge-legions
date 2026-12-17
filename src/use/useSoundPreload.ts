// Background SFX preload — fires AFTER first paint so it never competes
// with the critical path.
//
// Without this, every SFX pays its first-play decode cost the moment the
// game fires it (grass-cut #1 stutters on the first mow, the chain-loop
// silences for a beat on round start). The decode is cheap individually
// (1-5 ms per .ogg) but happens in a flurry of small bursts during the
// opening seconds of gameplay — exactly when the player is forming a
// first impression. Decoding everything once, on an idle callback,
// pushes that work off the rendering thread before it gets noticed.
//
// `loadAudioBuffer` is idempotent — repeat calls hit the cache or join
// the pending decode promise, so it's safe to call this preload more
// than once (e.g. on every MawScene mount). The visibility-hidden /
// ad-show suspend system in `useAssets.ts` doesn't affect decode — it
// only gates playback — so this works correctly even if the tab is
// backgrounded during preload.

import { prependBaseUrl } from '@/utils/function'
import { loadAudioBuffer } from '@/use/useAssets'
import { probeSfxOverrides } from '@/use/useSound'
import { arenaSfxNames } from '@/components/legion/arena/arenaSfx'

// Every SFX the Legions shop, HUD and battle fire (sound-todo.md). Kept as a
// flat list so a single allSettled covers them all. Order doesn't matter —
// they decode in parallel and fight for the AudioContext's decoder pool.
// Adding a new SFX = add the basename here (no `.ogg`, no path prefix).
//
// Left out on purpose — menu-only and rare, where a first play through the
// HTMLAudio fallback costs nothing a player could feel, and the decoded PCM
// would sit in memory all session: garrison-report, league-up, run-end,
// card-flip, celebration-1.
export const GAMEPLAY_SFX: ReadonlyArray<string> = [
  // The shop's hands
  'ui-tap', 'ui-deny', 'ui-buy', 'ui-sell', 'ui-reroll', 'freeze',
  'unit-move', 'unit-spawn', 'deploy-land', 'fight-press', 'feature-reveal',
  'modal-open', 'reward-continue', 'combo-tick', 'coin-pickup', 'happy',
  // Merges, relics, the HUD
  'merge-pop', 'trait-ignite', 'relic-buy', 'chest-open', 'skill-soul-pact',
  'win-pip', 'crown-fanfare', 'heart-crack', 'heart-heal',
  // Battle theatre
  'portal-open', 'vs-whoosh', 'boss-incoming', 'fight-horn', 'slowmo', 'sudden-death',
  'victory', 'defeat', 'draw', 'recap-win', 'recap-loss', 'recap-draw', 'boss-death',
  // Combat (the procedural clash / shot / elemental-hit names come from the arena)
  ...arenaSfxNames(),
  'crit', 'stun', 'shield-up', 'heal-tick', 'heal-wave', 'chain-zap', 'frost-nova',
  'black-hole', 'explosion-1', 'stone-cut', 'meteor-impact', 'ult-ready', 'ult-cast',
  'enemy-death', 'fighter-death', 'enrage-roar', 'boss-charge', 'slime-birth', 'rally-revive',
  'skill-warcry', 'skill-legion-call', 'skill-mark', 'skill-execute',
  // The new-tier reveal. Rare, but it must hit ON the merge — a first-play
  // decode would land the bloom late against the halo.
  'new-tier-reveal'
]

let preloadStarted = false
let preloadDone: Promise<void> | null = null

/** Kick off background decode of every gameplay SFX. Idempotent; calling
 *  twice returns the SAME promise (resolves once every decode has settled), so
 *  callers can sequence work AFTER the sounds finish (e.g. warm the remaining
 *  ball skins only once audio is decoded). Off the critical path — the asset
 *  preloader runs it only after the hot-path art + first paint are done. */
export const preloadGameplaySounds = (): Promise<void> => {
  if (preloadDone) return preloadDone
  preloadStarted = true
  // Also probe the drop-in override slots (sound-todo.md) — real files decode
  // and take over their event; missing ones keep the placeholders above.
  probeSfxOverrides()
  preloadDone = Promise.allSettled(
    GAMEPLAY_SFX.map((name) => loadAudioBuffer(prependBaseUrl(`audio/sfx/${name}.ogg`), 'low'))
  ).then(() => undefined)
  return preloadDone
}

/** Schedule `preloadGameplaySounds()` on the first available idle slot.
 *  Falls back to `setTimeout(0)` on browsers that don't expose
 *  `requestIdleCallback` (mostly Safari). Either path runs after the
 *  current animation frame so the first paint isn't delayed. */
export const schedulePreloadOnIdle = (): void => {
  if (preloadStarted) return
  if (typeof window === 'undefined') return
  const ric = (window as any).requestIdleCallback as
    | ((cb: () => void, opts?: { timeout: number }) => number)
    | undefined
  if (typeof ric === 'function') {
    ric(() => preloadGameplaySounds(), { timeout: 2000 })
  } else {
    setTimeout(() => preloadGameplaySounds(), 0)
  }
}
