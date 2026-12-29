/**
 * The battle's timeline, without a single DOM call — so it is unit-testable
 * and the renderer stays a dumb painter:
 *
 *   intro  (≈1.2 s: portal flares, the opponent steps out, "vs")
 *   fight  (the sim steps at speed × realDt; events are handed to the view)
 *   ending (bullet time on a knockout, then the result banner, held ≈1.3 s; its last
 *          WRAP_UP_SECS let the scene settle, so the recap opens on a still stage)
 *   done   (the run was told — exactly once — and the final frame holds)
 *
 * THE KILLING BLOW IN SLOW MOTION. The sim is deterministic, so a second copy
 * of the battle (same init + recorded inputs) runs a few hundred milliseconds
 * AHEAD of the one on screen. When the look-ahead reports a knockout, the live
 * fight slows to SLOWMO_RATE just before that moment — the final projectile,
 * the last lunge and the shatter all play in bullet time. A meteor tap changes
 * the future, so it rebuilds the look-ahead from the new input list. Without a
 * factory (tests, a missing sim) the slow-mo simply plays after the kill.
 */
import type { BattleEvent, BattleInput, BattleResult } from '@/game/legion/types'
import { BATTLE_HZ } from '@/game/legion/constants'
import type { ArenaBattle, CreateBattleFn } from '@/components/legion/arena/arenaTypes'
import {
  INTRO_SECS, END_HOLD_SECS, SLOWMO_SECS, SLOWMO_RATE, SLOWMO_WIN_SECS, SLOWMO_WIN_RATE, introRate, clamp01
} from '@/components/legion/arena/arenaLook'

export type DirectorPhase = 'intro' | 'fight' | 'ending' | 'done'

export interface DirectorCallbacks {
  /** The intro is over; the sim starts stepping. */
  onFight?(): void
  /** Events drained from the sim this frame, in order. */
  onEvents?(events: BattleEvent[]): void
  /** The sim reported its result (once). */
  onOver?(result: BattleResult): void
  /** Bullet time just started (knockout ahead, or right after one). */
  /** `win`: the player's side lands the knockout (the longer, deeper bullet time). */
  onSlowmo?(win: boolean): void
  /** The result banner should appear (once). */
  onBanner?(result: BattleResult): void
  /** The banner's last `WRAP_UP_SECS`: the stage may move back to its shop shape (once, before `onFinish`). */
  onWrapUp?(): void
  /** The banner held long enough: tell the run. Called EXACTLY once. */
  onFinish?(result: BattleResult): void
}

export interface DirectorOptions {
  /** Start straight in the fight (no portal intro). */
  skipIntro?: boolean
  /** Reload in recap: run the sim to its end silently and hold the final frame. */
  hold?: boolean
  /** Builds the look-ahead copy for the real killing-blow slow-mo. */
  factory?: CreateBattleFn | null
  /** Inputs the live battle was created with (a replay) — the look-ahead gets them too. */
  replay?: readonly BattleInput[]
  /** Real seconds the result banner holds (default `END_HOLD_SECS`; the prologue is brisker, #16). */
  endHoldSecs?: number
}

/** #18: the hero beat's bullet time — real seconds, and the sim rate in it. */
export const HERO_BEAT_SECS = 0.9
export const HERO_BEAT_RATE = 0.3

/** How far (sim seconds) the look-ahead runs in front of the live battle. */
export const LOOKAHEAD_SECS = 0.5
/** Bullet time starts this long (sim seconds) before the knockout. */
export const SLOWMO_LEAD_SECS = 0.13
/** Pause between the end of the fight and the banner (lets the shatter play). */
export const BANNER_DELAY_SECS = 0.3
/** How long before the end the stage starts to settle: the scene's 0.55 s layout transition and a breath. */
export const WRAP_UP_SECS = 0.65

const STEP = 1 / BATTLE_HZ
const MAX_FF_STEPS = BATTLE_HZ * 120

