# Merge Legions — Game Design Document

> **Status:** v1 build spec · 2026-09-23 · source concept: `alternative-concepts.md` §5
> **One-liner:** Draft elementals, merge twins, set your battle line, then watch it fight
> another commander's army. Win ten before your hearts run out.
> **Player fantasy:** "I out-merged a real person."
> **Genre:** async-PvP auto-battler roguelite × Merge Idle War's merge × idle Garrison.
> **Platforms:** web portals (CrazyGames, Poki, Playgama/YouTube Playables, GamePix,
> GameMonetize, GameDistribution, Yandex, itch, Glitch, Wavedash) — **mobile portrait first**.

In GENERAL for all work: Do your work on a high-fidelity basis, don't do just good enough. Make
the interactions feel good, add vfx juice where applicable (optimize to not overload the
CPU/GPU). Don't take shortcuts. The game starts right into the first scene, no main menu. Fully
responsive: all mobile orientations, min portrait 320×658px, tablet and desktop up to fullscreen.
No fixed px where avoidable — use %, vw/vh. Respect safe-area insets. Images are not
selectable/draggable like normal web content but must allow drag and click events for game
logic. Optimize for web-game standards: fast jump into gameplay (hot-path loading), delay
uncritical assets until after first paint. Save ALL state variables in one object named
`merge-legions_state`.

---

## 1. Pillars

1. **One verb you understand in one second** — drag a unit onto its twin. Buying is a tap.
2. **A merge is an event** — squish, confetti, pitch-climbing tick, screenshake, and the
   full-screen reveal the first time a form is ever reached. 50 portraits = a curiosity ladder.
3. **Two speeds on one screen** — hands-on shop (buy, merge, arrange) and hands-off battle
   (watch the line fight). The player rests without leaving.
4. **Stakes without cruelty** — hearts, not game-over screens. The first loss of the first run is
   forgiven; boss rounds never cost a heart; a rewarded Second Chance exists.
