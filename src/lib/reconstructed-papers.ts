import { unstable_cache } from "next/cache";
import { getD1 } from "@/lib/d1";

/** One reconstructed question paper (admin-only). Built from the verified
 *  questions database: clean markdown rebuilt from the question rows, so
 *  the paper reads like the original without needing the scanned PDF.
 *  Seeded from the 373 clean papers (migration 0018). The original PDF
 *  link is stored directly on the row (migration 0020): the papers table
 *  is matched by normalised code + year, with split papers resolved by
 *  title/file_key, so 369 of 373 have a link; the 4 with no original in
 *  the archive keep NULL. */
export interface ReconstructedPaper {
  paper_code: string;
  title: string;
  subject: string;
  year: number;
  semester: string;
  paper_type: string | null;
  programme: string;
  full_marks: number | null;
  pass_marks: number | null;
  time: string | null;
  question_count: number;
  md_content: string;
  /** Direct link to the original scanned PDF, if the papers table holds it. */
  original_pdf_url: string | null;
}

interface ReconstructedRow {
  paper_code: string;
  title: string;
  subject: string;
  year: number;
  semester: string;
  paper_type: string | null;
  programme: string;
  full_marks: number | null;
  pass_marks: number | null;
  time: string | null;
  question_count: number;
  md_content: string;
  original_pdf_url: string | null;
}

function toReconstructedPaper(row: ReconstructedRow): ReconstructedPaper {
  return {
    paper_code: row.paper_code,
    title: row.title,
    subject: row.subject,
    year: Number(row.year),
    semester: row.semester,
    paper_type: row.paper_type,
    programme: row.programme,
    full_marks: row.full_marks != null ? Number(row.full_marks) : null,
    pass_marks: row.pass_marks != null ? Number(row.pass_marks) : null,
    time: row.time,
    question_count: Number(row.question_count),
    md_content: row.md_content,
    original_pdf_url: row.original_pdf_url,
  };
}

/** All reconstructed papers. The original PDF link is read straight off
 *  the row (migration 0020); papers with no original in the archive get
 *  original_pdf_url null. */
export async function getAllReconstructedPapers(): Promise<ReconstructedPaper[]> {
  const db = await getD1();
  const res = await db
    .prepare(
      `SELECT r.paper_code, r.title, r.subject, r.year, r.semester,
              r.paper_type, r.programme, r.full_marks, r.pass_marks, r.time,
              r.question_count, r.md_content, r.original_pdf_url
       FROM reconstructed_papers r
       ORDER BY r.year DESC, r.subject ASC, r.paper_code ASC`,
    )
    .all<ReconstructedRow>();
  return (res.results ?? []).map(toReconstructedPaper);
}

/** One reconstructed paper by its full code (e.g. PLSSEC101T-2023). */
export async function getReconstructedPaper(
  code: string,
): Promise<ReconstructedPaper | null> {
  const db = await getD1();
  const row = await db
    .prepare(
      `SELECT r.paper_code, r.title, r.subject, r.year, r.semester,
              r.paper_type, r.programme, r.full_marks, r.pass_marks, r.time,
              r.question_count, r.md_content, r.original_pdf_url
       FROM reconstructed_papers r
       WHERE r.paper_code = ? LIMIT 1`,
    )
    .bind(code.toUpperCase())
    .first<ReconstructedRow>();
  return row ? toReconstructedPaper(row) : null;
}

// ── Public paper pages (Phase 1: verified question text on /paper/[id]) ──

/** Strip the YAML frontmatter block so the renderer shows the paper, not
 *  the metadata. Same shape as the admin detail page's helper, but
 *  matching across lines: the admin regex uses `.` without the `s` flag
 *  (unavailable under this tsconfig's ES2017 target), so `.` cannot
 *  cross newlines and a multi-line frontmatter block is never stripped
 *  (verified in node: the admin regex leaves the frontmatter in place).
 *  `[\s\S]` is the target-safe equivalent. The admin page is out of
 *  scope for this change; this copy is the correct version. */
export function stripFrontmatter(md: string): string {
  return md.replace(/^---\n[\s\S]*?\n---\n/, "");
}

/**
 * Belt-and-braces blocklist: (course_code, year) pairs whose question
 * text must NEVER render on a public paper page, even if a future looser
 * join would match them. The 9 FYUG source-defect papers plus CHMDSM301T
 * (unverified rows in the local questions DB). None of the 10 joins under
 * the exact join in getReconstructedPaperForPaper below — this is defence
 * in depth. Codes are stored de-hyphenated; see normalizePaperCode.
 *
 * NOTE: ECODSC101T is blocklisted for 2023 ONLY. The bare ECODSC101T
 * reconstructed row is the 2025 paper, not the 2023 defect — never
 * blocklist the bare code alone, and never drop the year condition. */
