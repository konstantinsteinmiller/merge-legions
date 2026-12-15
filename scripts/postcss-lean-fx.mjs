/**
 * PostCSS: lean graphics by default, glows only on devices that hold 50+ fps.
 *
 * Owner's call (2026-12-15): the Poki fit tests measured a median of 38 fps, so
 * every device starts WITHOUT the paint-heavy effects, and only a device whose
 * battles stay above 50 fps gets them back (`useQuality` sets `html.fx-rich`).
 *
 * Every declaration that costs a blur pass is rewritten into a gated pair:
 *
 *   filter: drop-shadow(0 0 6px gold) brightness(1.2)
 *     →  filter: var(--fx-rich-on, brightness(1.2)) var(--fx-lean-on, drop-shadow(0 0 6px gold) brightness(1.2))
 *
 * `--fx-lean-on` is an empty value on the lean tier and guaranteed-invalid on
 * the rich one, `--fx-rich-on` the other way round (the "space toggle"), so the
 * one declaration resolves to the lean or the rich value without touching its
 * selector — Vue's scoped selectors, `:deep()`, specificity and the cascade stay
 * exactly as written, and the same trick works inside `@keyframes` and in
 * inline styles (`LEAN_FX_ROOT_CSS` defines the two properties on :root).
 *
 *  • `filter` / `backdrop-filter`: the lean value drops every `blur()` and
 *    `drop-shadow()` and keeps the rest (`none` when nothing is left), so a
 *    grayscale lock or a brightness flash still reads.
 *  • `@keyframes` that animate `box-shadow` / `text-shadow` (a pulsing glow,
 *    a repaint on every frame): the lean tier holds the first keyframe's shadow
 *    still in every step, so the shadow is drawn once and never repainted.
 *    A shadow that only one step declares can't be frozen without its base
 *    value; it is left alone and reported.
 *  • Static `box-shadow` / `text-shadow` are left alone: they are rasterised
 *    once with their layer, not per frame.
 */

const GLOW_FN = /(^|[^a-z-])(blur|drop-shadow)\(/i
const FILTER_PROPS = new Set(['filter', '-webkit-filter', 'backdrop-filter', '-webkit-backdrop-filter'])
const SHADOW_PROPS = new Set(['box-shadow', 'text-shadow'])

/** Top-level function calls of a CSS value: [{ name, start, end }] (paren-aware). */
const topLevelCalls = (v) => {
  const out = []
  let depth = 0
  let nameStart = -1
  let callStart = -1
  let callName = ''
  for (let i = 0; i < v.length; i++) {
    const c = v[i]
    if (depth === 0 && /[a-zA-Z-]/.test(c)) {
      if (nameStart < 0) nameStart = i
      continue
    }
    if (c === '(') {
      if (depth === 0) {
        callStart = nameStart >= 0 ? nameStart : i
        callName = nameStart >= 0 ? v.slice(nameStart, i).toLowerCase() : ''
      }
      depth++
    } else if (c === ')') {
      depth--
      if (depth === 0) out.push({ name: callName, start: callStart, end: i + 1 })
    }
    if (depth === 0) nameStart = -1
  }
  return out
}

/** The value without its `blur()` / `drop-shadow()` calls; `none` if nothing is left. */
export const stripGlow = (value) => {
  let out = ''
  let at = 0
  for (const call of topLevelCalls(value)) {
    if (call.name !== 'blur' && call.name !== 'drop-shadow') continue
    out += value.slice(at, call.start)
    at = call.end
  }
  out = (out + value.slice(at)).replace(/\s+/g, ' ').trim()
  return out === '' ? 'none' : out
}

export const hasGlow = (value) => GLOW_FN.test(value)

/** The gated pair for one declaration value. */
export const gate = (lean, rich) => `var(--fx-rich-on, ${lean}) var(--fx-lean-on, ${rich})`

/** The two switches. Lean is the default; `html.fx-rich` flips them. */
export const LEAN_FX_ROOT_CSS = ':root{--fx-lean-on: ;}:root.fx-rich{--fx-rich-on: ;--fx-lean-on:initial}'

/**
 * @param {{ report?: (stats: object) => void }} [opts]
 */
export default function leanFx (opts = {}) {
  const stats = { filters: 0, keyframeShadows: 0, skippedShadows: [] }
  return {
    postcssPlugin: 'lean-fx',
    Once (root) {
      // Animated shadows: freeze them at their first keyframe on the lean tier.
      root.walkAtRules(/keyframes$/i, (kf) => {
        const byProp = new Map()
        kf.walkDecls((d) => {
          if (!SHADOW_PROPS.has(d.prop) || d.value.includes('--fx-')) return
          if (!byProp.has(d.prop)) byProp.set(d.prop, [])
          byProp.get(d.prop).push(d)
        })
        for (const [prop, decls] of byProp) {
          if (decls.length < 2) { stats.skippedShadows.push(`${kf.params} ${prop}`); continue }
          const lean = decls[0].value
          for (const d of decls) {
            if (d.value === lean) continue
            d.value = gate(lean, d.value)
            stats.keyframeShadows++
          }
        }
      })
      // Filters, everywhere (rules, keyframes): drop blur / drop-shadow on the lean tier.
      root.walkDecls((d) => {
        if (d.value.includes('--fx-') || !hasGlow(d.value)) return
        if (FILTER_PROPS.has(d.prop)) {
          d.value = gate(stripGlow(d.value), d.value)
          stats.filters++
        } else if (d.prop.startsWith('--')) {
          // A filter carried in a custom property (Tailwind's `--tw-drop-shadow`,
          // `--tw-backdrop-blur` …, composed as `filter: var(--tw-blur,) …`):
          // the lean value is what is left, or nothing at all.
          const lean = stripGlow(d.value)
          d.value = gate(lean === 'none' ? '' : lean, d.value)
          stats.filters++
        }
      })
    },
    OnceExit () {
      opts.report?.(stats)
    }
  }
}
leanFx.postcss = true
