/**
 * The battle arena's unit layer on ONE canvas (#perf-2 → "battle world on one
 * canvas", 2026-12-13).
 *
 * Why: a battle unit used to be a little DOM tree (ArenaUnit: ~30 nodes —
 * shadow, family ring, bob/lunge/body wrappers, the portrait, ten status
 * overlays, pips, a framed HP bar) and every one of them restyled, re-layered
 * and repainted each frame while the fight ran. Measured at 4× CPU throttle on
 * a round-7 5v5: 938 ms/s of main thread with the units, 529 ms/s with them
 * hidden — the units were 44 % of the battle's cost.
 *
 * What stays DOM: everything around the fight (HUD, banners, buttons), the
 * transient effects layer, projectiles, numbers — and one EMPTY anchor box per
 * unit, so lessons (`[data-lesson="fighter-N"] .au`, `~pips`) and LessonTraitFx
 * still find a unit's rectangle. The shop line, bench and drag & drop are DOM
 * as before (LineView / ArenaUnit are untouched).
 *
 * The look is ArenaUnit's, drawn by hand: the same box (one `--u` edge × the
 * unit's scale, feet at 88 %), the same ground ring, idle breathe / march bob,
 * lunge and tell poses, status overlays (painted where the art ships), rank
 * pips and the framed HP bar. Every keyframe animation became a tween on the
 * battle's own FxClock, so bullet time and pauses apply to it for free.
 *
 * Variant filters (a bot's corrupted elementals, a real player's ghost, the
 * Legion Call's spectral warriors) are BAKED once per portrait in plain pixel
 * arithmetic + `shadowBlur`, never applied per frame (and never `ctx.filter`,
 * which Safari lacks).
 */
import type { FamilyId } from '@/game/legion/types'
import { FAMILIES } from '@/game/legion/families'
import { shippedSrc } from '@/use/useArtOverrides'
import type { UnitLook } from '@/game/legion/types'
import type { LookVariant } from '@/components/legion/arena/arenaLook'

// ─── Tiny math ──────────────────────────────────────────────────────────────
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k
const easeInOut = (k: number): number => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2)
const easeOut = (k: number): number => 1 - (1 - k) * (1 - k)
/** Smooth 0→1→0 over one period, CSS `ease-in-out` alternate style. */
const wave = (t: number, period: number): number => {
  const p = ((t % period) + period) % period / period
  return easeInOut(p < 0.5 ? p * 2 : 2 - p * 2)
}

/** Piecewise keyframes: `[[offset, ...values], …]` sampled at `k`. */
const keys = (k: number, frames: number[][], ease: (x: number) => number = easeInOut): number[] => {
  const kk = clamp01(k)
  let i = 0
  while (i < frames.length - 2 && kk > frames[i + 1]![0]!) i++
  const a = frames[i]!
  const b = frames[i + 1]!
  const span = b[0]! - a[0]!
  const f = span > 0 ? ease(clamp01((kk - a[0]!) / span)) : 1
  const out: number[] = []
  for (let j = 1; j < a.length; j++) out.push(lerp(a[j]!, b[j]!, f))
  return out
}

// ─── Poses ──────────────────────────────────────────────────────────────────
/** A body pose: translate (fractions of the box), rotate (deg), scale. */
export interface Pose { tx: number; ty: number; rot: number; sx: number; sy: number }
export const NO_POSE: Readonly<Pose> = { tx: 0, ty: 0, rot: 0, sx: 1, sy: 1 }
export const pose = (tx = 0, ty = 0, rot = 0, sx = 1, sy = sx): Pose => ({ tx, ty, rot, sx, sy })

// ─── Images ─────────────────────────────────────────────────────────────────
const images = new Map<string, HTMLImageElement>()
/** A decoded image for `src`, or null while it loads (the next frame retries). */
export const img = (src: string | null | undefined): HTMLImageElement | null => {
  if (!src || typeof Image === 'undefined') return null
  let im = images.get(src)
  if (!im) {
    im = new Image()
    im.decoding = 'async'
    im.src = src
    images.set(src, im)
  }
  return im.complete && im.naturalWidth > 0 ? im : null
}

type Bitmap = HTMLCanvasElement

/**
 * A baked canvas as an `ImageBitmap` once ready. Drawing a software canvas onto
 * the GPU-backed arena canvas re-uploads it on every call (measured: drawImage
 * was the canvas layer's biggest cost); an ImageBitmap stays resident.
 */
const gpu = new WeakMap<Bitmap, ImageBitmap | 'pending'>()
const fast = (c: Bitmap): CanvasImageSource => {
  const hit = gpu.get(c)
  if (hit && hit !== 'pending') return hit
  if (!hit && typeof createImageBitmap === 'function') {
    gpu.set(c, 'pending')
    createImageBitmap(c).then((bm) => gpu.set(c, bm), () => gpu.delete(c))
  }
  return c
}
const canvas = (w: number, h: number): Bitmap => {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

/**
 * Reduced tier (#perf-2): a source resampled ONCE, in high quality, to the
 * device-pixel size it is drawn at. A frame then draws it about 1:1 with cheap
 * bilinear filtering ('low'), which looks like the high-quality draw but skips
 * the per-pixel bicubic + mipmap work: on a weak tablet that resampling was the
 * biggest single cost of a battle frame (software canvas, Mali-T860 class).
 * Buckets of 2 px; never upscales a bucket beyond what is drawn.
 */
const fitted = new WeakMap<object, Map<number, Bitmap>>()
const fitTo = (src: Bitmap | HTMLImageElement, w: number, h: number): Bitmap => {
  const W = Math.max(2, Math.ceil(w / 2) * 2)
  const H = Math.max(2, Math.ceil(h / 2) * 2)
  let m = fitted.get(src)
  if (!m) fitted.set(src, (m = new Map()))
  const key = W * 8192 + H
  let c = m.get(key)
  if (!c) {
    c = canvas(W, H)
    const x = c.getContext('2d')!
    x.imageSmoothingQuality = 'high'
    x.drawImage(src, 0, 0, W, H)
    m.set(key, c)
  }
  return c
}

/** Bake size: the portraits ship at 256 px; the pad leaves room for a rim glow. */
const BAKE = 256
const PAD = 28

interface Baked { body: Bitmap; flash: Bitmap; frost: Bitmap }
const bakes = new Map<string, Baked>()

/** The corrupted portrait: MIW's `#lg-corrupt` colour matrix, done once. */
const corruptPixels = (d: Uint8ClampedArray): void => {
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]!, g = d[i + 1]!, b = d[i + 2]!
    const hl = clamp01(3.4 * (r + g + b) / 255 - 9.5)
    const dr = 0.38 * r + 0.22 * g + 0.08 * b + 7.6
    const dg = 0.12 * r + 0.36 * g + 0.08 * b
    const db = 0.24 * r + 0.22 * g + 0.46 * b + 15.3
    d[i] = lerp(dr, 255, hl)
    d[i + 1] = lerp(dg, 15, hl)
    d[i + 2] = lerp(db, 25, hl)
  }
}
/** The spectral warrior: greyscale lit cyan (the old sepia/hue-rotate chain). */
const spectralPixels = (d: Uint8ClampedArray): void => {
  for (let i = 0; i < d.length; i += 4) {
    const l = (0.3 * d[i]! + 0.59 * d[i + 1]! + 0.11 * d[i + 2]!) * 1.25
    d[i] = l * 0.55
    d[i + 1] = l * 1.02
    d[i + 2] = l * 1.18
  }
}

const bakeFor = (src: string, im: HTMLImageElement, variant: LookVariant, summoned: boolean): Baked => {
  const key = `${src}|${variant}|${summoned ? 1 : 0}`
  const hit = bakes.get(key)
  if (hit) return hit
  const S = BAKE + PAD * 2
  // 1. the portrait, recoloured for its variant
  const flat = canvas(BAKE, BAKE)
  const fc = flat.getContext('2d')!
  fc.drawImage(im, 0, 0, BAKE, BAKE)
  if (variant === 'corrupted' || summoned) {
    try {
      const data = fc.getImageData(0, 0, BAKE, BAKE)
      if (summoned) spectralPixels(data.data)
      else corruptPixels(data.data)
      fc.putImageData(data, 0, 0)
    } catch { /* tainted (never for same-origin art): keep the plain portrait */ }
  }
  // 2. on a padded sheet, with its rim glow
  const body = canvas(S, S)
  const bc = body.getContext('2d')!
  const rim = summoned ? 'rgba(110, 230, 255, 0.95)' : variant === 'corrupted' ? 'rgba(170, 90, 255, 0.95)' : variant === 'ghost' ? 'rgba(255, 40, 80, 0.95)' : null
  if (rim) {
    bc.shadowColor = rim
    bc.shadowBlur = summoned ? 22 : 12
    bc.drawImage(flat, PAD, PAD)
    bc.shadowBlur = 0
    bc.shadowColor = 'transparent'
  }
  bc.drawImage(flat, PAD, PAD)
  // 3. the hit flash (white) and the frozen tint (ice) silhouettes
  const sil = (color: string): Bitmap => {
    const c = canvas(S, S)
    const x = c.getContext('2d')!
    x.drawImage(flat, PAD, PAD)
    x.globalCompositeOperation = 'source-in'
    x.fillStyle = color
    x.fillRect(0, 0, S, S)
    return c
  }
  const out = { body, flash: sil('#ffffff'), frost: sil('#cfeeff') }
  bakes.set(key, out)
  return out
}

