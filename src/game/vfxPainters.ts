/**
 * ─── Procedural painters for the new 3×3 VFX sheets ─────────────────────────
 *
 * The references the art bench lays on the magenta lattice for the nine VFX
 * sheets that have no painting (and, for most of them, no drawing either —
 * the game fakes them with CSS rings and gradients, or borrows another
 * element's sheet). Each painter draws ONE frame of the effect into an S × S
 * box, in the art direction of the shipped `impact-*` / `proj-anim-*` sheets
 * (art-style.md §6): chunky shapes with a dark ink contour, a hot white core,
 * the element's colour ramp, dissolving into specks over the last frames.
 * They fix the DESIGN a painter follows — the composition of each moment, the
 * palette, where the effect sits in its panel, when it is gone — not the
 * finish.
 *
 *   loop    (panel 9 leads back into panel 1): the water flight
 *   bursts  (bold at panel 1, gone by panel 9): every other 3×3 sheet
 *   sprite  (ONE picture, the game moves it): the black-hole vortex
 *
 * The black hole is not painted as nine frames any more: its 3×3 loop came
 * back half glowing gas, half flat stripes — the model repaints every panel,
 * so an effect that needs identity from frame to frame is ONE painting plus
 * code motion (art-generation-pipeline ANIMATE.md). The water flight's loop
 * came back consistent on its retry and ships as a sheet.
 *
 * `paintVfxSheet` lays the nine frames on the 3 × 3 lattice and `paintVfxSprite`
 * draws a single sprite; the bench calls them for the references, and
 * `BattleView` bakes Tide's two sheets (their only other stand-in is a
 * hue-rotated ICE shard: the painter IS the water fallback until the painting
 * lands).
 *
 * PURE: canvas-2D drawing only — no Vue, no DOM lookups.
 */
import type { ArtKey } from '@/game/artCatalogue'

type G = CanvasRenderingContext2D
type Painter = (g: G, frame: number, S: number) => void
type Sprite = (g: G, S: number) => void

const TAU = Math.PI * 2
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
const easeOut = (t: number): number => 1 - Math.pow(1 - clamp01(t), 3)