export const isKnockout = (r: BattleResult | null): boolean =>
  !!r && (r.survivors.player === 0 || r.survivors.enemy === 0)
/** The player's side wiped the enemy and still stands. */
export const isPlayerKo = (r: BattleResult | null): boolean =>
  !!r && r.survivors.enemy === 0 && r.survivors.player > 0

export class BattleDirector {
  phase: DirectorPhase
  introT = 0
  endT = 0
  /** Real seconds of bullet time left. */
  slowmoLeft = 0
  /** Sim rate while the bullet time runs (a win's is slower than a loss's). */
  slowmoRate = SLOWMO_RATE
  bannerShown = false
  wrappedUp = false
  finished = false
  result: BattleResult | null = null
  /** Sim seconds fed to `step()` — the render interpolation reads it. */
  simClock = 0

  private ahead: ArenaBattle | null = null
  private slowmoUsed = false
  private heroBeatUsed = false

  constructor(
    readonly battle: ArenaBattle,
    private readonly cb: DirectorCallbacks = {},
    private readonly opts: DirectorOptions = {}
  ) {
    this.phase = opts.skipIntro || opts.hold ? 'fight' : 'intro'
    if (opts.hold) {
      this.fastForward()
    } else {
      this.buildAhead(opts.replay ?? [])
    }
  }

  // ─── Per render frame ─────────────────────────────────────────────────────

  /** Advance by one render frame of `realDt` seconds at battle `speed`. */
  frame(realDt: number, speed: number): void {
    if (realDt <= 0) return
    switch (this.phase) {
      case 'intro':
        this.introT += realDt * introRate(speed)
        if (this.introT >= INTRO_SECS) this.beginFight()
        break
      case 'fight': {
        const slow = this.slowmoLeft > 0
        if (slow) this.slowmoLeft = Math.max(0, this.slowmoLeft - realDt)
        this.stepSim(realDt * (slow ? this.slowmoRate : speed))
        break
      }
      case 'ending':
        this.tickEnding(realDt)
        break
      case 'done':
        if (this.slowmoLeft > 0) this.slowmoLeft = Math.max(0, this.slowmoLeft - realDt)
        break
    }
  }

  /** Lab: one sim step while paused (skips the rest of the intro). */
  stepOnce(): void {
    if (this.phase === 'intro') this.beginFight()
    if (this.phase === 'fight') this.stepSim(STEP)
  }

  /** The player cast the meteor: the future changed — rebuild the look-ahead. */
  inputsChanged(): void {
    if (this.phase === 'fight' || this.phase === 'intro') this.buildAhead(this.battle.inputs)
  }

  /** Effect-time multiplier (particles, CSS animations, delayed FX). */
  get visualRate(): number {
    return this.slowmoLeft > 0 ? this.slowmoRate : 1
  }

  /** 0..1 — how far between the last two sim steps the screen should draw. */
  get alpha(): number {
    return clamp01((this.simClock - this.battle.t) * BATTLE_HZ)
  }

  /** Seconds into the intro (clamped). */
  get introTime(): number {
    return Math.min(this.introT, INTRO_SECS)
  }

  dispose(): void {
    this.ahead = null
  }

  // ─── Internals ────────────────────────────────────────────────────────────

  private beginFight(): void {
    this.introT = INTRO_SECS
    this.phase = 'fight'
    this.cb.onFight?.()
  }

  private stepSim(simDt: number): void {
    const b = this.battle
    if (!b.over && simDt > 0) {
      b.step(simDt)
      this.simClock += simDt
      // The sim runs at most a few steps per call and may drop the rest of a
      // long hitch: never let our clock run more than one step ahead of it.
      if (this.simClock > b.t + STEP) this.simClock = b.t + STEP * 0.999
      if (this.simClock < b.t) this.simClock = b.t
    }
    const events = b.drainEvents()
    if (events.length) this.cb.onEvents?.(events)
    this.advanceAhead()
    if (b.over) this.enterEnding()
  }

