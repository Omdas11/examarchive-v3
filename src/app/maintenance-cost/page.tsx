import type { Metadata } from "next";
import type { ReactNode } from "react";
import Script from "next/script";
import { getServerUser } from "@/lib/auth-cf";
import { getD1, getHomepageStatsD1 } from "@/lib/d1";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import SupportForm from "./SupportForm";
import {
  DOMAIN_COST_PAISE,
  DOMAIN_COST_RUPEES,
  DOMAIN_RENEWAL_DATE,
  FUND_MILESTONES,
  formatRupees,
} from "@/lib/support";

export const metadata: Metadata = {
  title: "Maintenance Costs — Keep ExamArchive Alive",
  description:
    "ExamArchive runs on free infrastructure — the only bill is the domain. Support the domain renewal and keep the archive free for every student.",
  alternates: { canonical: "/maintenance-cost" },
};

/**
 * Inline SVG icons for the cost cards. The Material Symbols font renders
 * these 6 glyphs visibly off-centre in their circles (measured on a phone
 * screenshot: domain/cloud/papers ~12px left and ~10px high, the
 * volunteer icon ~15px low) because each glyph's ink sits off-centre in
 * its em square. Stroke SVGs in a 24x24 viewBox centre exactly.
 */
function CostIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="26"
      height="26"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const COST_ICONS = {
  building: (
    <CostIcon>
      <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" />
      <path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
      <path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" />
      <path d="M10 6h4M10 10h4M10 14h4M10 18h4" />
    </CostIcon>
  ),
  cloud: (
    <CostIcon>
      <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
    </CostIcon>
  ),
  database: (
    <CostIcon>
      <ellipse cx="12" cy="5" rx="8" ry="3" />
      <path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
      <path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3" />
    </CostIcon>
  ),
  server: (
    <CostIcon>
      <rect x="2" y="3" width="20" height="7" rx="2" />
      <rect x="2" y="14" width="20" height="7" rx="2" />
      <path d="M6 6.5h.01M6 17.5h.01" />
    </CostIcon>
  ),
  document: (
    <CostIcon>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
      <path d="M14 2v6h6" />
      <path d="M9 13h6M9 17h6" />
    </CostIcon>
  ),
  heart: (
    <CostIcon>
      <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
    </CostIcon>
  ),
};

/** Stroke SVG icons for the funding milestones (same 24x24 style as CostIcon). */
const MILESTONE_ICONS = {
  palette: (
    <CostIcon>
      <path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-.8 2-1.9 0-1.1-1-1.6-1-2.7 0-1.2 1-2 2.3-2H17a4 4 0 0 0 4-4c0-4.2-4-7.4-9-7.4Z" />
      <circle cx="7.5" cy="10.5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="12" cy="7.5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="16.5" cy="10.5" r="0.9" fill="currentColor" stroke="none" />
    </CostIcon>
  ),
  badge: (
    <CostIcon>
      <path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5Z" />
      <path d="m8.5 12 2.5 2.5 4.5-5" />
    </CostIcon>
  ),
  download: (
    <CostIcon>
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </CostIcon>
  ),
  quiz: (
    <CostIcon>
      <path d="M13 2 4 14h6l-1 8 9-12h-6Z" />
    </CostIcon>
  ),
  sparkles: (
    <CostIcon>
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z" />
      <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9Z" />
    </CostIcon>
  ),
  vote: (
    <CostIcon>
      <rect x="4" y="10" width="16" height="10" rx="1" />
      <path d="M9 10V6h6v4" />
      <path d="m9 15 2 2 4-4" />
    </CostIcon>
  ),
  lock: (
    <CostIcon>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </CostIcon>
  ),
  check: (
    <CostIcon>
      <path d="m4 12.5 5 5L20 6.5" />
    </CostIcon>
  ),
};

/** Costs, exactly as they stand. No padding, no rounding games. */
const COSTS = [
  {
    item: "Domain — examarchive.dev",
    detail: `Renews ${DOMAIN_RENEWAL_DATE}`,
    amountPaise: DOMAIN_COST_PAISE,
    icon: COST_ICONS.building,
    color: "#b45309",
    tint: "#f59e0b",
  },
  {
    item: "Hosting — Cloudflare Workers",
    detail: "Free tier",
    amountPaise: 0,
    icon: COST_ICONS.cloud,
    color: "#0369a1",
    tint: "#0284c7",
  },
  {
    item: "Database — Cloudflare D1",
    detail: "Free tier",
    amountPaise: 0,
    icon: COST_ICONS.database,
    color: "#047857",
    tint: "#059669",
  },
  {
    item: "Storage — Cloudflare R2",
    detail: "Free tier",
    amountPaise: 0,
    icon: COST_ICONS.server,
    color: "#6d28d9",
    tint: "#7c3aed",
  },
  {
    item: "Question papers & syllabus",
    detail: "Free forever, by design",
    amountPaise: 0,
    icon: COST_ICONS.document,
    color: "#be123c",
    tint: "#e11d48",
  },
];

