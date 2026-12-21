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
import { publicAssetsUnder } from '@/use/usePublicManifest'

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
  'level-tag', 'rank-capsule', 'vs-emblem', 'rank-gem', 'rank-gem-ring', 'unitbar-frame-hero', 'unitbar-frame-foe',
  // kit 18 (reports/smash-b/kit18-finger.mjs): the painted coach hand, a 3-frame tap sprite sheet
  'tap-finger',
  // kit 20 (reports/smash-b/kit20-markers.mjs, #Event-Analysis): the lesson markers — a pointer
  // arrow and one corner bracket (turned for all four corners) in place of the drawn rings
  'marker-arrow', 'marker-corner',
  // kit 21 (reports/smash-b/kit21-rank.mjs): the rank-up row's plate and chevron (also the #17 evolution
  // strip and the twin badge's tag), the round form socket, and the #18 hero streak (used as a mask)
  'evo-plate', 'rankup-chevron', 'form-socket', 'hero-streak',
  // kit 22 (reports/smash-b/kit22-board.mjs): a wide list row painted alone (1200 px) for the leaderboard's
  // hundred rows — the kit `row` (556 px) read SOFT stretched across a phone at 3x
  'board-row',
  // kit 23 (reports/smash-b/kit23-wraith.mjs): the shop's unknown-rival stand-in, a 3-frame hooded smoke wraith sheet
  'rival-wraith'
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
  // (kit 18's `tap-finger`, the prologue's coach hand, is NOT here: it leads the
  // late kit below, fetched for every player the moment the loading screen is gone.)
]

/** Decoded late-kit images, held so the decode is not thrown away before first use. */
const lateKitImages: HTMLImageElement[] = []
const preloadHigh = (src: string): Promise<void> => {
  const img = new Image()
  ;(img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'high'
  img.src = src
  lateKitImages.push(img)
  return img.decode().catch(() => undefined)
}

/**
 * The painted art drawn straight from `public/` (by path, outside the ArtKey
 * slots that `releaseArtProbe` warms): the kit, its icons, family medals, shop
 * card backs and bases, relics, rival portraits, arena grounds, battle FX and
 * the meta / HUD icons. All of it waits for the element that wears it (a CSS
 * background, an `<img>`, a canvas draw), so without this it popped in on first
 * use: popups, the result screen, the first fight's effects (measured
 * 2026-12-17 with the bot playing a production build).
 */
const LATE_ART_DIRS = [
  'images/legion/ui/', 'images/legion/fx/', 'images/legion/rivals/', 'images/legion/meta/', 'images/icons/'
] as const

/**
 * Everything painted that the first screen does not wear, fetched at high
 * priority the moment the loading screen is gone, in the same moment as the late
 * UI chunks (`useLateUi`): the coach hand first, then the rest of the kit, then
 * every file under `LATE_ART_DIRS`. Idempotent.
 */
let lateKitStarted = false
export const preloadLateKit = (): void => {
  if (lateKitStarted || typeof Image === 'undefined') return
  lateKitStarted = true
  const first = new Set<string>()
  for (const part of FIRST_SCREEN_KIT) { const src = runeKitSrc(part); if (src) first.add(src) }
  const queue: string[] = []
  const add = (src: string | null): void => { if (src && !first.has(src) && !queue.includes(src)) queue.push(src) }
  add(runeKitSrc('tap-finger'))
  add(runeKitSrc('marker-corner'))
  add(runeKitSrc('marker-arrow'))
  // the merge demo and the prologue's first discovery (#17 strip) come within seconds
  add(runeKitSrc('rankup-chevron'))
  add(runeKitSrc('evo-plate'))
  add(runeKitSrc('form-socket'))
  for (const part of RUNE_KIT_PARTS) add(runeKitSrc(part))
  for (const dir of LATE_ART_DIRS) {
    for (const path of publicAssetsUnder(dir)) {
      if (/\.(webp|png|jpe?g)$/i.test(path)) { const src = shippedSrc(path); add(src && absolute(src)) }
    }
  }
  for (const src of queue) void preloadHigh(src)
}

/**
 * The prologue's first screen as the splash waits for it (owner, 2026-12-18: "lift the splash
 * once the prologue's first screen is loaded"): only what the first tap needs — the arena frame,
 * the unit pad and its rank gems, the free card with its buy plate, and the merge hint. Measured
 * on Slow 4G (Poki playtest build, phone): the scene was interactive ~6 s before the splash went,
 * waiting for the HUD, the bench and the fight-only kit. Those now load right behind the splash
 * (`preloadFirstScreenKit` still fetches every part; only the gate skips them).
 */
export const PROLOGUE_GATE_KIT: readonly RuneKitPart[] = [
  'panel-frame', 'pad-front', 'pad-back', 'ring', 'rank-gem', 'rank-gem-ring', 'rank-capsule',
  'card', 'nameplate', 'btn-buy', 'panel', 'plus', 'arrow',
  // idea 2 (0.6.1): the prologue's free card stands in the arena wearing the kit ribbon
  'ribbon'
]

const decodePart = (part: RuneKitPart): Promise<void> => {
  const src = runeKitSrc(part)
  if (!src) return Promise.resolve()
  const img = new Image()
  img.src = src
  return img.decode().catch(() => undefined)
}

/** Fetch + decode the first-screen kit; settles when all are done or failed (with `gate`: when
 *  those parts are, while the rest keeps loading). */
export const preloadFirstScreenKit = (gate?: readonly RuneKitPart[]): Promise<void> => {
  if (typeof Image === 'undefined') return Promise.resolve()
  const all = new Map(FIRST_SCREEN_KIT.map((part) => [part, decodePart(part)] as const))
  const waitFor = gate ?? FIRST_SCREEN_KIT
  return Promise.all(waitFor.map((part) => all.get(part) ?? decodePart(part))).then(() => undefined)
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
