import type { Metadata } from "next";
import Link from "next/link";
import { getServerUser } from "@/lib/auth-cf";
import HomeSearch from "@/components/HomeSearch";
import PaperCard from "@/components/PaperCard";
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

export default async function HomePage() {
  const user = await getServerUser();

  const {
    papersTotal,
    syllabusTotal,
    usersTotal,
    recentPapers,
    feedbackEntries,
  } = await getHomepageStatsD1();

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
      showRightColumn={!!user}
      >
      <div className="mx-auto px-6 relative" style={{ maxWidth: "var(--max-w)", zIndex: 1 }}>

        <section className="relative z-10 mx-auto max-w-3xl py-6 text-center sm:py-10">
          <p className="text-sm font-bold tracking-wide text-primary">ExamArchive</p>
          <h1
            className="my-3 text-[clamp(1.75rem,9vw,2.25rem)] font-extrabold tracking-tight sm:text-5xl lg:text-6xl mx-auto max-w-4xl leading-[1.1]"
          >
            Academic Intelligence —{" "}
            <span className="ea-text-gradient-green">Past Papers &amp; Syllabi</span>
            {" "}for{" "}
            <span className="ea-text-gradient-blue">HGC Students.</span>
          </h1>
          <p className="mb-5 text-sm text-on-surface-variant">Haflong Government College · Assam University</p>
          <HomeSearch />
          <nav aria-label="Study resources" className="mx-auto mt-4 grid max-w-xl grid-cols-2 gap-2 text-sm font-bold text-primary sm:flex sm:flex-wrap sm:justify-center">
            <Link href="/browse" prefetch={false} className="ea-control rounded-xl px-2 py-3 sm:px-4">Browse papers</Link>
            <Link href="/syllabus" prefetch={false} className="ea-control rounded-xl px-2 py-3 sm:px-4">Syllabi</Link>
            <Link href="/notes" prefetch={false} className="ea-control rounded-xl px-2 py-3 sm:px-4">Study notes</Link>
            <Link href="/guides" prefetch={false} className="ea-control rounded-xl px-2 py-3 sm:px-4">Study guides</Link>
          </nav>
          <p className="mt-2 text-sm text-on-surface-variant">Past papers are free to download without signing in.</p>
        </section>

        {/* ── Transparency Statement ── */}
        <section className="pb-3">
          <div
            className="rounded-[var(--radius-sm)] p-4 text-center border border-primary/10 shadow-sm"
            style={{
              background: "var(--brand-emerald-soft)",
            }}
          >
            <p className="text-sm font-bold flex items-center justify-center gap-2 flex-wrap min-h-[1.5rem]" style={{ color: "var(--color-primary)" }}>
              <span className="material-symbols-outlined text-lg font-bold">analytics</span>
              <span className="uppercase tracking-widest text-xs">Archive Status: </span>
              <strong>{pluralCount(papersTotal, "paper", "papers")}</strong>
              {" "}·{" "}
              <strong>{pluralCount(syllabusTotal, "syllabus", "syllabi")}</strong>
              {" "}·{" "}
              <strong>{pluralCount(usersTotal, "registered account", "registered accounts")}</strong>
            </p>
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

        <section className="py-8" aria-labelledby="home-guides">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 id="home-guides" className="text-xl font-extrabold tracking-tight">Study guides</h2>
            <Link prefetch={false} href="/guides" className="btn-primary min-h-11 rounded-xl px-5 py-2 text-sm font-bold">
              All {ALL_GUIDES.length} guides →
            </Link>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {ALL_GUIDES.filter(g => ["General", "Commerce", "Physics"].includes(g.department)).map(g => (
              <Link key={g.slug} prefetch={false} href={`/guides/${g.slug}`}
                className="ea-link-card rounded-2xl border border-outline-variant/20 bg-surface p-5 shadow-lift transition-shadow hover:shadow-lg">
                <span className="text-xs font-bold uppercase tracking-widest text-primary">{g.department}</span>
                <h3 className="mt-2 text-base font-bold leading-snug">{g.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-on-surface-variant">{g.excerpt}</p>
                <span className="mt-4 inline-block text-sm font-bold text-primary">Read guide →</span>
              </Link>
            ))}
          </div>
        </section>

        {/* ── Browse by Programme ── */}
        <section className="py-10 ea-scroll-in">
          <div className="flex items-center gap-2 mb-6">
            <span className="w-2 h-8 rounded-full bg-primary" />
            <h2 className="text-xl font-extrabold tracking-tight">Browse by Programme</h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Link prefetch={false} href="/fyug-question-papers" className="ea-link-card rounded-[var(--radius-sm)] border p-6 hover:bg-surface-container-low transition-all">
              <h3 className="font-bold text-lg">FYUG Question Papers →</h3>
              <p className="text-sm text-on-surface-variant mt-1">NEP 2020 Four-Year Undergraduate Programme papers</p>
            </Link>
            <Link prefetch={false} href="/cbcs-question-papers" className="ea-link-card rounded-[var(--radius-sm)] border p-6 hover:bg-surface-container-low transition-all">
              <h3 className="font-bold text-lg">CBCS Question Papers →</h3>
              <p className="text-sm text-on-surface-variant mt-1">Choice Based Credit System previous year papers</p>
            </Link>
            <Link prefetch={false} href="/assam-university-question-papers" className="ea-link-card rounded-[var(--radius-sm)] border p-6 hover:bg-surface-container-low transition-all">
              <h3 className="font-bold text-lg">Assam University Papers →</h3>
              <p className="text-sm text-on-surface-variant mt-1">All programmes & departments in one place</p>
            </Link>
          </div>
        </section>

        {/* ── How It Works ── */}
        <section id="how-it-works" className="py-16 ea-scroll-in">
          <h2 className="mb-12 text-2xl font-extrabold tracking-tight text-center">How It Works</h2>
          <div className="grid gap-6 sm:grid-cols-3">
            {HOW_IT_WORKS.map((step) => (
              <div key={step.step} className="bg-surface p-8 text-center rounded-[var(--radius-sm)] border border-outline-variant/10 shadow-lift transition-all">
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

        {feedbackEntries?.length > 0 && (
          <section className="py-6">
            <h2 className="mb-4 text-xl font-bold">Student feedback</h2>
            <div className="grid gap-4 md:grid-cols-3">
              {feedbackEntries.map(entry => (
                <figure className="card break-words p-4" key={entry.id}>
                  <blockquote>{entry.text}</blockquote>
                  <figcaption className="mt-3 text-sm">{entry.name}</figcaption>
                </figure>
              ))}
            </div>
          </section>
        )}

        {/* ── Community Contribution ── */}
        <section className="py-10 ea-scroll-in">
          <div
            className="p-5 sm:p-14 flex flex-col sm:flex-row items-center gap-8 rounded-[var(--radius-sm)] shadow-floating border border-primary/10 relative overflow-hidden"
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
                Submit one PDF using Google Forms. Google requires sign-in for uploads. Our team reviews every submission before publishing.
              </p>
            </div>
            <Link prefetch={false} href="/submit-paper" className="btn-primary text-base px-10 py-4 rounded-[var(--radius-sm)] shadow-lg hover:shadow-floating transition-all active:scale-95 shrink-0 whitespace-nowrap">
              Submit a paper
            </Link>
          </div>
        </section>

      </div>
    </MainLayout>
  );
}