// ─── Static sprites (baked once) ────────────────────────────────────────────
let shadowSprite: Bitmap | null = null
const shadowOf = (): Bitmap => {
  if (shadowSprite) return shadowSprite
  const c = canvas(128, 32)
  const x = c.getContext('2d')!
  x.translate(64, 16)
  x.scale(1, 0.25)
  const g = x.createRadialGradient(0, 0, 0, 0, 0, 64)
  g.addColorStop(0, 'rgba(0, 0, 0, 0.55)')
  g.addColorStop(0.45, 'rgba(0, 0, 0, 0.25)')
  g.addColorStop(0.72, 'rgba(0, 0, 0, 0)')
  x.fillStyle = g
  x.fillRect(-64, -64, 128, 128)
  shadowSprite = c
  return c
}

/** The painted ground sigil of a family (Rune Forge kit sheet 10: a light
 *  painting cut to alpha — the glow is in the paint). Null until it decodes, or
 *  when the file is absent: nothing is drawn (no stand-in ellipse). */
const sigilOf = (family: FamilyId | null): HTMLImageElement | null =>
  family ? img(shippedSrc(`images/legion/ui/ground/${family}.webp`)) : null

/** A fusion has no sigil of its own (owner 2026-12-21: its drawn ellipse "looks unprofessional"): it stands on
 *  BOTH parents' sigils, counter-rotating — a double mandala. Null for a base family. */
const fusionSigils = (family: FamilyId | null): readonly [HTMLImageElement | null, HTMLImageElement | null] | null => {
  const parents = family ? FAMILIES[family]?.parents : undefined
  return parents ? [sigilOf(parents[0]), sigilOf(parents[1])] : null
}

/** The other painted sigils (kit sheet 14, owner 2026-12-15: family-less
 *  monsters and bosses still stood on the drawn red ellipse): the ground circle
 *  of a monster / boss / summon, the slow and taunt rings, the Executioner's
 *  Mark. Null until decoded or when absent: the drawn version stands in. */
export type GroundSigil = 'monster' | 'boss' | 'summon' | 'slow' | 'taunt' | 'mark'
const groundOf = (name: GroundSigil): HTMLImageElement | null =>
  img(shippedSrc(`images/legion/ui/ground/${name}.webp`))

const glowSprites = new Map<string, Bitmap>()
/** A soft round glow (warcry aura, beckon halo, pip glow). */
const glowOf = (inner: string, mid: string): Bitmap => {
  const key = inner + mid
  const hit = glowSprites.get(key)
  if (hit) return hit
  const c = canvas(128, 128)
  const x = c.getContext('2d')!
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, inner)
  g.addColorStop(0.4, mid)
  g.addColorStop(0.68, 'rgba(0, 0, 0, 0)')
  x.fillStyle = g
  x.fillRect(0, 0, 128, 128)
  glowSprites.set(key, c)
  return c
}

const glowImgs = new Map<string, Bitmap>()
/** A painted overlay with a baked glow (crest, wings): glow once, draw cheap. */
const glowed = (src: string, im: HTMLImageElement, color: string, blur: number, bright = false): Bitmap => {
  const key = `${src}|${color}|${blur}`
  const hit = glowImgs.get(key)
  if (hit) return hit
  const w = im.naturalWidth, h = im.naturalHeight
  const p = blur * 2
  const c = canvas(w + p * 2, h + p * 2)
  const x = c.getContext('2d')!
  x.shadowColor = color
  x.shadowBlur = blur
  x.drawImage(im, p, p)
  x.shadowBlur = 0
  if (bright) {
    x.globalCompositeOperation = 'lighter'
    x.globalAlpha = 0.25
    x.drawImage(im, p, p)
  }
  glowImgs.set(key, c)
  return c
}

let markOuter: Bitmap | null = null
let markInner: Bitmap | null = null
/** Executioner's Mark: MIW's two crimson rune rings (drawn once, spun at draw). */
const markOf = (): [Bitmap, Bitmap] => {
  if (markOuter && markInner) return [markOuter, markInner]
  const S = 220
  const mk = (draw: (x: CanvasRenderingContext2D) => void): Bitmap => {
    const c = canvas(S, S)
    const x = c.getContext('2d')!
    x.translate(S / 2, S / 2)
    x.scale(2, 2)
    x.translate(-50, -50)
    x.shadowColor = 'rgba(255, 45, 74, 0.95)'
    x.shadowBlur = 6
    draw(x)
    return c
  }
  markOuter = mk((x) => {
    x.strokeStyle = '#ff2d4a'
    x.lineWidth = 3.2
    x.setLineDash([15, 6])
    x.beginPath(); x.arc(50, 50, 46, 0, Math.PI * 2); x.stroke()
    x.setLineDash([])
    for (const a of [45, 135, 225, 315]) {
      x.save()
      x.translate(50, 50); x.rotate((a * Math.PI) / 180); x.translate(-50, -50)
      x.beginPath(); x.moveTo(50, 1.5); x.lineTo(53.5, 6.5); x.lineTo(50, 11.5); x.lineTo(46.5, 6.5); x.closePath()
      x.fillStyle = '#ff6a78'; x.fill()
      x.lineWidth = 1; x.strokeStyle = '#3a0208'; x.stroke()
      x.restore()
    }
  })
  markInner = mk((x) => {
    x.strokeStyle = '#ff6a78'
    x.lineWidth = 2.2
    x.beginPath(); x.arc(50, 50, 33, 0, Math.PI * 2); x.stroke()
    x.strokeStyle = '#ff2d4a'
    x.lineWidth = 4.5
    x.lineCap = 'round'
    x.beginPath()
    x.moveTo(50, 9); x.lineTo(50, 23); x.moveTo(50, 77); x.lineTo(50, 91)
    x.moveTo(9, 50); x.lineTo(23, 50); x.moveTo(77, 50); x.lineTo(91, 50)
    x.stroke()
  })
  return [markOuter, markInner]
}

/** `#rrggbb` + alpha → rgba(). Leaves other colour strings alone. */
const hexA = (c: string, a: number): string => {
  if (c[0] !== '#' || (c.length !== 7 && c.length !== 4)) return c
  const n = c.length === 4 ? c.slice(1).split('').map((h) => h + h).join('') : c.slice(1)
  const v = parseInt(n, 16)
  return `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, ${a})`
}

// ─── Status bits (the same order as BattleView's ST_CLASSES) ────────────────
export const ST = {
  burn: 1, poison: 2, slow: 4, frozen: 8, stun: 16, marked: 32, taunt: 64, revive: 128, shield: 256, warcry: 512
} as const

// ─── Tweens ─────────────────────────────────────────────────────────────────
type TweenKind = 'flash' | 'hop' | 'ring' | 'shield' | 'knock' | 'revive' | 'rise' | 'birth' | 'hurt' | 'land'
interface Tween { kind: TweenKind; t0: number; dur: number; a: number; b: number; color?: string }

// ─── The unit ───────────────────────────────────────────────────────────────
export interface UnitArt {
  portrait: string | null
  flame: string | null
  bubble: string | null
  ice: string | null
  shield: string | null
  stun: string | null
  /** kit 16: the painted ice crust at the feet (replaces the full-body ice overlay) */
  frozenCrust: string | null
  /** kit 16: the painted dizzy halo over the head (replaces the three spinning stars) */
  dizzy: string | null
  wings: string | null
  crest: string | null
  hpFrame: string | null
  hpFill: string | null
  /** kit 17 per-side frames (512×83), drawn OVER the fill; absent → the old capsule. */
  hpFrameHero?: string | null
  hpFrameFoe?: string | null
  /** rank pips (ui-todo UI-03): grey gem to tint, its bronze setting, the bronze capsule */
  rankGem?: string | null
  rankGemRing?: string | null
  rankCapsule?: string | null
}

/** #18: how long the hero beat's diamond flare lasts (effect-clock ms). */
export const HERO_PIPS_MS = 1100

