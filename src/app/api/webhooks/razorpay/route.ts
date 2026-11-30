import { NextResponse, type NextRequest } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getD1 } from "@/lib/d1";
import { SUPPORT_STATS_KV_KEY } from "@/lib/support";
import {
  getRazorpayPlanIdAsync,
  getRazorpayWebhookSecretAsync,
  verifyRazorpayWebhookSignature,
} from "@/lib/razorpay-cf";
import {
  sendSubscriptionConfirmationEmail,
  sendSubscriptionRenewalEmail,
} from "@/lib/support-emails";

/**
 * Monthly Supporter charge, in paise (Rs 29).
 * Must match SUPPORTER_AMOUNT_PAISE in /api/subscriptions/verify.
 */
const SUPPORTER_AMOUNT_PAISE = 2900;

/** Fallback pass length when Razorpay omits the cycle end: 30 days. */
const SUPPORTER_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

interface RazorpaySubscriptionEntity {
  id: string;
  plan_id: string;
  status: string;
  /** Cycle end, Unix seconds (Razorpay uses seconds, D1 uses ms). */
  current_end?: number;
  paid_count?: number;
}

interface RazorpayPaymentEntity {
  id: string;
  status: string;
  amount: number;
  email?: string;
  subscription_id?: string;
}

interface RazorpayWebhookPayload {
  event?: string;
  payload?: {
    subscription?: { entity?: RazorpaySubscriptionEntity };
    payment?: { entity?: RazorpayPaymentEntity };
  };
}

/**
 * POST /api/webhooks/razorpay — Razorpay webhook for Supporter renewals.
 *
 * Razorpay POSTs each subscription event with the raw JSON body signed
 * (HMAC-SHA256, webhook secret) in the X-Razorpay-Signature header. The
 * secret is set in the Razorpay dashboard when the webhook is created and
 * stored as the Worker secret RAZORPAY_WEBHOOK_SECRET — it is NOT the API
 * key_secret. An unsigned or wrongly signed delivery is rejected 401 and
 * changes nothing; an unknown event is acknowledged and ignored.
 *
 * subscription.charged (a monthly cycle paid): extends the site pass to
 * the cycle end Razorpay reports (current_end, authoritative — a retry
 * sets the same absolute expiry, so redelivery is a no-op), records the
 * Rs 29 in the support ledger (idempotent on the payment id, so the fund
 * total counts each renewal once), and emails the subscriber — the
 * welcome confirmation when the pass was still 'created' (verify never
 * ran, e.g. the tab was closed after paying), the renewal mail when it
 * was already active. The supporter role is granted the same way the
 * verify endpoint grants it. D1/ledger failures return 500 so Razorpay
 * retries; a failed email is logged and never blocks the pass.
 *
 * subscription.cancelled / completed / halted / paused: acknowledged
 * only. The pass keeps its paid-through expiry and lapses naturally;
 * no further charged events arrive, so nothing else needs doing.
 */
