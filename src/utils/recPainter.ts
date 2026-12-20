/**
 * The Poki recording, painted by the game itself (2026-12-17).
 *
 * Poki's playtest recorder streams a canvas, plus (on request) an html-to-image snapshot of the DOM on top. Merge Legions is
 * almost all DOM, so the recordings lived on those snapshots, and a snapshot copies ~700 computed properties per node: the
 * probe measured ~18 s of frozen main thread per snapshot at a 4x CPU throttle (3 fps, first usable frame at 54 s). Real
 * playtesters' videos therefore showed neither the merge board, nor the shop, nor the battle (whose unit canvas was not a
 * recording layer either), and the snapshots froze the very sessions they were meant to explain.
 *
 * This painter draws the page into the recording canvas instead, every recorded frame, from a cheap paint list:
 *   - backgrounds (colours, url images with size / position / repeat; a flat fill for opaque linear gradients),
 *   - border-image (9-slice), <img> (object-fit), inline <svg> (rasterised once), every visible <canvas>,
 *   - text (font, colour, stroke, a dark outline where the CSS has a text-shadow).
 * The list is rebuilt from computed styles at most every `LIST_MS` (or soon after the DOM changes): the whole visible page is
 * ~340 elements, ~2 ms per walk at 1x. Per frame it reads rects, and opacity only where it moves (a fade, a pulse). Paint order follows
 * the z-index chain, then DOM order (close to CSS stacking for this UI). Positions come from the bounding box; the orientation
 * (rotate / scale / transform, own and inherited: a corner bracket turned 90°, a diamond gem turned 45°, an enemy mirrored to
 * face the line) is kept as a rotation + flip around the box's centre — without it the four corner brackets all pointed one
 * way, rank gems came out as orange squares and every enemy faced away from the fight (0.6.0 playtests).
 * It is an approximation of the screen, legible and live, not a pixel copy: the probe judges it against real screenshots.
 */

type Rect = { left: number; top: number; width: number; height: number }

interface BgLayer { src: string | null; fill: string | null; size: string; pos: string; repeat: boolean; blend: string }
/** A pseudo-element's box, relative to its element's border box (CSS px, read when the list is built). */
interface PseudoBox { dx: number; dy: number; w: number; h: number; lw: number; lh: number }
/** A radial-gradient mask that starts transparent: the hole it cuts (a ring's centre), as a share of the box. */
interface MaskHole { pct: number; closest: boolean; circle: boolean }
/** A box's orientation: rotation + flip (unit length), and the box's own scale along its axes (|sx|, |sy|). */
interface Orient { a: number; b: number; c: number; d: number; sx: number; sy: number }
interface OpBase {
  el: Element; alpha: number; z: number[]; clips: Element[]; radius: number; order: number; pseudo?: PseudoBox; hole?: MaskHole
  /** Turned or mirrored (own or inherited): drawn in the box's own frame around its centre. */
  orient?: Orient
  /** Ancestors whose opacity moves (a CSS animation or an opacity transition): read every frame, not frozen into `alpha`. */
  fades: Element[]
  /** The element's own opacity as built, when it does not move (else read every frame): a static element only
   *  changes it through a class change, and that rebuilds the list anyway. */
  ownOp?: number
}
type Op =
  | (OpBase & { k: 'bg'; color: string | null; layers: BgLayer[]; masks?: string[] })
  | (OpBase & { k: 'bi'; src: string; slice: [number, number, number, number]; slicePct: [boolean, boolean, boolean, boolean]; widths: [number, number, number, number]; fill: boolean })
  | (OpBase & { k: 'img'; fit: string })
  | (OpBase & { k: 'svg'; key: string; markup: string })
  | (OpBase & { k: 'cv' })
  | (OpBase & { k: 'text'; node: Text; font: string; size: number; color: string; stroke: number; strokeColor: string; outline: string | null; transform: string; align: string })

const imgCache = new Map<string, HTMLImageElement>()
const loaded = (src: string): HTMLImageElement | null => {
  let img = imgCache.get(src)
  if (!img) { img = new Image(); img.decoding = 'async'; img.src = src; imgCache.set(src, img) }
  return img.complete && img.naturalWidth > 0 ? img : null
}