export class CanvasUnit {
  // identity
  readonly look: UnitLook
  readonly side: 'player' | 'enemy'
  readonly family: FamilyId | null
  readonly rank: number
  readonly scale: number
  readonly summoned: boolean
  readonly variant: LookVariant
  readonly color: string
  readonly colorDeep: string
  readonly boss: boolean
  readonly foe: boolean
  readonly pips: number
  readonly bobOffset = Math.random() * 2400
  // written by the battle view each frame
  x = 0
  y = 0
  s = 1
  opa = 1
  facing: 1 | -1 = 1
  mirrored = false
  moving = false
  hidden = false
  burrowed = false
  returning = false
  bits = 0
  hp = 1
  sh = 0
  pose: Pose = { ...NO_POSE }
  /** The lesson anchor (`.au`) and its pip row — read for `data-lesson-beckon`. */
  anchor: HTMLElement | null = null
  pipsAnchor: HTMLElement | null = null
  /** #18 hero beat: when the rank row last flashed and swelled (clock ms; -1e9 = never). */
  heroPipsAt = -1e9
  // renderer state
  bobT = 0
  burrowK = 0
  tweens: Tween[] = []

  constructor(o: {
    look: UnitLook; side: 'player' | 'enemy'; family: FamilyId | null; rank: number; scale: number
    summoned: boolean; variant: LookVariant; color: string; colorDeep: string; showPips: boolean
  }) {
    this.look = o.look
    this.side = o.side
    this.family = o.family
    this.rank = o.rank
    this.scale = o.scale
    this.summoned = o.summoned
    this.variant = o.variant
    this.color = o.summoned ? '#6fe8ff' : o.color
    this.colorDeep = o.colorDeep
    this.boss = o.look.kind === 'boss'
    this.foe = o.look.kind !== 'fighter'
    this.pips = o.showPips && o.family ? Math.max(0, Math.min(8, Math.floor(o.rank))) : 0
  }

  /** #18: the hero beat's diamond flare. */
  heroPips(now: number): void { this.heroPipsAt = now }

  private add(kind: TweenKind, now: number, dur: number, a = 0, b = 0, color?: string): void {
    // one of each kind at a time: a re-trigger restarts it
    const i = this.tweens.findIndex((t) => t.kind === kind)
    const tw: Tween = { kind, t0: now, dur, a, b, color }
    if (i >= 0) this.tweens[i] = tw
    else this.tweens.push(tw)
  }
  flash(now: number, strong: boolean): void { this.add('flash', now, strong ? 240 : 150, strong ? 0.85 : 0.7) }
  hop(now: number, height = 0.28, delay = 0): void { this.add('hop', now + delay, 480, height) }
  ringPulse(now: number, delay: number, color: string): void { this.add('ring', now + delay, 700, 0, 0, color) }
  shieldPop(now: number): void { this.add('shield', now + 16, 320) }
  knock(now: number): void { this.add('knock', now, 320, this.facing) }
  revive(now: number, fromDown: boolean): void { this.add('revive', now, 650, fromDown ? 1 : 0) }
  rise(now: number): void { this.add('rise', now + 100, 750) }
  /** Juice: every hit rocks the body back from the blow (a crit harder). */
  hurt(now: number, strong: boolean): void { this.add('hurt', now, strong ? 230 : 160, strong ? 1 : 0.6, this.facing) }
  /** Juice: a squash as a portal arrival touches down. */
  land(now: number, heavy: boolean): void { this.add('land', now, heavy ? 320 : 220, heavy ? 1 : 0.7) }
  birth(now: number): void { this.add('birth', now, 700) }

  /** Progress of a running tween (0..1), or -1 when none / not started. */
  tk(kind: TweenKind, now: number): { k: number; t: Tween } | null {
    for (const t of this.tweens) {
      if (t.kind !== kind) continue
      if (now < t.t0) return { k: kind === 'rise' || kind === 'birth' || (kind === 'revive' && t.a) ? 0 : -1, t }
      return { k: (now - t.t0) / t.dur, t }
    }
    return null
  }
}

// ─── The portal's vortex ────────────────────────────────────────────────────
/**
 * The portal's spinning vortex, drawn INTO the unit layer's depth sort at its
 * ground line (owner, 2026-12-15): back-row enemies (their feet above that line)
 * stand behind the rift, the front rows before it. Same geometry as the
 * backdrop's `.ab-portal` box (ArenaBackdrop.vue): a square of
 * clamp(96px, 40 % of the arena's short side, 260px) centred 2 % above the
 * portal point, squashed to 0.6 wide, the painting spinning once per 7 s, its
 * light (baked once) behind it. `k` is the open state's scale, 0 = gone.
 */
export interface PortalSprite {
  /** Arena px: the portal point (its ground line is `y`). */
  x: number
  y: number
  /** The painting (null: a drawn core stands in). */
  img: HTMLImageElement | null
  /** Current scale, eased by the battle view (0 = collapsed, not drawn). */
  k: number
  alpha: number
  boss: boolean
}
const portalGlowCache = new Map<string, Bitmap>()
/** The light behind the painting (`.ab-portal-oval::before`), baked per colour. */
const portalGlow = (boss: boolean): Bitmap => {
  const key = boss ? 'boss' : 'calm'
  let c = portalGlowCache.get(key)
  if (c) return c
  c = canvas(192, 192)
  const g = c.getContext('2d')!
  const gr = g.createRadialGradient(96, 96, 0, 96, 96, 96)
  const stops: [number, string][] = boss
    ? [[0, 'rgba(150,20,20,0.95)'], [0.53, 'rgba(220,40,30,0.9)'], [0.67, 'rgba(255,90,60,0.5)'], [0.84, 'rgba(255,90,60,0.16)'], [1, 'rgba(255,90,60,0)']]
    : [[0, 'rgba(40,110,230,0.95)'], [0.53, 'rgba(60,140,255,0.9)'], [0.67, 'rgba(110,190,255,0.5)'], [0.84, 'rgba(110,190,255,0.16)'], [1, 'rgba(110,190,255,0)']]
  for (const [o, col] of stops) gr.addColorStop(o, col)
  g.fillStyle = gr
  g.fillRect(0, 0, 192, 192)
  portalGlowCache.set(key, c)
  return c
}
const portalTint = new WeakMap<HTMLImageElement, Bitmap>()
/** The painting re-tinted red for a boss rift (`hue-rotate(150deg) saturate(1.5)`), baked once. */
const bossTinted = (im: HTMLImageElement): CanvasImageSource => {
  let c = portalTint.get(im)
  if (c) return fast(c)
  c = canvas(im.naturalWidth, im.naturalHeight)
  const g = c.getContext('2d')!
  if ('filter' in g) g.filter = 'hue-rotate(150deg) saturate(1.5)'
  g.drawImage(im, 0, 0)
  portalTint.set(im, c)
  return fast(c)
}
/** The portal box edge (CSS px) for an arena of `w` × `h`. */
export const portalBoxPx = (w: number, h: number): number => Math.max(96, Math.min(260, 0.4 * Math.min(w, h)))

// ─── Debris: shatter and dissolve ───────────────────────────────────────────
interface Shard { pts: number[]; dx: number; dy: number; spin: number; dur: number }
interface Debris { art: Bitmap; x: number; y: number; w: number; t0: number; mirrored: boolean; shards: Shard[] | null }

// ─── The layer ──────────────────────────────────────────────────────────────
export class ArenaUnitLayer {
  /** The layer's 2D context: the reduced tier draws the particles into it too. */
  get context(): CanvasRenderingContext2D | null { return this.ctx }
  private ctx: CanvasRenderingContext2D | null = null
  private w = 0
  private h = 0
  private dpr = 1
  private debris: Debris[] = []
  /** Baked per size + colour: pip plates and HP bar frames (one drawImage each). */
  private pipCache = new Map<string, Bitmap>()
  private barCache = new Map<string, Bitmap>()
  units: CanvasUnit[] = []
  /** The portal's vortex, sorted in among the units (null: none). */
  portal: PortalSprite | null = null
  art: UnitArt = { portrait: null, flame: null, bubble: null, ice: null, shield: null, stun: null, frozenCrust: null, dizzy: null, wings: null, crest: null, hpFrame: null, hpFill: null }
  reduced = false
  /** CSS px of one unit's box edge (the arena's `--u`). */
  u = 56
  private bakedU = 0

  /** `lowRes` (#perf-2, the weakest devices only): 1 canvas px per CSS px. */
  attach(c: HTMLCanvasElement, w: number, h: number, lowRes = false): void {
    // never below the display's own pixel ratio (render-sharpness rule), except
    // the owner-approved low-resolution step for devices still under 25 fps
    const dpr = lowRes ? 1 : Math.min(3, (typeof window !== 'undefined' && window.devicePixelRatio) || 1)
    c.width = Math.round(w * dpr)
    c.height = Math.round(h * dpr)
    this.ctx = c.getContext('2d')
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
    if (dpr !== this.dpr || this.u !== this.bakedU) { this.pipCache.clear(); this.barCache.clear() }
    this.dpr = dpr
    this.bakedU = this.u
    this.w = w
    this.h = h
  }