export default async function MaintenanceCostPage() {
  const user = await getServerUser();
  const userName = user ? user.name || user.username || "Scholar" : "";
  const userInitials = userName ? userName.slice(0, 2).toUpperCase() : "";

  // Initial totals straight from D1 (the stats API KV-caches the same query).
  let raisedPaise = 0;
  let donors = 0;
  try {
    const db = await getD1();
    const row = await db
      .prepare(
        "SELECT COALESCE(SUM(amount_paise), 0) AS raised, COUNT(*) AS donors FROM donations WHERE status = 'paid'",
      )
      .first<{ raised: number; donors: number }>();
    raisedPaise = Number(row?.raised ?? 0);
    donors = Number(row?.donors ?? 0);
  } catch {
    raisedPaise = 0;
    donors = 0;
  }
  const percent = Math.min(100, Math.round((raisedPaise / DOMAIN_COST_PAISE) * 100));
  const remainingPaise = Math.max(0, DOMAIN_COST_PAISE - raisedPaise);

  // Hero chips show the LIVE archive size, from the same homepage-stats query
  // the homepage uses (KV-cached 1h). They were hardcoded ("670 papers" /
  // "529 syllabi") and drifted from the real counts (659 papers / 550
  // syllabi), so the two pages disagreed. Never hardcode these again.
  let heroChips = [
    { icon: "description", label: "— papers" },
    { icon: "school", label: "— syllabi" },
    { icon: "savings", label: "Rs 0 hosting" },
  ];
  try {
    const stats = await getHomepageStatsD1();
    heroChips = [
      { icon: "description", label: `${stats.papersTotal} papers` },
      { icon: "school", label: `${stats.syllabusTotal} syllabi` },
      { icon: "savings", label: "Rs 0 hosting" },
    ];
  } catch {
    // Keep the placeholder chips; the fund figures above are the point of
    // this page, and a stats failure must not break the whole render.
  }

  // Funding milestones: locked/unlocked state is derived from the live fund
  // total (raisedPaise, straight from the D1 donations ledger — the same
  // query /api/support/stats serves). Nothing here is hardcoded.
  const nextMilestone = FUND_MILESTONES.find((m) => raisedPaise < m.amountPaise);
  const nextAwayPaise = nextMilestone ? nextMilestone.amountPaise - raisedPaise : 0;
  const nextProgress = nextMilestone
    ? Math.min(100, Math.round((raisedPaise / nextMilestone.amountPaise) * 100))
    : 100;

  return (
    <MainLayout
      title="Maintenance Costs"
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "Maintenance Costs" }]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "student"}
      isLoggedIn={!!user}
      userName={userName}
      userInitials={userInitials}
    >
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />
      <section className="mx-auto px-4 py-10" style={{ maxWidth: "var(--max-w)" }}>
        {/* ── Hero: animated gradient ── */}
        <div
          className="mc-hero mc-anim-up relative overflow-hidden rounded-3xl p-6 text-white shadow-lg sm:p-8"
        >
          <div className="mc-blob h-32 w-32 bg-emerald-300" style={{ top: "-2rem", right: "10%" }} />
          <div
            className="mc-blob h-24 w-24 bg-sky-300"
            style={{ bottom: "-1.5rem", left: "55%", animationDelay: "1.4s" }}
          />
          <div className="relative">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-bold backdrop-blur">
              <span className="mc-live-dot inline-block h-2 w-2 rounded-full bg-emerald-300" aria-hidden="true" />
              Only the domain bills us — everything else is free
            </span>
            <h1 className="mt-4 text-white" style={{ margin: "1rem 0 0" }}>
              Keep ExamArchive Alive
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-white/85">
              ExamArchive is free for every student, and it stays free. This pool
              pays exactly one bill — the domain name. One-time support starts at Rs 50.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {heroChips.map((chip) => (
                <span
                  key={chip.label}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold backdrop-blur"
                >
                  <span className="material-symbols-outlined text-base" aria-hidden="true">
                    {chip.icon}
                  </span>
                  {chip.label}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* ── Progress ── */}
        <div
          className="mc-anim-up relative z-10 -mt-4 rounded-3xl border p-5 shadow-lg sm:p-6"
          style={{
            borderColor: "var(--color-border)",
            background: "var(--color-surface)",
            animationDelay: "0.08s",
          }}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <span className="text-3xl font-black">
              <span className="mc-gradient-text">{formatRupees(raisedPaise)}</span>
              <span className="text-base font-semibold" style={{ color: "var(--color-text-muted)" }}>
                {" "}/ {formatRupees(DOMAIN_COST_PAISE)}
              </span>
            </span>
            <span
              className="rounded-full px-3 py-1 text-sm font-black text-white"
              style={{ background: "linear-gradient(90deg,#047857,#0284c7)" }}
            >
              {percent}%
            </span>
          </div>
          <div
            className="relative mt-4 h-4 w-full overflow-hidden rounded-full"
            style={{ background: "var(--color-surface-muted)" }}
            role="progressbar"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="mc-progress-fill h-full rounded-full"
              style={{
                width: `${percent}%`,
                background: "linear-gradient(90deg,#059669,#047857 45%,#0284c7)",
              }}
            />
            <div className="mc-progress-shine" aria-hidden="true" />
          </div>
          <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" style={{ color: "var(--color-text-muted)" }}>
            <span className="material-symbols-outlined text-base" style={{ color: "#047857" }} aria-hidden="true">
              groups
            </span>
            {donors === 0
              ? "No support yet — be the first."
              : `${donors} supporter${donors === 1 ? "" : "s"} so far.`}
            <span aria-hidden="true">·</span>
            <span className="font-semibold" style={{ color: "var(--color-text)" }}>
              {formatRupees(remainingPaise)} to go
            </span>
          </p>
          <p className="mt-1 text-sm" style={{ color: "var(--color-text-muted)" }}>
            Goal: the examarchive.dev renewal, Rs {DOMAIN_COST_RUPEES.toLocaleString("en-IN")},
            due {DOMAIN_RENEWAL_DATE}. Anything raised past the goal rolls into
            next year&apos;s renewal.
          </p>
        </div>

        {/* ── Funding milestones ── */}
        <h2 className="mc-anim-up mt-10 flex items-center gap-2 text-lg font-bold" style={{ animationDelay: "0.16s" }}>
          <span className="material-symbols-outlined" style={{ color: "#047857" }} aria-hidden="true">
            flag
          </span>
          Funding milestones
        </h2>
        <p className="mc-anim-up mt-1 text-sm" style={{ color: "var(--color-text-muted)", animationDelay: "0.18s" }}>
          Every milestone unlocks a feature for everyone — not just supporters —
          as soon as the pool reaches it.
        </p>

        {nextMilestone ? (
          <div
            className="mc-anim-up mt-3 rounded-lg border p-4"
            style={{
              borderColor: "var(--color-border)",
              background: "var(--color-surface)",
              animationDelay: "0.2s",
            }}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span>
                <span className="font-bold">Next up: {formatRupees(nextMilestone.amountPaise)}</span>
                {" — "}
                {nextMilestone.unlock}
              </span>
              <span className="font-black" style={{ color: "#047857" }}>
                {formatRupees(nextAwayPaise)} away · {nextProgress}% there
              </span>
            </div>
            <div
              className="relative mt-3 h-2.5 w-full overflow-hidden rounded-full"
              style={{ background: "var(--color-surface-muted)" }}
              role="progressbar"
              aria-valuenow={nextProgress}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Progress to the ${formatRupees(nextMilestone.amountPaise)} milestone`}
            >
              <div
                className="mc-progress-fill h-full rounded-full"
                style={{
                  width: `${nextProgress}%`,
                  background: "linear-gradient(90deg,#059669,#047857,#0284c7)",
                }}
              />
            </div>
          </div>
        ) : (
          <p
            className="mc-anim-up mt-3 rounded-lg px-4 py-3 text-sm font-bold"
            style={{ color: "var(--color-primary)", background: "var(--color-accent-soft)", animationDelay: "0.2s" }}
          >
            All milestones unlocked — thank you to every supporter.
          </p>
        )}

        <ol
          className="mc-anim-up mt-3 overflow-hidden rounded-lg border"
          style={{
            borderColor: "var(--color-border)",
            background: "var(--color-surface)",
            animationDelay: "0.22s",
          }}
        >
          {FUND_MILESTONES.map((m) => {
            const unlocked = raisedPaise >= m.amountPaise;
            const isNext = nextMilestone === m;
            return (
              <li
                key={m.amountPaise}
                className="flex items-center gap-3 border-t px-4 py-3 first:border-t-0"
                style={{
                  borderColor: "var(--color-border)",
                  background: isNext
                    ? "color-mix(in srgb, #059669 7%, var(--color-surface))"
                    : undefined,
                }}
              >
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                  style={
                    unlocked
                      ? {
                          color: "#047857",
                          background: "color-mix(in srgb, #059669 12%, var(--color-surface))",
                        }
                      : {
                          color: "var(--color-text-muted)",
                          background: "var(--color-surface-muted)",
                        }
                  }
                  aria-hidden="true"
                >
                  {MILESTONE_ICONS[m.icon]}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm">
                    <span className="font-bold">{formatRupees(m.amountPaise)}</span>
                    {" — "}
                    {m.unlock}
                  </span>
                  {isNext && (
                    <span className="block text-xs font-semibold" style={{ color: "#047857" }}>
                      {formatRupees(nextAwayPaise)} away — the next unlock
                    </span>
                  )}
                </span>
                {unlocked ? (
                  <span
                    className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-black text-white"
                    style={{ background: "linear-gradient(90deg,#047857,#0284c7)" }}
                  >
                    <span className="flex h-3.5 w-3.5 items-center justify-center [&>svg]:h-3.5 [&>svg]:w-3.5" aria-hidden="true">
                      {MILESTONE_ICONS.check}
                    </span>
                    Unlocked
                  </span>
                ) : (
                  <span
                    className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold"
                    style={{
                      color: "var(--color-text-muted)",
                      background: "var(--color-surface-muted)",
                    }}
                  >
                    <span className="flex h-3.5 w-3.5 items-center justify-center [&>svg]:h-3.5 [&>svg]:w-3.5" aria-hidden="true">
                      {MILESTONE_ICONS.lock}
                    </span>
                    {isNext ? `Next · ${formatRupees(nextAwayPaise)} away` : "Locked"}
                  </span>
                )}
              </li>
            );
          })}
        </ol>

        {/* ── Cost breakdown ── */}
        <h2 className="mc-anim-up mt-10 flex items-center gap-2 text-lg font-bold" style={{ animationDelay: "0.16s" }}>
          <span className="material-symbols-outlined" style={{ color: "#047857" }} aria-hidden="true">
            receipt_long
          </span>
          Where the money goes
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {COSTS.map((c, i) => (
            <div
              key={c.item}
              className="mc-anim-up mc-cost-card min-w-0 [overflow-wrap:anywhere] flex items-center gap-3 rounded-2xl border p-4"
              style={{
                borderColor: "var(--color-border)",
                background: "var(--color-surface)",
                animationDelay: `${0.2 + i * 0.06}s`,
              }}
            >
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
                style={{
                  color: c.color,
                  background: `color-mix(in srgb, ${c.tint} 14%, var(--color-surface))`,
                }}
                aria-hidden="true"
              >
                {c.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-bold">{c.item}</span>
                <span className="block text-xs" style={{ color: "var(--color-text-muted)" }}>
                  {c.detail}
                </span>
              </span>
              <span
                className="shrink-0 rounded-full px-2.5 py-1 text-sm font-black"
                style={
                  c.amountPaise === 0
                    ? { color: "var(--color-primary)", background: "color-mix(in srgb, #059669 12%, var(--color-surface))" }
                    : { color: "var(--notice-amber)", background: "color-mix(in srgb, #f59e0b 14%, var(--color-surface))" }
                }
              >
                {c.amountPaise === 0 ? "Rs 0" : formatRupees(c.amountPaise)}
              </span>
            </div>
          ))}
          <div
            className="mc-anim-up mc-cost-card min-w-0 [overflow-wrap:anywhere] flex items-center gap-3 rounded-2xl border-2 border-dashed p-4"
            style={{ borderColor: "var(--color-border)", animationDelay: "0.5s" }}
          >
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
              style={{ color: "var(--color-primary)", background: "var(--color-accent-soft)" }}
              aria-hidden="true"
            >
              {COST_ICONS.heart}
            </span>
            <span className="text-sm leading-snug" style={{ color: "var(--color-text-muted)" }}>
              <span className="block font-bold" style={{ color: "var(--color-text)" }}>
                Domain renewal after processing fees
              </span>
              Razorpay deducts a processing fee. ExamArchive puts the remaining amount towards domain renewal.
            </span>
          </div>
        </div>

        {/* ── Support form ── */}
        <h2 className="mc-anim-up mt-10 flex items-center gap-2 text-lg font-bold" style={{ animationDelay: "0.24s" }}>
          <span className="material-symbols-outlined" style={{ color: "#e11d48" }} aria-hidden="true">
            favorite
          </span>
          Support the pool
        </h2>
        <SupportForm
          initialRaisedPaise={raisedPaise}
          initialDonors={donors}
          defaultName={user?.name ?? ""}
        />

        <p
          className="mt-6 flex items-start gap-2 text-xs leading-relaxed"
          style={{ color: "var(--color-text-muted)" }}
        >
          <span className="material-symbols-outlined text-base" aria-hidden="true">
            lock
          </span>
          Payments are processed securely by Razorpay. Support is a one-time
          donation toward the domain renewal — it is not a purchase and buys no
          credits or passes. If the goal is already met, your support still
          helps next year&apos;s renewal.
        </p>
      </section>
    </MainLayout>
  );
}
