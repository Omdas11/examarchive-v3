import type { Paper } from "@/types";
import { getProgramme } from "@/lib/programme";
import {
  matchesCoursePreferenceSelection,
  type CoursePreferences,
} from "@/data/course-selection-data";

/**
 * Server-side Browse filtering + pagination (2026-12-11).
 *
 * /browse used to ship every approved paper (~661) in the initial HTML
 * (~541 KB) and filter/paginate entirely in the browser — a top render
 * -weight contributor while the Worker was tripping the free-tier CPU
 * limit. Now the server page renders only the first 24-paper slice and
 * BrowseClient fetches further slices from /api/browse. This module is
 * the ONE filter implementation both use, so the server-rendered first
 * slice and API slices can never disagree. The filter semantics mirror
 * the old client-side logic exactly (including "My Courses" prefs,
 * which the client passes as query params since they live in
 * localStorage).
 */

export const BROWSE_PAGE_SIZE = 24;

export type BrowseSortKey = "newest" | "oldest" | "title_asc" | "title_desc";

export interface BrowseFilters {
  q?: string;
  programme?: string; // FYUGP | CBCS | ALL
  paperType?: string | null;
  department?: string | null; // uppercase stream chip value
  year?: number | null;
  semester?: string | null;
  university?: string | null;
  sort?: BrowseSortKey;
  page?: number;
  /** "My Courses" prefs; when set, the other filters are ignored
      (same as the old client behaviour). */
  coursePrefs?: CoursePreferences | null;
}

export interface BrowsePageResult {
  papers: Paper[];
  total: number;
  totalPages: number;
  page: number;
}

/** Search that ignores hyphens, spaces, dots and case, so "COMDSC" also
    finds "COM-DSC" and "com dsc 152" finds "COMDSC-152T". */
export function normalizeBrowseSearch(s: string): string {
  return s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
}

export function filterBrowsePapers(
  all: Paper[],
  f: BrowseFilters,
): Paper[] {
  let list = all;
  const myCourses = Boolean(f.coursePrefs);

  if (f.coursePrefs) {
    const prefs = f.coursePrefs;
    list = list.filter((p) =>
      matchesCoursePreferenceSelection({
        prefs,
        category: p.paper_type,
        fallbackCode: p.course_code,
        subjectFields: [p.department, p.course_name],
        valueFields: [p.title, p.course_name, p.course_code],
      }),
    );
  }

  if (f.q && f.q.trim()) {
    const q = normalizeBrowseSearch(f.q);
    if (q) {
      list = list.filter(
        (p) =>
          normalizeBrowseSearch(p.title ?? "").includes(q) ||
          normalizeBrowseSearch(p.course_code ?? "").includes(q) ||
          normalizeBrowseSearch(p.course_name ?? "").includes(q) ||
          normalizeBrowseSearch(p.department ?? "").includes(q),
      );
    }
  }

  if (!myCourses && f.programme && f.programme !== "ALL") {
    list = list.filter((p) => getProgramme(p) === f.programme);
  }
  if (!myCourses && f.paperType) {
    list = list.filter((p) => p.paper_type === f.paperType);
  }
  if (!myCourses && f.department) {
    const dept = f.department.toUpperCase();
    list = list.filter((p) => (p.department ?? "").trim().toUpperCase() === dept.trim());
  }
  if (!myCourses && f.year) {
    list = list.filter((p) => p.year === f.year);
  }
  if (!myCourses && f.semester) {
    list = list.filter((p) => p.semester === f.semester);
  }
  if (!myCourses && f.university) {
    list = list.filter((p) => p.institute === f.university);
  }

  const sort = f.sort ?? "newest";
  switch (sort) {
    case "newest":
      list = [...list].sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      );
      break;
    case "oldest":
      list = [...list].sort(
        (a, b) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
      );
      break;
    case "title_asc":
      list = [...list].sort((a, b) => a.title.localeCompare(b.title));
      break;
    case "title_desc":
      list = [...list].sort((a, b) => b.title.localeCompare(a.title));
      break;
  }
  return list;
}

export function paginateBrowsePapers(
  all: Paper[],
  f: BrowseFilters,
): BrowsePageResult {
  const filtered = filterBrowsePapers(all, f);
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / BROWSE_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(f.page ?? 1) || 1), totalPages);
  return {
    papers: filtered.slice((page - 1) * BROWSE_PAGE_SIZE, page * BROWSE_PAGE_SIZE),
    total,
    totalPages,
    page,
  };
}

/** Parse Browse filters from URL search params (shared by the page and
    the API route). `university` is returned raw; callers apply the
    HGC default. Course prefs arrive as mc_* params. */
export function parseBrowseFilters(
  params: URLSearchParams | Record<string, string | undefined>,
): BrowseFilters {
  const get = (k: string): string | undefined =>
    params instanceof URLSearchParams
      ? params.get(k) ?? undefined
      : params[k];
  const yearRaw = get("year");
  const year = yearRaw ? parseInt(yearRaw, 10) : NaN;
  const pageRaw = get("page");
  const page = pageRaw ? parseInt(pageRaw, 10) : NaN;
  const sortRaw = get("sort");
  const sort: BrowseSortKey =
    sortRaw === "oldest" || sortRaw === "title_asc" || sortRaw === "title_desc"
      ? sortRaw
      : "newest";
  const programmeRaw = (get("programme") ?? "ALL").toUpperCase();
  const programme = ["FYUGP", "CBCS", "ALL"].includes(programmeRaw)
    ? programmeRaw
    : "ALL";

  let coursePrefs: CoursePreferences | null = null;
  if (get("mycourses") === "1") {
    coursePrefs = {
      semester: get("mc_semester") ?? "",
      dsc: get("mc_dsc") ?? "",
      dsm1: get("mc_dsm1") ?? "",
      dsm2: get("mc_dsm2") ?? "",
      sec: get("mc_sec") ?? "",
      idc: get("mc_idc") ?? "",
      aec: get("mc_aec") ?? "",
      vac: get("mc_vac") ?? "",
      savedAt: "",
    };
  }

  return {
    q: get("q") ?? get("search") ?? "",
    programme,
    paperType: get("type") ?? null,
    department: get("department") ? get("department")!.toUpperCase() : null,
    year: Number.isNaN(year) ? null : year,
    semester: get("semester") ?? null,
    university: get("university") ?? null,
    sort,
    page: Number.isNaN(page) ? 1 : page,
    coursePrefs,
  };
}
