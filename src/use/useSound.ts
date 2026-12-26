import { prependBaseUrl } from '@/utils/function'
import useUser, { MUSIC_TRACK_FILES, MUSIC_TRACK_LUFS, DEFAULT_MUSIC_TRACK, DEFAULT_MUSIC_VOLUME, type MusicTrack } from '@/use/useUser'
import { createMusicElement } from '@/use/musicLoop'
import { getAudioContext, loadAudioBuffer, resourceCache, registerHtmlAudio, unregisterHtmlAudio, isAudioSuspended, registerOneShotSource } from '@/use/useAssets'
import { isAudioPaused } from '@/use/useGamePause'
import { isPlatformAudioMuted } from '@/use/useGamePauseAudio'
import { isMobileAudioMuted } from '@/use/useMobileAudioMute'
import { publicAssetExists } from '@/use/usePublicManifest'

import { ref, onMounted, watch, onUnmounted } from 'vue'

// ─── Drop-in SFX overrides (full manifest: sound-todo.md) ────────────────────
// A name listed here has NO file yet: it plays the mapped placeholder (an SFX
// that ships) until its own `.ogg` is dropped into `public/audio/sfx/` — then
// the probe below unlocks it on the next load, no code change. Every name
// Merge Legions calls ships its own file (scripts/sfx/render-legion-sfx.mjs;
// pinned by tests/legionSfxShipped.test.ts), so only the dormant Merge Idle War
// names remain, pointed at the nearest Legions sound.
export const SFX_FALLBACKS: Record<string, string> = {
  'spawn-tick': 'ui-tap',
  'wave-start': 'vs-whoosh',
  'wave-cleared': 'recap-win',
  'upgrade-denied': 'ui-deny',
  'chest-flyby': 'unit-move',
  'milestone-chest': 'chest-open',
  'damage-buff': 'ult-cast'
}

const availableSfxOverrides = new Set<string>()
let sfxProbeStarted = false
/** Probe each override slot whose real `.ogg` ACTUALLY shipped (per the
 *  build-time manifest) by decoding it — the buffer lands warm and unlocks the
 *  final name over its placeholder. Unfilled slots are never requested, so no
 *  404 (which CrazyGames' resource audit flags). Idempotent. */
export const probeSfxOverrides = (): void => {
  if (sfxProbeStarted) return
  sfxProbeStarted = true
  for (const name of Object.keys(SFX_FALLBACKS)) {
    if (!publicAssetExists(`audio/sfx/${name}.ogg`)) continue // slot unfilled → keep placeholder
    void loadAudioBuffer(prependBaseUrl(`audio/sfx/${name}.ogg`), 'low').then((b) => {
      if (b) availableSfxOverrides.add(name)
    })
  }
}
/** Final name when its file is confirmed; the shipping placeholder otherwise. */
const resolveSfx = (effect: string): string => {
  const fallback = SFX_FALLBACKS[effect]
  return fallback === undefined || availableSfxOverrides.has(effect) ? effect : fallback
}

// ─── In-game music level ─────────────────────────────────────────────────────
// The music is a BED under the SFX, not a peer of them. The SFX pass measured
// its in-game levels (file loudness × call-site volume) at about −42 LUFS for
// merges, stingers and fanfares, −50 for element hits and −52 for UI. The bed
// sits 5 dB under the stingers at the DEFAULT slider, so a merge, a reveal or
// a fanfare always reads over it and combat hits sit close to it:
//
//   in-game LUFS = file LUFS + trim(track) + 20·log10(slider × MUSIC_VOLUME_SCALE)
//
// Every track is first trimmed to a common −16 LUFS reference (MUSIC_TRACK_LUFS,
// measured per file), so switching tracks never jumps the level. The slider's
// top (1.0) lands at ≈ −42.6 LUFS — level with the loudest SFX, never above —
// and 0 is silence. The files keep their own mastering (legions-theme.ogg is
// mastered to −16 LUFS / −1.5 dBTP); only this factor places them in the mix.
const MUSIC_REFERENCE_LUFS = -16
const MUSIC_BED_LUFS_AT_DEFAULT = -47
// The slider position the bed is mixed at. Fixed, NOT the default itself: divided by the
// default, a lower default left new players' music as loud as before and pushed the rest of the
// slider up instead (0.6 → 0.06 put its top 20 dB over the stingers, 2026-12-16 to 2026-12-26).
const MUSIC_MIX_SLIDER = 0.6
const MUSIC_VOLUME_SCALE =
  Math.pow(10, (MUSIC_BED_LUFS_AT_DEFAULT - MUSIC_REFERENCE_LUFS) / 20) / MUSIC_MIX_SLIDER // ≈ 0.047
