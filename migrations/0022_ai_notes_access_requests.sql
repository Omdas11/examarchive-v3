-- 0022: AI Notes access requests. Users request access to AI Notes;
-- an admin approves or denies. One row per user (user_id is the key).
CREATE TABLE IF NOT EXISTS ai_notes_access_requests (
  user_id TEXT PRIMARY KEY,
  name TEXT,
  email TEXT,
  requested_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  decided_at INTEGER
);