  /** Break a unit into 16 tumbling shards of its current portrait. */
  shatter(u: CanvasUnit, src: string | null, now: number, big: boolean): boolean {
    const b = this.bodyArt(u, src)
    if (!b) return false
    const G = 4
    const grid: [number, number][][] = []
    for (let r = 0; r <= G; r++) {
      const row: [number, number][] = []
      for (let c = 0; c <= G; c++) {
        const edge = r === 0 || r === G || c === 0 || c === G
        row.push([c / G + (edge ? 0 : (Math.random() - 0.5) * 0.16), r / G + (edge ? 0 : (Math.random() - 0.5) * 0.16)])
      }
      grid.push(row)
    }
    const w = this.u * u.scale
    const shards: Shard[] = []
    for (let r = 0; r < G; r++) {
      for (let c = 0; c < G; c++) {
        const p = [grid[r]![c]!, grid[r]![c + 1]!, grid[r + 1]![c + 1]!, grid[r + 1]![c]!]
        const ox = (c + 0.5) / G - 0.5
        const oy = (r + 0.5) / G - 0.5
        const ang = Math.atan2(oy, ox) + (Math.random() - 0.5) * 0.7
        const dist = (big ? 1.9 : 1) * (w / 56) * (24 + Math.random() * 30)
        shards.push({ pts: p.flat(), dx: Math.cos(ang) * dist, dy: Math.sin(ang) * dist, spin: (Math.random() - 0.5) * 260, dur: 460 + Math.random() * 260 })
      }
    }
    this.debris.push({ art: b.body, x: u.x, y: u.y, w, t0: now, mirrored: u.mirrored, shards })
    return true
  }

  /** A spectral warrior thins out and rises away. */
  dissolve(u: CanvasUnit, src: string | null, now: number): void {
    const b = this.bodyArt(u, src)
    if (b) this.debris.push({ art: b.body, x: u.x, y: u.y, w: this.u * u.scale, t0: now, mirrored: u.mirrored, shards: null })
  }

  private bodyArt(u: CanvasUnit, src: string | null): Baked | null {
    const im = img(src)
    return im && src ? bakeFor(src, im, u.variant, u.summoned) : null
  }

  get busy(): boolean { return this.debris.length > 0 }

  /** What to draw for `src` at `w` × `h` CSS px: the source itself on the full
   *  tier, its pre-scaled copy on the reduced one (see `fitTo`). */
  /** A painted sigil lying on the ground at the unit's feet (radius r): turned
   *  (one turn per `period` ms, still on the reduced tier, pre-squashed there)
   *  and flattened to the battle camera's ellipse, like the family sigils. */
  private groundDisc(x: CanvasRenderingContext2D, im: HTMLImageElement, r: number, now: number, period: number, dir: 1 | -1, alpha: number, additive = false): void {
    x.save()
    x.globalAlpha = alpha
    if (additive) x.globalCompositeOperation = 'lighter'
    if (this.reduced) x.drawImage(this.fit(im, r * 2, r * 0.64), -r, -r * 0.32, r * 2, r * 0.64)
    else {
      x.scale(1, 0.32)
      x.rotate(((now / period) % 1) * Math.PI * 2 * dir)
      x.drawImage(im, -r, -r, r * 2, r * 2)
    }
    x.restore()
  }

  private fit(src: Bitmap | HTMLImageElement, w: number, h: number): CanvasImageSource {
    if (!this.reduced) return src instanceof HTMLCanvasElement ? fast(src) : src
    return fast(fitTo(src, w * this.dpr, h * this.dpr))
  }

  /** Draw every unit and the debris. `now` = FxClock ms, `dt` = frame seconds. */
  private clockNow = 0
  draw(now: number, dt: number, srcOf: (u: CanvasUnit) => string | null): void {
    const x = this.ctx
    if (!x) return
    this.clockNow = now
    x.imageSmoothingQuality = this.reduced ? 'low' : 'high'
    x.clearRect(0, 0, this.w, this.h)
    const list = this.units.filter((u) => !u.hidden)
    list.sort((a, b) => a.y - b.y)
    const p = this.portal && this.portal.k > 0.01 && this.portal.alpha > 0.01 ? this.portal : null
    let portalDrawn = !p
    for (const u of list) {
      if (!portalDrawn && u.y > p!.y) { this.drawPortal(x, p!, now); portalDrawn = true }
      const frozen = (u.bits & (ST.frozen | ST.stun)) !== 0
      if (!frozen && !this.reduced) u.bobT += dt * 1000 * ((u.bits & ST.slow) ? (u.moving ? 0.104 : 0.5) : 1)
      const target = u.burrowed ? 1 : 0
      u.burrowK += Math.sign(target - u.burrowK) * Math.min(Math.abs(target - u.burrowK), dt / 0.25)
      this.drawUnit(x, u, now, srcOf(u))
      u.tweens = u.tweens.filter((t) => now < t.t0 + t.dur || now < t.t0)
    }
    if (!portalDrawn) this.drawPortal(x, p!, now)
    this.drawDebris(x, now)
  }

  private drawPortal(x: CanvasRenderingContext2D, p: PortalSprite, now: number): void {
    const s = portalBoxPx(this.w, this.h)
    x.save()
    x.globalAlpha = clamp01(p.alpha)
    x.translate(p.x, p.y - 0.02 * s)
    x.scale(0.6 * p.k, p.k)
    // its light (not on the reduced tier: a big blended layer for a mood the painting carries)
    if (!this.reduced) x.drawImage(fast(portalGlow(p.boss)), -0.75 * s, -0.75 * s, 1.5 * s, 1.5 * s)
    x.rotate(((now % 7000) / 7000) * Math.PI * 2)
    if (p.img) {
      x.drawImage(p.boss ? bossTinted(p.img) : p.img, -s / 2, -s / 2, s, s)
    } else {
      const g = x.createRadialGradient(0, 0, 0, 0, 0, s / 2)
      g.addColorStop(0, '#06122a'); g.addColorStop(0.4, '#1e4f9e'); g.addColorStop(0.7, '#57b6ff'); g.addColorStop(0.9, 'rgba(160,220,255,0.4)'); g.addColorStop(1, 'rgba(160,220,255,0)')
      x.fillStyle = g
      x.beginPath(); x.arc(0, 0, s / 2, 0, Math.PI * 2); x.fill()
    }
    x.restore()
  }

  private drawDebris(x: CanvasRenderingContext2D, now: number): void {
    const S = BAKE + PAD * 2
    this.debris = this.debris.filter((d) => now - d.t0 < 780)
    for (const d of this.debris) {
      const t = now - d.t0
      const w = d.w
      const left = d.x - w / 2
      const top = d.y - w * 0.88
      const sc = w / BAKE
      if (!d.shards) {
        const k = clamp01(t / 700)
        const kk = k * k
        x.save()
        x.globalAlpha = 0.85 * (1 - kk)
        x.translate(d.x, top + w * 0.5 - w * 0.6 * kk)
        x.scale(1 - 0.3 * kk, 1 + 0.4 * kk)
        if (d.mirrored) x.scale(-1, 1)
        x.drawImage(fast(d.art), -w / 2 - PAD * sc, -w / 2 - PAD * sc, S * sc, S * sc)
        x.restore()
        continue
      }
      for (const s of d.shards) {
        const k = clamp01(t / s.dur)
        if (k >= 1) continue
        const ek = 1 - Math.pow(1 - k, 2.2)
        const [mx, my, rot, op] = keys(ek, [[0, 0, 0, 0, 1], [0.55, s.dx * 0.55, s.dy * 0.55 - 10, s.spin * 0.5, 1], [1, s.dx, s.dy + 22, s.spin, 0]], (v) => v)
        const p = s.pts
        const cx = left + w * (p[0]! + p[2]! + p[4]! + p[6]!) / 4
        const cy = top + w * (p[1]! + p[3]! + p[5]! + p[7]!) / 4
        x.save()
        x.globalAlpha = op!
        x.translate(cx + mx!, cy + my!)
        x.rotate((rot! * Math.PI) / 180)
        x.translate(-cx, -cy)
        x.beginPath()
        x.moveTo(left + p[0]! * w, top + p[1]! * w)
        for (let i = 2; i < 8; i += 2) x.lineTo(left + p[i]! * w, top + p[i + 1]! * w)
        x.closePath()
        x.clip()
        if (d.mirrored) { x.translate(d.x, 0); x.scale(-1, 1); x.translate(-d.x, 0) }
        x.drawImage(fast(d.art), left - PAD * sc, top - PAD * sc, S * sc, S * sc)
        x.restore()
      }
    }
  }