/** Split a computed list on its top-level commas (gradients carry commas inside parentheses). */
const splitTop = (s: string): string[] => {
  const out: string[] = []
  let depth = 0, cur = ''
  for (const ch of s) {
    if (ch === '(') depth++
    else if (ch === ')') depth--
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = '' } else cur += ch
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}
const urlOf = (v: string): string | null => /url\(\s*["']?([^"')]+)["']?\s*\)/.exec(v)?.[1] ?? null
const COLOR_RE = /rgba?\([^)]*\)|#[0-9a-f]{3,8}\b/gi
const alphaOf = (c: string): number => {
  const m = /rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\s*\)/.exec(c)
  return m ? Number.parseFloat(m[1]!) : c === 'transparent' ? 0 : 1
}
/** An opaque linear gradient's flat stand-in (its first stop); radial glows and see-through gradients are skipped. */
const gradientFill = (layer: string): string | null => {
  if (!layer.startsWith('linear-gradient')) return null
  const cols = layer.match(COLOR_RE)
  if (!cols?.length) return null
  const first = cols[0]!, last = cols[cols.length - 1]!
  return alphaOf(first) >= 0.5 && alphaOf(last) >= 0.5 ? first : null
}
const holeOf = (mask: string): MaskHole | undefined => {
  if (!mask.startsWith('radial-gradient')) return undefined
  const m = /rgba\(0, 0, 0, 0\)\s+([\d.]+)%/.exec(mask)
  if (!m || mask.indexOf('rgba(0, 0, 0, 0)') > mask.search(/rgb\(0, 0, 0\)|rgba\(0, 0, 0, 1\)/)) return undefined
  return { pct: Number.parseFloat(m[1]!) / 100, closest: mask.includes('closest-side'), circle: mask.includes('circle') }
}
const solid = (c: string): boolean => !!c && c !== 'transparent' && alphaOf(c) > 0.02

type M2 = [number, number, number, number]
const ID: M2 = [1, 0, 0, 1]
const mul = (p: M2, q: M2): M2 => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3]]
const angle = (v: string): number => {
  const m = /(-?[\d.]+)(deg|turn|rad|grad)\s*$/.exec(v)
  if (!m) return 0
  const n = Number.parseFloat(m[1]!)
  return m[2] === 'turn' ? n * 2 * Math.PI : m[2] === 'rad' ? n : m[2] === 'grad' ? (n * Math.PI) / 200 : (n * Math.PI) / 180
}
/** The linear part of an element's own `rotate`, `scale` and `transform` (applied in that order, as CSS does). */
const ownLinear = (s: CSSStyleDeclaration): M2 => {
  let m: M2 = ID
  if (s.rotate && s.rotate !== 'none') {
    // `90deg`, or an axis then the angle: only a turn about z (the screen) is a 2D turn
    const parts = s.rotate.trim().split(/\s+/)
    const zAxis = parts.length === 1 || parts[0] === 'z' || (parts.length === 4 && parts[0] === '0' && parts[1] === '0')
    const t = zAxis ? angle(s.rotate) : 0
    if (t) m = mul(m, [Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t)])
  }
  if (s.scale && s.scale !== 'none') {
    const [x = '1', y = x] = s.scale.trim().split(/\s+/)
    const sx = Number.parseFloat(x), sy = Number.parseFloat(y)
    if (Number.isFinite(sx) && Number.isFinite(sy) && (sx !== 1 || sy !== 1)) m = mul(m, [sx, 0, 0, sy])
  }
  if (s.transform && s.transform !== 'none') {
    const v = /matrix(3d)?\(([^)]+)\)/.exec(s.transform)
    if (v) {
      const n = v[2]!.split(',').map(Number.parseFloat)
      // 2D: a b c d e f; 3D: column-major 4x4, the 2D part is m11 m12 m21 m22
      const q: M2 = v[1] ? [n[0]!, n[1]!, n[4]!, n[5]!] : [n[0]!, n[1]!, n[2]!, n[3]!]
      if (q.every(Number.isFinite)) m = mul(m, q)
    }
  }
  return m
}
/** Rotation + flip only when it moves anything; a pure scale (a bob, a pulse) is left to the bounding box as before. */
const orientOf = (m: M2): Orient | undefined => {
  const sx = Math.hypot(m[0], m[1])
  const det = m[0] * m[3] - m[1] * m[2]
  if (sx < 1e-4 || Math.abs(det) < 1e-6) return undefined
  const sy = det / sx
  const a = m[0] / sx, b = m[1] / sx
  const flip = sy < 0 ? -1 : 1
  const c = -b * flip, d = a * flip
  if (Math.abs(b) < 0.01 && a > 0 && flip === 1) return undefined
  return { a, b, c, d, sx, sy: Math.abs(sy) }
}