/** A tiny seeded generator, so every export draws the same reference. */
const rng = (seed: number): (() => number) => {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/** The ink every effect is outlined with (art-style §6: dark contours). */
const inkFor = (S: number): number => Math.max(1.5, S * 0.018)

/**
 * "Fade" a part of an effect — on a REFERENCE, by leaving it out once it is
 * mostly gone, never by drawing it translucent. Translucent paint over the
 * magenta ground turns PINK, and a pink reference is a brief for a pink
 * effect (and for a ground that no longer keys). Parts shrink as they go in
 * the painters themselves; this only decides when one is gone.
 */
const withAlpha = (_g: G, a: number, fn: () => void): void => {
  if (clamp01(a) < 0.45) return
  fn()
}

/** A filled + inked closed shape. */
const blob = (g: G, path: () => void, fill: string | CanvasGradient, ink: string, lw: number): void => {
  g.beginPath()
  path()
  g.closePath()
  g.fillStyle = fill
  g.fill()
  if (lw > 0) {
    g.lineWidth = lw
    g.strokeStyle = ink
    g.lineJoin = 'round'
    g.stroke()
  }
}

const circle = (g: G, x: number, y: number, r: number, fill: string | CanvasGradient, ink = '', lw = 0): void =>
  blob(g, () => g.arc(x, y, Math.max(0.1, r), 0, TAU), fill, ink, lw)

/** A four-pointed sparkle. */
const sparkle = (g: G, x: number, y: number, r: number, fill: string, ink = '', lw = 0): void =>
  blob(g, () => {
    const k = r * 0.28
    g.moveTo(x, y - r)
    g.quadraticCurveTo(x + k, y - k, x + r, y)
    g.quadraticCurveTo(x + k, y + k, x, y + r)
    g.quadraticCurveTo(x - k, y + k, x - r, y)
    g.quadraticCurveTo(x - k, y - k, x, y - r)
  }, fill, ink, lw)

/** A water droplet, tip at the top, body centred on (x, y) with radius r. */
const droplet = (g: G, x: number, y: number, r: number, S: number, wobble = 0): void => {
  const grad = g.createLinearGradient(x - r, y - r * 1.6, x + r, y + r)
  grad.addColorStop(0, '#dff6ff')
  grad.addColorStop(0.35, '#6cc8ff')
  grad.addColorStop(0.7, '#2fa8f0')
  grad.addColorStop(1, '#0c3f6a')
  blob(g, () => {
    const tipY = y - r * (1.75 + wobble * 0.08)
    g.moveTo(x, tipY)
    g.bezierCurveTo(x + r * 0.35, y - r * 1.05, x + r * 1.02, y - r * 0.55, x + r, y)
    g.arc(x, y, r, 0, Math.PI, false)
    g.bezierCurveTo(x - r * 1.02, y - r * 0.55, x - r * 0.35, y - r * 1.05, x, tipY)
  }, grad, '#07213f', inkFor(S))
  // One crisp gloss highlight, upper left.
  g.save()
  g.beginPath()
  g.ellipse(x - r * 0.4, y - r * 0.35, r * 0.2, r * 0.42, -0.5, 0, TAU)
  g.fillStyle = 'rgba(255,255,255,0.92)'
  g.fill()
  g.restore()
  circle(g, x + r * 0.35, y + r * 0.45, r * 0.1, 'rgba(255,255,255,0.7)')
}

// ─── Tide: water in flight (loop) ───────────────────────────────────────────

const waterFlight: Painter = (g, f, S) => {
  const ph = (f / 9) * TAU
  const cx = S / 2
  const cy = S * 0.42
  const r = S * 0.16
  // Trailing droplets under the orb, bobbing on the loop's phase (clear of
  // the panel's bottom edge: a trail touching it welds into the next panel).
  for (let k = 0; k < 3; k++) {
    const y = cy + r * (1.3 + k * 0.55) + Math.sin(ph + k) * S * 0.012
    const x = cx + Math.sin(ph * 1 + k * 2.1) * S * 0.035
    const rr = r * (0.34 - k * 0.08)
    circle(g, x, y, rr, '#4fb8f5', '#07213f', inkFor(S) * 0.8)
    circle(g, x - rr * 0.3, y - rr * 0.3, rr * 0.3, 'rgba(255,255,255,0.85)')
  }
  droplet(g, cx, cy, r, S, Math.sin(ph))
  // A swirl of spray orbiting the orb.
  for (let k = 0; k < 3; k++) {
    const a = ph + k * (TAU / 3)
    circle(g, cx + Math.cos(a) * r * 1.35, cy + Math.sin(a) * r * 0.6, S * 0.012, '#bfe8ff', '#07213f', inkFor(S) * 0.5)
  }
}

// ─── Tide: the splash (burst) ───────────────────────────────────────────────

const burstParts = (seed: number, n: number): { a: number; v: number; s: number }[] => {
  const r = rng(seed)
  return Array.from({ length: n }, (_, i) => ({ a: (i / n) * TAU + (r() - 0.5) * 0.5, v: 0.7 + r() * 0.5, s: 0.7 + r() * 0.6 }))
}

const WATER_BITS = burstParts(7, 9)

const waterSplash: Painter = (g, f, S) => {
  const cx = S / 2
  const cy = S / 2
  const r0 = S * 0.17
  const ink = inkFor(S)
  if (f === 0) { droplet(g, cx, cy, r0, S); return }
  const t = f / 8
  // The splat: a flattening crown of water, gone by the middle frames.
  withAlpha(g, 1 - clamp01((t - 0.3) / 0.35), () => {
    const w = r0 * (1.1 + t * 1.0)
    const h = r0 * lerp(0.9, 0.3, clamp01(t * 2))
    const grad = g.createRadialGradient(cx, cy, 0, cx, cy, w)
    grad.addColorStop(0, '#dff6ff')
    grad.addColorStop(0.5, '#4fb8f5')
    grad.addColorStop(1, '#1a6fb0')
    blob(g, () => {
      const spikes = 8
      for (let i = 0; i <= spikes * 2; i++) {
        const a = (i / (spikes * 2)) * TAU
        const rr = i % 2 ? 1 : 1.35 + 0.15 * Math.sin(i * 1.7)
        const x = cx + Math.cos(a) * w * rr
        const y = cy + Math.sin(a) * h * rr
        if (i === 0) g.moveTo(x, y)
        else g.lineTo(x, y)
      }
    }, grad, '#07213f', ink)
  })
  // Droplets thrown outward, shrinking as they go.
  const fly = easeOut(clamp01((t - 0.05) / 0.8))
  withAlpha(g, 1 - clamp01((t - 0.75) / 0.25) * 0.8, () => {
    for (const p of WATER_BITS) {
      const d = S * (0.1 + fly * 0.26 * p.v)
      const x = cx + Math.cos(p.a) * d
      const y = cy + Math.sin(p.a) * d * 0.8 + fly * fly * S * 0.06
      const rr = S * 0.035 * p.s * (1 - t * 0.7)
      if (rr > 0.6) {
        circle(g, x, y, rr, '#4fb8f5', '#07213f', ink * 0.7)
        circle(g, x - rr * 0.3, y - rr * 0.3, rr * 0.35, 'rgba(255,255,255,0.85)')
      }
    }
  })
  // A thin ring of spray racing out, then mist specks.
  withAlpha(g, clamp01((t - 0.2) / 0.2) * (1 - clamp01((t - 0.6) / 0.3)), () => {
    g.beginPath()
    g.ellipse(cx, cy, S * (0.16 + t * 0.18), S * (0.09 + t * 0.1), 0, 0, TAU)
    g.strokeStyle = '#bfe8ff'
    g.lineWidth = S * 0.02
    g.stroke()
  })
  if (t > 0.6) {
    withAlpha(g, 1 - clamp01((t - 0.8) / 0.25), () => {
      const r = rng(11)
      for (let i = 0; i < 10; i++) circle(g, cx + (r() - 0.5) * S * 0.7, cy + (r() - 0.5) * S * 0.5, S * 0.01, '#bfe8ff')
    })
  }
}

// ─── Heal burst ─────────────────────────────────────────────────────────────

const plus = (g: G, x: number, y: number, s: number, fill: string, ink: string, lw: number): void =>
  blob(g, () => {
    const a = s * 0.3
    g.moveTo(x - a, y - s); g.lineTo(x + a, y - s); g.lineTo(x + a, y - a); g.lineTo(x + s, y - a)
    g.lineTo(x + s, y + a); g.lineTo(x + a, y + a); g.lineTo(x + a, y + s); g.lineTo(x - a, y + s)
    g.lineTo(x - a, y + a); g.lineTo(x - s, y + a); g.lineTo(x - s, y - a); g.lineTo(x - a, y - a)
  }, fill, ink, lw)

const leaf = (g: G, x: number, y: number, len: number, ang: number, fill: string, ink: string, lw: number): void => {
  g.save()
  g.translate(x, y)
  g.rotate(ang)
  blob(g, () => {
    g.moveTo(-len / 2, 0)
    g.quadraticCurveTo(0, -len * 0.42, len / 2, 0)
    g.quadraticCurveTo(0, len * 0.42, -len / 2, 0)
  }, fill, ink, lw)
  g.beginPath()
  g.moveTo(-len / 2, 0)
  g.lineTo(len * 0.35, 0)
  g.strokeStyle = 'rgba(20,70,20,0.8)'
  g.lineWidth = Math.max(1, lw * 0.6)
  g.stroke()
  g.restore()
}

const HEAL_BITS = burstParts(21, 8)

const healBurst: Painter = (g, f, S) => {
  const cx = S / 2
  const cy = S * 0.55
  const ink = inkFor(S)
  const t = f / 8
  // A soft ring of green light spreading at the feet of the effect.
  withAlpha(g, (1 - t) * 0.9, () => {
    g.beginPath()
    g.ellipse(cx, cy + S * 0.08, S * (0.12 + t * 0.3), S * (0.05 + t * 0.1), 0, 0, TAU)
    g.strokeStyle = '#6fe0a0'
    g.lineWidth = S * 0.025
    g.stroke()
  })
  // The big plus: pops, then rises and fades.
  const pop = f === 0 ? 0.55 : f === 1 ? 1.15 : 1
  withAlpha(g, 1 - clamp01((t - 0.45) / 0.4), () => {
    plus(g, cx, cy - S * 0.05 - t * S * 0.18, S * 0.13 * pop, '#6dff9c', '#0c5a2a', ink)
    circle(g, cx - S * 0.05, cy - S * 0.11 - t * S * 0.18, S * 0.018 * pop, 'rgba(255,255,255,0.9)')
  })
  // Leaves and small pluses flying out and up.
  const fly = easeOut(clamp01(t / 0.8))
  withAlpha(g, 1 - clamp01((t - 0.7) / 0.3), () => {
    HEAL_BITS.forEach((p, i) => {
      const d = S * (0.08 + fly * 0.28 * p.v)
      const x = cx + Math.cos(p.a) * d
      const y = cy - S * 0.05 + Math.sin(p.a) * d * 0.7 - fly * S * 0.12
      if (i % 2) plus(g, x, y, S * 0.035 * p.s, '#b8ffcf', '#0c5a2a', ink * 0.6)
      else leaf(g, x, y, S * 0.08 * p.s, p.a + t * 2, '#7fd66a', '#1f5a1a', ink * 0.6)
    })
  })
  // Late sparkles.
  if (t > 0.35) {
    withAlpha(g, 1 - clamp01((t - 0.75) / 0.25), () => {
      const r = rng(5)
      for (let i = 0; i < 6; i++) sparkle(g, cx + (r() - 0.5) * S * 0.6, cy - S * 0.1 - r() * S * 0.35 - t * S * 0.05, S * 0.025, '#fff7b0', '#6a5a00', ink * 0.4)
    })
  }
}

// ─── Wild: regrowth ─────────────────────────────────────────────────────────

const regrow: Painter = (g, f, S) => {
  const cx = S / 2
  const base = S * 0.78
  const ink = inkFor(S)
  const t = f / 8
  const grow = easeOut(clamp01(t / 0.45))
  const fade = 1 - clamp01((t - 0.72) / 0.28)
  // A little mound of earth the sprout bursts out of.
  withAlpha(g, 1 - clamp01((t - 0.8) / 0.2), () => {
    blob(g, () => {
      g.moveTo(cx - S * 0.2, base)
      g.quadraticCurveTo(cx, base - S * 0.1, cx + S * 0.2, base)
      g.quadraticCurveTo(cx, base + S * 0.04, cx - S * 0.2, base)
    }, '#6a5038', '#2a1a0c', ink)
  })
  // Three vines curling up out of it, leaves along them.
  withAlpha(g, fade, () => {
    const vines = [-1, 0, 1]
    for (const v of vines) {
      const h = S * (0.42 + (v === 0 ? 0.12 : 0)) * grow
      const bend = v * S * 0.16
      g.beginPath()
      g.moveTo(cx + v * S * 0.03, base - S * 0.02)
      g.quadraticCurveTo(cx + bend * 1.4, base - h * 0.55, cx + bend * 0.6, base - h)
      g.strokeStyle = '#1f5a1a'
      g.lineWidth = S * 0.035
      g.lineCap = 'round'
      g.stroke()
      g.strokeStyle = '#7fd66a'
      g.lineWidth = S * 0.018
      g.stroke()
      if (grow > 0.3) {
        for (let k = 1; k <= 2; k++) {
          const kk = (k / 3) * grow
          const x = lerp(cx, cx + bend * 1.1, kk)
          const y = base - h * kk
          leaf(g, x, y, S * 0.1 * grow, (v || 1) * (k % 2 ? -0.7 : 0.7) - Math.PI / 2 * 0.5, '#7fd66a', '#1f5a1a', ink * 0.7)
        }
      }
      if (grow > 0.8) sparkle(g, cx + bend * 0.6, base - h - S * 0.02, S * 0.03, '#fff7b0', '#6a5a00', ink * 0.4)
    }
  })
  // Leaves torn loose, spiralling up and away in the last frames.
  if (t > 0.5) {
    const k = (t - 0.5) / 0.5
    withAlpha(g, 1 - clamp01((t - 0.8) / 0.2), () => {
      for (let i = 0; i < 5; i++) {
        const a = i * 1.3 + k * 3
        leaf(g, cx + Math.cos(a) * S * (0.12 + k * 0.18), S * 0.4 - k * S * 0.2 + Math.sin(a) * S * 0.05, S * 0.07, a, '#9ae07a', '#1f5a1a', ink * 0.6)
      }
    })
  }
}

// ─── Void: the black-hole vortex (ONE sprite, the game spins it) ───────────

/**
 * Front-on and circular, rotationally balanced — the arena squashes it to a
 * tilted disk (scaleY 0.5) and spins it about one turn per 1.8 s. Four spiral
 * arms of streaming gas, a perfectly black core with a thin bright rim, specks
 * drawn inward. Blue-leaning violets only: anything near magenta is eaten by
 * the slicer's key (#a66cff sits inside its unmix band; #6a4cff does not).
 */
const VORTEX = { core: '#000000', rim: '#e6e0ff', pale: '#d6ccff', lilac: '#a898ff', violet: '#6a4cff', indigo: '#35258a', deep: '#1a1050' } as const

const vortex: Sprite = (g, S) => {
  const cx = S / 2
  const cy = S / 2
  const ink = inkFor(S)
  const R = S * 0.44
  const r0 = S * 0.15
  // The outer halo of gas: a soft disc in the deep shade, inside the outline.
  circle(g, cx, cy, R, VORTEX.deep, VORTEX.deep, ink)
  // Four spiral arms: each a tapering band from the rim of the core outward,
  // lilac-white at its root, violet, then indigo at its tail.
  const arms = 4
  for (let k = 0; k < arms; k++) {
    const a0 = (k / arms) * TAU
    const band = (w0: number, fill: string): void => {
      const pts: [number, number][] = []
      const back: [number, number][] = []
      const N = 28
      for (let i = 0; i <= N; i++) {
        const u = i / N
        const a = a0 + u * 2.3
        const rr = r0 + (R - r0) * Math.pow(u, 0.9)
        const w = S * w0 * (1 - u) + S * 0.004
        const nx = Math.cos(a + Math.PI / 2)
        const ny = Math.sin(a + Math.PI / 2)
        const x = cx + Math.cos(a) * rr
        const y = cy + Math.sin(a) * rr
        pts.push([x + nx * w, y + ny * w])
        back.push([x - nx * w, y - ny * w])
      }
      blob(g, () => {
        const all = [...pts, ...back.reverse()]
        all.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
      }, fill, VORTEX.deep, ink * 0.6)
    }
    band(0.11, VORTEX.indigo)
    band(0.075, VORTEX.violet)
    band(0.035, VORTEX.pale)
  }
  // Specks drawn inward along the arms.
  const r = rng(3)
  for (let i = 0; i < 12; i++) {
    const a = r() * TAU
    const d = r0 * 1.3 + r() * (R - r0 * 1.4)
    circle(g, cx + Math.cos(a) * d, cy + Math.sin(a) * d, S * (0.008 + r() * 0.008), VORTEX.rim)
  }
  // The core: perfectly black, a thin bright rim, a dark ink ring outside it.
  circle(g, cx, cy, r0 + S * 0.012, VORTEX.rim)
  circle(g, cx, cy, r0, VORTEX.core)
}

// ─── Frost nova (burst) ─────────────────────────────────────────────────────

const iceShard = (g: G, x: number, y: number, ang: number, len: number, wid: number, ink: number): void => {
  g.save()
  g.translate(x, y)
  g.rotate(ang)
  const grad = g.createLinearGradient(0, -wid, len, wid)
  grad.addColorStop(0, '#f4fcff')
  grad.addColorStop(0.5, '#a8dcff')
  grad.addColorStop(1, '#5aa8e6')
  blob(g, () => {
    g.moveTo(0, -wid); g.lineTo(len * 0.6, -wid * 0.9); g.lineTo(len, 0); g.lineTo(len * 0.6, wid * 0.9); g.lineTo(0, wid)
  }, grad, '#1f5a8a', ink)
  g.beginPath()
  g.moveTo(0, 0)
  g.lineTo(len * 0.9, 0)
  g.strokeStyle = 'rgba(255,255,255,0.85)'
  g.lineWidth = Math.max(1, ink * 0.5)
  g.stroke()
  g.restore()
}

const frostNova: Painter = (g, f, S) => {
  const cx = S / 2
  const cy = S / 2
  const ink = inkFor(S)
  const t = f / 8
  // The white-blue flash at the heart of it.
  withAlpha(g, 1 - clamp01(t / 0.45), () => {
    sparkle(g, cx, cy, S * (0.12 + t * 0.2), '#ffffff', '#1f5a8a', ink * 0.8)
    circle(g, cx, cy, S * 0.06, '#bfe6ff')
  })
  // A ring of shards flying out.
  const out = easeOut(clamp01(t / 0.7))
  withAlpha(g, 1 - clamp01((t - 0.65) / 0.35), () => {
    const n = 10
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + 0.15
      const d = S * (0.07 + out * 0.24)
      const len = S * (0.1 - t * 0.04) * (i % 2 ? 0.8 : 1)
      iceShard(g, cx + Math.cos(a) * d, cy + Math.sin(a) * d, a, Math.max(2, len), S * 0.028, ink * 0.8)
    }
  })
  // The frost ring racing out.
  withAlpha(g, clamp01((t - 0.1) / 0.15) * (1 - clamp01((t - 0.5) / 0.4)), () => {
    g.beginPath()
    g.arc(cx, cy, S * (0.13 + out * 0.27), 0, TAU)
    g.strokeStyle = '#bfe6ff'
    g.lineWidth = S * 0.025
    g.stroke()
  })
  // Snowflake specks left hanging.
  if (t > 0.4) {
    withAlpha(g, 1 - clamp01((t - 0.75) / 0.3), () => {
      const r = rng(9)
      for (let i = 0; i < 10; i++) sparkle(g, cx + (r() - 0.5) * S * 0.8, cy + (r() - 0.5) * S * 0.8, S * 0.02, '#eaf8ff', '#1f5a8a', ink * 0.35)
    })
  }
}

