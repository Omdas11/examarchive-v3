import { ReadingLink, ReadingNotice } from "@/components/Sem7Readings";
import { SyllabusReader } from "@/components/CaptchaSyllabusDownloadButton";
import { splitIntoBullets } from "@/lib/syllabus-bullets";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import Link from "next/link";
import { getServerUser } from "@/lib/auth-cf";
import { getD1, getSyllabusStatD1 } from "@/lib/d1";
import type { Syllabus } from "@/types";
import { toSyllabus } from "@/types";
import MainLayout from "@/components/layout/MainLayout";
import VerifyStrip from "@/components/VerifyStrip";
import CaptchaDownloadButton from "@/components/CaptchaDownloadButton";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import {
  dedupeSyllabusRowsByUnit,
  derivePaperNameFromContent,
  derivePaperNameFromRows,
  derivePaperTypeFromRows,
  normalizePaperCode,
  parseSyllabusNotes,
  semesterForPaperCode,
  toSyllabusTableRow,
} from "@/lib/syllabus-table";
import { getAllSyllabusRows } from "@/lib/syllabus-cache";
import { SYLLABUS_DISABLED } from "@/lib/site-flags";
import SyllabusUnavailable from "@/components/SyllabusUnavailable";
import {
  SYLLABUS_DEPARTMENTS,
  syllabusDeptBySubjectCode,
  syllabusDeptSlugForPaperCode,
} from "@/lib/syllabus-departments";

const SITE_URL = "https://examarchive.dev";

interface PageProps {
  params: Promise<{ department: string; paper_code: string }>;
}

const MAX_QUESTIONS_PER_PAPER = 500;

/** Tags that are internal pipeline metadata, not meant for display. */
const HIDDEN_TAG_PREFIXES = ["watermark:", "personalization:", "internal:", "debug:"];

function isDisplayTag(tag: string): boolean {
  const t = tag.trim().toLowerCase();
  if (!t) return false;
  return !HIDDEN_TAG_PREFIXES.some((p) => t.startsWith(p)) && !t.includes(":");
}

