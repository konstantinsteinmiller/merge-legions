import { describe, it, expect } from 'vitest'
import { ART_PATHS } from '@/game/artCatalogue'
import { ALL_RELICS, RELIC_DEFS } from '@/game/legion/relics'
import { ALL_BOSSES, ALL_WALKERS } from '@/game/legion/enemies'
import type { UnitLook } from '@/game/legion/types'
import type { ElementKind } from '@/game/ingredients'
import {
  WALKER_ART, WALKER_FALLBACK, BOSS_ORDER, bossArt, bossWave, bossForRound, lookArtKey, fighterLook,
  nativeFacing, isMirrored, lookVariant, projectileArt, impactArt, ownProjectileArt, ownImpactArt, RELIC_ART, hitVariant, fmtAmount,
  introProgress, INTRO_SECS, introRate
} from '@/components/legion/arena/arenaLook'

const ELEMENTS: ElementKind[] = ['fire', 'ice', 'wind', 'stone', 'water', 'cosmic', 'shadow', 'gold']

describe('arena looks', () => {
  it('maps every walker to the MIW painting the plan names', () => {
    expect(WALKER_ART).toEqual({
      slime: 'enemy-slime', caterpillar: 'enemy-slime-alt', goblin: 'enemy-runner',
      ogre: 'enemy-brute', centaur: 'enemy-spitter', dryad: 'enemy-warlock'
    })
    for (const w of ALL_WALKERS) {
      expect(ART_PATHS[WALKER_ART[w]]).toBeTruthy()
      expect(WALKER_FALLBACK[w]).toBeTruthy()
    }
  })

  it('has a painting for every boss, in MIW wave order', () => {
    expect([...BOSS_ORDER].sort()).toEqual([...ALL_BOSSES].sort())
    for (const b of ALL_BOSSES) expect(ART_PATHS[bossArt(b)]).toBeTruthy()
    expect(bossWave('slime-tower')).toBe(5)
    expect(bossWave('silver-dragon')).toBe(30)
    expect(bossForRound(5)).toBe('slime-tower')
    expect(bossForRound(10)).toBe('orc')
    expect(bossForRound(15)).toBe('fire-dragon')
  })

  it('resolves every look to a real art key', () => {
    const looks: UnitLook[] = [
      fighterLook('ember', 1), fighterLook('void', 8),
      { kind: 'walker', walker: 'centaur' }, { kind: 'boss', boss: 'worm' }
    ]
    for (const l of looks) expect(ART_PATHS[lookArtKey(l)]).toBeTruthy()
    expect(lookArtKey(fighterLook('ember', 2))).toBe('fighter-10')
  })

  it('mirrors paintings so each side faces the other', () => {
    const fighter = fighterLook('frost', 1)
    // Portraits face right: the player keeps them, the enemy mirrors them.
    expect(isMirrored(fighter, 1)).toBe(false)
    expect(isMirrored(fighter, -1)).toBe(true)
    // MIW walkers / bosses marched LEFT — already facing the player…
    expect(isMirrored({ kind: 'walker', walker: 'goblin' }, -1)).toBe(false)
    expect(isMirrored({ kind: 'boss', boss: 'orc' }, -1)).toBe(false)
    // …except the centaur, painted facing right.
    expect(nativeFacing({ kind: 'walker', walker: 'centaur' })).toBe(1)
    expect(isMirrored({ kind: 'walker', walker: 'centaur' }, -1)).toBe(true)
  })

  it('gives enemy fighters the evil variant (bots) or the crimson ghost rim (players)', () => {
    expect(lookVariant({ kind: 'fighter', tier: 3, corrupted: true }, 'enemy')).toBe('corrupted')
    expect(lookVariant({ kind: 'fighter', tier: 3, corrupted: false }, 'enemy')).toBe('ghost')
    expect(lookVariant({ kind: 'fighter', tier: 3, corrupted: false }, 'player')).toBe('normal')
    expect(lookVariant({ kind: 'walker', walker: 'slime' }, 'enemy')).toBe('normal')
  })
})

describe('projectile / impact art', () => {
  it('prefers the animated flight sheet, then the static sprite', () => {
    expect(projectileArt('fire')).toMatchObject({ anim: 'proj-anim-fire', still: 'proj-fire', tint: null })
    expect(projectileArt('ice')).toMatchObject({ anim: null, still: 'proj-ice' })
    expect(projectileArt('wind').anim).toBe('proj-anim-wind')
  })

  it('lets water (Tide) ride a tinted ice shard, and gold a tinted wind sheet', () => {
    const water = projectileArt('water')
    expect(water.still).toBe('proj-ice')
    expect(water.tint).toMatch(/hue-rotate/)
    expect(impactArt('water')).toMatchObject({ key: 'impact-ice' })
    expect(impactArt('water').tint).toBeTruthy()
    expect(projectileArt('gold').anim).toBe('proj-anim-wind')
  })

  it('gives water its OWN painted sheets to wear once they land — the borrow is only the fallback', () => {
    expect(ownProjectileArt('water')).toBe('proj-anim-water')
    expect(ownImpactArt('water')).toBe('impact-water')
    // The elements that already have their own art are left alone.
    for (const el of ['fire', 'ice', 'wind', 'stone', 'cosmic', 'shadow'] as ElementKind[]) {
      expect(ownProjectileArt(el)).toBeNull()
      expect(ownImpactArt(el)).toBeNull()
    }
  })

  it('never names an art key that does not exist', () => {
    for (const el of ELEMENTS) {
      const p = projectileArt(el)
      for (const k of [p.anim, p.still, impactArt(el).key, ownProjectileArt(el), ownImpactArt(el)]) if (k) expect(ART_PATHS[k]).toBeTruthy()
      expect(p.glow).toMatch(/^#/)
    }
  })
})

describe('relics, numbers, intro', () => {
  it('shows every relic with the icon battle.ts declares', () => {
    for (const r of ALL_RELICS) expect(RELIC_ART[r]).toBe(RELIC_DEFS[r].artKey)
  })

  it('styles hits by kind, crits and executes first', () => {
    expect(hitVariant('attack', false)).toBe('dmg')
    expect(hitVariant('attack', true)).toBe('crit')
    expect(hitVariant('execute', true)).toBe('execute')
    expect(hitVariant('burn', false)).toBe('burn')
    expect(hitVariant('meteor', false)).toBe('blast')
    expect(hitVariant('nova', false)).toBe('frost')
    expect(hitVariant('blackHole', false)).toBe('void')
  })

  it('keeps numbers short and never shows 0 for a real hit', () => {
    expect(fmtAmount(0.4)).toBe('1')
    expect(fmtAmount(42.6)).toBe('43')
    expect(fmtAmount(9999)).toBe('9999')
    expect(fmtAmount(12345)).toBe('12.3K')
    expect(fmtAmount(4_560_000)).toBe('4.56M')
  })

  it('walks every enemy out of the portal by the end of the intro, front slot first', () => {
    for (let s = 0; s < 5; s++) {
      expect(introProgress(0, s, false)).toBe(0)
      expect(introProgress(INTRO_SECS, s, false)).toBe(1)
    }
    expect(introProgress(0.5, 0, false)).toBeGreaterThan(introProgress(0.5, 4, false))
    expect(introProgress(INTRO_SECS, 0, true)).toBe(1)
    expect(introRate(2)).toBeGreaterThan(1)
    expect(introRate(0.25)).toBe(0.25)
  })
})
