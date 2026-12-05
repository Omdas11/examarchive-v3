/**
 * Tickets — the replacement for the old ai_credits system.
 *
 * The `ticket_ledger` table (migration 0021) is the source of truth for
 * every Ticket balance: a balance is ALWAYS SUM(delta) over a user's
 * ledger rows, never a stored counter. The old `users.ai_credits` column
 * is left untouched (history only); nothing new reads or writes it.
 *
 * Settled prices (2026-12-05):
 * - 1 notes PDF (whole paper) = 5 Tickets; with past-year questions = 8.
 * - 1 solved question paper = 5. Remake 3rd+ = 2 each (first 2 free).
 * - Signup bonus = 5 Tickets, once per user. Launch gift = 5 once per
 *   existing user (one-time script, guarded by the ledger itself).
 * Shop packs (10/₹39, 25/₹79, 50/₹139) are recorded as 'purchase' rows
 * by the shop / Razorpay webhook — not here.
 */
import { getD1 } from "./d1";

/** Tickets granted once to every new signup. */
export const SIGNUP_TICKET_BONUS = 5;

/** Tickets granted once to every pre-launch user (launch gift). */
export const LAUNCH_GIFT_TICKETS = 5;

export type TicketReason =
  | "signup_bonus"
  | "launch_gift"
  | "purchase"
  | "notes_pdf"
  | "notes_pdf_questions"
  | "solved_paper"
  | "remake"
  | "refund"
  | "adjustment";

/**
 * A user's Ticket balance = SUM(delta) over their ledger rows.
 * Positive deltas are grants, negative deltas are spends. A user with no
 * ledger rows has a balance of 0.
 */
export async function getTicketBalance(userId: string): Promise<number> {
  const db = await getD1();
  const row = await db
    .prepare("SELECT COALESCE(SUM(delta), 0) AS balance FROM ticket_ledger WHERE user_id = ?")
    .bind(userId)
    .first<{ balance: number }>();
  return row?.balance ?? 0;
}

/**
 * Insert one ledger row. Returns the new row id (uuid).
 * Callers pass the db they already hold so a grant/spend can sit next to
 * the operation it pays for.
 */
export async function recordTicketTx(
  db: D1Database,
  args: { userId: string; delta: number; reason: TicketReason; ref?: string | null },
): Promise<string> {
  const id = crypto.randomUUID();
  await db
    .prepare(
      "INSERT INTO ticket_ledger (id, user_id, delta, reason, ref, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(id, args.userId, args.delta, args.reason, args.ref ?? null, Math.floor(Date.now() / 1000))
    .run();
  return id;
}

/**
 * Grant the +5 signup bonus exactly once. Idempotent: if the user already
 * has a 'signup_bonus' ledger row, nothing is inserted.
 * Returns true when a bonus was granted, false when already granted.
 */
export async function grantSignupBonus(userId: string): Promise<boolean> {
  const db = await getD1();
  const existing = await db
    .prepare("SELECT id FROM ticket_ledger WHERE user_id = ? AND reason = 'signup_bonus' LIMIT 1")
    .bind(userId)
    .first<{ id: string }>();
  if (existing) return false;
  await recordTicketTx(db, {
    userId,
    delta: SIGNUP_TICKET_BONUS,
    reason: "signup_bonus",
  });
  return true;
}

/** True when the user already has a 'launch_gift' ledger row. */
export async function hasReceivedLaunchGift(userId: string): Promise<boolean> {
  const db = await getD1();
  const row = await db
    .prepare("SELECT id FROM ticket_ledger WHERE user_id = ? AND reason = 'launch_gift' LIMIT 1")
    .bind(userId)
    .first<{ id: string }>();
  return !!row;
}
