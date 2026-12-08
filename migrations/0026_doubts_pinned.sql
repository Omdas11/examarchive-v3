-- 0026: Pin questions on the /doubts page (2026-12-08). Pure ADD COLUMN, no data changes.
ALTER TABLE doubts_questions ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0;
