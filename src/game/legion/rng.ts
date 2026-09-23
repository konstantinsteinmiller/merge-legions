/**
 * Seeded randomness for Merge Legions. PURE and deterministic across engines:
 * only 32-bit integer math (`Math.imul`, `>>>`), so Chrome, Firefox, Safari,
 * Node and the Cloudflare Worker produce the same stream from the same seed —
 * which is what lets a battle be re-simulated server-side and a shop reroll be
 * reproduced after a reload.
 *
 * NEVER use `Math.random()` in game logic under `src/game/legion/`.
 */

/** 32-bit FNV-1a style mix of any number of integers / strings into one seed. */
export const hashSeed = (...parts: (number | string)[]): number => {
  let h = 0x811c9dc5
  for (const p of parts) {
    const s = typeof p === 'number' ? String(Math.floor(p)) : p
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i)
      h = Math.imul(h, 0x01000193)
    }
    // Separator so ('1','23') and ('12','3') differ.
    h ^= 0xff
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

export interface Rng {
  /** Float in [0, 1). */
  next(): number
  /** Integer in [0, n). */
  int(n: number): number
  /** Float in [min, max). */
  range(min: number, max: number): number
  /** True with probability p. */
  chance(p: number): boolean
  /** A uniformly chosen element (undefined for an empty array). */
  pick<T>(arr: readonly T[]): T | undefined
  /** Weighted index choice; weights ≤ 0 are never picked. -1 if all are ≤ 0. */
  weighted(weights: readonly number[]): number
  /** In-place Fisher–Yates shuffle; returns the same array. */
  shuffle<T>(arr: T[]): T[]
  /** The current internal state (persist it to resume the stream). */
  state(): number
}

/** mulberry32 — tiny, fast, good enough for games, identical everywhere. */
export const createRng = (seed: number): Rng => {
  let a = seed >>> 0
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const rng: Rng = {
    next,
    int: (n) => (n <= 0 ? 0 : Math.floor(next() * n)),
    range: (min, max) => min + next() * (max - min),
    chance: (p) => next() < p,
    pick: (arr) => (arr.length ? arr[Math.floor(next() * arr.length)] : undefined),
    weighted: (weights) => {
      let total = 0
      for (const w of weights) if (w > 0) total += w
      if (total <= 0) return -1
      let r = next() * total
      for (let i = 0; i < weights.length; i++) {
        const w = weights[i]!
        if (w <= 0) continue
        r -= w
        if (r < 0) return i
      }
      // Float slack: the last positive weight.
      for (let i = weights.length - 1; i >= 0; i--) if (weights[i]! > 0) return i
      return -1
    },
    shuffle: (arr) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1))
        const tmp = arr[i]!
        arr[i] = arr[j]!
        arr[j] = tmp
      }
      return arr
    },
    state: () => a
  }
  return rng
}