const px = (v: string, box: number): number => (v.endsWith('%') ? (Number.parseFloat(v) / 100) * box : Number.parseFloat(v) || 0)
const four = <T>(a: T[]): [T, T, T, T] => [a[0]!, a[1] ?? a[0]!, a[2] ?? a[0]!, a[3] ?? a[1] ?? a[0]!]

let list: Op[] = []
let builtAt = -1e9
let dirty = true
let observer: MutationObserver | null = null
const svgImgs = new Map<string, HTMLImageElement>()

const skipEl = (el: Element): boolean =>
  el.id === 'poki-rec-source' || el.hasAttribute('data-poki-playtest-skip') || el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'TEMPLATE'

/** Rebuild count and time (ms), for the recorder's own cost probes. */
export const paintStats = { builds: 0, buildMs: 0, paints: 0, paintMs: 0 }

const build = (): void => {
  const t0 = performance.now()
  const ops: Op[] = []
  let order = 0
  /** Background and border-image of a box (an element, or one of its pseudo-elements). */
  const boxOps = (s: CSSStyleDeclaration, base0: OpBase): void => {
    const mk = (s as CSSStyleDeclaration & { webkitMaskImage?: string }).webkitMaskImage || s.maskImage || 'none'
    const hole = mk !== 'none' ? holeOf(mk) : undefined
    const base = hole ? { ...base0, hole } : base0
    const r = s.borderTopLeftRadius
    const radius = r.endsWith('%') ? -Number.parseFloat(r) : Number.parseFloat(r) || 0
    const imgs = s.backgroundImage !== 'none' ? splitTop(s.backgroundImage) : []
    const sizes = splitTop(s.backgroundSize), poss = splitTop(s.backgroundPosition), reps = splitTop(s.backgroundRepeat)
    const blends = splitTop(s.backgroundBlendMode || 'normal')
    const layers: BgLayer[] = imgs.map((l, i) => ({
      src: urlOf(l), fill: urlOf(l) ? null : gradientFill(l),
      size: sizes[i % sizes.length] ?? 'auto', pos: poss[i % poss.length] ?? '0% 0%', repeat: (reps[i % reps.length] ?? 'repeat').startsWith('repeat'),
      blend: blends[i % blends.length] ?? 'normal'
    })).filter((l) => l.src || l.fill)
    const color = solid(s.backgroundColor) ? s.backgroundColor : null
    // an image mask (the painted rank gem: its setting and stone) cuts the box to the art's shape; without it a tint
    // layer (a flat colour blended in by `background-blend-mode`) filled the whole box: orange squares under every unit
    const masks = !hole && mk.startsWith('url(') ? splitTop(mk).map(urlOf).filter((u): u is string => !!u) : []
    if (color || layers.length) ops.push({ ...base, k: 'bg', radius, color, layers, masks: masks.length ? masks : undefined, order: order++ })
    const bis = s.borderImageSource !== 'none' ? urlOf(s.borderImageSource) : null
    if (bis) {
      const toks = s.borderImageSlice.split(/\s+/)
      const fill = toks.includes('fill')
      const nums = toks.filter((t) => t !== 'fill')
      const slice = four(nums.map((t) => Number.parseFloat(t) || 0))
      const slicePct = four(nums.map((t) => t.endsWith('%')))
      const bw = [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth].map((v) => Number.parseFloat(v) || 0)
      const wt = four(s.borderImageWidth.split(/\s+/))
      const widths = wt.map((t, i) => (t.endsWith('px') ? Number.parseFloat(t) : t === 'auto' ? bw[i]! : t.endsWith('%') ? 0 : (Number.parseFloat(t) || 1) * bw[i]!)) as [number, number, number, number]
      ops.push({ ...base, k: 'bi', src: bis, slice, slicePct, widths, fill, order: order++ })
    }
  }
  /** `::before` / `::after` with art: placed from its computed insets and size inside its element. */
  const pseudoOps = (el: Element, es: CSSStyleDeclaration, base: OpBase, which: '::before' | '::after'): void => {
    const ps = getComputedStyle(el, which)
    if (ps.content === 'none' || ps.content === 'normal' || ps.display === 'none' || ps.visibility === 'hidden') return
    if (ps.backgroundImage === 'none' && ps.borderImageSource === 'none' && !solid(ps.backgroundColor)) return
    const op = Number.parseFloat(ps.opacity)
    if (op <= 0.01) return
    const er0 = el.getBoundingClientRect()
    const er = { width: (el as HTMLElement).offsetWidth || er0.width, height: (el as HTMLElement).offsetHeight || er0.height }
    const bl = Number.parseFloat(es.borderLeftWidth) || 0, bt = Number.parseFloat(es.borderTopWidth) || 0
    const br = Number.parseFloat(es.borderRightWidth) || 0, bb = Number.parseFloat(es.borderBottomWidth) || 0
    const padW = er.width - bl - br, padH = er.height - bt - bb
    const v = (x: string, box: number): number | null => (x === 'auto' || x === '' ? null : x.endsWith('%') ? (Number.parseFloat(x) / 100) * box : Number.parseFloat(x))
    const abs = ps.position === 'absolute' || ps.position === 'fixed'
    const L = v(ps.left, padW), R = v(ps.right, padW), T = v(ps.top, padH), B = v(ps.bottom, padH)
    let w = v(ps.width, padW), h = v(ps.height, padH)
    if (w === null || !Number.isFinite(w)) w = abs && L !== null && R !== null ? padW - L - R : padW
    if (h === null || !Number.isFinite(h)) h = abs && T !== null && B !== null ? padH - T - B : padH
    if (w <= 0.5 || h <= 0.5) return
    const dx = bl + (abs ? (L !== null ? L : R !== null ? padW - R - w : 0) : 0)
    const dy = bt + (abs ? (T !== null ? T : B !== null ? padH - B - h : 0) : 0)
    const zi = abs && ps.zIndex !== 'auto' ? Number.parseInt(ps.zIndex, 10) || 0 : null
    const lw = (el as HTMLElement).offsetWidth || er.width, lh = (el as HTMLElement).offsetHeight || er.height
    boxOps(ps, { ...base, alpha: base.alpha * (Number.isFinite(op) ? op : 1), z: zi === null ? base.z : [...base.z, zi], pseudo: { dx, dy, w, h, lw, lh } })
  }
  /** Does this element's opacity move right now? Only an animation whose keyframes carry opacity, or a running
   *  opacity transition: units bob and buttons bounce all game long, and reading those every frame cost the recorder
   *  a quarter of a weak machine's frames for nothing. */
  const fadesNow = (el: Element, s: CSSStyleDeclaration): boolean => {
    if (s.animationName === 'none' && !/opacity|all/.test(s.transitionProperty)) return false
    if (s.animationName === 'none' && !/[1-9]/.test(s.transitionDuration)) return false
    const anims = (el as HTMLElement).getAnimations?.() ?? []
    for (const an of anims) {
      if (an instanceof CSSTransition) { if (an.transitionProperty === 'opacity') return true; continue }
      const fx = an.effect as KeyframeEffect | null
      if (fx?.getKeyframes().some((k) => 'opacity' in k)) return true
    }
    // a transition that has not started yet (an opacity class just landed): only when the element is see-through
    return s.animationName === 'none' && Number.parseFloat(s.opacity) < 1
  }
  const walk = (el: Element, alpha: number, z: number[], clips: Element[], fades: Element[], lin0: M2): void => {
    if (skipEl(el)) return
    const s = getComputedStyle(el)
    if (s.display === 'none') return
    const lin = mul(lin0, ownLinear(s))
    const orient = orientOf(lin)
    const own = Number.parseFloat(s.opacity)
    // An element whose opacity MOVES (a pulse, a fade-in: the coach hand, the drag arc, the lesson markers) must not be
    // judged by the one instant the list was built at — caught at 0 it would vanish until the next rebuild, and a
    // pulsing hint never showed in a recording. Its subtree stays listed, and its opacity is read every frame.
    const moving = fadesNow(el, s)
    const a = moving ? alpha : alpha * (Number.isFinite(own) ? own : 1)
    if (!moving && a <= 0.01) return
    const positioned = s.position !== 'static'
    const zi = positioned && s.zIndex !== 'auto' ? Number.parseInt(s.zIndex, 10) || 0 : null
    const zz = zi === null ? z : [...z, zi]
    const shown = s.visibility !== 'hidden'
    const base: OpBase = { el, alpha: alpha, z: zz, clips, radius: 0, order: 0, fades, ownOp: moving ? undefined : (Number.isFinite(own) ? own : 1), orient }
    if (shown) {
      const tag = el.tagName
      if (tag === 'CANVAS') { ops.push({ ...base, k: 'cv', order: order++ }); return }
      if (tag === 'IMG') { ops.push({ ...base, k: 'img', fit: s.objectFit, order: order++ }); return }
      if (tag.toLowerCase() === 'svg') {
        const clone = el.cloneNode(true) as SVGElement
        clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
        clone.style.color = s.color
        const markup = new XMLSerializer().serializeToString(clone)
        ops.push({ ...base, k: 'svg', key: markup, markup, order: order++ })
        return
      }
      boxOps(s, base)
      pseudoOps(el, s, base, '::before')
      // own text
      for (const n of el.childNodes) {
        if (n.nodeType !== 3 || !n.textContent?.trim()) continue
        const size = Number.parseFloat(s.fontSize) || 14
        const shadow = s.textShadow !== 'none' ? (s.textShadow.match(COLOR_RE)?.[0] ?? 'rgba(0,0,0,0.8)') : null
        ops.push({
          ...base, k: 'text', node: n as Text, order: order++,
          font: `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`, size,
          color: (s as CSSStyleDeclaration & { webkitTextFillColor?: string }).webkitTextFillColor || s.color,
          stroke: Number.parseFloat((s as CSSStyleDeclaration & { webkitTextStrokeWidth?: string }).webkitTextStrokeWidth ?? '0') || 0,
          strokeColor: (s as CSSStyleDeclaration & { webkitTextStrokeColor?: string }).webkitTextStrokeColor ?? '#000',
          outline: shadow, transform: s.textTransform, align: s.textAlign
        })
      }
    }
    const kidClips = s.overflow !== 'visible' && s.overflow !== '' ? [...clips, el] : clips
    const kidFades = moving ? [...fades, el] : fades
    for (const c of el.children) walk(c, a, zz, kidClips, kidFades, lin)
    if (shown && el.tagName !== 'CANVAS' && el.tagName !== 'IMG') pseudoOps(el, s, base, '::after')
  }
  walk(document.body, 1, [], [], [], ID)
  // stacking: the z-index chain, then DOM order
  ops.sort((p, q) => {
    const n = Math.max(p.z.length, q.z.length)
    for (let i = 0; i < n; i++) { const d = (p.z[i] ?? 0) - (q.z[i] ?? 0); if (d) return d }
    return p.order - q.order
  })
  list = ops
  builtAt = performance.now()
  paintStats.builds++
  paintStats.buildMs += builtAt - t0
  dirty = false
}

