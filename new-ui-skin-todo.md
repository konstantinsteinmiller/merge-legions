# New UI skin — painted art to-do (Rune Forge)

The whole interface moves to ONE look: the picked **Rune Forge** kit (deep
blue-slate stone, polished bronze frames, inlaid cyan rune lines, faceted blue
gems, the amber gem for the main action). The code side is a token + mixin
layer (`src/assets/css/rune-tokens.sass`, `src/assets/css/_rune-kit.sass`,
the same shape as Trials of Faith's) that every F-component and every menu is
built on. **Every painted part is optional**: a missing file falls back to the
kit's CSS drawing of the same thing, so the game ships at any point of this
list.

How to continue when the Gemini quota is back:

```sh
node scripts/art/art-concepts.mjs reports/smash-b/kit3.mjs          # paints every sheet not yet on disk
node scripts/art/art-concepts.mjs reports/smash-b/kit3.mjs --only rune-icons-menu --force   # re-roll one
node scripts/art/cut-magenta.mjs reports/smash-b/kit3.mjs --dry     # check the element count + order
node scripts/art/cut-magenta.mjs reports/smash-b/kit3.mjs           # cut into public/ (old files archived)
```

Each return MUST be looked at before cutting: Gemini sometimes lays out more
cells than asked and repeats elements, or paints one element in two pieces.
Fix it at the cut, not by hand — `cut.count` counts what was painted, `null`
targets skip repeats, `cut.dilate` joins a two-piece element (see `kit2.mjs`).
Then tick the row here.

Status: `[x]` painted + cut (wired where a use exists) · `[~]` painted, not cut/wired yet · `[ ]` not painted.

**State on 2026-12-12:** all eight sheets of `kit3.mjs` are painted. Sheets
3–8 and 10 are cut and in the game; sheet 9 (family medallions) is parked —
see its note. Icons that already shipped were cut over their OLD paths (the
old files are archived in `art-sheets/painted/replaced/`), so every use
switched at once.

Cut notes (all recorded in `kit3.mjs` → `AS_PAINTED`, so a re-cut repeats
them): the painter captioned the modal parts (`cut.dropText` erases letters),
repeated parts (`null` targets), and painted some icons in pieces
(`cut.joinRects` joins a region). After any re-cut of `rune-kit-modal` run
`node scripts/art/flatten-crest.mjs`: the window frame's top-centre crest is
replaced by a flat edge for the 9-slice (the crest stays in
`modal-crest.webp`).

## Already done (sheets 1–2)

| sheet | part | file (`public/…`) | used by |
|---|---|---|---|
| kit.mjs `rune-kit-frames` | [x] panel frame | `images/legion/ui/panel.webp` | arena frame, desktop console, recap card |
| | [x] HUD plate | `images/legion/ui/hud-plate.webp` | HUD lives/wins, gold, merge plate |
| | [x] bench socket | `images/legion/ui/socket.webp` | bench slots |
| | [x] portrait ring | `images/legion/ui/ring.webp` | rival banner |
| | [x] card frame | `images/legion/ui/card.webp` | shop unit cards |
| | [x] nameplate | `images/legion/ui/nameplate.webp` | rival banner |
| kit.mjs `rune-kit-buttons` | [x] primary (amber gem) | `images/legion/ui/btn-primary.webp` | FIGHT, Continue, FButton primary |
| | [x] primary off | `images/legion/ui/btn-primary-off.webp` | FIGHT disabled, FButton disabled |
| | [x] secondary (blue gem) | `images/legion/ui/btn-secondary.webp` | reroll, FButton secondary |
| | [x] round | `images/legion/ui/btn-round.webp` | HUD gear, icon buttons |
| kit2.mjs `rune-kit-parts` | [x] chip plate | `images/legion/ui/chip.webp` | price chips, row tags, recap pills, badges |
| | [x] empty card slot | `images/legion/ui/card-slot.webp` | sold shop cards |
| | [x] win pip off / on | `images/legion/ui/pip-off.webp`, `pip-on.webp` | HUD win pips |
| | [x] row icons | `images/legion/ui/row-front.webp`, `row-back.webp` | row tags |
| | [x] reroll rune | `images/legion/ui/reroll.webp` | reroll, ad reroll |
| | [x] plus / arrow | `images/legion/ui/plus.webp`, `arrow.webp` | merge plate |

## Sheet 3 — `rune-kit-modal` (frames and controls)

| | part | file | used by |
|---|---|---|---|
| [x] | modal frame (ornate panel, crest notch top centre) | `images/legion/ui/modal.webp` | FModal (every menu) |
| [x] | title plaque (wide, gem ends) | `images/legion/ui/title-plaque.webp` | FModal title, RunEnd, Garrison headers |
| [x] | close button (round slate gem, bronze cross) | `images/legion/ui/btn-close.webp` | FModal close |
| [x] | tab (idle) | `images/legion/ui/tab.webp` | FTabs, Codex / Achievements tabs |
| [x] | tab (active, lit) | `images/legion/ui/tab-on.webp` | FTabs active |
| [x] | list row tile | `images/legion/ui/row.webp` | achievement rows, codex rows, options rows, armory rows |
| [x] | bar well (long sunken track, bronze caps) | `images/legion/ui/bar-well.webp` | FSlider, battle pass / achievement progress, loader |
| [x] | slider knob (bronze, cyan gem) | `images/legion/ui/knob.webp` | FSlider |
| [x] | dropdown plate (chevron right end) | `images/legion/ui/dropdown.webp` | FSelect (language) |

## Sheet 4 — `rune-kit-badges` (badges and reward tiles)

| | part | file | used by |
|---|---|---|---|
| [x] | notification badge (ember gem in bronze ring) | `images/legion/ui/badge-dot.webp` | meta button counts, tab dots |
| [x] | ribbon tag (forked, empty) | `images/legion/ui/ribbon.webp` | "new" / "free" tags, reveal pop |
| [x] | padlock | `images/legion/icons/padlock.webp` | locked rows, locked reward tiles, armory |
| [x] | check mark | `images/legion/ui/icons/check.webp` | claimed rewards, done achievements, option toggles |
| [x] | star (full) | `images/legion/icons/star.webp` | achievement tiers, MVP star |
| [x] | star (empty socket) | `images/legion/ui/icons/star-off.webp` | achievement tiers not reached |
| [x] | reward tile (square, gem corners) | `images/legion/ui/reward-tile.webp` | daily rewards days, battle pass cells, run-end rewards |
| [x] | seal (gold wax seal with a rune) | `images/legion/ui/seal.webp` | claimed stamp |
| [x] | progress fill (amber gem bar) | `images/legion/ui/bar-fill.webp` | progress bars inside the bar well |

## Sheet 5 — `rune-icons-menu` (menu icons, one hand)

| | part | file | used by |
|---|---|---|---|
| [x] | gear | `images/icons/settings-icon_128x128.webp` | HUD options button |
| [x] | trophy | `images/icons/trophy_128x128.webp` | achievements |
| [x] | codex tome | `images/legion/meta/codex.webp` | codex button, codex modal |
| [x] | gift box | `images/legion/meta/daily-rewards.webp` | daily rewards |
| [x] | war banner | `images/legion/meta/battle-pass.webp` | battle pass |
| [x] | anvil + hammer | `images/legion/ui/icons/armory.webp` | armory |
| [x] | keep tower | `images/legion/meta/garrison.webp` | garrison report |
| [x] | laurel podium | `images/legion/meta/leaderboard.webp` | leaderboard / rank |
| [x] | relic orb | `images/legion/meta/relics.webp` | relic strip / relic tab |

## Sheet 6 — `rune-icons-game` (stat icons, one hand)

| | part | file | used by |
|---|---|---|---|
| [x] | heart | `images/legion/icons/heart.webp` | HUD lives, recap, run end |
| [x] | heart broken | `images/legion/icons/heart-broken.webp` | life lost |
| [x] | sword | `images/legion/icons/sword.webp` | attack, MVP damage |
| [x] | shield | `images/legion/icons/shield.webp` | health / defence |
| [x] | skull | `images/legion/icons/skull.webp` | boss rounds |
| [x] | crown | `images/legion/icons/crown.webp` | wins, victory |
| [x] | crossed swords | `images/legion/icons/crossed-swords.webp` | FIGHT, draw |
| [x] | coin | `images/props/coin_128x128.webp` | IconCoin (gold everywhere) |
| [x] | war chest | `images/icons/chest_128x128.webp` | IconWarChest (meta currency) |

## Sheet 7 — `rune-icons-misc`

| | part | file | used by |
|---|---|---|---|
| [x] | war horn | `images/icons/sound-icon_128x128.webp` | FMuteButton on |
| [x] | war horn muted | `images/legion/ui/icons/horn-off.webp` | FMuteButton off |
| [x] | film reel | `images/legion/ui/icons/film.webp` | IconMovie (every rewarded button) |
| [x] | lightning | `images/legion/ui/icons/speed.webp` | 2× speed toggle |
| [x] | heal potion | `images/legion/icons/heal.webp` | heal numbers, second chance |
| [x] | cracked shield | `images/legion/icons/shield-cracked.webp` | defeat |
| [x] | torn banner | `images/legion/icons/banner-broken.webp` | run lost |
| [x] | hourglass | `images/legion/ui/icons/hourglass.webp` | timers (daily reset, offers) |
| [x] | scroll | `images/legion/ui/icons/scroll.webp` | missions / info tips |

## Sheet 8 — `rune-leagues` (league emblems)

| | part | file | used by |
|---|---|---|---|
| [x] | bronze … singularity (8) | `images/legion/leagues/<tier>.webp` | LeagueBadge, LeagueEmblem, run end |

## Sheet 9 — `rune-families` (family glyph medallions)

**Status 2026-12-13: done (re-roll) — see the follow-ups list.**

| | part | file | used by |
|---|---|---|---|
| [x] | ember, frost, stone, sky, void, curio, tide, wild | `images/legion/ui/families/<id>.webp` | FamilyGlyph (cards, trait chips, codex) |

**Re-roll needed.** The first return (`art-sheets/painted/kit/rune-families.jpg`)
put an "F" mark on every clasp — it reads as a letter — and the clasps touch
so the cutter finds 5 parts, not 8. The prompt now asks for a plain ring
(no clasps, no marks). Re-roll with `--only rune-families --force`, then
decide the use: the trait chips already draw a bronze-ringed disc, so the
medallion either REPLACES that disc (TraitChips `.trait-chip__disc`) or the
family glyph keeps its flat painting — never a medallion inside a disc.

## Sheet 10 — `rune-relics` (relic icons, shop / strip only — battle VFX keep theirs)

| | part | file | used by |
|---|---|---|---|
| [x] | meteor, heal, revive guard, shield crest, warcry, legion call, executioner's mark, soul pact | `images/legion/ui/relics/<id>.webp` | RelicIcon (shop cards, relic strip, codex) |

## Sheet 11 — `rune-kit-bars` (battle HP bars, commander frames) · `reports/smash-b/kit4.mjs`

| | part | file | used by |
|---|---|---|---|
| [x] | army HP bar frame (bronze, gem end caps, empty groove) | `images/legion/ui/hpbar-frame.webp` | BattleView `.bv-bar` (border-image 25 % 10 %) |
| [x] | unit HP bar frame (slim capsule) | `images/legion/ui/unitbar-frame.webp` | ArenaUnit `.au-hp` (22 % 7 %) |
| [x] | red gem HP fill | `images/legion/ui/hp-fill.webp` | BattleView `.bv-bar-fill` (both armies) |
| [x] | boss portrait frame (spiked iron, horned skull) | `images/legion/ui/frame-boss.webp` | BattleView `.bv-face--boss` (enemy army, skull icon inside) |
| [x] | hero portrait frame (bronze, laurel) | `images/legion/ui/frame-hero.webp` | BattleView `.bv-face--hero` (player army, shield icon inside) |
| [x] | leaderboard plate (bronze, laurel) | `images/legion/ui/rank-plate.webp` | spare: the HUD rank chip reuses the `chip` plate + painted trophy so it matches the gold badge beside it |

The 25 / 50 / 75 % markers are drawn in CSS over the fill (they must sit at
exact fractions of any bar width, which a painted groove cannot). The sheet
also returned a second boss frame (rune-lit) and a second hero frame (big
laurel); they are skipped in the cut (`null` targets), so a re-cut can pick
them instead.

## Sheet 12 — `rune-icons-helpers` (helper glyphs, one hand) · `reports/smash-b/kit4.mjs`

| | part | file | used by |
|---|---|---|---|
| [x] | play | `images/legion/ui/icons/play.webp` | RecapCard "Weiter", RunEnd "next" |
| [x] | fast-forward, pause, back, next, swap, freeze, sell, eye | `images/legion/ui/icons/<name>.webp` | painted; free for the speed toggle, shop freeze / sell, codex paging, tips |

## Open painting follow-ups (when the quota allows)

- [x] Sheet 9 families: re-rolled 2026-12-13 with a plain-ring prompt (clean, no letters), cut to `images/legion/ui/families/<id>`, wired into the trait chips (the medallion replaces the drawn disc + glyph).
- [x] Sheet 13 `rune-kit-fight` (`reports/smash-b/kit4.mjs`), painted 2026-12-13: in-battle FIGHT pill (`fight-pill`, the blades stand in its sockets), boss-round iron pill (`fight-pill-boss`), HUD chip with a left socket (`hud-chip`: rank, league and gold chips, one height with the round buttons). The return drew white grid lines between cells: cut with `cut.clearRects`.
- [x] Sheet 14 `rune-kit-pads` (`reports/smash-b/kit5.mjs`), painted 2026-12-13 (roadmap #7): carved slate line pads with a bronze rim, amber rune circle for the front row (`pad-front`), cyan for the back row (`pad-back`), under every line slot in `LineView`. The two "active" pads came back with translucent light beams and are not cut (the code's beam carries the glow).
- [x] Boss portrait in the army bar's boss frame: no painting needed — a boss
      round shows that boss's shipped painting (`boss-<id>`, the VS card's
      portrait), clipped to the frame; every other foe keeps the skull.

## Painted but not used yet (spare parts, kept)

`seal`, `ribbon`, `bar-fill`, `star-off`, `hourglass`, `scroll`,
`rank-plate`, and the sheet-12 glyphs other than `play`: painted and cut with
their sheets, waiting for a use (claimed stamp, "new" tag, painted progress
fill, achievement tiers, timers, info tips). The CSS draws those roles today.

## Cut notes added on 2026-12-13

- Every cut now despills the 3 px of opaque edge next to the cleared ground
  (the JPEG return bleeds magenta into the ink outline: the violet rim on
  cards and frames). All sheets were re-cut; the fringe measure is 0 % on
  every part.
- Icons cut over files the art manifest ships keep its square lattice
  (`cut.squareTo`): result emblems and leagues 256, HUD and menu icons 128.
- The scene's 1080×1920 / 1920×1080 backdrop paintings are no longer drawn
  (the arena, bench and shop cover them); a CSS slate gradient replaces them.
  The files stay for the promotion art.

## Code-side coverage (no painting needed, built on the kit)

Every reachable component, and its state in the pass:

- F-components: FButton, FModal, FTabs, FSelect, FSlider, FMuteButton, FLogoProgress (loader), AdsBlockedModal, SaveStatusBanner, RankBadge, SkillIcon, IconCoin, IconMovie, IconWarChest.
- Menus: Options, Achievements, Battle Pass, Daily Rewards, Armory, Codex, Garrison report, Run end, Second chance, League badge / emblem.
- Shop + HUD: MetaButtons, RewardButton, CoinBadge, ResumeBanner, TraitChips, RelicStrip, RelicIcon, ShopBar (sell zone), UnitToken.
- Battle overlays: VsBanner, ResultBanner, TierRevealFx (new-form card).
- Dev-only (left as they are): FPerfMeter, VConsoleHideButton, the dev labs.

The code layer: `src/assets/css/rune-tokens.sass` (palette, gradients, depth,
radii, type, motion — `:root`) and `src/assets/css/_rune-kit.sass` (mixins:
`rk-window`, `rk-panel`, `rk-row`, `rk-tile`, `rk-chip`, `rk-plate`,
`rk-well`, `rk-bar-well` / `rk-bar-fill`, `rk-candy`, `rk-display(-gold)`,
`rk-body`, `rk-label`, `rk-press`, `rk-focus`, `rk-scroll`, and `rk-art` /
`rk-art-whole` for the painted parts). `installRuneKit()` (App.vue) puts the
painted parts on `:root`, so teleported menus find them.

## Paint queue (owner review, 2026-12-13) — `reports/smash-b/kit6.mjs`

| | part | target | use |
|---|---|---|---|
| [~] | movie icon | `images/legion/ui/icons/movie.webp` | the 2× speed toggle's ad badge (3-minute buff behind a rewarded ad) |
| [x] | broken heart | `images/legion/ui/icons/heart-broken.webp` | recap card on a loss (replaces the drawn crack line) |
| [x] | shielded heart | `images/legion/ui/icons/heart-shield.webp` | recap card, boss-round loss kept whole (replaces the CSS shield) |
| [~] | bubble | `images/legion/ui/icons/bubble.webp` | the heart's protective bubble (replaces the CSS ring) |
| [~] | shop card frame | `images/legion/ui/card-shop.webp` | shop offer cards (family tint in CSS) |
| [~] | unit backdrop | `images/legion/ui/unit-backdrop.webp` | shop / bench / codex unit tiles (family tint in CSS) |

## Sheets 17 — Kit 17 (2026-12-16) — UI audit leftovers · `reports/smash-b/kit17.mjs`

These are the parts from the #15 UI audit (`ui-todo.md`). They were painted with short, plain prompts on a text-only desk, as 2×2 or 1×2 sheets on magenta. The first long single-sheet prompt failed: Gemini went quiet, returned "I'm having a hard time", and the 420 s timeout ran out.

- `rune-kit-panels` → `ui/inset-panel`, `ui/tip-plate`, `ui/tip-arrow`, `ui/sell-panel`
- `rune-kit-pills` → `ui/pill-gain`, `ui/pill-loss`, `ui/level-tag`, `ui/rank-capsule`
- `rune-vs` → `ui/vs-emblem`
- `rune-kit-hpbar` → `ui/unitbar-frame-hero`, `ui/unitbar-frame-foe`
- `rune-icons-rivals` → `icons/opp-bot`, `icons/opp-live`
- `rune-icons-gems`: painted, **not cut**. The diamond sits on a square slate tile, which is too busy at pip size. `ui/rank-gem` + `ui/rank-gem-ring` are derived from `pip-on` instead (grey gem plus bronze setting).
- Not painted: `ui/bar-liquid` is a crop of `bar-fill` (the liquid without its rim).
- Refused prompt: putting gems on the same sheet as a "robot head" and a "knight helmet" got "I'm having a hard time fulfilling your request" twice. Split into separate sheets and described as "cute round game avatar icons", it painted first try.
