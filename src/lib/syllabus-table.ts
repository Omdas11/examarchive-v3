export interface SyllabusTableRow {
  id: string;
  entry_id?: string;
  university: string;
  course: string;
  stream: string;
  type: string;
  paper_code: string;
  paper_name: string;
  subject: string;
  unit_number: number;
  syllabus_content: string;
  lectures?: number;
  /** Expected learning outcomes for the paper (same text on every row). */
  learning_outcomes?: string;
  /** Source PDF the syllabus was verified against (e.g. PHYSICS-revised-2026.pdf). */
  source_reference?: string;
  tags: string[];
  status?: "pending" | "published";
}

export interface SyllabusTablePaperSummary {
  university: string;
  course: string;
  stream: string;
  type: string;
  paperCode: string;
  paperName: string;
  subject: string;
  subjectCode: string;
  credits?: number;
  units: number;
  lectures: number;
  questionPapers: Array<{
    paperId: string;
    year: number;
    examType?: string;
  }>;
}

export const PAPER_NAME_SPLIT_RE = /[.;\n।]/;

/**
 * Semester (1-8) for an FYUG paper code, from its 3-digit number:
 * 101/102 -> 1, 151/152 -> 2, 201/202 -> 3, 251/252 -> 4,
 * 301/302 -> 5, 351/352 -> 6, 401/402 -> 7, 451+ -> 8.
 * Returns 0 when the code carries no semester number.
 */
export function semesterForPaperCode(paperCode: string): number {
  const m = paperCode.trim().toUpperCase().match(/(\d)(\d)\d/);
  if (!m) return 0;
  return (Number(m[1]) - 1) * 2 + (Number(m[2]) >= 5 ? 2 : 1);
}

export function extractSubjectCode(paperCode: string): string {
  const upper = paperCode.trim().toUpperCase();
  if (!upper) return "GEN";
  const alphaPrefix = upper.match(/[A-Z]+/)?.[0] ?? "";
  if (alphaPrefix.length >= 3) return alphaPrefix.slice(0, 3);
  if (alphaPrefix.length > 0) return alphaPrefix;
  return "GEN";
}

export function toSyllabusTableRow(doc: Record<string, unknown>): SyllabusTableRow {
  const tags = Array.isArray(doc.tags)
    ? doc.tags.filter((tag): tag is string => typeof tag === "string")
    : [];
  return {
    id: String(doc.$id ?? doc.id ?? ""),
    entry_id: typeof doc.entry_id === "string" && doc.entry_id.trim().length > 0 ? doc.entry_id.trim() : undefined,
    university: String(doc.university ?? ""),
    course: String(doc.course ?? ""),
    stream: String(doc.stream ?? ""),
    type: String(doc.type ?? ""),
    paper_code: String(doc.paper_code ?? ""),
    paper_name: String(doc.paper_name ?? ""),
    subject: String(doc.subject ?? ""),
    unit_number: Number(doc.unit_number ?? 0),
    syllabus_content: String(doc.syllabus_content ?? ""),
    lectures:
      typeof doc.lectures === "number" && Number.isFinite(doc.lectures)
        ? doc.lectures
        : undefined,
    learning_outcomes:
      typeof doc.learning_outcomes === "string" && doc.learning_outcomes.trim().length > 0
        ? doc.learning_outcomes.trim()
        : undefined,
    source_reference:
      typeof doc.source_reference === "string" && doc.source_reference.trim().length > 0
        ? doc.source_reference.trim()
        : undefined,
    tags,
    status: (doc.status === "pending" || doc.status === "published") ? doc.status : undefined,
  };
}

export function buildPaperMarkdown(args: {
  paperCode: string;
  paperName: string;
  rows: SyllabusTableRow[];
  university?: string;
  course?: string;
  stream?: string;
  type?: string;
}): string {
  const lines: string[] = [];
  lines.push(`# ${args.paperName}`);
  lines.push("");
  lines.push(`**Paper Code:** ${args.paperCode}`);
  if (args.university) lines.push(`**University:** ${args.university}`);
  if (args.course) lines.push(`**Course:** ${args.course}`);
  if (args.stream) lines.push(`**Stream:** ${args.stream}`);
  if (args.type) lines.push(`**Type:** ${args.type}`);
  lines.push("");
  const sorted = [...args.rows].sort((a, b) => a.unit_number - b.unit_number);
  for (const row of sorted) {
    lines.push(`## Unit ${row.unit_number}`);
    lines.push("");
    if (typeof row.lectures === "number") {
      lines.push(`**Lectures:** ${row.lectures}`);
      lines.push("");
    }
    lines.push(row.syllabus_content.trim() || "_No syllabus content._");
    lines.push("");
    if (row.tags.length > 0) {
      lines.push(`**Tags:** ${row.tags.join(", ")}`);
      lines.push("");
    }
  }
  return lines.join("\n").trim();
}

