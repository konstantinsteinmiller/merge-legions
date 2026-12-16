/**
 * `v-fit-text`: fit a short label (a unit name on a shop card) into its box, measured.
 *
 * The CSS font size stays the MAXIMUM. When the text overflows it steps down
 * until the text's real ink box fits (a Range rect, not the integer
 * `scrollWidth`, which hid sub-pixel overhangs). If one line would end up
 * smaller than `TWO_LINE_BELOW_PX`, it also tries two lines (hyphenated in the
 * page language, line-height 1) inside the parent's height, and keeps
 * whichever is bigger. Estimating from the letter count failed: the display
 * face's capitals (M, W) are wider than its average letter, so "Magma Moth"
 * overflowed a shop card and lost letters at both ends (owner 2026-12-16), and
 * German compounds ("Scheiterhaufenritter") never fit one line on a phone card.
 *
 * The element is a block (or a flex item with `min-width: 0`) whose width is
 * set by its parent, with `overflow: hidden`. Pass the text as the value so a
 * new name refits: `v-fit-text="name"`.
 */
import type { Directive } from 'vue'

/** Never below this: smaller is unreadable (the CSS ellipsis takes over). */
const MIN_PX = 6
/** One line smaller than this: try two lines. */
const TWO_LINE_BELOW_PX = 8.5
const TWO_LINE_CLASS = 'is-fit-2line'

const tracked = new Map<Element, HTMLElement>()

/** The element's LAYOUT width: what a transform (the shop cards deal in scaled) cannot change. */
const layoutWidth = (el: HTMLElement): number => parseFloat(getComputedStyle(el).width) || el.clientWidth

/** The text's ink width in layout pixels: its Range rect, un-scaled by any transform on the way up. */
const textWidth = (el: HTMLElement): number => {
  const r = document.createRange()
  r.selectNodeContents(el)
  const drawn = el.getBoundingClientRect().width
  const scale = drawn > 0 ? drawn / layoutWidth(el) : 1
  return r.getBoundingClientRect().width / (scale || 1)
}

/** Largest size ≤ `start` at which one line fits `box`. */
const fitOneLine = (el: HTMLElement, start: number, box: number): number => {
  let fs = start
  el.style.fontSize = `${fs}px`
  for (let i = 0; i < 6; i++) {
    const need = textWidth(el)
    if (need <= box - 0.5) break
    fs = Math.max(MIN_PX, fs * ((box - 0.5) / need) * 0.99)
    el.style.fontSize = `${fs}px`
    if (fs === MIN_PX) break
  }
  return fs
}

/** Largest size ≤ `start` at which two lines fit `box` × `height`, or 0. */
const fitTwoLines = (el: HTMLElement, start: number, height: number): number => {
  el.classList.add(TWO_LINE_CLASS)
  for (let fs = start; fs >= MIN_PX; fs -= 0.25) {
    el.style.fontSize = `${fs}px`
    const fitsHeight = el.scrollHeight <= Math.min(height, fs * 2.1) + 0.5
    if (fitsHeight && el.scrollWidth <= el.clientWidth) return fs
  }
  el.classList.remove(TWO_LINE_CLASS)
  return 0
}

const fit = (el: HTMLElement): void => {
  el.classList.remove(TWO_LINE_CLASS)
  el.style.fontSize = ''
  const parent = el.parentElement
  const box = layoutWidth(el)
  if (!parent || box <= 0) return
  const max = parseFloat(getComputedStyle(el).fontSize)
  if (!max || textWidth(el) <= box - 0.5) return
  const one = fitOneLine(el, max, box)
  if (one < TWO_LINE_BELOW_PX) {
    const ps = getComputedStyle(parent)
    const height = parent.clientHeight - parseFloat(ps.paddingTop) - parseFloat(ps.paddingBottom)
    const two = fitTwoLines(el, max, height)
    if (two > one) return
    el.classList.remove(TWO_LINE_CLASS)
  }
  el.style.fontSize = `${one}px`
}

// Watch the PARENT: the label's own width follows its font size, the parent's does not.
const ro = typeof ResizeObserver !== 'undefined'
  ? new ResizeObserver((entries) => {
      for (const e of entries) {
        const el = tracked.get(e.target)
        if (el) fit(el)
      }
    })
  : null

// The web font arrives after the first measure: refit everything once it is in.
if (typeof document !== 'undefined' && document.fonts?.ready) {
  void document.fonts.ready.then(() => tracked.forEach(fit))
}

export const vFitText: Directive<HTMLElement, unknown> = {
  mounted(el) {
    const parent = el.parentElement
    if (parent) {
      tracked.set(parent, el)
      ro?.observe(parent)
    }
    fit(el)
  },
  updated(el, binding) {
    if (binding.value !== binding.oldValue) fit(el)
  },
  beforeUnmount(el) {
    const parent = el.parentElement
    if (parent && tracked.get(parent) === el) {
      ro?.unobserve(parent)
      tracked.delete(parent)
    }
  }
}

const VOWELS = /[aeiouyäöüàáâãåæèéêëìíîïòóôõøùúûýÿąęıœаеёиоуыэюяієї]/i
const LETTER = /\p{L}/u
/** Clusters that are one sound and never split (German / Polish / English). */
const KEEP = new Set(['ch', 'ck', 'ph', 'th', 'sc', 'sz', 'cz', 'rz', 'dz'])
const SHY = '\u00AD'

/**
 * Soft hyphens (U+00AD, invisible unless the line breaks there) at rough
 * syllable joints of every long word: before a consonant that starts a
 * syllable (V|CV, VC|CV, VCC|CV). So a name `v-fit-text` puts on two lines breaks as
 * "Scheiterhaufen-/ritter" with a hyphen, not mid-syllable without one —
 * Chrome on Windows has no hyphenation dictionary for `hyphens: auto`.
 * Words under 10 letters and scripts without vowels in the list (CJK, Thai)
 * come back unchanged.
 */
export const softHyphenate = (text: string): string =>
  text.replace(/\p{L}{10,}/gu, (w) => {
    let out = w.slice(0, 3)
    for (let i = 3; i < w.length - 2; i++) {
      const prev = w[i - 1]!, cur = w[i]!, next = w[i + 1]!
      const consonant = (c: string) => LETTER.test(c) && !VOWELS.test(c)
      const opens = consonant(cur) && VOWELS.test(next) && !KEEP.has((prev + cur).toLowerCase())
      const before = w[i - 2]!, before2 = w[i - 3] ?? ''
      const joint = opens && (VOWELS.test(prev) ||
        (consonant(prev) && VOWELS.test(before)) ||
        (consonant(prev) && consonant(before) && VOWELS.test(before2)))
      out += (joint ? SHY : '') + cur
    }
    return out + w.slice(Math.max(3, w.length - 2))
  })
