import type { Metadata } from "next";
import Link from "next/link";
import { getServerUser } from "@/lib/auth-cf";
import {
  getPaperD1,
  getRelatedPapersD1,
  getPaperCountsD1,
} from "@/lib/d1";
import type { Paper } from "@/types";
import { toRoman } from "@/lib/utils";
import { getProgramme } from "@/lib/programme";
import { buildPaperJsonLd, serializeJsonLd } from "@/lib/json-ld";
import { findByPaperCode, type SyllabusRegistryEntry, type SyllabusUnit } from "@/data/syllabus-registry";
import {
  getReconstructedPaperForPaper,
  stripFrontmatter,
  parseQuestionStats,
  type ReconstructedPaper,
} from "@/lib/reconstructed-papers";
import ReconstructedPaperView from "@/app/admin/reconstructed-papers/ReconstructedPaperView";
import { syllabusDeptSlugForPaperCode } from "@/lib/syllabus-departments";
import { PAPER_TYPE_COLORS } from "@/components/PaperCard";
import MainLayout from "@/components/layout/MainLayout";
import CaptchaDownloadButton from "@/components/CaptchaDownloadButton";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";

const SITE_URL = "https://www.examarchive.dev";
const OG_IMAGE_URL = `${SITE_URL}/branding/logo.png`;

interface PaperPageProps {
  params: Promise<{ id: string }>;
}

/** One paper by id — cached 24h: the page fetched it fresh twice per visit
 * (once for metadata, once for content), so every bot crawl of the 615
 * paper pages burned 2 reads per page. Now at most one read per paper
 * per day. Same 1-day staleness trade-off as the papers list cache.
 * Cloudflare migration (Phase 6): reads from D1 via `src/lib/d1.ts`.
 * The id may be a D1 id or a legacy Appwrite id (old links keep working). */
const getPaperById = getPaperD1;

/** Papers sharing a course code (multi-year view) — cached 24h per code:
 * the live query read up to 20 documents on every paper-page visit.
 * Cloudflare migration (Phase 6): reads from D1 via `src/lib/d1.ts`. */
const getRelatedPapers = getRelatedPapersD1;

export async function generateMetadata({ params }: PaperPageProps): Promise<Metadata> {
  const { id } = await params;
  try {
    const paper = await getPaperById(id);
    if (!paper) return { title: "Paper Not Found" };
    const prog = getProgramme(paper);
    const progLabel = prog === "FYUGP" ? "FYUG" : prog === "CBCS" ? "CBCS" : "";
    const code = paper.course_code?.trim();
    const title = `${paper.title}${code ? ` (${code})` : ""} - Assam University ${paper.year} ${progLabel}`.trim();
    const desc = `Download ${paper.title} ${paper.course_code ?? ""} Assam University question paper ${paper.year}${progLabel ? ` (${progLabel})` : ""}. Free PDF from Haflong Government College archive.`;
    return {
      title,
      description: desc,
      alternates: { canonical: `/paper/${id}` },
      openGraph: {
        type: "article",
        url: `${SITE_URL}/paper/${id}`,
        title: `${title} | ExamArchive`,
        description: desc,
        images: [
          {
            url: OG_IMAGE_URL,
            width: 1200,
            height: 630,
            alt: `${title} - ExamArchive`,
          },
        ],
      },
      twitter: {
        card: "summary_large_image",
        title: `${title} | ExamArchive`,
        description: desc,
        images: [OG_IMAGE_URL],
      },
    };
  } catch {
    return { title: "Paper Not Found" };
  }
}

/** Render a duration in minutes as "3 hours" / "2 hours" / "45 minutes". */
function formatDurationMinutes(minutes: number): string {
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return `${hours} hour${hours === 1 ? "" : "s"}`;
  }
  return `${minutes} minutes`;
}

/**
 * Short overview for the Questions section, composed ONLY from the D1
 * paper row + the reconstructed row + counts derived from the md.
 * A clause is omitted when its field is null — never invented.
 */