/** Element volume (0..1) for a slider value and track. Exported for tests. */
export const musicLevel = (slider: number | null | undefined, track: MusicTrack): number => {
  const s = Number.isFinite(slider as number) ? (slider as number) : DEFAULT_MUSIC_VOLUME
  const trim = Math.pow(10, (MUSIC_REFERENCE_LUFS - (MUSIC_TRACK_LUFS[track] ?? MUSIC_REFERENCE_LUFS)) / 20)
  return Math.max(0, Math.min(1, s * MUSIC_VOLUME_SCALE * trim))
}

// We keep the audio instance outside the hook so it's a true Singleton. Where
// Web Audio exists it is a gapless `MusicLoopElement` (see musicLoop.ts: an
// <audio loop> leaves a 6–9 ms hole at every wrap), which quacks like the
// <audio> element this code — and the suspend registry — were written for.
const bgMusic = ref<HTMLAudioElement | null>(null)
const isLoaded = ref(false)
const isPlaying = ref(false)
// Tracks whether music is *meant* to be playing right now (i.e. a battle is
// in progress). Used so visibility-change resume only un-pauses when there's
// actually a battle running.
const shouldPlay = ref(false)

/**
 * Hard-stop the background music IMMEDIATELY (no fade) and clear the
 * play-intent flags. Use right before an interstitial ad is requested.
 *
 * Why this and not just the suspend gate: the pause gate (`useGamePauseAudio`)
 * pauses the music while `isAdShowing` is true and RESUMES it when the flag
 * drops. But the GamePix `interstitialAd()` promise can resolve before the ad
 * visually closes — `isAdShowing` then drops and the gate restarts the music
 * UNDER the still-open ad (the bug GamePix QA keeps reporting). Stopping the
 * music here first makes that impossible: the element is already paused before
 * any suspend runs, so it's never queued for auto-resume, and `shouldPlay =
 * false` stops any in-flight fade. The next round's `startBattleMusic()`
 * brings it back. Idempotent and null-safe.
 */
// Whether the music was PLAYING (intended on) when the last ad hard-stopped it,
// so `resumeMusicAfterAd()` can bring it back once the ad closes. Ads fire
// mid-wave and `startBattleMusic()` only runs on scene mount, so without an
// explicit post-ad resume the track stays dead for the rest of the session
// after the first ad.
let musicWantedBeforeAd = false
// Module-level handle to the scene's "start the battle track" entry, captured
// by `useMusic()`, so the module-level `resumeMusicAfterAd()` can re-kick the
// track without holding a composable closure.
let startTrackImpl: (() => void) | null = null

export const forceStopMusic = (): void => {
  // Remember the play-intent BEFORE we clear it — `resumeMusicAfterAd()` reads
  // this to decide whether the post-ad restart is wanted (a battle was running)
  // or not (ad shown on a menu / result screen where music was already off).
  musicWantedBeforeAd = shouldPlay.value
  shouldPlay.value = false
  try {
    bgMusic.value?.pause()
    if (bgMusic.value) {
      bgMusic.value.volume = 0
    }
  } catch { /* element gone / not ready */ }
  isPlaying.value = false
}

/**
 * Restart the background music after an ad IFF it was playing when the ad
 * hard-stopped it. Called by `useAds` once the ad has fully closed AND the
 * pause gate has dropped (`isAdShowing = false`). This is a DELIBERATE explicit
 * resume, not the `isAudioPaused`-drop watcher: that watcher stays gated on
 * `shouldPlay` (which `forceStopMusic` set false) precisely so an early-closing
 * ad SDK — GamePix resolves its promise before the overlay visually closes —
 * can never restart the music UNDER the ad. Once we're truly past the ad here,
 * re-kick the track via the scene's `startBattleMusic` (its own gate guard
 * defers the actual sound if some other pause reason is still active).
 */
