-- 0028: private paper collections (2026-12-15). Instagram-style Save:
-- a signed-in user saves papers into named collections on their profile.
-- Collections are private to their owner; every API query is scoped by
-- user_id = session user. No foreign keys (matches doubts convention).
CREATE TABLE IF NOT EXISTS user_collections (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS collection_items (
  collection_id TEXT NOT NULL,
  paper_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (collection_id, paper_id)
);
CREATE INDEX IF NOT EXISTS idx_user_collections_user
  ON user_collections(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_collection_items_paper
  ON collection_items(paper_id);
