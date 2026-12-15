# Performance ledger — Merge Legions

Every performance experiment run on this project, **including the ones that did
nothing**. Null results are the point: they stop the same idea being re-tried.
Written by the `web-game-performance-optimize` skill. Newest first; never delete
a row — supersede it.

## Budget

| | |
|---|---|
| Target device profile | mid-range phone — desktop proxy: Chrome 153 headless with a real GPU (RTX 4090 via ANGLE / D3D11), **4× CDP CPU throttle**, 390×844 @ DPR 2, mobile UA + touch |
| Target | 5v5 mid-game battle and a boss round **≥ 55 fps, p95 ≤ 20 ms** at 4×; shop idle **stays 60 fps** with the lesson overlay animating |
| Primary metrics | real frame time p50 / p95 (rAF deltas via `performance.now()`); main-thread busy time (`TaskDuration`) and main-thread CPU (`ThreadTime`) per second / per frame; per-phase thread time + work counters from a trace |
| Benchmark scenarios | `shop` fresh run (buy-lesson arcs) · `shop7` / `shop7q` round-7 shop with / without lessons (`shop7t` = with a merge-ready twin) · `r1` 2 ember r1 vs the FTUE bot · `r7` / `r7q` round 7, line stone4 ember4 ember3 frost4 frost3 (ember + frost 2-traits), meteor + warcry vs the bot army, with / without the meteor lesson · `boss` round 10 = orc + goblin / centaur escort, meteor + warcry + heal |
| Build | production (`vite build`, obfuscated as shipped) served by `vite preview`; `<title>` checked before every rep |
| Harness | session scratchpad `perf/` (`run.mjs`, `ab.mjs`, `counters.mjs`, `scenarios.mjs`, `shots*.mjs`) — see "How to measure" |

## Current standing baseline (2026-09-24, before → after this pass, 4×, interleaved)

Production builds, before = the tree at the start of this pass, after = with the kept
changes; 4× throttle, P-core pinned, interleaved before/after, 5 reps each,
median [min–max]. Real-time mode (what a player sees), 8 s battle windows from 1.8 s
after the FIGHT tap. **The machine sat at 70–100 % CPU from other workloads during this
run** — absolute numbers are 2–3× worse than the same baseline measured earlier the
same day (r1 29.7 fps, shop 36–57 fps, r7 7–13 fps, boss 2.7 fps at 4×) and far below
the main session's figures; read the before/after pairs, not the absolutes.

**idle round-7 shop, no lesson (no probe)** (`shop7q-idle`, n = 5 / 5)

| | main-thread busy ms/s | main-thread CPU ms/s | style recalcs/s |
|---|---|---|---|
| before | 868 [826–937] | 229 [190–246] | 25.5 [23.7–30.8] |
| after | 216 [180–226] | 55.1 [45.5–60.0] | 7.6 [7.5–7.8] |

**idle round-7 shop, no lesson (rAF probe)** (`shop7q`, n = 5 / 5)

| | fps | p50 ms | p95 ms | style recalcs/s | main-thread busy ms/s |
|---|---|---|---|---|---|
| before | 17.7 [12.6–33.2] | 37.1 [26.3–49.7] | 87.0 [51.2–266] | 16.4 [11.8–31.8] | 779 [506–930] |
| after | 31.8 [27.0–46.9] | 27.8 [18.3–29.6] | 48.2 [36.7–52.1] | 31.6 [23.5–46.4] | 935 [635–982] |

**fresh-run shop, buy-lesson arcs animating** (`shop`, n = 5 / 5)

| | fps | p50 ms | p95 ms | style recalcs/s | main-thread busy ms/s |
|---|---|---|---|---|---|
| before | 22.4 [20.3–30.2] | 40.7 [30.8–47.5] | 73.5 [51.7–78.4] | 22.4 [20.1–29.9] | 941 [939–967] |
| after | 23.5 [19.4–28.8] | 39.9 [33.8–50.6] | 59.1 [58.3–125] | 23.5 [19.4–28.6] | 969 [868–982] |

**round-1 battle, 2 vs FTUE bot** (`r1`, n = 5 / 5)

