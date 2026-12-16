-- 0030: one-time MCP linking codes (2026-12-16). Profile generates a
-- 10-minute single-use code (SHA-256 hash only); a client that can
-- store a token redeems it device-style at /api/mcp/link/redeem and
-- receives a bearer token (stored hashed in mcp_api_keys, label
-- 'Linked client', revocable from the profile). ChatGPT cannot use
-- this (OAuth only, no key/code storage) -- docs say so honestly.
-- Wrong attempts are capped per hashed IP; every create/redeem/
-- rejection is audit-logged without codes, tokens or personal data.
CREATE TABLE IF NOT EXISTS mcp_link_codes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  code_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  revoked_at INTEGER,
  redeemed_key_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_mcp_link_codes_user
  ON mcp_link_codes(user_id, created_at);
CREATE TABLE IF NOT EXISTS mcp_link_rate (
  ip_hash TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  last_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS mcp_link_audit (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  event TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mcp_link_audit_created
  ON mcp_link_audit(created_at);
