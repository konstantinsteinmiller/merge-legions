# Sound TODO — Merge Legions SFX

Every sound effect Merge Legions can trigger, where it fires, what it plays, and how the set is
made. Music (`public/audio/music/`) is out of scope here.

**State (2026-09-24 sound pass).** All 99 names the Legion code calls ship their own file. None
of them plays a placeholder, and no two names ship byte-identical files. The set is synthesised
from source, mastered to per-category loudness targets and QA'd by measurement:

```
pnpm sfx:legion                 # render + master all 93 files of the Legions set (~1 min)
pnpm sfx:legion hit-fire ui-buy # just these (a prefix takes its variants)
pnpm sfx:skills                 # the 5 arena-skill files (their own script, kept)
pnpm sfx:render                 # new-tier-reveal (its own script, kept)
pnpm sfx:qa                     # measure everything the game calls; exit 1 on any violation
```

All of them need Chrome (`CHROME=…`; the render runs in a PRIVATE headless instance with its own
temp profile and port) and ffmpeg with libvorbis (`FFMPEG=…`, else the `ffmpeg-static` binary).

---

## 1. How the files are made (the house method)

| Piece | File |
| :-- | :-- |
| Synthesis: one kit + one recipe per sound | `scripts/sfx/legion-sfx.html` |
| The set: every name, its category, its target | `scripts/sfx/legion-sfx-manifest.mjs` |
| Render → trim → master → encode → verify | `scripts/sfx/render-legion-sfx.mjs` |
| BS.1770 loudness in JS (K-weighting, gated I, M, S, `event`) | `scripts/sfx/loudness.mjs` |
| Which names the game calls, from where, at what gain | `scripts/sfx/legion-sfx-calls.mjs` |
| QA: levels, peaks, edges, format, size, mix, distinctness | `scripts/sfx/sfx-qa.mjs` |
| Shared Chrome/limiter/encoder helpers (older) | `scripts/sfx/sfx-master.mjs`, `sfx-stats.mjs` |

**One world.** Everything is played by the same small orchestra:
- FM celesta and glass bells carry the magic.
- A saw-stack brass section, war drums and timpani carry the heroics.
- Struck coins and wood are the shop's hands.
- Filtered-noise whooshes, crackles and grains are the elements.

These play in three generated rooms: a tight booth for UI, an arena for the fight and a hall for
the theatre. Craft used: 2-op FM, additive partials (harp, steel, coins, timpani modes), filtered
and swept noise, pitch envelopes on every body, look-ahead limiting, short generated convolution
reverbs, and tanh saturation on the drum, brass and hit buses.

