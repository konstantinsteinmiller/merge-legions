import { shippedSrc } from '@/use/useArtOverrides'
/**
 * A small pooled particle engine that lives INSIDE the arena (one canvas,
 * arena-local pixels), stepped from the battle view's own rAF — so particles
 * freeze with the fight on an ad / modal and slow down with the killing blow.
 *
 * Fixed pool, zero allocation after construction, emitters silently drop when
 * saturated (cheap back-pressure), idle frames cost one boolean check.
 */

export type ParticleKind = 'spark' | 'ember' | 'dust' | 'confetti' | 'bubble' | 'snow' | 'swirl' | 'shard'

interface Particle {
  on: boolean
  kind: ParticleKind
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  size: number
  rot: number
  spin: number
  g: number
  drag: number
  color: string
  // swirl: orbit around (cx, cy)
  cx: number
  cy: number
  ang: number
  rad: number
  w: number
}

const CONFETTI = ['#ff4d6d', '#ffd23c', '#36d399', '#3c9aff', '#b07bff', '#ff9a3c', '#ffffff']

export interface BurstOpts {
  count?: number
  speed?: number
  size?: number
  life?: number
  spread?: number
  /** Direction bias (radians) — default: all around. */
  dir?: number
  up?: number
}

/** kit 16: the painted particle sprites (light on black, cut to alpha). Each is tinted with the
 *  particle's colour once per colour and cached; until they decode the drawn dots stand in. */
type SpriteKind = 'spark' | 'ember' | 'bubble'
const SPRITE_SRC: Record<SpriteKind, string> = {
  spark: 'images/legion/fx/spark.webp', ember: 'images/legion/fx/ember.webp', bubble: 'images/legion/fx/bubble.webp'
}
const spriteImgs = new Map<SpriteKind, HTMLImageElement | null>()
const spriteOf = (k: SpriteKind): HTMLImageElement | null => {
  if (!spriteImgs.has(k)) {
    const src = typeof Image === 'undefined' ? null : shippedSrc(SPRITE_SRC[k])
    let im: HTMLImageElement | null = null
    if (src) { im = new Image(); im.decoding = 'async'; im.src = src }
    spriteImgs.set(k, im)
  }
  const im = spriteImgs.get(k)
  return im && im.complete && im.naturalWidth > 0 ? im : null
}
const tinted = new Map<string, HTMLCanvasElement>()
/** The sprite washed with `color` (the painted white core shows through a little). */
const tintedSprite = (k: SpriteKind, color: string): HTMLCanvasElement | null => {
  const key = k + color
  const hit = tinted.get(key)
  if (hit) return hit
  const im = spriteOf(k)
  if (!im || typeof document === 'undefined' || color === 'multi') return null
  const c = document.createElement('canvas')
  c.width = im.naturalWidth
  c.height = im.naturalHeight
  const g = c.getContext('2d')
  if (!g) return null
  g.drawImage(im, 0, 0)
  g.globalCompositeOperation = 'source-atop'
  g.globalAlpha = k === 'ember' ? 0.45 : 0.7
  g.fillStyle = color
  g.fillRect(0, 0, c.width, c.height)
  if (tinted.size > 64) tinted.clear()
  tinted.set(key, c)
  return c
}

export class ArenaParticles {
  private pool: Particle[] = []
  private cursor = 0
  private live = 0
  /** Reduced motion / weak devices (useQuality `fxLite`): a few sparks per burst, ≤ 16 alive. */
  thin = false

  constructor(private readonly max = 240) {
    for (let i = 0; i < max; i++) {
      this.pool.push({
        on: false, kind: 'spark', x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 1, rot: 0, spin: 0,
        g: 0, drag: 1, color: '#fff', cx: 0, cy: 0, ang: 0, rad: 0, w: 0
      })
    }
  }

  get alive(): number {
    return this.live
  }

  clear(): void {
    for (const p of this.pool) p.on = false
    this.live = 0
  }

  private take(): Particle | null {
    if (this.thin && this.live >= 16) return null
    for (let i = 0; i < this.max; i++) {
      const idx = (this.cursor + i) % this.max
      const p = this.pool[idx]!
      if (!p.on) {
        this.cursor = (idx + 1) % this.max
        p.on = true
        this.live++
        return p
      }
    }
    return null
  }

