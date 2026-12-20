import { describe, it, expect, vi } from 'vitest'
import { createArenaSfx, CLASH_MAX, CLASH_WINDOW_MS } from '@/components/legion/arena/arenaSfx'
import { FxClock } from '@/components/legion/arena/fxClock'
import { ArenaParticles } from '@/components/legion/arena/arenaParticles'

describe('arena SFX throttling (MIW rules)', () => {
  it('drops a group sound inside its minimum gap', () => {
    let now = 0
    const play = vi.fn()
    const sfx = createArenaSfx(play, () => now, () => 0)
    expect(sfx.throttled('boom', 'explosion-1', 0.03, 1, 150)).toBe(true)
    now = 100
    expect(sfx.throttled('boom', 'explosion-1', 0.03, 1, 150)).toBe(false)
    now = 160
    expect(sfx.throttled('boom', 'explosion-1', 0.03, 1, 150)).toBe(true)
    expect(play).toHaveBeenCalledTimes(2)
  })

  it('lets at most CLASH_MAX clashes through per sliding window', () => {
    let now = 0
    const play = vi.fn()
    const sfx = createArenaSfx(play, () => now, () => 0.5)
    let heard = 0
    for (let i = 0; i < 20; i++) { if (sfx.clash(3)) heard++; now += 10 }
    expect(heard).toBe(CLASH_MAX)
    now += CLASH_WINDOW_MS + 1
    expect(sfx.clash(3)).toBe(true)
    expect(play.mock.calls.every(([name]) => /^clash-[1-5]$/.test(name as string))).toBe(true)
  })
})

describe('FxClock (pausable effect time)', () => {
  it('runs jobs in due order and only as effect time advances', () => {
    const c = new FxClock()
    const out: string[] = []
    c.after(300, () => out.push('c'))
    c.after(100, () => out.push('a'))
    c.after(200, () => out.push('b'))
    c.advance(50)
    expect(out).toEqual([])
    // A paused game simply does not advance the clock: nothing fires.
    c.advance(0)
    expect(out).toEqual([])
    c.advance(250)
    expect(out).toEqual(['a', 'b', 'c'])
    expect(c.pending).toBe(0)
  })

  it('flushes leftovers on teardown and isolates a throwing job', () => {
    const c = new FxClock()
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const done = vi.fn()
    c.after(10, () => { throw new Error('boom') })
    c.after(20, done)
    c.advance(30)
    expect(done).toHaveBeenCalled()
    const later = vi.fn()
    c.after(1000, later)
    c.flush()
    expect(later).toHaveBeenCalled()
    spy.mockRestore()
  })
})

describe('ArenaParticles', () => {
  it('never exceeds its pool and dies back to idle', () => {
    const p = new ArenaParticles(32)
    p.burst('spark', 10, 10, '#fff', { count: 100 })
    expect(p.alive).toBe(32)
    for (let i = 0; i < 200; i++) p.update(16)
    expect(p.alive).toBe(0)
  })

  it('thins emissions under reduced motion', () => {
    const p = new ArenaParticles(64)
    p.thin = true
    p.burst('confetti', 0, 0, 'multi', { count: 20 })
    // the light tier (weak devices, reduced motion): a burst keeps at most 3 sparks (owner 2026-12-20: 4-8 at most)
    expect(p.alive).toBe(3)
  })
})
