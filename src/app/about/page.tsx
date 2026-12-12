import type { Metadata } from "next";
import { getServerUser } from "@/lib/auth-cf";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";

export const metadata: Metadata = {
  title: "About",
  description: "Learn about ExamArchive and how it works.",
  alternates: { canonical: "/about" },
};

/** SVG icons for each workflow step */
const STEP_ICONS = [
  // Upload – arrow pointing up from tray
  <svg key="upload" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
    <polyline points="17 8 12 3 7 8"/>
    <line x1="12" y1="3" x2="12" y2="15"/>
  </svg>,
  // Review – clipboard with checkmark
  <svg key="review" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M16 4h2a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h2"/>
    <rect x="8" y="2" width="8" height="4" rx="1" ry="1"/>
    <polyline points="9 12 11 14 15 10"/>
  </svg>,
  // Publish – globe / broadcast
  <svg key="publish" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="10"/>
    <line x1="2" y1="12" x2="22" y2="12"/>
    <path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/>
  </svg>,
  // Discover – magnifying glass over document
  <svg key="discover" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="11" cy="11" r="8"/>
    <line x1="21" y1="21" x2="16.65" y2="16.65"/>
  </svg>,
];

const steps = [
  { icon: STEP_ICONS[0], title: "Curate", desc: "The ExamArchive team curates and adds past question papers and notes." },
  { icon: STEP_ICONS[1], title: "Review", desc: "The team reviews and verifies each paper before it is added." },
  { icon: STEP_ICONS[2], title: "Publish", desc: "Approved papers are published to the archive." },
  { icon: STEP_ICONS[3], title: "Discover & Earn", desc: "Approved activity earns XP, cosmetic unlocks, and credits." },
];

const contributions = [
  "Verify content — mark AI-generated notes, papers and syllabi as correct, or report errors, to earn XP and credits.",
  "Report incorrect or duplicate papers.",
  "Suggest papers or syllabi the team should add next.",
  "Share the platform with fellow students.",
  "Provide feedback to help us improve.",
];

/** Single XP tier ladder — matches roles.ts XP_TIERS exactly. */
const XP_TIERS = [
  { xp: 0,    title: "Bronze",   color: "#b45309" },
  { xp: 100,  title: "Silver",   color: "#6b7280" },
  { xp: 300,  title: "Gold",     color: "#d97706" },
  { xp: 800,  title: "Platinum", color: "#0ea5e9" },
  { xp: 1500, title: "Diamond",  color: "#9333ea" },
];

/** System roles with descriptions. */
const SYSTEM_ROLES = [
  {
    name: "Student",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M22 10v6M2 10l10-5 10 5-10 5z"/>
        <path d="M6 12v5c3 3 9 3 12 0v-5"/>
      </svg>
    ),
    color: "#6b7280",
    desc: "Default role for all registered users.",
  },
  {
    name: "Contributor",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
      </svg>
    ),
    color: "#2563eb",
    desc: "Trusted verifier with a track record of approved verifications.",
  },
  {
    name: "Specialist",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9"/><path d="M8 12h8M12 8v8"/>
      </svg>
    ),
    color: "#6366f1",
    desc: "Subject-focused contributor with specialist review responsibilities.",
  },
  {
    name: "Subject Administrator",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>
      </svg>
    ),
    color: "#0891b2",
    desc: "Manages quality and moderation workflows within assigned subjects.",
  },
  {
    name: "Moderator",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
      </svg>
    ),
    color: "#e65100",
    desc: "Global moderation and platform policy enforcement role.",
  },
  {
    name: "Founder",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
      </svg>
    ),
    color: "#7c3aed",
    desc: "Founder override role with full system-level access.",
  },
];

/** Community (custom) roles that can be assigned alongside the primary role. */
const COMMUNITY_ROLES = [
  {
    name: "Supporter",
    desc: "Actively helps peers and platform operations",
    color: "#d97706",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 12v7a2 2 0 01-2 2H6a2 2 0 01-2-2v-7"/><path d="M12 3l8 5-8 5-8-5 8-5z"/>
      </svg>
    ),
  },
  {
    name: "Mentor",
    desc: "Guides new users on the platform",
    color: "#059669",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/>
      </svg>
    ),
  },
  {
    name: "Archivist",
    desc: "Focuses on rare or historical papers",
    color: "#b45309",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/>
      </svg>
    ),
  },
  {
    name: "Ambassador",
    desc: "Promotes ExamArchive in their institution",
    color: "#0284c7",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/>
      </svg>
    ),
  },
];

