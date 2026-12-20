import type { Metadata } from "next";
import { notFound } from "next/navigation";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import Link from "next/link";
import { SEM2_PAPERS, sem2PaperByCode, sem2UnitsCovered } from "@/lib/notes-sem2";
import { syllabusDeptSlugForPaperCode } from "@/lib/syllabus-departments";

const DISCLAIMER =
  "These notes belong to the source institutions and authors named on each card. ExamArchive does not host them; we link to the original source with credit. Use them with your syllabus and textbooks. Found a broken or wrong link? Report it via Doubts or the contact page.";

export function generateStaticParams() {
  return SEM2_PAPERS.map((p) => ({ code: p.code }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  const paper = sem2PaperByCode(code);
  if (!paper) return { title: "Semester 2 Notes" };
  return {
    title: `${paper.code} Notes - ${paper.title} (Semester 2)`,
    description: `Free linked study notes for ${paper.code} ${paper.title} (Semester 2, FYUGP, Assam University), unit by unit from IGNOU, NPTEL, SWAYAM and university sources, with credit to the original publishers.`,
    alternates: { canonical: `/notes/sem2/${paper.code}` },
  };
}

export default async function Sem2NotesPaperPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const paper = sem2PaperByCode(code);
  if (!paper) notFound();

  const deptSlug = syllabusDeptSlugForPaperCode(paper.code);
  const covered = sem2UnitsCovered(paper);

  return (
    <MainLayout
      title={`${paper.code} Notes`}
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Notes", href: "/notes" },
        { label: `${paper.code} - ${paper.title}` },
      ]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole="student"
      isLoggedIn={false}
      userName=""
      userInitials=""
    >
      <section className="mx-auto px-4 py-10" style={{ maxWidth: "var(--max-w)" }}>
        <p
          className="text-[11px] font-black uppercase tracking-widest"
          style={{ color: "var(--color-primary)" }}
        >
          Semester 2 - {paper.department} - {paper.type}
        </p>
        <h1 className="mt-1 text-2xl font-bold leading-snug">
          {paper.code} - {paper.title}
        </h1>
        <p className="mt-2 text-sm leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
          {paper.resources.length} linked notes resources covering {covered} of 5 units.
          Each card opens the original source in a new tab.
        </p>
        <div className="mt-4 flex flex-wrap gap-2 text-sm font-bold">
          {deptSlug && (
            <Link
              prefetch={false}
              href={`/syllabus/paper/${deptSlug}/${paper.code}`}
              className="rounded-lg border border-outline-variant/20 bg-surface px-3 py-2"
              style={{ color: "var(--color-primary)" }}
            >
              <span className="material-symbols-outlined align-middle text-base mr-1" aria-hidden="true">
                menu_book
              </span>
              Syllabus
            </Link>
          )}
          <Link
            prefetch={false}
            href={`/browse?q=${encodeURIComponent(paper.code)}`}
            className="rounded-lg border border-outline-variant/20 bg-surface px-3 py-2"
            style={{ color: "var(--color-primary)" }}
          >
            <span className="material-symbols-outlined align-middle text-base mr-1" aria-hidden="true">
              description
            </span>
            Question papers
          </Link>
        </div>
        <p
          className="mt-4 rounded-xl border border-outline-variant/10 bg-surface px-4 py-3 text-xs leading-relaxed"
          style={{ color: "var(--color-text-muted)" }}
        >
          {DISCLAIMER}
        </p>

        {paper.units.map((unit) => {
          const resources = paper.resources
            .filter((r) => r.units.includes(unit.number))
            .sort((a, b) => b.score - a.score);
          return (
            <div key={unit.number} className="mt-8">
              <h2 className="text-base font-bold leading-snug">
                Unit {unit.number}
                {unit.title ? <span className="font-semibold"> - {unit.title}</span> : null}
              </h2>
              {resources.length === 0 ? (
                <p
                  className="mt-3 rounded-xl border border-dashed border-outline-variant/30 bg-surface px-4 py-3 text-sm"
                  style={{ color: "var(--color-text-muted)" }}
                >
                  No verified notes yet for this unit.{" "}
                  <Link prefetch={false} href="/doubts" className="font-bold" style={{ color: "var(--color-primary)" }}>
                    Request notes on Doubts
                  </Link>
                </p>
              ) : (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {resources.map((r) => (
                    <a
                      key={r.id}
                      href={r.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block min-w-0 rounded-xl border border-outline-variant/10 bg-surface p-4 hover:shadow-lg transition-shadow"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="min-w-0 text-sm font-bold leading-snug break-words">{r.title}</h3>
                        <span
                          className="material-symbols-outlined shrink-0 text-base"
                          style={{ color: "var(--color-primary)" }}
                          aria-hidden="true"
                        >
                          open_in_new
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
                        {[r.author, r.institution].filter(Boolean).join(" - ")}
                      </p>
                      <p className="mt-1 text-[11px] font-bold uppercase tracking-wide" style={{ color: "var(--color-text-muted)" }}>
                        {[r.kind, r.language, `Match ${r.score}/5`].filter(Boolean).join(" - ")}
                      </p>
                      {r.matchNote && (
                        <p className="mt-2 text-xs leading-relaxed break-words" style={{ color: "var(--color-text-muted)" }}>
                          {r.matchNote}
                        </p>
                      )}
                      <p className="mt-2 text-[11px]" style={{ color: "var(--color-text-muted)" }}>
                        Source: {r.institution || "original publisher"} - linked with credit, not hosted here.
                      </p>
                    </a>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </section>
    </MainLayout>
  );
}
