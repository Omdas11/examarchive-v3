import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getRelatedPapersD1 } from "@/lib/d1";
import {
  getReconstructedPaperForPaper,
  parseQuestionStats,
  type QuestionStats,
  stripFrontmatter,
} from "@/lib/reconstructed-papers";
import { parseReconstructedMarkdown } from "@/lib/reconstructed-markdown";
import { matchesEdition } from "@/lib/paper-study";
import { normalizePaperCode } from "@/lib/syllabus-table";

export interface PaperStudyData {
  stats: QuestionStats | null;
  comparisons: { id: string; year: number; matches: number }[];
  related: RelatedQuestion[];
}

export interface RelatedQuestion {
  text: string;
  /** e.g. "UNIT—I", or the section name when the paper has no units. */
  unit: string | null;
  marks: string | null;
  year: number;
  /** Source paper's course code. */
  sourceCode: string;
  sourcePaperId: string;
  sameCode: boolean;
}

const MAX_RELATED = 10;
/** Skip junk fragments and very long multi-part stems (truncation bait). */
const MIN_TEXT = 15;
const MAX_TEXT = 420;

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
        prev.text = `${prev.text} ${t}`;
      }
    }
  }
  return out;
}

/** Normalised form for exact-repeat dedupe / own-question exclusion. */
function normalizeText(text: string): string {
  // Preserve non-Latin scripts, case, numbers and operators (x+y ≠ x-y).
  return text.normalize("NFC").replace(/\s+/g, " ").trim();
}

/** Keep mathematical operators intact. The cards have no maths renderer,
 * so skip incomplete equations, missing illustrations and oversize prompts
 * rather than displaying a truncated or mathematically different question. */
export function toPlainQuestionText(text: string): string {
  if (/!\[|\\[a-zA-Z]|\$|�|_{3,}/.test(text)) return "";
  const plain = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\s+/g, " ").trim();
  return plain.length <= MAX_TEXT ? plain : "";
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
  questions: ParsedQuestion[];
}

/** One shared read for the study summary and related cards. Never expand a
 * sparse course to unrelated papers from the same semester or department. */
async function computeStudyData(
  paperId: string,
  courseCode: string,
  year: number,
  fileId: string,
  title: string,
): Promise<PaperStudyData> {
  const code = normalizePaperCode(courseCode);
  const [own, relatedPapers] = await Promise.all([
    getReconstructedPaperForPaper(courseCode, year, fileId || null, title || null),
    getRelatedPapersD1(courseCode, paperId),
  ]);
  const markdown = own && matchesEdition(own, courseCode, year, fileId)
    ? stripFrontmatter(own.md_content)
    : "";
  const stats = markdown ? parseQuestionStats(markdown) : null;
  const otherYears = relatedPapers
    .filter((p) => p.approved && p.id !== paperId && Number.isInteger(p.year) &&
      p.year !== year && normalizePaperCode(p.course_code ?? "") === code)
    .sort((a, b) => b.year - a.year)
    .slice(0, 6);
  const rows = await Promise.all(otherYears.map((p) =>
    getReconstructedPaperForPaper(p.course_code ?? courseCode, p.year, p.file_id, p.title),
  ));
  const sources: SourcePaper[] = [];
  otherYears.forEach((p, i) => {
    const row = rows[i];
    if (!row || !matchesEdition(row, courseCode, p.year, p.file_id)) return;
    const questions = parseQuestions(row.md_content);
    if (questions.length) sources.push({ paperId: p.id, code: courseCode, year: p.year, questions });
  });

  // Compare full, untruncated prompts. Count each exact match once per
  // edition, keeping optional parts separate and excluding short fragments.
  const ownKeys = new Set(markdown && sources.length
    ? parseQuestions(markdown).map(q => normalizeText(q.text)).filter(key => key.length >= MIN_TEXT)
    : []);
  const comparisons = ownKeys.size ? sources.map(s => {
    const matched = new Set(s.questions.map(q => normalizeText(q.text)).filter(key => ownKeys.has(key)));
    return { id: s.paperId, year: s.year, matches: matched.size };
  }) : [];

  const seen = new Set(ownKeys);
  const related: RelatedQuestion[] = [];
  const ordered = sources.map(s => ({ s, qs: orderSourceQuestions(s.questions) }));
  for (let i = 0; related.length < MAX_RELATED; i++) {
    let progressed = false;
    for (const { s, qs } of ordered) {
      if (related.length >= MAX_RELATED) break;
      const q = qs[i];
      if (!q) continue;
      progressed = true;
      const text = toPlainQuestionText(q.text);
      if (text.length < MIN_TEXT) continue;
      const key = normalizeText(q.text);
      if (seen.has(key)) continue;
      seen.add(key);
      related.push({
        text, unit: q.unit, marks: q.marks, year: s.year,
        sourceCode: s.code, sourcePaperId: s.paperId, sameCode: true,
      });
    }
    if (!progressed) break;
  }
  return { stats: stats?.totalQuestions ? stats : null, comparisons, related };
}

/** A new namespace prevents older, cross-course results being served.
 * Keep the seven-day KV cache for signed-in users and cold isolates. */
export async function getPaperStudyData(
  paperId: string,
  courseCode: string,
  year: number,
  fileId: string,
  title: string,
): Promise<PaperStudyData> {
  const code = normalizePaperCode(courseCode);
  if (code.length < 5 || !Number.isInteger(year)) return { stats: null, comparisons: [], related: [] };
  const key = `paper-study-v1:${paperId}:${code}:${year}:${fileId}`;
  let kv: KVNamespace | undefined;
  try {
    const { env } = await getCloudflareContext({ async: true });
    kv = (env as { CACHE?: KVNamespace }).CACHE;
    const cached = await kv?.get<PaperStudyData>(key, "json");
    if (cached && Array.isArray(cached.related) && Array.isArray(cached.comparisons)) return cached;
  } catch {
    kv = undefined;
  }
  const data = await computeStudyData(paperId, courseCode, year, fileId, title);
  try {
    await kv?.put(key, JSON.stringify(data), { expirationTtl: 7 * 86400 });
  } catch {
    // A cache write failure must never break a paper page.
  }
  return data;
}

/** Preserve the existing interface for consumers outside the paper page. */
export async function getRelatedQuestionsForPaper(
  paperId: string,
  courseCode: string,
  year: number,
  _department: string,
  _semester: string,
  fileId: string,
  title: string,
): Promise<RelatedQuestion[]> {
  return (await getPaperStudyData(paperId, courseCode, year, fileId, title)).related;
}
