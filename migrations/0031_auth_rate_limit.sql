-- 0031: auth rate-limit counters move KV -> D1 (2026-12-16).
-- Every Google start/callback attempt did a KV put; KV free tier is
-- 1k writes/day account-wide, D1 writes are 100k/day. Key is
-- SHA-256(action + ip), no raw IP stored.
CREATE TABLE IF NOT EXISTS auth_rate_limit (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0
);
