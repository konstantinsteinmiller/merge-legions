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
  'bench-slot',
  // ui-todo.md (roadmap #15, 2026-12-16): bar-fill's amber liquid without its own bronze rim (UI-10),
  // and kit 17 (reports/smash-b/kit17.mjs): inset panel, tip plate + pointer, sell panel, unit HP frames,
  // gain / loss pills, level tag, rank capsule and the VS emblem
  'bar-liquid', 'inset-panel', 'tip-plate', 'tip-arrow', 'sell-panel', 'pill-gain', 'pill-loss',
  'level-tag', 'rank-capsule', 'vs-emblem', 'rank-gem', 'rank-gem-ring', 'unitbar-frame-hero', 'unitbar-frame-foe'
] as const
export type RuneKitPart = typeof RUNE_KIT_PARTS[number]

/**
 * #hot-1 — the kit parts the first shop screen paints (measured: the 15 the
 * browser fetches on a fresh boot). Preloaded the moment the scene's code has
 * arrived so the scene can wait for them and appear dressed, not pop in.
 */
export const FIRST_SCREEN_KIT: readonly RuneKitPart[] = [
  'panel', 'hud-plate', 'hud-chip', 'socket', 'bench-slot', 'ring', 'card', 'nameplate', 'chip',
  'btn-primary-off', 'btn-buy', 'btn-buy-off', 'btn-round', 'pip-off', 'plus', 'arrow', 'pad-front', 'pad-back', 'panel-frame',
  // kit 17: on every unit (rank gems + capsule), in the first fight (VS emblem,
  // unit HP frames) and the first recap (pills): small files, no pop-in
  'rank-gem', 'rank-gem-ring', 'rank-capsule', 'vs-emblem', 'unitbar-frame-hero', 'unitbar-frame-foe', 'pill-gain', 'pill-loss'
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
  // The painted amber liquid as a whole `background` (rk-bar-fill): a stretched
  // layer, so a var() can carry it with the drawn gradient as its fallback.
  // A drawn rim that sits in a box-shadow LIST beside a depth shadow: `none`
  // would void the whole list, so the painted plate swaps in an empty shadow.
  if (vars['--rk-hud-plate']) vars['--rk-plate-rim'] = '0 0 0 transparent'
  // kit 17 inset panel (rk-panel): the rim takes 0.4em of layout, no ink line
  if (vars['--rk-inset-panel']) {
    vars['--rk-inset-panel-border'] = '0.4em'
    vars['--rk-inset-panel-ink'] = 'transparent'
    vars['--rk-panel-rim'] = '0 0 0 transparent'
  }
  // kit 17 tip pointer (rk-tip-arrow): the painted wedge instead of the 45° gem
  if (vars['--rk-tip-arrow']) {
    Object.assign(vars, {
      '--rk-tip-arrow-bg': `${vars['--rk-tip-arrow']} center / 100% 100% no-repeat`,
      '--rk-tip-arrow-border': '0 none',
      '--rk-tip-arrow-rot': '0deg',
      '--rk-tip-arrow-w': '18px',
      '--rk-tip-arrow-h': '14px',
      '--rk-tip-arrow-drop': '11px',
      '--rk-tip-arrow-flip': '-1'
    })
  }
  if (vars['--rk-sell-panel']) {
    vars['--rk-sell-panel-ring-inset'] = 'clamp(16px, 5cqh, 24px)'
    vars['--rk-sell-panel-glow'] = 'radial-gradient(ellipse at 50% 60%, rgba(255, 200, 70, 0.3), transparent 70%)'
  }
  if (vars['--rk-bar-liquid']) vars['--rk-bar-liquid-bg'] = `${vars['--rk-bar-liquid']} center / 100% 100% no-repeat`
  // Rank gems (ui-todo UI-03): the HUD pip's own art split in two — a grey gem the
  // family colour tints (a `color` layer between), and its bronze setting on top.
  // Both drawn upright and the size of the old 45°-turned square's diagonal.
  if (vars['--rk-rank-gem'] && vars['--rk-rank-gem-ring']) {
    const gem = `${vars['--rk-rank-gem']} center / 100% 100% no-repeat`
    const ring = `${vars['--rk-rank-gem-ring']} center / 100% 100% no-repeat`
    Object.assign(vars, {
      '--rk-rank-gem-img': gem,
      '--rk-rank-gem-top': ring,
      '--rk-rank-gem-mask': `${ring}, ${gem}`,
      '--rk-rank-gem-rot': '0deg',
      '--rk-rank-gem-w': '1.42',
      '--rk-rank-gem-h': '1.42',
      '--rk-rank-gem-radius': '0'
    })
  }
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
