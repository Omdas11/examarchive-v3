import { ReadingDirectory } from "@/components/Sem7Readings";
import { ArrowDown, ArrowRight, LibraryBig, FileText } from "lucide-react";
import "@/app/notes/notes.css";
import Library from "./Library";
import { formats, formatOf } from "@/lib/notes-formats";
import type { Metadata } from "next";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import Link from "next/link";
import { NOTES_PAPERS, totalPages, totalNotesPages } from "@/lib/notes";
import { SEM2_PAPERS, SEM2_DEPARTMENTS, sem2UnitsCovered } from "@/lib/notes-sem2";
import { getServerUser } from "@/lib/auth-cf";

export const metadata: Metadata = {
  title: "Notes - Semester 2 Library and 7th Semester Notes",
  description:
    "Free notes for FYUGP Assam University students: Semester 2 Notes Library with unit-wise linked notes from IGNOU, NPTEL, SWAYAM and university sources, plus AI-generated 7th semester notes for PHYDSC401T, PHYDSC402T, PHYDSC403T and CHM-DSM-401.",
  alternates: { canonical: "/notes" },
};

const DISCLAIMER =
  "AI-generated study notes · Use with caution. Human verification is pending. These are unofficial Semester 7 materials. Use them with your syllabus and textbooks, and check the Assam University questions listed on each paper page against the original papers.";

export default async function NotesPage() {
  const total = totalNotesPages();
  const user = await getServerUser();
  const userName = user ? (user.name || user.username || "Scholar") : "";
  const userInitials = userName ? userName.slice(0, 2).toUpperCase() : "";
  return (
    <MainLayout
      title="Study Notes"
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "Study Notes" }]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "student"}
      isLoggedIn={!!user}
      userName={userName}
      userInitials={userInitials}
    >
      <section className="notes-ui mx-auto px-4 py-8" style={{ maxWidth: "var(--max-w)" }}>
        <h1 className="text-2xl font-bold">Study Notes</h1>
        <nav aria-label="Jump to semester" className="mt-4 flex flex-wrap gap-2 text-sm font-bold">
          <a href="#semester-2" className="notes-button notes-primary"><LibraryBig size={18} aria-hidden="true" />Semester 2<span className="hidden sm:inline">sources</span> <ArrowDown size={16} aria-hidden="true" /></a>
          <a href="#semester-7" className="notes-button"><FileText size={18} aria-hidden="true" />Semester 7<span className="hidden sm:inline">AI PDFs</span> <ArrowDown size={16} aria-hidden="true" /></a>
          <a href="#semester-7-readings" className="notes-button">Semester 7 readings <ArrowDown size={16} aria-hidden="true" /></a>
        </nav>
        <h2 id="semester-2" className="mt-8 scroll-mt-24 text-xl font-bold">Semester 2 Notes Library</h2>
        <p className="mt-2 text-sm leading-relaxed">
          {SEM2_PAPERS.reduce((sum, p) => sum + p.resources.length, 0)} external resources across {SEM2_DEPARTMENTS.length} departments.
          Choose a paper to see sources by unit, past questions and available syllabus readings.
        </p>
        <p className="mt-2 text-sm text-on-surface-variant">
          Human review is pending. Sources may cover only part of a unit. Links open on the original publishers’ sites.
        </p>
        <Library departments={SEM2_DEPARTMENTS} papers={SEM2_PAPERS.map(p => ({
          code: p.code, title: p.title, type: p.type, department: p.department,
          covered: sem2UnitsCovered(p), units: p.units.length, count: p.resources.length,
          kinds: formats.filter(k => p.resources.some(r => formatOf(r) === k)),
        }))} />
        <ReadingDirectory />
        <h2 id="semester-7" className="mt-8 scroll-mt-24 text-xl font-bold">7th Semester Notes</h2>
        <p className="mt-2 text-sm leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
          AI-generated PDFs for all 20 units of the 7th semester — {total} pages across 4 papers.
          Each unit starts with its top 2 high-mark topics, then any available Assam University questions
          for that unit, then extra important questions. Read a unit, then attempt its questions
          from the notes before you check anything else.
        </p>
        <p
          className="mt-4 rounded-xl border border-amber-500/60 bg-amber-500/10 px-4 py-3 text-sm leading-relaxed"
          style={{ color: "var(--color-text-muted)" }}
        >
          {DISCLAIMER}
        </p>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {NOTES_PAPERS.map((paper) => (
            <Link prefetch={false}
              key={paper.slug}
              href={`/notes/${paper.slug}`}
              className="notes-card"
            >
              <div className="flex items-center justify-between gap-2">
                <p
                  className="text-[11px] font-black uppercase tracking-widest"
                  style={{ color: "var(--color-primary)" }}
                >
                  {paper.code}
                </p>
                <span
                  className="rounded-full px-3 py-1 text-[11px] font-bold"
                  style={{
                    background: "var(--brand-emerald-soft)",
                    color: "var(--brand-emerald-dark)",
                  }}
                >
                  {totalPages(paper)} pages
                </span>
              </div>
              <h3 className="mt-2 text-base font-bold leading-snug">{paper.name}</h3>
              <p
                className="mt-2 text-sm leading-relaxed"
                style={{ color: "var(--color-text-muted)" }}
              >
                {paper.blurb}
              </p>
              <ul className="mt-4 space-y-3">
                {paper.units.map((unit) => (
                  <li key={unit.number} className="flex items-baseline justify-between gap-3 text-[15px] leading-relaxed">
                    <span className="leading-snug">
                      <span className="font-bold">{unit.label}:</span> {unit.title}
                    </span>
                    <span
                      className="shrink-0 text-xs font-semibold"
                      style={{ color: "var(--color-text-muted)" }}
                    >
                      {unit.pages} pp
                    </span>
                  </li>
                ))}
              </ul>
              <p className="notes-action">
                View all 5 units
                <ArrowRight size={18} aria-hidden="true" />
              </p>
            </Link>
          ))}
        </div>

      </section>
    </MainLayout>
  );
}
