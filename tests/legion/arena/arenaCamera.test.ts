import { describe, expect, it } from 'vitest'
import { cameraTransform, maxPan, pushInOn, PUSH_IN_SCALE } from '@/use/useArenaCamera'

/** Where arena point p (percent) lands after `scale(s) translate(d)` about the centre. */
const land = (p: number, s: number, d: number): number => 50 + s * (p - 50 + d)

describe('arena camera push-in (0.6.1)', () => {
  it('pulls the killing blow toward the middle', () => {
    const c = pushInOn(80, 40)
    expect(Math.abs(land(80, c.s, c.dx) - 50)).toBeLessThan(30)
    expect(c.dx).toBeLessThan(0)
    expect(c.dy).toBeGreaterThan(0)
  })
  it('never shows an edge of the scaled backdrop, wherever the blow lands', () => {
    for (const x of [0, 5, 20, 50, 80, 95, 100]) {
      for (const y of [0, 20, 50, 86, 100]) {
        const c = pushInOn(x, y)
        // the scaled box must still cover 0..100 on both axes
        for (const d of [c.dx, c.dy]) {
          expect(land(0, c.s, d)).toBeLessThanOrEqual(0 + 1e-9)
          expect(land(100, c.s, d)).toBeGreaterThanOrEqual(100 - 1e-9)
        }
      }
    }
    expect(maxPan(PUSH_IN_SCALE)).toBeGreaterThan(5)
  })
  it('rests as no transform at all', () => {
    expect(cameraTransform({ s: 1, dx: 0, dy: 0 })).toBe('')
    expect(cameraTransform(pushInOn(70, 50))).toMatch(/^scale\(1\.28\) translate\(/)
  })
})