// ─── Revive (burst) ─────────────────────────────────────────────────────────

const lightWing = (g: G, cx: number, cy: number, side: 1 | -1, s: number, ink: number): void => {
  const grad = g.createLinearGradient(cx, cy, cx + side * s, cy - s * 0.5)
  grad.addColorStop(0, '#fff6d0')
  grad.addColorStop(1, '#ffd23a')
  blob(g, () => {
    g.moveTo(cx + side * s * 0.1, cy)
    g.quadraticCurveTo(cx + side * s * 0.6, cy - s * 0.75, cx + side * s * 1.05, cy - s * 0.55)
    g.lineTo(cx + side * s * 0.85, cy - s * 0.3)
    g.lineTo(cx + side * s * 0.98, cy - s * 0.18)
    g.lineTo(cx + side * s * 0.72, cy - s * 0.02)
    g.lineTo(cx + side * s * 0.82, cy + s * 0.12)
    g.quadraticCurveTo(cx + side * s * 0.45, cy + s * 0.2, cx + side * s * 0.1, cy)
  }, grad, '#7a4a00', ink)
}

const revive: Painter = (g, f, S) => {
  const cx = S / 2
  const cy = S * 0.5
  const ink = inkFor(S)
  const t = f / 8
  // Rays.
  withAlpha(g, (1 - clamp01((t - 0.2) / 0.5)) * clamp01(t / 0.1 + 0.4), () => {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.2
      const r1 = S * (0.1 + t * 0.15)
      const r2 = S * (0.3 + t * 0.12)
      g.beginPath()
      g.moveTo(cx + Math.cos(a - 0.08) * r1, cy + Math.sin(a - 0.08) * r1)
      g.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2)
      g.lineTo(cx + Math.cos(a + 0.08) * r1, cy + Math.sin(a + 0.08) * r1)
      g.closePath()
      g.fillStyle = '#fff0b4'
      g.fill()
    }
  })
  // Two wings of golden light spreading, then folding into feathers.
  const open = easeOut(clamp01((t - 0.05) / 0.35))
  withAlpha(g, 1 - clamp01((t - 0.55) / 0.3), () => {
    lightWing(g, cx, cy, -1, S * 0.36 * open, ink * 0.8)
    lightWing(g, cx, cy, 1, S * 0.36 * open, ink * 0.8)
  })
  // The halo.
  withAlpha(g, clamp01((t - 0.15) / 0.2) * (1 - clamp01((t - 0.7) / 0.3)), () => {
    g.beginPath()
    g.ellipse(cx, cy - S * 0.24, S * (0.1 + t * 0.06), S * 0.035, 0, 0, TAU)
    g.strokeStyle = '#7a4a00'
    g.lineWidth = S * 0.035
    g.stroke()
    g.strokeStyle = '#ffe27a'
    g.lineWidth = S * 0.02
    g.stroke()
  })
  // The spark at the centre, then drifting feathers and sparkles.
  withAlpha(g, 1 - clamp01((t - 0.3) / 0.3), () => sparkle(g, cx, cy, S * (f === 0 ? 0.12 : 0.18), '#ffffff', '#7a4a00', ink * 0.8))
  if (t > 0.45) {
    withAlpha(g, 1 - clamp01((t - 0.75) / 0.25), () => {
      const r = rng(13)
      for (let i = 0; i < 7; i++) {
        const x = cx + (r() - 0.5) * S * 0.7
        const y = cy + (r() - 0.5) * S * 0.4 - (t - 0.45) * S * 0.3
        if (i % 2) sparkle(g, x, y, S * 0.025, '#fff7b0', '#7a4a00', ink * 0.35)
        else leaf(g, x, y, S * 0.07, r() * TAU, '#fff0c0', '#7a4a00', ink * 0.5)
      }
    })
  }
}

