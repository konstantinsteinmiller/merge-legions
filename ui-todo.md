# UI to-do — painted UI coverage (Rune Forge)

The open list of UI elements that are still **drawn in code** (CSS
gradients, borders, shadows, inline SVG) and would look cleaner and more
professional as **painted Rune Forge parts**, plus the ones that should stay
procedural. The audit behind it, with screenshots of every element and every
captured game state: `reports/ui-audit/index.html` (roadmap #15,
2026-12-16).

The finished painting history (sheets 1–14, what is cut and where it is
used) stays in `new-ui-skin-todo.md`. This file is the queue of what is left
and the place where **every new UI element** is recorded.

Status: `[ ]` open · `[~]` painted, not wired · `[x]` done (painted or wired, in the game) · `[-]` decided: keep procedural.

## Rule for new UI (read before adding any)

Every new HUD part, panel, button, badge, pill, tooltip, toast, bar or icon:

1. **Build it on the kit.** Use a painted part when one fits (`rk-art`,
   `rk-art-whole`, `runeKitSrc(...)`, the `--rk-*` vars from
   `installRuneKit()`); check the spares first (`seal`, `ribbon`, `bar-fill`,
   `star-off`, `hourglass`, `scroll`, `rank-plate`, sheet-12 glyphs).
2. **If it is drawn in CSS/SVG, add a row below** under "Open" with
   where it is, the class / component, and paint / wire / keep. A CSS-only
   kit mixin (`rk-panel`, `rk-plate`, `rk-tip`, `rk-bar-fill`, `rk-candy`,
   `rk-well`) or an inline `<svg>` icon counts as drawn.
3. Light, motion and tint effects (rays, glows, shine, fog, frost, beams)
   stay procedural: add them to "Keep procedural" only if they are a new kind.

To re-run the audit: the capture scripts stage every state through the DEV
seam `window.__video` and list every element with CSS-drawn paint by Vue
component (method section in the report).

## Open

Nothing open. New UI goes here first (see the rule above).

## Done — kit 17 (2026-12-16, `reports/smash-b/kit17.mjs`)

All rows of the #15 audit are painted or wired. Each part keeps its CSS look
as the fallback behind a `--rk-<part>-clear` var, so a missing file still
renders.

- [x] **UI-01 Inset panel:** `inset-panel` drawn as a rim-only 9-slice in `rk-panel`. The tints (violet war chest, red second chance, family glow) still show through the open centre.
- [x] **UI-02 Tooltip:** `tip-plate` + `tip-arrow` in `rk-tip` / `rk-tip-arrow`. The arrow flips for tips that sit below.
- [x] **UI-03 Rank gems:** the painted gem sheet put the diamond on a square slate tile, which read as a blob at pip size. The pips use the HUD's own `pip-on` art instead, split into `rank-gem` (grey, tinted by a `color` layer in the family colour) and `rank-gem-ring` (bronze setting on top). The gems sit in a painted `rank-capsule`. Wired in UnitToken, ArenaUnit, the battle canvas, TierRevealFx and the codex. Owner, 2026-12-16 ("too dark, don't stand out"): rebuilt brighter. The gem base was raised from 20–70 % to 42–82 % luminance with a stronger glint, and the bronze setting was thinned from about 26 to 14 % of the radius, so at 8–10 px the colour, not the bronze, fills the pip.
- [x] **UI-04 Pills:** `pill-gain` / `pill-loss` / `level-tag` on the recap card.
- [x] **UI-05 Sell zone:** `sell-panel` (slate altar, coin corners) with the glow ring in CSS.
- [x] **UI-06 VS emblem:** `vs-emblem` (bronze VS on crossed blades). Languages whose word for "vs" isn't "VS" (Arabic) keep the text.
- [x] **UI-07 Toast plate:** `rk-plate` draws `hud-plate`.
- [x] **UI-08 Rival glyphs:** `icons/opp-bot` (stone golem) and `icons/opp-live` (knight helm) medallions replace the socket on the recap card.
- [x] **UI-09 Intro backdrop:** no new art. It reuses the loader's `splash-bg.webp` (dimmed, cover) and decodes it at round ≥ 2 with the other intro art, before the intro plays.
- [x] **UI-10 Bar fill:** `bar-liquid` (the liquid cut out of `bar-fill`) in `rk-bar-fill`. `rk-bar-fill-tint($color)` covers the league bars.
- [x] **UI-11 Garrison frame:** the `panel-frame` border-image lies over the painting.
- [x] **Unit HP bar frames** (owner, 2026-12-16): `unitbar-frame-hero` (bronze, cyan gems) and `unitbar-frame-foe` (spiked iron, red gems) lie over the groove, so the fill tucks under the rim. Applied in ArenaUnit and in the battle canvas; the quarter marks are softer.
- [x] **Recap card frame** (owner, 2026-12-16): the fill sits in `.recap-shell::before`, inset half the rim, with the frame in `::after` on top. The art is cut at **21 %** like the arena frame (`rim × 1.694`), because the old 12.4 % cut split the corner gems and the fill showed in every corner. The garrison frame got the same cut, with its picture inset under the rim.
- [x] **Bench slot:** `bench-slot.webp` toned down (saturation ×0.75, brightness ×0.86) to sit with the modal and card frames. The original is in `art-sheets/painted/replaced/`.

## Keep procedural

- [-] UI-12 Options divider: Keep. If an ornament sheet is painted anyway, add a rune divider to it.

- [-] Light rays, confetti, scrims, vignettes: Run-end rays, result banner rays, modal scrim, arena fog/vignette. Light and motion: CSS/canvas is sharper at any size and costs no download.

- [-] Frost on frozen shop cards: Animated ice, shards and glint over the painted card. It is a state effect, not a surface.

- [-] Twin-merge glow, card shine, gold glint: Pulsing hints that must animate and tint per family.

- [-] HP bar groove, damage trail and 25/50/75 % marks: Kept in CSS/canvas on purpose (sheet 11 note): marks must sit at exact fractions of any bar width. The frame over them is painted (kit 17).

- [-] Portal halos, line sigil beams, unit ground shadows, lesson FX: Transient effects and teaching overlays; the painted pads and portraits under them carry the look.

- [-] Shop card name strip: A thin dark strip on the painted card frame; it reads as part of the card.

- [-] Scene background gradient: Owner decision 2026-12-13: the painted backdrops are no longer drawn; the arena, bench and shop cover the screen.

- [-] CSS “candy” buttons (CLAIM, Collect all, +N claim): The `rk-candy` gems use the same amber/lip palette as the painted slab and read as one family at button size. Revisit only if a painted small button (`btn-buy`) is wired anyway.

## Not in scope

Dev-only views (Playground, ArtSheets, FPerfMeter, VConsoleHideButton) and
the legacy organisms that LegionScene no longer mounts (GameScene,
BattleArena, MergeGrid, UpgradePanel, EnemyUnit, SkinModal, …).
