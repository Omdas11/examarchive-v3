import { formatOf, formats } from "@/lib/notes-formats";
import { readings } from "@/lib/notes-sem2-readings";
import { getServerUser } from "@/lib/auth-cf";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import Link from "next/link";
import { SEM2_PAPERS, sem2PaperByCode, sem2UnitsCovered } from "@/lib/notes-sem2";
import { syllabusDeptSlugForPaperCode } from "@/lib/syllabus-departments";

const DISCLAIMER =
  "Human review is pending. No verified ExamArchive notes are available for this paper yet. These external materials belong to the source institutions and authors named on each card. ExamArchive does not host them; we link to the original source with credit. Use them with your syllabus and textbooks. Found a broken or wrong link? Report it via Doubts or the contact page.";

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
    description: `Study resources for ${paper.code} ${paper.title} (Semester 2, FYUGP, Assam University), unit by unit from IGNOU, NPTEL, SWAYAM and university sources, with credit to the original publishers.`,
    ...(paper.resources.length ? {} : { robots: { index: false, follow: true } }),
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
  const paperOnly = paper.resources.filter(r => !r.units.length);
  const sections = paperOnly.length
    ? [{ number: 0, title: "Practical resources for the whole paper" }, ...paper.units]
    : paper.units;
  const user = await getServerUser();
  const name = user ? user.name || user.username || "Scholar" : "";

  return (
    <MainLayout
      title={`${paper.code} Notes`}
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Semester 2 Notes", href: "/notes#semester-2" },
        { label: `${paper.code} - ${paper.title}` },
      ]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "student"}
      isLoggedIn={!!user}
      userName={name}
      userInitials={name.slice(0, 2).toUpperCase()}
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
          {paperOnly.length && !covered
            ? "These practical resources apply to the paper as a whole. Individual unit matches are pending."
            : paper.resources.length
            ? `Sources are available for ${covered} of ${paper.units.length} units. Some cover only selected topics. Each link opens the original source in a new tab.`
            : "No sources are listed for this paper yet. You can request notes for a unit below."}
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
            Previous year papers
          </Link>
        </div>
        <p
          className="mt-4 rounded-xl border border-outline-variant/10 bg-surface px-4 py-3 text-xs leading-relaxed"
          style={{ color: "var(--color-text-muted)" }}
        >
          {DISCLAIMER}
        </p>

        <nav aria-label="Jump to unit or readings" className="mt-5 flex flex-wrap gap-2 text-sm font-semibold text-primary">
          {paper.units.map(u => <a key={u.number} href={`#unit-${u.number}`} className="rounded-lg border px-3 py-2">Unit {u.number}</a>)}
          {readings[paper.code] && <a href="#readings" className="rounded-lg border px-3 py-2">Recommended readings</a>}
        </nav>
        {sections.map((unit) => {
          const resources = paper.resources
            .filter((r) => unit.number ? r.units.includes(unit.number) : !r.units.length)
            .sort((a, b) => b.score - a.score);
          return (
            <div key={unit.number} id={`unit-${unit.number}`} className="mt-8 scroll-mt-24 border-t border-outline-variant/30 pt-5">
              <h2 className="text-base font-bold leading-snug">
                {unit.number ? `Unit ${unit.number}` : unit.title}
                {unit.number && unit.title ? <span className="font-semibold"> - {unit.title}</span> : null}
              </h2>
              {[formats[0], "questions", ...formats.slice(1)].map((section) => {
                if (section === "questions" && !unit.number) return null;
                if (section === "questions") return (
                  <Link key={section} prefetch={false}
                    className="mt-4 inline-block text-sm font-bold text-primary underline underline-offset-4"
                    href={deptSlug
                      ? `/syllabus/paper/${deptSlug}/${paper.code}#unit-${unit.number}`
                      : `/browse?q=${encodeURIComponent(paper.code)}`}>
                    {deptSlug ? `Unit ${unit.number} syllabus and available past questions` : "Search previous year papers"}
                  </Link>
                );
                const items = resources.filter(r => formatOf(r) === section);
                if (!items.length) return null;
                return (
                  <section key={section} className="mt-5">
                    <h3 className="text-sm font-bold text-primary">{section} · {items.length}</h3>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      {items.map((r) => (
                        <a
                          key={r.id}
                          href={r.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block min-w-0 rounded-xl border border-outline-variant/10 bg-surface p-4 hover:shadow-lg transition-shadow"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="min-w-0 text-sm font-bold leading-snug break-words">{r.title}</h4>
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
                            {[r.kind, r.language].filter(Boolean).join(" - ")}
                          </p>
                        </a>
                      ))}
                    </div>
                  </section>
                );
              })}
              {resources.length === 0 && (
                <p
                  className="mt-3 rounded-xl border border-dashed border-outline-variant/30 bg-surface px-4 py-3 text-sm"
                  style={{ color: "var(--color-text-muted)" }}
                >
                  No sources listed for this unit yet.{" "}
                  <Link prefetch={false} href="/doubts" className="font-bold" style={{ color: "var(--color-primary)" }}>
                    Request notes on Doubts
                  </Link>
                </p>
              )}
            </div>
          );
        })}
        {readings[paper.code] && (
          <details id="readings" className="mt-10 scroll-mt-24 rounded-xl border border-outline-variant/30 bg-surface p-4">
            <summary className="cursor-pointer font-bold">Recommended textbooks and readings</summary>
            <p className="mt-2 text-sm">From the {paper.code} syllabus. These references apply to the whole paper.</p>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed break-words">
              {readings[paper.code].map((entry, i) => <li key={i}>{entry}</li>)}
            </ol>
          </details>
        )}
      </section>
    </MainLayout>
  );
}
