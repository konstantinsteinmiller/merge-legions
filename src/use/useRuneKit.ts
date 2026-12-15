/**
 * The "Rune Forge" UI kit (roadmap #1, Phase B): painted frames, plates and
 * buttons in `public/images/legion/ui/`, handed to the CSS as custom
 * properties on the scene root (`--rk-panel: url(…)`, …).
 *
 * The URLs are made ABSOLUTE here: an unregistered custom property's relative
 * url() resolves against the stylesheet that USES it (Vite's /assets/…), so a
 * `--base=./` portal build would lose the whole painted kit. A part this build
 * does not ship is simply left out, and the component's CSS fallback (plain
 * slate + bronze gradients) draws instead.
 */
import { shippedSrc } from '@/use/useArtOverrides'

export const RUNE_KIT_PARTS = [
  'panel', 'hud-plate', 'socket', 'ring', 'card', 'nameplate',
  'btn-primary', 'btn-primary-off', 'btn-secondary', 'btn-round',
  // The second sheet (`reports/smash-b/kit2.mjs`): small parts and glyphs.
  'chip', 'card-slot', 'pip-off', 'pip-on', 'row-front', 'row-back', 'reroll', 'plus', 'arrow',
  // The full skin (`reports/smash-b/kit3.mjs`, new-ui-skin-todo.md): windows,
  // tabs, rows, bars and badges for every menu and F-component.
  'modal', 'title-plaque', 'btn-close', 'tab', 'tab-on', 'row', 'bar-well', 'knob', 'dropdown',
  'badge-dot', 'ribbon', 'reward-tile', 'seal', 'bar-fill',
  // kit sheet 11 (kit4.mjs): battle HP bars, commander portrait frames, rank plate. hp-fill was
  // recut 2026-12-16 to the red liquid alone (no bronze rim, no rounded caps): every bar stretches it
  // over its groove and cuts it flat at the health line (the painted whole bar: reports/smash-b/hp-fill.orig.webp)
  'hpbar-frame', 'unitbar-frame', 'hp-fill', 'frame-boss', 'frame-hero', 'rank-plate',
  // sheet 13: the in-battle FIGHT pill (and its boss-round iron), the HUD chip with a socket
  'fight-pill', 'fight-pill-boss', 'hud-chip',
  // roadmap #7 (reports/smash-b/kit5.mjs): the line's front / back ground pads
  'pad-front', 'pad-back',
  // kit sheet 8 (kit8.mjs): the painted rune circle a drop-target pad lights up with
  'pad-circle-front', 'pad-circle-back',
  // panel.webp with its slate face cut out (2026-12-14): the arena frame, sliced
  // deep enough to keep the bevel beside each corner gem
  'panel-frame',
  // 2026-12-15: the shop card's BUY button — btn-primary with its amber gem
  // recut to emerald and its middle widened to the pill's 2.6 : 1 offline (no
  // CSS stretch, no border-image: the Poki recorder's snapshot drops that)
  'btn-buy', 'btn-buy-off',
  // 2026-12-15: the merge board's slot, the owner's pick of five pitches
  // (reports/rune-slots/slots.mjs → "Gem Cradle"); `socket` stays for the
  // relic strip, Armory and Codex
  'bench-slot'
] as const
export type RuneKitPart = typeof RUNE_KIT_PARTS[number]

/**
 * #hot-1 — the kit parts the first shop screen paints (measured: the 15 the
 * browser fetches on a fresh boot). Preloaded the moment the scene's code has
 * arrived so the scene can wait for them and appear dressed, not pop in.
 */
export const FIRST_SCREEN_KIT: readonly RuneKitPart[] = [
  'panel', 'hud-plate', 'hud-chip', 'socket', 'bench-slot', 'ring', 'card', 'nameplate', 'chip',
  'btn-primary-off', 'btn-buy', 'btn-buy-off', 'btn-round', 'pip-off', 'plus', 'arrow', 'pad-front', 'pad-back', 'panel-frame'
]

/** Fetch + decode the first-screen kit; settles when all are done or failed. */
export const preloadFirstScreenKit = (): Promise<void> => {
  if (typeof Image === 'undefined') return Promise.resolve()
  return Promise.all(FIRST_SCREEN_KIT.map((part) => {
    const src = runeKitSrc(part)
    if (!src) return Promise.resolve()
    const img = new Image()
    img.src = src
    return img.decode().catch(() => undefined)
  })).then(() => undefined)
}

const absolute = (src: string): string => {
  try {
    return new URL(src, document.baseURI).href
  } catch {
    return src
  }
}

/** URL of one painted kit part, or null when this build does not ship it. */
export const runeKitSrc = (part: RuneKitPart): string | null => {
  const src = shippedSrc(`images/legion/ui/${part}.webp`)
  return src ? absolute(src) : null
}

/** `--rk-<part>: url("…")` for every shipped part — spread onto a root style. */
export const runeKitVars = (): Record<string, string> => {
  const vars: Record<string, string> = {}
  for (const p of RUNE_KIT_PARTS) {
    const src = runeKitSrc(p)
    if (!src) continue
    vars[`--rk-${p}`] = `url("${src}")`
    // `background: var(--rk-chip-clear, <css look>)`: the CSS drawing steps
    // aside once the part's art ships (`none` is valid for background and
    // box-shadow alike).
    vars[`--rk-${p}-clear`] = 'none'
  }
  // Switches for CSS-drawn buttons that wear the slab: with the art, their
  // own face gradient and 3D base step aside (the slab's points are clear).
  if (vars['--rk-btn-primary']) {
    vars['--rk-btn-face-bg'] = 'none'
    vars['--rk-btn-base'] = 'none'
  }
  return vars
}

/** Painted kit icons (`public/images/legion/ui/icons/`, sheets 4–7) that
 *  have no earlier painting to replace. */
export const runeIconSrc = (name: string): string | null => {
  const src = shippedSrc(`images/legion/ui/icons/${name}.webp`)
  return src ? absolute(src) : null
}

/**
 * Put the kit's variables on `:root`, once at boot: every menu is teleported
 * to `<body>`, outside the scene root, and must still find the painted parts.
 */
export const installRuneKit = (): void => {
  if (typeof document === 'undefined') return
  const root = document.documentElement.style
  for (const [k, v] of Object.entries(runeKitVars())) root.setProperty(k, v)
}

/** Rival portraits (`public/images/legion/rivals/`), picked by name. */
export const RIVAL_PORTRAITS = ['orc', 'goblin', 'dryad', 'troll', 'centaur', 'warlock'] as const
export type RivalPortrait = typeof RIVAL_PORTRAITS[number]

/** A stable portrait for a commander name (a real ghost's name too). */
export const rivalPortraitFor = (name: string): RivalPortrait => {
  let h = 2166136261
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619)
  // The hooded warlock is kept for the unknown rival (a ghost not yet met).
  return RIVAL_PORTRAITS[(h >>> 0) % (RIVAL_PORTRAITS.length - 1)]!
}

export const rivalPortraitSrc = (p: RivalPortrait): string | null => {
  const src = shippedSrc(`images/legion/rivals/${p}.webp`)
  return src ? absolute(src) : null
}
