import type { ReconstructedPaper } from "@/lib/reconstructed-papers";
import { normalizePaperCode } from "@/lib/syllabus-table";

/** The archive resolver also supports partial codes and file-only matches.
 * Public study aids require the actual course and year. A split edition
 * (e.g. VAC101T-2023-A) must be linked to this particular scan. */
export function matchesEdition(
  row: Pick<ReconstructedPaper, "paper_code" | "year" | "original_pdf_url">,
  courseCode: string,
  year: number,
  fileId?: string,
): boolean {
  const code = normalizePaperCode(courseCode);
  if (code.length < 5 || !Number.isInteger(year) || row.year !== year) return false;
  const actual = normalizePaperCode(row.paper_code);
  if (actual === code || actual === code + year) return true;
  const linked = row.original_pdf_url?.split(/[?#]/)[0].split("/").pop();
  return !!fileId && linked === fileId && actual.startsWith(code + year);
}

// Keep the original registry intact. Skip suspicious rows rather than
// inventing missing author names or splitting merged citations on guesses.
const INSTRUCTION = /scheme of exam|internal exam|end semester|contact hours?|course (?:outcome|objective)|\d\s*(?:marks?|lectures?)\b|\bmarks?\s*:|to answer \d|questions? (?:out of|from each)|^(?:note|sta|broad type|semester|other readings|suggested readings|credit|curriculum)\b/i;
const JOINED_WORDS = /(?:\bof|\bin|\band|\bthe|[a-z]{3,})[A-Z][a-z]{3,}|\b[a-z][A-Z][a-z]{3,}/;

export function readingList(entries: readonly string[] = []): string[] {
  const seen = new Set<string>();
  const books: string[] = [];
  for (const raw of entries) {
    if (typeof raw !== "string") continue;
    const book = raw.trim()
      .replace(/^(?:\d{1,2}\s*[.)]|[.•–-])\s*/, "")
      .replace(/\s+/g, " ")
      .replace(/([,:])([A-Za-z])/g, "$1 $2")
      .replace(/\s*&\s*/g, " & ")
      .replace(/(\(\d{4}\)\.) \1/g, "$1");
    if (book.length < 16 || book.length > 250 || !/\p{L}/u.test(book)) continue;
    if (INSTRUCTION.test(book) || /[|�]|_{3,}|(?:\b\d+\s+){4}/.test(book)) continue;
    // Repeated title/author separators often indicate merged rows.
    if ((book.match(/:/g)?.length ?? 0) > 2) continue;
    if (JOINED_WORDS.test(book.replace(/LexisNexis/g, "Lexis Nexis"))) continue;
    const key = book.toLowerCase().replace(/[.,\s]+/g, "");
    if (!seen.has(key)) books.push(book);
    seen.add(key);
  }
  return books;
}

export function sourceLink(value?: string): string | undefined {
  if (!value) return;
  try {
    const url = new URL(value);
    if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {
    // A malformed URL need not suppress the source credit.
  }
}

/** Allocate a 10% reading/review reserve. Only use the exam's actual
 * marks and duration, never syllabus credits or the sum of alternatives. */
export function practiceTiming(duration?: number, marks?: number) {
  if (!duration || !marks || !Number.isFinite(duration) || !Number.isFinite(marks) ||
      duration < 10 || marks <= 0) return null;
  const reserve = Math.round(duration / 10);
  return { reserve, minutesPerMark: (duration - reserve) / marks };
}
