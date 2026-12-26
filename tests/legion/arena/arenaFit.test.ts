import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount } from '@vue/test-utils'
import { PLAYER_SLOT_POS } from '@/game/legion/layout'
import { FAMILIES, FUSION_ORDER } from '@/game/legion/families'
import {
  battleDropPx, battleHudPx, battleUnitPx, isSmallArena, shopSlotPos, shopUnitPx, SMALL_ARENA_H, SMALL_ARENA_W, SMALL_SLOT_POS
} from '@/components/legion/arena/arenaFit'
import ArenaUnit from '@/components/legion/arena/ArenaUnit.vue'

// the test build ships an empty asset manifest: every painting is "there" here
vi.mock('@/use/useArtOverrides', async (orig) => ({ ...(await orig<object>()), shippedSrc: (p: string) => `./${p}` }))

const read = (p: string): string => readFileSync(resolve(__dirname, '../../../src', p), 'utf8').replace(/\r\n/g, '\n')
/** The shop arena on an iPhone Air inside CrazyGames: on its side, upright (px). */
const PHONES = [[390, 282], [404, 187], [404, 215]] as const

describe('a phone arena (owner 2026-12-26: "everything overlaps everything")', () => {
  it('keeps the slot order, rows and columns of the sim layout', () => {
    expect(SMALL_SLOT_POS).toHaveLength(PLAYER_SLOT_POS.length)
    const order = (t: readonly { y: number }[]) => t.map((p, i) => [p.y, i]).sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!).map((x) => x[1])
    expect(order(SMALL_SLOT_POS)).toEqual(order(PLAYER_SLOT_POS))
    for (const [front, back] of [[0, 5], [1, 3], [2, 4]] as const) {
      expect(SMALL_SLOT_POS[front]!.x).toBeGreaterThan(SMALL_SLOT_POS[back]!.x)
      expect(SMALL_SLOT_POS[front]!.y).toBe(SMALL_SLOT_POS[back]!.y)
    }
  })

  it('no two pads touch, and every pad stands inside the frame', () => {
    for (const [w, h] of PHONES) {
      expect(isSmallArena(w, h)).toBe(true)
      const u = shopUnitPx(w, h)
      const padW = u * 1.12
      const padH = padW * 292 / 512
      SMALL_SLOT_POS.forEach((a, i) => {
        expect(a.x / 100 * w - padW / 2).toBeGreaterThan(14)
        expect(a.y / 100 * h + padH * 0.6).toBeLessThan(h - 14)
        SMALL_SLOT_POS.slice(i + 1).forEach((b) => {
          const apart = Math.abs(a.x - b.x) / 100 * w >= padW || Math.abs(a.y - b.y) / 100 * h >= padH
          expect(apart, `${w}x${h}: ${JSON.stringify([a, b])}`).toBe(true)
        })
      })
    }
  })

  it('a roomy arena is untouched', () => {
    expect(isSmallArena(820, 700)).toBe(false)
    expect(shopSlotPos(0, false)).toEqual(PLAYER_SLOT_POS[0])
    expect(battleUnitPx(1300, 760)).toBe(150)
    expect(shopUnitPx(820, 700)).toBe(120)
  })

  it('a short fight is drawn lower, so the top row clears the HUD; a tall one is not moved', () => {
    const top = Math.min(...PLAYER_SLOT_POS.map((p) => p.y)) / 100
    const drop = (w: number, h: number, vmin: number) => battleDropPx(h, battleUnitPx(w, h), battleHudPx(vmin, true))
    expect(drop(1300, 760, 860)).toBe(0)
    expect(drop(404, 480, 420)).toBe(0)
    for (const [w, h, vmin] of [[760, 335, 395], [650, 275, 331]] as const) {
      const d = drop(w, h, vmin)
      expect(d).toBeLessThanOrEqual(h * 0.09)
      // the painted head stands under the bars, and its feet still on the ground
      expect(top * h + d - battleUnitPx(w, h) * 1.05).toBeGreaterThan(battleHudPx(vmin, false))
    }
  })

  it('the CSS mirrors the same limits and sizes', () => {
    const query = `@container (max-width: ${SMALL_ARENA_W}px) or (max-height: ${SMALL_ARENA_H}px)`
    for (const f of ['LineView', 'EnemyPreview']) {
      const css = read(`components/legion/arena/${f}.vue`)
      expect(css).toContain(query)
      expect(css).toContain('--u: clamp(36px, min(15cqw, 18.5cqh), 120px)')
    }
  })
})

describe('kit frames on an iPhone', () => {
  it('every panel-frame / unitbar-frame border-image carries `fill`', () => {
    for (const f of ['views/LegionScene.vue', 'components/legion/RecapCard.vue', 'components/legion/meta/GarrisonReportModal.vue', 'components/legion/arena/ArenaUnit.vue']) {
      const rules = read(f).split('\n').filter((l) => /border-image:.*--rk-(panel|unitbar)-frame/.test(l))
      expect(rules.length, f).toBeGreaterThan(0)
      for (const l of rules) expect(l, f).toMatch(/% fill \//)
    }
  })
})

describe('the ground under a unit', () => {
  it('a fusion stands on both parents\' painted sigils, never on the drawn ellipse', () => {
    for (const family of FUSION_ORDER) {
      const w = mount(ArenaUnit, { props: { look: { kind: 'fighter', tier: 183 }, family, rank: 3 }, shallow: true })
      const styles = w.findAll('.au-sigil').map((s) => s.attributes('style') ?? '')
      expect(styles).toHaveLength(2)
      FAMILIES[family].parents!.forEach((p, i) => expect(styles[i]).toContain(`ground/${p}.webp`))
      expect(w.find('.au-ring').exists()).toBe(false)
    }
  })
})