// ─── Legion Call: the spectral portal on the ground (burst) ─────────────────

const summon: Painter = (g, f, S) => {
  const cx = S / 2
  const cy = S * 0.66
  const ink = inkFor(S)
  // Opens over frames 1–3, holds 4–6, closes 7–8, a thin line at 9.
  const size = [0.12, 0.45, 0.85, 1, 1, 1, 0.75, 0.4, 0.1][f]!
  const rx = S * 0.42 * size
  const ry = S * 0.14 * Math.max(size, 0.25)
  g.save()
  g.translate(cx, cy)
  g.scale(1, ry / Math.max(1, rx))
  // Built in the translated, squashed space it is filled in.
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, Math.max(1, rx))
  grad.addColorStop(0, '#021a2a')
  grad.addColorStop(0.55, '#0b5f86')
  grad.addColorStop(0.85, '#3fd8ff')
  grad.addColorStop(1, '#b8f6ff')
  circle(g, 0, 0, rx, grad, '#03202e', ink * (rx / Math.max(1, ry)) * 0.35)
  g.restore()
  // The swirl inside it.
  if (size > 0.3) {
    for (let k = 0; k < 2; k++) {
      g.beginPath()
      g.ellipse(cx, cy, rx * (0.6 - k * 0.2), ry * (0.6 - k * 0.2), 0, f * 0.7 + k * 2, f * 0.7 + k * 2 + 2.2)
      g.strokeStyle = 'rgba(184,246,255,0.9)'
      g.lineWidth = S * 0.018
      g.lineCap = 'round'
      g.stroke()
    }
  }
  // Pale wisps of light rising out while it is open.
  if (f >= 2 && f <= 7) {
    const k = (f - 2) / 5
    withAlpha(g, 1 - clamp01((k - 0.6) / 0.4), () => {
      for (let i = 0; i < 5; i++) {
        const x = cx + (i - 2) * rx * 0.35
        const h = S * (0.12 + (i % 2) * 0.08) * (0.5 + k)
        g.beginPath()
        g.moveTo(x, cy)
        g.quadraticCurveTo(x + Math.sin(i + f) * S * 0.04, cy - h * 0.6, x, cy - h)
        g.strokeStyle = '#8ff3ff'
        g.lineWidth = S * 0.022
        g.lineCap = 'round'
        g.stroke()
        circle(g, x, cy - h, S * 0.014, '#eaffff')
      }
    })
  }
}