  private enterEnding(): void {
    if (this.phase === 'ending' || this.phase === 'done') return
    this.phase = 'ending'
    this.result = this.battle.result
    if (this.result) this.cb.onOver?.(this.result)
    // No look-ahead armed the bullet time: play it after a knockout instead.
    if (!this.slowmoUsed && isKnockout(this.result)) this.startSlowmo(isPlayerKo(this.result))
    this.ahead = null
  }

  private tickEnding(realDt: number): void {
    if (this.slowmoLeft > 0) {
      this.slowmoLeft = Math.max(0, this.slowmoLeft - realDt)
      if (this.slowmoLeft > 0) return
    }
    this.endT += realDt
    const r = this.result ?? this.battle.result
    if (!r) return
    if (!this.bannerShown && this.endT >= BANNER_DELAY_SECS) {
      this.bannerShown = true
      this.cb.onBanner?.(r)
    }
    const endAt = BANNER_DELAY_SECS + (this.opts.endHoldSecs ?? END_HOLD_SECS)
    if (this.bannerShown && !this.wrappedUp && this.endT >= endAt - WRAP_UP_SECS) {
      this.wrappedUp = true
      this.cb.onWrapUp?.()
    }
    if (this.bannerShown && !this.finished && this.endT >= endAt) {
      this.finished = true
      this.phase = 'done'
      this.cb.onFinish?.(r)
    }
  }

  /**
   * #18 hero beat: a short, light bullet time (`secs` real at `rate`) for the freshly merged
   * unit's first hit. Presentation only (the sim is the same, just slower), at most once per
   * battle, only mid-fight and never over the killing blow's own slow-mo (which it does not use up).
   */
  heroBeat(secs = HERO_BEAT_SECS, rate = HERO_BEAT_RATE): boolean {
    if (this.heroBeatUsed || this.phase !== 'fight' || this.slowmoLeft > 0) return false
    this.heroBeatUsed = true
    this.slowmoLeft = secs
    this.slowmoRate = rate
    return true
  }

  private startSlowmo(win: boolean): void {
    if (this.slowmoUsed) return
    this.slowmoUsed = true
    this.slowmoLeft = win ? SLOWMO_WIN_SECS : SLOWMO_SECS
    this.slowmoRate = win ? SLOWMO_WIN_RATE : SLOWMO_RATE
    this.cb.onSlowmo?.(win)
  }

  private buildAhead(inputs: readonly BattleInput[]): void {
    const f = this.opts.factory
    if (!f || this.slowmoUsed) { this.ahead = null; return }
    try {
      const a = f(this.battle.init, inputs)
      this.ahead = a
      this.catchUp(a, this.battle.t + LOOKAHEAD_SECS)
    } catch (err) {
      console.warn('[legion-arena] look-ahead unavailable', err)
      this.ahead = null
    }
  }

  private catchUp(a: ArenaBattle, target: number): void {
    let guard = 0
    while (!a.over && a.t < target - 1e-9 && guard++ < MAX_FF_STEPS) {
      a.step(Math.min(0.2, target - a.t + STEP * 0.01))
      a.drainEvents()
    }
    a.drainEvents()
  }

  private advanceAhead(): void {
    const a = this.ahead
    if (!a || this.slowmoUsed) return
    if (!a.over) this.catchUp(a, this.battle.t + LOOKAHEAD_SECS)
    if (a.over && isKnockout(a.result)) {
      const koAt = a.result!.duration
      if (this.battle.t >= koAt - SLOWMO_LEAD_SECS) this.startSlowmo(isPlayerKo(a.result))
    }
  }

  private fastForward(): void {
    const b = this.battle
    let guard = 0
    while (!b.over && guard++ < MAX_FF_STEPS) {
      b.step(0.2)
      b.drainEvents()
    }
    b.drainEvents()
    this.simClock = b.t
    this.result = b.result
    this.introT = INTRO_SECS
    this.phase = 'done'
    this.bannerShown = true
    this.wrappedUp = true
    this.finished = true
    this.slowmoUsed = true
  }
}
