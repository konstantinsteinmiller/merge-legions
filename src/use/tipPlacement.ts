/**
 * Viewport-safe placement for every tooltip / popover of the Legions UI (the
 * trait-chip and relic tips, the long-press unit tip, the league badge).
 *
 * The bug this exists for: a tip centred on its anchor with `translate: -50%`
 * sticks out past the viewport as soon as the anchor sits near an edge — the
 * trait chips ride the arena's LEFT edge, so on desktop the German trait lines
 * ("… setzen in Brand", "… explodieren, wenn sie …") were cut off on the left.
 *
 * The rule, in one place:
 *   - measure the tip's real size (after it rendered, before it paints);
 *   - keep it `margin` px (8) inside the VISIBLE viewport, safe-area insets
 *     included, horizontally AND vertically;
 *   - prefer one side of the anchor, flip to the other when it does not fit
 *     there, and when it fits on neither side take the roomier one and clamp;
 *   - the arrow keeps pointing at the anchor's centre after the clamp (clamped
 *     itself so it never leaves the bubble's rounded corners).
 *
 * `placeTip` is PURE (tests pin it); `viewportBox()` reads the DOM.
 */

export interface Rect { left: number; top: number; width: number; height: number }
export interface Insets { top: number; right: number; bottom: number; left: number }
export type TipSide = 'above' | 'below'

export interface TipPlacement {
  left: number
  top: number
  side: TipSide
  /** Arrow centre, px from the tip's left edge. */
  arrowX: number
  /** The widest the tip may be in this viewport (CSS `max-width`). */
  maxWidth: number
}

export interface PlaceTipInput {
  anchor: Rect
  tip: { width: number; height: number }
  view: { width: number; height: number }
  insets?: Partial<Insets>
  /** Distance kept from the viewport's (safe) edges. */
  margin?: number
  /** Gap between the anchor and the tip (the arrow lives in it). */
  gap?: number
  prefer?: TipSide
  /** Arrow half-width + corner radius: how close to the tip's edge the arrow may sit. */
  arrowInset?: number
}

const clamp = (v: number, lo: number, hi: number): number => (hi < lo ? lo : Math.max(lo, Math.min(hi, v)))

/** The widest a tip may be: the safe viewport minus the margins. */
export const tipMaxWidth = (viewWidth: number, insets: Partial<Insets> = {}, margin = 8): number =>
  Math.max(0, viewWidth - (insets.left ?? 0) - (insets.right ?? 0) - margin * 2)

export const placeTip = (o: PlaceTipInput): TipPlacement => {
  const margin = o.margin ?? 8
  const gap = o.gap ?? 8
  const inset = { top: 0, right: 0, bottom: 0, left: 0, ...o.insets }
  const arrowInset = o.arrowInset ?? 16
  const minX = inset.left + margin
  const maxX = o.view.width - inset.right - margin
  const minY = inset.top + margin
  const maxY = o.view.height - inset.bottom - margin
  const w = Math.min(o.tip.width, Math.max(0, maxX - minX))
  const h = o.tip.height

  const ax = o.anchor.left + o.anchor.width / 2
  const roomAbove = o.anchor.top - gap - minY
  const roomBelow = maxY - (o.anchor.top + o.anchor.height + gap)
  const prefer = o.prefer ?? 'above'
  const fits = (s: TipSide): boolean => (s === 'above' ? roomAbove : roomBelow) >= h
  const other: TipSide = prefer === 'above' ? 'below' : 'above'
  const side: TipSide = fits(prefer) ? prefer : fits(other) ? other : (roomAbove >= roomBelow ? 'above' : 'below')

  const left = clamp(ax - w / 2, minX, maxX - w)
  const rawTop = side === 'above' ? o.anchor.top - gap - h : o.anchor.top + o.anchor.height + gap
  const top = clamp(rawTop, minY, maxY - h)
  const arrowX = clamp(ax - left, Math.min(arrowInset, w / 2), Math.max(w - arrowInset, w / 2))
  return { left, top, side, arrowX, maxWidth: tipMaxWidth(o.view.width, inset, margin) }
}

// ─── DOM side ───────────────────────────────────────────────────────────────

let probe: HTMLElement | null = null

/** The safe-area insets in px (`env(safe-area-inset-*)`, read off a hidden probe). */
export const safeAreaInsets = (): Insets => {
  if (typeof document === 'undefined') return { top: 0, right: 0, bottom: 0, left: 0 }
  if (!probe || !probe.isConnected) {
    probe = document.createElement('div')
    probe.setAttribute('aria-hidden', 'true')
    probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;'
      + 'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);'
    document.body.appendChild(probe)
  }
  const cs = getComputedStyle(probe)
  const px = (v: string): number => Number.parseFloat(v) || 0
  return { top: px(cs.paddingTop), right: px(cs.paddingRight), bottom: px(cs.paddingBottom), left: px(cs.paddingLeft) }
}

/** The VISIBLE viewport (the visual viewport when pinch-zoomed / keyboard up). */
export const viewportBox = (): { width: number; height: number; offsetLeft: number; offsetTop: number } => {
  if (typeof window === 'undefined') return { width: 390, height: 844, offsetLeft: 0, offsetTop: 0 }
  const vv = window.visualViewport
  if (vv) return { width: vv.width, height: vv.height, offsetLeft: vv.offsetLeft, offsetTop: vv.offsetTop }
  return { width: window.innerWidth, height: window.innerHeight, offsetLeft: 0, offsetTop: 0 }
}

/**
 * Place an already-rendered tip element next to `anchor` (viewport rect) and
 * write `left` / `top` / `--arrow-x` / `max-width` onto it (position: fixed).
 * Returns the side it ended up on.
 */
export const placeTipElement = (
  el: HTMLElement,
  anchor: Rect,
  prefer: TipSide = 'above',
  opts: { gap?: number; maxWidth?: number } = {}
): TipSide => {
  const gap = opts.gap ?? 8
  const view = viewportBox()
  const insets = safeAreaInsets()
  const maxWidth = Math.min(opts.maxWidth ?? Number.POSITIVE_INFINITY, tipMaxWidth(view.width, insets, 8))
  el.style.maxWidth = `${Math.floor(maxWidth)}px`
  // offsetWidth/Height ignore transforms (the enter transition scales the tip).
  const tip = { width: el.offsetWidth, height: el.offsetHeight }
  const a = { ...anchor, left: anchor.left - view.offsetLeft, top: anchor.top - view.offsetTop }
  const p = placeTip({ anchor: a, tip, view, insets, prefer, gap })
  el.style.left = `${Math.round(p.left + view.offsetLeft)}px`
  el.style.top = `${Math.round(p.top + view.offsetTop)}px`
  el.style.setProperty('--arrow-x', `${Math.round(p.arrowX)}px`)
  return p.side
}