/** XP award amounts per event. */
const XP_EVENTS = [
  { event: "Verify AI content as correct", xp: "+10 XP, +1 credit" },
  { event: "Report an error in AI content", xp: "+10 XP" },
  { event: "Correction accepted by moderator", xp: "+25 XP, +5 credits" },
  { event: "7-day streak reached",        xp: "+100 bonus" },
  { event: "30-day streak reached",       xp: "+500 bonus" },
];

const COSMETIC_UNLOCKS = [
  "Your tier follows your XP automatically. Your profile ring shows your role, or your daily streak.",
  "Secondary and tertiary community designations are assigned by contribution quality and trust signals.",
  "Role cosmetics are display-only and never grant moderation or admin permissions.",
];

const ROLE_ASSIGNMENT_RULES = [
  "Student is the default role for new accounts.",
  "Promotion follows the canonical ladder: Student → Contributor → Specialist → Subject Administrator → Moderator.",
  "Auto-promotion comes from verifying AI content: Contributor at 10 verifications + 100 XP (account 3+ days old), Specialist at 50 verifications + 800 XP.",
  "Community designations (Supporter, Mentor, Archivist, Ambassador) are assigned from activity patterns and quality signals.",
];

const CREDIT_REWARD_EVENTS = [
  { event: "Verify AI content as correct", reward: "1 credit per check (up to 10/day)" },
  { event: "Correction accepted by moderator", reward: "+5 credits" },
];

const CREDIT_POLICY = [
  { event: "AI PDF Generation", rule: "AI-generated PDFs cost credits per generation." },
  { event: "Experimental Feature", rule: "AI features are experimental and may vary in cost or availability." },
];

/** Platform stats, hardcoded — verified live 2026-12-12, slot-based syllabus count. No DB reads for stats; the page costs at most 1 auth read (logged-in users only) via getServerUser(). */
const STATS = { papers: 661, syllabi: 513, users: 3 };