/** How often the paint list is rebuilt from computed styles (a structural DOM change brings it forward to `DIRTY_MS`). */
let LIST_MS = 500
let DIRTY_MS = 300

const ensureObserver = (): void => {
  if (observer || typeof MutationObserver === 'undefined') return
  observer = new MutationObserver(() => { dirty = true })
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'src'], characterData: true })
}

const rectOf = (el: Element): DOMRect => el.getBoundingClientRect()
const opRect = (op: Op): Rect & { right: number; bottom: number } => {
  const r = rectOf(op.el)
  if (!op.pseudo) return r
  // the element's screen box over its layout box: a perspective squash or a scale carries over to its pseudo-elements
  const p = op.pseudo
  const sx = p.lw > 0 ? r.width / p.lw : 1, sy = p.lh > 0 ? r.height / p.lh : 1
  const left = r.left + p.dx * sx, top = r.top + p.dy * sy, width = p.w * sx, height = p.h * sy
  return { left, top, width, height, right: left + width, bottom: top + height }
}

/**
 * A turned / mirrored op: the canvas moved into the element's own frame (origin at its centre, axes along its sides), and
 * the rect to draw in that frame. The element's size is its layout size with its own axis scales, fitted so that the turned
 * box covers today's bounding box (a scale animation still breathes). Null for an op that keeps the screen frame.
 */