/** True when the text contains Bengali script — used for lang="bn". */
function isBengali(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

type LinkedQuestionRow = {
  id: string;
  question_no: string;
  question_subpart: string;
  year?: number;
  marks?: number;
  question_content: string;
  tags: string[];
  linked_syllabus_entry_id?: string;
  link_status?: string;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { department, paper_code } = await params;
  const info = SYLLABUS_DEPARTMENTS[department];
  if (!info) return { title: "Not Found" };
  const code = decodeURIComponent(paper_code).toUpperCase();
  const title = `${code} Syllabus | Assam University ${info.name}`;
  const description = `Unit-wise ${info.name} syllabus for ${code} — Assam University FYUG, Haflong Government College. Free to browse, PDF download available.`;
  return {
    title,
    description,
    keywords: [`${code} syllabus`, `Assam University ${info.name} syllabus`, `${code} FYUG syllabus`],
    openGraph: {
      title,
      description,
      url: `${SITE_URL}/syllabus/paper/${department}/${code}`,
      type: "website",
    },
    alternates: { canonical: `/syllabus/paper/${department}/${code}` },
  };
}

/**
 * All syllabus-table rows for one paper. Rows are matched by canonical code
 * ("PHYSEC-101" and "PHYSEC101" are the same paper), so a paper stored under
 * several spellings returns every variant's rows. Fetches the whole subject
 * (one department's rows fit in a single 500-row page) because Appwrite has
 * no "normalised code" field to query. Falls back to the exact-code query
 * when the subject fetch finds nothing (defensive: rows whose subject field
 * disagrees with the URL department still resolve).
 */
async function getPaperRows(paperCode: string) {
  const wanted = normalizePaperCode(paperCode);
  // Rows come from the shared 7-day syllabus cache instead of re-reading
  // the whole department from Appwrite on every paper visit.
  const rows = (await getAllSyllabusRows())
    .filter((row) => normalizePaperCode(row.paper_code) === wanted)
    .sort((a, b) => a.unit_number - b.unit_number);
  if (rows.length > 0) {
    return rows;
  }
  // Fallback: exact-code query for rows whose subject field disagrees with
  // the URL department (defensive: the cache covers published rows only).
  const db = await getD1();
  const { results } = await db
    .prepare("SELECT * FROM syllabus_table WHERE paper_code = ? LIMIT 200")
    .bind(paperCode)
    .all<Record<string, unknown>>();
  return (results ?? [])
    .map((doc) => toSyllabusTableRow(doc))
    .sort((a, b) => a.unit_number - b.unit_number);
}

// Uploaded syllabus PDFs for one paper (D1). Previously cached per paper
// for 7 days via unstable_cache; the syllabus table is small and the page
// is disabled, so a live D1 read is fine.
async function getUploadedSyllabusPdfs(paperCode: string): Promise<Syllabus[]> {
  const db = await getD1();
  const { results: byCourseCode } = await db
    .prepare(
      "SELECT * FROM syllabus WHERE approval_status = 'approved' AND course_code = ? LIMIT 50",
    )
    .bind(paperCode)
    .all<Record<string, unknown>>();
  if ((byCourseCode ?? []).length > 0) {
    return (byCourseCode ?? []).map(toSyllabus).filter((s) => !s.is_hidden);
  }

  const syllabusSeed = await db
    .prepare("SELECT syllabus_content FROM syllabus_table WHERE paper_code = ? LIMIT 1")
    .bind(paperCode)
    .first<{ syllabus_content: string }>();
  const derivedPaperName =
    typeof syllabusSeed?.syllabus_content === "string"
      ? derivePaperNameFromContent(syllabusSeed.syllabus_content, "")
      : "";

  const questionSeed = await db
    .prepare("SELECT paper_name FROM questions_table WHERE paper_code = ? LIMIT 1")
    .bind(paperCode)
    .first<{ paper_name: string }>();
  const questionPaperName =
    typeof questionSeed?.paper_name === "string"
      ? questionSeed.paper_name.trim()
      : "";
  const paperName = questionPaperName || derivedPaperName || paperCode;

  const { results: bySubject } = await db
    .prepare(
      "SELECT * FROM syllabus WHERE approval_status = 'approved' AND subject = ? LIMIT 50",
    )
    .bind(paperName)
    .all<Record<string, unknown>>();
  return (bySubject ?? []).map(toSyllabus).filter((s) => !s.is_hidden);
}

function sortLinkedQuestions(a: LinkedQuestionRow, b: LinkedQuestionRow): number {
  const aNo = Number(a.question_no);
  const bNo = Number(b.question_no);
  if (Number.isFinite(aNo) && Number.isFinite(bNo) && aNo !== bNo) return aNo - bNo;
  if (a.question_no !== b.question_no) return a.question_no.localeCompare(b.question_no);
  if (a.question_subpart !== b.question_subpart) return a.question_subpart.localeCompare(b.question_subpart);
  return (b.year ?? 0) - (a.year ?? 0);
}

// Linked questions for one paper (D1). Previously cached per paper for 7
// days via unstable_cache; the page is disabled, so a live D1 read is fine.
async function getLinkedQuestionRows(paperCodes: string[], linkedSyllabusIdList: string[]) {
  const linkedSyllabusIds = new Set(linkedSyllabusIdList);
  const db = await getD1();
  const placeholders = paperCodes.map(() => "?").join(",");
  const { results } = await db
    .prepare(
      `SELECT id, question_no, question_subpart, year, marks, question_content, tags, linked_syllabus_entry_id, link_status FROM questions_table WHERE paper_code IN (${placeholders}) LIMIT ?`,
    )
    .bind(...paperCodes, MAX_QUESTIONS_PER_PAPER)
    .all<{
      id: string;
      question_no: string;
      question_subpart: string;
      year: number | null;
      marks: number | null;
      question_content: string;
      tags: string | null;
      linked_syllabus_entry_id: string | null;
      link_status: string | null;
    }>();

  const allRows: LinkedQuestionRow[] = (results ?? []).map((doc) => ({
    id: String(doc.id ?? ""),
    question_no: String(doc.question_no ?? ""),
    question_subpart: String(doc.question_subpart ?? ""),
    year: typeof doc.year === "number" ? doc.year : undefined,
    marks: typeof doc.marks === "number" ? doc.marks : undefined,
    question_content: String(doc.question_content ?? ""),
    tags: (() => {
      try {
        const parsed: unknown = typeof doc.tags === "string" && doc.tags.length > 0 ? JSON.parse(doc.tags) : [];
        return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === "string") : [];
      } catch {
        return [];
      }
    })(),
    linked_syllabus_entry_id:
      typeof doc.linked_syllabus_entry_id === "string" && doc.linked_syllabus_entry_id.trim().length > 0
        ? doc.linked_syllabus_entry_id.trim()
        : undefined,
    link_status: typeof doc.link_status === "string" ? doc.link_status : undefined,
  }));

  const linkedRows = allRows.filter(
    (row) => row.linked_syllabus_entry_id && linkedSyllabusIds.has(row.linked_syllabus_entry_id),
  );
  const usedFallbackToAll = linkedRows.length === 0;
  const rowsToShow = (usedFallbackToAll ? allRows : linkedRows).sort(sortLinkedQuestions);
  const filteredOutCount = linkedRows.length > 0 ? allRows.length - linkedRows.length : 0;
  return { rowsToShow, filteredOutCount, usedFallbackToAll };
}

