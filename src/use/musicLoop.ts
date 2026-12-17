// ─── Gapless background-music loop on the shared AudioContext ───────────────
//
// `<audio loop>` is NOT sample-accurate. Measured in headless Chrome with
// scripts/music/loop-gap-test.mjs on legions-theme.ogg, every wrap inserts
// 282 samples (6.4 ms) at a 44.1 kHz context and 447 samples (9.3 ms) at
// 48 kHz: a tick plus a dip in the hall ambience every 88 s, on a loop that
// was mastered (tail folded onto its head) to have no seam at all. An
// AudioBufferSourceNode with `loop = true` measured 0 samples / 1 sample.
//
// `MusicLoopElement` duck-types exactly the parts of HTMLAudioElement that the
// music code (`useSound.useMusic`) and the global suspend registry
// (`useAssets`: registerHtmlAudio → suspendAllAudio / resumeAllAudio /
// killOneShotSfx) touch: `paused`, `play()`, `pause()`, `loop`, `volume`,
// `src`, `load()`, `playbackRate` and the `canplaythrough` event. So every
// silence guarantee applies to it unchanged:
//
//   • `pause()` STOPS the source node — it does not merely rely on the
//     ctx.suspend() freeze — so an ad SDK that drops the pause gate early can
//     never let the music thaw under the ad. `play()` restarts it from the
//     remembered position (what an <audio> element does after pause/play).
//   • `loop === true`, so `killOneShotSfx()` leaves it to `forceStopMusic()`,
//     exactly as it left the looping <audio> element.
//   • It plays through the SHARED AudioContext, so the ctx.suspend() inside
//     `suspendAllAudio()` silences it within the same call stack as well.
//
// The file is decoded at ITS OWN rate (a 44.1 kHz OfflineAudioContext), not the
// device rate: `decodeAudioData` on a 48 kHz context would resample the loop as
// a one-shot and smear its first and last samples; the source node instead
// resamples on the fly and wraps the loop point seamlessly.
//
// Cost: the decoded track lives in memory (legions-theme: 88 s × 2 ch × 44.1 kHz
// × 4 B ≈ 31 MB). Only the CURRENT track is kept — switching tracks in Options
// releases the previous buffer.

type Listener = (ev: Event) => void

const FILE_RATE = 44100

