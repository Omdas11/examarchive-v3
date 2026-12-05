-- 0023: AI Notes generations. One row per generation attempt, so spends
-- can be traced to a generation and remakes linked to their parent.
-- kind: 'notes' (whole-paper notes PDF) | 'solved' (solved question paper).
-- tickets_spent: 5 notes, 8 notes+questions, 5 solved, 2 for a 3rd+ remake
-- (first 2 remakes are free, 0 tickets). remake_of: parent generation id.
-- r2_key: R2 object key of the delivered PDF, once generated.
-- status: 'pending' | 'done' | 'failed'.
CREATE TABLE IF NOT EXISTS ai_generations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  paper_code TEXT NOT NULL,
  prompt TEXT,
  include_questions INTEGER NOT NULL DEFAULT 0,
  tickets_spent INTEGER NOT NULL,
  remake_of TEXT,
  remake_count INTEGER NOT NULL DEFAULT 0,
  r2_key TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_generations_user_id ON ai_generations (user_id);
CREATE INDEX IF NOT EXISTS idx_ai_generations_remake_of ON ai_generations (remake_of);
