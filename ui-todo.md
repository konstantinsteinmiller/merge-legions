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

(nothing open)

## 0.6.1 experiments (2026-12-21, owner: all "unsure" — keep or drop after the next event analysis)

Egg Snap parts copied into `public/images/legion/ui/snap/` (sign-plank, turn-badge-npc, boss-marker,
bar-well, bar-liquid, counter-plate, number-pill, node-disc-boss) and Egg Snap's `FProgressBar`
(`src/components/atoms/FProgressBar.vue`) — owner: "use F-Component and UI in Egg Snap".

- [x] Recap next-opponent strip (`RecapCard` `.recap-next`): Egg Snap sign plank (boss: brick badge + skull marker), cream ink-outlined title, enemy portraits.
- [x] Recap auto-continue fill (`RecapCard` `.recap-continue__fill`): Egg Snap `FProgressBar` (bar-well + bar-liquid) at the Continue button's foot.
- [x] HUD boss countdown (`LegionHud` `.hud-boss`): Egg Snap brick badge + skull marker, cream ink-outlined text. Drawn brick pill only as the fallback.
- [x] Fusion silhouette medallion (`FusionTease`): Egg Snap sign plank + number pill disc, family medals; the fusion is its own portrait blacked out with a family-colour rim.
- [x] Prologue arena card (`PrologueCard`): Rune Forge `card` + `ribbon`, the painted TapFinger.
- [x] Prologue card's arrow (`PrologueCard` `.pc-arrow--art`): the kit's painted `arrow`, pointing at the twin (the CSS triangle only as the fallback).
- [x] 6th line pad, locked (`LineView` `.lv-locked`): the painted pad dimmed + the bench's painted padlock.
- [x] Run-end "6th pad unlocked" card (`RunEndModal` `.re-slot`): the painted pad-front art on the kit chip.
- [x] Run-end fusion goals row (`RunEndModal` `.re-fusions`): reads top-down — parent + parent (the kit's painted `plus`), the kit `arrow` turned down, the fusion; family medals under the parents.
- [-] HUD coin "−N" float (`LegionHud` `.hud-gold__minus`): a transient number like the battle's damage numbers — cream-red text with a thick ink outline, no plate (decided 2026-12-21).
- [-] Boss shape in the rift behind round 1–4 fights (`ArenaBackdrop` `.ab-tease`): the boss's own painted portrait, blacked out with a red rim — a light/tint effect.

## Done — kit 26 (2026-12-20, `reports/smash-b/kit26-fusion-medals.mjs`, fusion synergy icons)

- [x] **Fusion synergy medallions** (`TraitChips.vue` `.trait-chip__medal`, `TraitEffectGlyph.vue` (trait-on /
  trait-fx lesson glyphs), codex row medal): one painted medallion per fusion line in the plain bronze ring of the
  eight family medallions, on a slate centre — phoenix (flame bird), frostfire (half flame, half snowflake), tempest
  (storm cloud, bolt, rain), glacier (ice shard out of a wave), grove (sprout out of a boulder), starfold (gold star in
  a violet vortex). Two sheets of three, cut to `images/legion/ui/families/<fusion>.webp` (256 px). The fusion's first
  portrait stays as the fallback. **Repaint** with `--force` on the kit26 job if a medallion ever needs to change.

## Done — kit 25 (2026-12-20, `reports/smash-b/kit25-stats.mjs`, the last open rows)

- [x] **Close-fight pill** (`RecapCard.vue`, `.hero-close.is-ribbon`, roadmap #19): the painted amber ribbon
  `ui/ribbon-amber` (768 px), its swallowtails sliced so the localized text stretches the band; tinted red on a loss
  (`hue-rotate` on the ribbon layer only), so both tints share one shape. The red `ribbon` spare is a different,
  arched shape and stays unused. The CSS capsule stays as the fallback.
- [x] **Unit stat icons** (`UnitStatGrid.vue`): life / attack / defense reuse the recap's painted `icons/heart`,
  `sword`, `shield`; attack speed reuses `ui/icons/speed`; range is the new painted bow `ui/icons/stat-range`. The
  inline SVGs stay as the fallback.
- [x] **Pad counter ring** (`PadCounter.vue`): no new paint — the painted round `form-socket` (bronze, cyan gems)
  carries the painted pad front; the CSS ring stays as the fallback.

## Done — kit 24 (2026-12-20, `reports/smash-b/kit24-boss-rift.mjs`, boss reveal)

- [x] **Boss reveal rift** (`LessonMoment.vue`, `boss`): the CSS "shadowy bubble" (radial gradient + conic swirl)
  replaced by four painted parts in `images/legion/fx/`: `boss-rift` (the torn oval), `boss-rift-arcs` (lightning
  oval), `boss-rift-smoke`, `boss-rift-sparks`. Painted on a green ground (the rift is violet), cut with
  cut-magenta's `ground`, then the green unmixed out of the glow (`reports/smash-b/despill-boss-rift.py art-sheets/painted/kit/boss-rift.jpg`; re-run it if the sheet is
  repainted). The CSS gradient stays as the fallback while a file is absent.

## Done — kit 23 (2026-12-17, `reports/smash-b/kit23-wraith.mjs`, unknown rival)

- [x] **Unknown-rival stand-ins** (`EnemyPreview.vue`, `.ep-shadow.is-painted`): the three drawn dark blobs with a
  violet dot ("low-effort", owner) are a painted hooded smoke wraith: three idle frames of one figure, aligned on the
  hood and packed by `scripts/art/wraith-sheet.mjs` into `rival-wraith` (3 × 240×400). The smoke steps through the
  frames, each wraith a beat apart; the bob and the violet ground glow stay CSS (Keep procedural: motion, light).
  Falls back to the drawn blob without the art. Verified SHARP at 844×390 ×3 and 390×844 ×3.

## Done — kit 22 (2026-12-17, `reports/smash-b/kit22-board.mjs`, leaderboard modal)

- [x] **Leaderboard rows** (`LeaderboardModal.vue`, `.lb-row`): the painted `board-row`, a 1200 px list row painted
  alone. The kit `row` (556 px, cut from a 3×3 sheet) stretched 1.6× across a phone at 3× and the blur probe read
  the board SOFT (0.164); on `board-row` it reads SHARP (0.27 phone, 0.33 desktop). Falls back to the kit `row`.
- [x] **"Your rank" plate** (`.lb-you`): the painted inset panel (`rk-panel`). Head labels are `rk-label` text.
- [x] **Rank badge as a button** (`RankBadge.vue`, live-board builds): same painted plate, plus hover lift / press /
  focus ring in CSS (Keep procedural: motion).

## Done — kit 21 (2026-12-17, `reports/smash-b/kit21-rank.mjs`)

- [x] **Merge-demo rank-up row** (`LessonArc.vue`): the diamond rows sit on the painted `evo-plate` (a 3-slice
  pill whose caps take the old side padding, so the measured row width is unchanged). The rising glyph is the
  painted `rankup-chevron`, two gold chevrons cut as one element (`joinRects`). The first return had a slate base,
  so it was repainted with "nothing behind them, no base".
- [x] **Evolution strip** (#17, `EvolutionPath.vue`): the backing is `evo-plate`, and the new form sits in the
  painted round `form-socket`. The connectors stay the kit `arrow`.
- [x] **Shop twin badge** (#17, `OfferCard.vue`): the disc is `form-socket`, and the "1/2" tag is on `evo-plate`.
- [x] **Hero streak** (#18, `.lgx-hero-streak.is-painted`): the painted `hero-streak` is used as a MASK (its glow
  came back tinted by a violet-magenta ground, keyed with `cut.ground`). It is filled with the white-to-family-colour
  light, so no pink fringe can show. The diamond flare stays a canvas glow (Keep procedural).
  Each part keeps its CSS fallback for a build that does not ship it. Kit 21 is fetched in the late kit right after
  the coach parts, because the prologue's discovery strip comes within seconds. Verified headless (production build,
  and the lessons lab frozen at the demo's stamp); all shots SHARP.

## Done — kit 20 (2026-12-17, `reports/smash-b/kit20-markers.mjs`, #Event-Analysis)

- [x] **Lesson markers** (`LessonHalo.vue`, `LessonZone.vue`): the drawn ring, rim comet, ellipse landing pad
  and the sell zone's dashed rim are replaced by four painted bronze corner brackets (`marker-corner`, one
  top-right piece turned for the other three) that lock onto the target on the beckon's 1.6 s beat, and a
  painted pointer arrow (`marker-arrow`) that bobs over a drop slot, the FIGHT bounce, or a lone tap target
  (it flips under a target at the top edge). The soft family-coloured light stays (Keep procedural). The
  corner return came back on a dull magenta; `cut.ground` keys it. The drawn ring is the fallback for a
  build that does not ship the parts.

## Done — kit 19 (2026-12-17, `reports/smash-b/kit19-loader.mjs`)

- [x] **Loading bar** (static splash, `index.html` + `public/js/loader-bar.js`): painted. `rune-loader-bar` →
  `loader-frame` (the frame at its own 1332 : 212 aspect; the fill is clipped to its measured channel) and
  `loader-fill` (3-sliced so its caps stay round); `rune-loader-units` → `loader-ember` / `loader-sky` (the right
  one mirrored in CSS). All four preloaded in `index.html` and counted in the build's load estimate; the
  percentage is sized by the bar's height so it fits the channel at phone widths.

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

- [-] Reroll pill in the shop header (`RerollButton.vue` `pill`, 2026-12-20): the painted secondary button
  (`--rk-btn-secondary`) laid out as a row; the "Free" gold pulse is a light effect.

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