export const resumeMusicAfterAd = (): void => {
  if (!musicWantedBeforeAd) return
  musicWantedBeforeAd = false
  startTrackImpl?.()
}

/**
 * Set the background-music playback rate directly. The game tick computes a
 * stage-aware rate from the ball's current speed (slow at stage start / under
 * slow-mo, faster as the run heats up — see useEpicGame.step) and feeds it here
 * each frame. Clamped to a sane band so a bad value can never warp the audio.
 * Idempotent, null-safe, and a no-op before the music element exists, so it must
 * never throw or allocate.
 */
export const setMusicRate = (rate: number): void => {
  if (!bgMusic.value) return
  const safe = Number.isFinite(rate) ? rate : 1
  const clamped = Math.max(0.5, Math.min(2, safe))
  try {
    bgMusic.value.playbackRate = clamped
  } catch { /* element not ready / rate unsupported */ }
}

/**
 * Back-compat: drive tempo from a 0..1 intensity. Retained for any caller that
 * still thinks in "intensity"; maps onto a gentle 1.0×–1.15× rate band.
 */
export const setMusicIntensity = (intensity: number): void => {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 0))
  setMusicRate(1 + clamped * 0.15)
}

export const useMusic = () => {
  const { userMusicVolume, userMusicTrack } = useUser()

  // One place computes the level (the slider watch used to scale by 0.025 while
  // the fade-in used 0.125 — any slider touch dropped the music 14 dB).
  const targetLevel = (): number => musicLevel(userMusicVolume.value, userMusicTrack.value)

  watch(userMusicVolume, () => {
    if (!bgMusic.value) return
    bgMusic.value.volume = targetLevel()
  })

  // Live-swap the background track when the player picks a different one in
  // Options. Only reload if music is meant to be playing right now — otherwise
  // the next `startBattleMusic()` naturally picks up the new choice.
  watch(userMusicTrack, () => {
    if (!bgMusic.value || !shouldPlay.value) return
    isPlaying.value = false
    loadAndPlayTrack()
  })

  // Resolve the active track's filename. 'legions' (Legions Theme) is the
  // default; 'battle' and 'cozy' are the alternatives. A stray legacy id was
  // already normalized in useUser, but keep a default fallback for safety.
  const currentTrackFile = (): string =>
    MUSIC_TRACK_FILES[userMusicTrack.value] ?? MUSIC_TRACK_FILES[DEFAULT_MUSIC_TRACK]

  // Point the music element at the active track and fade it in — using the
  // preloaded/decoded copy when available, otherwise fetching on demand.
  const loadAndPlayTrack = () => {
    if (!bgMusic.value) return
    const src = prependBaseUrl('audio/music/' + currentTrackFile())
    const cached = resourceCache.audio.get(src)
    bgMusic.value.pause()
    bgMusic.value.volume = 0
    if (cached) {
      bgMusic.value.src = cached.src
      isLoaded.value = true
      playWithFade()
    } else {
      bgMusic.value.src = src
      bgMusic.value.load()
      bgMusic.value.addEventListener('canplaythrough', () => {
        isLoaded.value = true
        playWithFade()
      }, { once: true })
    }
  }

  const pauseMusic = () => {
    if (bgMusic.value) {
      bgMusic.value.pause()
      isPlaying.value = false
    }
  }

  const continueMusic = () => {
    if (bgMusic.value && shouldPlay.value) {
      playWithFade()
    }
  }

  const initMusic = () => {
    onMounted(() => {
      if (bgMusic.value) return // Already initialized
      // Gapless Web Audio loop on the shared context (plain <audio loop> when
      // Web Audio is unavailable). loop = true either way.
      const audio = createMusicElement(getAudioContext())
      audio.volume = 0
      bgMusic.value = audio
      // Register with the global suspend/resume registry so tab-hide
      // and ad-show both halt the music track and resume it after.
      registerHtmlAudio(audio)

      // Re-fire the music start when the AUDIO gate clears. `playWithFade`
      // refuses to play while `isAudioPaused` is true (the ad/mute guard), so a
      // `startBattleMusic()` that was issued mid-ad sets `shouldPlay=true` but
      // doesn't actually sound. This watcher catches the false-edge (ad finished,
      // failed to fill, or was never served; tab refocused; platform resumed) and
      // resumes the track iff it's still wanted — the "resume only after the ad
      // ends" half of the requirement. `initMusic` is called once (App.vue) so
      // this is a single app-lifetime watcher.
      //
      // Deliberately the audio gate, not `isGamePaused`: an open modal freezes
      // the sim but keeps the music playing, so it must neither block a start
      // nor trigger a re-fire on close.
      watch(isAudioPaused, (paused) => {
        if (!paused && shouldPlay.value && bgMusic.value && bgMusic.value.paused) {
          playWithFade()
        }
      })

      // Same re-fire on the mobile hard-mute clearing: while muted, a
      // `startBattleMusic()` set `shouldPlay=true` but `playWithFade` refused to
      // sound. When the player unmutes, resume the track iff a battle is still
      // running and it isn't already playing (the generic suspend resume may have
      // already restarted it if it was mid-play when muted — hence the `paused`
      // guard avoids a double start).
      watch(isMobileAudioMuted, (muted) => {
        if (!muted && shouldPlay.value && bgMusic.value && bgMusic.value.paused) {
          playWithFade()
        }
      })

      // And the same for the platform hard-mute clearing (CG toolbar unmute /
      // GamePix soundOn) — the guard in `playWithFade` refused every start
      // while it was up, so the track needs one re-fire once it drops.
      watch(isPlatformAudioMuted, (muted) => {
        if (!muted && shouldPlay.value && bgMusic.value && bgMusic.value.paused) {
          playWithFade()
        }
      })
    })
    onUnmounted(() => {
      if (bgMusic.value) unregisterHtmlAudio(bgMusic.value)
      bgMusic.value?.pause()
      bgMusic.value?.removeAttribute('src')
      bgMusic.value = null
      shouldPlay.value = false
      isPlaying.value = false
      isLoaded.value = false
    })
  }

  const isMusicPlaying = (): boolean => !!bgMusic.value && isPlaying.value

  const startBattleMusic = () => {
    if (!bgMusic.value) return
    // Already playing a battle track — leave it alone so we don't restart
    // mid-fight on extra calls.
    if (shouldPlay.value && isPlaying.value) return
    shouldPlay.value = true
    loadAndPlayTrack()
  }
  // Expose this closure's starter to the module-level `resumeMusicAfterAd()`
  // (post-ad restart lives outside any composable instance). Reassigned on each
  // `useMusic()` call — all instances drive the same module-level bgMusic, so
  // whichever wins is equivalent.
  startTrackImpl = startBattleMusic

  const stopBattleMusic = () => {
    shouldPlay.value = false
    if (!bgMusic.value) return
    fadeOut(() => {
      bgMusic.value?.pause()
      isPlaying.value = false
    })
  }

  const playWithFade = () => {
    if (!bgMusic.value) return

    // HARD GUARD: never start bg music while the game must be SILENT.
    // `isAudioPaused` ORs every muting source — a rewarded/interstitial ad on
    // screen (`isAdShowing`, set by useAds), a Yandex auto-interstitial / tab-
    // hide / purchase dialog (`isPlatformPaused`, set by the SDK pause bridge).
    // The Yandex SDK fires transient pause/resume events around ad preload AND
    // rejects frequency-capped interstitials synchronously; without this choke
    // point a `startBattleMusic()` / `continueMusic()` call racing those events
    // would start music UNDERNEATH the ad — the hard-requirement violation QA
    // keeps flagging. `shouldPlay` stays true, so the `isAudioPaused`-drop
    // watcher in `initMusic` re-fires this the moment the gate clears (ad
    // finished / failed to fill / never served), satisfying "resume only after
    // the ad has finished or failed".
    //
    // An open modal is NOT in this gate: it freezes the sim (`isGamePaused`)
    // but menus keep their music, so a track may start / keep running there.
    if (isAudioPaused.value) return

    // Mobile hard-mute: the player silenced the game to play their own audio.
    // Block the new start the same way the pause gate does; `shouldPlay` stays
    // true so the `isMobileAudioMuted`-drop watcher in `initMusic` re-fires this
    // the moment they unmute (if a battle is still running).
    if (isMobileAudioMuted.value) return

    // Platform hard-mute (CrazyGames toolbar, GamePix soundOff). Outranks the
    // in-game volume setting on purpose: the portal said silent, so a player
    // who turns the in-game sound back on must still hear nothing until the
    // portal unmutes. Same `shouldPlay` + drop-watcher re-fire as above.
    if (isPlatformAudioMuted.value) return

    // Browsers block autoplay until user interaction
    bgMusic.value.play().then(() => {
      isPlaying.value = true
      fadeIn()
    }).catch(() => {
      // Attach a one-time listener to the window to play on first click
      window.addEventListener('click', () => {
        if (!isPlaying.value && shouldPlay.value) playWithFade()
      }, { once: true })
    })
  }

  // Fades step every 50 ms by a fraction of the level (≈1.2 s in, ≈0.8 s out),
  // so they take the same time at any slider setting — the old fixed 0.005
  // steps would be near-instant at the quieter bed level.
  const fadeIn = () => {
    if (!bgMusic.value) return
    let vol = 0
    const target = targetLevel()
    const step = Math.max(target / 24, 1e-4)
    const interval = setInterval(() => {
      if (!bgMusic.value || !shouldPlay.value) {
        clearInterval(interval)
        return
      }
      if (vol < target) {
        vol += step
        bgMusic.value.volume = Math.min(vol, target)
      } else {
        clearInterval(interval)
      }
    }, 50)
  }

  const fadeOut = (onDone?: () => void) => {
    if (!bgMusic.value) {
      onDone?.()
      return
    }
    const step = Math.max(bgMusic.value.volume / 16, 1e-4)
    const interval = setInterval(() => {
      if (!bgMusic.value) {
        clearInterval(interval)
        onDone?.()
        return
      }
      const v = bgMusic.value.volume
      if (v > step) {
        bgMusic.value.volume = Math.max(0, v - step)
      } else {
        bgMusic.value.volume = 0
        clearInterval(interval)
        onDone?.()
      }
    }, 50)
  }


  return { initMusic, isLoaded, isPlaying, isMusicPlaying, pauseMusic, continueMusic, startBattleMusic, stopBattleMusic }
}