| | fps | p50 ms | p95 ms | style recalcs/s | main-thread busy ms/s |
|---|---|---|---|---|---|
| before | 13.8 [12.1–27.9] | 49.6 [25.4–64.5] | 161 [72.9–189] | 14.8 [13.1–31.3] | 932 [892–974] |
| after | 18.2 [12.3–28.6] | 38.1 [24.6–52.2] | 117 [87.8–212] | 20.7 [12.8–32.1] | 945 [902–950] |

(phases at window end: phase-recap)

**round-7 5v5, meteor lesson on** (`r7`, n = 5 / 5)

| | fps | p50 ms | p95 ms | style recalcs/s | main-thread busy ms/s |
|---|---|---|---|---|---|
| before | 5.7 [4.9–6.1] | 157 [148–194] | 315 [250–386] | 7.1 [6.3–7.4] | 964 [956–980] |
| after | 5.7 [4.7–5.9] | 174 [155–189] | 310 [278–466] | 6.9 [6.3–7.3] | 955 [943–980] |

(phases at window end: phase-battle)

**round-7 5v5, lessons learned** (`r7q`, n = 5 / 5)

| | fps | p50 ms | p95 ms | style recalcs/s | main-thread busy ms/s |
|---|---|---|---|---|---|
| before | 6.2 [6.0–8.6] | 154 [114–170] | 297 [242–307] | 7.1 [6.9–9.5] | 934 [867–962] |
| after | 7.2 [6.9–9.2] | 126 [107–147] | 267 [215–338] | 9.4 [7.5–10.1] | 933 [892–976] |

(phases at window end: phase-battle)

**round-10 boss (orc + escort)** (`boss`, n = 5 / 5)

| | fps | p50 ms | p95 ms | style recalcs/s | main-thread busy ms/s |
|---|---|---|---|---|---|
| before | 7.0 [6.4–8.3] | 136 [125–146] | 225 [219–267] | 8.0 [6.9–8.5] | 936 [905–953] |
| after | 7.2 [6.1–14.2] | 125 [59.4–144] | 291 [137–326] | 7.8 [6.7–15.3] | 946 [927–969] |

(phases at window end: phase-battle)

**Verdict:** the idle shop (no lesson on screen) drops from a saturated main thread to
≈ 21 % busy; everything that animates on the main thread by design (lesson arcs /
threads, battles) is unchanged within the noise. The 55 fps / p95 ≤ 20 ms battle target
is **not** met — see "Standing conclusions".

---

## How to measure on this machine (read before trusting a number)

- **Seed state before boot.** `addInitScript` writes `merge-legions_state`
  (`legion_run`, `legion_profile`, `legion_reveals`, `legion_lessons`, `legion_speed`)
  from a blob the app wrote itself; editing storage after boot is overwritten by the
  pagehide flush. Tap `[data-lesson="fight-btn"]`, wait for `.bv`.
- **Battles need virtual time.** Under throttle a battle is bistable: `dt` is capped
  at 0.1 s, so a slow frame steps more sim and spawns more FX in the next one, which
  makes it slower again — the same build measured 3 fps and 18 fps in back-to-back
  reps. Frame mode wraps `requestAnimationFrame` so every callback sees a timestamp
  that advances exactly 1/60 s per real frame: identical content per frame in every
  variant, and a window of N frames is the same stretch of the same fight. Real
  frame times still come from `performance.now()`.
- **4× CDP throttle ≈ 8× on this i9-13900HX.** Main-thread CPU per frame under 4×
  was 2–3× the unthrottled figure for the same work (the P-core clocks down while the
  throttler keeps the thread suspended 75 % of the time; unpinned, the thread also
  drifts onto E-cores). Pin the harness to the P-cores
  (`(Get-Process -Id $PID).ProcessorAffinity = 0xFFFF`; Chrome children inherit it).
  Logical CPUs 0–15 are P-cores, 16–31 E-cores (EfficiencyClass 1 / 0).
- **A probe that always requests rAF forces a main frame at every vsync** and hides
  any "stop the idle loop" fix. The probe requests frames only while it measures;
  idle-shop runs use no probe at all and read main-thread busy time per second.
