import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getD1, getRelatedPapersD1 } from "@/lib/d1";
import {
  getReconstructedPaperForPaper,
  isBlockedReconstructed,
  stripFrontmatter,
} from "@/lib/reconstructed-papers";
import { parseReconstructedMarkdown } from "@/lib/reconstructed-markdown";

/**
 * Related Questions for /paper/[id] (Om, 2026-12-15): questions from
 * OTHER years of the same paper code first, then same-unit questions
 * from related papers (same subject + semester), capped at 10, each
 * labelled year + unit + marks and linking to its source paper page.
 *
 * Data source: D1 `reconstructed_papers.md_content` parsed server-side.
 * Measured 2026-12-15: 397 rows, md avg 3.5 KB / max 10 KB — no seeded
 * questions table needed.
 *
 * Caching (fixed 2026-12-15 after Error 1102 on a signed-in load):
 * the result is cached in KV per paper for 7 days, shared across
 * isolates. The first version used unstable_cache, which is
 * per-isolate only on this OpenNext setup (no incremental-cache
 * backend configured), so signed-in loads — which bypass the guest
 * HTML edge cache in worker.js — re-ran the full D1 + parse path on
 * nearly every request and intermittently tripped the free-tier CPU
 * limit. On a KV miss we read the same-code papers, their
 * reconstructed rows, and only if that yields < 10 do we read up to
 * 12 same-subject/semester reconstructed rows. Invalidate by bumping
 * the key version below (or deleting the key) after data changes.
 */

export interface RelatedQuestion {
  text: string;
  /** e.g. "UNIT—I", or the section name when the paper has no units. */
  unit: string | null;
  marks: string | null;
  year: number;
  /** Source paper's course code (differs from this paper's on fallback). */
  sourceCode: string;
  sourcePaperId: string;
  sameCode: boolean;
}

const MAX_RELATED = 10;
/** Skip junk fragments and very long multi-part stems (truncation bait). */
const MIN_TEXT = 15;
const MAX_TEXT = 600;

interface ParsedQuestion {
  text: string;
  unit: string | null;
  marks: string | null;
  order: number;
}

/** Questions with their unit + marks from one reconstructed md. */
function parseQuestions(md: string): ParsedQuestion[] {
  const { blocks } = parseReconstructedMarkdown(stripFrontmatter(md));
  const out: ParsedQuestion[] = [];
  let unit: string | null = null;
  let section: string | null = null;
  for (const block of blocks) {
    if (block.kind === "section") {
      // Frontmatter remnant heading ("## paper_code: ...") is metadata.
      if (/^paper\\?_code:/.test(block.text.trim())) continue;
      section = block.text.trim();
      unit = null;
    } else if (block.kind === "unit") {
      unit = block.text.trim();
    } else if (block.kind === "question") {
      out.push({
        text: block.text.trim(),
        unit: unit ?? section,
        marks: block.marks,
        order: out.length,
      });
    } else if (block.kind === "para" && out.length > 0) {
      // Continuation line of the previous question (sub-parts the line
      // parser leaves as paragraphs). OR dividers are not continuations.
      const t = block.text.trim();
      if (t && t.toLowerCase() !== "or") {
        const prev = out[out.length - 1];
        if (prev.text.length < MAX_TEXT) prev.text = `${prev.text} ${t}`;
      }
    }
  }
  return out;
}

