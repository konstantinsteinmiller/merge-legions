# Old balance (before the family-identity rebalance of 2026-12-20)

A snapshot of every number the 2026-12-20 rebalance touches, so it can be
restored if the new one does not click with players or turns out too hard or
unfair.

**Fastest restore:** every file below was unmodified at commit `0fdd32b`
("enemy rebalance, fixing layout issues, leaderboard openable"):

```sh
git show 0fdd32b:src/game/legion/stats.ts      > src/game/legion/stats.ts
git show 0fdd32b:src/game/legion/opponents.ts  > src/game/legion/opponents.ts
git show 0fdd32b:src/game/legion/bots.ts       > src/game/legion/bots.ts
git show 0fdd32b:src/game/legion/director.ts   > src/game/legion/director.ts
git show 0fdd32b:src/game/legion/enemies.ts    > src/game/legion/enemies.ts
git show 0fdd32b:src/game/legion/traits.ts     > src/game/legion/traits.ts
```

The battle sim's `def` (damage reduction) field is new. With the old
`stats.ts` back, every unit's `def` reads as 0 and the sim behaves exactly as
before. The Cloudflare ghost Worker re-simulates fights with these same files,
so redeploy it together with any restore.

---

## Unit stats — `src/game/legion/stats.ts`

`RANK_GROWTH = 2.1` (HP and ATK × 2.1 per rank). Ranged units gain +0.6 range
per rank. `POWER_RANK1 = 50` (every family's rank-1 unit is normalised to the
same power). There was no defense stat.

### Rank-1 stat block per role (`ROLE_BASE`)

| role (family)         | hp  | atk  | attack interval (s) | range | speed | crit |
|-----------------------|-----|------|---------------------|-------|-------|------|
| tank (stone)          | 204 | 9    | 1.2                 | 9     | 9     | 0.05 |
| bruiser (ember)       | 162 | 16   | 1.0                 | 9     | 12    | 0.05 |
| skirmisher (wild)     | 156 | 11.6 | 0.65                | 9     | 16    | 0.08 |
| controller (frost)    | 110 | 12.5 | 1.2                 | 30    | 10    | 0.05 |
| striker (sky)         | 94  | 12.6 | 0.9                 | 36    | 11    | 0.2  |
| healer (tide)         | 110 | 11   | 1.1                 | 28    | 10    | 0.05 |
| caster (curio)        | 104 | 16.6 | 1.3                 | 34    | 10    | 0.05 |
| artillery (void)      | 94  | 19.5 | 1.6                 | 42    | 9     | 0.05 |

`MELEE_RANGE = 9`.

### Family signatures (`unitAbility`, r = rank)

- **ember:** burnFrac 0.2 + 0.03r, burn 3 s. From rank 3, eruption: splash 0.3 + 0.05(r − 3), radius 9, and the splash burns.
- **frost:** slow 1.4 + 0.1r s. From rank 3, a freeze nova every max(5, 7.5 − 0.5(r − 3)) s, radius 11 + r, freeze 0.8 + 0.1r s, nova damage 0.6.
- **stone:** shield (r = 1: 0.12, else 0.1 + 0.07r) of max HP, knockback 1.6 + 0.2r. From rank 4, stun on hit 0.2 s.
- **sky:** crit 0.2 + 0.025r.
- **void:** splash 0.42 + 0.04r, radius 9 + 0.5r. From rank 5, a black hole every 8 s, radius 16, total damage 1.2 × atk.
- **curio:** a chain every 3rd hit (every 2nd from rank 4), jumps 2 + floor((r − 1) / 3), chain damage 0.6, radius 18.
- **tide:** heals the weakest ally by 0.6 + 0.1r × atk. From rank 3, poison 0.12 per stack, max stacks 3 + floor((r − 3) / 2).
- **wild:** regen 0.016 + 0.002r of max HP per second. From rank 3, lifesteal 0.12 + 0.03(r − 3).

## Traits — `src/game/legion/traits.ts`

