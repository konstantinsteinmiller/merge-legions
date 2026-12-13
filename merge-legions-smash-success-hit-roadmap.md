# Merge Legions — smash-success-hit roadmap (roadmap #1)

Resume file for the `smash-success-hit-web-game` run. Report with pictures: `reports/smash-0/report.html`.

## Phase 0 — honest assessment (2026-12-12)

### What the 25 Poki playtests of 0.1.0 really say

- **Every recording was black.** Poki films the largest `<canvas>`, and this game's only full-window canvas is the
  transparent particle overlay; the game itself is HTML. So the videos show confetti on black and nothing of the game.
  Poki's own recorder, run on the build (`pnpm poki:rec-probe`), reproduced it: 100 % black frames, no UI layer.
  **Fixed** in this batch (see Phase A).
- **The "Duration" column is not the session length.** It is the recorded tail. The console log under each recording
  carries timestamps from the game's load on; rebuilt from those:

  | session length | players |
  |---|---|
  | under 1.2 min | 7 (4 phones, 3 desktops) |
  | 2–5 min | 4 |
  | 6–11 min | 8 |
  | 17–69 min | 6 |

  Median about 8 minutes; a quarter stay over 17 minutes. The loop holds people. The real problem is the **first minute**:
  28 % leave inside ~70 s. (Caveat: a tab left open in the background counts as time too; the new analytics separate it.)
- Several clips are "Game tab in background" for their whole length: players who had already gone. Nothing in them to read.

### First minute, side by side (headless, fresh save, phone 390×844 and desktop 1440×900)

Merge Legions vs Trials of Faith and Merge Golf Army at 2 / 5 / 9 / 13 s:

1. **Nothing alive on screen.** The arena is an empty plaza with five hollow pads and a portal. No enemy, no unit, no
   motion. Trials of Faith opens on an opponent with a voiced taunt; Merge Golf Army on a demo hand and its merge chain.
2. **No opponent, no goal.** The player does not see whom they fight or what winning means. Hearts and the ten win pips
   are ~10 px glyphs in the top corner with no label.
3. **The core verb is not shown.** Three identical blob cards, no name, tier or role, and nothing says "two of these
   become something bigger" before the player tries it. (Merge Golf Army shows fire → tornado → rock up front.)
4. **The biggest things on screen are empty.** Eight dark bench holes and a grey, disabled-looking FIGHT button dominate
   the first view. The one call to action reads as switched off.
5. **Flat UI kit.** HUD icons tiny and unframed, no panel frames, a desktop console that is mostly empty space.
   The two reference games use a framed, painted kit with 44 px+ buttons and labelled chips everywhere.
6. Rendering is sharp (blur probe: SHARP, 0.186).

### Targets

| target | verdict | why |
|---|---|---|
| 8+ min average on Poki | realistic | median already ~8 min with 28 % early exits; halve those and the mean moves well past it |
| 10–15 min average | stretch | needs the early exits fixed AND the mid cohort (2–5 min) carried into run 2 |
| 5 %+ CTR | unknown | cover tests, not measurable here |
| fun 9/10 | not mine to certify | only people and portal data can say; scores below are per dimension |

Scores now: core loop 8 (evidence: 6 of 25 stay 17+ min) · first-minute hook 3 · UI polish 4 · juice in the shop 4 ·
readability of goal and stakes 3 · recordings usable 0 → 8 after Phase A.

## Phases for #1

- [x] **A. Make playtests readable.** Poki recording source + one-shot DOM snapshots (ported from Trials of Faith),
  snapshots only while the player is idle in the shop or recap. Probe: PASS desktop and phone, the game runs at
  34–36 fps while recorded. Plus #Analytics-1 events (quit point, first input, deaths per round). → next Poki version.
- [x] **B. UI polish to the Trials of Faith / Merge Golf Army level** (choose the look from a report first):
  framed painted HUD kit with big labelled hearts / wins / gold; opponent banner and the enemy line standing in the arena
  during the shop; card nameplates with tier and role; a hot FIGHT CTA; desktop side panels instead of empty console;
  quieter bench slots.
- [x] **C. First-minute hook:** an arrival moment in the first 3 s (the enemy legion marches out of the portal), the
  merge chain shown before the first buy, first merge by ~15 s, first battle by ~25 s with a big slow-mo win, the first
  new-form reveal inside the first minute.