  private drawUnit(x: CanvasRenderingContext2D, u: CanvasUnit, now: number, src: string | null): void {
    const w = this.u * u.scale
    const h = w
    const a = this.art
    // ── the whole unit: rise / birth / revive-from-down, opacity, scale about the feet
    let wholeAlpha = u.opa
    let wsx = u.s, wsy = u.s, wty = 0
    const rise = u.tk('rise', now)
    if (rise && rise.k < 1) {
      const [ty, sx, sy, op] = keys(Math.max(0, rise.k), [[0, 0.45, 0.4, 0.2, 0], [0.6, -0.06, 1.08, 1.08, 1], [1, 0, 1, 1, 1]])
      wty += ty! * h; wsx *= sx!; wsy *= sy!; wholeAlpha *= op!
    }
    const birth = u.tk('birth', now)
    if (birth && birth.k < 1) {
      const [ty, sx, sy] = keys(Math.max(0, birth.k), [[0, -0.6, 0, 0], [0.45, -0.7, 1.08, 1.08], [0.8, 0.04, 1.14, 0.86], [1, 0, 1, 1]])
      wty += ty! * h; wsx *= sx!; wsy *= sy!
    }
    if (wholeAlpha <= 0.002) return
    x.save()
    x.globalAlpha = clamp01(wholeAlpha)
    x.translate(u.x, u.y + wty)
    if (wsx !== 1 || wsy !== 1) {
      // CSS scaled `.au` about its centre (0.38 h above the feet)
      x.translate(0, -0.38 * h)
      x.scale(wsx, wsy)
      x.translate(0, 0.38 * h)
    }
    // origin = the feet; the box spans [-w/2, w/2] × [-0.88 h, 0.12 h]
    const L = -w / 2
    const T = -0.88 * h
    const ground = 1 - u.burrowK

    // ── ground: shadow, warcry aura, slow ring, taunt ring, family ring, wings
    if (ground > 0) {
      x.globalAlpha = clamp01(wholeAlpha) * ground
      x.drawImage(fast(shadowOf()), -w * 0.37, -h * 0.09, w * 0.74, h * 0.18)
      if (u.bits & ST.warcry) {
        const k = this.reduced ? 1 : wave(now, 1000)
        // kit 16: the painted aura ring on the ground (a top-down circle, squashed and turning);
        // the drawn glow behind the body until it decodes
        const aura = img(shippedSrc('images/legion/fx/aura-warcry.webp'))
        if (aura) this.groundDisc(x, aura, w * 0.7 * lerp(0.92, 1.06, k), now, 14000, 1, clamp01(wholeAlpha) * ground * lerp(0.75, 1, k), true)
        else {
          const sz = w * 1.6 * lerp(0.86, 1.08, k)
          x.globalAlpha = clamp01(wholeAlpha) * lerp(0.7, 1, k)
          x.drawImage(fast(glowOf('rgba(255, 120, 40, 0.55)', 'rgba(255, 60, 30, 0.26)')), -sz / 2, T + 0.55 * h - sz / 2, sz, sz)
        }
        x.globalAlpha = clamp01(wholeAlpha) * ground
      }
      const slowArt = (u.bits & ST.slow) ? groundOf('slow') : null
      const tauntArt = (u.bits & ST.taunt) ? groundOf('taunt') : null
      if (slowArt) this.groundDisc(x, slowArt, w * 0.6, now, 9000, -1, clamp01(wholeAlpha) * ground * 0.95)
      else if (u.bits & ST.slow) {
        x.save()
        x.strokeStyle = 'rgba(150, 215, 255, 0.95)'
        x.lineWidth = 2
        x.setLineDash([5, 4])
        x.lineDashOffset = this.reduced ? 0 : -(now / 2400) * 60
        x.beginPath(); x.ellipse(0, 0, w * 0.52, h * 0.14, 0, 0, Math.PI * 2); x.stroke()
        x.restore()
      }
      if (tauntArt) {
        const k = this.reduced ? 1 : wave(now, 2000)
        this.groundDisc(x, tauntArt, w * 0.68 * lerp(0.94, 1.05, k), now, 12000, 1, clamp01(wholeAlpha) * ground * lerp(0.7, 1, k))
      } else if (u.bits & ST.taunt) {
        const k = this.reduced ? 1 : wave(now, 2000)
        const sc = lerp(0.92, 1.06, k)
        x.save()
        x.globalAlpha = clamp01(wholeAlpha) * lerp(0.65, 1, k)
        x.strokeStyle = 'rgba(255, 170, 60, 0.95)'
        x.lineWidth = 2.5
        x.beginPath(); x.ellipse(0, 0, w * 0.6 * sc, h * 0.16 * sc, 0, 0, Math.PI * 2); x.stroke()
        x.restore()
      }
      // the family ring (+ a trait pulse)
      let rs = 1, ra = u.foe ? 0.45 : 0.8
      const rp = u.tk('ring', now)
      if (rp && rp.k >= 0 && rp.k < 1) {
        const [s2, a2] = keys(rp.k, [[0, 1, ra], [0.35, 1.55, 1], [1, 1, ra]], easeOut)
        rs = s2!; ra = a2!
      }
      x.globalAlpha = clamp01(wholeAlpha) * ground * ra
      const fused = u.summoned ? null : fusionSigils(u.family)
      const sigil = u.summoned ? groundOf('summon') : fused ? (fused[0] ?? fused[1]) : u.family ? sigilOf(u.family) : groundOf(u.boss ? 'boss' : 'monster')
      if (fused && (fused[0] || fused[1])) {
        // the fusion's double mandala: the first parent's sigil at full size, the second inside it, turning the
        // other way (still on the reduced tier, like every sigil there)
        const r = w * 0.62 * rs
        const a0 = clamp01(wholeAlpha) * ground * (u.foe ? ra : Math.min(1, ra * 1.25))
        if (fused[0]) this.groundDisc(x, fused[0], r, now, 24000, u.foe ? -1 : 1, a0)
        if (fused[1]) this.groundDisc(x, fused[1], r * (fused[0] ? 0.74 : 1), now, 18000, u.foe ? 1 : -1, a0)
        if (!this.reduced) {
          const glow = a0 * (u.foe ? 0.35 : 0.55)
          if (fused[0]) this.groundDisc(x, fused[0], r, now, 24000, u.foe ? -1 : 1, glow, true)
          if (fused[1]) this.groundDisc(x, fused[1], r * (fused[0] ? 0.74 : 1), now, 18000, u.foe ? 1 : -1, glow, true)
        }
      } else if (sigil) {
        // seen from the battle camera: a disc squashed to the ring's ellipse,
        // turning slowly (a full turn in 24 s; still on the reduced tier)
        // wider than the body so the ring shows on both sides of it; the
        // player's side at full strength plus an additive pass that makes the
        // light glow on the ground (skipped on the reduced tier)
        const r = w * 0.62 * rs
        x.save()
        if (!u.foe) x.globalAlpha = clamp01(wholeAlpha) * ground * Math.min(1, ra * 1.25)
        if (this.reduced) {
          // still on this tier: pre-squashed to the ellipse at its resting size
          const r0 = w * 0.62
          x.drawImage(this.fit(sigil, r0 * 2, r0 * 0.64), -r, -r * 0.32, r * 2, r * 0.64)
        } else {
          x.scale(1, 0.32)
          x.rotate(((now / 24000) % 1) * Math.PI * 2 * (u.foe ? -1 : 1))
          x.drawImage(sigil, -r, -r, r * 2, r * 2)
          x.globalCompositeOperation = 'lighter'
          x.globalAlpha *= u.foe ? 0.35 : 0.55
          x.drawImage(sigil, -r, -r, r * 2, r * 2)
        }
        x.restore()
      }
      // (no drawn ellipse any more, owner 2026-12-21: a sigil still decoding shows nothing for a frame or two)
      if (rp && rp.k >= 0 && rp.k < 1 && rp.t.color) {
        const pa = clamp01(wholeAlpha) * Math.sin(Math.PI * clamp01(rp.k / 0.7)) * 0.9
        // the trait pulse: the unit's own painted sigil flaring outwards
        if (sigil) this.groundDisc(x, sigil, w * 0.62 * 1.25, now, 24000, 1, pa, true)
      }
      // a lesson beckoning this unit: a gold halo breathing at its feet
      if (u.anchor?.hasAttribute('data-lesson-beckon')) {
        const k = wave(now, 1600)
        x.globalAlpha = clamp01(wholeAlpha) * lerp(0.35, 0.9, k)
        const gw = w * 1.3
        // the painted calling halo (kit 15)
        const halo = img(shippedSrc('images/legion/fx/ring-beckon.webp'))
        if (halo) this.groundDisc(x, halo, gw / 2, now, 16000, 1, x.globalAlpha)
      }
      x.globalAlpha = clamp01(wholeAlpha)
    }
    if ((u.bits & ST.revive) && a.wings) {
      const im = img(a.wings)
      if (im) {
        const g = glowed(a.wings, im, 'rgba(150, 210, 255, 0.95)', 14, true)
        const k = this.reduced ? 0.5 : wave(now, 2600)
        const ww = w * 2.5 * lerp(0.95, 1.06, k)
        const wh = ww * (g.height / g.width)
        x.drawImage(this.fit(g, w * 2.5, w * 2.5 * (g.height / g.width)), -ww / 2, T + 0.44 * h - wh / 2, ww, wh)
      }
    }

    // ── the lunge group (body + its overlays follow the lunge, not the bob)
    x.save()
    let lp: Pose = u.pose
    const hop = u.tk('hop', now)
    if (hop && hop.k >= 0 && hop.k < 1) {
      const H = hop.t.a
      const [ty, sx, sy] = keys(hop.k, [[0, 0, 1, 1], [0.18, 0, 1.12, 0.88], [0.5, -H, 0.94, 1.08], [0.82, 0, 1.1, 0.9], [1, 0, 1, 1]])
      lp = pose(0, ty!, 0, sx!, sy!)
    }
    let reviveAlpha = 1
    const rv = u.tk('revive', now)
    if (rv && rv.k < 1) {
      const [ty, sx, sy, op] = keys(Math.max(0, rv.k), [[0, 0.3, 0.5, 0.2, rv.t.a ? 0 : 1], [0.6, -0.06, 1.08, 1.08, 1], [1, 0, 1, 1, 1]])
      lp = pose(0, ty!, 0, sx!, sy!)
      reviveAlpha = op!
    }
    // `.au-lunge` transforms about the box centre
    const cy = T + h / 2
    x.translate(lp.tx * w, cy + lp.ty * h)
    if (lp.rot) x.rotate((lp.rot * Math.PI) / 180)
    if (lp.sx !== 1 || lp.sy !== 1) x.scale(lp.sx, lp.sy)
    x.translate(0, -cy)
    x.globalAlpha = clamp01(wholeAlpha * reviveAlpha)

    // ── the body: bob (about the feet) → knockback (about the centre) → mirror
    if (u.burrowK < 1) {
      x.save()
      if (u.burrowK > 0) {
        x.translate(0, 0.55 * h * u.burrowK)
        x.globalAlpha *= 1 - u.burrowK
      }
      if (!this.reduced) {
        const per = (u.bits & ST.slow) ? 4800 : u.moving ? 500 : 2400
        const k = wave(u.bobT + u.bobOffset, per)
        if (u.moving) {
          x.translate(0, -0.05 * h * k)
          x.rotate((lerp(-2.5, 2.5, k) * Math.PI) / 180)
        } else {
          x.translate(0, -0.03 * h * k)
          x.scale(lerp(1, 0.985, k), lerp(1, 1.025, k))
        }
        // a lesson beckoning this unit: it breathes a little bigger too
        if (u.anchor?.hasAttribute('data-lesson-beckon')) {
          const b = 1 + 0.06 * wave(now, 1600)
          x.scale(b, b)
        }
      }
      const kn = u.tk('knock', now)
      if (kn && kn.k >= 0 && kn.k < 1) {
        const [sx, sy, r] = keys(kn.k, [[0, 1, 1, 0], [0.3, 0.86, 1.12, -kn.t.a * 10], [1, 1, 1, 0]], easeOut)
        x.translate(0, cy)
        x.rotate((r! * Math.PI) / 180)
        x.scale(sx!, sy!)
        x.translate(0, -cy)
      }
      const hu = u.tk('hurt', now)
      if (hu && hu.k >= 0 && hu.k < 1) {
        const f = 1 - easeOut(hu.k)
        const amp = hu.t.a * f
        x.translate(-hu.t.b * w * 0.06 * amp, 0)
        x.translate(0, cy)
        x.rotate((-hu.t.b * 6 * amp * Math.PI) / 180)
        x.scale(1 + 0.07 * amp, 1 - 0.07 * amp)
        x.translate(0, -cy)
      }
      const ld = u.tk('land', now)
      if (ld && ld.k >= 0 && ld.k < 1) {
        const [sx, sy] = keys(ld.k, [[0, 1 + 0.16 * ld.t.a, 1 - 0.18 * ld.t.a], [0.45, 1 - 0.04 * ld.t.a, 1 + 0.05 * ld.t.a], [1, 1, 1]], easeOut)
        x.scale(sx!, sy!)
      }
      if (u.mirrored) x.scale(-1, 1)
      const im = img(src)
      if (im && src) {
        const b = bakeFor(src, im, u.variant, u.summoned)
        const sc = w / BAKE
        const S = (BAKE + PAD * 2) * sc
        const bx = L - PAD * sc
        const by = T - PAD * sc
        const base = x.globalAlpha
        if (u.summoned) x.globalAlpha = base * 0.82
        x.drawImage(this.fit(b.body, S, S), bx, by, S, S)
        if (u.bits & ST.frozen) {
          x.globalAlpha = base * 0.42
          x.drawImage(this.fit(b.frost, S, S), bx, by, S, S)
        }
        const fl = u.tk('flash', now)
        if (fl && fl.k >= 0 && fl.k < 1) {
          x.globalAlpha = base * fl.t.a * (1 - easeOut(fl.k))
          x.drawImage(this.fit(b.flash, S, S), bx, by, S, S)
        }
        x.globalAlpha = base
      } else {
        // the portrait is still decoding: a family-coloured silhouette holds its place
        x.fillStyle = hexA(u.color, 0.55)
        x.beginPath(); x.ellipse(0, T + h * 0.5, w * 0.3, h * 0.36, 0, 0, Math.PI * 2); x.fill()
      }
      x.restore()
    }

    // ── overlays inside the lunge group (not bobbing)
    if (u.bits && u.burrowK < 1) this.drawStatus(x, u, now, w, h, L, T)
    x.restore()

    // ── pips + HP bar: outside the lunge, fade under ground
    x.globalAlpha = clamp01(wholeAlpha) * ground
    if (u.pips > 0 && ground > 0) this.drawPips(x, u, now, h, T)
    if (!u.returning && ground > 0) this.drawHp(x, u, w, h, L, T)
    x.restore()
  }