| family | level 2                                           | level 4                                         |
|--------|---------------------------------------------------|-------------------------------------------------|
| ember  | burnFrac 0.18, 3 s                                | burning foes explode for 0.22 of their max HP, radius 13 |
| frost  | enemy line slowed 8 s                             | freeze nova at 3 s, radius 26, freeze 1.8 s, damage 0.6 |
| stone  | front unit shield = 0.15 × the line's HP          | every unit shield 0.4, knockback 2.5            |
| sky    | +0.1 crit                                         | crits ×3                                        |
| void   | black hole at 1.5 s, radius 15, 1.8 s, damage 0.5 | another every 5 s, damage 1                     |
| curio  | every 2nd hit chains, 2 jumps, 0.5, radius 18     | 3 jumps, radius 22, stun 0.15 s                 |
| tide   | back-row hits heal 0.09                           | poison 0.08 × 3 stacks                          |
| wild   | regen 0.008                                       | the first Wild to fall revives at 0.25 after 1.5 s |

## Opponents and the campaign — `opponents.ts`, `bots.ts`, `director.ts`

- **Rubber band:** `MERCY_AFTER_LOSSES = 2`. After 2 losses in a row a bot was tuned to a narrow win. A ghost on such a round was fought untouched. `SHARPEN_AFTER_WINS = 3`: after 3 wins in a row, bot skill +0.25.
- **Bot skill:** 0.2 + 0.03 × (round − 6) + 0.12 × league + 0.08 (runs ≥ 2), clamped 0.05–0.95. Warm-up bots (rounds 1–4 of later runs) use 0.3.
- **Bands** (`BANDS`, the winner's HP left):
  - showOff win 0.015–0.05
  - ftue1 win 0.45–0.85
  - ftue2 win 0.3–0.9
  - ftue3 loss 0.05–0.25
  - ftue3win win 0.1–0.4
  - ftue4 win 0.2–0.7
  - firstBoss win 0.35–1
  - warmup win 0.25–0.85
  - mercy win 0.05–0.35
- **Bosses:** `bossLevelForRound` = 1 + (round − 5) × 0.22. `BOSS_LEVEL_BONUS = [1.5, 1.9, 1.6, 1.25]` per boss of the run (rounds 5, 10, 15, 20+). `BOSS_LEAGUE_BONUS = 0.05` per league, capped at 0.25.
- **Director:**
  - `HEAT_MAX = 4`, `FATE_MIN_LIVES = 3`, `FATE_IF_WIN_ABOVE = 0.35`, `FATE_BAND = [0.1, 0.2]`
  - `SOFTEN_ABOVE = 0.5`, `SOFTEN_BAND = [0.15, 0.35]`, `TRIM_FLOOR = 0.12`
  - trim cap 0.55 − 0.05 × heat; fate budget 2 (3 from heat 2); fate gap 3 or 4 (P(3) = 0.35 + 0.1 × heat)
- **Regular bots** (rounds ≥ 6, no director tag) fought at their plain skill power. There was no `botPower` multiplier.

### What changed in the campaign (2026-12-20)

| knob | old | new |
|------|-----|-----|
| `MERCY_AFTER_LOSSES` | 2 (ghost on a mercy round untouched) | 1; a mercy round is never a ghost; bosses after a loss (except the first boss) and scripted rounds after round 3 are tuned too, via `mercySide` |
| regular bot power | × 1 | × `botPower(heat)` = 1.08 + 0.07 × heat |
| fate budget per run | 2 (3 from heat 2) | 3 (4 from heat 2) |
| bot skill base | 0.2 | 0.28 |

Simulated (`tests/legion/core/campaignBalance.test.ts`, 12 careers × 6 runs, policy players):

| player | old crown rate, runs 1–6 | new crown rate, runs 1–6 | old losses / new losses (non-boss) |
|--------|---------------------------|---------------------------|-------------------------------------|
| plausible | 75 58 42 50 50 25 % | 100 92 83 75 75 83 % | 36–53 % / 33–46 % |
| expert | 92 92 58 75 58 58 % | 100 100 92 83 100 83 % | 27–52 % / 28–46 % |

The old rules let a weak player lose 3–4 fights in a row and end a run on a
streak. Now a loss is always followed by a narrow win, so runs end on
spread-out losses. To restore only the campaign rules: `git show 0fdd32b:src/game/legion/opponents.ts`
and `git show 0fdd32b:src/game/legion/director.ts`, and drop `'mercy'` from `DirectorTag`.

## Shop — `constants.ts`

10 gold per round, a unit costs 3, a relic 5, a reroll 1. There was no free
reroll: the every-5th-round free reroll (`FREE_REROLL_EVERY`) is new in this
round. Reroll was revealed in run 1 at round 6. It is now revealed at round 4,
in `lessons/revealRules.ts`.

---

# Old balance, round 2 (before the shop economy + spacing pass of 2026-12-20)

A second snapshot, taken before the variable-price shop and the unit-spacing
change. **Fastest restore:** these files were unmodified at commit `32ba271`
("Family identities, a win after every loss, unit stats, painted boss rift"):

```sh
git show 32ba271:src/game/legion/constants.ts > src/game/legion/constants.ts
git show 32ba271:src/game/legion/shop.ts      > src/game/legion/shop.ts
git show 32ba271:src/game/legion/run.ts       > src/game/legion/run.ts
git show 32ba271:src/game/legion/bots.ts      > src/game/legion/bots.ts
git show 32ba271:src/game/bot/policy.ts       > src/game/bot/policy.ts
git show 32ba271:src/game/legion/battle.ts    > src/game/legion/battle.ts
git show 32ba271:src/game/legion/stats.ts     > src/game/legion/stats.ts
git show 32ba271:src/game/legion/traits.ts    > src/game/legion/traits.ts
```

Restoring the economy alone also needs the callers of `goldForRound` /
`unitCost` / `MIN_UNIT_COST` put back (lessons, LessonLab, video seam,
analytics, tests). Redeploy the ghost Worker together with any battle-sim
restore.

## Shop economy — `constants.ts`

- `GOLD_PER_ROUND = 10` every shop, flat for the whole run; unspent gold did
  not carry over (the shop SET gold to 10; it now ADDS that round's income to
  what was saved).
- `UNIT_COST = 3` for every unit card, whatever its rank.
- `RELIC_COST = 5`, `REROLL_COST = 1` (unchanged).
- Bots bought the best card by raw value (no price weighing); the sharp
  reroll needed `gold − 1 ≥ 9`. The trained bot ranked cards by raw score and
  kept `rerollKeep = UNIT_COST` (3) for after a reroll.

## Spacing — `battle.ts` / `stats.ts`

- `MELEE_RANGE = 9`; melee stopped at `reach × 0.92` and stood there.
- Allies were only pushed apart when their bodies overlapped.
- Every unit targeted the nearest foe (sticky by 4), with no crowd penalty.
- Strike lunge in `BattleView.vue`: `f × lg × 0.3`.
- Knockback moved a unit by its raw distance (now × `KNOCK_REACH` 1.25).
- Meteor blast radius `11` (`relics.ts`, now 14).

## Unit stats — `stats.ts`

Base HP before the spacing pass (+11 %, strikers +6 %: fights got shorter once
splash reached spread-out neighbours):
tank 184 · bruiser 152 · skirmisher 158 (atk 11.8) · controller 122 ·
striker 76 · healer 116 · caster 100 · artillery 86.

Area radii (scaled up with the spacing so they still reach a neighbour):
ember eruption `splashRadius = 9`, `splashFrac = 0.3 + 0.05 × (rank − 3)`;
void `splashRadius = 9 + 0.5 × rank`, `splashFrac = 0.42 + 0.04 × rank`,
black hole `holeRadius = 16`; frost nova `novaRadius = 11 + rank`;
curio `chainRadius = 18`.

## Traits — `traits.ts`

| family | old 2-trait | old 4-trait |
|---|---|---|
| ember | burnFrac 0.24 | explodeRadius 13 |
| frost | slowSecs 8 | nova radius 26, dmgFrac 0.8 |
| stone | frontShieldLineFrac 0.15 | — |
| void | hole radius 15, dmgFrac 0.5 | dmgFrac 1 |
| curio | chain radius 18 | chain radius 22 |
| tide | healFrac 0.15 | poisonFrac 0.12 |
| wild | regenFrac 0.008 | reviveFrac 0.25 |

---

# Before the close-fight rebalance of 2026-12-21

The owner played 0.6.3 and said: "I was not losing once, including the boss at round 3." The 2026-12-21 rebalance makes every fight
end close (the winner keeps 1–15 % HP) and plans 3–4 defeats per run: round 3 and the first boss (round 5) in every run, plus 1–2 fate
losses from round 6 on. The values it replaced are below. Every file was unmodified at commit `f81b972` ("Version 0.6.3 (Poki upload)").

| Where | Before | After |
| --- | --- | --- |
| `director.ts` FATE_IF_WIN_ABOVE | 0.35 | 0 (any natural win) |
| `director.ts` FATE_BAND | [0.1, 0.2] | [0.03, 0.15] |
| `director.ts` SOFTEN_ABOVE / SOFTEN_BAND | 0.5 / [0.15, 0.35] | 0.15 / [0.03, 0.15] |
| `director.ts` TRIM_FLOOR | 0.12 | 0.02 |
| `director.ts` trimCap(heat) | 0.55 − 0.05·heat | 0.15 − 0.01·heat |
| `director.ts` fateBudget(heat) | 3, 4 from heat 2 | 1, 2 from heat 2 |
| `director.ts` fate eligible from | run 1: round 6 (5 is the boss); later runs: round 1 | round 6 (FATE_FROM_ROUND) in every run |
| `director.ts` planned losses | none | rounds 3 and 5 of every run (PLANNED_LOSS_ROUNDS, PLANNED_BAND [0.03, 0.12]) |
| `bots.ts` BANDS.ftue1 / ftue2 | win [0.45, 0.85] / [0.3, 0.9] | win [0.06, 0.18] / [0.03, 0.15] |
| `bots.ts` BANDS.ftue3 | loss [0.05, 0.25] | loss [0.03, 0.12] |
| `bots.ts` BANDS.ftue4 / warmup / mercy | win [0.2, 0.7] / [0.25, 0.85] / [0.05, 0.35] | win [0.03, 0.15] each |
| `bots.ts` BANDS.firstBoss | WIN [0.35, 1] (run 1 only) | LOSS [0.03, 0.12] (every run) |
| `bots.ts` r3Variant | A/B by seed hash (loss or win) | always 'loss' |
| `opponents.ts` later bosses | `directed(…, soften=false)` | `directed` (trim and soften) |
| `opponents.ts` warmup top | min(0.85, trimCap + 0.1) | BANDS.warmup |
| `opponents.ts` BOT_POWER_COLD | 1.08 | 0.75 |
| `constants.ts` INCOME_START | 5 | 3 |
| `tuning.ts` TUNE_MAX_POWER | 6 | 16 (the prologue keeps 6) |
| `bots.ts` tuneSide | tuner result as is | plus an outcome guard and band refinement; planned losses get `atkBias` 3/2/1.5/1 (extra damage, knock-out instead of time-up) |

Restore: `git show f81b972:<file> > <file>` for director.ts, bots.ts, opponents.ts, tuning.ts and constants.ts. `atkBias` on
`BattleSideSpec` can stay: absent, it is 1.

## The chevron retune (2026-12-21, after `5fb8df7`)

The owner asked for both middle pads forward (a chevron). The front centre moved 39 → 43, which lifted ember (pair
87 %, four 98 %), dropped frost's four to 48 % and left a lone stone rank 5 beating two rank 4s on just 6 of 10 seeds.
Restore with `git show 5fb8df7:<file> > <file>` for layout.ts, stats.ts and traits.ts.

| Where | Before | After |
| --- | --- | --- |
| `layout.ts` front centre (slot 0) | x 39 | x 43 |
| `stats.ts` ember burn | 0.2 + 0.03·rank | 0.17 + 0.03·rank |
| `stats.ts` stone shield | 0.1 + 0.07·rank | the same, + 0.2 at rank 5 |
| `traits.ts` ember l2 burnFrac | 0.13 | 0.08 |
| `traits.ts` ember l4 explodeFrac | 0.28 | 0.14 |
| `traits.ts` TRAIT5 ember burnFrac | 0.2 | 0.13 |
| `traits.ts` frost l4 dmgFrac | 0.95 | 1.1 |

Measured after: ember pair 76 % · four 91 % · field 51 %; frost four 55 %; stone rank 5 vs 2× rank 4 70 %;
every family inside every band of battle/balance.test.ts.