// ─── SFX playback ──────────────────────────────────────────────────────────
//
// `playSound` has two paths:
//
//   1. Web Audio (fast path) — a preloaded AudioBuffer lives in
//      resourceCache.audioBuffers. We spawn a fresh AudioBufferSourceNode
//      + GainNode and start it. No fetch, no decode, no media-element
//      allocation — typically <0.5 ms on the main thread.
//
//      If the buffer isn't cached yet (sound played before preload
//      finished, or a sound not in the preload list), we kick off a
//      fetch+decode in the background. The first call on that sound still
//      pays the decode cost, but every subsequent call hits the fast path.
//
//   2. HTMLAudio fallback — only used when Web Audio is unavailable
//      (extremely rare in 2025). We keep the old cloneNode() + new Audio()
//      logic intact so nothing breaks.
//
// Return value: a minimal `SoundHandle` interface so existing callers that
// do `audio.addEventListener('ended', ...)` keep working. The handle is
// backed by either the source node (Web Audio) or the Audio element
// (fallback). `error` events never fire in the Web Audio path — a source
// that fails to start throws synchronously from `start()` and we map that
// to an immediate 'ended' dispatch so caller cleanup logic still runs.

export type SoundHandle = Pick<
  HTMLAudioElement,
  'addEventListener' | 'removeEventListener'
