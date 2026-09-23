/**
 * Arena SFX with MIW's throttling (BattleArena.vue): a busy fight must stay
 * punchy for a beat and then fall quiet rather than machine-gun the same
 * sample. Two mechanisms:
 *
 *   • per-GROUP minimum gap (`throttled`) — shots, flesh hits, deaths, chains…
 *   • a sliding WINDOW for melee clashes — at most CLASH_MAX distinct clash
 *     sounds per CLASH_WINDOW_MS.
 *
 * Pure apart from the injected `play` / clock / random (unit-tested).
 */

export type PlayFn = (name: string, volume: number, pitch?: number) => void

export const CLASH_WINDOW_MS = 1500
export const CLASH_MAX = 5

export interface ArenaSfx {
  throttled(group: string, name: string, volume: number, pitch?: number, minGapMs?: number): boolean
  clash(rank: number): boolean
  shot(): boolean
  flesh(): boolean
  /** Unthrottled one-shot (banners, casts — rare by construction). */
  once(name: string, volume: number, pitch?: number): void
  reset(): void
}

export const createArenaSfx = (
  play: PlayFn,
  now: () => number = () => performance.now(),
  rand: () => number = Math.random
): ArenaSfx => {
  const last = new Map<string, number>()
  const clashTimes: number[] = []

  const throttled = (group: string, name: string, volume: number, pitch = 1, minGapMs = 100): boolean => {
    const t = now()
    const prev = last.get(group)
    if (prev !== undefined && t - prev < minGapMs) return false
    last.set(group, t)
    play(name, volume, pitch)
    return true
  }

  const clash = (rank: number): boolean => {
    const t = now()
    while (clashTimes.length && t - clashTimes[0]! > CLASH_WINDOW_MS) clashTimes.shift()
    if (clashTimes.length >= CLASH_MAX) return false
    clashTimes.push(t)
    const n = 1 + ((rand() * 5) | 0)
    play(`clash-${n}`, 0.02, 0.9 + Math.min(8, rank) * 0.035)
    return true
  }

  const shot = (): boolean => {
    const n = 1 + ((rand() * 3) | 0)
    return throttled('shot', `unit-shot-${n}`, 0.012, 1.2 + rand() * 0.2, 120)
  }

  const flesh = (): boolean => {
    const n = 1 + ((rand() * 2) | 0)
    return throttled('flesh', `flesh-hit-${n}`, 0.018, 0.95 + rand() * 0.2, 80)
  }

  return {
    throttled,
    clash,
    shot,
    flesh,
    once: (name, volume, pitch = 1) => play(name, volume, pitch),
    reset: () => { last.clear(); clashTimes.length = 0 }
  }
}
