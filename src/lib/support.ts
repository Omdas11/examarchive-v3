/**
 * Support pool ("Keep ExamArchive Alive") — shared constants.
 *
 * The site's only real bill is the domain: examarchive.dev renews at
 * ₹2,201.37/year, due 2027-01-27. Everything else is $0 (Cloudflare free
 * tier, Appwrite Education org). The pool's goal is exactly that renewal.
 * Minimum one-time support is Rs 50 (Om, 2026-12-12). The Rs 29/month
 * Supporter subscription is separate and unchanged.
 */
export const DOMAIN_COST_PAISE = 220137; // ₹2,201.37
export const DOMAIN_COST_RUPEES = 2201.37;
export const DOMAIN_RENEWAL_DATE = "27 Jan 2027";
export const MIN_SUPPORT_RUPEES = 50;
export const MAX_SUPPORT_RUPEES = 10000;
export const SUPPORT_STATS_KV_KEY = "support-stats-v1";
export const SUPPORT_STATS_KV_TTL_SECONDS = 3600; // 1h: KV writes are quota'd (1k/day free); payment verify deletes the key for instant updates

export function formatRupees(paise: number): string {
  return `₹${(paise / 100).toLocaleString("en-IN", {
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Funding milestones — each unlocks a site feature for everyone when the
 * pool reaches that amount. These amounts are thresholds only; the live
 * fund total is never hardcoded — it always comes from the D1 donations
 * ledger (the same query /api/support/stats serves), and locked/unlocked
 * state is derived from it at render time.
 */
export type MilestoneIcon = "palette" | "badge" | "download" | "quiz" | "sparkles" | "vote";

export interface FundingMilestone {
  amountPaise: number;
  unlock: string;
  icon: MilestoneIcon;
}

export const FUND_MILESTONES: FundingMilestone[] = [
  { amountPaise: 10000, unlock: "Custom theme picker", icon: "palette" },
  { amountPaise: 20000, unlock: "Supporter badge on your profile + supporters wall", icon: "badge" },
  { amountPaise: 40000, unlock: "Bulk download — a whole subject as one zip", icon: "download" },
  { amountPaise: 80000, unlock: "Quiz sprint game from the question bank", icon: "quiz" },
  { amountPaise: 150000, unlock: "More published notes in the free library", icon: "sparkles" },
  { amountPaise: 200000, unlock: "Supporters vote the next feature", icon: "vote" },
];
