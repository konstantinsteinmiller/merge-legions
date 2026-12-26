/**
 * DOM side of the lesson layer: find an anchor on screen, measure it WITHOUT
 * the lesson's own breathing baked in, and mark it to beckon.
 *
 * Anchors are `[data-lesson="…"]` (game-implementation-plan §3.3). A few names
 * fall back to the drag/drop attributes the scene renders anyway, so a missing
 * `data-lesson` degrades to "still works" instead of "lesson never shows":
 *   shop-card-i → [data-drag-src="shop-i"]
 *   bench-i / line-i → [data-drop="…"] → [data-reveal-key="…"]
 *   shop-area → [data-drop="sell"]
 *
 * The target element is animated through the `data-lesson-beckon` ATTRIBUTE,
 * never a class: Vue rewrites `className` whenever the element's own class
 * binding changes, which would silently strip a class we added — it leaves an
 * attribute it doesn't own alone. The animation uses the individual `scale` /
 * `translate` / `rotate` properties, so it composes with the element's own
 * `transform` instead of fighting it.
 */
import { arenaFrameFromSlots, arenaPoint, portalPoint, type Box, type Pt } from '@/use/lessons/geometry'
import { isSmallArena, SMALL_SLOT_POS } from '@/components/legion/arena/arenaFit'
import type { BeckonMode } from '@/use/lessons/plan'

export const BECKON_ATTR = 'data-lesson-beckon'

const FALLBACKS: Array<[RegExp, (m: RegExpMatchArray) => string[]]> = [
  [/^shop-card-(\d+)$/, (m) => [`[data-drag-src="shop-${m[1]}"]`]],
  [/^(bench|line)-(\d+)$/, (m) => [`[data-drop="${m[1]}-${m[2]}"]`, `[data-reveal-key="${m[1]}-${m[2]}"]`]],
  [/^shop-area$/, () => ['[data-drop="sell"]']],
  // A battle entity by its sim id (the battle view renders `data-entity-id`),
  // and a player fighter by its line slot. Their wrappers are zero-size feet
  // anchors: the unit's own box (`.au`) inside is what is on screen.
  [/^entity-(\d+)$/, (m) => [`[data-entity-id="${m[1]}"] .au`, `[data-entity-id="${m[1]}"]`]],
  [/^fighter-(\d+)$/, (m) => [`[data-lesson="fighter-${m[1]}"] .au`]]
]

/** `name~pips` → the rank-pip row (`[data-rank-pips]`) inside anchor `name`. */
const PART_SELECTORS: Record<string, string> = {
  pips: '[data-rank-pips]',
  // `line-i~pad`: the painted pad disc under a line slot (else its sigil) — a drop
  // hint frames the pad itself, not the air where the unit would stand (playtest 0.6.0)
  pad: '.lv-pad, .lv-sigil'
}

const visibleRect = (el: Element): DOMRect | null => {
  const r = el.getBoundingClientRect()
  if (r.width < 2 || r.height < 2) return null
  const vw = window.innerWidth || document.documentElement.clientWidth
  const vh = window.innerHeight || document.documentElement.clientHeight
  if (r.right < 0 || r.bottom < 0 || r.left > vw || r.top > vh) return null
  return r
}

const firstVisible = (selector: string, root: ParentNode): Element | null => {
  let list: NodeListOf<Element>
  try { list = root.querySelectorAll(selector) } catch { return null }
  for (const el of list) if (visibleRect(el)) return el
  return null
}

