import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
// The same call-site reader the SFX QA uses (scripts/sfx/sfx-qa.mjs): every
// playSound / sfx.once / sfx.throttled / spawnCoinExplosion name in
// src/components/legion/**, LegionScene.vue, useLegionDrag, useCoinExplosion and
// the three shared modals, plus the arena's procedural clash / shot / hit names.
import { legionNames } from '../scripts/sfx/legion-sfx-calls.mjs'
import { SFX_FALLBACKS } from '@/use/useSound'
import { GAMEPLAY_SFX } from '@/use/useSoundPreload'
import { arenaSfxNames, createArenaSfx, impactKindFor, IMPACT_GAP_MS, IMPACT_MAX } from '@/components/legion/arena/arenaSfx'
import { mergePitch, pipPitch, FOURTH_UP, FOURTH_DOWN } from '@/use/legionSfxPitch'

const sfxFile = (name: string): string => resolve(__dirname, '../public/audio/sfx', `${name}.ogg`)
const called = legionNames() as Map<string, { name: string; gain: number; sites: string[] }>

describe('every sound Merge Legions calls ships its own file', () => {
  it('reads the call sites (sanity: the reader is not silently empty)', () => {
    expect(called.size).toBeGreaterThan(60)
    for (const n of ['merge-pop', 'new-tier-reveal', 'ui-buy', 'fight-horn', 'victory', 'hit-fire-1', 'clash-5']) expect(called.has(n)).toBe(true)
  })

  it.each([...called.keys()].sort())('%s ships, with no placeholder in front of it', (name) => {
    expect(existsSync(sfxFile(name)), `public/audio/sfx/${name}.ogg (called from ${called.get(name)!.sites[0]})`).toBe(true)
    expect(SFX_FALLBACKS[name], `${name} still plays a placeholder until probed`).toBeUndefined()
  })

  it("lists every name the arena can make up (`clash-${n}`, `hit-${kind}-${n}`, …)", () => {
    for (const n of arenaSfxNames()) expect(called.has(n), n).toBe(true)
  })

  it('keeps placeholders only for names with no file, each pointing at one that ships', () => {
    for (const [name, placeholder] of Object.entries(SFX_FALLBACKS)) {
      expect(existsSync(sfxFile(name)), `${name} has a file — drop its placeholder`).toBe(false)
      expect(existsSync(sfxFile(placeholder)), `${name} → ${placeholder}`).toBe(true)
    }
  })

  it('preloads only shipped files', () => {
    for (const n of GAMEPLAY_SFX) expect(existsSync(sfxFile(n)), n).toBe(true)
  })
})

describe('transposed SFX stay in the soundtrack key (D major)', () => {
  const D_MAJOR = new Set([2, 4, 6, 7, 9, 11, 1]) // D E F# G A B C#
  const semitones = (rate: number): number => Math.round(12 * Math.log2(rate))
  // merge-pop / win-pip carry only A (9) and E (4): every shifted pair must land in key.
  const fifthInKey = (st: number): boolean => [9, 4].every((pc) => D_MAJOR.has((((pc + st) % 12) + 12) % 12))

  it('the merge pop climbs the D-major pentatonic by rank: D E F# A B D E', () => {
    const steps = [2, 3, 4, 5, 6, 7, 8].map((r) => semitones(mergePitch(r)))
    expect(steps).toEqual([-7, -5, -3, 0, 2, 5, 7])
    expect(steps.every(fifthInKey)).toBe(true)
    expect(mergePitch(12)).toBe(mergePitch(8)) // clamps past the deepest capstone
  })

  it('the ten win pips climb and stay in key', () => {
    const steps = Array.from({ length: 10 }, (_, i) => semitones(pipPitch(i)))
    for (let i = 1; i < steps.length; i++) expect(steps[i]!).toBeGreaterThan(steps[i - 1]!)
    expect(steps.every(fifthInKey)).toBe(true)
  })

  it('the interval shifts are exact fourths', () => {
    expect(semitones(FOURTH_UP)).toBe(5)
    expect(semitones(FOURTH_DOWN)).toBe(-5)
  })
})

describe('elemental impacts', () => {
  it('sound as the attacker family (Wild is leaves, not the sim\'s stone), else its element', () => {
    expect(impactKindFor('ember', 'fire')).toBe('fire')
    expect(impactKindFor('wild', 'stone')).toBe('nature')
    expect(impactKindFor('curio', 'cosmic')).toBe('cosmic')
    expect(impactKindFor(null, 'shadow')).toBe('shadow')
    expect(impactKindFor(null, 'gold')).toBe('stone')
  })

  it('throttle per element and overall, and never repeat a variant back to back', () => {
    let now = 0
    const play = (name: string) => { heard.push(name) }
    const heard: string[] = []
    const sfx = createArenaSfx(play, () => now, () => 0) // rand 0 → always wants variant 1
    expect(sfx.impact('fire')).toBe(true)
    expect(sfx.impact('fire')).toBe(false) // same element inside the gap
    expect(sfx.impact('ice')).toBe(true) // another element may land on the same beat
    now += IMPACT_GAP_MS
    expect(sfx.impact('fire')).toBe(true)
    expect(heard.filter((n) => n.startsWith('hit-fire'))).toEqual(['hit-fire-1', 'hit-fire-2'])
    // A busy fight: at most IMPACT_MAX per window, then quiet.
    const kinds = ['stone', 'wind', 'water', 'cosmic', 'shadow', 'nature', 'fire', 'ice', 'stone', 'wind'] as const
    let landed = 3
    for (const k of kinds) { now += 5; if (sfx.impact(k)) landed++ }
    expect(landed).toBe(IMPACT_MAX)
  })
})