// ─── Executioner's Mark: the execute (burst) ────────────────────────────────

const slashStroke = (g: G, x0: number, y0: number, x1: number, y1: number, w: number, ink: number): void => {
  const mx = (x0 + x1) / 2
  const my = (y0 + y1) / 2
  const nx = -(y1 - y0)
  const ny = x1 - x0
  const len = Math.hypot(nx, ny) || 1
  const ox = (nx / len) * w
  const oy = (ny / len) * w
  const grad = g.createLinearGradient(x0, y0, x1, y1)
  grad.addColorStop(0, '#ff2d4a')
  grad.addColorStop(0.5, '#ffffff')
  grad.addColorStop(1, '#ff2d4a')
  blob(g, () => {
    g.moveTo(x0, y0)
    g.quadraticCurveTo(mx + ox, my + oy, x1, y1)
    g.quadraticCurveTo(mx - ox * 0.3, my - oy * 0.3, x0, y0)
  }, grad, '#4a0010', ink)
}

const EXEC_BITS = burstParts(17, 10)

const execute: Painter = (g, f, S) => {
  const cx = S / 2
  const cy = S / 2
  const ink = inkFor(S)
  const t = f / 8
  // The target ring snapping shut, then gone.
  withAlpha(g, 1 - clamp01((t - 0.2) / 0.25), () => {
    g.beginPath()
    g.arc(cx, cy, S * (0.34 - t * 0.2), 0, TAU)
    g.strokeStyle = '#ff2d4a'
    g.lineWidth = S * 0.03
    g.setLineDash([S * 0.07, S * 0.035])
    g.stroke()
    g.setLineDash([])
  })
  const d = S * 0.34
  // First slash, top-left → bottom-right; the second crosses it a beat later.
  const s1 = clamp01((f - 1) / 1.5)
  const s2 = clamp01((f - 3) / 1.5)
  withAlpha(g, 1 - clamp01((t - 0.62) / 0.3), () => {
    if (s1 > 0) slashStroke(g, cx - d, cy - d, cx - d + 2 * d * s1, cy - d + 2 * d * s1, S * 0.07, ink * 0.8)
    if (s2 > 0) slashStroke(g, cx + d, cy - d, cx + d - 2 * d * s2, cy - d + 2 * d * s2, S * 0.07, ink * 0.8)
  })
  // The flash where they cross, then red shards.
  if (f >= 4) {
    const k = (f - 4) / 4
    withAlpha(g, 1 - k, () => sparkle(g, cx, cy, S * (0.16 - k * 0.08), '#ffffff', '#4a0010', ink * 0.7))
    withAlpha(g, 1 - clamp01((k - 0.5) / 0.5), () => {
      for (const p of EXEC_BITS) {
        const dd = S * (0.1 + easeOut(k) * 0.3 * p.v)
        const x = cx + Math.cos(p.a) * dd
        const y = cy + Math.sin(p.a) * dd + k * k * S * 0.08
        const s = S * 0.03 * p.s * (1 - k * 0.6)
        blob(g, () => { g.moveTo(x, y - s); g.lineTo(x + s * 0.6, y); g.lineTo(x, y + s); g.lineTo(x - s * 0.6, y) }, '#ff2d4a', '#4a0010', ink * 0.5)
      }
    })
  }
  if (f === 0) sparkle(g, cx, cy, S * 0.08, '#ffffff', '#4a0010', ink * 0.6)
}