/** The on-screen element for an anchor name (`@…` names have none). */
export const findAnchor = (name: string, root: ParentNode = document): Element | null => {
  if (!name || name.startsWith('@')) return null
  const tilde = name.indexOf('~')
  if (tilde >= 0) {
    const base = findAnchor(name.slice(0, tilde), root)
    const sel = PART_SELECTORS[name.slice(tilde + 1)]
    if (!base || !sel) return null
    const part = base.matches(sel) ? base : base.querySelector(sel)
    return part && visibleRect(part) ? part : null
  }
  const hash = name.indexOf('#')
  if (hash >= 0) {
    const base = findAnchor(name.slice(0, hash), root)
    const idx = Number(name.slice(hash + 1))
    if (!base) return null
    const child = Number.isInteger(idx) ? base.children[idx] : undefined
    return child && visibleRect(child) ? child : base
  }
  const esc = name.replace(/"/g, '')
  const direct = firstVisible(`[data-lesson="${esc}"]`, root)
  if (direct) return direct
  for (const [re, sel] of FALLBACKS) {
    const m = name.match(re)
    if (!m) continue
    for (const s of sel(m)) {
      const el = firstVisible(s, root)
      if (el) return el
    }
  }
  return null
}

/** Is the anchor on screen? Virtual `@arena` / `@portal` need the line slots. */
export const hasAnchor = (name: string, root: ParentNode = document): boolean => {
  if (name === '@arena' || name === '@portal') return !!arenaFrame(root)
  return !!findAnchor(name, root)
}

const num = (v: string | null | undefined, fallback: number): number => {
  const n = Number.parseFloat(v ?? '')
  return Number.isFinite(n) ? n : fallback
}

/**
 * The element's box with OUR beckon animation taken out (its own layout and
 * any ancestor transform stay in). Breathing changes the bounding rect every
 * frame; measuring through it would make the halo jitter on every re-measure.
 */
export const baseBox = (el: Element): Box => {
  const r = el.getBoundingClientRect()
  let w = r.width
  let h = r.height
  let cx = r.left + w / 2
  let cy = r.top + h / 2
  if (el.hasAttribute(BECKON_ATTR)) {
    const cs = getComputedStyle(el)
    const sc = (cs.scale && cs.scale !== 'none') ? cs.scale.split(/\s+/) : []
    const sx = num(sc[0], 1) || 1
    const sy = num(sc[1], sx) || 1
    const tr = (cs.translate && cs.translate !== 'none') ? cs.translate.split(/\s+/) : []
    const tx = tr[0]?.endsWith('px') ? num(tr[0], 0) : 0
    const ty = tr[1]?.endsWith('px') ? num(tr[1], 0) : 0
    const rot = (cs.rotate && cs.rotate !== 'none') ? (num(cs.rotate, 0) * Math.PI) / 180 : 0
    if (rot) {
      // Undo the rotation's bounding-box growth (small angles).
      const c = Math.abs(Math.cos(rot))
      const s = Math.abs(Math.sin(rot))
      const den = c * c - s * s
      if (den > 0.2) {
        const w0 = (w * c - h * s) / den
        const h0 = (h * c - w * s) / den
        if (w0 > 0 && h0 > 0) { w = w0; h = h0 }
      }
    }
    w /= sx
    h /= sy
    cx -= tx
    cy -= ty
  }
  const cs2 = getComputedStyle(el)
  const rr = cs2.borderTopLeftRadius || '0'
  const radius = rr.endsWith('%') ? (num(rr, 0) / 100) * Math.min(w, h) : num(rr, 0)
  return { x: cx - w / 2, y: cy - h / 2, w, h, r: Math.min(radius, Math.min(w, h) / 2) }
}

/** The arena frame, recovered from the line slots on screen. */
export const arenaFrame = (root: ParentNode = document): Box | null => {
  const slots: { index: number; center: Pt }[] = []
  for (let i = 0; i < 5; i++) {
    const el = findAnchor(`line-${i}`, root)
    if (!el) continue
    const b = baseBox(el)
    slots.push({ index: i, center: { x: b.x + b.w / 2, y: b.y + b.h / 2 } })
  }
  const arena = root.querySelector<HTMLElement>('.legion-arena')
  return arenaFrameFromSlots(slots, arena && isSmallArena(arena.clientWidth, arena.clientHeight) ? SMALL_SLOT_POS : undefined)
}

/** Resolve any anchor name — real, child (`x#i`) or virtual (`@arena`, `@portal`) — to a box. */
export const anchorBox = (name: string, root: ParentNode = document): Box | null => {
  if (name === '@arena' || name === '@portal') {
    const frame = arenaFrame(root)
    if (!frame) {
      // No line on screen (battle / recap): the upper-left of the arena band, portrait layout.
      const vw = window.innerWidth
      const vh = window.innerHeight
      const p = name === '@portal' ? { x: vw * 0.74, y: vh * 0.3 } : { x: vw * 0.3, y: vh * 0.3 }
      return { x: p.x - 30, y: p.y - 30, w: 60, h: 60, r: 30 }
    }
    const p = name === '@portal' ? portalPoint(frame) : arenaPoint(frame)
    const s = Math.min(frame.w, frame.h) * 0.2
    return { x: p.x - s / 2, y: p.y - s / 2, w: s, h: s, r: s / 2 }
  }
  const el = findAnchor(name, root)
  return el ? baseBox(el) : null
}

// ─── Beckon marks ───────────────────────────────────────────────────────────

const marked = new Set<Element>()

/** Make exactly these elements beckon (and un-mark everything else). */
export const syncBeckons = (want: ReadonlyMap<Element, BeckonMode>): void => {
  for (const el of [...marked]) {
    if (!want.has(el) || !el.isConnected) {
      el.removeAttribute(BECKON_ATTR)
      marked.delete(el)
    }
  }
  for (const [el, mode] of want) {
    if (el.getAttribute(BECKON_ATTR) !== mode) el.setAttribute(BECKON_ATTR, mode)
    marked.add(el)
  }
}

export const clearBeckons = (): void => syncBeckons(new Map())
