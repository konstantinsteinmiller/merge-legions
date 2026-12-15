/**
 * The portal's vortex is depth-sorted among the battle units (owner,
 * 2026-12-15): back-row enemies (feet above its ground line) are drawn BEFORE
 * it — behind the rift — and the front rows after it. Collapsed (k = 0), it is
 * not drawn at all.
 */
import { describe, expect, it, vi } from 'vitest'
import { ArenaUnitLayer, CanvasUnit } from '@/components/legion/arena/arenaCanvas'

/** A canvas whose 2D context accepts every call (jsdom has none). */
const fakeCanvas = (): HTMLCanvasElement => {
  const ctx = new Proxy({}, { get: (_t, k) => (k === 'canvas' ? null : () => ({ addColorStop: () => {} })), set: () => true })
  return { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement
}

const unitAt = (y: number, id: string): CanvasUnit => {
  const u = new CanvasUnit({ look: { kind: 'walker', walker: 'slime' }, side: 'enemy', family: null, rank: 1, scale: 1 } as never)
  u.y = y
  ;(u as unknown as { id: string }).id = id
  return u
}

const order = (layer: ArenaUnitLayer): string[] => {
  const seen: string[] = []
  const proto = ArenaUnitLayer.prototype as unknown as Record<string, (...a: unknown[]) => void>
  const du = vi.spyOn(proto, 'drawUnit').mockImplementation((_x, u) => { seen.push((u as { id: string }).id) })
  const dp = vi.spyOn(proto, 'drawPortal').mockImplementation(() => { seen.push('portal') })
  layer.draw(0, 0, () => null)
  du.mockRestore()
  dp.mockRestore()
  return seen
}

describe('the portal in the unit layer', () => {
  it('draws back-row units behind the vortex and the front rows before it', () => {
    const layer = new ArenaUnitLayer()
    layer.attach(fakeCanvas(), 800, 400)
    // the enemy slots: y 34 % and 40 % are the back row, 54 / 64 / 70 % the front
    layer.units = [unitAt(0.7 * 400, 'front-70'), unitAt(0.34 * 400, 'back-34'), unitAt(0.54 * 400, 'front-54'), unitAt(0.4 * 400, 'back-40')]
    layer.portal = { x: 0.81 * 800, y: 0.47 * 400, img: null, k: 1, alpha: 1, boss: false }
    expect(order(layer)).toEqual(['back-34', 'back-40', 'portal', 'front-54', 'front-70'])
  })

  it('collapsed: no vortex at all; everyone behind it: drawn last', () => {
    const layer = new ArenaUnitLayer()
    layer.attach(fakeCanvas(), 800, 400)
    layer.units = [unitAt(100, 'a')]
    layer.portal = { x: 600, y: 188, img: null, k: 0, alpha: 1, boss: false }
    expect(order(layer)).toEqual(['a'])
    layer.portal.k = 0.8
    expect(order(layer)).toEqual(['a', 'portal'])
  })
})