// ─── The table ──────────────────────────────────────────────────────────────

const PAINTERS: Partial<Record<ArtKey, Painter>> = {
  'proj-anim-water': waterFlight,
  'impact-water': waterSplash,
  'vfx-heal-burst': healBurst,
  'vfx-regrow': regrow,
  'vfx-frost-nova': frostNova,
  'vfx-revive': revive,
  'vfx-summon': summon,
  'vfx-execute': execute
}

/** The single sprites: one picture each, moved by code. */
const SPRITES: Partial<Record<ArtKey, Sprite>> = {
  'vfx-black-hole': vortex
}

export const VFX_PAINTER_KEYS = [...Object.keys(PAINTERS), ...Object.keys(SPRITES)] as ArtKey[]

/** A painter exists for `key` — a 3×3 sheet or a single sprite. */
export const hasVfxPainter = (key: ArtKey): boolean => !!PAINTERS[key] || !!SPRITES[key]

/** `key` is painted as ONE sprite (`paintVfxSprite`), not as a 3×3 sheet. */
export const isVfxSprite = (key: ArtKey): boolean => !!SPRITES[key]

/** Paint the single sprite `key` into the S × S box at the context's origin. */
export const paintVfxSprite = (g: G, key: ArtKey, S: number): boolean => {
  const p = SPRITES[key]
  if (!p) return false
  g.save()
  p(g, S)
  g.restore()
  return true
}

/** Paint one frame of `key` into the S × S box at the context's origin. */
export const paintVfxFrame = (g: G, key: ArtKey, frame: number, S: number): boolean => {
  const p = PAINTERS[key]
  if (!p) return false
  g.save()
  p(g, frame, S)
  g.restore()
  return true
}

/** Paint all nine frames onto the 3 × 3 lattice, `S` px per panel. */
export const paintVfxSheet = (g: G, key: ArtKey, S: number): boolean => {
  if (!PAINTERS[key]) return false
  for (let i = 0; i < 9; i++) {
    g.save()
    g.translate((i % 3) * S, Math.floor(i / 3) * S)
    g.beginPath()
    g.rect(0, 0, S, S)
    g.clip()
    paintVfxFrame(g, key, i, S)
    g.restore()
  }
  return true
}
