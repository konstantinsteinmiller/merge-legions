import { describe, it, expect, beforeEach } from 'vitest'
import {
  announceNewTier, revealTargets, retargetReveal, claimRevealSound, activeReveal, __resetTierReveal
} from '@/use/useTierReveal'

describe("useTierReveal — the Legions `{ kind: 'el', key }` target", () => {
  beforeEach(() => __resetTierReveal())

  it('targets a unit holder by its data-reveal-key', () => {
    announceNewTier(10, { kind: 'el', key: 'bench-3' })
    expect(revealTargets({ kind: 'el', key: 'bench-3' })).toBe(true)
    expect(revealTargets({ kind: 'el', key: 'bench-2' })).toBe(false)
    // Never confused with the predecessor's kinds.
    expect(revealTargets({ kind: 'grid', idx: 3 })).toBe(false)
  })

  it('follows the unit when it moves (same reveal, new key)', () => {
    const r = announceNewTier(10, { kind: 'el', key: 'bench-3' })
    retargetReveal({ kind: 'el', key: 'bench-3' }, { kind: 'el', key: 'line-0' })
    expect(activeReveal.value?.id).toBe(r.id)
    expect(revealTargets({ kind: 'el', key: 'line-0' })).toBe(true)
    expect(revealTargets({ kind: 'el', key: 'bench-3' })).toBe(false)
  })

  it('hands the reveal sting to exactly one caller', () => {
    announceNewTier(10, { kind: 'el', key: 'line-2' })
    expect(claimRevealSound({ kind: 'el', key: 'bench-0' })).toBe(false)
    expect(claimRevealSound({ kind: 'el', key: 'line-2' })).toBe(true)
    expect(claimRevealSound({ kind: 'el', key: 'line-2' })).toBe(false)
  })

  it('keeps the existing kinds working', () => {
    announceNewTier(4, { kind: 'grid', idx: 5 })
    expect(revealTargets({ kind: 'grid', idx: 5 })).toBe(true)
    announceNewTier(7, { kind: 'fighter', fighterId: 9 })
    expect(revealTargets({ kind: 'fighter', fighterId: 9 })).toBe(true)
  })
})
