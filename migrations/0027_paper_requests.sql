-- 0027: "Request a paper" feature (2026-12-08). Signed-in paper requests
-- with a moderator workflow: pending -> found -> delivered.
--
-- NOTE: migration 0007 already created a paper_requests table for the
-- public guest form (src/app/api/request-paper/route.ts) with a different
-- shape (course_code / year / department, status DEFAULT 'requested',
-- updated_at nullable) and production holds 84 guest rows in it. This
-- migration therefore EVOLVES that table instead of replacing it:
--   * CREATE TABLE IF NOT EXISTS carries the target schema (applies on
--     fresh databases; a no-op where the 0007 table already exists).
--   * ALTER TABLE adds the four columns the new flow needs (user_id,
--     paper_code, subject, institution). The old guest rows keep NULLs
--     there; the new signed-in flow always sets user_id / paper_code.
--   * The old 'requested' status is backfilled to 'pending' — the two
--     words meant the same thing, and the new flow only uses
--     'pending' | 'found' | 'delivered'. The guest route's INSERT was
--     updated in the same change to write 'pending'.
--   * status keeps its DEFAULT 'requested' on the legacy column; the
--     new lib always inserts an explicit status, so the default is
--     never relied on. updated_at stays nullable for the same reason
--     (legacy rows); new rows always set it.
-- No foreign keys (matches the doubts convention): user_id is plain
-- TEXT so legacy guest rows (NULL user_id) keep working.
-- Status values: 'pending' | 'found' | 'delivered'.
-- 0027: "Request a paper" feature (2026-12-08). Signed-in paper requests.
CREATE TABLE IF NOT EXISTS paper_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  paper_code TEXT NOT NULL,
  paper_name TEXT NOT NULL,
  subject TEXT,
  semester TEXT,
  institution TEXT,
  email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
-- The CREATE TABLE above is the target schema for reference / fresh
-- databases where 0007 did not run first; in practice 0007 always runs
-- before 0027, so the table already exists and the CREATE is a no-op.
-- The ALTERs below are what actually evolve the live table.
ALTER TABLE paper_requests ADD COLUMN user_id TEXT;
ALTER TABLE paper_requests ADD COLUMN paper_code TEXT;
ALTER TABLE paper_requests ADD COLUMN subject TEXT;
ALTER TABLE paper_requests ADD COLUMN institution TEXT;
UPDATE paper_requests SET status = 'pending' WHERE status = 'requested';
CREATE INDEX IF NOT EXISTS idx_paper_requests_created ON paper_requests(created_at);
CREATE INDEX IF NOT EXISTS idx_paper_requests_user ON paper_requests(user_id);