export default async function AboutPage() {
  const user = await getServerUser();
  const userName = user ? (user.name || user.username || "Scholar") : "";
  const userInitials = userName ? userName.slice(0, 2).toUpperCase() : "";
  const stats = [
    { label: "Published Papers", value: `${STATS.papers}+` },
    { label: "Contributors", value: `${STATS.users}+` },
    { label: "Syllabi Available", value: `${STATS.syllabi}+` },
    { label: "Free & Open", value: "100%" },
  ];

  return (
    <MainLayout
      title="About"
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "About" }]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "student"}
      isLoggedIn={!!user}
      userName={userName}
      userInitials={userInitials}
    >
    <section className="mx-auto px-4 py-10" style={{ maxWidth: "var(--max-w)" }}>
      {/* Intro */}
      <h1 className="text-2xl font-bold">About ExamArchive</h1>
      <div className="mt-4 space-y-3 text-sm" style={{ color: "var(--color-text-muted)" }}>
        <p>
          ExamArchive is a community-driven platform that curates and organizes past exam question
          papers, syllabi, and academic resources for students. Papers are added by the
          ExamArchive team — students no longer upload papers directly.
        </p>
        <p>
          Our goal is to make exam preparation easier by providing free and open access to question
          papers from various universities, programmes, and streams.
        </p>
        <p>
            We are documenting progression with activity-based XP and a credit system for experimental features.
        </p>
      </div>

      {/* How It Works — compact 2x2 grid on mobile, horizontal row with arrows on sm+ */}
      <h2 className="mt-10 text-xl font-semibold">How It Works</h2>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:flex sm:flex-row sm:items-start sm:gap-0">
        {steps.map((s, idx) => (
          <div key={s.title} className="flex flex-col sm:flex-row items-center flex-1 min-w-0">
            {/* Step card */}
            <div className="card p-5 text-center flex-1 w-full sm:min-w-0">
              <span
                className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl"
                style={{ background: "var(--color-accent-soft)", color: "var(--color-primary)" }}
              >
                {s.icon}
              </span>
              <h3 className="font-semibold">{s.title}</h3>
              <p className="mt-1 text-xs" style={{ color: "var(--color-text-muted)" }}>{s.desc}</p>
            </div>
            {/* Arrow connector between steps */}
            {idx < steps.length - 1 && (
              <>
                {/* Horizontal arrow on sm+ screens */}
                <svg
                  className="hidden sm:block shrink-0 mx-1"
                  width="24" height="24" viewBox="0 0 24 24"
                  fill="none" stroke="currentColor" strokeWidth="2"
                  strokeLinecap="round" strokeLinejoin="round"
                  aria-hidden="true"
                  style={{ color: "var(--color-primary)", opacity: 0.5 }}
                >
                  <line x1="5" y1="12" x2="19" y2="12"/>
                  <polyline points="12 5 19 12 12 19"/>
                </svg>
                {/* Vertical arrow on mobile — hidden: arrows only make sense in the horizontal row */}
                <svg
                  className="hidden"
                  width="24" height="24" viewBox="0 0 24 24"
                  fill="none" stroke="currentColor" strokeWidth="2"
                  strokeLinecap="round" strokeLinejoin="round"
                  aria-hidden="true"
                  style={{ color: "var(--color-primary)", opacity: 0.5 }}
                >
                  <line x1="12" y1="5" x2="12" y2="19"/>
                  <polyline points="5 12 12 19 19 12"/>
                </svg>
              </>
            )}
          </div>
        ))}
      </div>

      {/* Platform Stats */}
      <h2 className="mt-10 text-xl font-semibold">Platform Stats</h2>
      <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="card p-4 text-center">
            <p className="text-2xl font-bold" style={{ color: "var(--color-primary)" }}>{s.value}</p>
            <p className="mt-1 text-xs" style={{ color: "var(--color-text-muted)" }}>{s.label}</p>
          </div>
        ))}
      </div>

      {/* Community Roles */}
      <h2 className="mt-10 text-xl font-semibold">Community Roles</h2>
      <p className="mt-2 text-sm" style={{ color: "var(--color-text-muted)" }}>
        ExamArchive uses a layered role system. Every user starts as a Student and can earn
        higher roles through quality contributions and community trust.
      </p>

      {/* System roles */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {SYSTEM_ROLES.map((r) => (
          <div key={r.name} className="card p-4 flex items-start gap-3">
            <span
              className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
              style={{ background: `${r.color}18`, color: r.color }}
            >
              {r.icon}
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-sm">{r.name}</p>
              <p className="mt-0.5 text-xs leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
                {r.desc}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Community / custom roles */}
      <h3 className="mt-6 text-base font-semibold">Community Designations</h3>
      <p className="mt-1 text-xs" style={{ color: "var(--color-text-muted)" }}>
        These optional secondary roles recognise specific contributions. They are cosmetic and
        do not change permissions.
      </p>
      <div className="mt-3 space-y-2">
        {COMMUNITY_ROLES.map((r) => (
          <div
            key={r.name}
            className="flex items-center gap-3 rounded-xl px-4 py-3 w-full"
            style={{
              background: "var(--color-surface)",
              border: "1px solid var(--color-border)",
            }}
          >
            <span
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
              style={{ background: `${r.color}18`, color: r.color }}
            >
              {r.icon}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold" style={{ color: r.color }}>{r.name}</p>
              <p className="text-xs mt-0.5" style={{ color: "var(--color-text-muted)" }}>{r.desc}</p>
            </div>
          </div>
        ))}
      </div>

      {/* XP & Progression */}
      <h2 className="mt-10 text-xl font-semibold">XP & Progression</h2>
      <p className="mt-2 text-sm" style={{ color: "var(--color-text-muted)" }}>
        Earn XP by contributing to the archive. Your XP sets your tier (Bronze → Diamond).
        Your profile ring shows your role, or your daily streak when your role has no
        ring colour. Rings are cosmetic — they do not affect permissions.
      </p>

      {/* XP tier table */}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs uppercase text-left" style={{ color: "var(--color-text-muted)" }}>
              <th className="pb-2 pr-4 font-medium">Tier</th>
              <th className="pb-2 font-medium">XP Required</th>
            </tr>
          </thead>
          <tbody>
            {XP_TIERS.map((t) => (
              <tr
                key={t.title}
                className="border-t"
                style={{ borderColor: "var(--color-border)" }}
              >
                <td className="py-2 pr-4">
                  <span
                    className="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold"
                    style={{ background: `${t.color}18`, color: t.color }}
                  >
                    {t.title}
                  </span>
                </td>
                <td className="py-2 text-xs" style={{ color: "var(--color-text-muted)" }}>
                  {t.xp === 0 ? "0" : `${t.xp.toLocaleString()} XP`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* XP awards */}
      <h3 className="mt-6 text-base font-semibold">How to Earn XP</h3>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {XP_EVENTS.map((e) => (
          <div
            key={e.event}
            className="card flex items-center justify-between gap-3 px-4 py-3"
          >
            <p className="text-sm">{e.event}</p>
            <span
              className="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold"
              style={{ background: "var(--color-accent-soft)", color: "var(--color-primary)" }}
            >
              {e.xp}
            </span>
          </div>
        ))}
      </div>

      <h3 className="mt-6 text-base font-semibold">Cosmetics & Role Assignment</h3>
      <div className="mt-3 space-y-2">
        {COSMETIC_UNLOCKS.map((item) => (
          <div key={item} className="card px-4 py-3">
            <p className="text-sm">{item}</p>
          </div>
        ))}
      </div>
      <div className="mt-3 space-y-2">
        {ROLE_ASSIGNMENT_RULES.map((item) => (
          <div key={item} className="card px-4 py-3">
            <p className="text-sm">{item}</p>
          </div>
        ))}
      </div>

      {/* Profile ring colours */}
      <h3 className="mt-6 text-base font-semibold">What the profile ring means</h3>
      <div className="card mt-3 px-4 py-3">
        <ul className="space-y-2 text-sm">
          {[
            { color: "#047857", label: "Founder" },
            { color: "#f97316", label: "Moderator" },
            { color: "#0ea5e9", label: "Subject Admin" },
            { color: "#7c3aed", label: "Verification Admin" },
            { color: "#6366f1", label: "Specialist" },
            { color: "#3b82f6", label: "Contributor" },
            { color: "#3b82f6", label: "Streak of 1 to 6 days" },
            { color: "#22c55e", label: "Streak of 7 to 29 days" },
          ].map((r) => (
            <li key={r.label} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="inline-block h-3 w-3 shrink-0 rounded-full"
                style={{ background: r.color }}
              />
              {r.label}
            </li>
          ))}
          <li className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="inline-block h-3 w-3 shrink-0 rounded-full"
              style={{
                background:
                  "conic-gradient(#4285F4 0deg, #EA4335 90deg, #FBBC05 180deg, #34A853 270deg, #4285F4 360deg)",
              }}
            />
            Streak of 30 days or more
          </li>
        </ul>
        <p className="mt-3 text-xs" style={{ color: "var(--color-text-muted)" }}>
          A role ring always wins over a streak ring. Students have no role ring,
          so their ring shows their streak.
        </p>
      </div>

      <h2 className="mt-10 text-xl font-semibold">Credits System</h2>
      <p className="mt-2 text-sm" style={{ color: "var(--color-text-muted)" }}>
        Credits are used for experimental AI features like generating PDFs.
        The platform remains free for browsing and standard downloads.
      </p>

      <h3 className="mt-6 text-base font-semibold">How to Get Credits</h3>
      <p className="mt-1 text-xs" style={{ color: "var(--color-text-muted)" }}>
        Credit top-ups are not available right now — the store is closed (Coming Soon).
        Credits can only be earned by verifying content.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {CREDIT_REWARD_EVENTS.map((e) => (
          <div key={e.event} className="card flex items-center justify-between gap-3 px-4 py-3">
            <p className="text-sm">{e.event}</p>
            <span
              className="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold"
              style={{ background: "var(--color-accent-soft)", color: "var(--color-primary)" }}
            >
              {e.reward}
            </span>
          </div>
        ))}
      </div>

      <h3 className="mt-6 text-base font-semibold">Credit Policy</h3>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {CREDIT_POLICY.map((item) => (
          <div key={item.event} className="card flex flex-col gap-1 px-4 py-3">
            <p className="text-sm font-semibold">{item.event}</p>
            <p className="text-xs" style={{ color: "var(--color-text-muted)" }}>{item.rule}</p>
          </div>
        ))}
      </div>

      {/* How to Contribute */}
      <h2 className="mt-10 text-xl font-semibold">How to Contribute</h2>
      <ul className="mt-4 space-y-2 text-sm" style={{ color: "var(--color-text-muted)" }}>
        {contributions.map((c, i) => (
          <li key={i} className="flex gap-2">
            <span style={{ color: "var(--color-primary)" }}>•</span>
            {c}
          </li>
        ))}
      </ul>
    </section>
    </MainLayout>
  );
}
