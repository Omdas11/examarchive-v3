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
  /** JSON {"objective": string, "readings": string[]} when stored (same on every row). */
  notes?: string;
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
    notes:
      typeof doc.notes === "string" && doc.notes.trim().length > 0
        ? doc.notes.trim()
        : undefined,
    tags,
    status: (doc.status === "pending" || doc.status === "published") ? doc.status : undefined,
  };
}

/** Course objective + suggested readings stored as JSON in the notes column. */
export function parseSyllabusNotes(notes?: string): { objective?: string; readings: string[] } {
  if (!notes) return { readings: [] };
  try {
    const parsed = JSON.parse(notes) as { objective?: unknown; readings?: unknown };
    return {
      objective:
        typeof parsed.objective === "string" && parsed.objective.trim().length > 0
          ? parsed.objective.trim()
          : undefined,
      readings: Array.isArray(parsed.readings)
        ? parsed.readings.filter((r): r is string => typeof r === "string" && r.trim().length > 0)
        : [],
    };
  } catch {
    return { readings: [] };
  }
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
 * FYUG syllabus slots per department: the DSC/DSM/IDC/SEC structure every
 * department follows (Sem 1-3: DSC x2, DSM, IDC, SEC; Sem 4-5: DSC x3,
 * DSM x2; Sem 6-7: DSC x4, DSM; Sem 8: DSC451-454, DSM451) = 40 slots.
 * Syllabus counts site-wide are SLOT counts, not distinct-code counts:
 * variants (COMDSC452AT/BT, IDC A/B, PHYDSC453A-T/B-T, MTMDSC451RT) and
 * duplicate prefixes (BEN/BNG, MAT/MTM, POL/PLS, CHE/CHM) fill one slot.
 * Non-slot codes (MIL, AEC, VAC, project/dissertation 455, internship,
 * junk like COMVAC101T) never count toward the 40, but their pages stay
 * reachable. EES has no 40-slot structure; it is counted as-is (4 papers)
 * and included in site totals.
 */
export const FYUG_SYLLABUS_SLOTS_PER_DEPT = 40;

const FYUG_SYLLABUS_SLOT_KEYS = new Set<string>([
  ...[101, 102, 151, 152, 201, 202, 251, 252, 253, 301, 302, 303,
    351, 352, 353, 354, 401, 402, 403, 404, 451, 452, 453, 454].map((n) => `DSC${n}`),
  ...[101, 151, 201, 251, 252, 301, 302, 351, 401, 451].map((n) => `DSM${n}`),
  ...[101, 151, 201].map((n) => `IDC${n}`),
  ...[101, 151, 201].map((n) => `SEC${n}`),
]);

/** Slot key ("DSC452") for a paper code, or null when it fills no FYUG slot. */
export function syllabusSlotKey(paperCode: string): string | null {
  const m = normalizePaperCode(paperCode).match(/^[A-Z]*?(DSC|DSM|IDC|SEC)(\d{3})/);
  if (!m) return null;
  const key = `${m[1]}${m[2]}`;
  return FYUG_SYLLABUS_SLOT_KEYS.has(key) ? key : null;
}

/** Held FYUG slots among a department's paper codes (max 40). */
export function countSyllabusSlots(codes: Iterable<string>): number {
  const held = new Set<string>();
  for (const code of codes) {
    const key = syllabusSlotKey(code);
    if (key) held.add(key);
  }
  return held.size;
}

/**
 * Site-wide syllabus total from (subject, paper_code) pairs: held slots
 * per subject, except EES whose papers count as-is. Subject values are
 * the stored syllabus_table values (full names, "MTM" for Mathematics).
 */
export function totalSyllabusSlotCount(
  pairs: Iterable<{ subject: string; paper_code: string }>,
): number {
  const bySubject = new Map<string, string[]>();
  for (const { subject, paper_code } of pairs) {
    const key = subject.trim().toUpperCase();
    if (!bySubject.has(key)) bySubject.set(key, []);
    bySubject.get(key)!.push(paper_code);
  }
  let total = 0;
  for (const [subject, codes] of bySubject.entries()) {
    total += subject.includes("ECOLOGY") || subject.includes("VALUE ADDED")
      ? new Set(codes.map(normalizePaperCode)).size
      : countSyllabusSlots(codes);
  }
  return total;
}

/** "40 papers" when full, "30 of 40 papers" when slots are missing. */
export function formatSyllabusPaperCount(held: number, slotBased = true): string {
  if (!slotBased || held >= FYUG_SYLLABUS_SLOTS_PER_DEPT) return `${held} papers`;
  return `${held} of ${FYUG_SYLLABUS_SLOTS_PER_DEPT} papers`;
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
