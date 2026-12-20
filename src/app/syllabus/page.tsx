import type { Metadata } from "next";
import Link from "next/link";
import { getServerUser } from "@/lib/auth-cf";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import { SYLLABUS_DEPARTMENTS, SYLLABUS_DEPARTMENT_SLUGS, syllabusDeptForSubjectValue } from "@/lib/syllabus-departments";
import { countSyllabusSlots, formatSyllabusPaperCount, normalizePaperCode, syllabusSlotKey } from "@/lib/syllabus-table";
import { getAllSyllabusRows } from "@/lib/syllabus-cache";
import { SYLLABUS_DISABLED } from "@/lib/site-flags";
import SyllabusUnavailable from "@/components/SyllabusUnavailable";

export const metadata: Metadata = {
  title: "Syllabus Library by Department",
  description:
    "Browse Assam University FYUG syllabus by department — 13 departments from Haflong Government College, 500+ papers with unit-wise syllabus content and free PDF downloads.",
  keywords: [
    "syllabus library",
    "Assam University syllabus",
    "FYUGP syllabus",
    "Haflong Government College syllabus",
    "department syllabus",
  ],
  alternates: { canonical: "/syllabus" },
  openGraph: {
    title: "Syllabus Library | ExamArchive",
    description:
      "Assam University FYUG syllabus by department — 13 departments, 500+ papers, unit-wise content and free PDF downloads.",
    url: "https://examarchive.dev/syllabus",
    type: "website",
  },
};

interface DeptCounts {
  papers: number;
  units: number;
}

export default async function SyllabusPage() {
  // Temporary: syllabus disabled while all 517 papers are being verified.
  // Checked before any user lookup or data fetch so a hit costs zero reads.
  if (SYLLABUS_DISABLED) {
    return <SyllabusUnavailable />;
  }
  const user = await getServerUser();
  const userName = user ? (user.name || user.username || "Scholar") : "";
  const userInitials = userName ? userName.slice(0, 2).toUpperCase() : "";

  // ── Per-department counts from the syllabus table. The `subject` field
  // is inconsistent in the data (Mathematics stores the code "MTM", the
  // other 12 departments store the full name like "Physics"), so resolve
  // it through syllabusDeptForSubjectValue. Codes are canonicalised, so
  // "PHYSEC-101" + "PHYSEC101" count once.
  // Uses the shared 7-day syllabus cache instead of re-reading all rows
  // from Appwrite on every visit.
  const counts = new Map<string, DeptCounts>();
  try {
    // Slot-based counts: variants/duplicate prefixes fill one of the 40
    // FYUG slots per department (see syllabusSlotKey). Units are the
    // union of real unit numbers (>0) per held slot, so variant papers
    // do not double-count and unit-0 practical rows do not inflate.
    // EES has no slot structure: its papers count as-is.
    const bySubject = new Map<string, { codes: string[]; slotUnits: Map<string, Set<number>> }>();
    const rows = await getAllSyllabusRows();
    for (const row of rows) {
      const dept = syllabusDeptForSubjectValue(String(row.subject ?? ""));
      if (!dept) continue;
      const code = normalizePaperCode(String(row.paper_code ?? ""));
      if (!code) continue;
      if (!bySubject.has(dept.slug)) bySubject.set(dept.slug, { codes: [], slotUnits: new Map() });
      const entry = bySubject.get(dept.slug)!;
      entry.codes.push(code);
      const unitKey = dept.slug === "ees" || dept.slug === "vac" ? code : syllabusSlotKey(code);
      const unit = Number(row.unit_number ?? 0);
      if (unitKey && unit > 0) {
        if (!entry.slotUnits.has(unitKey)) entry.slotUnits.set(unitKey, new Set());
        entry.slotUnits.get(unitKey)!.add(unit);
      }
    }
    for (const [subject, entry] of bySubject.entries()) {
      let units = 0;
      for (const unitSet of entry.slotUnits.values()) units += unitSet.size;
      const papers = subject === "ees" || subject === "vac"
        ? new Set(entry.codes).size
        : countSyllabusSlots(entry.codes);
      counts.set(subject, { papers, units });
    }
  } catch {
    // DB unreachable — directory still renders with zero counts
  }

  const totalPapers = Array.from(counts.values()).reduce((sum, c) => sum + c.papers, 0);

  return (
    <MainLayout
      title="Syllabus Library"
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "Syllabus" }]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "student"}
      isLoggedIn={!!user}
      userName={userName}
      userInitials={userInitials}
    >
      <section className="mx-auto w-full px-4 pb-16 pt-8" style={{ maxWidth: "var(--max-w)" }}>
        <div className="rounded-3xl border border-outline-variant/40 bg-surface p-6 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
            Syllabus Library
          </p>
          <h1 className="mt-2 text-2xl font-black text-on-surface sm:text-3xl">
            Haflong Government College Syllabus by Department
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-on-surface-variant">
            FYUG syllabus from Haflong Government College, organised by department. Pick a
            department to see its papers with unit-wise syllabus content, or download the
            official departmental syllabus PDF.
          </p>
          <p className="mt-2 text-sm text-on-surface-variant">
            13 departments + EES + VAC · {totalPapers} papers · Assam University · FYUGP
          </p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SYLLABUS_DEPARTMENT_SLUGS.map((slug) => {
            const info = SYLLABUS_DEPARTMENTS[slug];
            const c = counts.get(slug);
            return (
              <Link
                key={slug}
                prefetch={false}
                href={`/syllabus/${slug}`}
                className="group flex flex-col gap-2 rounded-[var(--radius-sm)] border border-outline-variant/30 bg-surface p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md"
                style={{ textDecoration: "none", color: "inherit" }}
              >
                <p className="text-lg font-bold text-on-surface">{info.name}</p>
                <p className="text-sm leading-relaxed text-on-surface-variant">{info.blurb}</p>
                <p className="mt-auto pt-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition-all group-hover:opacity-90" style={{ background: "var(--color-primary)" }}>
                    {c ? `${formatSyllabusPaperCount(c.papers, slug !== "ees" && slug !== "vac")} · ${c.units} units` : "View syllabus"} →
                  </span>
                </p>
              </Link>
            );
          })}
        </div>
      </section>
    </MainLayout>
  );
}
