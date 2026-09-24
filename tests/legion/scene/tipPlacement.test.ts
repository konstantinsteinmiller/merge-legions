import { describe, expect, it } from 'vitest'
import { placeTip, tipMaxWidth } from '@/use/tipPlacement'

/**
 * Every Legions tooltip is placed by `placeTip`: inside the safe viewport with
 * an 8 px margin, flipped when its side has no room, the arrow on the anchor.
 * The bug it fixes: the trait-chip tip centred on a chip at the arena's LEFT
 * edge hung past the viewport's left edge on desktop (German trait lines).
 */

const chipAtLeftEdge = { left: 14, top: 60, width: 28, height: 36 }
const desktop = { width: 1280, height: 800 }
const inside = (p: { left: number; top: number }, tip: { width: number; height: number }, view: { width: number; height: number }, m = 8): boolean =>
  p.left >= m - 0.01 && p.top >= m - 0.01 && p.left + tip.width <= view.width - m + 0.01 && p.top + tip.height <= view.height - m + 0.01

describe('placeTip', () => {
  it('clamps a tip for a chip at the left edge inside the viewport, arrow still on the chip', () => {
    const tip = { width: 260, height: 74 }
    const p = placeTip({ anchor: chipAtLeftEdge, tip, view: desktop, prefer: 'below' })
    expect(p.left).toBe(8)
    expect(p.side).toBe('below')
    expect(p.top).toBe(60 + 36 + 8)
    // The arrow points at the chip's centre (x = 28), measured from the tip's left edge.
    expect(p.arrowX).toBe(28 - 8)
    expect(inside(p, tip, desktop)).toBe(true)
  })

  it('clamps at the right edge too', () => {
    const tip = { width: 200, height: 60 }
    const view = { width: 390, height: 844 }
    const p = placeTip({ anchor: { left: 360, top: 400, width: 24, height: 24 }, tip, view })
    expect(p.left + tip.width).toBe(390 - 8)
    expect(p.arrowX).toBeLessThanOrEqual(tip.width - 16)
    expect(inside(p, tip, view)).toBe(true)
  })

  it('flips to the other side when the preferred one has no room', () => {
    const tip = { width: 180, height: 90 }
    const view = { width: 844, height: 390 }
    // Anchor near the bottom: "below" does not fit → above.
    const p = placeTip({ anchor: { left: 400, top: 330, width: 30, height: 30 }, tip, view, prefer: 'below' })
    expect(p.side).toBe('above')
    expect(p.top + tip.height).toBeLessThanOrEqual(330 - 8 + 0.01)
    // Anchor near the top: "above" does not fit → below.
    const q = placeTip({ anchor: { left: 400, top: 20, width: 30, height: 30 }, tip, view, prefer: 'above' })
    expect(q.side).toBe('below')
  })

  it('fits on neither side: takes the roomier one and clamps vertically inside the viewport', () => {
    const tip = { width: 200, height: 300 }
    const view = { width: 320, height: 400 }
    const p = placeTip({ anchor: { left: 100, top: 150, width: 40, height: 40 }, tip, view, prefer: 'above' })
    expect(inside(p, tip, view)).toBe(true)
  })

  it('respects the safe-area insets', () => {
    const tip = { width: 240, height: 60 }
    const view = { width: 844, height: 390 }
    const p = placeTip({ anchor: { left: 10, top: 200, width: 30, height: 30 }, tip, view, insets: { left: 44, right: 44 } })
    expect(p.left).toBe(44 + 8)
  })

  it('never lets the arrow leave the bubble\'s rounded corners', () => {
    const tip = { width: 150, height: 50 }
    const p = placeTip({ anchor: { left: 0, top: 300, width: 6, height: 6 }, tip, view: { width: 390, height: 844 } })
    expect(p.arrowX).toBeGreaterThanOrEqual(16)
  })

  it('max width: the safe viewport minus the margins (320 px phone → 304)', () => {
    expect(tipMaxWidth(320)).toBe(304)
    expect(tipMaxWidth(844, { left: 44, right: 44 })).toBe(844 - 88 - 16)
  })
})
