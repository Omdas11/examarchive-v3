import { getD1 } from "@/lib/d1";

/** One reconstructed question paper (admin-only). Built from the verified
 *  questions database: clean markdown rebuilt from the question rows, so
 *  the paper reads like the original without needing the scanned PDF.
 *  Seeded from the 373 clean papers (migration 0018). */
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
  file_url: string | null;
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
    original_pdf_url: row.file_url,
  };
}

/** All reconstructed papers, with the original PDF link joined from the
 *  papers table (course_code = paper code without the -YYYY suffix, same
 *  year). Papers with no matching original PDF get original_pdf_url null. */
export async function getAllReconstructedPapers(): Promise<ReconstructedPaper[]> {
  const db = await getD1();
  const res = await db
    .prepare(
      `SELECT r.paper_code, r.title, r.subject, r.year, r.semester,
              r.paper_type, r.programme, r.full_marks, r.pass_marks, r.time,
              r.question_count, r.md_content, p.file_url
       FROM reconstructed_papers r
       LEFT JOIN papers p
         ON p.course_code = SUBSTR(r.paper_code, 1, LENGTH(r.paper_code) - 5)
        AND p.year = r.year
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
              r.question_count, r.md_content, p.file_url
       FROM reconstructed_papers r
       LEFT JOIN papers p
         ON p.course_code = SUBSTR(r.paper_code, 1, LENGTH(r.paper_code) - 5)
        AND p.year = r.year
       WHERE r.paper_code = ? LIMIT 1`,
    )
    .bind(code.toUpperCase())
    .first<ReconstructedRow>();
  return row ? toReconstructedPaper(row) : null;
}