const enterFrame = (g: CanvasRenderingContext2D, op: Op): Rect | null => {
  const o = op.orient
  if (!o || op.k === 'text') return null
  const el = op.el as HTMLElement
  const bb = el.getBoundingClientRect()
  const lw = el.offsetWidth || el.clientWidth || bb.width, lh = el.offsetHeight || el.clientHeight || bb.height
  if (lw < 0.5 || lh < 0.5) return null
  const ac = Math.abs(o.a), as = Math.abs(o.b)
  const wa = lw * o.sx, ha = lh * o.sy
  const spanW = wa * ac + ha * as
  const k = spanW > 0.5 ? bb.width / spanW : 1
  const W = wa * k, H = ha * k
  g.translate(bb.left + bb.width / 2, bb.top + bb.height / 2)
  g.transform(o.a, o.b, o.c, o.d, 0, 0)
  if (!op.pseudo) return { left: -W / 2, top: -H / 2, width: W, height: H }
  const p = op.pseudo
  const fx = p.lw > 0 ? W / p.lw : 1, fy = p.lh > 0 ? H / p.lh : 1
  return { left: -W / 2 + p.dx * fx, top: -H / 2 + p.dy * fy, width: p.w * fx, height: p.h * fy }
}

const roundRect = (g: CanvasRenderingContext2D, r: Rect, radius: number): void => {
  const rad = radius < 0 ? (Math.min(r.width, r.height) * -radius) / 100 : Math.min(radius, r.width / 2, r.height / 2)
  g.beginPath()
  if (rad > 0.5 && g.roundRect) g.roundRect(r.left, r.top, r.width, r.height, rad)
  else g.rect(r.left, r.top, r.width, r.height)
}