function buildQuestionsOverview(args: {
  year: number | undefined;
  subject: string;
  courseCode: string | undefined;
  semRoman: string | null | undefined;
  totalMarks: number | null;
  durationLabel: string | null;
  totalQuestions: number;
  unitCount: number;
}): string {
  const {
    year,
    subject,
    courseCode,
    semRoman,
    totalMarks,
    durationLabel,
    totalQuestions,
    unitCount,
  } = args;
  const sentences: string[] = [];
  sentences.push(
    `This is the${year ? ` ${year}` : ""} question paper for ${subject}` +
      `${courseCode ? ` (${courseCode})` : ""}` +
      `${semRoman ? `, semester ${semRoman}` : ""}.`,
  );
  const carries: string[] = [];
  if (totalMarks != null) carries.push(`carries ${totalMarks} marks`);
  if (durationLabel) carries.push(`runs for ${durationLabel}`);
  if (carries.length > 0) sentences.push(`It ${carries.join(" and ")}.`);
  if (totalQuestions > 0) {
    sentences.push(
      `The paper has ${totalQuestions} question${totalQuestions === 1 ? "" : "s"}` +
        `${unitCount > 0 ? ` across ${unitCount} unit${unitCount === 1 ? "" : "s"}` : ""}.`,
    );
  }
  sentences.push(
    "Attempt it under timed conditions, then check each answer against your notes to find the gaps before the exam.",
  );
  return sentences.join(" ");
}