export async function POST(request: NextRequest) {
  const secret = await getRazorpayWebhookSecretAsync();
  if (!secret) {
    console.error("Razorpay webhook secret is not configured.");
    return NextResponse.json(
      { error: "Webhook is not configured yet." },
      { status: 503 },
    );
  }

  const signature = request.headers.get("x-razorpay-signature") ?? "";
  if (!signature) {
    return NextResponse.json({ error: "Missing signature." }, { status: 401 });
  }

  // The signature covers the RAW body — parse only after verifying.
  const rawBody = await request.text();
  const valid = await verifyRazorpayWebhookSignature(secret, rawBody, signature);
  if (!valid) {
    return NextResponse.json({ error: "Signature did not match." }, { status: 401 });
  }

  let event: RazorpayWebhookPayload;
  try {
    event = JSON.parse(rawBody) as RazorpayWebhookPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const eventName = typeof event.event === "string" ? event.event : "";
  if (eventName !== "subscription.charged") {
    // Cancelled/completed/halted/paused/anything else: acknowledge, no-op.
    if (eventName) console.log(`Razorpay webhook ignored: ${eventName}`);
    return NextResponse.json({ received: true });
  }

  const subscription = event.payload?.subscription?.entity;
  const payment = event.payload?.payment?.entity;
  if (!subscription?.id || !payment?.id) {
    return NextResponse.json({ error: "Missing subscription or payment." }, { status: 400 });
  }

  const planId = await getRazorpayPlanIdAsync();
  if (!planId || subscription.plan_id !== planId) {
    return NextResponse.json({ received: true });
  }
  if (payment.status !== "captured" || payment.amount !== SUPPORTER_AMOUNT_PAISE) {
    console.error(
      `Razorpay webhook: unexpected payment ${payment.id} (status ${payment.status}, amount ${payment.amount}) for ${subscription.id}`,
    );
    return NextResponse.json({ received: true });
  }
  if (subscription.status !== "active" && subscription.status !== "authenticated") {
    return NextResponse.json({ received: true });
  }

  const db = await getD1();
  const passRow = await db
    .prepare(
      "SELECT id, user_id, status, expires_at FROM user_passes WHERE razorpay_subscription_id = ? AND pass_id = 'supporter' LIMIT 1",
    )
    .bind(subscription.id)
    .first<{ id: string; user_id: string; status: string; expires_at: number | null }>();
  if (!passRow) {
    console.error(`Razorpay webhook: no supporter pass for ${subscription.id}`);
    return NextResponse.json({ received: true });
  }
  if (passRow.status !== "created" && passRow.status !== "active") {
    return NextResponse.json({ received: true });
  }

  const now = Date.now();
  const cycleEndMs = subscription.current_end
    ? subscription.current_end * 1000
    : now + SUPPORTER_DURATION_MS;
  const newExpiresAt = Math.max(passRow.expires_at ?? 0, cycleEndMs);
  const isFirstPayment = passRow.status === "created";

  try {
    if (isFirstPayment) {
      await db
        .prepare(
          "UPDATE user_passes SET status = 'active', activated_at = ?, expires_at = ?, updated_at = ? WHERE id = ? AND status = 'created'",
        )
        .bind(now, newExpiresAt, now, passRow.id)
        .run();
    } else {
      await db
        .prepare(
          "UPDATE user_passes SET expires_at = ?, updated_at = ? WHERE id = ? AND status = 'active'",
        )
        .bind(newExpiresAt, now, passRow.id)
        .run();
    }
  } catch (e) {
    console.error("Razorpay webhook: pass update failed:", e);
    return NextResponse.json({ error: "Pass update failed." }, { status: 500 });
  }

  // Grant the supporter custom role (secondary slot first, tertiary if the
  // secondary slot already holds another custom role). Same as verify.
  const rolesRow = await db
    .prepare("SELECT email, name, secondary_role, tertiary_role FROM users WHERE id = ? LIMIT 1")
    .bind(passRow.user_id)
    .first<{
      email: string;
      name: string | null;
      secondary_role: string | null;
      tertiary_role: string | null;
    }>();
  if (rolesRow) {
    try {
      if (!rolesRow.secondary_role) {
        await db
          .prepare("UPDATE users SET secondary_role = 'supporter', updated_at = ? WHERE id = ?")
          .bind(now, passRow.user_id)
          .run();
      } else if (
        rolesRow.secondary_role !== "supporter" &&
        !rolesRow.tertiary_role
      ) {
        await db
          .prepare("UPDATE users SET tertiary_role = 'supporter', updated_at = ? WHERE id = ?")
          .bind(now, passRow.user_id)
          .run();
      }
    } catch (e) {
      console.error("Razorpay webhook: role grant failed:", e);
    }
  }

  // Record the renewal in the support ledger so the public fund total
  // counts it. Idempotent on the payment id — a redelivered event must
  // not double-count, and the email below only fires for a new payment.
  let isNewPayment = false;
  try {
    const existing = await db
      .prepare("SELECT id FROM donations WHERE razorpay_payment_id = ? LIMIT 1")
      .bind(payment.id)
      .first<{ id: string }>();
    if (!existing) {
      await db
        .prepare(
          "INSERT INTO donations (id, user_id, donor_name, amount_paise, currency, status, razorpay_payment_id, created_at, updated_at) VALUES (?, ?, ?, ?, 'INR', 'paid', ?, ?, ?)",
        )
        .bind(
          crypto.randomUUID(),
          passRow.user_id,
          rolesRow?.name ?? null,
          SUPPORTER_AMOUNT_PAISE,
          payment.id,
          now,
          now,
        )
        .run();
      isNewPayment = true;
    }
    try {
      const { env } = await getCloudflareContext({ async: true });
      const kv = (env as { CACHE?: KVNamespace }).CACHE;
      if (kv) await kv.delete(SUPPORT_STATS_KV_KEY);
    } catch {
      // stats cache expires in 5 min anyway
    }
  } catch (e) {
    console.error("Razorpay webhook: ledger record failed:", e);
    return NextResponse.json({ error: "Ledger record failed." }, { status: 500 });
  }

  // Best-effort email — never fail the webhook over it. The pass above
  // is already extended, so the mail promises nothing ungranted.
  if (isNewPayment) {
    const email = rolesRow?.email ?? payment.email ?? null;
    if (email) {
      try {
        if (isFirstPayment) {
          await sendSubscriptionConfirmationEmail({
            email,
            name: rolesRow?.name ?? null,
            subscriptionId: subscription.id,
            expiresAt: newExpiresAt,
          });
        } else {
          await sendSubscriptionRenewalEmail({
            email,
            name: rolesRow?.name ?? null,
            subscriptionId: subscription.id,
            expiresAt: newExpiresAt,
          });
        }
      } catch (e) {
        console.error("Razorpay webhook: email failed:", e);
      }
    }
  }

  return NextResponse.json({ received: true, expiresAt: newExpiresAt });
}