export function derivePaperNameFromContent(content: string, fallback: string): string {
  const firstLine = content.split(PAPER_NAME_SPLIT_RE)[0]?.trim();
  if (!firstLine || firstLine.length === 0) return fallback;
  // A derived name is the first line/sentence of unit prose — cap it so a
  // Bengali paragraph never becomes a paragraph-sized H1 (~120 chars).
  return firstLine.length > 120 ? `${firstLine.slice(0, 117).trimEnd()}…` : firstLine;
}

/**
 * Canonical paper code: upper-cased with every non-alphanumeric character
 * stripped. The syllabus table stores the same paper under several spellings
 * ("PHYSEC-101" vs "PHYSEC101", "PHYDSC453(A)T" vs "PHYDSC453AT"); grouping
 * and lookups must use this form or the paper appears twice. The data itself
 * is untouched — the duplicate rows stay in Appwrite for a human to merge.
 */
export function normalizePaperCode(paperCode: string): string {
  return paperCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * One representative row per unit, for a paper whose rows arrived under
 * several raw code spellings. Prefers the row with the longest stored
 * paper_name (the most complete spelling); ties keep the first row seen.
 * Rows with no real unit number (unit_number <= 0) are dropped — they
 * would otherwise render as "Unit 0" and inflate unit counts.
 * Rows are returned sorted by unit number.
 *
 * Callers that need the paper's display name or type must derive them
 * from the RAW rows BEFORE calling this: practical courses are stored as
 * a single unit_number = 0 row, which this drops, so deriving from the
 * deduped rows would lose their name and type (code-only title, 0 units).
 * See derivePaperNameFromRows / derivePaperTypeFromRows — both take raw rows.
 */
export function dedupeSyllabusRowsByUnit(rows: SyllabusTableRow[]): SyllabusTableRow[] {
  const byUnit = new Map<number, SyllabusTableRow>();
  for (const row of rows) {
    if (!Number.isFinite(row.unit_number) || row.unit_number <= 0) continue;
    const prev = byUnit.get(row.unit_number);
    if (!prev || row.paper_name.trim().length > prev.paper_name.trim().length) {
      byUnit.set(row.unit_number, row);
    }
  }
  return [...byUnit.values()].sort((a, b) => a.unit_number - b.unit_number);
}

/**
 * Paper display name from its syllabus rows: the stored paper_name when
 * present, otherwise the first line of the first non-empty unit content.
 * The full name is shown — paper names are never cut off (cards wrap text).
 * When rows carry variant spellings of the same name, the longest (most
 * complete) spelling wins. Shared by the syllabus-table API route and the
 * /syllabus/[department] pages so both name a paper the same way.
 * Pass the RAW rows (before dedupeSyllabusRowsByUnit): practical courses
 * are stored as a single unit_number = 0 row that deduping drops, and
 * deriving from the deduped rows would fall back to the bare paper code.
 */
export function derivePaperNameFromRows(paperCode: string, rows: SyllabusTableRow[]): string {
  const storedPaperName = rows
    .map((row) => row.paper_name.trim())
    .filter((name) => name.length > 0)
    .sort((a, b) => b.length - a.length)[0];
  if (storedPaperName) return storedPaperName;
  const derivedPaperName = rows
    .map((row) => row.syllabus_content.trim())
    .find((content) => content.length > 0);
  if (!derivedPaperName) return paperCode;
  return derivePaperNameFromContent(derivedPaperName, paperCode);
}

/**
 * Paper type from its syllabus rows: the first non-empty stored type.
 * Takes the RAW rows (before dedupeSyllabusRowsByUnit), for the same
 * reason as derivePaperNameFromRows — practical courses are stored as a
 * single unit_number = 0 row that deduping drops, so deriving the type
 * from the deduped rows would return "" for them.
 */
export function derivePaperTypeFromRows(rows: SyllabusTableRow[]): string {
  return rows.map((row) => row.type.trim()).find((t) => t.length > 0) ?? "";
}