  private drawStatus(x: CanvasRenderingContext2D, u: CanvasUnit, now: number, w: number, h: number, L: number, T: number): void {
    const a = this.art
    const R = this.reduced
    if (u.bits & ST.burn) {
      const im = img(a.flame)
      const fl = [[0, 0.7, -120, 460], [0.31, 1, 0, 380], [0.62, 0.62, -300, 460]] as const
      const bw = w * 0.64, bh = h * 0.46
      const bl = L + w * 0.18, bb = T + h * 0.9
      for (const [lx, hh, del, per] of fl) {
        const k = R ? 1 : wave(now + del, per * 2)
        const sx = lerp(0.85, 1.05, k), sy = lerp(0.8, 1.15, k)
        const fw = bw * 0.38, fh = bh * hh
        const cx = bl + bw * lx + fw / 2
        x.save()
        x.globalAlpha *= 0.92 * lerp(0.75, 1, k)
        x.translate(cx, bb + fh * lerp(0.04, -0.06, k))
        x.scale(sx, sy)
        if (im) {
          const r = Math.min(fw / im.naturalWidth, fh / im.naturalHeight)
          const iw = im.naturalWidth * r, ih = im.naturalHeight * r
          x.drawImage(this.fit(im, iw, ih), -iw / 2, -ih, iw, ih)
        } else {
          const g = x.createRadialGradient(0, -fh * 0.2, 0, 0, -fh * 0.2, fh * 0.6)
          g.addColorStop(0, '#fff6c0'); g.addColorStop(0.22, '#ffcf3a'); g.addColorStop(0.55, '#ff7a1f'); g.addColorStop(1, 'rgba(255, 60, 0, 0)')
          x.fillStyle = g
          x.beginPath(); x.ellipse(0, -fh / 2, fw / 2, fh / 2, 0, 0, Math.PI * 2); x.fill()
        }
        x.restore()
      }
    }
    if (u.bits & ST.poison) {
      const im = img(a.bubble)
      const bl = L + w * 0.22, bw = w * 0.56, bb = T + h * 0.88, bh = h * 0.68
      for (const [lx, sz, del] of [[0.08, 0.18, 0], [0.44, 0.13, 400], [0.74, 0.18, 750]] as const) {
        const k = R ? 0.5 : (((now + del) % 1100) + 1100) % 1100 / 1100
        const d = bw * sz
        const ty = -2.6 * d * k
        const sc = lerp(0.5, 1.1, k)
        const op = k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8
        if (op <= 0 || bh <= 0) continue
        x.save()
        x.globalAlpha *= op
        x.translate(bl + bw * lx + d / 2, bb - d / 2 + ty)
        x.scale(sc, sc)
        if (im) x.drawImage(this.fit(im, d, d), -d / 2, -d / 2, d, d)
        else {
          x.fillStyle = 'rgba(150, 230, 80, 0.45)'
          x.strokeStyle = '#b6ff5c'
          x.lineWidth = 1.5
          x.beginPath(); x.arc(0, 0, d / 2, 0, Math.PI * 2); x.fill(); x.stroke()
        }
        x.restore()
      }
    }
    const crust = (u.bits & ST.frozen) ? img(a.frozenCrust) : null
    if (crust) {
      // kit 16: an ice crust growing up round the feet, the body still readable
      const cw = w * 1.12, ch = cw * crust.naturalHeight / crust.naturalWidth
      x.save()
      x.globalAlpha *= 0.95
      x.drawImage(this.fit(crust, cw, ch), -cw / 2, T + h * 0.97 - ch, cw, ch)
      x.restore()
    } else if (u.bits & ST.frozen) {
      const im = img(a.ice)
      if (im) {
        x.save()
        x.globalAlpha *= 0.95
        x.drawImage(this.fit(im, w * 1.24, h * 1.24), L - w * 0.12, T - h * 0.12, w * 1.24, h * 1.24)
        x.restore()
      } else {
        x.save()
        x.fillStyle = 'rgba(170, 225, 255, 0.45)'
        x.strokeStyle = 'rgba(235, 250, 255, 0.85)'
        x.lineWidth = 2
        x.beginPath()
        x.roundRect?.(L + w * 0.12, T + h * 0.1, w * 0.76, h * 0.82, w * 0.18)
        x.fill(); x.stroke()
        x.restore()
      }
    }
    if (u.bits & ST.shield) {
      const im = img(a.shield)
      const pop = u.tk('shield', now)
      let s = 1, o = 0.9
      if (pop && pop.k >= 0 && pop.k < 1) {
        const [s2, o2] = keys(pop.k, [[0, 0.5, 0], [0.6, 1.15, 0.9], [1, 1, 0.9]], easeOut)
        s = s2!; o = o2!
      }
      const sz = w * 1.18 * s
      x.save()
      x.globalAlpha *= o
      if (im) x.drawImage(this.fit(im, w * 1.18, w * 1.18), -sz / 2, T + h / 2 - sz / 2, sz, sz)
      else {
        x.strokeStyle = 'rgba(215, 240, 255, 0.75)'
        x.lineWidth = Math.max(2, w * 0.04)
        x.beginPath(); x.arc(0, T + h / 2, sz * 0.38, 0, Math.PI * 2); x.stroke()
      }
      x.restore()
    }
    const halo = (u.bits & ST.stun) ? img(a.dizzy) : null
    if (halo) {
      // kit 16: the dizzy halo over the head, bobbing and wobbling
      const p = R ? 0 : ((now % 1200) + 1200) % 1200 / 1200
      const hw = w * 0.78, hh = hw * halo.naturalHeight / halo.naturalWidth
      x.save()
      x.translate(0, T + h * 0.02 + Math.sin(p * Math.PI * 2) * hh * 0.08)
      x.rotate(Math.sin(p * Math.PI * 2) * 0.08)
      x.drawImage(this.fit(halo, hw, hh), -hw / 2, -hh / 2, hw, hh)
      x.restore()
    } else if (u.bits & ST.stun) {
      const im = img(a.stun)
      const rw = w * 0.7, rh = h * 0.24
      const p = R ? 0 : ((now % 900) + 900) % 900 / 900
      const sx = Math.cos(p * Math.PI * 2)
      const lift = Math.sin(p * Math.PI) * -0.06 * rh
      for (let i = 0; i < 3; i++) {
        const cx = -rw / 2 + rw * (i + 0.5) / 3
        const cy = T - h * 0.04 + rh / 2 + lift
        x.save()
        x.translate(cx, cy)
        x.scale(Math.abs(sx) < 0.08 ? 0.08 : sx, 1)
        if (im) x.drawImage(this.fit(im, rh, rh), -rh / 2, -rh / 2, rh, rh)
        else {
          x.fillStyle = '#ffe86a'
          x.strokeStyle = '#6a4a00'
          x.lineWidth = 1
          const r = rh * 0.42
          x.beginPath()
          for (let k = 0; k < 10; k++) {
            const ang = -Math.PI / 2 + (k * Math.PI) / 5
            const rr = k % 2 ? r * 0.45 : r
            x.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr)
          }
          x.closePath(); x.fill(); x.stroke()
        }
        x.restore()
      }
    }
    const markArt = (u.bits & ST.marked) ? groundOf('mark') : null
    if (markArt) {
      // the hunter's target, painted (kit 14), turning slowly on the body
      const sz = w * 1.3
      x.save()
      x.translate(0, T + h * 0.46)
      if (!R) x.rotate(((now % 6000) / 6000) * Math.PI * 2)
      x.drawImage(this.fit(markArt, sz, sz), -sz / 2, -sz / 2, sz, sz)
      x.restore()
    } else if (u.bits & ST.marked) {
      const [outer, inner] = markOf()
      const sz = w * 1.36
      const cy = T + h * 0.46
      for (const [sp, per, dir] of [[outer, 3200, 1], [inner, 2200, -1]] as const) {
        x.save()
        x.translate(0, cy)
        if (!R) x.rotate(dir * ((now % per) / per) * Math.PI * 2)
        x.drawImage(this.fit(sp, sz, sz), -sz / 2, -sz / 2, sz, sz)
        x.restore()
      }
    }
    if ((u.bits & ST.taunt) && a.crest) {
      const im = img(a.crest)
      if (im) {
        const g = glowed(a.crest, im, 'rgba(159, 216, 255, 0.9)', 8)
        const cw = w * 0.52 * (g.width / im.naturalWidth)
        const ch = cw * (g.height / g.width)
        x.drawImage(this.fit(g, cw, ch), -cw / 2, T + h * 0.96 - ch + (g.height - im.naturalHeight) / 2 * (cw / g.width), cw, ch)
      }
    }
  }

  private drawPips(x: CanvasRenderingContext2D, u: CanvasUnit, now: number, h: number, T: number): void {
    const U = this.u
    const d = Math.max(4.5, U * 0.08)
    const gap = Math.max(2.5, U * 0.042)
    const padY = Math.max(2, U * 0.028), padX = Math.max(3, U * 0.05)
    const dd = d * Math.SQRT2
    const rowW = u.pips * dd + (u.pips - 1) * gap
    const pw = rowW + padX * 2
    const ph = dd + padY * 2
    const top = T + h * 0.95
    const base = x.globalAlpha
    // #18 hero beat: the diamonds flare gold and swell (1.9×) about their row's centre, then settle.
    const hk = (now - u.heroPipsAt) / HERO_PIPS_MS
    const hero = hk >= 0 && hk < 1 ? (hk < 0.22 ? hk / 0.22 : 1 - (hk - 0.22) / 0.78) : 0
    x.save()
    if (hero > 0) {
      const cy = top + ph / 2
      x.globalAlpha = base * hero
      x.drawImage(fast(glowOf('rgba(255, 250, 220, 1)', 'rgba(255, 205, 70, 0.95)')), -pw / 2 - 40, top - 28, pw + 80, ph + 56)
      x.globalAlpha = base
      const sc = this.reduced ? 1 : 1 + 0.9 * hero
      x.translate(0, cy)
      x.scale(sc, sc)
      x.translate(0, -cy)
    }
    if (u.pipsAnchor?.hasAttribute('data-lesson-beckon')) {
      x.globalAlpha = base * wave(now, 3200)
      x.drawImage(fast(glowOf('rgba(255, 248, 210, 1)', 'rgba(255, 226, 122, 0.95)')), -pw / 2 - 18, top - 12, pw + 36, ph + 24)
    }
    // the painted pips, as the DOM ones draw them: all three parts, or none
    const gem = img(this.art.rankGem ?? null), ring = img(this.art.rankGemRing ?? null), cap = img(this.art.rankCapsule ?? null)
    const painted = !!(gem && ring && cap)
    const key = `${u.pips}|${u.color}|${u.colorDeep}|${painted ? 1 : 0}`
    let sp = this.pipCache.get(key)
    if (!sp && painted) {
      const k = this.dpr
      sp = canvas((pw + 2) * k, (ph + 2) * k)
      const c = sp.getContext('2d')!
      c.scale(k, k)
      c.imageSmoothingQuality = 'high'
      c.translate(1, 1)
      // the capsule's round caps are ≈ 58 % of its height wide
      nineSlice(c, cap!, 0.24, 0.5, 0, 0, pw, ph, ph * 0.58, ph / 2)
      // one gem tile in the family colour: grey gem, `color` tint, its own alpha back, setting on top
      const t = Math.ceil(dd * k)
      const tile = canvas(t, t)
      const g = tile.getContext('2d')!
      g.imageSmoothingQuality = 'high'
      g.drawImage(gem!, 0, 0, t, t)
      g.globalCompositeOperation = 'color'
      g.fillStyle = u.color
      g.fillRect(0, 0, t, t)
      g.globalCompositeOperation = 'destination-in'
      g.drawImage(gem!, 0, 0, t, t)
      g.globalCompositeOperation = 'source-over'
      g.drawImage(ring!, 0, 0, t, t)
      for (let i = 0; i < u.pips; i++) c.drawImage(tile, padX + i * (dd + gap), padY, dd, dd)
      this.pipCache.set(key, sp)
    }
    if (!sp) {
      const k = this.dpr
      sp = canvas((pw + 2) * k, (ph + 2) * k)
      const c = sp.getContext('2d')!
      c.scale(k, k)
      c.translate(1 + pw / 2, 1)
      c.fillStyle = 'rgba(6, 9, 20, 0.86)'
      c.strokeStyle = hexA(u.color, 0.7)
      c.lineWidth = 1
      c.beginPath(); c.roundRect?.(-pw / 2, 0, pw, ph, ph / 2); c.fill(); c.stroke()
      for (let i = 0; i < u.pips; i++) {
        c.save()
        c.translate(-rowW / 2 + dd / 2 + i * (dd + gap), ph / 2)
        c.rotate(Math.PI / 4)
        const g = c.createLinearGradient(-d / 2, -d / 2, d / 2, d / 2)
        g.addColorStop(0, '#ffffff'); g.addColorStop(0.42, u.color); g.addColorStop(1, u.colorDeep)
        c.fillStyle = g
        c.fillRect(-d / 2, -d / 2, d, d)
        c.strokeStyle = 'rgba(0, 0, 0, 0.75)'
        c.strokeRect(-d / 2, -d / 2, d, d)
        c.restore()
      }
      this.pipCache.set(key, sp)
    }
    x.globalAlpha = base * (0.9 + 0.1 * hero)
    x.drawImage(fast(sp), -pw / 2 - 1, top - 1, pw + 2, ph + 2)
    x.globalAlpha = base
    x.restore()
  }

  private drawHp(x: CanvasRenderingContext2D, u: CanvasUnit, w: number, h: number, L: number, T: number): void {
    const boss = u.boss
    // kit 17 (owner 2026-12-16, "not clean — more fancy"): the per-side frame lies
    // OVER the groove + fill, 9-sliced at one small scale (the rim and caps scale with the bar),
    // so the fill tucks under the bronze. Same geometry as ArenaUnit's `.au-hp`;
    // ⅔ of the first cut's height (owner 2026-12-16: "too chunky"), rim 3 px, caps 4.4 px.
    const over = img(u.side === 'enemy' ? this.art.hpFrameFoe ?? null : this.art.hpFrameHero ?? null)
    const bl = L + w * (boss ? 0.26 : over ? 0.12 : 0.14)
    const bw = w * (boss ? 0.48 : over ? 0.76 : 0.72)
    const bh = over ? Math.max(boss ? 10 : 9.5, h * (boss ? 0.067 : 0.134)) : Math.max(boss ? 11 : 9, h * (boss ? 0.09 : 0.14))
    const bt = T + h * (boss ? (over ? -0.053 : -0.07) : over ? -0.107 : -0.12)
    const frame = over ? null : img(this.art.hpFrame)
    // the groove sits inside the rim: the old frame's 2 px / 5 px, or just under the new one's
    const ix = over ? 3.4 : 5, iy = over ? 2.3 : 2
    const gx = bl + ix, gy = bt + iy, gw = bw - 2 * ix, gh = bh - 2 * iy
    const r = over ? 2 : gh / 2
    // the frame + empty groove, baked once per bar size
    const key = `${bw.toFixed(1)}|${bh.toFixed(1)}|${frame ? 1 : 0}|${over ? 1 : 0}`
    let bar = this.barCache.get(key)
    if (!bar) {
      const k = this.dpr
      bar = canvas(bw * k, bh * k)
      const c = bar.getContext('2d')!
      c.scale(k, k)
      if (frame) nineSlice(c, frame, 0.07, 0.22, 0, 0, bw, bh, 5, 2)
      else if (!over) { c.fillStyle = '#b8782e'; c.beginPath(); c.roundRect?.(0, 0, bw, bh, bh / 2); c.fill() }
      c.fillStyle = 'rgba(8, 6, 14, 0.92)'
      c.beginPath(); c.roundRect?.(ix, iy, gw, gh, r); c.fill()
      this.barCache.set(key, bar)
    }
    x.drawImage(fast(bar), bl, bt, bw, bh)
    if (u.hp <= 0.002 && u.sh <= 0.002) return
    x.save()
    x.beginPath(); x.roundRect?.(gx, gy, gw, gh, r); x.clip()
    if (u.sh > u.hp + 0.002) {
      const g = x.createLinearGradient(0, gy, 0, gy + gh)
      g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#bfe6ff')
      x.fillStyle = g
      x.fillRect(gx, gy, gw * clamp01(u.sh), gh)
    }
    const fw = gw * clamp01(u.hp)
    if (fw > 0.3) {
      const fill = img(this.art.hpFill)
      if (fill && !u.summoned && u.variant !== 'corrupted') {
        // stretched over the whole groove, cut flat at the health line (as the CSS clip did)
        x.drawImage(fill, 0, 0, fill.naturalWidth * (fw / gw), fill.naturalHeight, gx, gy, fw, gh)
        if (u.side === 'enemy') { x.fillStyle = 'rgba(0, 0, 0, 0.14)'; x.fillRect(gx, gy, fw, gh) }
      } else {
        const g = x.createLinearGradient(0, gy, 0, gy + gh)
        if (u.summoned) { g.addColorStop(0, '#3fd8ff'); g.addColorStop(1, '#b8f6ff') }
        else if (u.variant === 'corrupted') { g.addColorStop(0, '#e0a0ff'); g.addColorStop(0.6, '#b04bff'); g.addColorStop(1, '#6a1fb8') }
        else { g.addColorStop(0, '#ffb3a6'); g.addColorStop(0.38, '#ff4d4d'); g.addColorStop(0.72, '#c41e2a'); g.addColorStop(1, '#7a0f1c') }
        x.fillStyle = g
        x.fillRect(gx, gy, fw, gh)
      }
    }
    // 25 / 50 / 75 % notches
    x.fillStyle = over ? 'rgba(10, 6, 12, 0.36)' : 'rgba(10, 6, 12, 0.6)'
    for (const q of [0.25, 0.5, 0.75]) x.fillRect(gx + gw * q - 0.5, gy, 1, gh)
    x.restore()
    if (over) {
      // the frame on top, baked once per size and side
      const fk = `f|${bw.toFixed(1)}|${bh.toFixed(1)}|${u.side}`
      let fr = this.barCache.get(fk)
      if (!fr) {
        const k = this.dpr
        fr = canvas(bw * k, bh * k)
        const c = fr.getContext('2d')!
        c.scale(k, k)
        nineSlice(c, over, 0.092, 0.365, 0, 0, bw, bh, 4.4, 3, false)
        this.barCache.set(fk, fr)
      }
      x.drawImage(fast(fr), bl, bt, bw, bh)
    }
    // Juice: below a quarter of its health the bar's rim throbs red — "this one is about to fall".
    if (u.hp > 0 && u.hp < 0.25 && !this.reduced) {
      const k = wave(this.clockNow, 700)
      x.save()
      x.globalAlpha *= 0.35 + 0.65 * k
      x.strokeStyle = '#ff3b3b'
      x.lineWidth = 1.5 + k
      x.beginPath(); x.roundRect?.(bl - 1, bt - 1, bw + 2, bh + 2, (bh + 2) / 2); x.stroke()
      x.restore()
    }
  }
}

/** Draw `im` as a 9-slice: `fx`/`fy` = the rim as a fraction of the art, `dx`/`dy` = the drawn rim. */
const nineSlice = (x: CanvasRenderingContext2D, im: HTMLImageElement, fx: number, fy: number, l: number, t: number, w: number, h: number, dx: number, dy: number, center = true): void => {
  const W = im.naturalWidth, H = im.naturalHeight
  const sx = W * fx, sy = H * fy
  const xs = [0, sx, W - sx, W], ys = [0, sy, H - sy, H]
  const xd = [l, l + dx, l + w - dx, l + w], yd = [t, t + dy, t + h - dy, t + h]
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const sw = xs[i + 1]! - xs[i]!, shh = ys[j + 1]! - ys[j]!
      const dw = xd[i + 1]! - xd[i]!, dh = yd[j + 1]! - yd[j]!
      if (!center && i === 1 && j === 1) continue
      if (sw > 0 && shh > 0 && dw > 0 && dh > 0) x.drawImage(im, xs[i]!, ys[j]!, sw, shh, xd[i]!, yd[j]!, dw, dh)
    }
  }
}