- **The machine is shared** (IDE indexing at up to 18 cores, Defender, WSL, other
  agents' builds and Playwright runs; CPU load 70–100 % for most of this pass). Timing
  differences below ~20 % could not be resolved; deterministic work counters from a
  trace (restyled elements / frame, repaints / frame, layers / commit, main frames / s)
  are the primary evidence, timing the no-regression check.
- **Screenshots:** `shots-phase.mjs` freezes every CSS / WAAPI animation at the same
  local time (delay-normalised, whole cycles added for infinite ones) so before /
  after can be pixel-diffed; `shots.mjs` shoots battles at the same virtual frame with
  a seeded `Math.random` (still not pixel-comparable: CSS animations and lessons run
  on real time).

## Findings that decide what is worth trying here

- **Every running CSS animation — composited or not — is restyled on the main thread
  on every main frame.** Synthetic page, 1×, P-core: 50 composited transform
  animations cost 226 ms/s of main-thread CPU with an (empty) rAF loop running and
  71 ms/s without it (0 style recalcs); 200 animations: 333 vs 79 ms/s. Converting a
  main-thread animation to a compositor one removes its repaint but NOT its per-frame
  restyle; the big win is when nothing forces main frames at all.
- **CSS selector matching is not the style cost** (SelectorStats trace: ≈ 19 ms/s of
  ≈ 330 ms/s of style at 4×), and neither are the arena's size-container / `cqw` units
  (150 injected animated divs cost the same inside and outside `.legion-arena`).

---

## Experiments

### 2026-12-15 lean-fx — blurs, drop-shadows, backdrop blurs and animated glows off by default; back only on 50+ fps devices   [KEEP]

Poki fit test 0.2.6: fps median 38 / avg 40 / p95 61. Owner's call: no paint-heavy effect on a device that can't hold 50 fps.
`scripts/postcss-lean-fx.mjs` (Vite PostCSS, plus a generateBundle pass for Tailwind's late utilities) rewrites every
`filter` / `backdrop-filter` / custom property with `blur()` or `drop-shadow()` (193 + 8 Tailwind) into
`var(--fx-rich-on, LEAN) var(--fx-lean-on, RICH)` (space toggle; the selector is untouched), and holds animated
`box-shadow` / `text-shadow` keyframes at their first step on the lean tier. Particle sparks skip `shadowBlur`.
`useQuality.fxRich`: Auto earns rich after 2 × 120 battle frames with ≥ 75 % at ≤ 20 ms, and loses it for good after a
window under 50 %. Full = rich, Reduced = lean, `?fx=rich|lean` forces a tier. GamePix (single-file build) keeps the 8 Tailwind
utilities rich, because the inliner runs before the bundle pass.

Dev build (the `__video` seam), round-7 5v5, 844×390 @2× mobile, gfx=full, 4× CDP CPU, interleaved, median:

| | shop fps · p95 | battle fps · p95 | battle frames ≤ 20 ms |
|---|---|---|---|
| GPU, rich (n 4) | 59.0 · 17.8 ms | 56.9 · 33.6 ms | 96 % |
| GPU, lean (n 4) | 60.1 · 17.7 ms | **59.5 · 18.7 ms** | 99 % |
| GPU, first cold pair | — | rich 39.2 → lean **53.1** | 58 → 94 % |
| software raster, rich (n 3) | 57.5 | 12.0 · 167 ms | — |
| software raster, lean (n 3) | 59.4 | 13.0 · 117 ms | — |

Verdict: KEEP. Battle p95 halves on the GPU path; software raster stays bound by the unit-canvas fill. Blur-probe SHARP on both tiers.
Not measured: a real Mali/Adreno GPU, where filter passes cost more than this proxy can show.

### 2026-12-14 #perf-2 — a Mali-T860 tablet (DPR 1.3125, 8 weak cores): reduced tier ×2, a low-res second step   [KEEP ×4 · NULL ×6]

Playtest report: Mali-T860, 8 cores, DPR 1.3125, Android 10, Chrome 138, 4–7 fps. Proxy (skill
`weak-phone-probe`, adapted; session scratchpad `perf/probe.mjs`): production Poki build, the
playtest's renderer string faked, **software 2D canvas + software compositing**, 975×610 @ 1.3125,
mobile UA + touch, CDP CPU 6×, seeded saves staged through the DEV seam (round-10 boss, round-7
5v5), speed 1×. One boot per run, variants interleaved; fps per second over the first 14–16 s
after FIGHT (the frames/s, not the rAF median). Calibration: the build as shipped ran this
proxy's full tier at 8–14 fps (a loaded machine 6–11), the right order for the 4–7 report.

Found first: **the device booted the FULL tier.** The weak-GPU list had `mali-t[67]\d{2}` —
T6xx/T7xx — so a T860 (and T880, G71, G72) never matched. Now `mali-t[678]\d{2}`, G71/G72 added
(tested).

Where the reduced frame went (trace, unthrottled, boss): main thread 10.3 ms/frame, of which
**7.3 ms "Commit" = the software canvas flush** (hidden canvas: the same time moves to
`CanvasRenderingContext2D::FinalizeFrame`) and 0.7 ms JS; compositor 6.8 ms/frame of quad
drawing. Under throttle every frame was a 90–190 ms task.

| lever (reduced tier, boss, 6×) | avg fps | verdict |
|---|---|---|
| old reduced tier | ≈ 15 | — |
| `imageSmoothingQuality` low instead of high | ≈ 23 (+55 %) | → see next row |
| medium (bilinear + mipmaps) | +15–20 % | not enough |
| **pre-scaled art + low filtering** (each source resampled once, high quality, to its drawn device size; drawn ~1:1) | **≈ 25.8 (+70 %)** | **KEEP** (looks like high: blur-probe 0.142 vs full 0.148) |
| **particles into the unit canvas** (one canvas + one composited layer fewer) | +4 %, +7 % stacked on low-res | **KEEP** (stacks; the layer is GPU fill the proxy can't see) |
| **low-res step: battle canvas at 1 px per CSS px** | +27 % | **KEEP** as a 2nd watchdog step only (owner's roadmap call) |
| still backdrop as one layer (fog/portal/vignette without `will-change`/animations) | −3 % | NULL |
| battle overlays `visibility: hidden` while at opacity 0 (one has a `backdrop-filter`) | ±0 | NULL |
| sprite particles (one drawImage of a per-colour disc instead of 1–2 arcs), round 7 | +2 % | NULL → reverted |
| hide damage numbers / projectiles / DOM hit fx (ablation, round 7) | ±5 % (noise) | not the cost |
| hide full-screen UI canvases (ablation) | −3 % | not the cost |

**Result, as the tablet ran it vs now** (6×, interleaved, 3 rounds; 16 s from FIGHT):

| | boss avg fps | worst second | round-7 5v5 avg |
|---|---|---|---|
| shipped build (T860 → full tier) | 13.3 | 8 | 7.9 |
| now, Auto (T860 → reduced) | **27.5** | 13–17 | **19.9** |
| now, low-res step | **30.8** | 16–17 | 22.8 |

Shop: 60 fps on both tiers at 6× (not the problem). Full tier: unchanged code path.
Honest limits: a software-raster desktop proxy, not the tablet; the 5v5 stays near 20–23 on it;
the canvas flush is genuine fill now (≈ 2.4 ms/frame unthrottled for ten units) — the next
lever would be a cheaper unit draw (fewer layers per unit) or a WebGL sprite batcher, neither
proven. Pre-existing, untouched: the global UI ParticleCanvas caps at 2× and an empty overlay
canvas sits at 1× (blur-probe live, 3× phone).

### 2026-12-13 perf-2 — two always-on repaint animations (the "fresh" glow, the twin ring)   [KEEP]

Production build, 390×844 @ DPR 2, 4× CDP throttle, seeded round-7 run; harness
`perf/` in that session's scratchpad (`fixtest.cjs` = main-thread ms/s per injected
CSS candidate in one page, `bisect.cjs` = one animation group running at a time).

- `lsn-reveal-fresh` (legion-lessons.sass) animated `filter: drop-shadow` **infinitely**
  on every newly revealed control: idle shop 377 → 41 ms/s with it off. Kept fix:
  3 pulses then rest → idle shop **377 → 51 ms/s**. `steps(8)` only halved it (189).
- `lv-twin` (LineView) animated `box-shadow` on the line twin's ring: twin shop
  381 → **57 ms/s** with a static shadow on `::after` whose opacity pulses.
- Battle r7: as shipped 825 ms/s (≈ 57 fps); decorative ambience off 807 (−2 %, a
  low-FX tier is not worth it); every animation paused 682 (−17 %, the ceiling).
- The portal rotation (`ab-spin`) is ≈ 27 ms/s: compositor-run, fine.
- "Slow first seconds": GPU shader compilation in a fresh browser (Skia Graphite);
  all images blocked was still slow, a second load in the same browser ran at 58 fps
  from the first frame. Not the game.

### 2026-09-24 idle-shop — nothing keeps the shop's main thread awake   [KEEP]
- Changes:     ParticleCanvas stops its RAF when no particle is alive (clears once; the
               pool's `acquire` wakes it — `setParticleWake`); every infinite shop
               animation that ran on the main thread now runs on the compositor with the
               same look: trait-chip shimmer, relic-card glint, FIGHT shine
               (`background-position` sweeps → `transform` on a 2.5–2.6× wide layer), FIGHT
               ready pulse, meta-button claim pulse, bench twin lift (animated
               `drop-shadow` / `box-shadow` → a pre-drawn glow on `::before` whose opacity
               pulses; the twin keeps its brightness pulse, which composites).
- Hypothesis:  in the round-7 shop with nothing new to learn, an always-on RAF plus a few
               main-thread animations force a main frame at every vsync, and each one
               restyles every running animation in the scene (≈ 40) and repaints the
               main-thread ones. Removing BOTH sources lets the main thread idle; either
               alone does nothing (the other keeps the frames coming).
- Setup:       `shop7q`, 4×, P-cores, 5 reps interleaved, 5 s, no probe; distE flags.
- Result:      main-thread busy   base 974 ms/s [658–979] → both 206 [175–229]  (−79 %)
               main-thread CPU    226 → 47 ms/s (−79 %) · style recalcs 33 → 7.8 /s
               RAF-stop only      888 ms/s · compositor-only only 872 ms/s (both ≈ base)
               Trace counters (shop7q): repaints / frame 5.1–5.3 → 0–0.7;
               main-thread animations left: none (anim audit).
               Confirmed on the final flag-free build vs the untouched baseline build:
               busy 868 → 216 ms/s, CPU 229 → 55 ms/s, recalcs 25.5 → 7.6 /s (table above).
- Visual:      phase-locked shots, before vs after: FIGHT glow, claim glows, chips, card
               glint identical within 0.1 mean |Δ| at rest and at peak. Mid-ramp a
               pulse is a fixed-size glow fading in instead of a glow growing in (the old
               blur radius was animated). The twin rim follows the token's ring disc
               (the old drop-shadow also lit the portrait's head above the disc).
               Note: `drop-shadow(0 0 Bpx)` paints like `box-shadow 0 0 2Bpx` (measured).
- Verdict:     KEEP.
- Follow-up:   with a lesson on screen (arcs / threads animate on the main thread) the
               shop still runs main frames — see "fresh-run shop" in the final table.

### 2026-09-24 shimmer (battle side) — the same sweeps, measured in battle   [KEEP, part of idle-shop]
- Result:      `r7q`, 300 frames, frame mode: repaints / frame 5.21 → 3.53 (−32 %) — the
               trait-chip shimmer and the folded shop's relic glint repainted ~1.7 layers
               on every battle frame; layers / commit 85.4 → 91.3; main-thread time per
               frame unchanged within noise (fewer repaints, a few more layers).
- Verdict:     KEEP (less raster / GPU work in battle; required for the idle shop).

### 2026-09-24 sheets — stepped sprite sheets (projectile flight, impact splitter) as a stepped composited translate   [NULL → REVERTED]
- Hypothesis:  `background-position` step animations are main-thread: every flying fire /
               wind / cosmic projectile and every impact restyles + repaints per frame. A
               300 % `::after` (inheriting the inline `background-image`) stepped by
               `transform` runs on the compositor (verified: composited).
- Result:      r7q, 300 frames: repaints/frame 5.21 → 5.13, layers/commit 85.4 → 87.5,
               restyled/frame 51.9 → 53.8. Too few sheets are alive per frame to matter.
- Verdict:     REVERT — −1.5 % repaints for +2 layers and +70 lines of CSS.
- Follow-up:   re-test only in a projectile-heavy line (3+ fire / wind / cosmic ranged).

### 2026-09-24 meteorglow — meteor-ready pulse without the animated drop-shadow   [NULL → REVERTED]
- Hypothesis:  `bv-meteor-ready` animates `filter: drop-shadow()` (main thread, re-blur every
               frame) for the ~5 s the button is charged; a still tight glow + an opacity-
               pulsed wide glow (pseudo-elements, compositor) looks the same.
- Result:      r7q: repaints/frame 5.21 → 5.26, layers +2. In battle main frames happen
               anyway, so the only saving is one small button repaint per frame.
- Verdict:     REVERT — not measurable in battle.

### 2026-09-24 vigbf — slow-mo vignette `backdrop-filter` only while it shows   [NULL → REVERTED]
- Hypothesis:  a permanent `backdrop-filter: saturate()` under an opacity-0 vignette keeps a
               layer + a backdrop render surface alive all battle.
- Result:      layers/commit 85.4 → 85.3 — the invisible element was not costing a layer.
- Verdict:     REVERT (GPU-side effect, if any, is not measurable on this proxy).

### 2026-09-24 deadhide — fallen units `display: none` instead of `visibility: hidden`   [GREY → REVERTED]
- Hypothesis:  hidden units keep their idle bob + status animations ticking (restyled every
               frame) and their layers.
- Result:      r7q 5–10 s window: restyled/frame 51.9 → 50.4 (−3 %), layers 85.4 → 85.7.
- Verdict:     REVERT — at the 3 % line with no second benefit; not worth changing how a
               fallen unit is hidden (revive / walk-back paths rely on it).

### 2026-09-24 nounitwc — no permanent layer for battle portraits (`.ingredient-unit { will-change }` is for the shop breathe, and battle portraits are still)   [NULL — diagnostic only, not shipped]
- Result:      r7q: layers/commit 85.7 → 83.1, repaints 5.32 → 5.00, restyled 52.6 → 54.2;
               thread time inside the noise.
- Verdict:     NULL — layer count is not what bounds the battle.

### 2026-09-24 lsnobs — LessonLayer's reveal-pop scan ignores the battle world's DOM churn   [NULL → REVERTED]
- Hypothesis:  the body-wide MutationObserver sees every hit / number / shard the battle
               adds, and schedules a rAF `querySelectorAll('.reveal-pop')` each frame.
- Result:      r7q: rAF thread time 3.20 → 2.49 ms/frame, but runs with NO JS change
               ranged 2.58–3.29 the same hour — inside the noise; counters unchanged.
- Verdict:     REVERT — a ~0.05 ms/frame (1×) saving is not measurable here.

### 2026-09-23 arcdirty — LessonArc writes each SVG attribute / style only when its value changes   [NULL → REVERTED]
- Hypothesis:  `setAttribute` on the arc's mask / trail paths every frame (even with an
               unchanged value) re-invalidates style and the masked full-viewport SVG;
               writing on change only (and skipping transforms of invisible pieces)
               should cut the fresh-run shop's per-frame style + paint. Cost: ~60 LOC.
- Setup:       `shop` (buy-lesson arcs), 4× and 1×, 3–5 reps interleaved; trace counters.
- Result:      restyled elements/frame 27.0 → 26.7; the arc SVG still repaints on every
               frame (its dashes flow via a main-thread `stroke-dashoffset` CSS animation);
               cpu/frame 1×: 2.77 → 2.98 ms (within the ±40 % run spread of the day).
- Verdict:     REVERT — no work removed; the per-frame cost is the dash-flow animation and
               the ~20 composited animations restyled on every main frame, not the writes.

### 2026-09-23 meteorring — meteor charge rings written to the DOM, no BattleView re-render per charge step   [NULL → REVERTED]
- Hypothesis:  `meteorUi` changes ~60× per charge (1/60 quantised), each a full BattleView
               re-render (≈130 vnodes incl. 64 pooled elements); writing the two
               `stroke-dashoffset`s directly removes those re-renders.
- Result:      r7 counters identical (restyled 72.5 → 73.7/frame, paints 5.52 → 5.77);
               JS saving not resolvable above the noise. The ring still repaints on every
               change either way.
- Verdict:     REVERT — below the noise floor; not worth a second DOM-write path.

### 2026-09-23 nolungewc — drop `will-change: transform` from `.au-lunge`   [NULL → REVERTED]
- Hypothesis:  one permanent layer per unit (10) + the overlap layers it causes; fewer
               layers → cheaper Layerize / Commit.
- Result:      layers/commit 106 → 103.7 (r7); timing unresolvable (loaded machine).
- Verdict:     REVERT — 2 layers of ~105; the lunge would repaint its portrait on every
               pose change instead.

---

### 2026-12-13 — #perf-1 / battle units on one canvas (KEPT) · obfuscator off (NULL) · reduced tier (KEPT)

Owner's call: only the arena moves to canvas; shop, bench and drag & drop stay DOM.
`ArenaUnitLayer` (`src/components/legion/arena/arenaCanvas.ts`) draws every unit
(shadow, family ring, status rings, body with lunge/knock/bob, flash, frost,
status overlays, pips, 9-slice HP bar) into one canvas; each unit keeps a tiny
invisible DOM anchor so lessons still find `[data-lesson] .au` and the pips.
Baked per portrait and per size (bodies, flash and frost silhouettes, rings,
pip plates, HP frames), promoted to `ImageBitmap` (a software canvas drawn onto
the GPU canvas re-uploaded every call: drawImage was the layer's top cost).

Method: fps and ms/s were useless this time (the machine was busy, headless Chrome
gave 13–15 rAF/s even on about:blank). Used trace **thread time per animation
frame** (`tdur` of the main thread's tasks ÷ FireAnimationFrame), round-7 seed,
phone 390×844 @2×, no throttle, interleaved, 2 runs each:

| build | main CPU / frame | rAF script | style | paint+layerize |
|---|---|---|---|---|
| DOM units (before) | 4.65 · 5.77 ms | 1.4–1.6 | 1.31–1.37 | 1.2–1.5 |
| canvas units | 4.44 · 4.30 ms | 2.1 | 0.83–0.86 | 0.6 |
| canvas, obfuscator off | 4.36 · 4.27 ms | 1.9–2.1 | 0.83 | 0.6 |
| canvas, `?gfx=reduced` | 3.99 · 4.64 ms | 1.9 | 0.70–0.76 | 0.5–0.6 |

- Canvas: style −37 %, paint+layerize −55 %, own JS +0.5 ms → **net −5…−25 % main
  thread per frame**. Kept. The draw JS itself (drawUnit+draw+drawHp) is ≈ 2.5 % of
  sampled time; not worth more work.
- **Obfuscator: −1…−3 % — inside the noise. A "transpiler" for the Vue app is not
  worth it**: Vue is not in the battle hot path (the battle writes the DOM/canvas
  directly); script is under half of a frame and mostly our own draw/sim.
- Reduced tier (`useQuality`): pauses decorative CSS loops during battle, thins
  particles, stops unit bob/status motion, skips the DOM trait-ring echo. Main
  thread −3…−10 %, paint −35…−65 %; its real target (GPU raster/compositing on weak
  devices) is not visible in a main-thread trace. Detection: no WebGL, weak GPU
  string, ≤ 2 GB, ≤ 2 cores, small Chromebook, or a battle median under 25 fps.
- Biggest single item in a profiled battle frame was a lesson
  (`LessonTraitFx`) measuring two boxes every frame (forced layout). The chip box is
  now cached for 500 ms; the unit read remains (one forced layout per frame while
  that ≈ 2.4 s lesson plays).
- Not done, measured as not worth it yet: projectiles and damage numbers to canvas.
- Honest limit: no real weak phone/Chromebook measured; the big DOM cost left is the
  HUD/arena chrome and FX restyles. Sharpness: canvas and DOM battle frames probe the
  same (0.169 vs 0.164, both just under the SHARP line from upscaled 256 px art).

### 2026-12-13 — #hot-1 startup: art and SFX wait for the scene; scene appears dressed (KEPT)

Measured on the production build served **gzipped like a portal CDN** (an earlier
uncompressed test server overstated code ×2.5 and gave a misleading picture), phone
844×390 @3, 1.6 Mbit / 150 ms, 4× CPU, fresh and late save, runs taking turns:

| | before | after |
|---|---|---|
| shop visible | 7.2–7.5 s | 5.8–6.3 s |
| UI kit fully drawn | 11.1–12.0 s | 6.1–7.8 s |
| first unit portraits | 15.2–15.4 s | 7.2–8.9 s |
| bytes before visible | 2.35 MB / 319 req | 1.2–1.5 MB / 115–133 req |

Cause: right after the splash, the art probe fetched all ~200 slots and the SFX
warm-up all 94 sounds, while the LegionScene chunk (213 kB gz) was in flight;
the scene then dressed itself with its kit for 4 s and its portraits for 8 s
(visible pop-in). Fix: `main.ts` starts the scene chunk at boot; NO art starts
before that chunk has arrived; then a first wave (ranks 1–2, walkers, chrome)
plus what the save shows; the scene stays transparent until the first-screen kit
parts, those portraits, the walkers and each offer's merge result decoded (cap
1.2 s); the rest (bosses, higher ranks, effects, spells, status, decals) and the
SFX decode follow after the scene's first idle slot. Lesson learned: a "first wave"
of large images beside the scene chunk made it SLOWER (8.5 vs 7.3 s) than the old
flood of tiny probes — order matters more than bytes.

## Diagnostics (not fixes — where the time goes)

Where a 4× r7 battle frame goes (trace, thread time per main frame, frame mode,
base build, lessons learned): style 6.0 ms · Layerize 5.5 · rAF JS 3.2 · PrePaint 1.9 ·
Commit 1.9 · Paint 1.25 · Layout 0.7 · other ≈ 5 → ≈ 25 ms of main-thread CPU per
frame (1× ≈ 7–8 ms). 52 elements restyled, ≈ 5 PaintLayers repainted and ≈ 85
composited layers committed EVERY frame.

| Diagnostic (CSS injected / flags, r7 @4×) | Effect |
|---|---|
| hide the whole scene (sim + FX still run on a hidden DOM) | 60 fps, script ≈ 6.6 ms/frame at 4× → the JS alone is ~40 % of a 60 fps budget |
| hide everything but the 10 units (+ pause all CSS animations) | ≈ 28 fps → the unit DOM itself (portraits, rings, pips, HP bars, per-frame transforms) is the floor |
| also hide the units | ≈ 52 fps |
| pause every CSS animation in the page | fps ×1.4, recalc ≈ −25 % |
| no FX / no numbers / no particles / no WAAPI / no look-ahead / no lessons, each alone | inside the noise; all together ≈ 14 fps (from ≈ 9) |
| meteor lesson overlay (r7 vs r7q) | +20 restyled elements and +20 composited layers per frame |
| container-query units (`--u` from `cqw/cqh`) vs plain px, 150 injected animated divs in / outside the arena | no difference — the per-element restyle cost is not the size container |
| CSS selector matching (SelectorStats trace) | ≈ 19 ms/s of ≈ 330 ms/s style at 4× — not the problem |

Verdict: the battle's per-frame cost is spread over ~10 DOM units × (8–15
elements, 1–3 composited layers, 1–4 running animations each) plus FX / numbers /
lesson pieces; there is no single hot spot a CSS or JS tweak can remove. See
"Standing conclusions".

---

## Standing conclusions for this project

- **The 5v5 / boss battle cannot reach 55 fps @ 4× with the DOM renderer by
  CSS / JS tuning.** Per main frame at 4× it spends ≈ 25 ms of main-thread CPU
  (≈ 7–8 ms at 1×) across style (≈ 50 restyles), Layerize (≈ 85 layers, ≈ 5
  repaints), PrePaint, Commit and ≈ 3 ms of JS, spread evenly over 10 units ×
  (8–15 elements, 1–3 layers, 1–4 CSS animations) plus FX, numbers and lesson
  pieces. The ceiling of the levers tried is a few percent. Hitting the target
  needs ≈ 4× less main-thread work per frame → **draw the battle world (units,
  statuses, FX, numbers, projectiles) into one canvas/WebGL layer** like the
  particles already are, keeping DOM only for HUD / banners. That is an
  architecture decision, not a tuning pass — raise it as one.
- **Every running CSS animation costs main-thread time on every main frame**, even
  when composited. Converting a main-thread animation (background-position,
  drop-shadow, box-shadow, stroke-dashoffset) to a compositor one removes its
  repaint, but not its per-frame restyle. The big win is when NOTHING forces main
  frames: then all composited animations run for free.
- **Idle rAF loops are expensive here** (they force the above). Loops must stop
  when idle (ParticleCanvas now does).
- CSS selector matching, container-query units and the arena's size container
  are NOT the style cost (measured).
- 4× CDP throttle on this laptop ≈ 8× effective; pin to P-cores; battles need the
  virtual-time frame mode; shared-machine noise dominates timing below ~20 %.
