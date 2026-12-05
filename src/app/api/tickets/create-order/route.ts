import { NextResponse, type NextRequest } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import {
  createRazorpayOrder,
  getRazorpayKeysAsync,
} from "@/lib/razorpay-cf";
import { getTicketPackByCode } from "@/lib/ticket-purchases";

/**
 * POST /api/tickets/create-order — create a Razorpay one-time order for a
 * ticket pack. Signed-in users only. The pack is validated server-side
 * against the 3 settled packs (10/25/50 Tickets at Rs 39/79/139); the
 * amount always comes from the server-side pack table, never the client.
 * The order is tagged `notes.kind = "ticket_pack"` so the webhook can
 * distinguish it from a Supporter subscription payment (which has no
 * order at all) and from legacy credit-pack orders (no `kind` note).
 * Returns { keyId, orderId, amount, currency, pack } for Razorpay Checkout.
 * Fails with 503 until RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are set as
 * Worker secrets. No tickets are credited here — only the verify route
 * (after signature + payment checks) or the webhook credits them.
 */
export async function POST(request: NextRequest) {
  const user = await getServerUser().catch(() => null);
  if (!user) {
    return NextResponse.json({ error: "Sign in to buy Tickets." }, { status: 401 });
  }

  let body: { packCode?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const packCode = typeof body.packCode === "string" ? body.packCode : "";
  const pack = getTicketPackByCode(packCode);
  if (!pack) {
    return NextResponse.json({ error: "Invalid ticket pack selected." }, { status: 400 });
  }

  const keys = await getRazorpayKeysAsync();
  if (!keys) {
    return NextResponse.json(
      { error: "Ticket purchases are not set up yet. Please try again later." },
      { status: 503 },
    );
  }

  let order: { id: string; amount: number; currency: string };
  try {
    order = await createRazorpayOrder(keys, {
      amountPaise: pack.amountPaise,
      receipt: `ea_tickets_${user.id.slice(0, 12)}_${Date.now()}`,
      notes: {
        kind: "ticket_pack",
        user_id: user.id,
        pack_code: pack.code,
        tickets: String(pack.tickets),
      },
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to create order" },
      { status: 502 },
    );
  }

  return NextResponse.json({
    keyId: keys.keyId,
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    pack: { code: pack.code, tickets: pack.tickets, amountPaise: pack.amountPaise },
  });
}
