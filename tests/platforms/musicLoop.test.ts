import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The gapless music element (src/use/musicLoop.ts) replaces the looping <audio>
// element with an AudioBufferSourceNode loop — an <audio loop> leaves a 6–9 ms
// hole at every wrap. It must keep every silence guarantee the <audio> element
// had, through the SAME registry (useAssets: suspendAllAudio / resumeAllAudio /
// killOneShotSfx), so these tests drive it through that registry:
//
//   • pause() STOPS the source (a stopped node cannot thaw under an ad when a
//     portal SDK drops the pause gate early), play() resumes where it left off
//   • the suspend gate pauses a playing track and restores it afterwards
//   • a track hard-stopped before the ad (forceStopMusic) is NOT restarted
//   • killOneShotSfx() leaves it alone (loop = true → owned by forceStopMusic)
//
// …and the in-game level: the default slider puts every track at the same bed
// level, ≈5 dB under the SFX stingers.

interface FakeNode {
  buffer: unknown; loop: boolean; playbackRate: { value: number }
  connect: () => void; disconnect: () => void
  start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>
}
const makeCtx = () => {
  const nodes: FakeNode[] = []
  const gain = { value: 0, cancelScheduledValues: () => {}, setTargetAtTime (v: number) { this.value = v } }
  const ctx = {
    currentTime: 0,
    destination: {},
    createGain: () => ({ gain, connect: () => {} }),
    createBufferSource: () => {
      const n: FakeNode = { buffer: null, loop: false, playbackRate: { value: 1 }, connect: () => {}, disconnect: () => {}, start: vi.fn(), stop: vi.fn() }
      nodes.push(n)
      return n
    }
  }
  return { ctx: ctx as unknown as AudioContext & { currentTime: number }, nodes, gain }
}

const loaded = async (el: { load: () => void, addEventListener: (t: string, f: () => void, o?: { once: boolean }) => void }) => {
  const ready = new Promise<void>((resolve) => el.addEventListener('canplaythrough', () => resolve(), { once: true }))
  el.load()
  await ready
}

beforeEach(() => {
  vi.resetModules()
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })))
  vi.stubGlobal('OfflineAudioContext', class {
    decodeAudioData (_d: ArrayBuffer, ok?: (b: unknown) => void) { const b = { duration: 88 }; ok?.(b); return Promise.resolve(b) }
  })
})
afterEach(() => { vi.unstubAllGlobals() })

describe('MusicLoopElement', () => {
  it('loops a buffer source, and pause() stops it (not a freeze) then play() resumes in place', async () => {
    const { MusicLoopElement } = await import('@/use/musicLoop')
    const { ctx, nodes } = makeCtx()
    const el = new MusicLoopElement(ctx)
    el.src = 'audio/music/legions-theme.ogg'
    await loaded(el)
    ctx.currentTime = 10
    await el.play()
    expect(el.paused).toBe(false)
    expect(nodes).toHaveLength(1)
    expect(nodes[0]!.loop).toBe(true)
    expect(nodes[0]!.start).toHaveBeenCalledWith(0, 0)
    ctx.currentTime = 12.5
    el.pause()
    expect(el.paused).toBe(true)
    expect(nodes[0]!.stop).toHaveBeenCalledTimes(1)
    await el.play()
    expect(nodes).toHaveLength(2)
    expect(nodes[1]!.start).toHaveBeenCalledWith(0, 2.5)
  })

  it('assigning src rewinds (like <audio>) and refuses to play before it is decoded', async () => {
    const { MusicLoopElement } = await import('@/use/musicLoop')
    const { ctx } = makeCtx()
    const el = new MusicLoopElement(ctx)
    el.src = 'audio/music/legions-theme.ogg'
    await expect(el.play()).rejects.toThrow()
    await loaded(el)
    await el.play()
    ctx.currentTime = 5
    el.src = 'audio/music/legions-theme.ogg'
    expect(el.paused).toBe(true)
    expect(el.currentTime).toBe(0)
  })

  it('the suspend gate pauses a playing track and restores it', async () => {
    const { MusicLoopElement } = await import('@/use/musicLoop')
    const { registerHtmlAudio, suspendAllAudio, resumeAllAudio } = await import('@/use/useAssets')
    const { ctx, nodes } = makeCtx()
    const el = new MusicLoopElement(ctx)
    el.src = 'audio/music/legions-theme.ogg'
    await loaded(el)
    await el.play()
    registerHtmlAudio(el as unknown as HTMLAudioElement)
    suspendAllAudio()
    expect(el.paused).toBe(true)
    expect(nodes[0]!.stop).toHaveBeenCalledTimes(1)
    resumeAllAudio()
    expect(el.paused).toBe(false)
    expect(nodes).toHaveLength(2)
  })

  it('a track hard-stopped before the ad (forceStopMusic) is NOT restarted by the gate', async () => {
    const { MusicLoopElement } = await import('@/use/musicLoop')
    const { registerHtmlAudio, suspendAllAudio, resumeAllAudio } = await import('@/use/useAssets')
    const { ctx, nodes } = makeCtx()
    const el = new MusicLoopElement(ctx)
    el.src = 'audio/music/legions-theme.ogg'
    await loaded(el)
    await el.play()
    registerHtmlAudio(el as unknown as HTMLAudioElement)
    el.pause() // forceStopMusic
    el.volume = 0
    suspendAllAudio()
    resumeAllAudio() // an SDK dropping the gate early
    expect(el.paused).toBe(true)
    expect(nodes).toHaveLength(1)
  })

  it('killOneShotSfx() leaves the music to forceStopMusic (loop = true)', async () => {
    const { MusicLoopElement } = await import('@/use/musicLoop')
    const { registerHtmlAudio, killOneShotSfx } = await import('@/use/useAssets')
    const { ctx, nodes } = makeCtx()
    const el = new MusicLoopElement(ctx)
    el.src = 'audio/music/legions-theme.ogg'
    await loaded(el)
    await el.play()
    registerHtmlAudio(el as unknown as HTMLAudioElement)
    killOneShotSfx()
    expect(el.loop).toBe(true)
    expect(el.paused).toBe(false)
    expect(nodes[0]!.stop).not.toHaveBeenCalled()
  })

  it('volume is clamped and applied to the output gain', async () => {
    const { MusicLoopElement } = await import('@/use/musicLoop')
    const { ctx, gain } = makeCtx()
    const el = new MusicLoopElement(ctx)
    el.volume = 2
    expect(el.volume).toBe(1)
    expect(gain.value).toBe(1)
    el.volume = Number.NaN
    expect(el.volume).toBe(0)
  })

  it('falls back to a looping <audio> element without Web Audio', async () => {
    const { createMusicElement } = await import('@/use/musicLoop')
    const el = createMusicElement(null)
    expect(el instanceof HTMLAudioElement).toBe(true)
    expect(el.loop).toBe(true)
  })
})