  /** Burst `kind` particles at arena pixel (x, y). */
  burst(kind: ParticleKind, x: number, y: number, color: string, o: BurstOpts = {}): void {
    let count = o.count ?? 10
    if (this.thin) count = Math.min(3, Math.ceil(count / 3))
    const speed = o.speed ?? 1
    for (let i = 0; i < count; i++) {
      const p = this.take()
      if (!p) return
      const a = o.dir !== undefined ? o.dir + (Math.random() - 0.5) * (o.spread ?? 1.2) : Math.random() * Math.PI * 2
      p.kind = kind
      p.x = x
      p.y = y
      p.rot = Math.random() * Math.PI * 2
      p.spin = (Math.random() - 0.5) * 0.3
      p.color = color
      switch (kind) {
        case 'spark': {
          const v = (1.4 + Math.random() * 3.2) * speed
          p.vx = Math.cos(a) * v
          p.vy = Math.sin(a) * v - (o.up ?? 0.8)
          p.max = p.life = (o.life ?? 420) * (0.7 + Math.random() * 0.6)
          p.size = (o.size ?? 2.2) * (0.6 + Math.random() * 0.8)
          p.g = 0.05
          p.drag = 0.93
          break
        }
        case 'ember': {
          p.vx = (Math.random() - 0.5) * 0.9 * speed
          p.vy = -(0.6 + Math.random() * 1.4) * speed
          p.max = p.life = (o.life ?? 900) * (0.6 + Math.random() * 0.7)
          p.size = (o.size ?? 2) * (0.6 + Math.random() * 0.8)
          p.g = -0.004
          p.drag = 0.985
          break
        }
        case 'dust': {
          const v = (0.6 + Math.random() * 1.6) * speed
          p.vx = Math.cos(a) * v * 1.6
          p.vy = Math.sin(a) * v * 0.35 - 0.25
          p.max = p.life = (o.life ?? 620) * (0.7 + Math.random() * 0.6)
          p.size = (o.size ?? 5) * (0.6 + Math.random() * 0.8)
          p.g = -0.002
          p.drag = 0.92
          break
        }
        case 'confetti': {
          const v = (2.5 + Math.random() * 5) * speed
          p.vx = Math.cos(a) * v
          p.vy = Math.sin(a) * v - (o.up ?? 3.5)
          p.max = p.life = (o.life ?? 1100) * (0.7 + Math.random() * 0.6)
          p.size = (o.size ?? 5) * (0.7 + Math.random() * 0.8)
          p.spin = (Math.random() - 0.5) * 0.5
          p.g = 0.09
          p.drag = 0.975
          p.color = color === 'multi' ? CONFETTI[(Math.random() * CONFETTI.length) | 0]! : color
          break
        }
        case 'bubble': {
          p.vx = (Math.random() - 0.5) * 0.5
          p.vy = -(0.4 + Math.random() * 0.8) * speed
          p.max = p.life = (o.life ?? 800) * (0.7 + Math.random() * 0.6)
          p.size = (o.size ?? 2.6) * (0.6 + Math.random() * 0.8)
          p.g = 0
          p.drag = 0.99
          p.x += (Math.random() - 0.5) * 14
          break
        }
        case 'snow': {
          const v = (0.8 + Math.random() * 2.2) * speed
          p.vx = Math.cos(a) * v
          p.vy = Math.sin(a) * v - 0.4
          p.max = p.life = (o.life ?? 700) * (0.7 + Math.random() * 0.6)
          p.size = (o.size ?? 2) * (0.6 + Math.random() * 0.8)
          p.g = 0.02
          p.drag = 0.95
          break
        }
        case 'shard': {
          const v = (1.8 + Math.random() * 3.5) * speed
          p.vx = Math.cos(a) * v
          p.vy = Math.sin(a) * v - (o.up ?? 2)
          p.max = p.life = (o.life ?? 650) * (0.7 + Math.random() * 0.6)
          p.size = (o.size ?? 4) * (0.6 + Math.random() * 0.8)
          p.g = 0.12
          p.drag = 0.97
          break
        }
        case 'swirl':
          // Use `swirl()` for orbiting particles; a plain burst degrades to sparks.
          p.kind = 'spark'
          p.vx = Math.cos(a) * 2
          p.vy = Math.sin(a) * 2
          p.max = p.life = 400
          p.size = 2
          p.g = 0
          p.drag = 0.95
          break
      }
    }
  }