/** Normalised form for exact-repeat dedupe / own-question exclusion. */
function normalizeText(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** LaTeX/markdown -> readable plain text for server-rendered cards.
 *  The existing question cards render KaTeX client-side; related cards
 *  are plain HTML (SEO text in the served page, zero client JS), so
 *  math delimiters and commands are flattened, keeping the symbols. */
export function toPlainQuestionText(text: string): string {
  let t = text;
  t = t.replace(/!\[[^\]]*\]\([^)]*\)/g, " ");
  t = t.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  t = t.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\{([^}]*)\}/g, "$1");
  t = t.replace(/\$\$?([^$]*)\$\$?/g, "$1");
  t = t.replace(/\\[a-zA-Z]+/g, " ");
  t = t.replace(/[*_`#>{}]/g, " ");
  t = t.replace(/\s+/g, " ").trim();
  if (t.length > 420) {
    const cut = t.slice(0, 420);
    t = `${cut.slice(0, cut.lastIndexOf(" "))}…`;
  }
  return t;
}

/** Per-source ordering: meatier questions first, spread across units. */
function orderSourceQuestions(qs: ParsedQuestion[]): ParsedQuestion[] {
  const byUnit = new Map<string, ParsedQuestion[]>();
  for (const q of qs) {
    const key = q.unit ?? "";
    const list = byUnit.get(key) ?? [];
    list.push(q);
    byUnit.set(key, list);
  }
  for (const list of byUnit.values()) {
    list.sort(
      (a, b) =>
        parseFloat(b.marks ?? "0") - parseFloat(a.marks ?? "0") ||
        a.order - b.order,
    );
  }
  const groups = [...byUnit.values()];
  const out: ParsedQuestion[] = [];
  for (let i = 0; out.length < qs.length; i++) {
    for (const g of groups) if (g[i]) out.push(g[i]);
  }
  return out;
}

interface SourcePaper {
  paperId: string;
  code: string;
  year: number;
  sameCode: boolean;
  questions: ParsedQuestion[];
}

function bareCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Bare course code from a reconstructed paper_code:
 *  COMDSC-151T-2024 -> COMDSC151T, ENGAEC251-2025-arts -> ENGAEC251. */
function bareFromReconstructed(paperCode: string): string {
  return bareCode(paperCode.replace(/-?\d{4}.*$/, ""));
}

const PAPER_TYPES = ["DSC", "DSM", "IDC", "SEC", "AEC", "VAC"];
function paperTypeOf(code: string): string | null {
  const bare = bareCode(code);
  return PAPER_TYPES.find((t) => bare.includes(t)) ?? null;
}

async function computeRelatedQuestions(
    paperId: string,
    courseCode: string,
    year: number,
    department: string,
    semester: string,
    fileId: string,
    title: string,
  ): Promise<RelatedQuestion[]> {
    const bare = bareCode(courseCode);
    if (!bare || bare.length < 5) return [];

    const [own, relatedPapers] = await Promise.all([
      Number.isFinite(year)
        ? getReconstructedPaperForPaper(courseCode, year, fileId || null, title || null).catch(
            () => null,
          )
        : Promise.resolve(null),
      getRelatedPapersD1(courseCode, paperId).catch(() => []),
    ]);

    // Exclude this paper's own questions (exact repeats in other years
    // are common for 1-markers) and dedupe across sources.
    const seen = new Set<string>();
    if (own) {
      for (const q of parseQuestions(own.md_content)) {
        seen.add(normalizeText(q.text));
      }
    }

    const sources: SourcePaper[] = [];

    // 1) Other years of the same paper code, newest first.
    const otherYears = relatedPapers
      .filter((p) => p.year != null && p.year !== year)
      .sort((a, b) => (b.year ?? 0) - (a.year ?? 0))
      .slice(0, 6);
    const sameCodeRows = await Promise.all(
      otherYears.map((p) =>
        getReconstructedPaperForPaper(p.course_code ?? courseCode, p.year as number, p.file_id, p.title).catch(
          () => null,
        ),
      ),
    );
    otherYears.forEach((p, i) => {
      const row = sameCodeRows[i];
      if (!row) return;
      sources.push({
        paperId: p.id,
        code: p.course_code ?? courseCode,
        year: p.year as number,
        sameCode: true,
        questions: parseQuestions(row.md_content),
      });
    });

    const collect = (srcs: SourcePaper[], into: RelatedQuestion[]) => {
      const ordered = srcs.map((s) => ({ s, qs: orderSourceQuestions(s.questions) }));
      for (let i = 0; into.length < MAX_RELATED; i++) {
        let progressed = false;
        for (const { s, qs } of ordered) {
          if (into.length >= MAX_RELATED) break;
          const q = qs[i];
          if (!q) continue;
          progressed = true;
          if (q.text.length < MIN_TEXT || q.text.length > MAX_TEXT) continue;
          const key = normalizeText(q.text);
          if (!key || seen.has(key)) continue;
          seen.add(key);
          into.push({
            text: toPlainQuestionText(q.text),
            unit: q.unit,
            marks: q.marks,
            year: s.year,
            sourceCode: s.code,
            sourcePaperId: s.paperId,
            sameCode: s.sameCode,
          });
        }
        if (!progressed) break;
      }
    };

    const related: RelatedQuestion[] = [];
    collect(sources, related);
    if (related.length >= MAX_RELATED) return related;

    // 2) Same subject + semester related papers (single-year codes).
    const subject = (own?.subject ?? department ?? "").trim().toUpperCase();
    const semDigit = (own?.semester ?? semester ?? "").match(/\d+/)?.[0] ?? "";
    if (!subject || !semDigit) return related;
    const ownType = paperTypeOf(courseCode);

    const db = await getD1();
    const res = await db
      .prepare(
        `SELECT paper_code, year, paper_type, md_content
         FROM reconstructed_papers
         WHERE upper(subject) = ? AND semester = ?
         ORDER BY year DESC LIMIT 12`,
      )
      .bind(subject, semDigit)
      .all<{ paper_code: string; year: number; paper_type: string | null; md_content: string }>();

    const candidates = (res.results ?? [])
      .map((r) => ({ ...r, bare: bareFromReconstructed(r.paper_code) }))
      .filter(
        (r) =>
          r.bare !== bare &&
          r.bare.length >= 5 &&
          !isBlockedReconstructed(r.bare, Number(r.year)),
      )
      .sort((a, b) => {
        const typeScore = (r: typeof a) =>
          ownType && (r.paper_type === ownType || paperTypeOf(r.bare) === ownType) ? 0 : 1;
        return typeScore(a) - typeScore(b) || Number(b.year) - Number(a.year);
      })
      .slice(0, 6);
    if (candidates.length === 0) return related;

    // Resolve each candidate to its public paper page (UUID). A
    // candidate with no papers row has nowhere to link — skip it.
    const codes = [...new Set(candidates.map((c) => c.bare))];
    const placeholders = codes.map(() => "?").join(", ");
    const paperRes = await db
      .prepare(
        `SELECT id, course_code, year FROM papers
         WHERE approved = 1 AND course_code IN (${placeholders})`,
      )
      .bind(...codes)
      .all<{ id: string; course_code: string; year: number }>();
    const idByCodeYear = new Map<string, string>();
    for (const p of paperRes.results ?? []) {
      const key = `${bareCode(p.course_code)}|${p.year}`;
      if (!idByCodeYear.has(key)) idByCodeYear.set(key, p.id);
    }

    const fallbackSources: SourcePaper[] = [];
    for (const c of candidates) {
      const id = idByCodeYear.get(`${c.bare}|${Number(c.year)}`);
      if (!id || id === paperId) continue;
      fallbackSources.push({
        paperId: id,
        code: c.bare,
        year: Number(c.year),
        sameCode: false,
        questions: parseQuestions(c.md_content),
      });
      if (fallbackSources.length >= 6) break;
    }
    collect(fallbackSources, related);
    return related;
}

/** KV-cached entry point: repeat loads (signed-in included) do zero
 *  D1 reads and zero parsing. Fail-open: any KV error computes fresh. */
export async function getRelatedQuestionsForPaper(
  paperId: string,
  courseCode: string,
  year: number,
  department: string,
  semester: string,
  fileId: string,
  title: string,
): Promise<RelatedQuestion[]> {
  const key = `related-q-v2:${paperId}`;
  let kv: KVNamespace | undefined;
  try {
    const { env } = await getCloudflareContext({ async: true });
    kv = (env as { CACHE?: KVNamespace }).CACHE;
    if (kv) {
      const cached = await kv.get(key, "json");
      if (Array.isArray(cached)) return cached as RelatedQuestion[];
    }
  } catch {
    kv = undefined;
  }
  const related = await computeRelatedQuestions(
    paperId,
    courseCode,
    year,
    department,
    semester,
    fileId,
    title,
  );
  if (kv) {
    try {
      await kv.put(key, JSON.stringify(related), {
        expirationTtl: 7 * 86400,
      });
    } catch {
      // Cache write failure must never break the page.
    }
  }
  return related;
}
