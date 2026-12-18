import type { Metadata } from "next";
import type React from "react";
import Link from "next/link";
import { getServerUser } from "@/lib/auth-cf";
import HomeSearch from "@/components/HomeSearch";
import PaperCard from "@/components/PaperCard";
import AnimatedCounter from "@/components/AnimatedCounter";
import RotatingExamWord from "@/components/RotatingExamWord";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import { ALL_GUIDES } from "@/lib/guides";
import { getHomepageStatsD1 } from "@/lib/d1";

export const metadata: Metadata = {
  title: "ExamArchive – Free Question Papers & Syllabus for Haflong Government College",
  description:
    "Starting with Haflong Government College (Assam University): free verified past exam question papers, FYUG syllabus & study resources for all 13 departments. CBCS & FYUGP archive, contributed by students.",
  keywords: [
    "ExamArchive",
    "exam papers",
    "past papers",
    "question papers",
    "notes",
    "syllabus",
    "exam",
    "Haflong Government College",
    "Haflong Government College question papers",
    "Assam University",
    "Assam University FYUGP papers",
    "Gauhati University",
    "free exam papers",
    "FYUGP",
    "NEP 2020",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    title: "ExamArchive – Free FYUGP Past Papers & Syllabi · Haflong Government College",
    description:
      "Free verified question papers, syllabi & study resources for Haflong Government College FYUGP (Assam University) students. Community-driven, verified archive.",
    url: "https://examarchive.dev",
    siteName: "ExamArchive",
    type: "website",
  },
};

/** Returns `count unit` with a simple plural suffix (papers/syllabi/students). */
function pluralCount(count: number, singular: string, plural: string): string {
  return `${count > 0 ? count.toLocaleString() : "0"} ${count === 1 ? singular : plural}`;
}

const HOW_IT_WORKS = [
  {
    step: "1",
    title: "Submit a paper",
    desc: "Share a missing paper through our submission form. Google requires sign-in for file uploads.",
    colorClass: "bg-primary shadow-lg shadow-primary/20",
  },
  {
    step: "2",
    title: "Admin Verification",
    desc: "Our team reviews each submission for quality and authenticity before publishing.",
    colorClass: "bg-tertiary shadow-lg shadow-tertiary/20",
  },
  {
    step: "3",
    title: "Student Access",
    desc: "View and download past papers for free without an account. You may be asked to complete a quick security check.",
    colorClass: "bg-secondary shadow-lg shadow-secondary/20",
  },
];

/**
 * Homepage numbers come from D1 via getHomepageStatsD1() (src/lib/d1.ts):
 * approved paper count, distinct syllabus paper count, user count, 8
 * newest papers — cached 1h. The old
 * Appwrite getHomepageData was removed on the migrate/cloudflare branch
 * (Appwrite reads are exhausted; the live site is down). Auth is deferred
 * (Phase 5) — getServerUser() below returns null for guests, so the page
 * renders logged-out until login lands.
 */

