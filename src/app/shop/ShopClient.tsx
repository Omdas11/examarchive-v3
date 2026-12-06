"use client";

import { useState } from "react";
import type { TicketPack } from "@/lib/ticket-purchases";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function rupees(paise: number) {
  return `₹${(paise / 100).toFixed(0)}`;
}

/**
 * ShopClient — ticket-pack purchase via Razorpay one-time Checkout.
 *
 * Buy flow: POST /api/tickets/create-order (server picks the pack price —
 * the amount never comes from the client) -> Razorpay Checkout with the
 * returned order_id -> on payment, POST /api/tickets/verify, which checks
 * the signature + order + payment server-side before crediting.
 * Failed/cancelled payments credit nothing: closing the Checkout modal
 * shows a plain "cancelled, nothing charged" message (the `dismissed`
 * flag guards against the dismiss callback firing after a successful
 * payment), and any create/verify failure shows its error instead of
 * hanging. A successful purchase reloads the page so the new balance
 * (SUM of the ledger) is shown.
 */
export default function ShopClient({
  packs,
  ticketBalance,
  userEmail,
  isLoggedIn,
}: {
  packs: TicketPack[];
  ticketBalance: number;
  userEmail: string;
  isLoggedIn: boolean;
}) {
  const [loadingCode, setLoadingCode] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function buyPack(pack: TicketPack) {
    setLoadingCode(pack.code);
    setError(null);
    setMessage(null);
    try {
      const createRes = await fetch("/api/tickets/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packCode: pack.code }),
      });
      const createData = (await createRes.json()) as {
        error?: string;
        keyId?: string;
        amount?: number;
        currency?: string;
        orderId?: string;
        pack?: { tickets?: number };
      };
      if (!createRes.ok) throw new Error(createData.error ?? "Failed to create order");
      if (!window.Razorpay) throw new Error("Razorpay checkout failed to load. Check your connection and try again.");

      // Guard: Razorpay can fire modal.ondismiss after a completed
      // payment on some versions — only treat a dismiss as a cancel when
      // no payment handler has run.
      let paymentCompleted = false;
      const checkout = new window.Razorpay({
        key: createData.keyId,
        amount: createData.amount,
        currency: createData.currency,
        name: "ExamArchive",
        description: `${createData.pack?.tickets ?? pack.tickets} Tickets — AI Notes`,
        order_id: createData.orderId,
        prefill: { email: userEmail },
        handler: async (response: Record<string, unknown>) => {
          paymentCompleted = true;
          try {
            const verifyRes = await fetch("/api/tickets/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });
            const verifyData = (await verifyRes.json()) as {
              error?: string;
              message?: string;
              ticketBalance?: number;
            };
            if (!verifyRes.ok) throw new Error(verifyData.error ?? "Payment verification failed");
            setMessage(
              `${verifyData.message ?? "Payment successful."} Your balance is now ${verifyData.ticketBalance ?? ""} Tickets.`.trim(),
            );
            window.location.reload();
          } catch (verificationError) {
            setError(
              verificationError instanceof Error
                ? verificationError.message
                : "Payment verification failed",
            );
            setLoadingCode(null);
          }
        },
        modal: {
          ondismiss: () => {
            if (paymentCompleted) return;
            setError("Payment cancelled — no Tickets were bought and nothing was charged.");
            setLoadingCode(null);
          },
        },
        theme: { color: "#d3273e" },
      });

      checkout.open();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Payment failed");
      setLoadingCode(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* ── Balance header ── */}
      <div className="card p-6">
        <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>
          Your Ticket balance
        </p>
        <p className="text-3xl font-bold mt-1" style={{ color: "var(--color-primary)" }}>
          {ticketBalance} Tickets
        </p>
        <p className="mt-2 text-xs" style={{ color: "var(--color-text-muted)" }}>
          1 notes PDF costs 5 Tickets (8 with past-year questions); 1 solved
          question paper costs 5 Tickets.
        </p>
      </div>

      {message && (
        <div className="card p-4 text-sm text-green-700 border border-green-200 bg-green-50">
          {message}
        </div>
      )}
      {error && (
        <div className="card p-4 text-sm text-red-700 border border-red-200 bg-red-50">
          {error}
        </div>
      )}

      {/* ── Packs ── */}
      <div className="grid gap-4 sm:grid-cols-3">
        {packs.map((pack) => {
          const perTicket = (pack.amountPaise / 100 / pack.tickets).toFixed(2);
          const isBest = pack.code === "tickets_50";
          return (
            <div key={pack.code} className="card p-5 flex flex-col relative overflow-hidden">
              {isBest && (
                <div className="absolute top-0 right-0 bg-green-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-tr-[var(--radius-sm)] rounded-bl-lg">
                  BEST VALUE
                </div>
              )}
              <p className="text-xl font-bold">{pack.tickets} Tickets</p>
              <p className="text-2xl font-extrabold mt-2">{rupees(pack.amountPaise)}</p>
              <p className="text-xs mt-1" style={{ color: "var(--color-text-muted)" }}>
                ₹{perTicket} per Ticket · one-time payment
              </p>
              {isLoggedIn ? (
                <button
                  type="button"
                  className="btn-primary mt-4 w-full"
                  onClick={() => void buyPack(pack)}
                  disabled={loadingCode === pack.code}
                >
                  {loadingCode === pack.code ? "Processing…" : `Buy ${pack.tickets} Tickets`}
                </button>
              ) : (
                <a href="/login?redirect=/shop" className="btn-primary mt-4 w-full text-center">
                  Sign in to buy
                </a>
              )}
            </div>
          );
        })}
      </div>

      <p className="text-xs text-center" style={{ color: "var(--color-text-muted)" }}>
        Payments are processed securely by Razorpay. Tickets are added to your
        balance only after the payment is verified — if a payment fails or
        you close the checkout, nothing is charged and no Tickets are added.
      </p>
    </div>
  );
}