5. **Nothing looks like a timer** (MIW's spawn-meter lesson) — the shop is untimed, the player's
   FIGHT tap starts every battle.
6. **Earned complexity** — a first-time player sees 3 cards, a bench, a line and FIGHT. Every
   other control is revealed when it becomes useful, and every new mechanic is taught by a
   **wordless lesson** (§9).

## 2. The run (core loop)

```
 SHOP (10 gold, 3–5 offers) ─► BUY (tap) ─► MERGE twins (drag) ─► ARRANGE the line (5 slots)
      ▲                                                                   │ tap FIGHT
      │                                                                   ▼
 next shop ◄── RECAP (hearts / wins / why) ◄── AUTO-BATTLE vs a bot, a boss or a player's ghost
```

- A **run** ends with the **crown** (10 wins) or when **hearts** reach 0. ≈ 12–16 rounds of
  ~60–80 s → **15–20 min**.
- **Round** = shop phase (untimed) → battle (15–30 s at 1×, 2× toggle) → recap (tap to continue).
- **Gold:** 10 per shop, unspent gold is lost. Unit 3 · relic 5 · reroll 1 · sell refunds `rank`.
- **Hearts:** 5 per run, −1 per loss. Draw = no heart, no win. First-run first loss: forgiven
  ("the heart cracks, then heals"). Boss-round loss: no heart.
- **Boss rounds:** every 5th round (5, 10, 15) — PvE vs a MIW boss + escort. A win counts as a
  win AND grants a free relic. A loss costs nothing.
- **Opponents:** rounds 1–4 are bots (scripted on the first run, §8); boss rounds are bosses;
  from round 6 a real player's ghost when the ghost service is reachable, else a seeded bot.
- **Mid-run persistence:** every action persists. Closing the tab and returning resumes the run
  in its phase ("6 wins, 3 hearts" banner). A battle interrupted by a reload replays from t=0 —
  the sim is deterministic, so the outcome cannot be re-rolled by reloading.

## 3. Units — eight families, fifty forms

`src/game/legion/families.ts` is authoritative. A unit is `{ family, rank }`; its portrait is
`FAMILIES[family].forms[rank-1]` (a MIW fighter tier). Two identical units (same family + rank)
merge into rank + 1. Capstones (max rank) do not merge.

| Family | Role | Attack | Forms (MIW tiers) | Signature |
| :-- | :-- | :-- | :-- | :-- |
| Ember | bruiser | melee | 1 → 10 → 11 → 40 → 46 | burn |
| Frost | controller | ranged (ice) | 2 → 4 → 41 → 44 → 42 | slow, freeze |
| Stone | tank | melee | 3 → 6 → 21 → 23 → 31 → 17 → 32 | shield, knockback |
| Sky | striker | ranged (wind) | 9 → 12 → 16 → 14 → 20 | crits |
| Void | artillery | ranged (shadow) | 7 → 8 → 19 → 43 → 47 → 48 → 49 → 50 | splash, black hole |
| Curio | caster | ranged (cosmic) | 34 → 37 → 38 → 39 → 33 → 36 → 25 → 30 | chain lightning |
| Tide | healer | ranged (water) | 5 → 35 → 22 → 15 → 26 → 28 | heal, poison |
| Wild | skirmisher | melee | 13 → 18 → 27 → 29 → 24 → 45 | regrowth |

- **Starter pool:** Ember, Frost, Stone, Sky. **Unlock order:** Void, Curio, Tide, Wild (by
  trophies / runs, or early with war-chest gold — `profile.ts`).
- **Stats** scale ≈ ×2.1 HP and ×2.1 ATK per rank (a merge is worth more than the pair it ate);
  role shapes the base (tank = HP, bruiser = ATK, …). `stats.ts` is authoritative.
- **Shop ranks — the Recruits ladder:** round 1–2 offer rank 1; up to rank 2 by round 3, rank 3 by
  round 5, rank 4 by round 8, rank 5 by round 11 (`constants.ts` `maxOfferRank`). Price stays 3.
- **Names** come from `battle.codex.names.t<tier>`. Tiers 12–20 are renamed to what the painting
  shows: t12 Pink Songbird, t13 Blue Fae, t14 Star Owl, t15 Ink Drop, t16 Halo Chick, t17 Crystal
  Golem, t18 Moth Sprite, t19 Cosmic Crystal, t20 Elder Owl.
- **Evil variant ("corrupted"):** any fighter on the enemy side of a bot army renders mirrored,
  desaturated, darkened, with a violet rim and red eye-glint (CSS filters on the DOM sprite).
  Real ghosts render mirrored with a crimson rim (they're a person's army, not corrupted).

## 4. Traits (families in the LINE)

2 or 4 units of one family **in the line** switch on a trait (bench units don't count). The
trait chip lights up in the HUD with a family-coloured shimmer that links the units.

| Family | 2 | 4 |
| :-- | :-- | :-- |
| Ember | hits burn | burning enemies explode on death |
| Frost | enemies start slowed | freeze nova at 3 s |
| Stone | front unit starts shielded | every unit shielded + knockback |
| Sky | +crit chance | crits hit ×3 |
| Void | opening black hole | a black hole every 6 s |
| Curio | every 4th hit chains | chains jump further and stun |
| Tide | back row heals | + poison on hit |
| Wild | regrowth | the first fallen Wild sprouts back |

Numbers live in `traits.ts` (battle workstream) and are tuned by the balance sims.

## 5. Relics (the eight shipped skill icons)

Relic offers appear from round 3 (once revealed); 3 relic slots; a boss win grants one free.

| Relic | Effect in battle (as tuned — `relics.ts` `RELIC_NUMBERS`) | Art key |
| :-- | :-- | :-- |
| Meteor | rains 5 meteors on the enemy — **the player may tap it mid-fight** to time it (auto-drops at 6 s) | `meteor-button` |
| Heal | the first time an ally drops below 50%, the whole line heals 20% | `spell-heal` |
| Revive Guard | the first ally to fall rises again with 20% health | `spell-revive` |
| Shield Crest | the front unit taunts every enemy and starts with an extra shield | `spell-defender` |
| Warcry | when the line first strikes, it hits 20% harder for 3 s | `spell-warcry` |
| Legion Call | at 5 s, 3 spectral warriors of the line's main family (one rank below its average, 22% strength) join | `spell-legion` |
| Executioner's Mark | the enemy's strongest unit takes +10% damage and is executed below 12% | `spell-execute` |
| Soul Pact | **shop-only:** drag it onto a unit — your weakest other unit becomes its copy (instant merge material, comebacks) | `spell-pact` |

The concept's numbers (+60% for 8 s, revive at half health, …) were measured to swing an
equal-budget fight far past the ≤ 25% cap (a deterministic sim turns any steady edge into a win),
so the battle workstream tuned every relic to ≈ +4% effective power (21–23% win-rate swing each).

## 6. Battle

- **Deterministic** fixed-step 30 Hz sim (`battle.ts`), seeded (`hash(runSeed, round)`), no
  `Math.random`. Re-simulating the same init + recorded inputs gives the same result bit for bit.
- Side view, player left facing right, opponent mirrored on the right (`layout.ts`). Melee walks
  to contact; ranged holds at range. Targeting: taunt first, else the nearest enemy.
- Uses MIW's VFX 1:1: family projectile / animated flight, impact splitter sheets, damage numbers,
  hit flashes, shatter-on-death, chain bolts, novas, meteors, screenshake.
- **Sudden death** from 30 s (damage ramps), hard stop at 45 s → higher remaining HP% wins,
  exact tie = draw.
- **2× speed** toggle (revealed from the second battle, remembered).
- **Enemy intro:** on FIGHT the portal opens on the right and the opponent's army steps out into
  its start slots (≈1.2 s), a "vs" banner shows its name + trophies, then the fight starts.

## 7. Meta

- **Trophies & leagues:** each round win +1 trophy, the crown +5; a run that ends with fewer
  than 3 wins −2 (never below the league floor). Leagues: Bronze 0 · Silver 30 · Gold 80 ·
  Platinum 150 · Diamond 250 · Master 400 · Grandmaster 600 · Singularity 900. The league picks
  the arena backdrop and the ghost bracket.
- **War-chest gold** (the persistent wallet, `epic_coins`): earned at run end (per win, crown
  bonus), from achievements, the battle pass, daily rewards and the Garrison. Spent in the
  **Armory** (meta corner, revealed when the chest can first afford an unlock or at the first run
  end): every locked family / relic with its price AND its free route ("or free at 30 trophies",
  "… or after run 2"). Also pays for rewarded placements on coin-mode builds. Never buys power
  inside a run (async PvP must stay fair). It wears the painted CHEST on royal violet everywhere —
  the gold coin is round gold only (art-style §8 "Two currencies").
- **Codex:** the 50 forms by family, silhouettes until discovered. The next undiscovered form
  of the player's most-used family ghosts on the codex button.
- **The Garrison (D1 hook):** the best line of the day defends while you're away. On return:
  "Your Legion defended 23 times and won 16" + gold (+2× rewarded claim). Live tallies come from
  the ghost service; offline/zero-request builds simulate the defences locally against seeded
  bots of the player's bracket (real deterministic battles, capped at 8 h / 24 defences).
- **Achievements, battle pass, daily rewards, leaderboard** — the MIW systems re-pointed at
  legion events (`events.ts` bus). The global leaderboard ranks best trophies.
- **Ghost service:** after every FIGHT the client posts its line (≈100 bytes) keyed by
  (round, trophy bracket); opponents are sampled by the same key. HMAC-signed writes, per-id
  cooldown, origin allowlist (the leaderboard Worker's stack). Deterministic battles let the
  Worker re-simulate reported Garrison results. Zero-request builds (Poki, Yandex, Playgama)
  use seeded bots only.

## 8. First run (FTUE) — scripted, but never feels scripted

| t | Beat |
| :-- | :-- |
| 0 s | Straight into round 1's shop: **3 identical Magma Motes**, 10 gold. The first card breathes; a glowing arc sweeps from it to the bench (lesson `buy`). |
| ~5 s | Two Motes on the bench pulse in sync, a shimmering arc links them (lesson `merge`). Drag → **merge** → full-screen reveal: **Phoenix Sovereign**. |
| ~12 s | An arc sweeps from the Phoenix to the glowing front slot in the arena (lesson `deploy`). FIGHT starts breathing once the line has a unit (lesson `fight`). |
| ~18 s | Portal opens, 2 slimes step out, the Phoenix wins in ~8 s. The first win pip fills with a fly-in (lesson `crownPath`). |
| Round 2 | Frost appears. Two Frost in the line → the trait chip ignites (lesson `trait`). 2× speed pops in during the battle (lesson `speed`). |
| Round 3 | The first relic offer (lesson `relic`). The fight is a **tuned near-miss loss** vs a corrupted Stone front line. The recap shows why wordlessly (their Stone trait chip + shield icon + absorbed number) and the heart cracks — then heals: **forgiven** (lesson `hearts`). |
| Round 4 | A bot tuned to be winnable. |
| Round 5 | First boss (Slime Tower). Winnable for any sane line; a win grants a relic. |
| Round 6+ | Real ghosts when available. Reroll reveals here (run 1). |

Bot tuning uses the deterministic sim: scripted rounds search the opponent's `power` knob so the
fight against the player's ACTUAL line lands in the intended band (clear win / near-miss).

## 9. Wordless lessons & progressive reveal

**Lessons** (`useLessons.ts`, `LessonLayer.vue`) teach one mechanic each, the first time it
matters, with **no text, no dimming, no hand, no modal**: the target breathes (scale 1 → 1.06),
a soft family-coloured halo pulses, and for drag mechanics a luminous dashed arc draws itself from
source to target with a travelling spark and a faint translucent echo of the unit gliding along
it. A lesson waits for ~1 s of hand-idle (never talks over a drag), shows one at a time, retires
the instant the player does the thing (bus event), and never returns once learned. Each lesson
mirrors a sentence into a screen-reader live region (`legionLessons.*`).

| Lesson | Trigger | Visual | Done when |
| :-- | :-- | :-- | :-- |
| buy | shop open, nothing owned | first affordable card breathes + arc card → bench | `buy` |
| merge | two identical units owned | twin-pulse on both + arc between them | `merge` |
| deploy | bench unit + empty line slot | arc bench → front-most empty slot, slot glows | `place` |
| fight | line ≥ 1 unit and (gold < 3 or no free space) | FIGHT breathes with a ring ripple | `fight` |
| arrange | a ranged unit stands in front of a melee one | soft swap arc between them | `move` |
| traitHint | line holds 1 of a family + the shop offers another (from run 1 round 2) | card, line unit and chip pulse in sync; the chip's next pip glows (1/2); arc card → free line slot | any `traitActive` |
| traitHint4 | line holds 3 of a family + the shop offers a 4th | the same at 3/4 pips, a stronger double glow | `traitActive` level 4 |
| traitOn-<family> | that family's trait switches on (once per family) | the chip's EFFECT glyph (flame, snowflake, shield, crit star, vortex, bolt, droplet+plus, leaf) rises big and settles back in; thread units → chip | auto (3.6 s) |
| traitFx-<family> | that trait first fires in battle (battle tap, once per family) | the effect glyph over the unit it happened to + a thread from the chip to it | auto (2.6 s) |
| rank | a non-discovery merge (a discovery's NEW UNIT label plays the same fusion) | two rows of the old rank's diamonds slide together, the new diamond stamps in, the unit swells | auto (~2 shows) |
| rankOffer | the first rank ≥ 2 card | its diamonds pulse in sync with an owned unit of its family; the card glints | buy of a rank ≥ 2 |
| rankBattle | the first fight with mixed ranks | the strongest unit's diamonds glow at the bell | auto (2.2 s) |
| armory | war-chest gold > 0 and the Armory revealed | the Armory button (the chest) beckons once, ripple + sparks | Armory opened |
| speed | 2nd battle, 3 s in | speed toggle reveal-pops, ring ripple | `battleSpeed` |
| meteor | meteor relic owned, battle live | meteor button breathes, ember sparks | `meteorCast` |
| relic | first relic offer | relic card glints gold, arc → relic strip | `relicBuy` |
| soulPact | Soul Pact offered | arc pact card → best unit | `soulPact` |
| reroll | reroll revealed | reroll button reveal-pops + wiggle | `reroll` |
| sell | sell revealed, bench full | shop area morphs to a coin zone, arc lowest unit → it | `sell` |
| freeze | run 2 (the snowflake itself is there from run 1) | ice glint on the best card's snowflake | `freeze` |
| hearts | first heart lost / forgiven | the heart cracks (shards) then heals / hearts glow | auto |
| crownPath | first win | the win pip fills with a fly-in from the arena | auto |
| boss | first boss round | boss silhouette looms in the portal before the intro | auto |
| benchFull | buy tapped with bench+line full | bench twins pulse, (sell zone if revealed) | `merge`/`sell` |

**Progressive reveal** (`useFeatureReveal.ts`): hidden until earned, then a reveal-pop entrance
and a soft glow until first use.

| Feature | Revealed when |
| :-- | :-- |
| (always) | shop cards, bench, line, FIGHT, hearts, win pips, round gold, settings + mute |
| speed | the 2nd battle starts |
| relics | run 1 round 3 |
| codex | the first discovery reveal ends |
| league | the first round win |
| reroll | run 1 round 6 (after the first boss), or any later run |
| sell | run 2 — or earlier, the first time a buy is blocked by a full bench |
| freeze | always (every shop but the prologue's) |
| achievements | the first achievement unlocks |
| battlePass | the first run ends |
| leaderboard | the first run ends |
| garrison | the first run ends (a Garrison is set) |
| armory | the war chest can first afford an unlock, or the first run ends |
| dailyRewards | the second calendar day played |

## 10. Monetization (playbook Phase 6 rules apply)

- Rewarded **free reroll** — once per shop, max 3 per run, only when reroll is revealed and gold
  < reroll cost.
- Rewarded **Second Chance** (+1 heart) — once per run, offered on the recap of the loss that
  would end the run.
- Rewarded **2× run rewards** on the run-end screen; rewarded **2× Garrison claim**.
- **Interstitials only between runs**, never during the first run, played BEFORE the run-end
  screen appears (world frozen), audio hard-stopped, capped awaits (never-opened ~6 s,
  opened-never-finished ~60 s).
- gameplayStart/Stop from the state machine (shop + battle = play; run-end / modals = stop),
  never from a watcher on a boolean.

## 11. Screen layout (mobile portrait first)

```
┌───────────────────────────────┐  safe-area top
│ ♥♥♥♥♥   ◆◆◆◇◇◇◇◇◇◇ 👑   ⛁ 10  ⚙│  HUD: hearts · win pips → crown · round gold · settings
│ ┌───────────────────────────┐ │
│ │  ARENA (≈40% h)           │ │  shop phase: your line stands in its 5 slots (drop targets),
│ │  line slots  │  fog/portal │ │  trait chips + relic strip overlay the arena's top edge
│ └───────────────────────────┘ │  battle phase: grows to ≈60% h, bench/shop slide down
│  ┌──┐ ┌──┐ ┌──┐ ┌──┐          │
│  └──┘ └──┘ └──┘ └──┘  BENCH   │  2×4 merge grid
│  ┌──┐ ┌──┐ ┌──┐ ┌──┐          │
│  └──┘ └──┘ └──┘ └──┘          │
│ [card][card][card] [relic] ⟳  │  SHOP row (+ reroll when revealed)
│        [   F I G H T   ]      │  thumb zone
└───────────────────────────────┘  safe-area bottom
```

Landscape / desktop: arena left (≈58%), controls column right. Minimum 320×658 portrait; the
Chromebook embed 764×385 must not overlap. Tap targets ≥ 44 px, portraits never < 36 px.
Tap-to-select works everywhere drag does (tap a unit, tap a destination). The dragged unit lifts
above the fingertip so it is never hidden under the thumb. Short haptic ticks on buy / merge /
place where `navigator.vibrate` exists.

## 12. Art

The binding art direction — style, colour language, backdrop composition, VFX, UI and the
review checklist — is [`art-style.md`](art-style.md).

Reused as-is: the 50 fighter portraits, 6 walkers, 6 bosses, projectiles, animated flights,
impact sheets, the 8 skill icons, coin / chest / trophy / portal, 57 SFX. New art is painted by
hand from `art-sheets/PROMPTS-LEGIONS-BACKGROUNDS.md` and dropped into `public/images/legion/`
(keys `legion-*` in `src/game/artCatalogue.ts`) — every slot has a CSS gradient fallback until
the painting lands. Logo: `public/images/logo/` + `public/favicon.ico`.

## 13. Targets & kill criteria

- First merge ≤ 10 s, first battle ≤ 25 s, ≥ 60% finish run 1, ≥ 50% of finishers start run 2,
  average playtime ≥ 15 min, D1 above MIW on the same portal.
- Kill if playtesters can't explain a trait after run 1, or if the first loss makes > 30% quit.
