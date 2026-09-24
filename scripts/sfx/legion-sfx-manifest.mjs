/**
 * ─── The Merge Legions SFX set: every file, its category, its loudness target ─
 *
 * One table read by the renderer (`render-legion-sfx.mjs`, which masters to it)
 * and the QA (`sfx-qa.mjs`, which fails on anything off it). The synthesis lives
 * in `legion-sfx.html`; `render-legion-sfx.mjs` refuses to run if a name here has
 * no recipe there.
 *
 * Loudness is the `event` reading of `loudness.mjs` — BS.1770 short-term
 * loudness over a window fitted to the sound's body (200 ms … 3 s). Targets per
 * category (the sound-pass brief):
 *
 *   ui        −20 LUFS   taps, buys, places, confirms — the hands-on layer
 *   combat    −18 LUFS   hits, impacts, casts, deaths — the fight's texture
 *   stinger   −16 LUFS   merges, rewards, fanfares, theatre — the moments
 *
 * The call-site gain then sets each sound's place in the mix; `sfx-qa.mjs`
 * checks the result (a merge or a fanfare never under the combat hits).
 *
 * KEPT files — rendered by their own scripts, mastered to max-momentary targets
 * that the arena's gains were set against — are listed with `kept` and checked
 * against those numbers instead.
 */

export const TARGETS = { ui: -20, combat: -18, stinger: -16 }
/** ± LU a mastered file may sit from its target. */
export const TOLERANCE = 1.0
export const TRUE_PEAK_CEILING = -1.0

const ELEMENTS = ['fire', 'ice', 'stone', 'wind', 'water', 'cosmic', 'shadow', 'nature']
const variants = (prefix, n, cat) => Array.from({ length: n }, (_, i) => [`${prefix}-${i + 1}`, cat])

/** name → category, in the order the renderer walks them. */
export const SET = Object.fromEntries([
  // ── UI: the shop and the menus ──
  ['ui-tap', 'ui'],
  ['ui-deny', 'ui'],
  ['ui-buy', 'ui'],
  ['ui-sell', 'ui'],
  ['ui-reroll', 'ui'],
  ['freeze', 'ui'],
  ['unit-move', 'ui'],
  ['unit-spawn', 'ui'],
  ['deploy-land', 'ui'],
  ['modal-open', 'ui'],
  ['reward-continue', 'ui'],
  ['combo-tick', 'ui'],
  ['card-flip', 'ui'],
  ['coin-pickup', 'ui'],
  ['fight-press', 'ui'],
  ['feature-reveal', 'ui'],
  // ── Moments: merges, rewards, progress ──
  ['merge-pop', 'stinger'],
  ['trait-ignite', 'stinger'],
  ['relic-buy', 'stinger'],
  ['chest-open', 'stinger'],
  ['win-pip', 'stinger'],
  ['crown-fanfare', 'stinger'],
  ['heart-crack', 'stinger'],
  ['heart-heal', 'stinger'],
  ['league-up', 'stinger'],
  ['garrison-report', 'stinger'],
  ['happy', 'stinger'],
  ['celebration-1', 'stinger'],
  ['run-end', 'stinger'],
  // ── Theatre: the battle's frame ──
  ['portal-open', 'stinger'],
  ['vs-whoosh', 'stinger'],
  ['boss-incoming', 'stinger'],
  ['fight-horn', 'stinger'],
  ['victory', 'stinger'],
  ['defeat', 'stinger'],
  ['draw', 'stinger'],
  ['recap-win', 'stinger'],
  ['recap-loss', 'stinger'],
  ['recap-draw', 'stinger'],
  ['boss-death', 'stinger'],
  ['sudden-death', 'stinger'],
  ['slowmo', 'stinger'],
  ['ult-ready', 'stinger'],
  // ── Combat ──
  ...ELEMENTS.flatMap((e) => variants(`hit-${e}`, 3, 'combat')),
  ...variants('clash', 5, 'combat'),
  ...variants('unit-shot', 3, 'combat'),
  ['crit', 'combat'],
  ['stun', 'combat'],
  ['shield-up', 'combat'],
  ['heal-tick', 'combat'],
  ['heal-wave', 'combat'],
  ['chain-zap', 'combat'],
  ['frost-nova', 'combat'],
  ['black-hole', 'combat'],
  ['explosion-1', 'combat'],
  ['stone-cut', 'combat'],
  ['meteor-impact', 'combat'],
  ['ult-cast', 'combat'],
  ['enemy-death', 'combat'],
  ['fighter-death', 'combat'],
  ['enrage-roar', 'combat'],
  ['boss-charge', 'combat'],
  ['slime-birth', 'combat'],
  ['rally-revive', 'combat']
])

/** Files kept from earlier passes: their own renderers, their own targets (max momentary). */
export const KEPT = {
  // `softStart`: the file opens on a deliberate swell whose peak is pinned to a
  // visual — trimming its quiet head would move that beat. The QA reports the
  // lead but does not fail it.
  'new-tier-reveal': { momentary: -15.5, by: 'render-new-tier-reveal.mjs', softStart: 'riser into the 0.35 s bloom (REVEAL_BLOOM_MS)' },
  'skill-warcry': { momentary: -16.5, by: 'render-arena-skills.mjs' },
  'skill-legion-call': { momentary: -17, by: 'render-arena-skills.mjs', softStart: 'portal tear swelling into the 0.34 s first bell (the arena portals)' },
  'skill-mark': { momentary: -18.5, by: 'render-arena-skills.mjs' },
  'skill-execute': { momentary: -18, by: 'render-arena-skills.mjs', softStart: 'blade swing swelling into the 0.11 s hit' },
  'skill-soul-pact': { momentary: -16.5, by: 'render-arena-skills.mjs' }
}

/** The target a file is judged by: { metric, value }. */
export const targetFor = (name) => {
  if (KEPT[name]) return { metric: 'momentary', value: KEPT[name].momentary }
  const cat = SET[name]
  return cat ? { metric: 'event', value: TARGETS[cat] } : null
}
