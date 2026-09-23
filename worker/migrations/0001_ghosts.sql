-- ─── Ghost service (Merge Legions async PvP) ───────────────────────────────
--
-- Apply to an EXISTING leaderboard database with:
--   npx wrangler d1 migrations apply merge-legions-leaderboard --remote
-- A fresh database gets the same tables from `schema.sql` (`npm run db:init`);
-- every statement is IF NOT EXISTS, so running both is harmless.
--
-- Free-tier accounting (see `src/ghosts.ts` for the per-route numbers): D1
-- counts every index entry a write touches as a written row, and every DELETE
-- as a write. Hence ONE index per table, and a pool that is recycled in place
-- rather than inserted-then-pruned.

-- The pool: at most GHOST_SLOTS_PER_BUCKET rows per (round, bracket) bucket.
-- A post overwrites the poster's own slot in that bucket, else an empty one,
-- else the OLDEST one — an UPDATE of non-indexed columns, one written row, and
-- nothing to delete later. The table is bounded by buckets × slots.
CREATE TABLE IF NOT EXISTS ghosts (
  -- rowid. The PUBLIC ghost id is `<id>.<ver>`.
  id         INTEGER PRIMARY KEY,
  round      INTEGER NOT NULL,
  -- trophyBracket(trophies) = floor(trophies / 25), computed by the Worker.
  bracket    INTEGER NOT NULL,
  -- The poster's anonymous stable id. NEVER returned by any route: a public
  -- id is a public write key.
  player_id  TEXT    NOT NULL,
  -- Random, re-rolled every time the slot is overwritten, so a report against
  -- a ghost id that has since been recycled can never credit the new owner.
  ver        INTEGER NOT NULL,
  name       TEXT    NOT NULL,
  trophies   INTEGER NOT NULL,
  wins       INTEGER NOT NULL,
  lives      INTEGER NOT NULL,
  -- Canonical line code, e.g. `ember3,-,frost1,-,-|meteor,heal` (ghostWire.ts).
  line       TEXT    NOT NULL,
  created_at INTEGER NOT NULL
);

-- The only index: every read is "the rows of these buckets", and neither
-- column ever changes when a slot is recycled, so recycling writes no index row.
CREATE INDEX IF NOT EXISTS idx_ghosts_bucket ON ghosts (round, bracket);

-- Unclaimed Garrison tallies, one row per ghost OWNER. Credited by
-- POST /ghosts/result, deleted (= claimed) by GET /garrison, so the table only
-- ever holds tallies nobody has collected yet.
CREATE TABLE IF NOT EXISTS ghost_garrison (
  player_id  TEXT    PRIMARY KEY,
  defended   INTEGER NOT NULL DEFAULT 0,
  won        INTEGER NOT NULL DEFAULT 0,
  -- When the first uncollected defence landed. Set on insert only, so the index
  -- below is written once per claim cycle, not once per defence.
  created_at INTEGER NOT NULL
) WITHOUT ROWID;

-- Retention: tallies of players who never came back are swept in small batches
-- through this index (GARRISON_RETENTION_MS, 90 days).
CREATE INDEX IF NOT EXISTS idx_garrison_age ON ghost_garrison (created_at);