export default async function HomePage() {
  const user = await getServerUser();

  const {
    papersTotal,
    syllabusTotal,
    usersTotal,
    recentPapers,
  } = await getHomepageStatsD1();

  const stats: { label: string; value: number; icon: React.ReactNode }[] = [
    {
      label: "Question Papers",
      value: papersTotal,
      icon: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
          <line x1="16" y1="13" x2="8" y2="13"/>
          <line x1="16" y1="17" x2="8" y2="17"/>
          <polyline points="10 9 9 9 8 9"/>
        </svg>
      ),
    },
    {
      label: "Syllabi",
      value: syllabusTotal,
      icon: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
        </svg>
      ),
    },
    {
      label: "College",
      value: 1,
      icon: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3"/>
        </svg>
      ),
    },
    {
      label: "Students",
      value: usersTotal,
      icon: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
          <circle cx="9" cy="7" r="4"/>
          <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
          <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
        </svg>
      ),
    },
  ];

  const userName = user ? (user.name || user.username || "Scholar") : "";
  const userInitials = userName ? userName.slice(0, 2).toUpperCase() : "";

  return (
    <MainLayout
      title="Home"
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "student"}
      isLoggedIn={!!user}
      userName={userName}
      userInitials={userInitials}
      avatarUrl={user?.avatar_url || undefined}
      showSearch={false}
      >
      <div className="mx-auto px-6 relative" style={{ maxWidth: "var(--max-w)", zIndex: 1 }}>

        {/* ── Hero ── */}
        <section className="py-20 text-center rounded-[var(--radius-sm)] relative overflow-hidden mt-6 bg-surface shadow-ambient border border-outline-variant/5">
          {/* Subtle decorative blobs that complement the full-site gradient */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full opacity-[0.03]"
            style={{ background: "var(--color-primary)", filter: "blur(80px)" }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -right-24 w-96 h-96 rounded-full opacity-[0.03]"
            style={{ background: "var(--brand-blue)", filter: "blur(80px)" }}
          />

          <div className="relative z-10 px-6">
            {/* Big animated brand line — same size as the Academic Intelligence
                heading. "Exam" stays fixed; the second word rotates through
                what the site offers (Archive, Papers, Syllabi, Notes, Questions). */}
            <div
              className="ea-brand-line font-extrabold tracking-tight mx-auto max-w-4xl leading-[1.1] mb-8"
              aria-label="ExamArchive — Exam Papers, Syllabi, Notes and Questions"
            >
              <RotatingExamWord />
            </div>

            {/* Hero search — the main task is finding a paper, so search comes first */}
            <form
              action="/browse"
              method="get"
              role="search"
              className="mx-auto mb-8 max-w-xl"
            >
              <label htmlFor="hero-search" className="sr-only">
                Search papers
              </label>
              <div className="relative">
                <span
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-primary"
                  aria-hidden="true"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
                </span>
                <input
                  id="hero-search"
                  name="q"
                  type="search"
                  placeholder="Search by title, code, or name"
                  className="w-full rounded-[var(--radius-sm)] border border-outline-variant/20 bg-surface py-4 pl-12 pr-6 text-base font-medium shadow-lift outline-none placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary/20"
                />
              </div>
            </form>

            {/* Academic Vitality heading */}
            <h1
              className="text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl mx-auto max-w-4xl leading-[1.1]"
            >
              Academic Intelligence —{" "}
              <span className="ea-text-gradient-green">Past Papers &amp; Syllabi</span>
              {" "}for{" "}
              <span className="ea-text-gradient-blue">HGC Students.</span>
            </h1>
            <p className="mx-auto mt-8 max-w-2xl text-lg sm:text-xl font-medium" style={{ color: "var(--color-text-muted)" }}>
              Starting with <span className="text-primary font-bold">Haflong Government College</span>
              {" "}(Assam University) — free verified question papers, syllabi &amp; study resources for
              FYUGP students across all 13 departments. Try a worked example before you start a timed paper.
            </p>

            <div className="mt-12 flex flex-wrap justify-center gap-4">
              <Link prefetch={false} href="/browse" className="btn-primary text-base px-10 py-4 rounded-[var(--radius-sm)] shadow-lg hover:shadow-floating transition-all active:scale-95">
                Search papers
              </Link>
              <Link prefetch={false} href="/guides" className="rounded-[var(--radius-sm)] bg-primary-container px-8 py-4 text-base font-bold text-on-primary-container hover:underline">
                Study guides
              </Link>
              <Link prefetch={false} href="/submit-paper" className="text-base px-10 py-4 rounded-[var(--radius-sm)] border border-outline-variant/20 bg-surface font-semibold shadow-lift hover:shadow-floating transition-all active:scale-95">
                Submit a paper
              </Link>
            </div>
          </div>
        </section>

        {/* ── Transparency Statement ── */}
        <section className="py-8">
          <div
            className="rounded-[var(--radius-sm)] p-4 text-center border border-primary/10 shadow-sm"
            style={{
              background: "var(--brand-emerald-soft)",
            }}
          >
            <p className="text-sm font-bold flex items-center justify-center gap-2 flex-wrap min-h-[1.5rem]" style={{ color: "var(--brand-emerald-dark)" }}>
              <span className="material-symbols-outlined text-lg font-bold">analytics</span>
              <span className="uppercase tracking-widest text-xs opacity-70">Archive Status: </span>
              <strong>{pluralCount(papersTotal, "paper", "papers")}</strong>
              {" "}·{" "}
              <strong>{pluralCount(syllabusTotal, "syllabus", "syllabi")}</strong>
              {" "}·{" "}
              <strong>{pluralCount(usersTotal, "student", "students")}</strong>
            </p>
          </div>
        </section>

        {/* ── Stats Bar ── */}
        <section className="py-6 mb-4 ea-scroll-in">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {stats.map((s) => (
              <div
                key={s.label}
                className="bg-surface p-6 text-center rounded-[var(--radius-sm)] border border-outline-variant/10 shadow-lift group hover:shadow-ambient hover:-translate-y-1 transition-all duration-300"
              >
                <div
                  className="flex justify-center mb-3 text-primary group-hover:scale-110 transition-transform"
                >
                  {s.icon}
                </div>
                <div className="text-3xl font-extrabold tracking-tighter text-on-surface">
                  <AnimatedCounter value={s.value} />
                </div>
                <div className="text-[11px] font-bold uppercase tracking-widest mt-2 text-on-surface-variant/70">
                  {s.label}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ── Search ── */}
        <section className="py-10">
          <div className="flex flex-col items-center text-center mb-8">
            <h2 className="text-2xl font-extrabold tracking-tight mb-2">Search the Archive</h2>
            <p className="text-on-surface-variant font-medium text-sm">Find papers, syllabi, and notes by subject or code</p>
          </div>
          <HomeSearch />
        </section>

        <section className="py-8" aria-labelledby="home-guides">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 id="home-guides" className="text-xl font-extrabold tracking-tight">Study guides</h2>
            <Link prefetch={false} href="/guides" className="text-sm font-bold text-primary underline">
              All {ALL_GUIDES.length} guides →
            </Link>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {ALL_GUIDES.filter(g => ["General", "Commerce", "Physics"].includes(g.department)).map(g => (
              <Link key={g.slug} prefetch={false} href={`/guides/${g.slug}`}
                className="rounded-2xl border border-outline-variant/20 bg-surface p-5 shadow-lift transition-shadow hover:shadow-lg">
                <span className="text-xs font-bold uppercase tracking-widest text-primary">{g.department}</span>
                <h3 className="mt-2 text-base font-bold leading-snug">{g.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-on-surface-variant">{g.excerpt}</p>
              </Link>
            ))}
          </div>
        </section>

        {/* ── Recently Added Papers ── */}
        {recentPapers.length > 0 && (
          <section className="py-10 ea-scroll-in">
            <div className="flex items-center justify-between mb-6 gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="w-2 h-8 rounded-full bg-secondary" />
                <h2 className="text-xl font-extrabold tracking-tight">Recently Added</h2>
              </div>
              <Link prefetch={false}
                href="/browse"
                className="text-xs font-bold uppercase tracking-widest py-2 px-4 rounded-full bg-secondary-container text-secondary hover:bg-secondary hover:text-on-secondary transition-all"
              >
                Browse Recent
              </Link>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {recentPapers.map((paper) => (
                <PaperCard key={paper.id} paper={paper} />
              ))}
            </div>
          </section>
        )}

        {/* ── Browse by Programme ── */}
        <section className="py-10 ea-scroll-in">
          <div className="flex items-center gap-2 mb-6">
            <span className="w-2 h-8 rounded-full bg-primary" />
            <h2 className="text-xl font-extrabold tracking-tight">Browse by Programme</h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Link prefetch={false} href="/fyug-question-papers" className="rounded-[var(--radius-sm)] border p-6 hover:bg-gray-50 transition-all">
              <h3 className="font-bold text-lg">FYUG Question Papers</h3>
              <p className="text-sm text-gray-600 mt-1">NEP 2020 Four-Year Undergraduate Programme papers</p>
            </Link>
            <Link prefetch={false} href="/cbcs-question-papers" className="rounded-[var(--radius-sm)] border p-6 hover:bg-gray-50 transition-all">
              <h3 className="font-bold text-lg">CBCS Question Papers</h3>
              <p className="text-sm text-gray-600 mt-1">Choice Based Credit System previous year papers</p>
            </Link>
            <Link prefetch={false} href="/assam-university-question-papers" className="rounded-[var(--radius-sm)] border p-6 hover:bg-gray-50 transition-all">
              <h3 className="font-bold text-lg">Assam University Papers</h3>
              <p className="text-sm text-gray-600 mt-1">All programmes & departments in one place</p>
            </Link>
          </div>
        </section>

        {/* ── How It Works ── */}
        <section id="how-it-works" className="py-16 ea-scroll-in">
          <h2 className="mb-12 text-2xl font-extrabold tracking-tight text-center">How It Works</h2>
          <div className="grid gap-6 sm:grid-cols-3">
            {HOW_IT_WORKS.map((step) => (
              <div key={step.step} className="bg-surface p-8 text-center rounded-[var(--radius-sm)] border border-outline-variant/10 shadow-lift hover:shadow-ambient transition-all">
                <div
                  className={`mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-2xl text-xl font-black text-white ${step.colorClass}`}
                >
                  {step.step}
                </div>
                <h3 className="font-extrabold text-lg mb-2 tracking-tight">{step.title}</h3>
                <p className="text-sm leading-relaxed text-on-surface-variant font-medium">
                  {step.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* ── Community Contribution ── */}
        <section className="py-10 ea-scroll-in">
          <div
            className="p-10 sm:p-14 flex flex-col sm:flex-row items-center gap-8 rounded-[var(--radius-sm)] shadow-floating border border-primary/10 relative overflow-hidden"
            style={{ background: "var(--brand-emerald-soft)" }}
          >
            <div className="absolute top-0 right-0 w-64 h-64 bg-primary opacity-5 rounded-full -mr-20 -mt-20 blur-3xl" />
            
            {/* Graduation cap SVG */}
            <div className="shrink-0 w-20 h-20 rounded-3xl bg-white flex items-center justify-center shadow-lift text-primary" aria-hidden="true">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 10v6M2 10l10-5 10 5-10 5z"/>
                <path d="M6 12v5c3 3 9 3 12 0v-5"/>
              </svg>
            </div>
            <div className="flex-1 min-w-0 text-center sm:text-left relative z-10">
              <h2 className="text-2xl font-extrabold mb-2 tracking-tight">Have question papers to share?</h2>
              <p className="text-base font-medium text-on-surface-variant">
                The ExamArchive team collects and verifies papers and syllabi. If you have
                papers we don&apos;t have yet, let us know and we&apos;ll add them.
              </p>
            </div>
            <Link prefetch={false} href="/contact" className="btn-primary text-base px-10 py-4 rounded-[var(--radius-sm)] shadow-lg hover:shadow-floating transition-all active:scale-95 shrink-0 whitespace-nowrap">
              Contact Us
            </Link>
          </div>
        </section>

      </div>
    </MainLayout>
  );
}