const drawLayer = (g: CanvasRenderingContext2D, r: Rect, l: BgLayer, radius: number): void => {
  if (l.fill) { g.fillStyle = l.fill; roundRect(g, r, radius); g.fill(); return }
  const img = l.src ? loaded(l.src) : null
  if (!img) return
  const iw = img.naturalWidth, ih = img.naturalHeight
  let w = iw, h = ih
  const sz = l.size.trim()
  if (sz === 'cover' || sz === 'contain') {
    const k = sz === 'cover' ? Math.max(r.width / iw, r.height / ih) : Math.min(r.width / iw, r.height / ih)
    w = iw * k; h = ih * k
  } else {
    const [sw = 'auto', sh = 'auto'] = sz.split(/\s+/)
    if (sw !== 'auto') w = px(sw, r.width)
    if (sh !== 'auto') h = px(sh, r.height)
    if (sw !== 'auto' && sh === 'auto') h = (w / iw) * ih
    if (sw === 'auto' && sh !== 'auto') w = (h / ih) * iw
  }
  if (w < 0.5 || h < 0.5) return
  const [pxs = '0%', pys = '0%'] = l.pos.split(/\s+/)
  const ox = pxs.endsWith('%') ? (r.width - w) * (Number.parseFloat(pxs) / 100) : Number.parseFloat(pxs) || 0
  const oy = pys.endsWith('%') ? (r.height - h) * (Number.parseFloat(pys) / 100) : Number.parseFloat(pys) || 0
  g.save()
  g.beginPath(); g.rect(r.left, r.top, r.width, r.height); g.clip()
  if (l.repeat && (w < r.width - 1 || h < r.height - 1)) {
    for (let y = r.top + (oy % h) - (oy % h > 0 ? h : 0); y < r.top + r.height; y += h) {
      for (let x = r.left + (ox % w) - (ox % w > 0 ? w : 0); x < r.left + r.width; x += w) g.drawImage(img, x, y, w, h)
    }
  } else g.drawImage(img, r.left + ox, r.top + oy, w, h)
  g.restore()
}

/** A box whose layers blend into each other or that an image mask cuts: composed off screen once per look and size
 *  (a rank gem looks the same every frame: composing each one every frame doubled the paint cost), then drawn as one image. */
