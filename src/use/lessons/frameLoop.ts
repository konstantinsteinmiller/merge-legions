/**
 * One shared requestAnimationFrame for every animated lesson piece (arcs,
 * sparks, echoes). Runs only while something is subscribed.
 */
type FrameFn = (now: number) => void

const subs = new Set<FrameFn>()
let raf = 0

const loop = (now: number): void => {
  for (const f of [...subs]) {
    try { f(now) } catch (e) { console.warn('[lessons] frame callback failed', e) }
  }
  raf = subs.size ? requestAnimationFrame(loop) : 0
}

/** Subscribe to animation frames; returns the unsubscribe function. */
export const onLessonFrame = (fn: FrameFn): (() => void) => {
  subs.add(fn)
  if (!raf && typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(loop)
  return () => { subs.delete(fn) }
}

/**
 * DEV capture hook: when `window.__lessonTimeAt` holds a number, every animated
 * lesson piece renders as if that many ms had passed since its exposure began
 * (the screenshot script pairs it with pausing CSS animations at the same
 * instant). Always null in production builds.
 */
export const frozenLessonTime = (): number | null => {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null
  const v = (window as unknown as { __lessonTimeAt?: unknown }).__lessonTimeAt
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}
