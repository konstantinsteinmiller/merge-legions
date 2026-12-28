-- Rows whose score and unit count were set by hand: `POST /score` leaves both
-- alone for these ids (a rename still goes through). Remove the row to unlock.
-- Ids live here and never in the repo: an id is a write key.
CREATE TABLE IF NOT EXISTS score_locks (
  id         TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
) WITHOUT ROWID;
