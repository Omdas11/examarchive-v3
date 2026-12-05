/**
 * Ticket shop packs + idempotent purchase crediting.
 *
 * Packs (one-time, settled 2026-12-05): 10 Tickets Rs 39, 25 Tickets
 * Rs 79, 50 Tickets Rs 139. Amounts are in paise and are the ONLY source
 * of truth for pricing — the create-order and verify routes validate the
 * pack server-side and never trust an amount from the client.
 *
 * Balances and ledger writes live in Agent 1's `src/lib/tickets.ts`
 * (`getTicketBalance` / `recordTicketTx`); this module only adds what the
 * shop needs on top of it. `recordTicketTx` itself is NOT idempotent, so
 * `creditTicketPurchase` checks for an existing ledger row with the same
 * Razorpay payment id (`ref`) before inserting — a payment verified twice
 * (client verify + webhook redelivery) credits exactly once.
 */
import { getD1 } from "@/lib/d1";
import { getTicketBalance, recordTicketTx } from "@/lib/tickets";

export interface TicketPack {
  code: string;
  tickets: number;
  /** Price in paise. */
  amountPaise: number;
}

export const TICKET_PACKS: TicketPack[] = [
  { code: "tickets_10", tickets: 10, amountPaise: 3900 },
  { code: "tickets_25", tickets: 25, amountPaise: 7900 },
  { code: "tickets_50", tickets: 50, amountPaise: 13900 },
];

export function getTicketPackByCode(code: string): TicketPack | null {
  return TICKET_PACKS.find((p) => p.code === code) ?? null;
}

export interface TicketLedgerEntry {
  id: string;
  delta: number;
  reason: string;
  ref: string | null;
  /** Epoch seconds, as stored by ticket_ledger (see lib/tickets.ts). */
  created_at: number;
}

/** Most recent ledger rows for the profile history list (newest first). */
export async function getTicketHistory(
  userId: string,
  limit = 10,
): Promise<TicketLedgerEntry[]> {
  const db = await getD1();
  const { results } = await db
    .prepare(
      "SELECT id, delta, reason, ref, created_at FROM ticket_ledger WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
    )
    .bind(userId, limit)
    .all<TicketLedgerEntry>();
  return results ?? [];
}

/**
 * Credit a verified ticket-pack purchase. Idempotent on the Razorpay
 * payment id: returns `{ credited: false }` (with the current balance)
 * when this payment was already credited, so double delivery never
 * double-grants. Only call after the payment is verified server-side.
 */
export async function creditTicketPurchase(
  db: D1Database,
  args: { userId: string; pack: TicketPack; paymentId: string },
): Promise<{ credited: boolean; balance: number }> {
  const existing = await db
    .prepare("SELECT id FROM ticket_ledger WHERE ref = ? LIMIT 1")
    .bind(args.paymentId)
    .first<{ id: string }>();
  if (existing) {
    return { credited: false, balance: await getTicketBalance(args.userId) };
  }
  await recordTicketTx(db, {
    userId: args.userId,
    delta: args.pack.tickets,
    reason: "purchase",
    ref: args.paymentId,
  });
  return { credited: true, balance: await getTicketBalance(args.userId) };
}