describe('in-game music level', () => {
  const lufs = (file: number, gain: number) => file + 20 * Math.log10(gain)

  it('sits at ≈ −47 LUFS at the default slider — 5 dB under the −42 LUFS stingers', async () => {
    const { musicLevel } = await import('@/use/useSound')
    const { DEFAULT_MUSIC_VOLUME, MUSIC_TRACK_LUFS } = await import('@/use/useUser')
    expect(lufs(MUSIC_TRACK_LUFS.legions, musicLevel(DEFAULT_MUSIC_VOLUME, 'legions'))).toBeCloseTo(-47, 1)
  })

  it('never exceeds the stingers at the top of the slider, and 0 is silence', async () => {
    const { musicLevel } = await import('@/use/useSound')
    const { MUSIC_TRACK_LUFS } = await import('@/use/useUser')
    expect(lufs(MUSIC_TRACK_LUFS.legions, musicLevel(1, 'legions'))).toBeLessThanOrEqual(-42)
    expect(musicLevel(0, 'legions')).toBe(0)
  })

  it('a save from the 0.06-default days keeps its level; a hand-picked 0.06 stays quiet', async () => {
    const boot = async () => {
      vi.resetModules()
      const state = await import('@/use/useEpicState')
      const user = await import('@/use/useUser')
      const { musicLevel } = await import('@/use/useSound')
      return { state, user, level: () => lufs(user.MUSIC_TRACK_LUFS.legions, musicLevel(user.default().userMusicVolume.value, 'legions')) }
    }
    localStorage.clear()
    localStorage.setItem('merge-legions_state', JSON.stringify({ spinner_user_music_volume: 0.06 }))
    const old = await boot()
    expect(old.state.getState(old.user.MUSIC_KEY)).toBe(0.06) // really read from the save
    expect(old.level()).toBeCloseTo(-47, 1)
    old.user.default().setSettingValue('music', 0.06)
    expect(old.level()).toBeLessThan(-60)
    old.state.flushPersist()
    expect((await boot()).level()).toBeLessThan(-60)
    localStorage.clear()
    vi.resetModules()
  })

  it('loudness-matches every track, so switching tracks never jumps the level', async () => {
    const { musicLevel } = await import('@/use/useSound')
    const { MUSIC_TRACK_LUFS, MUSIC_TRACK_FILES } = await import('@/use/useUser')
    const levels = (Object.keys(MUSIC_TRACK_FILES) as (keyof typeof MUSIC_TRACK_FILES)[])
      .map((t) => lufs(MUSIC_TRACK_LUFS[t], musicLevel(0.6, t)))
    for (const l of levels) expect(l).toBeCloseTo(levels[0]!, 5)
  })

  it('defaults to the Legions Theme', async () => {
    const { DEFAULT_MUSIC_TRACK, MUSIC_TRACK_FILES, normalizeMusicTrack } = await import('@/use/useUser')
    expect(DEFAULT_MUSIC_TRACK).toBe('legions')
    expect(MUSIC_TRACK_FILES.legions).toBe('legions-theme.ogg')
    expect(normalizeMusicTrack('trance')).toBe('legions')
    expect(normalizeMusicTrack('battle')).toBe('battle')
  })
})