export default async function PaperPage({ params }: PaperPageProps) {
  const user = await getServerUser();
  const userName = user ? (user.name || user.username || "Scholar") : "";
  const userInitials = userName ? userName.slice(0, 2).toUpperCase() : "";
  const { id } = await params;
  const paper = await getPaperById(id);

  if (!paper) {
    return (
      <MainLayout
        title="Paper Not Found"
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Paper" }]}
        showSearch={false}
        sidebarItems={APP_SIDEBAR_ITEMS}
        userRole={user?.role ?? "student"}
        isLoggedIn={!!user}
        userName={userName}
        userInitials={userInitials}
      >
      <section className="mx-auto px-4 py-20 text-center" style={{ maxWidth: "var(--max-w)" }}>
        <h1 className="text-2xl font-bold">Paper Not Found</h1>
        <p className="mt-2" style={{ color: "var(--color-text-muted)" }}>
          The requested paper does not exist or has been removed.
        </p>
        <Link href="/browse" className="btn-primary mt-5 inline-block">← Browse</Link>
      </section>
      </MainLayout>
    );
  }

  const semRoman = paper.semester ? toRoman(parseInt(paper.semester, 10)) : paper.semester;
  const paperJsonLd = buildPaperJsonLd(paper);

  // View counting is DISABLED on the Cloudflare branch: the migration
  // forbids writing to D1 on every page view, and the old Appwrite
  // counter is not available here. Counts shown below are the stored
  // totals, read fresh from the paper row. A batched/aggregated counter
  // design is still to come — see the migration doc, Section 2.
  // (Previously: recordPaperViewIfHuman(...) fired here.)

  // Live totals, read fresh: the paper itself comes from a 24h cache, so
  // the cached view_count would hide today's views until tomorrow.
  const liveCounts = await getPaperCountsD1(paper.id);
  const viewCount = liveCounts.view_count;
  const downloadCount = liveCounts.download_count;

  const metaBadges = [
    paper.institute,
    getProgramme(paper),
    paper.department,
    semRoman ? `Sem ${semRoman}` : null,
    paper.year && String(paper.year),
    paper.exam_type,
  ].filter(Boolean) as string[];

  const uploaderDisplay = paper.uploaded_by_username
    ? `@${paper.uploaded_by_username}`
    : null;

  // Look up structured syllabus data from the registry by course_code.
  const courseCode = paper.course_code;
  const syllabusEntry: SyllabusRegistryEntry | undefined = courseCode
    ? findByPaperCode(courseCode)
    : undefined;

  // Fetch all approved papers with the same paper_code for multi-year view.
  let relatedPapers: Paper[] = [];
  if (courseCode) {
    try {
      relatedPapers = await getRelatedPapers(courseCode, paper!.id);
    } catch {
      // ignore
    }
  }

  // Verified question text for this paper (Phase 1): joins
  // reconstructed_papers on year + bare/suffixed code. Null when the
  // paper has no verified text (or is blocklisted) — the page then
  // renders exactly as before, with no Questions section.
  let reconstructed: ReconstructedPaper | null = null;
  if (courseCode && paper.year != null) {
    try {
      reconstructed = await getReconstructedPaperForPaper(
        courseCode,
        paper.year,
      );
    } catch {
      reconstructed = null;
    }
  }

  // Questions-section data, all derived from the two rows + the md.
  const strippedQuestionsMd = reconstructed
    ? stripFrontmatter(reconstructed.md_content)
    : null;
  const questionStats = strippedQuestionsMd
    ? parseQuestionStats(strippedQuestionsMd)
    : null;
  // Papers value wins when present; reconstructed only fills nulls.
  // (Known imperfection: ENGAEC251 2025 has papers.duration 120 vs the
  // reconstructed "3 hours" — papers-wins, so that page shows 2 hours.)
  const totalMarks = paper.marks ?? reconstructed?.full_marks ?? null;
  const durationLabel =
    paper.duration != null
      ? formatDurationMinutes(paper.duration)
      : (reconstructed?.time ?? null);
  const questionsOverview = reconstructed
    ? buildQuestionsOverview({
        year: paper.year,
        subject: reconstructed.subject,
        courseCode,
        semRoman,
        totalMarks,
        durationLabel,
        totalQuestions: questionStats?.totalQuestions ?? reconstructed.question_count,
        unitCount: questionStats?.units.length ?? 0,
      })
    : null;

  return (
    <MainLayout
      title="Paper"
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Browse", href: "/browse" },
        { label: paper.course_code ?? "Paper" },
      ]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "student"}
      isLoggedIn={!!user}
      userName={userName}
      userInitials={userInitials}
    >
    <script type="application/ld+json">
      {serializeJsonLd(paperJsonLd)}
    </script>
    <section className="mx-auto px-6 py-10 space-y-6" style={{ maxWidth: "var(--max-w)" }}>

      {/* ── Back link ── */}
      <Link
        href="/browse"
        className="inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-widest transition-all hover:text-primary hover:-translate-x-1"
        style={{ color: "var(--color-text-muted)" }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M19 12H5M12 5l-7 7 7 7" />
        </svg>
        Back to Archive
      </Link>

      {/* ── Paper header card ── */}
      <div className="bg-surface p-8 sm:p-12 rounded-[var(--radius-sm)] shadow-ambient border border-outline-variant/5 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-primary opacity-[0.03] rounded-full -mr-20 -mt-20 blur-3xl" />
        
        <div className="relative z-10">
          <p className="text-[11px] font-black uppercase tracking-[0.2em] mb-3" style={{ color: "var(--color-primary)" }}>
            {paper.course_code || "Academic Resource"}
          </p>
          <h1 className="text-2xl sm:text-4xl font-black tracking-tight leading-[1.1] text-on-surface">{paper.title}</h1>
          {paper.course_name && paper.course_name !== paper.title && (
            <p className="mt-4 text-lg font-medium opacity-60" style={{ color: "var(--color-text-muted)" }}>{paper.course_name}</p>
          )}

          {/* ── Admin-verified badge (paper detail trust signal) ── */}
          {paper.approved && (
            <div className="mt-6">
              <span
                className="inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider shadow-sm"
                style={{ background: "var(--color-primary)", color: "#fff" }}
                title="This paper passed admin review for quality and authenticity"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                Verified by ExamArchive team
              </span>
            </div>
          )}

          {/* Meta badges */}
          <div className="mt-8 flex flex-wrap gap-2">
            {metaBadges.map((b) => (
              <span
                key={b}
                className="inline-block rounded-full px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider shadow-sm border border-primary/10"
                style={{ background: "var(--brand-emerald-soft)", color: "var(--brand-emerald-dark)" }}
              >
                {b}
              </span>
            ))}
          </div>

          {/* Uploader + stats */}
          {(uploaderDisplay || viewCount > 0 || downloadCount > 0) && (
            <div className="mt-8 flex flex-wrap items-center gap-6 text-[10px] font-black uppercase tracking-widest opacity-40">
              {uploaderDisplay && (
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-sm font-black">person</span>
                  {uploaderDisplay}
                </span>
              )}
              {viewCount > 0 && (
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-sm font-black">visibility</span>
                  {viewCount} views
                </span>
              )}
              {downloadCount > 0 && (
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-sm font-black">download</span>
                  {downloadCount} downloads
                </span>
              )}
            </div>
          )}

          {/* ── Source attribution: where this paper was originally published ── */}
          {paper.source_name && paper.source_url && (
            <p className="mt-6 text-[11px] font-bold uppercase tracking-widest opacity-60">
              Source:{" "}
              <a
                href={encodeURI(paper.source_url)}
                target="_blank"
                rel="noopener noreferrer"
                className="underline"
                style={{ color: "var(--color-primary)" }}
              >
                {paper.source_name}
              </a>
            </p>
          )}

          <CaptchaDownloadButton
            fileId={paper.file_id}
            fileUrl={paper.file_url}
            className="btn-primary mt-10 py-5 rounded-[var(--radius-sm)] shadow-lg hover:shadow-floating transition-all active:scale-95 flex items-center justify-center gap-3 text-base font-black"
          >
            <span className="material-symbols-outlined font-black">picture_as_pdf</span>
            Download Paper PDF
          </CaptchaDownloadButton>
        </div>
      </div>

      {/* ── Questions: verified question text (Phase 1) ── */}
      {reconstructed && strippedQuestionsMd && (
        <div className="bg-surface p-8 rounded-[var(--radius-sm)] shadow-lift border border-outline-variant/10">
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <span className="w-1.5 h-6 rounded-full bg-primary" />
            <h2 className="text-xl font-extrabold tracking-tight">Questions</h2>
            <div className="ml-auto flex flex-wrap gap-2">
              {totalMarks != null && (
                <span
                  className="inline-block rounded-full px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider shadow-sm border border-primary/10"
                  style={{ background: "var(--brand-emerald-soft)", color: "var(--brand-emerald-dark)" }}
                >
                  {totalMarks} marks
                </span>
              )}
              {durationLabel && (
                <span
                  className="inline-block rounded-full px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider shadow-sm border border-primary/10"
                  style={{ background: "var(--brand-emerald-soft)", color: "var(--brand-emerald-dark)" }}
                >
                  {durationLabel}
                </span>
              )}
            </div>
          </div>
          {questionsOverview && (
            <p className="text-sm leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
              {questionsOverview}
            </p>
          )}
          <div className="mt-6">
            <ReconstructedPaperView markdown={strippedQuestionsMd} />
          </div>
          {questionStats && questionStats.units.length > 0 && (
            <div className="mt-8">
              <h3 className="text-sm font-extrabold uppercase tracking-widest mb-3">Unit-wise breakdown</h3>
              <div className="flex flex-wrap gap-2">
                {questionStats.units.map((u) => (
                  <span
                    key={u.name}
                    className="inline-block rounded-full bg-surface-container-low border border-outline-variant/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider"
                  >
                    {u.name} — {u.questionCount} question{u.questionCount === 1 ? "" : "s"}
                  </span>
                ))}
              </div>
            </div>
          )}
          {questionStats && questionStats.marks.length > 0 && (
            <div className="mt-6">
              <h3 className="text-sm font-extrabold uppercase tracking-widest mb-3">Marks distribution</h3>
              <p className="text-sm font-bold">
                {questionStats.marks.map((m) => `${m.marks}-mark: ${m.count}`).join(" · ")}
              </p>
            </div>
          )}
        </div>
      )}

      {/* ── About this paper: original summary, so the page is more than a download link ── */}
      <div className="bg-surface p-8 rounded-3xl shadow-lift border border-outline-variant/10">
        <div className="flex items-center gap-3 mb-4">
          <span className="w-1.5 h-6 rounded-full bg-primary" />
          <h2 className="text-xl font-extrabold tracking-tight">About this paper</h2>
        </div>
        <p className="text-sm leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
          This is the {paper.year ? `${paper.year} ` : ""}question paper for {paper.title}
          {paper.course_code ? ` (${paper.course_code})` : ""}
          {paper.department ? `, ${paper.department}` : ""}
          {semRoman ? `, semester ${semRoman}` : ""}
          {paper.institute ? ` at ${paper.institute}` : ""}. It was shared by a student and
          checked by the ExamArchive team for authenticity before publishing. Use it as a
          practice paper: attempt it timed, mark it honestly, and then study the topics it
          exposed, rather than memorising its answers.
        </p>
        <p className="mt-3 text-sm leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
          For the best result, compare this paper with other years for the same course code in
          the Version History below. Topics that repeat across years are the topics to revise
          first. Check the current syllabus for your course before the exam, because a past
          paper shows what was asked in one year, not what will be asked this year.
        </p>
        <p className="mt-3 text-sm leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
          Source note: this paper is an Assam University examination paper shared for student
          study. ExamArchive does not claim ownership of it. If you hold rights in this paper
          and want it removed, contact us at{" "}
          <a href="mailto:contact@examarchive.dev" className="font-bold underline" style={{ color: "var(--color-primary)" }}>
            contact@examarchive.dev
          </a>{" "}
          with the title, course code, and year.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* ── Available papers ── */}
        <div className="bg-surface p-8 rounded-3xl shadow-lift border border-outline-variant/10">
          <div className="flex items-center gap-3 mb-6">
            <span className="w-1.5 h-6 rounded-full bg-primary" />
            <h2 className="text-xl font-extrabold tracking-tight">Version History</h2>
          </div>
          <ul className="space-y-3">
            {/* Current paper */}
            <li
              className="flex items-center justify-between rounded-2xl p-4 border-2 border-primary shadow-sm"
              style={{ background: "var(--brand-emerald-soft)" }}
            >
              <div className="flex flex-col">
                <span className="text-sm font-black text-on-surface">
                  {paper.year} Edition
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-primary">Current Version</span>
              </div>
              <CaptchaDownloadButton
                fileId={paper.file_id}
                fileUrl={paper.file_url}
                mode="view"
                title="View PDF in browser"
                className="bg-primary text-white px-5 py-2 rounded-full text-xs font-bold shadow-md hover:shadow-lg transition-all"
              >
                View
              </CaptchaDownloadButton>
            </li>
            {/* Other papers for same course code */}
            {relatedPapers.map((rp) => (
              <li
                key={rp.id}
                className="flex items-center justify-between rounded-2xl p-4 border border-outline-variant/10 bg-surface-container-low hover:bg-surface-container transition-colors"
              >
                <div className="flex flex-col">
                  <span className="text-sm font-bold text-on-surface">
                    {rp.year} Edition
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wider opacity-40">Previous Year</span>
                </div>
                <Link
                  href={`/paper/${rp.id}`}
                  className="bg-surface text-on-surface border border-outline-variant/20 px-5 py-2 rounded-full text-xs font-bold hover:bg-surface-container-low transition-all"
                >
                  Switch
                </Link>
              </li>
            ))}
          </ul>
        </div>

        {/* ── Syllabus ── */}
        <div className="bg-surface p-8 rounded-3xl shadow-lift border border-outline-variant/10">
          <div className="flex items-center gap-3 mb-6">
            <span className="w-1.5 h-6 rounded-full bg-secondary" />
            <h2 className="text-xl font-extrabold tracking-tight">Syllabus Insights</h2>
          </div>
          {syllabusEntry ? (
            <div className="space-y-6">
              {/* Paper meta */}
              <div className="flex flex-wrap gap-2">
                {syllabusEntry.category && (
                  <span
                    className="inline-block rounded-full px-4 py-1.5 text-[11px] font-black uppercase tracking-widest shadow-sm"
                    style={{
                      background: PAPER_TYPE_COLORS[syllabusEntry.category]?.bg ?? "rgb(var(--rgb-secondary-container))",
                      color: PAPER_TYPE_COLORS[syllabusEntry.category]?.text ?? "var(--brand-blue)",
                    }}
                  >
                    {syllabusEntry.category}
                  </span>
                )}
                <span
                  className="inline-block rounded-full bg-surface-container-low border border-outline-variant/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-widest"
                >
                  {syllabusEntry.credits} Credits
                </span>
              </div>

              {/* Units summary */}
              {Array.isArray(syllabusEntry.units) && syllabusEntry.units.length > 0 && (
                <div className="space-y-3">
                  {syllabusEntry.units.slice(0, 3).map((unit: SyllabusUnit) => (
                    <div
                      key={unit.unit}
                      className="flex gap-4 rounded-2xl p-4 bg-surface-container-low border border-outline-variant/5"
                    >
                      <span
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-black shadow-sm"
                        style={{ background: "var(--brand-emerald-soft)", color: "var(--brand-emerald-dark)" }}
                      >
                        {unit.unit}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-sm leading-tight text-on-surface">{unit.name}</p>
                        {unit.lectures != null && (
                          <p className="text-[10px] mt-1 font-bold uppercase tracking-widest opacity-40">
                            {unit.lectures} lectures
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                  {syllabusEntry.units.length > 3 && (
                    <p className="text-[10px] font-black text-center uppercase tracking-[0.2em] opacity-30 pt-2">
                      + {syllabusEntry.units.length - 3} more modules in the full syllabus
                    </p>
                  )}
                </div>
              )}

              {/* Link to full syllabus detail */}
              <Link
                href={(() => {
                  const slug = syllabusDeptSlugForPaperCode(syllabusEntry.paper_code);
                  return slug
                    ? `/syllabus/paper/${slug}/${encodeURIComponent(syllabusEntry.paper_code)}`
                    : `/syllabus/paper/${encodeURIComponent(syllabusEntry.paper_code)}`;
                })()}
                className="btn py-3.5 rounded-[var(--radius-sm)] w-full text-sm font-black uppercase tracking-widest border-2 border-primary/10 hover:bg-primary-fixed hover:text-primary transition-all flex items-center justify-center gap-2"
                style={{ color: "var(--color-primary)" }}
              >
                Full Syllabus Registry
                <span className="material-symbols-outlined font-black text-base">arrow_forward</span>
              </Link>
            </div>
          ) : (
            <div className="rounded-[var(--radius-sm)] p-10 text-center bg-surface-container-low border border-dashed border-outline-variant/20">
              <div className="w-12 h-12 rounded-full bg-surface mx-auto flex items-center justify-center text-primary/20 mb-4 shadow-inner">
                <span className="material-symbols-outlined font-black">inventory_2</span>
              </div>
              <p className="text-sm font-bold text-on-surface opacity-60">Syllabus data pending indexing</p>
              <p className="text-[10px] mt-2 font-medium text-on-surface-variant opacity-40 uppercase tracking-widest">
                Check back later for module breakdown
              </p>
            </div>
          )}
        </div>
      </div>

      {/* ── Notes & Resources ── */}
      <div className="bg-surface p-8 rounded-3xl shadow-lift border border-outline-variant/10">
        <div className="flex items-center gap-3 mb-6">
          <span className="w-1.5 h-6 rounded-full bg-tertiary" />
          <h2 className="text-xl font-extrabold tracking-tight">Recommended Reading</h2>
        </div>
        {Array.isArray(syllabusEntry?.reference_books) && syllabusEntry.reference_books.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {syllabusEntry.reference_books.map((book, i) => (
              <div key={i} className="flex gap-4 p-4 rounded-2xl bg-surface-container-low border border-outline-variant/5">
                <span className="shrink-0 text-lg font-black opacity-10 italic">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="text-sm font-medium text-on-surface/80 leading-relaxed">{book}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl p-6 bg-surface-container-low border border-outline-variant/10">
            <p className="text-sm font-medium opacity-60">
              {syllabusEntry
                ? "No reference books listed for this module."
                : "Library references will be automatically linked once syllabus indexing is complete."}
            </p>
          </div>
        )}
      </div>
    </section>
    </MainLayout>
  );
}