const composed = new Map<string, HTMLCanvasElement>()
const BLENDS = new Set(['multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'])
const composedBg = (g: CanvasRenderingContext2D, r: Rect, op: Extract<Op, { k: 'bg' }>): boolean => {
  if (!op.masks && op.layers.every((l) => l.blend === 'normal')) return false
  if (op.masks && op.masks.some((m) => !loaded(m))) return true // the mask art is not in yet: draw nothing rather than a square
  const w = Math.max(1, Math.ceil(r.width)), h = Math.max(1, Math.ceil(r.height))
  if (w > 512 || h > 512) return false
  const key = `${w}x${h}|${op.color}|${op.radius}|${op.masks?.join(',')}|${op.layers.map((l) => `${l.src ?? l.fill}~${l.blend}~${l.size}~${l.pos}`).join('|')}`
  let c = composed.get(key)
  if (!c) {
    if (op.layers.some((l) => l.src && !loaded(l.src))) return true
    c = document.createElement('canvas'); c.width = w; c.height = h
    const s = c.getContext('2d')
    if (!s) return false
    const box: Rect = { left: 0, top: 0, width: w, height: h }
    if (op.color) { s.fillStyle = op.color; roundRect(s, box, op.radius); s.fill() }
    for (let i = op.layers.length - 1; i >= 0; i--) {
      const l = op.layers[i]!
      s.globalCompositeOperation = (BLENDS.has(l.blend) ? l.blend : 'source-over') as GlobalCompositeOperation
      drawLayer(s, box, l, op.radius)
    }
    if (op.masks) {
      // a list of mask images adds up (CSS `mask-composite: add`): their union keeps the pixels
      const u = document.createElement('canvas'); u.width = w; u.height = h
      const ug = u.getContext('2d')!
      for (const m of op.masks) ug.drawImage(loaded(m)!, 0, 0, w, h)
      s.globalCompositeOperation = 'destination-in'
      s.drawImage(u, 0, 0)
    }
    if (composed.size > 96) composed.clear()
    composed.set(key, c)
  }
  g.drawImage(c, r.left, r.top, r.width, r.height)
  return true
}

const nineSlice = (g: CanvasRenderingContext2D, r: Rect, op: Extract<Op, { k: 'bi' }>): void => {
  const img = loaded(op.src)
  if (!img) return
  const iw = img.naturalWidth, ih = img.naturalHeight
  const [st, sr, sb, sl] = op.slice.map((v, i) => (op.slicePct[i] ? (v / 100) * (i % 2 ? iw : ih) : v))
  const [wt, wr, wb, wl] = op.widths
  const sx = [0, sl!, iw - sr!, iw], sy = [0, st!, ih - sb!, ih]
  const dx = [r.left, r.left + wl, r.left + r.width - wr, r.left + r.width], dy = [r.top, r.top + wt, r.top + r.height - wb, r.top + r.height]
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 3; i++) {
      if (i === 1 && j === 1 && !op.fill) continue
      const sw = sx[i + 1]! - sx[i]!, sh = sy[j + 1]! - sy[j]!, dw = dx[i + 1]! - dx[i]!, dh = dy[j + 1]! - dy[j]!
      if (sw > 0.5 && sh > 0.5 && dw > 0.5 && dh > 0.5) g.drawImage(img, sx[i]!, sy[j]!, sw, sh, dx[i]!, dy[j]!, dw, dh)
    }
  }
}

const range = typeof document !== 'undefined' ? document.createRange() : null

const drawText = (g: CanvasRenderingContext2D, op: Extract<Op, { k: 'text' }>): void => {
  if (!range || !op.node.isConnected) return
  range.selectNodeContents(op.node)
  const lines = Array.from(range.getClientRects()).filter((l) => l.width > 0.5)
  if (!lines.length) return
  let text = (op.node.textContent ?? '').replace(/\s+/g, ' ').trim().replace(/­/g, '')
  if (op.transform === 'uppercase') text = text.toUpperCase()
  else if (op.transform === 'lowercase') text = text.toLowerCase()
  g.font = op.font
  g.textBaseline = 'middle'
  g.textAlign = 'left'
  // greedy word wrap into the line boxes the browser laid out
  const words = text.split(' ')
  let wi = 0
  for (let li = 0; li < lines.length && wi < words.length; li++) {
    const box = lines[li]!
    let line = words[wi++]!
    while (wi < words.length && (li === lines.length - 1 || g.measureText(`${line} ${words[wi]}`).width <= box.width + 1)) line += ` ${words[wi++]}`
    const y = box.top + box.height / 2
    if (op.outline) { g.lineJoin = 'round'; g.lineWidth = Math.max(2, op.size * 0.16); g.strokeStyle = op.outline; g.strokeText(line, box.left, y, box.width + 2) }
    if (op.stroke > 0) { g.lineJoin = 'round'; g.lineWidth = op.stroke * 2; g.strokeStyle = op.strokeColor; g.strokeText(line, box.left, y, box.width + 2) }
    g.fillStyle = op.color
    g.fillText(line, box.left, y, box.width + 2)
  }
}