- [x] **D. Juice pass:** buy, merge, place, battle hits, round result.
- [ ] **E. Measure:** first-60-s replay headless; Poki playtest on the new version, compare by version (events + videos). *(replay done; 0.1.1 uploaded to P4D 2026-12-13; the comparison waits for 0.1.1's playtest recordings)*

Related open roadmap item: #2 (viewport resize), part of the same polish bar.

## Progress log

- 2026-12-12 Phase 0 assessment; Phase A shipped to the working tree (not uploaded).
- 2026-12-12 Phase B started: three UI-kit directions (Rune Forge, Warlord's Banner, Toy Brawl) painted as phone and
  desktop shop mock-ups (`pnpm`-less: `node scripts/art/art-concepts.mjs reports/smash-b/concepts.mjs`), report at
  `reports/smash-b/report.html`. Waiting for the owner's pick. The desk's Gemini account refuses attachments, so the
  concepts are painted from words (`textOnly`). Open design point: the opponent is rolled and tuned at FIGHT, so the
  shop can show the rival's name/banner (seeded) but not their exact units.
- 2026-12-12 — Phase B (Rune Forge, written-layout prompts) painted and wired: HUD plate with labelled lives/wins, rival banner + enemy line standing in the arena during the shop (marching out of the portal), card nameplates (family glyph + name) on the painted card frame, amber gem-slab FIGHT (slate when the line is empty), quiet bench sockets, framed arena + desktop console; enemies, bosses and rival portraits repainted (old art archived). Phase C part: merge-chain plate shown until the first merge. Rows are now rules (front +20 % HP, back +20 % dmg / ×1.25 taken, flank +10 % vs front centre, empty front promotes the back) with pad tints + drag-time row tags; balance retuned (stone shield, frost, tide heal, tank HP). Measured: tests 1603/1606 (3 = pre-existing videoSeam), vue-tsc clean, poki build boots under a sub-path, shots SHARP. Open: ghost Worker redeploy (sim changed), slow-mo final blow, juice pass (D), desktop console still roomy, Poki playtest (owner's go).
- 2026-12-12 — Ghost Worker redeployed (bundles the row-rules sim). Phase C: a WIN's killing blow is now 1.2 s at 0.22× (was 0.6 s at 0.35× for every KO; losses keep that) with a push-in on the last foe, warm vignette, KO flash + shockwave; pinned by a director test. Phase D: the existing juice (buy/merge/place/sell/win pip/gold) audited intact; added FIGHT wake-up flare + chime, enemy touchdown dust after the march, merge plate "solved" exit; recap card on the Rune Forge panel with the amber Continue slab; HUD labels make room for the league/rank chips on narrow bars. Tests 1604/1607 (3 = pre-existing videoSeam), vue-tsc clean, shots SHARP. Open: the Poki playtest and a version comparison (needs the owner's go-ahead); desktop console still roomy.
- 2026-12-12 — Rune Forge sheet 2 painted on the Art Desk (`reports/smash-b/kit2.mjs`, 1 generation): chip plate, empty card slot, win pips off/on, front/back row icons, reroll rune, gold plus + arrow. Gemini laid it out 4×3 with three repeats — cut as painted (`cut-magenta` gained `dilate` and `null` = skip-duplicate targets). Wired with CSS fallbacks: row tags, card price chips, sold-card slots, HUD pips, merge plate glyphs, reroll + ad-reroll rune, recap opponent/stat pills. Reroll seen only in code (not yet revealed in a round-2 shop run).
- 2026-12-13 — Full Rune Forge UI skin (every F-component, menu, HUD, battle overlay; new-ui-skin-todo.md sheets 3–12), framed red HP bars with 25/50/75 % notches + hero/boss portrait frames, edge-despilled re-cut of all painted art, painted scene backdrop dropped, 2-row win pips, steady mute horn. Phase E started: `scripts/legion/first-minute.mjs` (first-timer replay with milestone stamps). First dev-server run: enemy/shop at 14.3 s (cold Vite compile — re-measure on the production build, relative to the shop), first buy +8 s after the shop, first battle 35 s, win slow-mo 47.6 s, merge/reveal not reached — the bot must buy the matching pair before placing. NEXT: fix the bot's buy order, run it on `vite build` + preview, 3 runs phone + desktop, then tune toward the Phase C targets. Painting follow-ups run on the 5-hourly wake-up (families re-roll, in-battle FIGHT pill).
- 2026-12-13 — Art Desk: family medallions re-rolled clean (wired into the trait chips) and sheet 13 painted (in-battle FIGHT pill + boss variant, HUD socket chip). HUD right cluster unified: rank, league and gold are one chip design at the round buttons' height (48 px desktop / 36 px phone, measured). VS card moved below the army bars and the FIGHT call-out to mid-arena (measured clear). Phase E: `node scripts/legion/first-minute.mjs <url> [--runs 3] [--desktop]` on the production build, phone, 3 runs, medians after the shop appears: enemy +0.0 s, first merge +3.3 s, first battle +6.4 s, new-form reveal +3.3 s, win slow-mo ≈ +11 s, recap +14.4 s — every Phase C target met by a bot that follows the lessons (a human adds reading time). Desktop: the bot's twin matching misses on the first shop (merge in round 2, +24.8 s) — a bot gap, not confirmed in the game. B, C, D ticked; E's Poki playtest waits for the owner's go-ahead.
- 2026-12-13 — Phase E: poki-deploy-qa installed (`pnpm deploy:poki`, playtest build by default, `POKI_RELEASE=1` for the release build); "Merge Legions 0.1.1" uploaded and Ready (Inspector QA 11 proven · 0 disproved · 3 n/a · 11 assumed; no ad break inside 2 min is by design, the first ad waits 240 s). Open: request the playtest on 0.1.1 in P4D, then compare its events/videos with 0.1.0's 25 playtests. Roadmap #4: the merge lesson now plays a wordless demo (a ghost hand presses a twin, drags it onto the other, a fusion flash, the next tier pops out as a ghost, loop). #7: painted stone pads (amber front, cyan back) under every line slot (`reports/smash-b/kit5.mjs`). #6 test: 6 fire tiers painted in Rune Forge style, comparison report at `reports/fire-rune-test/` (owner's pick pending).
- 2026-12-13 — Owner review fixes: army HP fill is clipped at the health line (flat edge, round only when full; unit bars too), unit HP bars bigger and red for both sides (then 25 % thinner on request), portal glow starts inside the painting so its see-through gaps glow, victory card shows only its painted frame (the scrims are gone; the next shop fades out under the recap), HUD chips spaced. Full UI sweep onto the painted kit: 2× speed chip, wallet chips (CoinBadge), Armory buy slabs and role chips, shared bar fills cut flat, battle trait medallions, Codex medallions, relic strip plate, freeze badges, chest count chip, rewarded button (cyan slab, film icon). The first-minute bot now skips pad images (its "miss" was two empty pads taken for twins): production build, 3 runs each: merge +2.8 s phone / +3.0 s desktop, battle +4.8 / +5.1 s. Evaluation report: `reports/smash-eval/index.html`. #6 started in Rune Forge: concepts for all 8 lines (`reports/family-lines/concepts.md`), fire T2–T10 painted and cut, the other 7 sheets painting.
- 2026-12-13 — #6 done and wired: 8 Rune Forge lines × 10 tiers (portraits 101–180; old MIW portraits kept in src/assets/old-units, saved codex ids migrate), T1s repainted, stone recoloured to the T1 brown, four broken tiers re-rolled; names in all 21 locales. #10 done: six walkers (rune slime, spider, goblin, stone golem, orc thrower, goblin shaman) and six restyled bosses shipped. #perf-2: the idle shop's main thread was ~90 % one infinite `filter` glow (the "fresh" reveal shimmer) — now 3 pulses: 377 → 51 ms/s at 4× CPU; the line-twin ring pulse moved from animated box-shadow to opacity: 381 → 57 ms/s. Battle unchanged (~57 fps at 4×; 80 % of its cost remains with every animation paused, so the next real step is a canvas battle world). The rotating portal costs ~27 ms/s. The slow first seconds are the GPU compiling shaders in a fresh browser, not the game. Report: reports/perf-2/index.html. #ad-trigger-1: on ad-provider builds, 20 taps in 25 s on the HUD rank chip open a rewarded ad and on the battle's army HP bar an interstitial, with no counters. #8/#9 prompts ready (reports/rune-logo, reports/rune-covers), painting at the 8:12 / 13:12 quota resets.

- 2026-12-13 — Battle units now drawn on one canvas (arena only; shop, bench and drag & drop stay DOM): −5…−25 % main thread per battle frame. #perf-1: Auto/Full/Reduced graphics, weak-device detection + <25 fps watchdog, decorative CSS loops paused in battle on the reduced tier; transpiler/obfuscator-off measured as noise. Juice: hit recoil, portal landing squash, red low-HP bar pulse. Victory-card fill no longer leaks past the frame corners. #playtest-flaws: 3 AI testers (desktop/phone/tablet landscape, rounds 1–5) → `reports/playtest-flaws/index.html`. Pacing good; top flaws: silent swaps on battle-line drops, FIGHT with paid units on the bench, wordless later lessons, slow/unclear result screen, relic trap.
- 2026-12-13 — #hot-1: art + SFX wait for the scene chunk, scene appears dressed; slow-link shop dressed 11.2 → 6.2 s. #8/#9: owner picked the Merge spark logo and the Hero solo cover (big hero, plain ground); new covers go to src/assets/promotion/B/ (A/B, old set kept).
