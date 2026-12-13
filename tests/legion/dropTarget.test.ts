// #playtest-flaws: a drop beside an empty pad must not resolve to the neighbour.
import { describe, expect, it } from 'vitest'
import { pickDropTarget } from '@/use/useLegionDrag'

/** A line slot box like LineView's: 1.2u wide, 1.32u tall, standing on its pad. */
const slot = (key: string, padX: number, padY: number, u = 60) => {
  const w = u * 1.2, h = u * 1.32
  const l = padX - w / 2, t = padY - h * 0.85
  return { key, l, t, r: l + w, b: t + h, area: w * h, ax: padX, ay: t + h * 0.6, w, h }
}

describe('pickDropTarget', () => {
  // Pads 44 px apart with 72 px wide boxes: neighbours overlap by ~40 %.
  const line = [slot('line-0', 100, 200), slot('line-1', 144, 200), slot('line-2', 188, 200)]

  it('a drop just above an empty pad picks that pad, not the overlapping neighbour', () => {
    // 11 px right of line-1's pad: inside line-1's AND line-2's boxes.
    expect(pickDropTarget(line, 155, 170)).toBe('line-1')
    expect(pickDropTarget(line, 140, 165)).toBe('line-1')
  })

  it('the old rule (smallest box) would have been a coin flip between equal boxes', () => {
    const under = line.filter((d) => 155 >= d.l && 155 <= d.r && 170 >= d.t && 170 <= d.b)
    expect(under.length).toBeGreaterThan(1)
  })

  it("a line-to-line merge does not resolve onto the dragged unit's own slot", () => {
    // Dragging line-0 and dropping between line-0 and line-1, nearer line-0.
    expect(pickDropTarget(line, 118, 170, 'line-0')).toBe('line-1')
    // …but over nothing else, the own slot is still a target (put back).
    expect(pickDropTarget([slot('line-0', 100, 200)], 100, 170, 'line-0')).toBe('line-0')
  })

  it('a box nested in a bigger zone still wins', () => {
    const zone = { key: 'sell', l: 0, t: 0, r: 400, b: 400, area: 160000, ax: 200, ay: 200, w: 400, h: 400 }
    const card = { key: 'relics', l: 180, t: 180, r: 240, b: 240, area: 3600, ax: 210, ay: 210, w: 60, h: 60 }
    expect(pickDropTarget([zone, card], 185, 185)).toBe('relics')
  })

  it('nothing under the point → null', () => {
    expect(pickDropTarget(line, 10, 10)).toBeNull()
  })
})
