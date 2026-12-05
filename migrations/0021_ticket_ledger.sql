-- 0021: ticket ledger — the source of truth for Ticket balances.
-- One row per grant/spend; the balance shown anywhere must equal
-- SUM(delta) over a user's rows. The old users.ai_credits column is NOT
-- deleted (kept for history); nothing new builds on it.
-- Reasons: signup_bonus | launch_gift | purchase | notes_pdf |
-- notes_pdf_questions | solved_paper | remake | refund | adjustment.
-- ref: payment id (purchase) or generation id (spend/refund), nullable.
CREATE TABLE IF NOT EXISTS ticket_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  ref TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ticket_ledger_user_id ON ticket_ledger (user_id);
