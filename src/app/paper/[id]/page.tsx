import type { Metadata } from "next";
import Link from "next/link";
import { getServerUser } from "@/lib/auth-cf";
import {
  getPaperD1,
  getPaperByCodeYearD1,
  getRelatedPapersD1,
  getPaperCountsD1,
} from "@/lib/d1";
import type { Paper } from "@/types";
import { toRoman } from "@/lib/utils";
import { getProgramme } from "@/lib/programme";
import { buildPaperJsonLd, serializeJsonLd } from "@/lib/json-ld";
import { findByPaperCode, type SyllabusRegistryEntry, type SyllabusUnit } from "@/data/syllabus-registry";
import {
  getRelatedQuestionsForPaper,
  type RelatedQuestion,
} from "@/lib/related-questions";
import { syllabusDeptSlugForPaperCode } from "@/lib/syllabus-departments";
import { PAPER_TYPE_COLORS } from "@/components/PaperCard";
import MainLayout from "@/components/layout/MainLayout";
import CaptchaDownloadButton from "@/components/CaptchaDownloadButton";
import PaperShareButtons from "@/components/PaperShareButtons";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";

const SITE_URL = "https://examarchive.dev";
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
    // A <CODE>-<YEAR> slug (e.g. BOTDSC101T-2025) is not a D1 id; resolve it
    // so the slug URL carries the paper's real title instead of "Paper Not
    // Found". The slug URL renders the paper directly; the canonical below
    // points at the UUID URL so search engines consolidate there.
    let paper = await getPaperById(id);
    if (!paper) paper = await getPaperByCodeYearD1(id);
    if (!paper) return { title: "Paper Not Found" };
    const prog = getProgramme(paper);
    const progLabel = prog === "FYUGP" ? "FYUG" : prog === "CBCS" ? "CBCS" : "";
    const code = paper.course_code?.trim();
    const baseTitle = `${paper.title}${code ? ` (${code})` : ""} - Assam University ${paper.year} ${progLabel}`.trim();
    // ?questions=N is ignored (own-question section removed 15 Dec 2026);
    // canonical is always the plain UUID paper page.
    const title = baseTitle;
    const canonical = `/paper/${paper.id}`;
    const desc = `Download ${paper.title} ${paper.course_code ?? ""} Assam University question paper ${paper.year}${progLabel ? ` (${progLabel})` : ""}. Free PDF from Haflong Government College archive.`;
    return {
      title,
      description: desc,
      alternates: { canonical },
      openGraph: {
        type: "article",
        url: `${SITE_URL}${canonical}`,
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

export default async function PaperPage({ params }: PaperPageProps) {
  const user = await getServerUser();
  const userName = user ? (user.name || user.username || "Scholar") : "";
  const userInitials = userName ? userName.slice(0, 2).toUpperCase() : "";
  const { id } = await params;
  let paper = await getPaperById(id);
  // Human-readable <CODE>-<YEAR> slugs (e.g. /paper/BOTDSC101T-2025) are not
  // D1 ids, so resolve them and render the paper directly at the slug URL
  // (canonical points at the UUID URL). Do NOT use permanentRedirect here:
  // in this OpenNext build it returns a 200 with the redirect only in the
  // RSC flight payload, so non-JS clients get an empty shell, not the paper.
  if (!paper) paper = await getPaperByCodeYearD1(id);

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

  // Live totals, related papers, and verified question text are
  // independent of each other (all derive from `paper`), so fetch them
  // in parallel instead of sequentially — previously three sequential
  // round trips (D1/cache) added up on every paper page load.
  // Live totals are read fresh: the paper itself comes from a 24h cache,
  // so the cached view_count would hide today's views until tomorrow.
  const courseCode = paper.course_code;
  const [liveCounts, relatedPapers, relatedQuestions] =
    await Promise.all([
      getPaperCountsD1(paper.id),
      courseCode
        ? getRelatedPapers(courseCode, paper.id).catch(() => [] as Paper[])
        : Promise.resolve([] as Paper[]),
      courseCode
        ? getRelatedQuestionsForPaper(
            paper.id,
            courseCode,
            paper.year,
            paper.department ?? "",
            paper.semester ?? "",
            paper.file_id ?? "",
            paper.title,
          ).catch(() => [] as RelatedQuestion[])
        : Promise.resolve([] as RelatedQuestion[]),
    ]);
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
  const syllabusEntry: SyllabusRegistryEntry | undefined = courseCode
    ? findByPaperCode(courseCode)
    : undefined;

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

          <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:items-stretch">
            <CaptchaDownloadButton
              fileId={paper.file_id}
              fileUrl={paper.file_url}
              className="btn-primary py-5 rounded-[var(--radius-sm)] shadow-lg hover:shadow-floating transition-all active:scale-95 flex flex-1 items-center justify-center gap-3 text-base font-black"
            >
              <span className="material-symbols-outlined font-black">picture_as_pdf</span>
              Download Paper PDF
            </CaptchaDownloadButton>
            <PaperShareButtons
              paperId={paper.id}
              title={paper.title}
              courseCode={paper.course_code}
              year={paper.year}
            />
          </div>
        </div>
      </div>

      {/* ── Related Questions: other years of this code first, then
          same subject/semester papers. Server-rendered plain text
          (SEO, no client JS); hidden entirely when none exist. ── */}
      {relatedQuestions.length > 0 && (
        <div className="bg-surface p-4 sm:p-8 rounded-[var(--radius-sm)] shadow-lift border border-outline-variant/10">
          <div className="flex flex-wrap items-center gap-3 mb-2">
            <span className="w-1.5 h-6 rounded-full bg-primary" />
            <h2 className="text-xl font-extrabold tracking-tight">Related Questions</h2>
          </div>
          <p className="text-sm leading-relaxed mb-6" style={{ color: "var(--color-text-muted)" }}>
            Practice questions from other years and related papers
            {courseCode ? ` for ${courseCode}` : ""}. Tap a year to open
            that paper.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {relatedQuestions.map((q, i) => (
              <article
                key={`${q.sourcePaperId}-${i}`}
                className="min-w-0 rounded-[var(--radius-sm)] border border-outline-variant/10 bg-surface-container-low p-4"
              >
                <div className="flex flex-wrap gap-1.5 mb-3">
                  <span
                    className="inline-block rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-wider border border-primary/10"
                    style={{ background: "var(--brand-emerald-soft)", color: "var(--brand-emerald-dark)" }}
                  >
                    {q.year}
                  </span>
                  {!q.sameCode && (
                    <span className="inline-block rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-wider bg-surface border border-outline-variant/10">
                      {q.sourceCode}
                    </span>
                  )}
                  {q.unit && (
                    <span className="inline-block rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-wider bg-surface border border-outline-variant/10">
                      {q.unit}
                    </span>
                  )}
                  {q.marks && (
                    <span className="inline-block rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-wider bg-surface border border-outline-variant/10">
                      {q.marks} mark{q.marks === "1" ? "" : "s"}
                    </span>
                  )}
                </div>
                <p className="text-sm leading-relaxed break-words">{q.text}</p>
                <Link
                  href={`/paper/${q.sourcePaperId}`}
                  prefetch={false}
                  className="mt-3 inline-block text-xs font-bold hover:underline"
                  style={{ color: "var(--color-primary)" }}
                >
                  View {q.year} paper →
                </Link>
              </article>
            ))}
          </div>
        </div>
      )}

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
