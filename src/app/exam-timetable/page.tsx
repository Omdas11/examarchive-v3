import type { Metadata } from "next";
import { getServerUser } from "@/lib/auth-cf";
import { getAllSyllabusRows } from "@/lib/syllabus-cache";
import { getApprovedPapersForTimetable } from "@/lib/timetable-papers";
import { SYLLABUS_DISABLED } from "@/lib/site-flags";
import {
  dedupeSyllabusRowsByUnit,
  normalizePaperCode,
} from "@/lib/syllabus-table";
import { syllabusDeptSlugForPaperCode } from "@/lib/syllabus-departments";
import {
  defaultExamDate,
  HGC_EXAM_DATES,
  HGC_EXAM_ITEMS,
} from "@/lib/hgc-exam-timetable";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import ExamTimetableClient, {
  type ExamTimetableSummary,
  type RelatedPaperLink,
  type TimetableLookupEntry,
} from "./ExamTimetableClient";

/**
 * Server-sliced by exam date (2026-12-12): the old page shipped all
 * 267 slots + the full lookup + a subjects x dates grid in one
 * 326 KB HTML document. Now each ?date=YYYY-MM-DD URL renders only
 * that day's slots (default: today / next upcoming exam), date chips
 * are crawlable links, and ?q= / ?filter= are server-side too.
 */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; q?: string }>;
}): Promise<Metadata> {
  const { date, q } = await searchParams;
  const validDate = HGC_EXAM_DATES.some((d) => d.iso === date) ? date : null;
  return {
    title: "HGC Exam Timetable Nov-Dec 2026",
    description:
      "Haflong Government College exam timetable, 21 Nov – 22 Dec 2026 (FYUGP 1st / 3rd / 5th Semester & CBCS Arrear). Every slot shows whether its question paper is on ExamArchive, with links to past papers.",
    alternates: {
      canonical: validDate
        ? `/exam-timetable?date=${validDate}`
        : "/exam-timetable",
    },
    ...(q ? { robots: { index: false, follow: true } } : {}),
  };
}

/**
 * Bengali papers are stored under BNG* (e.g. BENDSM201T as BNGDSM201T)
 * and Political Science under PLS* (e.g. POLDSC301T as PLSDSC301T).
 * A timetable code matches a stored code under either spelling.
 */
function aliasVariants(normalizedCode: string): string[] {
  const variants = [normalizedCode];
  if (normalizedCode.startsWith("BEN")) {
    variants.push(`BNG${normalizedCode.slice(3)}`);
  } else if (normalizedCode.startsWith("BNG")) {
    variants.push(`BEN${normalizedCode.slice(3)}`);
  }
  if (normalizedCode.startsWith("POL")) {
    variants.push(`PLS${normalizedCode.slice(3)}`);
  } else if (normalizedCode.startsWith("PLS")) {
    variants.push(`POL${normalizedCode.slice(3)}`);
  }
  return variants;
}