**One key: D major / B minor**, the soundtrack's tonal centre, D. Every pitched element is in it.
Three families are transposed at runtime, on purpose (`src/use/legionSfxPitch.ts`):
- **`merge-pop` and `win-pip`** are tuned on A and contain only A and E (a fifth). The game plays
  them up a D-major-pentatonic ladder: merge ranks 2…8 sound D E F# A B D E (rate 0.67 → 1.50),
  and the ten win pips sound D5 → B6. Only a fifth survives every step of that ladder inside
  D major (D-A, E-B, F#-C#, A-E …).
- **`trait-ignite`** is a D-major chord. The 4-trait plays it a fourth up (G major).
- **`freeze`**: the thaw plays a fourth down. So does the shield-crest `shield-up` and the enemy's
  meteor `ult-cast`.

Everything else plays at pitch 1, except the unpitched hits, which get ±4 % jitter.

**Mastering chain.** Each step is measured, never judged by ear:
1. Render at 44.1 kHz mono.
2. Trim the head to the first sample within 48 dB of the peak, with a 0.5 ms fade-in.
3. Put **1.5 ms of silence** in front. Vorbis smears a transient on sample 0 into a start click,
   measured at |x0| up to 0.05; the pad gives that pre-echo somewhere quiet to land.
4. Trim the tail 10 ms after the last sample within 66 dB of the peak, then apply a cos² fade
   over the last 12 ms and remove residual DC.
5. Gain to the category's `event` target.
6. Limit with a look-ahead limiter, ceiling −1.8 dBFS sample peak. It may use **at most 6 dB** of
   gain reduction. Past that, the sound's crest factor is a design problem: the recipe gets fixed
   and the file is not crushed.
7. Encode Vorbis q4 with bit-exact headers.
8. Decode and re-measure. Loop until the file is within ±0.3 LU of target **and** ≤ −1.0 dBTP.

**Loudness targets.** The metric is `event` loudness: BS.1770 short-term loudness over a window
fitted to the sound's body (onset → the last 50 ms within 20 dB of the loudest 50 ms), clamped to
200 ms … 3 s. ffmpeg's `ebur128` reports no short-term value at all for clips under 3 s. The
200 ms floor, rather than the standard 400 ms momentary, exists because the ear integrates about
200 ms: a 400 ms window under-reads a 100 ms tap by up to 3 dB.

| Category | Target | Members |
| :-- | :-- | :-- |
| ui | −20 LUFS ±1 | taps, buys, places, confirms, deny, reroll, freeze, ticks |
| combat | −18 LUFS ±1 | elemental hits, clashes, shots, casts, impacts, deaths |
| stinger | −16 LUFS ±1 | merges, rewards, fanfares, the battle's theatre |
| kept | their own max-momentary targets | `new-tier-reveal` −15.5 · `skill-*` −16.5 … −18.5 |

The other file specs:
- True peak ≤ −1 dBTP, leading silence < 5 ms, |DC| < 0.001.
- First sample < 0.01 and last 5 ms < −50 dBFS (no clicks).
- Vorbis 44.1 kHz mono.
- ≤ 20 kB per file, or ≤ 36 kB above 1.5 s. Median 7.6 kB.

**The mix is set at the call site.** The in-game level is `E = event + 20·log10(gain)`, and
`sfx-qa.mjs` enforces the hierarchy:
- `merge-pop` (−42.1) sits ≥ 3 dB over every frequent combat sound. The loudest of those is the
  shield-crest cast at −46.0; the elemental hits sit at −49.7 … −50.2.
- The reveal (max momentary −38.5) sits ≥ 2 dB over the merge (−45.0).
- Every fanfare (victory −42.3, crown −42.1, defeat −42.0, horn −42.1, league −42.0,
  boss −41.4) sits ≥ 3 dB over the hits.
- The shop's hands stay ≥ 3 dB under the merge: buy −48, place −50.6, tap −52.3, tick −54.

**Distinct.** The frequent sounds are compared pairwise (mel-spectral shape + envelope). No two
families exceed 0.95 similarity; the nearest pair is `clash` ≈ `hit-stone` at 0.945. Within a
family, variants sit ≤ 0.992 (they are siblings, not clones). On top of that, the arena never
repeats a variant back to back and adds ±4 % pitch.

---

## 2. Inventory — every moment, before and after

Before this pass the Legion code could trigger **55 names**. **12** of them played a placeholder
(no file of their own), and **14** shipped a file that was a byte-identical duplicate of another
name. That is 26 of 55 (47 %) not being their own sound. Most of the rest were Merge Idle War
sounds borrowed for a different meaning: a boss roar opened the Garrison report, a unit's death
sound cracked the hearts, a melee clash said FIGHT.

On top of that:
- `merge-pop` was mastered at −43 LUFS, about 25 dB under its neighbours: the core verb was
  nearly silent.
- `clash-4` peaked at +11 dBTP (clipped).
- `win` / `lose` ran 3–5 s with 80–120 ms of dead air in front.
- Several files were 22 kHz or stereo.

After: **99 names, 0 placeholders, 0 duplicates**, all enforced by `pnpm sfx:qa` and
`tests/legionSfxShipped.test.ts`.

Verdicts: **keep** = untouched · **retune** = same design, fixed key/click · **replace** = same
name, new file · **new** = a new name for the moment (the call site now names it).

### Shop — the hands

| Moment | Fires in | Before (what actually played) | Verdict | Now |
| :-- | :-- | :-- | :-- | :-- |
| Pick up / tap-select a unit or card | `useLegionDrag` | `spawn-tick` → placeholder `anchor-swap` | new | `ui-tap` |
| Codex tile, league badge, 2× speed toggle | `LegionCodexModal`, `LeagueBadge`, `LegionArena` | `anchor-swap` / `modal-open` / **silent** | new | `ui-tap` (**call added** on the speed toggle; 2× a fourth up) |
| Denied (can't afford, bench full, FIGHT on an empty line, claim/unlock refused) | `useLegionDrag`, `FightButton`, `RerollButton`, `ShopBar`, `RunEndModal`, `AchievementsModal` | `grid-full` (= `barricade` = `army-full`, byte-identical), `barricade` | new | `ui-deny` |
| Buy a unit | `LegionFxLayer` buy | `coin-pickup` (= `combo-tick`) | new | `ui-buy` |
| Unit lands on the bench | `LegionFxLayer` arrive | `unit-spawn` (MIW, via override slot) | replace | `unit-spawn` |
| Unit lands on the battle line | `LegionFxLayer` arrive | `deploy-land` → placeholder `stone-cut` | replace | `deploy-land` |
| Hop / swap | `LegionFxLayer` move | `unit-move` → placeholder `anchor-swap` | replace | `unit-move` |
| **Merge** | `LegionFxLayer` | `merge-pop` (= `field-merge`, −43 LUFS; pitch `0.85 + 0.07·rank`, between the notes) | replace | `merge-pop` on the in-key rank ladder |
| First time a form is reached | `LegionFxLayer` | `new-tier-reveal` | **keep** | `new-tier-reveal` |
| Sell | `LegionFxLayer` sell | the coin burst's `happy` (MIW) | new | `ui-sell` (coin-burst `sound` option) |
| Reroll | `RerollButton` | `unit-move` → placeholder `anchor-swap` | new | `ui-reroll` |
| Freeze / thaw an offer | `ShopBar` | `frost-nova` → placeholder `crystal-cut` (= `gate-hit`) | new | `freeze` (thaw a fourth down) |
| Relic bought | `LegionFxLayer` relicBuy | `chest-open` → placeholder `level-up` (= `upgrade-buy`) | new | `relic-buy` |
| Soul Pact | `LegionFxLayer` | `skill-soul-pact` (C# + G# bells: G# is outside D major) | **retune** | `skill-soul-pact` (D5 + A5, D-major choir) |
| Trait ignites (shop chip) | `TraitChips` | `ult-ready` (= `reward-continue`) | new | `trait-ignite` (4-trait a fourth up) |
| A control is revealed (reroll, sell, meta buttons…) | `LegionFxLayer` on `featureRevealed` | **silent** | new | `feature-reveal` (**call added** on the bus event) |
| FIGHT pressed | `FightButton` | `wave-start` → placeholder `modal-open`; boss: `boss-incoming`, which the VS then played again 0.3 s later | new | `fight-press` (boss: lower) |

### HUD

| Moment | Fires in | Before | Verdict | Now |
| :-- | :-- | :-- | :-- | :-- |
| A win pip fills | `LegionHud` | `combo-tick` (= `coin-pickup`), pitch `1 + 0.05·i` | new | `win-pip`, climbing D5 → B6 |
| The crown (10th win) | `LegionHud` | `celebration-2` (MIW milestone chest) | new | `crown-fanfare` |
| A heart is lost | `LegionHud` `lifeLost` | `fighter-death` at 0.85 | new | `heart-crack` |
| The first loss forgiven | `LegionHud` `lossForgiven` | `fighter-death` + `rally-revive` → placeholder `celebration-1` (= `fever-start`) | new | `heart-crack` (soft), then `heart-heal` (its bloom lands on the heart's brightness peak) |

### Battle — theatre

| Moment | Fires in | Before | Verdict | Now |
| :-- | :-- | :-- | :-- | :-- |
| The portal opens | `BattleView` mount | `gravity` (= `meteor-impact`) at 1.25 | new | `portal-open` |
| VS banner | `BattleView` intro | `wave-start` → placeholder `modal-open` | new | `vs-whoosh` |
| Boss intro | `BattleView` intro | `boss-incoming` (MIW, override slot), heard twice (FIGHT tap + VS) | replace | `boss-incoming`, once |
| Boss lands | `BattleView` intro | `stone-cut` (MIW) | replace | `stone-cut` |
| **FIGHT!** | `BattleView` onFight | `clash-3` (a melee hit) | new | `fight-horn` |
| KO slow-motion | `BattleView` | `gravity` at 0.6 | new | `slowmo` |
| Sudden death | `BattleView` | `enrage-roar` → placeholder `chainsaw-break` | new | `sudden-death` |
| Victory banner | `BattleView` | `win` (4.8 s, +0.4 dBTP, 120 ms dead air) | new | `victory` (2.1 s) |
| Defeat banner | `BattleView` | `lose` (= `overrun`, 3 s) | new | `defeat` (1.8 s, bittersweet, not bleak) |
| Draw banner | `BattleView` | `barricade` (= `grid-full`) | new | `draw` |
| Recap card: win / boss win | `RecapCard` | `wave-cleared` → placeholder `win` / `boss-death` (= `celebration-3`) | new | `recap-win` (light: the fanfare is still ringing) |
| Recap card: loss / boss loss | `RecapCard` | `lose` / `barricade` | new | `recap-loss` |
| Recap card: draw | `RecapCard` | `dodge` | new | `recap-draw` |
| Recap: free relic | `RecapCard` | `chest-open` → placeholder `level-up` | replace | `chest-open` |
| Continue | `RecapCard`, `RunEndModal`, meta | `reward-continue` (= `ult-ready`) | replace | `reward-continue` |

### Battle — combat

| Moment | Fires in | Before | Verdict | Now |
| :-- | :-- | :-- | :-- | :-- |
| A **family's** hit, melee or ranged | `BattleView` `hit` → `arenaSfx.impact` | melee: `clash-1..5` (sword clashes; `clash-4` clipped at +11 dBTP); ranged: `flesh-hit-1..2` ("wet flesh"), and only on enemy targets | new | `hit-<element>-1..3` by family: ember→fire, frost→ice, stone→stone, sky→wind, tide→water, curio→cosmic, void→shadow, wild→nature |
| A walker's / boss's melee blow | `BattleView` `melee` | `clash-1..5` | replace | `clash-1..5` (blunt whacks) |
| A ranged cast leaves | `arenaSfx.shot` | `unit-shot-1..3` (−41 … −20 LUFS apart) | replace | `unit-shot-1..3` |
| Crit | `BattleView` | `dodge` at 1.3 | new | `crit` |
| Splash, burn-explode, non-ice nova, fire breath, boss death layer | `BattleView` | `explosion-1` | replace | `explosion-1` |
| Frost nova / ice breath | `BattleView` | `frost-nova` → placeholder `crystal-cut` | replace | `frost-nova` (breath a fourth down) |
| Black hole | `BattleView` | `black-hole` → placeholder `gravity` | replace | `black-hole` |
| Chain lightning | `BattleView` | `chain-zap` → placeholder `crystal-cut` | replace | `chain-zap` |
| Heal tick | `BattleView` `heal` | `water-splash` at 1.4 | new | `heal-tick` |
| Tide healing pulse · Heal relic | `BattleView` | `water-splash` · `happy` (the coin shower) | new | `heal-wave` |
| Shield pops · Shield Crest | `BattleView` | `barricade` | new | `shield-up` (crest a fourth down, louder) |
| Frozen / stunned | `BattleView` status | `crystal-cut` / `dodge` | new | `freeze` / `stun` |
| Knockback · ogre dies · boss slam | `BattleView` | `stone-cut` | replace | `stone-cut` |
| Enemy / your unit / boss dies | `BattleView` | `enemy-death` / `fighter-death` / `boss-death` (= `celebration-3`) | replace | same names, new files |
| Boss slam tell · breath tell | `BattleView` | `enrage-roar` → placeholder `chainsaw-break` · `gravity` | new | `enrage-roar` · `boss-charge` |
| Boss births a slime | `BattleView` summon | `deploy-land` → placeholder `stone-cut` | new | `slime-birth` |
| Revive (Revive Guard, Wild regrowth) | `BattleView` revive | `rally-revive` → placeholder `celebration-1`, **plus** Revive Guard's `celebration-2` on the same beat | replace | `rally-revive`, once (the relic's duplicate call removed) |
| Legion Call | `BattleView` | `skill-legion-call` **twice** on one beat (relic + summon); A minor with a C-natural bell | **retune** | once; B-minor choir, bells D5 F#5 B5 (timing kept) |
| Warcry · Mark · Execute | `BattleView` | skill files | **keep** (1.5 ms pad: Mark started on a click) | same |
| Meteor ready · cast · impact | `BattleView` | `ult-ready` (= `reward-continue`) · `ult-cast` → placeholder `gravity` · `meteor-impact` (= `gravity`) | replace | same names, new files |
| Trait ignites (battle) | `BattleView` | `level-up` (= `upgrade-buy`) | new | `trait-ignite` |

### Meta

| Moment | Fires in | Before | Verdict | Now |
| :-- | :-- | :-- | :-- | :-- |
| Garrison report opens | `GarrisonReportModal` | `boss-incoming` (a boss roar) | new | `garrison-report` (distant horn call) |
| Tally / trophy count-up | Garrison, `RunEndModal` | `combo-tick` (= `coin-pickup`) | replace | `combo-tick` |
| Coins awarded (claims) | `spawnCoinExplosion` | `happy` at 0.08 | replace | `happy` (coin shower) at 0.035 |
| Doubled reward · Second Chance | Garrison, `RunEndModal`, `SecondChanceOffer` | `celebration-1` (= `fever-start`) | replace | `celebration-1` (bonus glissando) |
| Run ends with the crown | `RunEndModal` | `celebration-2` + `win` 450 ms later (two fanfares stacked) | new | `crown-fanfare`, once |
| Run ends without it | `RunEndModal` | `lose` (a defeat sting on a good run) | new | `run-end` (a proud IV–V–I) |
| League promotion | `LeagueBadge`, `RunEndModal` | `level-up` (= `upgrade-buy`) | new | `league-up` |
| Unlock cards flip | `RunEndModal` | `anchor-swap` | new | `card-flip` |
| Early unlock bought | `RunEndModal` | `level-up` + the coin burst's `happy` | new | `relic-buy` (burst silent) |
| A modal opens | `FModal` | `modal-open` (MIW) at 0.07 | replace | `modal-open` at 0.04 |
| Achievement / battle-pass toast | `MetaButtons` | `reward-continue` | replace | same name |

---

## 3. The set — one line each

**UI (−20).**
- `ui-tap`: a wooden "tok" with a small A5 ping.
- `ui-deny`: two soft rubbery bonks falling D4 → B3 (a friendly no).
- `ui-buy`: two coins clink, a whoosh carries the card, A5 → D6 glints.
- `ui-sell`: coins cascade into a leather purse, then a D6 + F#6 cha-ching.
- `ui-reroll`: a card riffle, a spinning "vwoop", a fresh A5/E6 glint.
- `freeze`: ice crystallising; a rising crackle, a "tsk", B5 + F#6 glass, frost tinkles.
- `unit-move`: a light swish.
- `unit-spawn`: a bloop-pop onto the bench, a felt thump, a faint D6.
- `deploy-land`: the stage's hollow wooden "clock", a cloth-soft dust puff, a D6 settle.
- `modal-open`: a panel sweeps in and lands on an open D5 + A5.
- `reward-continue`: "ding-ding", A5 → D6.
- `combo-tick`: a woodblock "tok" for count-ups.
- `card-flip`: a fwip, a slap, a D6 glint.
- `coin-pickup`: a clink and a smaller clink.
- `fight-press`: a chunky thunk and a blade leaving its sheath.
- `feature-reveal`: a pop and a D-pentatonic sparkle up to B6.

**Moments (−16).**
- `merge-pop`: a rubbery squish-pop, the fusion thump, an A5 + E6 + A6 bell, climbing by rank.
- `trait-ignite`: a flame catching, a shimmer rising into a D-major chord with brass.
- `relic-buy`: coin and whoosh swelling into the socket's clunk, B-minor-add9 glass.
- `chest-open`: latch clicks, the lid creaks, a D-major burst of treasure over a soft "aah".
- `win-pip`: a gem-slot ding on A5.
- `crown-fanfare`: a brass "ta-ta-ta" pickup into a D-major tutti with timpani, crash, bells and choir.
- `heart-crack`: a ceramic snap with weight, then its shards falling.
- `heart-heal`: a harp rising D5 → D6 into a warm D-major bloom and an "ooh".
- `league-up`: a whoosh up, a brass arpeggio D4 → F#5 onto a shining D chord.
- `garrison-report`: a distant horn call A3 → D4 over war drums.
- `happy`: a warm D chord and a shower of coins.
- `celebration-1`: a celesta glissando onto a bright chord, a few coins.
- `run-end`: a noble G → A → D cadence (proud, done).

**Theatre (−16).**
- `portal-open`: a swirling, rising vortex, a low "vwom", B-minor shimmer.
- `vs-whoosh`: a fast whoosh into two blades crossing over a boom.
- `boss-incoming`: BOOM … BOOM, a roar, a B-minor low brass stab, sub.
- `fight-horn`: a D power-chord war horn, drum, crash, the legion's "HUH!".
- `victory`: brass stabs D, D, G, then a high D chord held; timpani, crash, a sparkle run (2.1 s).
- `defeat`: muted brass A4 → F#4 onto a soft B minor with a D-major glint of hope (1.8 s).
- `draw`: two sword-on-shield clangs, an A-sus4 left hanging.
- `recap-win` / `recap-loss` / `recap-draw`: a card whoosh plus a short chime (up / A4→F#4 / D5→E5).
- `boss-death`: a huge boom, rubble, a dying roar, a rising dissipation of glass.
- `sudden-death`: a low gong, a heartbeat "ba-dum" twice, a tense C#/D cluster.
- `slowmo`: a tape-stop whoosh and a sine falling into the sub.
- `ult-ready`: a charged hum swelling on D, then a bright A5 ping ("tap me").

**Combat (−18).** The `hit-*` families come in three variants each.
- `hit-fire`: a fwoosh burst, a thump, an ember crackle.
- `hit-ice`: a crisp "tsshk", shattering tinkles, a crystal ping (F#6 / A6 / B6).
- `hit-stone`: a heavy thud, a knock, crunch and grit.
- `hit-wind`: an airy swish with a little whistle.
- `hit-water`: a falling splash, bloops, droplets.
- `hit-cosmic`: a falling FM zap, a sizzle, a fluttering A6/D7/E7 shimmer.
- `hit-shadow`: a dark "whoomp" sucked in and dropped. The variants tail off differently: a hiss,
  a second smaller drop, or a void-bell.
- `hit-nature`: a fluttering leaf rustle, a seed-pod pop, a twig snap.
- `clash-1..5`: a walker's/boss's blunt whack.
- `unit-shot-1..3`: a soft magical "fwip".
- `crit`: a bright steel "shing" with a punch.
- `stun`: a wobbling boing and birdies.
- `shield-up`: a resonant "vwing" into D5 + A5 glass.
- `heal-tick`: two soft notes, A6 and D7.
- `heal-wave`: a harp glissando over a D-major "aah" and water shimmer.
- `chain-zap`: three jumps of crackling arc.
- `frost-nova`: an icy burst, a big shatter, a cold B-minor glass chord.
- `black-hole`: air sucked in, a sub "vwoomp", a dark swirling drone.
- `explosion-1`: a crack, a low boom, debris.
- `stone-cut`: a huge thud, a crunch, rubble.
- `meteor-impact`: an incoming whistle, a fire boom, a roaring crackle.
- `ult-cast`: a fire catching, then a rising fiery whoosh and a brass swell.
- `enemy-death`: a pop, a puff, a falling bloop, a fizzing dissolve.
- `fighter-death`: a soft whump and a gentle A5 → F#5 sigh.
- `enrage-roar`: a growl.
- `boss-charge`: an inhale over rising energy.
- `slime-birth`: a wet splorch and bubbles.
- `rally-revive`: a golden shimmer into D-major glass bells and an "aah".

**Kept.**
- `new-tier-reveal`: untouched; it was already in D major, with a timing contract.
- `skill-warcry`, `skill-mark`, `skill-execute`: re-rendered only with the 1.5 ms anti-click pad.
- `skill-legion-call`, `skill-soul-pact`: **retuned into the key**, their timing kept.

---

## 4. Timing contracts (visuals are synced to these beats)

| File | Beat | Synced to |
| :-- | :-- | :-- |
| `new-tier-reveal` | bloom at 0.35 s (riser 0–0.35, arpeggio 0.44–1.43, silent by 3.3 s) | `REVEAL_BLOOM_MS` in `useTierReveal.ts`, `TierRevealFx.vue` |
| `skill-legion-call` | bells at 0.34 / 0.46 / 0.58 s | the arena's three portals |
| `skill-soul-pact` | arrival at 0.66 s | the sacrifice reaching the champion |
| `skill-execute` | hit at 0.11 s | the X of the two slashes |
| `heart-heal` | bloom at 0.28 s (played 0.9 s after the crack) | the heart's brightness peak (62 % of 1.9 s) |
| `victory` | the tutti at 0.48 s, main content done by ~1.3 s | the banner; the recap card follows ~1.3 s later |

The reveal, Legion Call and Execute open on deliberate quiet swells (91 / 133 / 26 ms before
−48 dB re peak). The QA reports that lead but doesn't fail it (`softStart` in the manifest):
trimming would move the synced beat.

---

## 5. Replacing a file by hand

Overwrite `public/audio/sfx/<name>.ogg` with a mono 44.1 kHz Vorbis one-shot and run
`pnpm sfx:qa`. It tells you whether the file hits its category target (±1 LU), ≤ −1 dBTP, < 5 ms
lead and clean edges, and whether the mix still holds at the call-site gains. Keep the timing
contracts above. A new name only needs a file (and an entry in `legion-sfx-manifest.mjs` so the
QA knows its category). `SFX_FALLBACKS` in `useSound.ts` is only for names that have **no** file
yet.

---

## 6. Leftovers and notes

- **Legacy files no Legion code calls** (they are still shipped):
  - `win`, `lose`, `celebration-3`, `chainsaw-break`, `obstacle-hit`, `water-splash` and `wood-cut`
    (94 kB) are referenced by nothing any more.
  - `anchor-swap`, `army-full`, `barricade`, `celebration-2`, `crystal-cut`, `dodge`, `fever-start`,
    `field-merge`, `flesh-hit-1/2`, `gate-hit`, `gravity`, `grid-full`, `instant-spawn`,
    `level-up`, `overrun`, `plastic-torn-1/2`, `shrapnel` and `upgrade-buy` (202 kB) are used only
    by the dormant Merge Idle War modules (`BattleArena`, `GameScene`, `MergeGrid`,
    `useEpicGame`, …).
  - Deleting the first group is safe today. The second group can go once those modules are
    removed.
- **SFX vs music.** At default volumes the music plays at `0.6 × 0.125` gain. The current
  `battle-theme.ogg` (−17.8 LUFS integrated) then lands at ≈ −40 LUFS. The loudest SFX moments sit
  at ≈ −42 … −39 (event) and the elemental hits at ≈ −50, before the 0.7 sound-volume default.
  The music therefore sits a little above the SFX moments; that is a balance for the soundtrack's
  mastering / music gain to settle, not this set.
- **Licensing.** Every sound here is original: synthesised from scratch by the Web Audio graphs in
  `scripts/sfx/*.html` (oscillators, generated noise, generated impulse responses). No samples,
  recordings or third-party audio are used. It is free for any commercial use.

---

## 7. QA snapshot (`pnpm sfx:qa --md`, 2026-09-24)

E = event loudness + 20·log10(call-site gain), at the loudest call site. Kept files are judged
on max momentary (`M`).

| name | cat | dur s | I | event | M max | target | TP | lead ms | kB | gain | E |
|:--|:--|:--|:--|:--|:--|:--|:--|:--|:--|:--|:--|
| black-hole | combat | 1.20 | -20.4 | -18.0 | -16.4 | -18 | -5.1 | 2.1 | 10.5 | 0.045 | -44.9 |
| boss-charge | combat | 0.88 | -17.9 | -18.2 | -15.6 | -18 | -1.7 | 1.8 | 10.3 | 0.035 | -47.3 |
| boss-death | stinger | 1.50 | -25.4 | -16.0 | -17.2 | -16 | -2.7 | 0.0 | 18.5 | 0.07 | -39.1 |
| boss-incoming | stinger | 1.70 | -16.9 | -16.2 | -14.1 | -16 | -1.5 | 0.9 | 15.6 | 0.055 | -41.4 |
| card-flip | ui | 0.40 | -22.2 | -20.1 | -22.2 | -20 | -3.5 | 2.0 | 6.2 | 0.035 | -49.3 |
| celebration-1 | stinger | 1.21 | -16.2 | -16.2 | -14.5 | -16 | -1.7 | 1.0 | 14.5 | 0.05 | -42.3 |
| chain-zap | combat | 0.47 | -20.0 | -18.0 | -20.0 | -18 | -1.7 | 0.0 | 8.1 | 0.025 | -50.0 |
| chest-open | stinger | 1.25 | -16.2 | -16.2 | -13.4 | -16 | -1.5 | 0.0 | 14.6 | 0.05 | -42.3 |
| clash-1 | combat | 0.34 | -21.3 | -18.2 | -21.3 | -18 | -1.7 | 0.5 | 5.9 | 0.02 | -52.2 |
| clash-2 | combat | 0.33 | -21.0 | -18.0 | -21.0 | -18 | -1.9 | 0.0 | 5.9 | 0.02 | -52.0 |
| clash-3 | combat | 0.34 | -21.0 | -18.0 | -21.0 | -18 | -2.3 | 0.1 | 5.8 | 0.02 | -52.0 |
| clash-4 | combat | 0.35 | -21.3 | -18.3 | -21.3 | -18 | -1.8 | 0.0 | 5.8 | 0.02 | -52.3 |
| clash-5 | combat | 0.32 | -21.0 | -18.0 | -21.0 | -18 | -1.9 | 0.4 | 5.8 | 0.02 | -51.9 |
| coin-pickup | ui | 0.38 | -23.0 | -20.0 | -23.0 | -20 | -6.6 | 0.0 | 5.5 | 0.04 | -48.0 |
| combo-tick | ui | 0.14 | -23.0 | -20.0 | -23.0 | -20 | -2.3 | 0.5 | 4.3 | 0.02 | -54.0 |
| crit | combat | 0.44 | -21.2 | -18.3 | -21.2 | -18 | -1.7 | 2.0 | 6.5 | 0.025 | -50.3 |
| crown-fanfare | stinger | 2.06 | -16.3 | -16.1 | -13.8 | -16 | -1.8 | 1.7 | 21.7 | 0.05 | -42.1 |
| defeat | stinger | 1.84 | -16.6 | -16.0 | -15.0 | -16 | -1.8 | 0.5 | 15.8 | 0.05 | -42.0 |
| deploy-land | ui | 0.33 | -23.2 | -20.2 | -23.2 | -20 | -3.2 | 0.3 | 6.5 | 0.03 | -50.6 |
| draw | stinger | 1.18 | -17.1 | -16.1 | -14.5 | -16 | -1.6 | 0.1 | 13.4 | 0.045 | -43.1 |
| enemy-death | combat | 0.39 | -21.2 | -18.2 | -21.2 | -18 | -1.7 | 1.6 | 7.9 | 0.022 | -51.3 |
| enrage-roar | combat | 1.04 | -21.0 | -18.0 | -16.5 | -18 | -2.3 | 1.8 | 11.9 | 0.035 | -47.1 |
| explosion-1 | combat | 0.56 | -21.0 | -18.0 | -21.0 | -18 | -4.7 | 0.1 | 8.8 | 0.06 | -42.4 |
| feature-reveal | ui | 0.56 | -22.4 | -20.0 | -21.3 | -20 | -4.6 | 0.5 | 8.0 | 0.04 | -48.0 |
| fight-horn | stinger | 1.34 | -18.4 | -16.1 | -14.2 | -16 | -1.7 | 0.0 | 14.8 | 0.05 | -42.1 |
| fight-press | ui | 0.48 | -21.2 | -20.0 | -21.2 | -20 | -3.7 | 0.0 | 6.8 | 0.045 | -47.0 |
| fighter-death | combat | 0.60 | -22.2 | -18.0 | -20.0 | -18 | -4.4 | 0.9 | 8.6 | 0.03 | -48.5 |
| freeze | ui | 0.75 | -21.2 | -20.1 | -19.6 | -20 | -2.7 | 1.6 | 10.0 | 0.03 | -50.6 |
| frost-nova | combat | 0.82 | -22.3 | -18.3 | -17.8 | -18 | -1.5 | 0.1 | 11.3 | 0.05 | -44.3 |
| garrison-report | stinger | 1.54 | -16.6 | -16.1 | -14.2 | -16 | -2.0 | 0.8 | 14.7 | 0.04 | -44.0 |
| happy | stinger | 1.00 | -18.4 | -16.2 | -13.9 | -16 | -1.5 | 1.0 | 13.0 | 0.035 | -45.3 |
| heal-tick | combat | 0.37 | -21.1 | -18.1 | -21.1 | -18 | -8.4 | 0.0 | 6.2 | 0.016 | -54.1 |
| heal-wave | combat | 1.01 | -19.7 | -18.0 | -17.1 | -18 | -6.1 | 0.9 | 11.9 | 0.045 | -45.0 |
| heart-crack | stinger | 0.74 | -17.6 | -16.3 | -14.6 | -16 | -1.7 | 0.5 | 10.8 | 0.045 | -43.2 |
| heart-heal | stinger | 1.26 | -16.5 | -16.0 | -13.7 | -16 | -2.1 | 0.8 | 12.8 | 0.045 | -42.9 |
| hit-cosmic-1 | combat | 0.37 | -21.2 | -18.2 | -21.2 | -18 | -2.2 | 0.4 | 6.3 | 0.026 | -49.9 |
| hit-cosmic-2 | combat | 0.37 | -21.2 | -18.2 | -21.2 | -18 | -3.6 | 0.1 | 6.4 | 0.026 | -49.9 |
| hit-cosmic-3 | combat | 0.38 | -21.1 | -18.1 | -21.1 | -18 | -2.6 | 0.0 | 6.5 | 0.026 | -49.8 |
| hit-fire-1 | combat | 0.37 | -21.0 | -18.0 | -21.0 | -18 | -1.9 | 1.5 | 7.6 | 0.026 | -49.7 |
| hit-fire-2 | combat | 0.38 | -21.0 | -18.0 | -21.0 | -18 | -1.8 | 0.8 | 7.8 | 0.026 | -49.7 |
| hit-fire-3 | combat | 0.36 | -21.2 | -18.1 | -21.2 | -18 | -1.8 | 0.8 | 7.6 | 0.026 | -49.8 |
| hit-ice-1 | combat | 0.36 | -21.3 | -18.3 | -21.3 | -18 | -1.4 | 0.1 | 6.5 | 0.026 | -50.0 |
| hit-ice-2 | combat | 0.35 | -21.3 | -18.3 | -21.3 | -18 | -1.1 | 0.1 | 6.9 | 0.026 | -50.0 |
| hit-ice-3 | combat | 0.37 | -21.2 | -18.2 | -21.2 | -18 | -2.5 | 0.0 | 6.6 | 0.026 | -49.9 |
| hit-nature-1 | combat | 0.34 | -21.3 | -18.3 | -21.3 | -18 | -1.6 | 0.1 | 7.6 | 0.026 | -50.0 |
| hit-nature-2 | combat | 0.33 | -21.4 | -18.4 | -21.4 | -18 | -1.7 | 0.4 | 7.1 | 0.026 | -50.1 |
| hit-nature-3 | combat | 0.32 | -21.5 | -18.5 | -21.5 | -18 | -1.8 | 0.8 | 7.3 | 0.026 | -50.2 |
| hit-shadow-1 | combat | 0.39 | -21.0 | -18.0 | -21.0 | -18 | -4.1 | 1.7 | 6.4 | 0.026 | -49.7 |
| hit-shadow-2 | combat | 0.40 | -21.0 | -18.0 | -21.0 | -18 | -5.3 | 1.9 | 5.8 | 0.026 | -49.7 |
| hit-shadow-3 | combat | 0.42 | -21.0 | -18.0 | -21.0 | -18 | -3.4 | 1.7 | 5.6 | 0.026 | -49.7 |
| hit-stone-1 | combat | 0.37 | -21.0 | -18.0 | -21.0 | -18 | -2.8 | 0.7 | 6.0 | 0.026 | -49.7 |
| hit-stone-2 | combat | 0.38 | -21.0 | -18.0 | -21.0 | -18 | -2.7 | 0.7 | 6.4 | 0.026 | -49.7 |
| hit-stone-3 | combat | 0.38 | -20.9 | -17.9 | -20.9 | -18 | -2.9 | 0.4 | 6.2 | 0.026 | -49.6 |
| hit-water-1 | combat | 0.38 | -21.1 | -18.1 | -21.1 | -18 | -1.6 | 0.5 | 6.8 | 0.026 | -49.8 |
| hit-water-2 | combat | 0.38 | -21.2 | -18.2 | -21.2 | -18 | -1.6 | 0.5 | 6.6 | 0.026 | -49.9 |
| hit-water-3 | combat | 0.41 | -21.2 | -18.2 | -21.2 | -18 | -3.1 | 0.5 | 6.6 | 0.026 | -49.9 |
| hit-wind-1 | combat | 0.34 | -21.2 | -18.2 | -21.2 | -18 | -2.5 | 2.0 | 6.4 | 0.026 | -49.9 |
| hit-wind-2 | combat | 0.34 | -21.2 | -18.2 | -21.2 | -18 | -2.7 | 2.1 | 6.5 | 0.026 | -49.9 |
| hit-wind-3 | combat | 0.34 | -21.3 | -18.3 | -21.3 | -18 | -2.4 | 1.8 | 6.5 | 0.026 | -50.0 |
| league-up | stinger | 1.59 | -16.1 | -16.0 | -14.2 | -16 | -2.1 | 1.1 | 18.8 | 0.05 | -42.0 |
| merge-pop | stinger | 0.64 | -21.7 | -16.0 | -19.0 | -16 | -2.9 | 0.7 | 8.0 | 0.05 | -42.1 |
| meteor-impact | combat | 0.73 | -22.2 | -18.0 | -20.0 | -18 | -3.7 | 1.1 | 12.5 | 0.05 | -44.0 |
| modal-open | ui | 0.52 | -21.4 | -20.1 | -21.3 | -20 | -4.2 | 3.0 | 7.1 | 0.04 | -48.0 |
| new-tier-reveal | kept | 3.36 | -20.1 | -20.4 | -15.4 | M -15.5 | -2.1 | 91.6 | 30.9 | 0.07 | -43.5 |
| portal-open | stinger | 1.04 | -16.0 | -16.3 | -14.6 | -16 | -2.0 | 1.8 | 12.6 | 0.03 | -46.7 |
| rally-revive | combat | 1.16 | -19.1 | -18.0 | -17.1 | -18 | -2.4 | 2.2 | 13.0 | 0.05 | -44.1 |
| recap-draw | stinger | 0.65 | -16.7 | -16.3 | -15.8 | -16 | -1.7 | 3.5 | 7.6 | 0.035 | -45.4 |
| recap-loss | stinger | 0.76 | -17.2 | -16.2 | -15.3 | -16 | -1.8 | 2.0 | 7.7 | 0.035 | -45.3 |
| recap-win | stinger | 0.72 | -16.6 | -16.2 | -15.7 | -16 | -1.9 | 1.9 | 9.6 | 0.045 | -43.1 |
| relic-buy | stinger | 0.98 | -16.2 | -16.2 | -14.2 | -16 | -1.7 | 0.0 | 10.9 | 0.045 | -43.2 |
| reward-continue | ui | 0.43 | -22.0 | -20.0 | -22.0 | -20 | -9.0 | 0.0 | 6.3 | 0.045 | -46.9 |
| run-end | stinger | 2.29 | -16.1 | -16.1 | -14.2 | -16 | -1.7 | 1.6 | 21.1 | 0.05 | -42.1 |
| shield-up | combat | 0.58 | -21.2 | -18.0 | -20.0 | -18 | -3.0 | 2.5 | 7.4 | 0.04 | -46.0 |
| skill-execute | kept | 1.15 | -20.6 | -18.4 | -19.0 | M -18 | -1.8 | 26.3 | 10.8 | 0.065 | -42.1 |
| skill-legion-call | kept | 2.25 | -21.5 | -21.7 | -16.9 | M -17 | -5.2 | 132.8 | 20.1 | 0.06 | -46.2 |
| skill-mark | kept | 1.25 | -22.4 | -19.5 | -18.6 | M -18.5 | -5.8 | 0.0 | 12.1 | 0.05 | -45.5 |
| skill-soul-pact | kept | 2.35 | -20.7 | -21.5 | -16.5 | M -16.5 | -3.0 | 1.7 | 21.4 | 0.05 | -47.5 |
| skill-warcry | kept | 1.75 | -20.6 | -19.7 | -16.5 | M -16.5 | -3.5 | 1.1 | 16.8 | 0.06 | -44.1 |
| slime-birth | combat | 0.41 | -21.0 | -18.0 | -21.0 | -18 | -4.3 | 0.3 | 5.4 | 0.035 | -47.2 |
| slowmo | stinger | 0.97 | -20.1 | -16.0 | -16.5 | -16 | -4.6 | 1.4 | 10.4 | 0.03 | -46.4 |
| stone-cut | combat | 0.61 | -20.9 | -17.9 | -20.9 | -18 | -2.9 | 0.1 | 8.9 | 0.055 | -43.1 |
| stun | combat | 0.47 | -18.8 | -18.3 | -18.8 | -18 | -1.7 | 0.6 | 7.2 | 0.022 | -51.4 |
| sudden-death | stinger | 1.52 | -18.0 | -16.1 | -14.1 | -16 | -1.7 | 0.8 | 14.0 | 0.045 | -43.1 |
| trait-ignite | stinger | 0.94 | -18.3 | -16.2 | -15.7 | -16 | -1.6 | 1.8 | 11.3 | 0.035 | -45.3 |
| ui-buy | ui | 0.45 | -22.1 | -20.1 | -22.1 | -20 | -7.1 | 0.0 | 7.3 | 0.04 | -48.0 |
| ui-deny | ui | 0.32 | -23.0 | -20.0 | -23.0 | -20 | -7.7 | 0.6 | 5.7 | 0.025 | -52.0 |
| ui-reroll | ui | 0.55 | -20.4 | -20.2 | -20.2 | -20 | -6.2 | 0.0 | 8.7 | 0.035 | -49.3 |
| ui-sell | ui | 0.65 | -23.3 | -20.2 | -20.7 | -20 | -8.9 | 0.0 | 8.7 | 0.04 | -48.1 |
| ui-tap | ui | 0.15 | -23.2 | -20.2 | -23.2 | -20 | -1.6 | 0.2 | 4.6 | 0.025 | -52.3 |
| ult-cast | combat | 0.96 | -18.0 | -18.1 | -16.5 | -18 | -2.5 | 0.8 | 15.0 | 0.05 | -44.1 |
| ult-ready | stinger | 0.76 | -16.7 | -16.3 | -16.3 | -16 | -1.5 | 1.7 | 9.6 | 0.045 | -43.2 |
| unit-move | ui | 0.19 | -23.0 | -20.0 | -23.0 | -20 | -6.3 | 1.2 | 5.4 | 0.025 | -52.0 |
| unit-shot-1 | combat | 0.21 | -21.1 | -18.1 | -21.1 | -18 | -3.4 | 0.0 | 5.4 | 0.012 | -56.5 |
| unit-shot-2 | combat | 0.19 | -21.2 | -18.2 | -21.2 | -18 | -4.5 | 0.0 | 5.5 | 0.012 | -56.6 |
| unit-shot-3 | combat | 0.19 | -21.0 | -18.0 | -21.0 | -18 | -2.8 | 0.1 | 5.4 | 0.012 | -56.5 |
| unit-spawn | ui | 0.20 | -23.0 | -20.0 | -23.0 | -20 | -3.3 | 1.6 | 4.5 | 0.03 | -50.4 |
| victory | stinger | 2.13 | -16.3 | -16.2 | -14.0 | -16 | -1.6 | 1.7 | 23.3 | 0.05 | -42.3 |
| vs-whoosh | stinger | 0.81 | -17.4 | -16.2 | -16.2 | -16 | -1.1 | 3.8 | 10.6 | 0.045 | -43.1 |
| win-pip | stinger | 0.52 | -22.0 | -16.3 | -19.2 | -16 | -2.0 | 0.2 | 7.0 | 0.04 | -44.2 |

```
99 files · 956.8 kB · largest 30.9 kB · median 7.6 kB

Mix (E = event loudness + call-site gain, dB):
  PASS  merge-pop ≥ loudest frequent combat sound + 3 dB   [merge-pop -42.1 vs shield-up -46.0]
  PASS  new-tier-reveal ≥ merge-pop + 2 dB (max momentary)   [reveal -38.5 vs merge -45.0]
  PASS  every fanfare/stinger ≥ loudest frequent combat sound + 3 dB   [quietest victory -42.3 vs shield-up -46.0]
  PASS  the shop's hands ≤ merge-pop − 3 dB   [loudest ui-buy -48.0 vs merge-pop -42.1]

Distinguishable (nearest other family among the frequent sounds; fail > 0.95):
  clash-1          ≈ hit-stone-1      0.945
  hit-stone-1      ≈ clash-1          0.945
  unit-spawn       ≈ hit-stone-1      0.943
  enemy-death      ≈ unit-spawn       0.941
  hit-water-1      ≈ enemy-death      0.928
  hit-shadow-1     ≈ hit-stone-1      0.919
  ui-tap           ≈ unit-spawn       0.911
  ui-deny          ≈ hit-shadow-1     0.890
  variants (fail > 0.995): clash×5 0.991 · hit-cosmic×3 0.909 · hit-fire×3 0.953 · hit-ice×3 0.602 · hit-nature×3 0.947 · hit-shadow×3 0.992 · hit-stone×3 0.990 · hit-water×3 0.949 · hit-wind×3 0.989 · unit-shot×3 0.991

PASS — every check held.
```
