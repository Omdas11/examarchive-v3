import type { MetadataRoute } from "next";
import { NOTES_PAPERS } from "@/lib/notes";
import { SEM2_PAPERS } from "@/lib/notes-sem2";
import { ALL_GUIDES } from "@/lib/guides";
import { getAllApprovedPapers } from "@/lib/papers-cache";
import { getAllSyllabusRows } from "@/lib/syllabus-cache";
import {
  SYLLABUS_DEPARTMENT_SLUGS,
  syllabusDeptForSubjectValue,
} from "@/lib/syllabus-departments";
import { normalizePaperCode } from "@/lib/syllabus-table";

const SITE_URL = "https://examarchive.dev";

// The sitemap itself is cached for a day: it only changes when papers are
// added, which is rare. (It used to run two uncached full-table scans —
// ~3,200 Appwrite reads — on EVERY hit, which burned most of the monthly
// database-read budget. It now reuses the cached paper + syllabus lists,
// so a sitemap hit costs zero fresh reads.)
export const revalidate = 86400;

// Department landing pages for regional SEO (all departments with papers)
const DEPARTMENTS = [
  "assamese",
  "bengali",
  "biotechnology",
  "botany",
  "chemistry",
  "commerce",
  "economics",
  "education",
  "english",
  "fish-and-fisheries",
  "history",
  "library-science",
  "manipuri",
  "mathematics",
  "persian",
  "philosophy",
  "physics",
  "political-science",
  "sanskrit",
  "vac",
  "zoology",
];

/**
 * Generates /sitemap.xml via Next.js Metadata API.
 * Includes static pages, department landing pages (/papers + /syllabus),
 * ALL approved papers, and ALL syllabus papers from the syllabus table
 * (517 canonical paper codes; variant spellings of one paper share a
 * single URL). Paper + syllabus data come from the shared caches
 * (papers-cache, 24h; syllabus-cache, 7d), so this costs no fresh reads.
 *
 * lastmod policy (Dec 2026, AdSense fix phase 2): only paper routes carry
 * a lastmod, from the paper's real created_at (the Paper type / cache
 * carries no updated_at). Every other route OMITS lastmod — a request-time
 * `new Date()` on every URL made Google treat the dates as unreliable,
 * and no per-route content date exists for static, department, or syllabus
 * pages (syllabus rows carry no date field). A missing lastmod beats a
 * fabricated one. /leaderboard is intentionally NOT listed: it is a
 * utility page, noindexed in its own metadata.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: SITE_URL, changeFrequency: "daily", priority: 1.0 },
    { url: `${SITE_URL}/browse`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/syllabus`, changeFrequency: "weekly", priority: 0.85 },
    // NOTE: /ai-content redirects to /notes (AI Notes removed
    // 2026-12-15) and is intentionally NOT listed here.
    { url: `${SITE_URL}/about`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${SITE_URL}/support`, changeFrequency: "monthly", priority: 0.4 },
    { url: `${SITE_URL}/contact`, changeFrequency: "yearly", priority: 0.4 },
    { url: `${SITE_URL}/guides`, changeFrequency: "weekly", priority: 0.8 },
    ...ALL_GUIDES.map(guide => ({
      url: `${SITE_URL}/guides/${guide.slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    { url: `${SITE_URL}/notes`, changeFrequency: "weekly", priority: 0.8 },
    ...[
      ...NOTES_PAPERS.map(paper => paper.slug),
      ...SEM2_PAPERS.filter(paper => paper.resources.length).map(paper => `sem2/${paper.code}`),
    ].map(path => ({
      url: `${SITE_URL}/notes/${path}`,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    { url: `${SITE_URL}/copyright`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/disclaimer`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/terms`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/privacy`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/fyug-question-papers`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/assam-university-question-papers`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/cbcs-question-papers`, changeFrequency: "daily", priority: 0.85 },
    { url: `${SITE_URL}/colleges`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_URL}/schools-and-departments`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_URL}/exam-timetable`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/notices`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/fellowships`, changeFrequency: "weekly", priority: 0.8 },
  ];

  // Department landing pages (regional SEO)
  const deptRoutes: MetadataRoute.Sitemap = DEPARTMENTS.map((dept) => ({
    url: `${SITE_URL}/papers/${dept}`,
    changeFrequency: "weekly" as const,
    priority: 0.8,
  }));

  // Syllabus department pages (13 HGC departments)
  const syllabusDeptRoutes: MetadataRoute.Sitemap = SYLLABUS_DEPARTMENT_SLUGS.map((slug) => ({
    url: `${SITE_URL}/syllabus/${slug}`,
    changeFrequency: "weekly" as const,
    priority: 0.8,
  }));

  // All syllabus papers from the syllabus table (distinct paper codes,
  // grouped under their department: /syllabus/paper/<dept>/<code>)
  const syllabusPaperRoutes: MetadataRoute.Sitemap = [];
  try {
    const rows = await getAllSyllabusRows();
    const codes = new Map<string, string>();
    for (const row of rows) {
      // Canonical code: "PHYSEC-101" and "PHYSEC101" are one paper, so
      // the sitemap lists one URL per paper instead of one per spelling.
      const code = normalizePaperCode(String(row.paper_code ?? ""));
      if (!code || codes.has(code)) continue;
      // Match by code first, then by full name: only Mathematics stores
      // the 3-letter code ("MTM"); the other 12 departments store the
      // full name ("Physics", ...). The by-code-only lookup dropped all
      // but Mathematics, shrinking the sitemap from ~1,205 to ~736 URLs.
      const dept = syllabusDeptForSubjectValue(String(row.subject ?? ""));
      if (dept) codes.set(code, dept.slug);
    }
    for (const [code, slug] of codes) {
      syllabusPaperRoutes.push({
        url: `${SITE_URL}/syllabus/paper/${slug}/${code}`,
        changeFrequency: "monthly" as const,
        priority: 0.7,
      });
    }
  } catch {
    // If the cache is unreachable, skip syllabus paper URLs
  }

  // All approved papers
  const paperRoutes: MetadataRoute.Sitemap = [];
  try {
    const papers = await getAllApprovedPapers();
    for (const paper of papers) {
      const created = Date.parse(paper.created_at);
      paperRoutes.push({
        url: `${SITE_URL}/paper/${paper.id}`,
        ...(Number.isFinite(created) ? { lastModified: new Date(created) } : {}),
        changeFrequency: "monthly" as const,
        priority: 0.7,
      });
    }
  } catch {
    // If the cache is unreachable, skip paper URLs
  }

  return [...staticRoutes, ...deptRoutes, ...syllabusDeptRoutes, ...paperRoutes, ...syllabusPaperRoutes];
}
