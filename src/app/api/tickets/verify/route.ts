import { NextResponse, type NextRequest } from "next/server";
import { getD1 } from "@/lib/d1";
import { getServerUser } from "@/lib/auth-cf";
import {
  getRazorpayKeysAsync,
  getRazorpayOrder,
  getRazorpayPayment,
  verifyRazorpaySignature,
} from "@/lib/razorpay-cf";
import {
  creditTicketPurchase,
  getTicketPackByCode,
} from "@/lib/ticket-purchases";

/**
 * POST /api/tickets/verify — confirm a ticket-pack payment after Checkout.
 * Body: { razorpay_order_id, razorpay_payment_id, razorpay_signature }
 * Checks, in order: the payment signature (HMAC-SHA256 of
 * order_id|payment_id, Workers-safe Web Crypto — same scheme as the
 * Supporter verify route), the order fetched back from Razorpay (its
 * notes must say kind=ticket_pack, user_id=this user, and a valid pack
 * code, with the server-side pack amount in INR), and the payment fetched
 * back from Razorpay (captured, for this order, at the pack amount).
 * Only then credits the tickets (ledger reason 'purchase', ref = the
 * Razorpay payment id) via `creditTicketPurchase`, which is idempotent
 * on the payment id — re-verifying an already-credited payment returns
 * success with the current balance and grants nothing twice.
 * A replayed, tampered or mismatched callback fails closed and credits
 * nothing. The webhook credits the same way if this call never runs
 * (e.g. the tab was closed after paying), so either path alone suffices.
 */
export async function POST(request: NextRequest) {
  const user = await getServerUser().catch(() => null);
  if (!user) {
    return NextResponse.json({ error: "Sign in to buy Tickets." }, { status: 401 });
  }

  const keys = await getRazorpayKeysAsync();
  if (!keys) {
    return NextResponse.json(
      { error: "Ticket purchases are not set up yet." },
      { status: 503 },
    );
  }

  let body: {
    razorpay_order_id?: unknown;
    razorpay_payment_id?: unknown;
    razorpay_signature?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const orderId =
    typeof body.razorpay_order_id === "string" ? body.razorpay_order_id : "";
  const paymentId =
    typeof body.razorpay_payment_id === "string" ? body.razorpay_payment_id : "";
  const signature =
    typeof body.razorpay_signature === "string" ? body.razorpay_signature : "";
  if (!orderId || !paymentId || !signature) {
    return NextResponse.json({ error: "Missing payment details." }, { status: 400 });
  }

  const valid = await verifyRazorpaySignature(keys.keySecret, orderId, paymentId, signature);
  if (!valid) {
    return NextResponse.json({ error: "Payment signature did not match." }, { status: 400 });
  }

  // The order is the source of truth for pack + owner + amount: it was
  // created server-side, so a tampered client cannot change the price.
  let order: { amount: number; currency: string; notes?: Record<string, string> };
  try {
    order = await getRazorpayOrder(keys, orderId);
  } catch {
    return NextResponse.json(
      { error: "Could not confirm the order with Razorpay." },
      { status: 502 },
    );
  }
  if (order.notes?.kind !== "ticket_pack") {
    return NextResponse.json({ error: "This order is not a ticket purchase." }, { status: 400 });
  }
  if (order.notes?.user_id !== user.id) {
    return NextResponse.json(
      { error: "This order belongs to another account." },
      { status: 403 },
    );
  }
  const pack = getTicketPackByCode(order.notes?.pack_code ?? "");
  if (!pack) {
    return NextResponse.json({ error: "Invalid order pack." }, { status: 400 });
  }
  if (order.amount !== pack.amountPaise || order.currency !== "INR") {
    return NextResponse.json({ error: "Order amount does not match the pack price." }, { status: 400 });
  }

  let payment: { status: string; amount: number; order_id: string };
  try {
    payment = await getRazorpayPayment(keys, paymentId);
  } catch {
    return NextResponse.json(
      { error: "Could not confirm the payment with Razorpay." },
      { status: 502 },
    );
  }
  if (
    payment.status !== "captured" ||
    payment.order_id !== orderId ||
    payment.amount !== pack.amountPaise
  ) {
    return NextResponse.json(
      { error: "Payment details do not match this order." },
      { status: 400 },
    );
  }

  const db = await getD1();
  let result: { credited: boolean; balance: number };
  try {
    result = await creditTicketPurchase(db, { userId: user.id, pack, paymentId });
  } catch (e) {
    console.error("Ticket verify: ledger credit failed:", e);
    return NextResponse.json(
      { error: "Payment verified but Tickets could not be credited yet. Please contact support — do not pay again." },
      { status: 500 },
    );
  }

  return NextResponse.json({
    ok: true,
    message: result.credited
      ? `${pack.tickets} Tickets added to your balance.`
      : "Payment already verified — Tickets were already added.",
    tickets: pack.tickets,
    ticketBalance: result.balance,
  });
}
