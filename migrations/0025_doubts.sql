-- 0025: Doubts/Q&A page (Phase 1, 2026-12-08). Questions, answers, votes, reports.
--
-- Questions are posted by signed-in users (10-minute cooldown per user,
-- enforced in src/lib/doubts.ts). Answers come from users or from Muse AI.
--
-- Muse-AI convention: AI answers are rows in doubts_answers with
-- is_ai = 1 and user_id = 'muse-ai'. There is NO users row for that
-- sentinel id — user_id is plain TEXT with no foreign key, and every
-- read joins users with a LEFT JOIN and falls back to the display name
-- "Muse AI" when is_ai = 1 (see getDoubtsUserDisplay / listDoubtsAnswers).
-- Do not add a foreign key on user_id: it would reject the sentinel.
--
-- attachments (doubts_questions): a JSON array of
-- {key, name, type, size} — R2 keys under doubts/<questionId>/...
-- (see uploadDoubtsAttachment in src/lib/doubts.ts).
-- status (doubts_questions): 'open' | 'answered' | 'closed'.
-- target_type: 'question' | 'answer'. vote: 1 | -1.
-- Soft deletes use deleted_at (epoch ms); lists exclude deleted rows.
-- 0025: Doubts/Q&A page (Phase 1, 2026-12-08). Questions, answers, votes, reports.
CREATE TABLE IF NOT EXISTS doubts_questions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  paper_code TEXT,
  attachments TEXT,
  upvotes INTEGER NOT NULL DEFAULT 0,
  downvotes INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE TABLE IF NOT EXISTS doubts_answers (
  id TEXT PRIMARY KEY,
  question_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  body TEXT NOT NULL,
  is_ai INTEGER NOT NULL DEFAULT 0,
  upvotes INTEGER NOT NULL DEFAULT 0,
  downvotes INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE TABLE IF NOT EXISTS doubts_votes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  vote INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE(user_id, target_type, target_id)
);
CREATE TABLE IF NOT EXISTS doubts_reports (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  reviewed_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_doubts_answers_question ON doubts_answers(question_id);
CREATE INDEX IF NOT EXISTS idx_doubts_questions_created ON doubts_questions(created_at);
CREATE INDEX IF NOT EXISTS idx_doubts_reports_status ON doubts_reports(status);
