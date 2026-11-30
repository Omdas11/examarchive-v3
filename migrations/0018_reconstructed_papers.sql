-- 0018: reconstructed question papers (admin-only).
-- Clean, verified FYUG papers rebuilt as markdown from the questions
-- database (fyug-questions-db). One row per paper; md_content holds the
-- full reconstructed paper (frontmatter + sections + question list).
-- Seeded from the 373 clean papers (no flagged rows); the 20 papers with
-- pipe-broken questions and the 9 rescan papers are NOT seeded.
-- The admin page /admin/reconstructed-papers lists these like Browse
-- (department / year / type / semester filters + search) and links each
-- paper to its original PDF via the papers table (course_code + year).
CREATE TABLE IF NOT EXISTS reconstructed_papers (
  paper_code TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  year INTEGER NOT NULL,
  semester TEXT NOT NULL,
  paper_type TEXT,
  programme TEXT NOT NULL DEFAULT 'FYUGP',
  full_marks INTEGER,
  pass_marks INTEGER,
  time TEXT,
  question_count INTEGER NOT NULL,
  md_content TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reconstructed_papers_filters
  ON reconstructed_papers (subject, year, semester, paper_type);
CREATE INDEX IF NOT EXISTS idx_reconstructed_papers_year
  ON reconstructed_papers (year);