/** decodeAudioData, promise- or callback-style (older Safari). */
const decode = (c: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer> =>
  new Promise((resolve, reject) => {
    const p = c.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined
    if (p && typeof p.then === 'function') p.then(resolve, reject)
  })

let cachedUrl = ''
let cachedBuffer: Promise<AudioBuffer> | null = null

/** Fetch + decode a track at the file's rate. One track cached at a time. */
const decodeTrack = (url: string, ctx: AudioContext): Promise<AudioBuffer> => {
  if (cachedBuffer && cachedUrl === url) return cachedBuffer
  cachedUrl = url
  cachedBuffer = (async () => {
    // background tier (useAssets `audioFetch`): behind the post-load UI
    const res = await fetch(url, { priority: 'low' } as RequestInit)
    if (!res.ok) throw new Error(`[music] ${url} → HTTP ${res.status}`)
    const data = await res.arrayBuffer()
    const Offline = (window as any).OfflineAudioContext || (window as any).webkitOfflineAudioContext
    if (Offline) {
      try {
        return await decode(new Offline(2, 1, FILE_RATE) as OfflineAudioContext, data.slice(0))
      } catch { /* fall back to the realtime context below */ }
    }
    return decode(ctx, data)
  })()
  cachedBuffer.catch(() => { if (cachedUrl === url) { cachedUrl = ''; cachedBuffer = null } })
  return cachedBuffer
}

/** Run `fn` when the main thread is idle (first paint first), or after `ms`. */
const whenIdle = (fn: () => void, ms = 1500): void => {
  const ric = (window as any).requestIdleCallback as ((cb: () => void, o?: { timeout: number }) => number) | undefined
  if (typeof ric === 'function') ric(fn, { timeout: ms })
  else setTimeout(fn, 0)
}

export class MusicLoopElement {
  /** Always true: the registry treats looping elements as bg music. */
  readonly loop = true
  preload = 'auto'

  private readonly ctx: AudioContext
  private readonly out: GainNode
  private node: AudioBufferSourceNode | null = null
  private buffer: AudioBuffer | null = null
  private url = ''
  /** Bumped on every src change so a late decode of an old track is ignored. */
  private token = 0
  private isPaused = true
  /** Seconds into the buffer at `startedAt`. */
  private offset = 0
  /** ctx.currentTime when the current node started. */
  private startedAt = 0
  private rate = 1
  private level = 0
  private readonly listeners = new Map<string, Set<{ fn: Listener, once: boolean }>>()

  constructor (ctx: AudioContext) {
    this.ctx = ctx
    this.out = ctx.createGain()
    this.out.gain.value = 0
    this.out.connect(ctx.destination)
    // The source can be "playing" on a SUSPENDED context (autoplay not yet
    // unlocked, or an ad / mute holding the shared context). Its fade-in then
    // runs silently, so when the context comes back the track would jump in at
    // full level — ease it in instead.
    ctx.addEventListener?.('statechange', () => {
      if (ctx.state === 'running' && !this.isPaused) this.easeIn()
    })
  }

  private easeIn (): void {
    const g = this.out.gain
    const now = this.ctx.currentTime
    try {
      g.cancelScheduledValues(now)
      g.setValueAtTime(0, now)
      g.linearRampToValueAtTime(this.level, now + 0.8)
    } catch { g.value = this.level }
  }

  get paused (): boolean { return this.isPaused }
  get duration (): number { return this.buffer ? this.buffer.duration : NaN }
  get currentTime (): number { return this.isPaused ? this.offset : this.position() }

  get src (): string { return this.url }
  /** Like <audio>: assigning src (even the same one) stops and rewinds. */
  set src (url: string) {
    this.stopNode()
    this.isPaused = true
    this.offset = 0
    if (url !== this.url) {
      this.url = url
      this.buffer = null
      this.token++
    }
  }

  /** Start fetching/decoding (off the first-paint path); fires `canplaythrough`. */
  load (): void {
    const url = this.url; const token = this.token
    if (!url) return
    if (this.buffer) { setTimeout(() => { if (token === this.token) this.emit('canplaythrough') }, 0); return }
    whenIdle(() => {
      if (token !== this.token) return
      decodeTrack(url, this.ctx).then((buf) => {
        if (token !== this.token) return
        this.buffer = buf
        this.emit('canplaythrough')
      }).catch((e) => {
        if (token !== this.token) return
        console.warn('[music] decode failed', e)
        this.emit('error')
      })
    })
  }

  play (): Promise<void> {
    if (!this.buffer) return Promise.reject(new Error('[music] not loaded yet'))
    if (!this.isPaused) return Promise.resolve()
    try {
      const node = this.ctx.createBufferSource()
      node.buffer = this.buffer
      node.loop = true
      node.playbackRate.value = this.rate
      node.connect(this.out)
      node.start(0, this.offset % this.buffer.duration)
      this.node = node
      this.startedAt = this.ctx.currentTime
      this.isPaused = false
      return Promise.resolve()
    } catch (e) {
      return Promise.reject(e)
    }
  }

  /** Stop the source (not just freeze it) and remember where it was. */
  pause (): void {
    if (this.isPaused) return
    this.offset = this.position()
    this.stopNode()
    this.isPaused = true
  }

  get volume (): number { return this.level }
  set volume (v: number) {
    const x = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0))
    this.level = x
    const g = this.out.gain
    const now = this.ctx.currentTime
    // Short smoothing: the fades step every 50 ms; a raw jump would zipper.
    try { g.cancelScheduledValues(now); g.setTargetAtTime(x, now, 0.015) } catch { g.value = x }
  }

  get playbackRate (): number { return this.rate }
  set playbackRate (r: number) {
    if (!this.isPaused) { this.offset = this.position(); this.startedAt = this.ctx.currentTime }
    this.rate = r
    if (this.node) this.node.playbackRate.value = r
  }

  addEventListener (type: string, fn: Listener, opts?: boolean | AddEventListenerOptions): void {
    const once = typeof opts === 'object' && !!opts?.once
    let set = this.listeners.get(type)
    if (!set) { set = new Set(); this.listeners.set(type, set) }
    set.add({ fn, once })
  }

  removeEventListener (type: string, fn: Listener): void {
    const set = this.listeners.get(type)
    if (!set) return
    for (const l of set) if (l.fn === fn) set.delete(l)
  }

  /** `removeAttribute('src')` — unload (what useMusic's unmount does). */
  removeAttribute (name: string): void {
    if (name !== 'src') return
    this.stopNode()
    this.isPaused = true
    this.offset = 0
    this.url = ''
    this.buffer = null
    this.token++
  }

  private position (): number {
    if (!this.buffer) return 0
    const t = this.offset + (this.ctx.currentTime - this.startedAt) * this.rate
    return ((t % this.buffer.duration) + this.buffer.duration) % this.buffer.duration
  }

  private stopNode (): void {
    const n = this.node
    this.node = null
    if (!n) return
    try { n.stop() } catch { /* never started / already stopped */ }
    try { n.disconnect() } catch { /* no-op */ }
  }

  private emit (type: string): void {
    const set = this.listeners.get(type)
    if (!set) return
    const ev = new Event(type)
    for (const l of [...set]) {
      if (l.once) set.delete(l)
      try { l.fn(ev) } catch (e) { console.warn('[music] listener failed', e) }
    }
  }
}

/** The element the music code drives: gapless Web Audio where available,
 *  a plain looping <audio> otherwise (no Web Audio → e.g. jsdom in tests). */
export const createMusicElement = (ctx: AudioContext | null): HTMLAudioElement => {
  if (ctx) return new MusicLoopElement(ctx) as unknown as HTMLAudioElement
  const audio = new Audio()
  audio.loop = true
  audio.preload = 'auto'
  return audio
}
