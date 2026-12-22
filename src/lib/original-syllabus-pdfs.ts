/**
 * Original departmental FYUG syllabus PDFs, recollected 2026-12-22 from
 * Assam University / affiliated-college sources and hosted in R2 under
 * `syllabus-original/<file>`. Served by /api/files/syllabus-original/[slug].
 * `source` labels where the original was found; `note` carries honest
 * coverage caveats (partial/draft) so the page never overclaims.
 */
export interface OriginalSyllabusPdf {
  file: string;
  label: string;
  pages: number;
  source: string;
  note?: string;
}

export const ORIGINAL_SYLLABUS_PDFS: Record<string, OriginalSyllabusPdf[]> = {
  assamese: [{ file: "assamese.pdf", label: "Original PDF · Sem I–VIII", pages: 47, source: "Haflong Government College" }],
  bengali: [{ file: "bengali.pdf", label: "Original PDF · Sem I–VIII", pages: 46, source: "Assam University" }],
  botany: [{ file: "botany.pdf", label: "Original PDF · Sem I–VIII", pages: 75, source: "Haflong Government College", note: "Draft approved by BUGS 30 July 2024; final approved version not found yet." }],
  chemistry: [{ file: "chemistry.pdf", label: "Original PDF · Sem I–VIII", pages: 80, source: "Haflong Government College", note: "DSM-451 detailed section not in this PDF." }],
  commerce: [{ file: "commerce.pdf", label: "Original PDF · B.Com FYUG", pages: 32, source: "Haflong Government College", note: "Structure for Sem I–VIII; detailed units for Sem I–II only in the official PDF found." }],
  economics: [{ file: "economics.pdf", label: "Original PDF · Sem I–VIII", pages: 74, source: "Srikishan Sarda College (Assam University syllabus, approved 27 Sep 2024)" }],
  english: [
    { file: "english-sem1-2.pdf", label: "Original PDF · Sem I–II", pages: 22, source: "Assam University" },
    { file: "english-sem3-6.pdf", label: "Original PDF · Sem III–VI", pages: 39, source: "Assam University" },
    { file: "english-sem7-8.pdf", label: "Original PDF · Sem VII–VIII", pages: 25, source: "Assam University" },
    { file: "english-sem7-8-revised-2026.pdf", label: "Revised Sem VII–VIII notice · 28 Oct 2026", pages: 6, source: "Assam University", note: "Revised structure and ENGDSC404/453 content; use over the Sem VII–VIII file for those papers." },
  ],
  history: [{ file: "history.pdf", label: "Original PDF · Sem I–VIII", pages: 78, source: "Assam University" }],
  mathematics: [{ file: "mathematics.pdf", label: "Original PDF · Sem I–VIII", pages: 97, source: "Haflong Government College" }],
  philosophy: [{ file: "philosophy.pdf", label: "Original PDF · Sem I–VIII", pages: 71, source: "Haflong Government College" }],
  physics: [{ file: "physics.pdf", label: "Original PDF · Sem I–VIII (revised)", pages: 80, source: "Assam University" }],
  "political-science": [{ file: "political-science.pdf", label: "Original PDF · Sem I–VIII", pages: 123, source: "Nabinchandra College (Assam University syllabus)" }],
  zoology: [{ file: "zoology.pdf", label: "Original PDF · Sem I–VIII", pages: 53, source: "Haflong Government College" }],
  ees: [{ file: "ees.pdf", label: "Original PDF · Sem I–VIII (2025)", pages: 76, source: "Assam University" }],
};