const drawImg = (g: CanvasRenderingContext2D, r: Rect, el: HTMLImageElement | HTMLCanvasElement, fit: string): void => {
  const iw = el instanceof HTMLImageElement ? el.naturalWidth : el.width
  const ih = el instanceof HTMLImageElement ? el.naturalHeight : el.height
  if (!iw || !ih) return
  if (fit === 'contain' || fit === 'cover') {
    const k = fit === 'contain' ? Math.min(r.width / iw, r.height / ih) : Math.max(r.width / iw, r.height / ih)
    const w = iw * k, h = ih * k
    g.save(); g.beginPath(); g.rect(r.left, r.top, r.width, r.height); g.clip()
    g.drawImage(el, r.left + (r.width - w) / 2, r.top + (r.height - h) / 2, w, h)
    g.restore()
  } else g.drawImage(el, r.left, r.top, r.width, r.height)
}

/** This frame's opacity of each moving ancestor (many ops share one: read once per frame). */
const fadeNow = new Map<Element, number>()

/** The page as the player sees it, into `g` (CSS px, the canvas the size of the window). */
export const paintPage = (g: CanvasRenderingContext2D, w: number, h: number): void => {
  ensureObserver()
  const now = performance.now()
  if (now - builtAt > LIST_MS || (dirty && now - builtAt > DIRTY_MS)) build()
  fadeNow.clear()
  for (const op of list) {
    const el = op.el
    if (!el.isConnected) continue
    const sr = opRect(op)
    if (sr.width < 0.5 || sr.height < 0.5 || sr.right < 0 || sr.bottom < 0 || sr.left > w || sr.top > h) continue
    let r: Rect = sr
    const own = op.ownOp ?? Number.parseFloat(getComputedStyle(el).opacity)
    let a = op.alpha * (Number.isFinite(own) ? own : 1)
    for (const f of op.fades) {
      if (a <= 0.01) break
      let fo = fadeNow.get(f)
      if (fo === undefined) { fo = Number.parseFloat(getComputedStyle(f).opacity); fo = Number.isFinite(fo) ? fo : 1; fadeNow.set(f, fo) }
      a *= fo
    }
    if (a <= 0.01) continue
    g.save()
    g.globalAlpha = Math.min(1, a)
    for (const c of op.clips) {
      if (!c.isConnected) continue
      const cr = rectOf(c)
      g.beginPath(); g.rect(cr.left, cr.top, cr.width, cr.height); g.clip()
    }
    const local = enterFrame(g, op)
    if (local) r = local
    if (op.hole) {
      const hw = r.width / 2, hh = r.height / 2
      const k = op.hole.pct * (op.hole.closest ? 1 : Math.SQRT2)
      const rx = op.hole.circle ? k * Math.min(hw, hh) : k * hw, ry = op.hole.circle ? k * Math.min(hw, hh) : k * hh
      g.beginPath(); g.rect(r.left, r.top, r.width, r.height)
      g.ellipse(r.left + hw, r.top + hh, rx, ry, 0, 0, Math.PI * 2)
      g.clip('evenodd')
    }
    try {
      switch (op.k) {
        case 'bg':
          if (composedBg(g, r, op)) break
          if (op.color) { g.fillStyle = op.color; roundRect(g, r, op.radius); g.fill() }
          for (let i = op.layers.length - 1; i >= 0; i--) drawLayer(g, r, op.layers[i]!, op.radius)
          break
        case 'bi': nineSlice(g, r, op); break
        case 'img': { const im = el as HTMLImageElement; if (im.complete && im.naturalWidth) drawImg(g, r, im, op.fit); break }
        case 'cv': drawImg(g, r, el as HTMLCanvasElement, 'fill'); break
        case 'svg': {
          let im = svgImgs.get(op.key)
          if (!im) { im = new Image(); im.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(op.markup)}`; svgImgs.set(op.key, im); if (svgImgs.size > 200) svgImgs.clear() }
          if (im.complete && im.naturalWidth) g.drawImage(im, r.left, r.top, r.width, r.height)
          break
        }
        case 'text': drawText(g, op); break
      }
    } catch { /* one element never breaks the frame */ }
    g.restore()
  }
  paintStats.paints++
  paintStats.paintMs += performance.now() - now
}

/** A slow machine re-reads styles less often. */
export const setPaintListInterval = (ms: number): void => {
  LIST_MS = ms
  // the DOM changes all game long (classes, text), so the change-driven rebuild has to slow down with the timer, or a
  // slow machine still pays a full style walk every 300 ms (the probe: ~2 rebuilds/s, 40-70 ms each at 4x)
  DIRTY_MS = Math.max(300, ms / 2)
}
