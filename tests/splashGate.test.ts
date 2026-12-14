import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * ─── The splash gate (roadmap #14) ──────────────────────────────────────────
 *
 * The splash used to resolve on two boot bitmaps and a hard 4 s timer, so on a
 * slow link it faded before the scene had rendered and the whole first screen
 * popped in 11–12 s later. Now the scene registers every asset its first screen
 * shows, the bar counts them (the boot a fixed first share, the scene the rest)
 * and only the scene opens the gate. And a slot the screen renders is probed on
 * demand, so it can be waited for instead of popping in after.
 */

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.doUnmock('@/use/usePublicManifest')
  vi.doUnmock('@/use/useAssets')
})

const deferred = (): { p: Promise<void>; done: () => void } => {
  let done = (): void => {}
  const p = new Promise<void>((r) => { done = r })
  return { p, done }
}
const tick = async (): Promise<void> => { for (let i = 0; i < 4; i++) await Promise.resolve() }

describe('splash progress', () => {
  it('fills the boot share first, never runs backwards and never reads 100 before the gate opens', async () => {
    vi.resetModules()
    const m = await import('@/use/useAssets')
    const { loadingProgress } = m.default()
    const boot = deferred()
    m.trackSplashAsset(boot.p, 'boot')
    boot.done()
    await tick()
    // The boot alone is the first 20 %.
    expect(loadingProgress.value).toBe(19)

    const a = deferred()
    const b = deferred()
    m.trackSplashAsset(a.p)
    m.trackSplashAsset(b.p)
    a.done()
    await tick()
    const half = loadingProgress.value
    expect(half).toBeGreaterThan(19)
    expect(half).toBeLessThan(99)

    // The scene registers more: the bar holds, it does not drop.
    for (let i = 0; i < 6; i++) m.trackSplashAsset(new Promise<void>(() => {}))
    await tick()
    expect(loadingProgress.value).toBe(half)

    b.done()
    await tick()
    expect(loadingProgress.value).toBeGreaterThanOrEqual(half)
    expect(loadingProgress.value).toBeLessThan(100)
  })

  it('counts a failed asset as settled (a 404 cannot strand the splash)', async () => {
    vi.resetModules()
    const m = await import('@/use/useAssets')
    const { loadingProgress } = m.default()
    const p = Promise.reject(new Error('404'))
    p.catch(() => undefined)
    m.trackSplashAsset(p)
    await tick()
    expect(loadingProgress.value).toBe(79)
  })
})

/** An Image that "decodes" the instant it is given a src. */
class InstantImage {
  naturalWidth = 0
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  private _src = ''
  get src(): string { return this._src }
  set src(v: string) {
    this._src = v
    this.naturalWidth = 256
    queueMicrotask(() => this.onload?.())
  }
}

describe('art on demand', () => {
  it('probes a slot the first time something renders it, and reports it for the gate', async () => {
    vi.resetModules()
    vi.stubGlobal('Image', InstantImage)
    vi.doMock('@/use/usePublicManifest', () => ({
      publicAssetExists: (p: string) => p === 'images/units/fighter-101.webp'
    }))
    vi.doMock('@/use/useAssets', () => ({ resourceCache: { images: new Map() } }))
    const m = await import('@/use/useArtOverrides')
    expect(m.artSrc('fighter-101')).toBeNull()
    expect(m.demandedArtKeys()).toContain('fighter-101')
    await m.whenArtSettled(['fighter-101'])
    expect(m.artSrc('fighter-101')).toMatch(/fighter-101\.webp$/)
  })
})
