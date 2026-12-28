-- One row per player. `id` is an anonymous, client-generated, stable-per-save
-- string — never an account, never a device fingerprint.
CREATE TABLE IF NOT EXISTS scores (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  -- THE score the board is ordered by: this player's BEST WAVE (only grows).
  score      INTEGER NOT NULL,
  -- Flavour shown beside the rank — the tie-break column: highest unit tier.
  flair      INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- The board is always read in exactly this order, and rank is
-- `COUNT(*) WHERE score > ?`, so one index serves both.
CREATE INDEX IF NOT EXISTS idx_scores_rank ON scores (score DESC, updated_at ASC);

-- The materialised top-N, as ONE row of JSON.
--
-- Reading the top 100 as 100 rows would burn 100 of D1's 5M daily row reads per
-- board view — about 50 000 views a day. As a single blob it is one read, and
-- zero on an edge-cache hit.
CREATE TABLE IF NOT EXISTS board_cache (
  id         TEXT PRIMARY KEY,
  json       TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Rows whose score and unit count were set by hand; `POST /score` leaves both
-- alone. Identical to migrations/0002_score_locks.sql.
CREATE TABLE IF NOT EXISTS score_locks (
  id         TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
) WITHOUT ROWID;

-- ─── Ghost service (Merge Legions async PvP) ───────────────────────────────
-- Identical to migrations/0001_ghosts.sql (a test pins the two together). An
-- EXISTING database gets these via `npm run db:migrate`; a fresh one via
-- `npm run db:init` (this file). Every statement is IF NOT EXISTS.
CREATE TABLE IF NOT EXISTS ghosts (
  id         INTEGER PRIMARY KEY,
  round      INTEGER NOT NULL,
  bracket    INTEGER NOT NULL,
  player_id  TEXT    NOT NULL,
  ver        INTEGER NOT NULL,
  name       TEXT    NOT NULL,
  trophies   INTEGER NOT NULL,
  wins       INTEGER NOT NULL,
  lives      INTEGER NOT NULL,
  line       TEXT    NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ghosts_bucket ON ghosts (round, bracket);

CREATE TABLE IF NOT EXISTS ghost_garrison (
  player_id  TEXT    PRIMARY KEY,
  defended   INTEGER NOT NULL DEFAULT 0,
  won        INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_garrison_age ON ghost_garrison (created_at);