const BLOCKED_RECONSTRUCTED = new Set([
  "ZOODSM101T|2023",
  "ECODSC101T|2023",
  "ECODSC151T|2024",
  "ECODSM101T|2025",
  "ECOIDC151T|2024",
  "EESVAC151|2025",
  "HWYVAC101T|2025",
  "NCCVAC101T|2025",
  "NSSVAC101T|2025",
  "CHMDSM301T|2025",
]);

/** True when (bare code, year) is on the never-render blocklist above.
 *  Exported for related-questions fallback, which queries
 *  reconstructed_papers directly instead of via the join below. */
export function isBlockedReconstructed(bareCode: string, year: number): boolean {
  return BLOCKED_RECONSTRUCTED.has(`${bareCode}|${year}`);
}

/** De-hyphenate + uppercase a papers.course_code for matching. The
 *  papers table stores codes bare (e.g. ENGAEC151T); stripping
 *  hyphens/spaces makes the helper robust to hyphenated legacy codes. */
function normalizePaperCode(courseCode: string): string {
  return courseCode.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

const RECONSTRUCTED_COLUMNS = `r.paper_code, r.title, r.subject, r.year, r.semester,
              r.paper_type, r.programme, r.full_marks, r.pass_marks, r.time,
              r.question_count, r.md_content, r.original_pdf_url`;

/**
 * The reconstructed (verified question text) row for one `papers` row,
 * or null when the paper has no verified text. Cached 24h like
 * getPaperD1. Returns null, never an error, on no match — a
 * missing-text page renders exactly as before.
 *
 * Join (fixed 2026-12-15, was exact-only and missed 37 rows):
 * reconstructed paper_codes are not normalised like papers.course_code
 * — hyphenated (COMDSC-151T-2024), suffixed twins (ENGAEC251-2025-arts,
 * EESVAC151T-2024-A/-S, VAC101T-2023-A/-C), and one junk papers code
 * (BNG1D for BNGIDC-2023). Candidates are same-year rows whose
 * de-hyphenated code equals the bare course code, bare+year, or starts
 * with either (suffix twins), plus rows whose original_pdf_url points
 * at this paper's file_id. Ranking is twin-aware: a file_id match wins
 * (Arts vs Science), then exact code, then title; a suffix-variant
 * candidate whose PDF link points at a DIFFERENT file is the other
 * twin and is excluded, so Science text never shows on the Arts page.
 * Combined-paper second halves with no papers row (BNGDSM252-2025,
 * BNGDSM302T-2025, BOTDSM302T-2025, ZOODSM302T-2025) stay unjoined —
 * no page exists to show them on. `paper_questions` is EMPTY. */
export const getReconstructedPaperForPaper = unstable_cache(
  async (
    courseCode: string,
    year: number,
    fileId?: string | null,
    paperTitle?: string | null,
  ): Promise<ReconstructedPaper | null> => {
    const bare = normalizePaperCode(courseCode);
    if (!Number.isFinite(year)) return null;
    if (bare && BLOCKED_RECONSTRUCTED.has(`${bare}|${year}`)) return null;
    const db = await getD1();
    // SQL prefilter (2026-12-15, Error 1102 fix): this used to pull
    // every reconstructed row of the year (180 rows for 2025) and
    // regex-normalise each in JS on every uncached paper-page load.
    // The LIKE prefix on the de-hyphenated code is a superset of the
    // JS candidate test below (exact / bare+year / suffix twins all
    // start with the bare code), and the file_id arm keeps junk-code
    // rows reachable; the JS ranking/twin rules are unchanged.
    const light = await db
      .prepare(
        `SELECT r.paper_code, r.title, r.original_pdf_url
         FROM reconstructed_papers r
         WHERE r.year = ?
           AND (REPLACE(REPLACE(UPPER(r.paper_code), '-', ''), ' ', '') LIKE ? || '%'
                OR (? != '' AND r.original_pdf_url LIKE '%/' || ?))`,
      )
      .bind(year, bare, fileId ?? "", fileId ?? "")
      .all<{ paper_code: string; title: string; original_pdf_url: string | null }>();
    const yearStr = String(year);
    const titleNorm = (paperTitle ?? "").trim().toLowerCase();
    let best: { code: string; score: number; len: number } | null = null;
    for (const r of light.results ?? []) {
      const norm = normalizePaperCode(r.paper_code);
      const noYear = norm.replace(yearStr, "");
      const exact = !!bare && (norm === bare || norm === bare + yearStr);
      const codeCandidate =
        bare.length >= 5 &&
        (exact || norm.startsWith(bare + yearStr) || noYear.startsWith(bare));
      const urlFile = (r.original_pdf_url ?? "").split("/").pop() ?? "";
      const fileMatch = !!fileId && urlFile === fileId;
      if (!codeCandidate && !fileMatch) continue;
      const titleMatch =
        !!titleNorm && r.title.trim().toLowerCase() === titleNorm;
      // Suffix twin for the other variant: its PDF is a different file.
      if (!exact && fileId && urlFile && !fileMatch) continue;
      // File-only match (junk/combined codes) needs the title to agree,
      // so a combined PDF's second half never replaces the first.
      if (!codeCandidate && !titleMatch) continue;
      const score = (fileMatch ? 4 : 0) + (exact ? 2 : 0) + (titleMatch ? 1 : 0);
      if (!best || score > best.score || (score === best.score && norm.length < best.len)) {
        best = { code: r.paper_code, score, len: norm.length };
      }
    }
    if (!best) return null;
    const row = await db
      .prepare(
        `SELECT ${RECONSTRUCTED_COLUMNS}
         FROM reconstructed_papers r
         WHERE r.paper_code = ? LIMIT 1`,
      )
      .bind(best.code)
      .first<ReconstructedRow>();
    return row ? toReconstructedPaper(row) : null;
  },
  ["reconstructed-for-paper-d1-v2"],
  { revalidate: 86400 },
);

// ── Question stats derived from the md (unit breakdown, marks) ───────────

/** Same line patterns as ReconstructedPaperView's parser, so the counts
 *  match exactly what the sheet renders. */
const QUESTION_RE = /^(\d+(?:\([a-zA-Z]\d*\))?[a-zA-Z]?)\.\s+(.*)$/;
const MARKS_RE = /\[(\d+(?:\.\d+)?)\]\s*$/;

export interface QuestionUnitStat {
  name: string;
  questionCount: number;
}

export interface MarksStat {
  /** Mark value as printed, e.g. "2", "5", "10". */
  marks: string;
  count: number;
}

export interface QuestionStats {
  totalQuestions: number;
  units: QuestionUnitStat[];
  /** Sorted by mark value ascending. Questions without a trailing
   *  [n] mark are counted in totalQuestions but not here. */
  marks: MarksStat[];
}

/**
 * Derive the unit-wise breakdown and marks distribution from the
 * frontmatter-stripped markdown. Questions before any `### UNIT` heading
 * are bucketed under their `## SECTION` heading (or "General" if there
 * is none). Lines before the first `## ` heading are the paper header,
 * never questions — same as the view's parser. */
export function parseQuestionStats(markdown: string): QuestionStats {
  const units: QuestionUnitStat[] = [];
  const marksCount = new Map<string, number>();
  let total = 0;
  let inBody = false;
  let currentSection = "";
  let currentUnit: QuestionUnitStat | null = null;

  const bucketFor = (name: string): QuestionUnitStat => {
    const existing = units.find((u) => u.name === name);
    if (existing) return existing;
    const created: QuestionUnitStat = { name, questionCount: 0 };
    units.push(created);
    return created;
  };

  for (const raw of markdown.split("\n")) {
    const line = raw.trim();
    if (!line || line === ".") continue;
    if (line.startsWith("## ")) {
      inBody = true;
      currentSection = line.slice(3).trim();
      currentUnit = null;
      continue;
    }
    if (!inBody) continue;
    if (line.startsWith("### ")) {
      currentUnit = bucketFor(line.slice(4).trim());
      continue;
    }
    if (line === "★★★") continue;
    const q = line.match(QUESTION_RE);
    if (!q) continue;
    total++;
    if (!currentUnit) {
      currentUnit = bucketFor(currentSection || "General");
    }
    currentUnit.questionCount++;
    const m = q[2].trim().match(MARKS_RE);
    if (m) marksCount.set(m[1], (marksCount.get(m[1]) ?? 0) + 1);
  }

  const marks: MarksStat[] = [...marksCount.entries()]
    .map(([marksValue, count]) => ({ marks: marksValue, count }))
    .sort((a, b) => parseFloat(a.marks) - parseFloat(b.marks));

  return {
    totalQuestions: total,
    units: units.filter((u) => u.questionCount > 0),
    marks,
  };
}
