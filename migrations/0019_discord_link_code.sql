-- 0019: one-time Discord link codes. A member generates a 6-digit code on
-- their profile (logged in as that account) and pastes it in Discord
-- #introductions; the bot binds the code's account to the poster's Discord
-- id, then burns the code. Only the account owner can generate a code for
-- their account, so nobody can link someone else's account to their Discord.
ALTER TABLE users ADD COLUMN discord_link_code TEXT;
ALTER TABLE users ADD COLUMN discord_link_code_expires_at INTEGER;
CREATE INDEX IF NOT EXISTS idx_users_discord_link_code ON users (discord_link_code);
