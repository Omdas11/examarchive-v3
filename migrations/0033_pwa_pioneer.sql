-- PWA install gift (Om, 2026-12-17): +50 XP one-time + "App Pioneer"
-- badge on first launch from the home-screen icon while logged in.
-- First 100 claimants get a sequential pioneer number (#1-#100);
-- later claimants keep pwa_pioneer_number NULL (unnumbered badge).
-- Timestamps are epoch milliseconds, matching last_daily_xp_at.
ALTER TABLE users ADD COLUMN pwa_installed_at INTEGER;
ALTER TABLE users ADD COLUMN pwa_reward_claimed_at INTEGER;
ALTER TABLE users ADD COLUMN pwa_pioneer_number INTEGER;
-- Unique backstop against duplicate pioneer numbers; SQLite/D1 allow
-- multiple NULLs in a unique index, so unnumbered claimants are fine.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_pwa_pioneer_number
  ON users (pwa_pioneer_number);