  /** Particles spiralling INTO (cx, cy) — the black hole's pull. */
  swirl(cx: number, cy: number, radius: number, color: string, count = 18, life = 1100): void {
    const n = this.thin ? Math.min(4, Math.ceil(count / 3)) : count
    for (let i = 0; i < n; i++) {
      const p = this.take()
      if (!p) return
      p.kind = 'swirl'
      p.cx = cx
      p.cy = cy
      p.ang = Math.random() * Math.PI * 2
      p.rad = radius * (0.55 + Math.random() * 0.6)
      p.w = 0.0045 + Math.random() * 0.004
      p.max = p.life = life * (0.6 + Math.random() * 0.5)
      p.size = 1.4 + Math.random() * 2.2
      p.color = color
      p.x = cx + Math.cos(p.ang) * p.rad
      p.y = cy + Math.sin(p.ang) * p.rad * 0.55
    }
  }

  update(dtMs: number): void {
    if (this.live === 0 || dtMs <= 0) return
    const k = dtMs / 16.667
    for (const p of this.pool) {
      if (!p.on) continue
      p.life -= dtMs
      if (p.life <= 0) {
        p.on = false
        this.live--
        continue
      }
      if (p.kind === 'swirl') {
        const t = 1 - p.life / p.max
        p.ang += p.w * dtMs * (1 + t * 2.5)
        p.rad *= Math.pow(0.9975, dtMs * (1 + t))
        p.x = p.cx + Math.cos(p.ang) * p.rad
        p.y = p.cy + Math.sin(p.ang) * p.rad * 0.55
        continue
      }
      const drag = Math.pow(p.drag, k)
      p.vx *= drag
      p.vy = p.vy * drag + p.g * k
      p.x += p.vx * k
      p.y += p.vy * k
      p.rot += p.spin * k
      if (p.kind === 'ember') p.vx += (Math.random() - 0.5) * 0.08 * k
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.live === 0) return
    for (const p of this.pool) {
      if (!p.on) continue
      const t = p.life / p.max // 1 → 0
      switch (p.kind) {
        case 'spark':
        case 'ember':
        case 'swirl':
        case 'snow': {
          ctx.globalCompositeOperation = p.kind === 'snow' ? 'source-over' : 'lighter'
          ctx.globalAlpha = Math.min(1, t * 1.6)
          ctx.fillStyle = p.color
          const s = p.size * (p.kind === 'ember' ? 0.6 + t * 0.6 : 0.5 + t * 0.7)
          const spr = p.kind === 'spark' || p.kind === 'ember' ? tintedSprite(p.kind, p.color) : null
          if (spr) {
            // the painted twinkle / flame spans the old dot's glow (2.4 × its radius)
            const hgt = s * (p.kind === 'ember' ? 6 : 5)
            const wid = hgt * spr.width / spr.height
            ctx.drawImage(spr, p.x - wid / 2, p.y - hgt / 2, wid, hgt)
            break
          }
          ctx.beginPath()
          ctx.arc(p.x, p.y, s, 0, Math.PI * 2)
          ctx.fill()
          if (p.kind !== 'snow') {
            ctx.globalAlpha = Math.min(1, t * 1.6) * 0.3
            ctx.beginPath()
            ctx.arc(p.x, p.y, s * 2.4, 0, Math.PI * 2)
            ctx.fill()
          }
          break
        }
        case 'dust': {
          ctx.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = t * 0.45
          ctx.fillStyle = p.color
          ctx.beginPath()
          ctx.arc(p.x, p.y, p.size * (1.6 - t * 0.8), 0, Math.PI * 2)
          ctx.fill()
          break
        }
        case 'bubble': {
          ctx.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = Math.min(1, t * 2) * 0.85
          const spr = tintedSprite('bubble', p.color)
          if (spr) {
            const d = p.size * 2.5
            ctx.drawImage(spr, p.x - d / 2, p.y - d / 2, d, d)
            break
          }
          ctx.strokeStyle = p.color
          ctx.lineWidth = 1.2
          ctx.beginPath()
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
          ctx.stroke()
          break
        }
        case 'confetti':
        case 'shard': {
          ctx.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = Math.min(1, t * 2.2)
          ctx.fillStyle = p.color
          ctx.save()
          ctx.translate(p.x, p.y)
          ctx.rotate(p.rot)
          if (p.kind === 'confetti') ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
          else {
            ctx.beginPath()
            ctx.moveTo(0, -p.size)
            ctx.lineTo(p.size * 0.6, p.size * 0.4)
            ctx.lineTo(-p.size * 0.5, p.size * 0.6)
            ctx.closePath()
            ctx.fill()
          }
          ctx.restore()
          break
        }
      }
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }
}
