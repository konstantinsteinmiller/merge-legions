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
- [ ] **B. UI polish to the Trials of Faith / Merge Golf Army level** (choose the look from a report first):
  framed painted HUD kit with big labelled hearts / wins / gold; opponent banner and the enemy line standing in the arena
  during the shop; card nameplates with tier and role; a hot FIGHT CTA; desktop side panels instead of empty console;
  quieter bench slots.
- [ ] **C. First-minute hook:** an arrival moment in the first 3 s (the enemy legion marches out of the portal), the
  merge chain shown before the first buy, first merge by ~15 s, first battle by ~25 s with a big slow-mo win, the first
  new-form reveal inside the first minute.
- [ ] **D. Juice pass:** buy, merge, place, battle hits, round result.
- [ ] **E. Measure:** first-60-s replay headless; Poki playtest on the new version, compare by version (events + videos).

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