export default async function ExamTimetablePage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; q?: string; filter?: string }>;
}) {
  const params = await searchParams;
  const user = await getServerUser();
  const todayIso = new Date().toISOString().slice(0, 10);
  const selectedDate = HGC_EXAM_DATES.some((d) => d.iso === params.date)
    ? (params.date as string)
    : defaultExamDate(todayIso);
  const query = (params.q ?? "").trim().slice(0, 40);
  const filter =
    params.filter === "have" || params.filter === "missing"
      ? params.filter
      : "all";

  // Approved papers come from the 6-hour KV cache (timetable-papers.ts),
  // so a public page view costs ~0 D1 reads. Syllabus rows come from the
  // 7-day KV cache, so usually 0 D1 reads there too.
  let approved: Awaited<ReturnType<typeof getApprovedPapersForTimetable>> =
    [];
  try {
    approved = await getApprovedPapersForTimetable();
  } catch {
    approved = [];
  }

  let syllabusRows: Awaited<ReturnType<typeof getAllSyllabusRows>> = [];
  try {
    syllabusRows = await getAllSyllabusRows();
  } catch {
    syllabusRows = [];
  }

  const papersByCode = new Map<string, RelatedPaperLink[]>();
  for (const paper of approved) {
    const key = normalizePaperCode(paper.course_code);
    if (!key) continue;
    const list = papersByCode.get(key) ?? [];
    list.push({
      id: paper.id,
      paperName: paper.paper_name || paper.course_code,
      year: paper.year,
    });
    papersByCode.set(key, list);
  }

  const syllabusByCode = new Map<
    string,
    Awaited<ReturnType<typeof getAllSyllabusRows>>
  >();
  for (const row of syllabusRows) {
    const key = normalizePaperCode(row.paper_code);
    if (!key) continue;
    const list = syllabusByCode.get(key) ?? [];
    list.push(row);
    syllabusByCode.set(key, list);
  }

  const papersForCode = (code: string): RelatedPaperLink[] => {
    const seen = new Set<string>();
    const out: RelatedPaperLink[] = [];
    for (const variant of aliasVariants(code)) {
      for (const paper of papersByCode.get(variant) ?? []) {
        if (paper.year < 2023 || paper.year > 2026) continue;
        if (seen.has(paper.id)) continue;
        seen.add(paper.id);
        out.push(paper);
      }
    }
    return out;
  };

  // Status for every slot (for summary + date-chip counts) without
  // serialising the full lookup into the page.
  let have = 0;
  let missingByCode = 0;
  let labelOnly = 0;
  const countsByDate: Record<string, { have: number; total: number }> = {};
  for (const item of HGC_EXAM_ITEMS) {
    const c = countsByDate[item.date] ?? { have: 0, total: 0 };
    c.total += 1;
    if (!item.canonicalCode) {
      labelOnly += 1;
    } else if (papersForCode(item.canonicalCode).length > 0) {
      have += 1;
      c.have += 1;
    } else {
      missingByCode += 1;
    }
    countsByDate[item.date] = c;
  }
  const summary: ExamTimetableSummary = {
    total: HGC_EXAM_ITEMS.length,
    have,
    missing: HGC_EXAM_ITEMS.length - have,
    missingByCode,
    labelOnly,
  };

  // The slice actually rendered: search results across all dates, or
  // the selected date's slots. Filter applied server-side.
  const normalizedQuery = normalizePaperCode(query);
  const slice = (
    normalizedQuery
      ? HGC_EXAM_ITEMS.filter(
          (item) =>
            normalizePaperCode(item.code).includes(normalizedQuery) ||
            (item.canonicalCode ?? "").includes(normalizedQuery),
        )
      : HGC_EXAM_ITEMS.filter((item) => item.date === selectedDate)
  ).filter((item) => {
    if (filter === "all") return true;
    if (!item.canonicalCode) return false;
    const has = papersForCode(item.canonicalCode).length > 0;
    return filter === "have" ? has : !has;
  });

  // Lookup only for codes in the rendered slice.
  const lookup: Record<string, TimetableLookupEntry> = {};
  for (const item of slice) {
    const code = item.canonicalCode;
    if (!code || lookup[code]) continue;
    const papersByYear: Record<string, RelatedPaperLink[]> = {};
    for (const paper of papersForCode(code)) {
      const yearKey = String(paper.year);
      const list = papersByYear[yearKey] ?? [];
      list.push(paper);
      papersByYear[yearKey] = list;
    }
    for (const list of Object.values(papersByYear)) {
      list.sort((a, b) => a.paperName.localeCompare(b.paperName));
    }
    const rows: typeof syllabusRows = [];
    for (const variant of aliasVariants(code)) {
      rows.push(...(syllabusByCode.get(variant) ?? []));
    }
    const syllabusUnits = dedupeSyllabusRowsByUnit(rows).length;
    const deptSlug = syllabusDeptSlugForPaperCode(code);
    lookup[code] = {
      papersByYear,
      syllabusUnits,
      syllabusHref:
        !SYLLABUS_DISABLED && deptSlug && syllabusUnits > 0
          ? `/syllabus/paper/${deptSlug}/${code}`
          : null,
    };
  }

  const userName = user ? user.name || user.username || "Scholar" : "";
  const userInitials = userName ? userName.slice(0, 2).toUpperCase() : "";

  return (
    <MainLayout
      title="Exam Timetable"
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Exam Timetable" },
      ]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "student"}
      isLoggedIn={!!user}
      userName={userName}
      userInitials={userInitials}
    >
      <section className="mx-auto px-4 py-10" style={{ maxWidth: "var(--max-w)" }}>
        <div className="mb-6">
          <h1 className="text-2xl font-bold">Exam Timetable</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--color-text-muted)" }}>
            Haflong Government College — FYUGP 1st / 3rd / 5th Semester &amp;
            CBCS Arrear, 21 Nov – 22 Dec 2026. Every slot shows whether its
            question paper is already on ExamArchive. Related papers cover
            2023–2026 (FYUG started 2023, so 2026 papers only exist after the
            exam).
          </p>
        </div>

        <ExamTimetableClient
          dates={HGC_EXAM_DATES}
          countsByDate={countsByDate}
          selectedDate={selectedDate}
          items={slice}
          lookup={lookup}
          summary={summary}
          todayIso={todayIso}
          query={query}
          filter={filter}
          syllabusLinksEnabled={!SYLLABUS_DISABLED}
        />
      </section>
    </MainLayout>
  );
}
