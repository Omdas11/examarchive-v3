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
    "Free notes for FYUGP Assam University students: Semester 2 Notes Library with unit-wise linked notes from IGNOU, NPTEL, SWAYAM and university sources, plus written 7th semester notes for PHYDSC401T, PHYDSC402T, PHYDSC403T and CHM-DSM-401.",
  alternates: { canonical: "/notes" },
};

const DISCLAIMER =
  "These are student study notes written for the 7th semester (FYUGP, Assam University, Haflong Government College). They are not official university material. Use them with your syllabus and textbooks, and check the Assam University questions listed on each paper page against the original papers.";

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
      <section className="mx-auto px-4 py-10" style={{ maxWidth: "var(--max-w)" }}>
        <h1 className="text-2xl font-bold">Study Notes</h1>
        <nav aria-label="Jump to semester" className="mt-4 flex flex-wrap gap-3 text-sm font-bold">
          <a href="#semester-2" className="rounded-full border px-4 py-2 hover:underline">Semester 2 sources</a>
          <a href="#semester-7" className="rounded-full border px-4 py-2 hover:underline">Semester 7 PDFs</a>
        </nav>
        <h2 id="semester-7" className="mt-8 scroll-mt-24 text-xl font-bold">7th Semester Notes</h2>
        <p className="mt-2 text-sm leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
          Written notes for all 20 units of the 7th semester — {total} pages across 4 papers.
          Each unit starts with its top 2 high-mark topics, then any available Assam University questions
          for that unit, then extra important questions. Read a unit, then attempt its questions
          from the notes before you check anything else.
        </p>
        <p
          className="mt-4 rounded-2xl border border-outline-variant/10 bg-surface px-4 py-3 text-xs leading-relaxed"
          style={{ color: "var(--color-text-muted)" }}
        >
          {DISCLAIMER}
        </p>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {NOTES_PAPERS.map((paper) => (
            <Link prefetch={false}
              key={paper.slug}
              href={`/notes/${paper.slug}`}
              className="rounded-3xl border border-outline-variant/10 bg-surface p-6 hover:shadow-lg transition-shadow"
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
              <p className="mt-4 text-sm font-bold" style={{ color: "var(--color-primary)" }}>
                View all 5 units
                <span className="material-symbols-outlined align-middle text-base ml-1" aria-hidden="true">
                  arrow_forward
                </span>
              </p>
            </Link>
          ))}
        </div>

        <h2 id="semester-2" className="mt-14 scroll-mt-24 text-xl font-bold">Semester 2 Notes Library</h2>
        <p className="mt-2 text-sm leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
          Linked study notes for Semester 2 papers, unit by unit, from IGNOU, NPTEL, SWAYAM
          and university sources. These notes belong to the source institutions and authors;
          ExamArchive links to the original source with credit and does not host them.
          Some sources cover only part of a unit. Check the topics against your syllabus.
        </p>
        {SEM2_DEPARTMENTS.map((dept) => (
          <div key={dept} className="mt-8">
            <h3 className="text-base font-bold">{dept}</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {SEM2_PAPERS.filter((p) => p.department === dept).map((paper) => (
                <Link
                  prefetch={false}
                  key={paper.code}
                  href={`/notes/sem2/${paper.code}`}
                  className="block min-w-0 rounded-xl border border-outline-variant/10 bg-surface p-4 hover:shadow-lg transition-shadow"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p
                      className="text-[11px] font-black uppercase tracking-widest"
                      style={{ color: "var(--color-primary)" }}
                    >
                      {paper.code}
                    </p>
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold"
                      style={{
                        background: "var(--brand-emerald-soft)",
                        color: "var(--brand-emerald-dark)",
                      }}
                    >
                      {paper.type}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-bold leading-snug break-words">{paper.title}</p>
                  <p className="mt-2 text-xs" style={{ color: "var(--color-text-muted)" }}>
                    {sem2UnitsCovered(paper)}/{paper.units.length} units · {paper.resources.length} {paper.resources.length === 1 ? "source" : "sources"}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        ))}
      </section>
    </MainLayout>
  );
}