export default async function SyllabusPaperPage({ params }: PageProps) {
  // Temporary: syllabus disabled while all 517 papers are being verified.
  // Checked before any user lookup or data fetch so a hit costs zero reads.
  // Middleware already answers 503 for this path.
  if (SYLLABUS_DISABLED) {
    return <SyllabusUnavailable />;
  }
  const { department, paper_code } = await params;
  const info = SYLLABUS_DEPARTMENTS[department];
  if (!info) notFound();
  const code = decodeURIComponent(paper_code).toUpperCase();
  const canonicalCode = normalizePaperCode(code);
  const semester = semesterForPaperCode(canonicalCode);
  // One canonical URL per paper: a hyphenated or parenthesised spelling in
  // the URL ("PHYSEC-101", "PHYDSC453(A)T") redirects to the canonical code
  // before any slow database call, so the redirect is a real HTTP 308.
  if (code !== canonicalCode) {
    permanentRedirect(`/syllabus/paper/${department}/${canonicalCode}`);
  }
  // Wrong department in the URL: redirect before any slow database call,
  // so the redirect is a real HTTP 308 instead of a client-side one.
  const prefixSlug = syllabusDeptSlugForPaperCode(code);
  if (prefixSlug && prefixSlug !== department) {
    permanentRedirect(`/syllabus/paper/${prefixSlug}/${code}`);
  }
  const user = await getServerUser();
  const userName = user ? (user.name || user.username || "Scholar") : "";
  const userInitials = userName ? userName.slice(0, 2).toUpperCase() : "";

  const [allRows, uploadedPdfs] = await Promise.all([
    getPaperRows(code),
    getUploadedSyllabusPdfs(code),
  ]);

  if (allRows.length === 0) {
    notFound();
  }

  // Display one article per unit: rows stored under several raw spellings
  // of the same code collapse to a single representative row each.
  const rows = dedupeSyllabusRowsByUnit(allRows);

  // One canonical URL per paper: a paper visited under the wrong department
  // permanently redirects to its own department (subject field is ground truth).
  const paperDept = syllabusDeptBySubjectCode(allRows[0]?.subject ?? "");
  if (paperDept && paperDept.slug !== department) {
    permanentRedirect(`/syllabus/paper/${paperDept.slug}/${code}`);
  }

  // Name and type come from the RAW rows (allRows), before deduping:
  // practical courses are stored as a single unit_number = 0 row, which
  // dedupeSyllabusRowsByUnit drops, so rows[0] would be undefined for a
  // unit-0-only practical and deriving from the deduped rows would throw.
  // Header metadata comes from the first raw row instead (allRows is
  // non-empty here — the notFound() above guarantees it).
  const first = allRows[0];
  const paperName = derivePaperNameFromRows(code, allRows);
  const paperType = derivePaperTypeFromRows(allRows);
  // Learning Outcomes live on every row of a paper (seeded on all rows),
  // so read from allRows (pre-dedup): dedupeSyllabusRowsByUnit drops
  // unit-0 rows, and unit-0-only practicals would otherwise lose theirs.
  const learningOutcomes = allRows.find((row) => row.learning_outcomes?.trim())?.learning_outcomes?.trim();
  const { objective: courseObjective, readings: suggestedReadings } = parseSyllabusNotes(
    allRows.find((row) => row.notes?.trim())?.notes,
  );

  // View counting is not ported to D1 (no writes on read paths by design),
  // so the view is not recorded here. Stats shown below are read live.
  const syllabusStats = await getSyllabusStatD1(canonicalCode);
  // Entry IDs and raw code spellings from ALL matched rows (both variants),
  // so questions linked to either spelling are found.
  const linkedSyllabusIds = new Set(
    allRows.flatMap((row) => [row.entry_id, row.id]).filter((entryId): entryId is string => {
      if (typeof entryId !== "string") return false;
      return entryId.trim().length > 0;
    }),
  );
  const rawCodes = [...new Set(allRows.map((row) => row.paper_code.trim().toUpperCase()))].filter(
    (c) => c.length > 0,
  );
  const { rowsToShow: linkedQuestions, filteredOutCount, usedFallbackToAll } = await getLinkedQuestionRows(rawCodes.length > 0 ? rawCodes : [code], [...linkedSyllabusIds].sort());

  return (
    <MainLayout
      title={`${code} Syllabus`}
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Syllabus", href: "/syllabus" },
        { label: info.name, href: `/syllabus/${department}` },
        ...(semester > 0
          ? [{ label: `Semester ${semester}`, href: `/syllabus/${department}#semester-${semester}` }]
          : []),
        { label: code },
      ]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "student"}
      isLoggedIn={!!user}
      userName={userName}
      userInitials={userInitials}
    >
      <section className="mx-auto w-full max-w-5xl px-4 pb-16 pt-4 sm:pt-8">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">
            Assam University · {info.name}
          </p>
          <h1 className="mt-2 text-2xl font-black text-on-surface break-words sm:text-3xl" lang={isBengali(paperName) ? "bn" : undefined}>{paperName}</h1>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className="rounded-full bg-surface-container px-2.5 py-1 font-mono text-xs font-semibold text-on-surface-variant">{code}</span>
            {semester > 0 && (
              <span className="rounded-full bg-surface-container px-2.5 py-1 text-xs font-semibold text-on-surface-variant">Semester {semester}</span>
            )}
            {paperType && (
              <span className="rounded-full bg-surface-container px-2.5 py-1 text-xs font-semibold text-on-surface-variant">{paperType}</span>
            )}
          </div>
          <p className="mt-2 text-xs text-on-surface-variant">
            {[first.university, first.course].filter(Boolean).join(" · ")}
          </p>
          {first.source_reference && (
            <p className="mt-1 text-xs text-on-surface-variant">
              Source: {first.source_reference}
            </p>
          )}
          {(syllabusStats.view_count > 0 || syllabusStats.download_count > 0) && (
            <p className="mt-2 flex items-center gap-3 text-xs text-on-surface-variant">
              {syllabusStats.view_count > 0 && (
                <span className="inline-flex items-center gap-1">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
                  {syllabusStats.view_count} views
                </span>
              )}
              {syllabusStats.download_count > 0 && (
                <span className="inline-flex items-center gap-1">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12" /><path d="M7 10l5 5 5-5" /><path d="M5 21h14" /></svg>
                  {syllabusStats.download_count} downloads
                </span>
              )}
            </p>
          )}

          <div className="mt-4 flex flex-wrap gap-3">
            <SyllabusReader title={paperName} code={code} isLoggedIn={!!user}>
              <p className="mb-4 text-sm font-semibold">{code} · {first.university}</p>
              {(rows.length ? rows : allRows).map(row => (
                <section key={row.id} className="space-y-3 border-t border-current/20 py-4">
                  <h3 className="font-bold">{row.unit_number ? `Unit ${row.unit_number}` : "Course content"}</h3>
                  {splitIntoBullets(row.syllabus_content).map((text, index) => (
                    <p key={index} className="leading-7">{text}</p>
                  ))}
                  {!row.syllabus_content.trim() && <p>No content published yet.</p>}
                </section>
              ))}
              {courseObjective && <section><h3 className="font-bold">Course objective</h3><p className="whitespace-pre-line leading-7">{courseObjective}</p></section>}
              {learningOutcomes && <section><h3 className="font-bold">Learning outcomes</h3><p className="whitespace-pre-line leading-7">{learningOutcomes}</p></section>}
              {suggestedReadings.length > 0 && <section><h3 className="font-bold">Suggested readings</h3><ol className="list-decimal pl-5">{suggestedReadings.map((reading, i) => <li key={i} className="leading-7">{reading}</li>)}</ol></section>}
            </SyllabusReader>
          </div>
        </div>

        {uploadedPdfs.filter((pdf) => pdf.file_url).length > 0 && (
          <div className="mt-5 lg:hidden">
            <p className="text-xs font-semibold text-on-surface-variant">Uploaded PDFs</p>
            <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
              {uploadedPdfs.filter((pdf) => pdf.file_url).map((pdf) => (
                <CaptchaDownloadButton
                  key={pdf.id}
                  fileId={pdf.file_id}
                  fileUrl={pdf.file_url}
                  className="shrink-0 rounded-full border border-outline-variant/40 bg-surface px-3 py-1.5 text-xs font-semibold text-on-surface"
                >
                  {[pdf.year, pdf.university].filter(Boolean).join(" · ") || "Syllabus PDF"}
                </CaptchaDownloadButton>
              ))}
            </div>
          </div>
        )}

        {(() => {
          const maxUnit = rows.length > 0 ? Math.max(...rows.map((r) => r.unit_number)) : 0;
          const missingUnits = Array.from({ length: maxUnit }, (_, i) => i + 1).filter(
            (n) => !rows.some((r) => r.unit_number === n),
          );
          if (missingUnits.length === 0) return null;
          return (
            <p className="mt-5 rounded-xl bg-surface-container px-3 py-2 text-xs text-on-surface-variant">
              Showing {rows.length} of {maxUnit} units — Units {missingUnits.join(", ")} are not published yet.
            </p>
          );
        })()}

        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {courseObjective && (
              <section
                className="rounded-2xl border border-outline-variant/40 bg-surface px-4 py-4"
                lang={isBengali(courseObjective) ? "bn" : undefined}
              >
                <h2 className="text-lg font-semibold text-on-surface">Course Objective</h2>
                <p className="mt-3 text-sm text-on-surface-variant break-words leading-relaxed">
                  {courseObjective}
                </p>
              </section>
            )}
            <nav aria-label="Jump to unit" className="flex flex-wrap items-center gap-1.5 pb-1">
              {rows.length > 0 && <span className="text-sm font-semibold">Jump to unit</span>}
              {rows.map((row) => (
                <a
                  key={row.id}
                  href={`#unit-${row.unit_number}`}
                  aria-label={`Unit ${row.unit_number}`}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-container text-sm font-bold text-on-surface"
                >
                  {row.unit_number}
                </a>
              ))}
            </nav>

            <div className="rounded-2xl border border-outline-variant/40 bg-surface divide-y divide-outline-variant/30 overflow-hidden">
              {rows.map((row) => {
                const ids = new Set(allRows.filter(r => r.unit_number === row.unit_number)
                  .flatMap(r => [r.id, r.entry_id]).filter(Boolean));
                const questions = linkedQuestions.filter(q =>
                  q.linked_syllabus_entry_id && ids.has(q.linked_syllabus_entry_id));
                const bullets = splitIntoBullets(row.syllabus_content);
                const displayTags = row.tags.filter(isDisplayTag);
                const hasContent = row.syllabus_content.trim().length > 0;
                const bengali = isBengali(row.syllabus_content);
                return (
                <section
                  key={row.id}
                  id={`unit-${row.unit_number}`}
                  className="scroll-mt-32 px-4 py-4"
                  lang={bengali ? "bn" : undefined}
                >
                  <VerifyStrip
                    enabled={!!user}
                    variant="compact"
                    contentType="syllabus"
                    contentId={`syllabus:${canonicalCode}:unit:${row.unit_number}`}
                  >
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-on-primary">
                      {row.unit_number}
                    </span>
                    <h2 className="text-base font-semibold text-on-surface break-words">Unit {row.unit_number}</h2>
                    {typeof row.lectures === "number" && (
                      <span className="ml-auto shrink-0 text-xs text-on-surface-variant">Lectures: {row.lectures}</span>
                    )}
                  </div>
                  {!hasContent ? (
                    <p className="mt-3 text-sm text-on-surface-variant leading-relaxed">
                      No content published for Unit {row.unit_number} yet.
                    </p>
                  ) : bullets.length > 1 ? (
                    <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-on-surface-variant">
                      {bullets.map((b, i) => (
                        <li key={i} className="break-words leading-relaxed">{b}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-sm text-on-surface-variant break-words leading-relaxed">
                      {row.syllabus_content}
                    </p>
                  )}
                  {displayTags.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {displayTags.map((tag) => (
                        <span
                          key={`${row.id}-${tag}`}
                          className="rounded-full bg-surface-container px-2.5 py-1 text-[11px] font-semibold text-on-surface-variant"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                  </VerifyStrip>
                  {questions.length ? (
                    <details className="mt-4">
                      <summary className="cursor-pointer text-sm font-bold text-primary">
                        Previous year questions · {questions.length}
                      </summary>
                      <ol className="mt-2 space-y-2 text-sm">
                        {questions.map(q => (
                          <li key={q.id} className="rounded-lg bg-surface-container p-3">
                            <strong>{q.year || "Year unavailable"} · Q{q.question_no}{q.question_subpart}</strong>
                            <p className="mt-1 whitespace-pre-wrap break-words">{q.question_content}</p>
                          </li>
                        ))}
                      </ol>
                    </details>
                  ) : (
                    <p className="mt-3 text-xs text-on-surface-variant">No past questions mapped to this unit yet.</p>
                  )}
                </section>
                );
              })}
            </div>

            {learningOutcomes && (
              <section
                className="rounded-2xl border border-outline-variant/40 bg-surface px-4 py-4"
                lang={isBengali(learningOutcomes) ? "bn" : undefined}
              >
                <h2 className="text-lg font-semibold text-on-surface">Learning Outcomes</h2>
                <p className="mt-3 text-sm text-on-surface-variant break-words leading-relaxed">
                  {learningOutcomes}
                </p>
              </section>
            )}

            {suggestedReadings.length > 0 && (
              <section className="rounded-2xl border border-outline-variant/40 bg-surface px-4 py-4">
                <h2 className="text-lg font-semibold text-on-surface">Suggested Readings</h2>
                <ReadingNotice code={canonicalCode} />
                <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-on-surface-variant">
                  {suggestedReadings.map((reading, i) => (
                    <li key={i} className="break-words leading-relaxed" lang={isBengali(reading) ? "bn" : undefined}>
                      {reading}
                      <ReadingLink code={canonicalCode} title={reading} />
                    </li>
                  ))}
                </ol>
              </section>
            )}

            <article className="rounded-2xl border border-outline-variant/40 bg-surface p-4 overflow-hidden">
              <h2 className="text-lg font-semibold text-on-surface">Linked Questions</h2>
              {linkedQuestions.length === 0 ? (
                <p className="mt-2 text-sm text-on-surface-variant">No questions linked to this syllabus yet.</p>
              ) : (
                <>
                  {usedFallbackToAll && (
                    <p className="mt-1 text-xs text-on-surface-variant">
                      Showing all paper questions because no linked question rows were found for this syllabus.
                    </p>
                  )}
                  {filteredOutCount > 0 && (
                    <p className="mt-1 text-xs text-on-surface-variant">
                      Showing {linkedQuestions.length} linked questions ({filteredOutCount} other paper questions hidden).
                    </p>
                  )}
                  <div className="mt-3 space-y-3">
                    {linkedQuestions.slice(0, 8).map((question) => (
                      <div key={question.id} className="rounded-xl border border-outline-variant/30 bg-surface-container-low p-3">
                        <p className="text-xs font-semibold text-on-surface-variant">
                          Q{question.question_no}
                          {question.question_subpart ? `(${question.question_subpart})` : ""}
                          {typeof question.year === "number" ? ` · ${question.year}` : ""}
                          {typeof question.marks === "number" ? ` · ${question.marks} marks` : ""}
                        </p>
                        <p className="mt-1 text-sm text-on-surface break-words">{question.question_content}</p>
                        {question.tags.length > 0 && (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            {question.tags.map((tag) => (
                              <span
                                key={`${question.id}-${tag}`}
                                className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold text-on-surface-variant"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  {linkedQuestions.length > 8 && (
                    <details className="mt-3">
                      <summary className="cursor-pointer rounded-xl bg-surface-container px-3 py-2.5 text-center text-sm font-semibold text-on-surface">
                        Show all {linkedQuestions.length} questions
                      </summary>
                      <div className="mt-3 space-y-3">
                        {linkedQuestions.slice(8).map((question) => (
                          <div key={question.id} className="rounded-xl border border-outline-variant/30 bg-surface-container-low p-3">
                            <p className="text-xs font-semibold text-on-surface-variant">
                              Q{question.question_no}
                              {question.question_subpart ? `(${question.question_subpart})` : ""}
                              {typeof question.year === "number" ? ` · ${question.year}` : ""}
                              {typeof question.marks === "number" ? ` · ${question.marks} marks` : ""}
                            </p>
                            <p className="mt-1 text-sm text-on-surface break-words">{question.question_content}</p>
                            {question.tags.length > 0 && (
                              <div className="mt-2 flex flex-wrap items-center gap-2">
                                {question.tags.map((tag) => (
                                  <span
                                    key={`${question.id}-${tag}`}
                                    className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold text-on-surface-variant"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </>
              )}
            </article>
          </div>

          <aside className="hidden space-y-4 lg:block">
            <div className="rounded-2xl border border-outline-variant/40 bg-surface p-4">
              <h3 className="text-sm font-semibold text-on-surface">Uploaded Syllabus PDFs</h3>
              {uploadedPdfs.filter((pdf) => pdf.file_url).length === 0 ? (
                <p className="mt-2 text-xs text-on-surface-variant">No approved uploads yet.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {uploadedPdfs.filter((pdf) => pdf.file_url).map((pdf) => (
                    <CaptchaDownloadButton
                      key={pdf.id}
                      fileId={pdf.file_id}
                      fileUrl={pdf.file_url}
                      className="block w-full rounded-xl bg-surface-container px-3 py-2 text-left text-xs font-semibold text-on-surface"
                    >
                      {[pdf.year, pdf.university].filter(Boolean).join(" · ") || "Syllabus PDF"}
                    </CaptchaDownloadButton>
                  ))}
                </div>
              )}
            </div>
            <div className="rounded-2xl border border-outline-variant/40 bg-surface p-4">
              <h2 className="text-sm font-semibold text-on-surface">About this paper</h2>
              <dl className="mt-2 space-y-1.5 text-xs text-on-surface-variant">
                {[
                  ["University", first.university],
                  ["Course", first.course],
                  ["Stream", first.stream],
                  ["Type", paperType],
                  ["Semester", semester > 0 ? String(semester) : ""],
                ].filter(([, v]) => v).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-2">
                    <dt className="shrink-0">{k}</dt>
                    <dd className="text-right font-medium text-on-surface break-words">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <Link
              href={`/syllabus/${department}`}
              className="inline-flex items-center gap-2 rounded-xl bg-surface-container px-3 py-2 text-xs font-semibold text-on-surface"
            >
              Back to {info.name} syllabus
            </Link>
          </aside>
        </div>
      </section>
    </MainLayout>
  );
}
