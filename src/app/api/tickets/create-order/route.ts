import { NextResponse } from "next/server";

/**
 * POST /api/tickets/create-order — DISABLED 2026-12-12.
 * Ticket sales stopped. Verify/webhook crediting stays dormant for any
 * in-flight payment; ticket_ledger history is kept intact.
 */
export async function POST() {
  return NextResponse.json(
    { error: "Ticket sales have stopped." },
    { status: 410 },
  );
}
