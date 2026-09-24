# Leaderboard setup, start to finish

## Current deployment — NOT DEPLOYED YET (2026-09-23)

This Worker now serves **two** features from one deploy and one D1 database:
the global leaderboard (`/top`, `/score`) and the async-PvP **ghost service**
(`/ghosts`, `/ghosts/sample`, `/ghosts/result`, `/garrison` — see
[Ghost service](#ghost-service) below).

**Deployed 2026-09-24.** Worker `merge-legions-leaderboard` at
`https://merge-legions-leaderboard.rodent-race.workers.dev` (account
`rodent.race.app@gmail.com`), D1 `merge-legions-leaderboard` =
`9a83abf8-ce45-4f3e-8682-e78055a32d19` (region EEUR), `schema.sql` + migration
`0001_ghosts` applied, smoke-tested (score, 422 cap, 429 cooldown, ghost post →
sample round trip, garrison) and wiped clean. No `SCORE_SECRET` / `GHOST_SECRET`
set yet. The rename note below is history.

**Rename note.** This repo started as a copy of Merge Idle War, whose Worker is
live as `merge-idle-war-leaderboard` (account `rodent.race.app@gmail.com`, URL
`https://merge-idle-war-leaderboard.rodent-race.workers.dev`, D1
`merge-idle-war-leaderboard` = id `9fbbce39-3226-492e-a931-82d3e9822e87`). The
names here were rewritten to `merge-legions-leaderboard`, but **nothing has been
created or deployed under that name**: the URL in `.env`
(`https://merge-legions-leaderboard.rodent-race.workers.dev`) will only exist
after steps 1–6 below. Until then the live builds' leaderboard and ghost
requests fail and the game falls back (baked board, seeded bots, local
Garrison) — gracefully, but they do fail.

`wrangler.toml` carried MIW's `database_id` after the rename; it is now
`REPLACE_ME` on purpose. **Never paste MIW's id back**: it would point this
game's leaderboard and ghost pool at the predecessor's live production data.
Create a new database (step 3).

| | |
|---|---|
| Worker | `merge-legions-leaderboard` — to be created by step 5 |
| Cloudflare account | the one `wrangler whoami` shows — MIW's is `rodent.race.app@gmail.com`; NOT the `hyperg8` account that hosts the survivalist / tower-siege boards |
| D1 database | `merge-legions-leaderboard` — to be created by step 3 |
| `SCORE_SECRET` / `GHOST_SECRET` | not set (optional, see below) |
| `score` / `flair` | set by the meta workstream (Merge Legions ranks best trophies) |

If the account's `workers.dev` subdomain is not `rodent-race`, change the URL in
`.env` (`VITE_LEADERBOARD_URL`, `VITE_GHOST_URL`) and `DEFAULT_SOURCE` in
`scripts/leaderboard-snapshot.mjs` after step 5.

---

Every command below is run in PowerShell on Windows, from the repo root unless
it says otherwise. `merge-legions` is this game's slug — substitute it everywhere.

Nothing here touches the game's behaviour until step 7: until
`VITE_LEADERBOARD_URL` is set, the client treats the board as "feature off" and
the rank tag simply never appears.

---

## 1. Install the Worker toolchain

The Worker has its own `package.json`, deliberately separate from the game's —
it deploys on its own schedule and shares none of the game's dependencies.

```powershell
cd worker
npm install
```

(`pnpm install` works too. The lockfile it creates is local to `worker/`.)

## 2. Authorise the CLI

```powershell
npx wrangler login
```

A browser tab opens on the account you are already signed into. Click **Allow**.
The terminal then prints `Successfully logged in`. Confirm the account:

```powershell
npx wrangler whoami
```

## 3. Create the database

```powershell
npx wrangler d1 create merge-legions-leaderboard
```

It prints a block like this:

```toml
[[d1_databases]]
binding = "DB"
database_name = "merge-legions-leaderboard"
database_id = "0f2c9a51-....-............"
```

**Copy the `database_id` value** into `worker/wrangler.toml`, replacing
`REPLACE_ME`. That one line is the only edit the file needs.

## 4. Create the tables

```powershell
npm run db:init
npm run db:migrate
```

`db:init` runs `schema.sql` against the **remote** database (the real one, not
the local emulator). Wrangler asks before touching remote data — answer `y`. You
should see four `CREATE TABLE` statements (`scores`, `board_cache`, `ghosts`,
`ghost_garrison`) and three `CREATE INDEX`. `db:migrate` then records
`migrations/0001_ghosts.sql` as applied (every statement in it is
`IF NOT EXISTS`, so re-running it over `schema.sql` changes nothing) — so a
future migration applies in order.

Verify from the dashboard if you like: **Storage & Databases → D1 →
merge-legions-leaderboard → Tables** should now list `scores`, `board_cache`,
`ghosts`, `ghost_garrison` (and wrangler's own `d1_migrations`).

## 5. Deploy

```powershell
npm run deploy
```

On a brand-new account this asks you to register a `workers.dev` subdomain
first — pick anything, it becomes part of the URL. When it finishes it prints:

```
Published merge-legions-leaderboard
  https://merge-legions-leaderboard.<your-subdomain>.workers.dev
```

**That URL is what the game needs.** Keep it.

## 6. Check it is alive

```powershell
$BOARD = 'https://merge-legions-leaderboard.<your-subdomain>.workers.dev'

# The board — empty at this point, which is the correct answer.
Invoke-RestMethod "$BOARD/top"

# Post a fake score and get a rank back.
$body = @{ id = 'testplayer01'; name = 'Tester'; score = 137; flair = 21 } | ConvertTo-Json
Invoke-RestMethod -Method Post -ContentType 'application/json' -Body $body "$BOARD/score"
```

The first returns `entries: {}` / `total: 0`. The second returns
`rank: 1, best: 137, total: 1`, and re-running `/top` now shows the entry.

Sanity-check the guards while you are here — both should be **rejected**:

```powershell
# 422: a score past MAX_SCORE.
$bad = @{ id = 'testplayer01'; name = 'Cheat'; score = 999999999; flair = 3 } | ConvertTo-Json
Invoke-RestMethod -Method Post -ContentType 'application/json' -Body $bad "$BOARD/score"

# 429: two writes for the same id inside the 3 s cooldown — run the good POST
#      above twice in a row.
```

Delete the test row when you are done:

```powershell
npx wrangler d1 execute merge-legions-leaderboard --remote `
  --command "DELETE FROM scores WHERE id = 'testplayer01'"
# The cached blob still holds the old table until BOARD_TTL_MS expires and a
# read rebuilds it (writes no longer rebuild) — clear it to see the change now:
npx wrangler d1 execute merge-legions-leaderboard --remote --command "DELETE FROM board_cache"
```

## 7. Point the game at it

In the repo root, edit `.env`:

```
VITE_LEADERBOARD_URL=https://merge-legions-leaderboard.<your-subdomain>.workers.dev
VITE_LEADERBOARD_SECRET=
```

Vite loads `.env` for **every** build mode, so this one line switches the board
on for all of them. Two consequences worth knowing:

* **You do not need to touch `csp.ts`.** `buildCsp()` reads this same variable
  and folds the ORIGIN into `connect-src` itself, so the policy can never fall
  out of step with the endpoint.
* **The offline portals are the exception.** Poki forbids every external runtime
  request; Yandex's moderators reject third-party storage endpoints found
  anywhere in the bundle. Both build with the URL empty and ship the baked
  snapshot instead — add this line to `.env.poki.local` and `.env.yandex.local`:

  ```
  VITE_LEADERBOARD_URL=
  ```

Now run the game, finish a run, and check the result screen shows the rank
badge. In devtools' Network tab you should see exactly one request to the
Worker: a `POST /score` on a personal record, or a `GET /top` when it is not.

## 8. Ship it

Nothing extra — every `build:*` script picks the variable up from `.env`. To
confirm before uploading, grep the built HTML for the origin; it must be in the
CSP meta tag:

```powershell
Select-String -Path dist\index.html -Pattern "workers.dev"
```

---

## Running it locally (optional)

Useful when changing the Worker itself — no deploys, no remote data:

```powershell
cd worker
npm run db:init:local     # tables in the local emulator
npm run dev               # http://localhost:8787
```

Then set `VITE_LEADERBOARD_URL=http://localhost:8787` in the game's `.env` while
you work. The edge cache is a no-op locally, so every `/top` hits the database —
that is expected and does not reflect production behaviour.

## Signed submissions (optional)

Raises the bar against hand-rolled POSTs. It does not make the board
tamper-proof: the secret ships inside a public bundle, so a determined player
can extract it. The bound in `plausible()` is what actually caps the damage.

```powershell
cd worker
npx wrangler secret put SCORE_SECRET     # paste any long random string
npm run deploy
```

Then put the **same** string in the repo root `.env`:

```
VITE_LEADERBOARD_SECRET=<the same string>
```

Both sides must be set or neither: the Worker only demands a signature when
`SCORE_SECRET` exists, and the client only sends one when
`VITE_LEADERBOARD_SECRET` does. Either order of rollout is safe.

## Locking down origins (optional, later)

`ALLOWED_ORIGINS` in `wrangler.toml` is empty, which allows any origin. That is
the right setting while you are still collecting portal URLs — each portal
serves the game from a different host, and sandboxed iframes send
`Origin: null`, so an early allowlist mostly locks out your own game. Once you
know the real list:

```toml
ALLOWED_ORIGINS = "https://www.crazygames.com,https://html5.gamemonetize.com"
```

Then `npm run deploy` again.

## Watching it in production

* **Live logs:** `npx wrangler tail` (from `worker/`), or the dashboard under
  **Workers & Pages → merge-legions-leaderboard → Logs**.
* **Quota use:** same page, **Metrics**. Watch requests/day (100 k) and D1 rows
  **written**/day (100 k). Reads are effectively free under this design: a view
  costs one row or zero, and a submission three. The fixed ceiling is the two
  materialised rebuilds — the board every `BOARD_TTL_MS` and the histogram every
  `DIST_TTL_MS` — which together are a low tens of thousands of rows a day
  whatever the traffic does.
* **The data:** **Storage & Databases → D1 → merge-legions-leaderboard → Console**
  runs SQL straight from the browser, e.g.
  `SELECT * FROM scores ORDER BY score DESC LIMIT 20;`

## Clearing the rows an unstable identity left behind

If the board holds several rows for the same person — the symptom of a build
that could mint a fresh id per session — the honest fix is to empty it and let
the current build repopulate. The rows cannot be merged reliably.

```powershell
cd worker
npx wrangler d1 execute merge-legions-leaderboard --remote --command "DELETE FROM scores"
# The materialised top-N is a separate row and does not clear itself.
npx wrangler d1 execute merge-legions-leaderboard --remote --command "DELETE FROM board_cache"
```

## The histogram on `/top`, and the baked board

`GET /top` returns the published rows **and** a histogram of every score:

```json
{ "updatedAt": 1757254334067, "total": 2422,
  "entries": [ ... 100 rows ... ],
  "dist": [[134,1],[74,1],[72,1], ...] }
```

`dist` is `[score, howManyPlayersHaveIt]`, ordered score-descending, so the
client can compute the rank this Worker would — `COUNT(*) WHERE score > ?` plus
one — for **any** score, without asking. That is what makes every rank in the
game EXACT: the rows stop at 100, and on a board of thousands almost every
player sits below that cut. Without the histogram the client falls back to
estimating their placing from the published rows and the population count — a
plausible number, but a guess. The player never sees "#100+" either way; the
histogram is what makes the number true.

The histogram is materialised into `board_cache` under the id `dist` and rebuilt
only when that row is older than `DIST_TTL_MS` (one hour). This matters: its
`GROUP BY score` is the one query here that reads every row, so it must never
run per request or on the write path.

### The snapshot

```powershell
pnpm leaderboard:snapshot        # writes data/leaderboard-snapshot.json
```

Every build bakes that file (`vite.config.ts` refreshes it first, skipping if it
was fetched in the last ten minutes so a run of portal builds makes one
request). On Poki and Yandex it IS the leaderboard; everywhere else it is the
bottom rung of the offline ladder. **Commit the JSON** — that is what makes an
offline build reproducible.

Set `LEADERBOARD_SNAPSHOT_URL` to point the refresh at a staging Worker.

---

## Ghost service

Async PvP for Merge Legions (GDD §2 / §7), served by **this same Worker and
database** — one deploy. After every FIGHT the game posts the line it fought
with; from round 6 (never on a boss round) opponents are sampled from lines
other players posted at the same (round, trophy bracket); when a player finishes
a battle against a ghost the result goes back, the Worker **re-simulates** it,
and the ghost's owner is credited in their Garrison ("your Legion defended 23
times and won 16").

| Route | What | Rows read / written |
|---|---|---|
| `POST /ghosts` | one line: round, trophies, wins, lives, ≤ 5 units, ≤ 3 relics, name, player id | ≤ 20 / 1 (2 while a bucket is still filling) |
| `GET /ghosts/sample?round=&bracket=&exclude=` | a random line from the bucket, widening to \|Δround\| + \|Δbracket\| ≤ 2 when sparse; never the requester's own; never a player id | ≤ 20 per bucket tried (healthy pool: ≤ 20; worst case 13 buckets, ≤ 260) / 0 |
| `POST /ghosts/result` | ghost id, outcome, battle seed, both sides, recorded meteor taps → re-simulated, owner credited with the **server's** outcome | 1 / 1 (2 on an owner's first uncollected tally) |
| `GET /garrison?player=&sig=` | defended / won since the last claim, then cleared (claimed) | 1 / 1 (0 / 0 when there is nothing to claim) |

Code: `src/ghosts.ts` (routes + SQL), `src/ghostWire.ts` (validation + signed
messages), `src/ghostSim.ts` (the bundled battle sim), `src/shared.ts` (CORS,
HMAC, ids — shared with the leaderboard). Client: `src/use/useGhosts.ts`
(`installGhostService`, `fetchGarrisonTally`). Tests: `tests/legion/ghost/`
(the Worker's SQL runs against real SQLite with the real migration, and the
re-simulation against the real sim).

### Schema — a ring buffer, not a log

`migrations/0001_ghosts.sql` (also appended to `schema.sql`, pinned identical by
a test):

* **`ghosts`** — at most **20 lines per (round, bracket) bucket**
  (`GHOST_SLOTS_PER_BUCKET`). A post overwrites the poster's own line in that
  bucket, else fills an empty slot, else recycles the **oldest** — an `UPDATE`
  of non-indexed columns: one written row, no index churn, and **nothing ever to
  delete**. The table cannot outgrow buckets × 20, so it needs no pruning; lines
  older than 14 days are simply never served (`GHOST_MAX_AGE_MS`) and are
  overwritten by the next post into their bucket. One index:
  `(round, bracket)`. Public ghost id = `<rowid>.<ver>`; `ver` is re-rolled on
  every overwrite, so a report against a recycled slot is `410 Gone` instead of
  crediting the slot's new owner.
* **`ghost_garrison`** — one row per ghost OWNER with uncollected credits
  (`defended`, `won`, capped at 999 each). `GET /garrison` claims by deleting
  the row (`DELETE … RETURNING`). Retention: tallies nobody came back for are
  swept after 90 days, 200 at a time through the `created_at` index, on ~1 claim
  in 128.

Why this shape: D1 bills every index entry a write touches as a written row and
every `DELETE` as a write, and **rows written** is the free-tier resource that
runs out first. An insert-then-prune log would cost ~4 written rows per line
over its life; the ring buffer costs 1.

### Deploying it

**Fresh database** (nothing deployed yet — the current state): steps 1–6 above
already cover it (`db:init` creates the ghost tables, `db:migrate` records the
migration). Then:

```powershell
cd worker
npm run check      # wrangler deploy --dry-run: proves the bundle builds (see below)
npm run deploy
```

**Existing leaderboard database** (the Worker is live without ghosts):

```powershell
cd worker
npm run db:migrate          # applies migrations/0001_ghosts.sql — answer y
npm run check
npm run deploy
```

`npm run check` must print `Total Upload: ~105 KiB / gzip: ~26 KiB` and no
resolve error. The ghost routes import the game's own pure modules
(`@/game/legion/battle`, `families`, `relics`, `leagues`, …) straight from
`../src`; `wrangler.toml`'s `[alias] "@" = "../src"` makes esbuild resolve
them. The bundle holds ONLY the pure `src/game/legion/*` modules the sim needs
(battle, stats, traits, relics, enemies, families, layout, leagues, rng,
constants) — no Vue, no DOM. If `check` ever reports an unresolvable import, a
module under `src/game/legion/` has grown a non-pure dependency (Vue, the DOM,
`import.meta.env`, an asset) that the Worker cannot bundle.

**Deploy the Worker BEFORE shipping game builds that carry `VITE_GHOST_URL`.**
The client degrades gracefully (a request that fails just means a bot
opponent, then 30 s → 10 min of backoff), but each failure is still a red line
in a portal QA console.

### Secrets (optional — same model as `SCORE_SECRET`)

```powershell
cd worker
npx wrangler secret put GHOST_SECRET     # any long random string
npm run deploy
```

and the same string in the repo root `.env`:

```
VITE_GHOST_SECRET=<the same string>
```

Fallbacks on both sides: the Worker uses `GHOST_SECRET`, else `SCORE_SECRET`;
the client uses `VITE_GHOST_SECRET`, else `VITE_LEADERBOARD_SECRET`. So setting
only the leaderboard pair signs the ghost routes too. The Worker only demands a
signature when it has a secret, so either side may roll out first — but a secret
on the Worker with none in the build means every ghost write is a `401`. The
secret ships in a public bundle: it raises the bar, it does not close the door.
What bounds the damage is server-side: one line per player per bucket, the
capped tally, and the re-simulation (a forged outcome is overruled, not trusted).

### Pointing the game at it

Root `.env` (loads for every build mode):

```
VITE_LEADERBOARD_URL=https://merge-legions-leaderboard.<subdomain>.workers.dev
VITE_GHOST_URL=https://merge-legions-leaderboard.<subdomain>.workers.dev
```

Same Worker, so normally the same URL. `buildCsp()` puts the ORIGIN of both in
`connect-src` (de-duplicated) — no `csp.ts` edit needed. `src/main.ts` installs
the service after mount behind env literals, so on the builds below the branch
folds away; `useGhosts` additionally folds its endpoint to `''` on the Poki /
Yandex / Playgama platform flags, so a forgotten env line still cannot make a
request or leak the hostname.

**Builds that must stay zero-request** — each empties `VITE_GHOST_URL` (and
`VITE_LEADERBOARD_URL`) in its own env file; every opponent there is a seeded
bot and the Garrison simulates its defences locally:

| Build | Why |
|---|---|
| `poki`, `poki-playtest` | Poki forbids every external runtime request |
| `yandex` | moderation rejects third-party storage URLs anywhere in the bundle (CSP tag included — `buildCsp` also skips both origins on Yandex) |
| `playgama` | the same archive ships to YouTube Playables: no external server calls |

Live: default web, `crazy-web`, `game-distribution`, `gamepix`, `gamemonetize`,
`glitch`, `itch`, `wavedash`, `tauri`. Local dev (`.env.development`) is empty
on purpose — a QA profile's lines would become real players' opponents; run
`npx wrangler dev --port 8787 --local` (after `npm run db:init:local` and
`npm run db:migrate:local`) and start the game with
`VITE_GHOST_URL=http://localhost:8787 pnpm dev`.

### Check it is alive

```powershell
$W = 'https://merge-legions-leaderboard.<subdomain>.workers.dev'

# Post a line (text/plain on purpose: that is what the game sends — a
# CORS-simple request, no preflight).
$line = @{ id = 'ghosttest-owner'; name = 'Tester'; round = 7; trophies = 40; wins = 3; lives = 4
  units = @(@{ family = 'ember'; rank = 3 }, @{ family = 'frost'; rank = 1 }, $null, $null, $null)
  relics = @('meteor') } | ConvertTo-Json -Depth 4
Invoke-RestMethod -Method Post -ContentType 'text/plain' -Body $line "$W/ghosts"
#   → ok: True, ghost: <rowid>.<ver>, slot: new

# Sample it as somebody else (bracket = floor(40 / 25) = 1).
Invoke-RestMethod "$W/ghosts/sample?round=7&bracket=1&exclude=ghosttest-rival"
#   → ghost: { id, name: Tester, units, relics, … }  — and no player id anywhere
Invoke-RestMethod "$W/ghosts/sample?round=7&bracket=1&exclude=ghosttest-owner"
#   → ghost: null (never your own)

# The owner's (empty) Garrison.
Invoke-RestMethod "$W/garrison?player=ghosttest-owner"
#   → defended: 0, won: 0
```

Clean up:

```powershell
npx wrangler d1 execute merge-legions-leaderboard --remote `
  --command "DELETE FROM ghosts WHERE player_id LIKE 'ghosttest-%'; DELETE FROM ghost_garrison WHERE player_id LIKE 'ghosttest-%'"
```

### The re-simulation, and its CPU cost

`POST /ghosts/result` replays the battle with `simulateBattle(init, inputs)` —
the same module the client's arena runs (fixed 30 Hz steps, seeded integer
RNG, arithmetic limited to + − × ÷ and `Math.sqrt`, so every engine agrees) —
and credits the owner with the **replayed** outcome. A forged "I lost" is simply
overruled; the response says `agreed: false`. A test pins that the arena's way
of running a battle (`createBattle` + `step(frameDt)` with jittery frame times +
a meteor tap) reproduces `simulateBattle(init, inputs)` over 60 random
matchups, and that the whole route agrees end to end through `index.ts`.

Measured in Node (V8, the engine workerd runs), 2026-09-23:

| | CPU |
|---|---|
| typical battle, warm isolate | ~0.8 ms (p50), 3 ms (p90), 7 ms (p99) over 400 random full-line battles |
| 41 s tank/healer stalemate (1 237 steps), warm | ~2.5 ms |
| first battle in a fresh isolate (JIT warm-up) | ~35–45 ms |

The free plan allows **10 ms of CPU per request**, and Cloudflare documents
per-isolate flexibility for requests that exceed it *infrequently* (a fresh
isolate's first replay is exactly that); only consistent overruns are cut off
with error 1102. If `wrangler tail` ever shows 1102s on `/ghosts/result`, either
move to Workers Paid (30 s CPU default) or switch the replay off:

```toml
# wrangler.toml [vars]
GHOST_RESIM = "off"
```

With it off the reported outcome is trusted, within the caps (a 999-per-claim
tally ceiling, one line per player per bucket, no self-reports).

### Free-tier arithmetic

A 15–20 min run has ~8 ghost rounds (6–9, 11–14, 16…). Per run: ~8 samples +
~8 posts + ~8 reports ≈ **24 Worker requests** and **~16 rows written**; rows
read ~330 with a healthy pool (ring 0 answers), up to ~2 300 when every sample
has to widen. Against the free plan (shared with the leaderboard):

| Allowance / day | Ceiling |
|---|---|
| 100 k Worker requests | **≈ 4 000 runs/day** — the binding one |
| 100 k D1 rows written | ≈ 6 000 runs/day |
| 5 M D1 rows read | ≈ 15 000 runs/day (≈ 2 200 in the sparse worst case) |

Past that, Workers Paid ($5/month) lifts every one of them by orders of
magnitude. The client already saves what it can: ghost POSTs are CORS-simple
(no preflight requests), samples are header-less GETs, posts/reports happen
once per run + round (a reload never repeats them), and after an outage the
client backs off (30 s → 10 min) instead of retrying every fight.

### Watching it

```sql
-- How full is the pool? (D1 → merge-legions-leaderboard → Console)
SELECT round, bracket, COUNT(*) AS lines, MAX(created_at) AS newest
FROM ghosts GROUP BY round, bracket ORDER BY round, bracket;

-- Uncollected Garrison credits
SELECT COUNT(*) AS owners, SUM(defended), SUM(won) FROM ghost_garrison;
```

### Locking down origins — note for the ghost routes

The leaderboard's `ALLOWED_ORIGINS` only shapes the CORS header. The ghost
routes additionally **refuse** (403, before touching the database) any origin
not on a non-empty list, because their POSTs are CORS-simple and a browser
never asks before sending them. Add the literal `null` to the list to keep
admitting sandboxed portal iframes.
