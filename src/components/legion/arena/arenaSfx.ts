/**
 * Arena SFX with MIW's throttling (BattleArena.vue): a busy fight must stay
 * punchy for a beat and then fall quiet rather than machine-gun the same
 * sample. Three mechanisms:
 *
 *   • per-GROUP minimum gap (`throttled`) — shots, deaths, chains…
 *   • a sliding WINDOW for melee clashes — at most CLASH_MAX distinct clash
 *     sounds per CLASH_WINDOW_MS.
 *   • elemental IMPACTS (`impact`) — a family's hit lands with its element's
 *     sound (fire crackle, ice shatter, stone crumble, …), at most one per
 *     element per IMPACT_GAP_MS and IMPACT_MAX per IMPACT_WINDOW_MS overall,
 *     never the same variant twice in a row.
 *
 * Pure apart from the injected `play` / clock / random (unit-tested).
 */
import type { FamilyId } from '@/game/legion/types'

export type PlayFn = (name: string, volume: number, pitch?: number) => void

export const CLASH_WINDOW_MS = 1500
export const CLASH_MAX = 5
export const IMPACT_WINDOW_MS = 1000
export const IMPACT_MAX = 8
export const IMPACT_GAP_MS = 70

/** The eight elemental hit families (scripts/sfx/legion-sfx.html `hit-*`). */
export type ImpactKind = 'fire' | 'ice' | 'stone' | 'wind' | 'water' | 'cosmic' | 'shadow' | 'nature'
export const IMPACT_KINDS: readonly ImpactKind[] = ['fire', 'ice', 'stone', 'wind', 'water', 'cosmic', 'shadow', 'nature']

/**
 * The arena's procedurally named sounds: `prefix-n` (n = 1…variants), or
 * `prefix-kind-n`. Read by scripts/sfx (QA + mix check) — keep one entry per line.
 */
export const ARENA_SFX = {
  clash: { prefix: 'clash', variants: 5, gain: 0.02 },
  shot: { prefix: 'unit-shot', variants: 3, gain: 0.012 },
  impact: { prefix: 'hit', variants: 3, gain: 0.026, kinds: ['fire', 'ice', 'stone', 'wind', 'water', 'cosmic', 'shadow', 'nature'] }
}

/** Every name this module can play (for the preload + the shipped-file test). */
export const arenaSfxNames = (): string[] => [
  ...Array.from({ length: ARENA_SFX.clash.variants }, (_, i) => `clash-${i + 1}`),
  ...Array.from({ length: ARENA_SFX.shot.variants }, (_, i) => `unit-shot-${i + 1}`),
  ...IMPACT_KINDS.flatMap((k) => Array.from({ length: ARENA_SFX.impact.variants }, (_, i) => `hit-${k}-${i + 1}`))
]

const FAMILY_IMPACT: Record<FamilyId, ImpactKind> = {
  ember: 'fire', frost: 'ice', stone: 'stone', sky: 'wind', tide: 'water', curio: 'cosmic', void: 'shadow', wild: 'nature',
  phoenix: 'fire', frostfire: 'ice', tempest: 'wind', glacier: 'ice', grove: 'nature', starfold: 'cosmic'
}
const ELEMENT_IMPACT: Record<string, ImpactKind> = {
  fire: 'fire', ice: 'ice', stone: 'stone', wind: 'wind', water: 'water', cosmic: 'cosmic', shadow: 'shadow', gold: 'stone'
}
/** A hit's sound: the attacker's family first (Wild fights as `stone` in the sim
 *  but sounds like leaves), else its element (walkers, bosses). */
export const impactKindFor = (family: FamilyId | null | undefined, element: string): ImpactKind =>
  (family ? FAMILY_IMPACT[family] : undefined) ?? ELEMENT_IMPACT[element] ?? 'stone'

export interface ArenaSfx {
  throttled(group: string, name: string, volume: number, pitch?: number, minGapMs?: number): boolean
  clash(rank: number): boolean
  shot(): boolean
  /** An elemental hit; `weight` scales the gain (a hit on your own unit reads softer). */
  impact(kind: ImpactKind, weight?: number): boolean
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
  const impactTimes: number[] = []
  const lastVariant = new Map<ImpactKind, number>()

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
    const n = 1 + ((rand() * ARENA_SFX.clash.variants) | 0)
    play(`clash-${n}`, ARENA_SFX.clash.gain, 0.9 + Math.min(8, rank) * 0.035)
    return true
  }

  const shot = (): boolean => {
    const n = 1 + ((rand() * ARENA_SFX.shot.variants) | 0)
    return throttled('shot', `unit-shot-${n}`, ARENA_SFX.shot.gain, 1.2 + rand() * 0.2, 120)
  }

  const impact = (kind: ImpactKind, weight = 1): boolean => {
    const t = now()
    while (impactTimes.length && t - impactTimes[0]! > IMPACT_WINDOW_MS) impactTimes.shift()
    if (impactTimes.length >= IMPACT_MAX) return false
    const prev = last.get(`impact-${kind}`)
    if (prev !== undefined && t - prev < IMPACT_GAP_MS) return false
    last.set(`impact-${kind}`, t)
    impactTimes.push(t)
    const count = ARENA_SFX.impact.variants
    let n = 1 + ((rand() * count) | 0)
    if (n === lastVariant.get(kind)) n = (n % count) + 1
    lastVariant.set(kind, n)
    // ±4 % around the file's pitch: variety without leaving the key's orbit.
    play(`hit-${kind}-${n}`, ARENA_SFX.impact.gain * weight, 0.96 + rand() * 0.08)
    return true
  }

  return {
    throttled,
    clash,
    shot,
    impact,
    once: (name, volume, pitch = 1) => play(name, volume, pitch),
    reset: () => { last.clear(); clashTimes.length = 0; impactTimes.length = 0; lastVariant.clear() }
  }
}
