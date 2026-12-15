/**
 * Automatic thank-you emails after a payment, sent through Resend.
 *
 * Called best-effort from the payment verify endpoints — a failed send
 * must never fail the payment itself, so callers wrap these in try/catch
 * and log. Both mails reuse the styled layout from the manual thank-you
 * (Twitter card header, Plus Jakarta Sans, emerald-to-blue button).
 * Needs the RESEND_API_KEY Worker secret (set 2026-11-23).
 */
import { sendEmailViaResend } from "@/lib/resend-email";

const SITE_URL = "https://examarchive.dev";
const OG_IMAGE_URL = `${SITE_URL}/og-image.png`;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, (ch) => {
    switch (ch) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return ch;
    }
  });
}

function formatDateIn(ms: number): string {
  return new Date(ms).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Shared styled shell: Twitter card image on top, white card, footer. */
function emailLayout(bodyHtml: string): string {
  return (
    `<!DOCTYPE html><html><body style="margin:0;padding:0;background-color:#f2f7f5;font-family:Plus Jakarta Sans,Inter,Helvetica Neue,Arial,sans-serif;">` +
    `<div style="max-width:600px;margin:0 auto;padding:24px 16px;">` +
    `<div style="background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e5e7eb;">` +
    `<img src="${OG_IMAGE_URL}" alt="ExamArchive - past exam papers for students" width="600" style="display:block;width:100%;height:auto;border:0;">` +
    `<div style="padding:28px 24px;color:#1f2937;font-size:16px;line-height:1.6;font-family:Plus Jakarta Sans,Inter,Helvetica Neue,Arial,sans-serif;">` +
    bodyHtml +
    `</div>` +
    `<div style="padding:20px 24px;border-top:1px solid #e5e7eb;text-align:center;color:#6b7280;font-size:13px;font-family:Plus Jakarta Sans,Inter,Helvetica Neue,Arial,sans-serif;">ExamArchive · examarchive.dev<br>Free question papers &amp; syllabi for everyone.</div>` +
    `</div></div></body></html>`
  );
}

function gradientButton(href: string, label: string): string {
  return (
    `<div style="text-align:center;"><a href="${href}" style="display:inline-block;background:linear-gradient(135deg,#059669,#2563eb);color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:12px 28px;border-radius:999px;">${escapeHtml(label)}</a></div>`
  );
}

/**
 * One-time support payment (any amount, guest or signed-in). The donor
 * email comes from the Razorpay payment object — the donations table
 * stores no email — so callers skip this when no email was collected.
 */
export async function sendSupportThankYouEmail(args: {
  email: string;
  donorName?: string | null;
  amountRupees: number;
}): Promise<void> {
  const name =
    args.donorName && args.donorName.trim() ? args.donorName.trim() : "";
  const greeting = name ? `Hi ${escapeHtml(name)},` : "Hi there,";
  const amount = `₹${args.amountRupees}`;
  const html = emailLayout(
    `<p style="margin:0 0 16px;">${greeting}</p>` +
      `<p style="margin:0 0 16px;">Thank you — your <strong style="color:#059669;">${escapeHtml(amount)}</strong> support just came through. That means a lot.</p>` +
      `<p style="margin:0 0 16px;">The site is free for every student, and it stays that way because of people like you. Your support goes straight into keeping it running.</p>` +
      `<p style="margin:0 0 16px;">Thank you for believing in it.</p>` +
      `<p style="margin:0 0 24px;"><strong style="color:#059669;">Join ExamArchive and be a part of it</strong> — make your free account on the site and help keep free papers alive for every student.</p>` +
      gradientButton(SITE_URL, "Join ExamArchive"),
  );
  const text =
    `${name ? `Hi ${name},` : "Hi there,"}\n\n` +
    `Thank you — your ${amount} support just came through. That means a lot.\n\n` +
    `The site is free for every student, and it stays that way because of people like you. Your support goes straight into keeping it running.\n\n` +
    `Thank you for believing in it.\n\n` +
    `Join ExamArchive and be a part of it — make your free account at ${SITE_URL} and help keep free papers alive for every student.\n`;
  await sendEmailViaResend({
    to: args.email,
    subject: "Thank you for supporting ExamArchive",
    text,
    html,
  });
}

/**
 * Supporter subscription first payment (Rs 29/month). Sent after the
 * pass is activated, so the mail never promises a benefit the site has
 * not granted. Renewal charges trigger sendSubscriptionRenewalEmail
 * instead, via the Razorpay webhook.
 */
export async function sendSubscriptionConfirmationEmail(args: {
  email: string;
  name?: string | null;
  subscriptionId: string;
  expiresAt: number;
}): Promise<void> {
  const name =
    args.name && args.name.trim() ? args.name.trim() : "";
  const greeting = name ? `Hi ${escapeHtml(name)},` : "Hi there,";
  const nextDue = formatDateIn(args.expiresAt);
  const html = emailLayout(
    `<p style="margin:0 0 16px;">${greeting}</p>` +
      `<p style="margin:0 0 16px;">Your Supporter subscription is active — <strong style="color:#059669;">₹29/month</strong>. Your next payment is due on ${escapeHtml(nextDue)}.</p>` +
      `<p style="margin:0 0 16px;">Subscription ID: <strong>${escapeHtml(args.subscriptionId)}</strong></p>` +
      `<p style="margin:0 0 16px;">What you get as a Supporter:</p>` +
      `<p style="margin:0 0 8px;">— Supporter badge on your profile</p>` +
      `<p style="margin:0 0 8px;">— Ask the team directly, reply within a day</p>` +
      `<p style="margin:0 0 16px;">— Your paper requests jump the queue</p>` +
      `<p style="margin:0 0 16px;">Papers, syllabi and notes stay free for everyone — your support is voluntary and keeps them that way. You can cancel anytime.</p>` +
      `<p style="margin:0 0 24px;">Thank you for keeping ExamArchive alive.</p>` +
      gradientButton(`${SITE_URL}/profile`, "View your profile"),
  );
  const text =
    `${name ? `Hi ${name},` : "Hi there,"}\n\n` +
    `Your Supporter subscription is active — ₹29/month. Your next payment is due on ${nextDue}.\n\n` +
    `Subscription ID: ${args.subscriptionId}\n\n` +
    `What you get as a Supporter:\n` +
    `— Supporter badge on your profile\n` +
    `— Ask the team directly, reply within a day\n` +
    `— Your paper requests jump the queue\n\n` +
    `Papers, syllabi and notes stay free for everyone — your support is voluntary and keeps them that way. You can cancel anytime.\n\n` +
    `Thank you for keeping ExamArchive alive.\n`;
  await sendEmailViaResend({
    to: args.email,
    subject: "You are a Supporter now — welcome to ExamArchive",
    text,
    html,
  });
}

/**
 * Supporter subscription renewal (Rs 29/month, cycles 2-12). Sent by the
 * Razorpay webhook after the pass has been extended to the new cycle end,
 * so the mail never promises a benefit the site has not granted.
 */
export async function sendSubscriptionRenewalEmail(args: {
  email: string;
  name?: string | null;
  subscriptionId: string;
  expiresAt: number;
}): Promise<void> {
  const name =
    args.name && args.name.trim() ? args.name.trim() : "";
  const greeting = name ? `Hi ${escapeHtml(name)},` : "Hi there,";
  const nextDue = formatDateIn(args.expiresAt);
  const html = emailLayout(
    `<p style="margin:0 0 16px;">${greeting}</p>` +
      `<p style="margin:0 0 16px;">Your Supporter subscription just renewed — <strong style="color:#059669;">₹29</strong> for another month. Your next payment is due on ${escapeHtml(nextDue)}.</p>` +
      `<p style="margin:0 0 16px;">Subscription ID: <strong>${escapeHtml(args.subscriptionId)}</strong></p>` +
      `<p style="margin:0 0 16px;">Your Supporter perks stay on: the badge on your profile, asking the team directly, and your paper requests jumping the queue.</p>` +
      `<p style="margin:0 0 24px;">Thank you for keeping ExamArchive alive — month after month.</p>` +
      gradientButton(`${SITE_URL}/profile`, "View your profile"),
  );
  const text =
    `${name ? `Hi ${name},` : "Hi there,"}\n\n` +
    `Your Supporter subscription just renewed — ₹29 for another month. Your next payment is due on ${nextDue}.\n\n` +
    `Subscription ID: ${args.subscriptionId}\n\n` +
    `Your Supporter perks stay on: the badge on your profile, asking the team directly, and your paper requests jumping the queue.\n\n` +
    `Thank you for keeping ExamArchive alive — month after month.\n`;
  await sendEmailViaResend({
    to: args.email,
    subject: "Your Supporter subscription renewed — thank you",
    text,
    html,
  });
}