>

/** Handle returned by `playLoop`. Persistent looping voices (chain whir,
 *  ambient drones) live for the duration of a play state — the caller
 *  is responsible for `stop()` when the state changes. */
export interface LoopHandle {
  stop: () => void
  setVolume: (ratio: number) => void
}

const makeWebAudioHandle = (source: AudioBufferSourceNode): SoundHandle => {
  // AudioBufferSourceNode is already an EventTarget and fires 'ended' when
  // playback finishes or stop() is called. We just need to ignore 'error'
  // (Web Audio doesn't emit one) so callers that add both listeners don't
  // crash. Treating 'error' as a no-op is safe because 'ended' always
  // fires for a successfully-started source.
  return {
    addEventListener: ((event: string, cb: EventListener, opts?: AddEventListenerOptions | boolean) => {
      if (event === 'ended') source.addEventListener('ended', cb, opts)
    }) as HTMLAudioElement['addEventListener'],
    removeEventListener: ((event: string, cb: EventListener, opts?: EventListenerOptions | boolean) => {
      if (event === 'ended') source.removeEventListener('ended', cb, opts)
    }) as HTMLAudioElement['removeEventListener']
  }
}

const useSounds = () => {
  const { userSoundVolume } = useUser()

  const clampVolume = (ratio: number): number =>
    Math.max(0, Math.min(1, (userSoundVolume.value ?? 0.7) * ratio))

  const playViaWebAudio = (
    ctx: AudioContext,
    buffer: AudioBuffer,
    ratio: number,
    pitch: number
  ): SoundHandle | null => {
    try {
      const source = ctx.createBufferSource()
      source.buffer = buffer
      if (pitch !== 1) source.playbackRate.value = pitch
      const gain = ctx.createGain()
      gain.gain.value = clampVolume(ratio)
      source.connect(gain).connect(ctx.destination)
      source.start()
      // Track so an ad can hard-stop it (ctx.suspend only freezes; an early
      // gate-drop would otherwise let it tail audibly under the ad).
      registerOneShotSource(source)
      return makeWebAudioHandle(source)
    } catch (e) {
      // Browser refused to start (context killed, etc.) — signal the
      // caller's cleanup via a dispatched 'ended' so they don't leak a
      // slot in their active-sounds counter.
      console.warn('[sfx] Web Audio start failed', e)
      return null
    }
  }

  const playViaHtmlAudio = (src: string, ratio: number): HTMLAudioElement => {
    const cached = resourceCache.audio.get(src)
    const audio = cached
      ? (cached.cloneNode(false) as HTMLAudioElement)
      : new Audio(src)
    // iOS requires volume to be set BEFORE play(). Clamp to [0,1] —
    // Firefox throws DOMException if volume is NaN or out of range (can
    // happen when userSoundVolume hasn't loaded from IndexedDB yet).
    audio.volume = clampVolume(ratio)
    // Track this element with the global suspend registry so a mid-flight
    // SFX (this fallback path fires while a buffer is still decoding) is
    // paused if an ad opens before it finishes. Auto-unregister when the
    // one-shot ends so the WeakSet/Set don't grow unbounded.
    registerHtmlAudio(audio)
    const release = () => unregisterHtmlAudio(audio)
    audio.addEventListener('ended', release, { once: true })
    audio.addEventListener('error', release, { once: true })
    // `play()` returns a Promise in modern browsers, but `undefined` under
    // jsdom and old Safari — guard the `.catch` so a non-Promise return
    // doesn't throw and abort the gameplay tick that triggered the SFX.
    audio.play()?.catch(() => {
      /* autoplay blocked or media failed — ignore */
    })
    return audio
  }

  const playSound = (effect: string, ratio = 0.025, pitch = 1): SoundHandle | null => {
    // DEV: the cinematic trailer (tools/preview-video) logs the game's own sounds to mix them under the take.
    if (import.meta.env.DEV) (window as unknown as { __videoSound?: (n: string, r: number, p: number) => void }).__videoSound?.(resolveSfx(effect), ratio, pitch)
    // Hard mute while the game is paused for an ad / hidden tab. The Web
    // Audio context is already suspended (so a started source would be
    // frozen), but the HTMLAudio fallback would otherwise play immediately
    // under the ad — refuse to start any one-shot at all. This is the
    // "pause all sounds during ads" guarantee QA asked for.
    if (isAudioSuspended()) return null
    // (Merge Idle War muted every one-shot but the reveal while its coach-marks
    // ran. Merge Legions has no coach-marks — its wordless lessons ARE play, and
    // the first merge must sound like one — so there is no quiet first session.)

    const src = prependBaseUrl(`audio/sfx/${resolveSfx(effect)}.ogg`)

    // Fast path: preloaded AudioBuffer + Web Audio.
    const buffer = resourceCache.audioBuffers.get(src)
    const ctx = getAudioContext()
    if (ctx && buffer) {
      return playViaWebAudio(ctx, buffer, ratio, pitch)
    }

    // Slow path: Web Audio available but buffer not yet decoded. Kick off
    // a background decode so subsequent calls hit the fast path, and play
    // *this* call via HTMLAudio so the player still hears it immediately.
    if (ctx && !buffer) {
      void loadAudioBuffer(src)
    }

    // Fallback: HTMLAudio (also used when Web Audio is unavailable).
    // Pitch is ignored here — HTMLAudio's playbackRate works but the
    // fallback path is intentionally bare-bones, and any modern browser
    // that hits it isn't sweating a fixed-pitch SFX.
    return playViaHtmlAudio(src, ratio)
  }

  /** Random-variant helper — fires one of `prefix-1` … `prefix-count`
   *  with a small per-call pitch jitter so a rapid burst (e.g. mowing a
   *  whole grass cluster) doesn't sound like a machine gun. */
  const playRandomVariant = (
    prefix: string,
    count: number,
    ratio = 0.04,
    pitchJitter = 0.08
  ): SoundHandle | null => {
    if (count < 1) return null
    const idx = 1 + Math.floor(Math.random() * count)
    const pitch = 1 + (Math.random() - 0.5) * pitchJitter * 2
    return playSound(`${prefix}-${idx}`, ratio, pitch)
  }

  /** Start a looping sample. Returns a handle whose `.stop()` ends the
   *  voice and `.setVolume()` retunes its gain. `playSound` plays one-
   *  shots; this is for chain-saw whirs, ambient drones, anything that
   *  should pulse for the duration of a state. */
  const playLoop = (effect: string, ratio = 0.025): LoopHandle | null => {
    // Don't spin up a looping voice while audio is globally suspended (ad
    // on screen / tab hidden). Gameplay is paused in that window anyway, so
    // nothing should be requesting a new loop — this is belt-and-braces.
    if (isAudioSuspended()) return null
    const src = prependBaseUrl(`audio/sfx/${resolveSfx(effect)}.ogg`)
    const ctx = getAudioContext()
    if (!ctx) return null
    let source: AudioBufferSourceNode | null = null
    let gain: GainNode | null = null
    let stopped = false
    const begin = (buffer: AudioBuffer) => {
      if (stopped) return
      try {
        source = ctx.createBufferSource()
        source.buffer = buffer
        source.loop = true
        gain = ctx.createGain()
        gain.gain.value = clampVolume(ratio)
        source.connect(gain).connect(ctx.destination)
        source.start()
      } catch (e) {
        console.warn('[sfx] loop start failed', e)
      }
    }
    const buffer = resourceCache.audioBuffers.get(src)
    if (buffer) {
      begin(buffer)
    } else {
      // Defer until decoded. If the user stops the loop before decode
      // resolves, `stopped` short-circuits inside `begin`.
      void loadAudioBuffer(src).then(b => { if (b) begin(b) })
    }
    return {
      stop: () => {
        stopped = true
        if (source) {
          try { source.stop() } catch { /* already stopped */ }
          try { source.disconnect() } catch { /* no-op */ }
          source = null
        }
        if (gain) {
          try { gain.disconnect() } catch { /* no-op */ }
          gain = null
        }
      },
      setVolume: (r: number) => {
        if (gain) gain.gain.value = clampVolume(r)
      }
    }
  }

  return {
    playSound,
    playRandomVariant,
    playLoop
  }
}

export default useSounds

