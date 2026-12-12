import { NextResponse, type NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { InputFile } from "node-appwrite/file";
import { adminDatabases, adminStorage, COLLECTION, DATABASE_ID, Query, ID, SYLLABUS_BUCKET_ID } from "@/lib/appwrite";
import { verifyTurnstileDownloadToken } from "@/lib/turnstile";
import { getServerUser } from "@/lib/auth";
import {
  buildPaperMarkdown,
  dedupeSyllabusRowsByUnit,
  derivePaperNameFromRows,
  derivePaperTypeFromRows,
  extractSubjectCode,
  countSyllabusSlots,
  normalizePaperCode,
  syllabusSlotKey,
  type SyllabusTablePaperSummary,
  type SyllabusTableRow,
} from "@/lib/syllabus-table";
import { generatePDF, markdownToHTML } from "@/lib/pdf-generator";
import { findByPaperCode } from "@/data/syllabus-registry";
import { recordSyllabusDownload } from "@/lib/counts";
import { syllabusDeptSlugForPaperCode } from "@/lib/syllabus-departments";
// Cached reads: a guest/bot hit used to scan the whole Syllabus_Table
// (2,585 rows) plus all approved papers (636) — ~3,221 reads per hit.
// The cached helpers serve the same data with zero fresh reads.
import { getAllSyllabusRows } from "@/lib/syllabus-cache";
import { getAllApprovedPapers } from "@/lib/papers-cache";
import { SYLLABUS_DISABLED } from "@/lib/site-flags";

// Temporary — the syllabus is disabled while all 517 papers are being
// verified. Re-enable by setting SYLLABUS_DISABLED = false in
// src/lib/site-flags.ts.
const SYLLABUS_UNAVAILABLE = {
  error: "Syllabus is temporarily unavailable while content is being verified. Please check back later.",
};

const MAX_PAGES_SINGLE_PAPER = 20;
const MAX_PAGES_DEPARTMENTAL = 40;
const SYLLABUS_PDF_DAILY_LIMIT = 5;

function isAdminPlus(role: string): boolean {
  return role === "moderator" || role === "founder";
}

function safeFilenameToken(input: string, fallback: string): string {
  // Sanitize user-controlled tokens before using them in Content-Disposition.
  // Allow only uppercase A-Z, digits, underscore, and hyphen to prevent header
  // injection and keep browser filename handling deterministic.
  const token = input
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
  return token || fallback;
}

async function getDailyPdfCount(userId: string, todayStr: string): Promise<number> {
  const db = adminDatabases();
  try {
    const res = await db.listDocuments(DATABASE_ID, COLLECTION.pdf_usage, [
      Query.equal("user_id", userId),
      Query.equal("date", todayStr),
    ]);
    return res.total;
  } catch {
    return 0;
  }
}

async function recordPdfGeneration(userId: string, todayStr: string): Promise<void> {
  const db = adminDatabases();
  try {
    await db.createDocument(DATABASE_ID, COLLECTION.pdf_usage, ID.unique(), {
      user_id: userId,
      date: todayStr,
    });
  } catch (error) {
    console.error("[syllabus-table] Failed to record PDF usage:", error);
  }
}

export async function GET(request: NextRequest) {
  // Temporary: syllabus disabled while all 517 papers are being verified.
  // Checked before any auth or DB work so a hit costs zero reads.
  if (SYLLABUS_DISABLED) {
    return NextResponse.json(SYLLABUS_UNAVAILABLE, { status: 503 });
  }
  const { searchParams } = new URL(request.url);
  const paperCode = (searchParams.get("paperCode") || "").trim();
  const subjectCode = (searchParams.get("subjectCode") || "").trim().toUpperCase();
  const subjectName = (searchParams.get("subjectName") || "").trim();
  const mode = (searchParams.get("mode") || "").trim().toLowerCase();
  const university = (searchParams.get("university") || "").trim();
  const course = (searchParams.get("course") || "").trim();
  const stream = (searchParams.get("stream") || "").trim();
  const type = (searchParams.get("type") || "").trim();

  try {
    const user = await getServerUser();
    // Login-only (2026-11-17): the table was open to anyone, so any bot
    // could burn ~3,221 reads per hit. Check the session BEFORE any DB
    // work — a guest costs 0 reads. Both JSON and PDF modes need a login.
    if (!user) {
      return NextResponse.json(
        { error: "Please log in to view or download the syllabus table." },
        { status: 401 },
      );
    }
    const isPdfMode = mode === "pdf";
    // PDF downloads need a Turnstile token (`ctoken`, issued after passing
    // the Turnstile check) — for EVERYONE, logged-in or not. A bare session
    // is not enough, so a bot with an account cannot bulk-download generated
    // PDFs and burn the Appwrite read budget. The download buttons always
    // supply a `ctoken`. The token is bound to the paper code
    // (single-paper PDF) or `dept-<code>` (departmental PDF).
    if (isPdfMode) {
      const ctoken = (searchParams.get("ctoken") || "").trim();
      const normalizedCode = normalizePaperCode(paperCode);
      const deptScope = subjectCode ? `dept-${subjectCode}` : "";
      const hasValidTurnstile =
        (normalizedCode &&
          verifyTurnstileDownloadToken({ fileId: normalizedCode, token: ctoken })) ||
        (deptScope &&
          verifyTurnstileDownloadToken({ fileId: deptScope, token: ctoken }));
      if (!hasValidTurnstile) {
        return NextResponse.json(
          { error: "Complete the human check to download this PDF." },
          { status: 401 },
        );
      }
    }
    const todayStr = new Date().toISOString().slice(0, 10);
    let usedBefore = 0;
    if (isPdfMode && !isAdminPlus(user.role)) {
      usedBefore = await getDailyPdfCount(user.id, todayStr);
      if (usedBefore >= SYLLABUS_PDF_DAILY_LIMIT) {
        return NextResponse.json(
          {
            error: "Daily syllabus PDF limit reached. Please try again tomorrow.",
            code: "PDF_DAILY_LIMIT_REACHED",
            limit: SYLLABUS_PDF_DAILY_LIMIT,
            remaining: 0,
          },
          { status: 429 },
        );
      }
    }

    const normalizedPaperCode = normalizePaperCode(paperCode);
    // Cached rows (7d) instead of a full-table scan: the same filters the
    // old listDocuments queries applied, done in memory. A hit costs zero
    // fresh reads for the table data (only the 1 auth read above).
    // The old code upper-cased paper_code after mapping; keep that here.
    const rows: SyllabusTableRow[] = (await getAllSyllabusRows())
      .map((row) => ({ ...row, paper_code: row.paper_code.toUpperCase() }))
      .filter((row) => {
        if (university && row.university !== university) return false;
        if (course && row.course !== course) return false;
        if (stream && row.stream !== stream) return false;
        if (type && row.type !== type) return false;
        return true;
      });

    if (normalizedPaperCode) {
      // The cached set holds every published row, so matching by canonical
      // code here also covers the rows the old subject-scoped fetch missed
      // (subject field disagreeing with the code prefix) — no retry needed.
      const rawPaperRows = rows.filter(
        (row) => normalizePaperCode(row.paper_code) === normalizedPaperCode,
      );
      if (rawPaperRows.length === 0) {
        return NextResponse.json({ error: "No syllabus rows found for this paper." }, { status: 404 });
      }
      // Name, type and header metadata come from the RAW rows, before
      // deduping: practical courses are stored as a single unit_number = 0
      // row, which dedupeSyllabusRowsByUnit drops, so deriving from the
      // deduped rows would 404 a unit-0-only practical (empty) and fall
      // back to a code-only name with no type. Units/lectures still come
      // from the deduped rows (unit-0 must not count).
      const paperRows = dedupeSyllabusRowsByUnit(rawPaperRows).sort(
        (a, b) => a.unit_number - b.unit_number,
      );

      const paperName = derivePaperNameFromRows(normalizedPaperCode, rawPaperRows);
      const paperType = derivePaperTypeFromRows(rawPaperRows);
      const firstRaw = rawPaperRows[0];
      const markdown = buildPaperMarkdown({
        paperCode: normalizedPaperCode,
        paperName,
        rows: paperRows,
        university: firstRaw?.university,
        course: firstRaw?.course,
        stream: firstRaw?.stream,
        type: paperType,
      });

      if (mode === "pdf") {
        const downloadToken = safeFilenameToken(normalizedPaperCode, "SYLLABUS");
        const pdfHeaders = {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${downloadToken}_syllabus.pdf"`,
        };
        // Count the download (syllabus totals + the user's own history).
        // The Turnstile gate above already kept bots out, so this is a
        // real download. Awaited but never fails the download.
        const deptSlug = syllabusDeptSlugForPaperCode(normalizedPaperCode);
        const countDownload = () =>
          recordSyllabusDownload(normalizedPaperCode, {
            userId: user.id,
            title: `${normalizedPaperCode} — ${paperName}`,
            href: deptSlug
              ? `/syllabus/paper/${deptSlug}/${normalizedPaperCode}`
              : `/syllabus`,
          });

        // ── Bucket cache: serve a previously generated PDF when the syllabus
        // content hasn't changed, instead of hitting Gotenberg every time. ──
        const contentHash = createHash("sha256").update(markdown).digest("hex").slice(0, 16);
        const cacheFileId = `syllabus-pdf-${downloadToken.toLowerCase()}-${contentHash}`;
        let cachedBuffer: Buffer | null = null;
        try {
          const cached = await adminStorage().getFileDownload(SYLLABUS_BUCKET_ID, cacheFileId);
          cachedBuffer = Buffer.from(cached);
        } catch {
          // Cache miss — generate below.
        }
        if (cachedBuffer) {
          await countDownload();
          return new NextResponse(cachedBuffer as unknown as BodyInit, {
            status: 200,
            headers: { ...pdfHeaders, "Content-Length": cachedBuffer.length.toString() },
          });
        }

        const html = markdownToHTML(markdown);
        const { buffer } = await generatePDF({
          html,
          maxPages: MAX_PAGES_SINGLE_PAPER,
          title: `${normalizedPaperCode} Syllabus`,
          meta: { topic: `${normalizedPaperCode} Syllabus` },
        });
        if (!isAdminPlus(user.role)) {
          await recordPdfGeneration(user.id, todayStr);
        }

        // Store the fresh PDF for future downloads (best-effort; the download
        // itself must succeed even if caching fails).
        try {
          await adminStorage().createFile(
            SYLLABUS_BUCKET_ID,
            cacheFileId,
            InputFile.fromBuffer(Buffer.from(buffer), `${downloadToken}_syllabus.pdf`),
          );
        } catch {
          // Cache write failure is non-fatal.
        }

        await countDownload();
        return new NextResponse(buffer as unknown as BodyInit, {
          status: 200,
          headers: {
            ...pdfHeaders,
            "Content-Length": buffer.length.toString(),
          },
        });
      }

      return NextResponse.json({
        paper: {
          paperCode: normalizedPaperCode,
          paperName,
          subjectCode: extractSubjectCode(paperCode),
          university: firstRaw?.university ?? "",
          course: firstRaw?.course ?? "",
          stream: firstRaw?.stream ?? "",
          type: paperType,
          units: paperRows,
          markdown,
        },
      });
    }

    if ((subjectCode || subjectName) && mode === "pdf") {
      const groupedByPaper = new Map<string, SyllabusTableRow[]>();
      for (const row of rows) {
        const rowSubject = row.subject.trim().toLowerCase();
        if (subjectName) {
          if (!rowSubject || rowSubject !== subjectName.toLowerCase()) continue;
        } else if (subjectCode && !row.paper_code.startsWith(subjectCode)) {
          continue;
        }
        // Canonical key: variant spellings of one paper merge into a single
        // section instead of appearing twice in the departmental PDF.
        const key = normalizePaperCode(row.paper_code);
        if (!key) continue;
        if (!groupedByPaper.has(key)) groupedByPaper.set(key, []);
        groupedByPaper.get(key)!.push(row);
      }
      if (groupedByPaper.size === 0) {
        return NextResponse.json({ error: "No syllabus rows found for this subject." }, { status: 404 });
      }
      const orderedCodes = Array.from(groupedByPaper.keys()).sort((a, b) => a.localeCompare(b));
      const mergedSections: string[] = [];
      for (const code of orderedCodes) {
        // Name/type from the RAW rows, before deduping (see the
        // single-paper branch above): a unit-0-only practical would
        // otherwise get a code-only section title and no type in the
        // departmental PDF.
        const rawPaperRows = groupedByPaper.get(code) ?? [];
        const paperRows = dedupeSyllabusRowsByUnit(rawPaperRows);
        const paperName = derivePaperNameFromRows(code, rawPaperRows);
        const firstRaw = rawPaperRows[0];
        const md = buildPaperMarkdown({
          paperCode: code,
          paperName,
          rows: paperRows,
          university: firstRaw?.university,
          course: firstRaw?.course,
          stream: firstRaw?.stream,
          type: derivePaperTypeFromRows(rawPaperRows),
        });
        mergedSections.push(md);
      }
      const heading = subjectName || subjectCode;
      const mergedMarkdown = [
        `# ${heading} Departmental Syllabus`,
        "",
        `Compiled from ${orderedCodes.length} paper syllabi.`,
        "",
        mergedSections.join("\n\n---\n\n"),
      ].join("\n");
      const html = markdownToHTML(mergedMarkdown);
      const { buffer } = await generatePDF({
        html,
        maxPages: MAX_PAGES_DEPARTMENTAL,
        title: `${heading} Departmental Syllabus`,
        meta: { topic: `${heading} Departmental Syllabus` },
      });
      if (!isAdminPlus(user.role)) {
        await recordPdfGeneration(user.id, todayStr);
      }
      const downloadToken = safeFilenameToken(heading, "DEPARTMENT");
      return new NextResponse(buffer as unknown as BodyInit, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${downloadToken}_departmental_syllabus.pdf"`,
          "Content-Length": buffer.length.toString(),
        },
      });
    }

    const grouped = new Map<string, SyllabusTableRow[]>();
    for (const row of rows) {
      if (!row.paper_code) continue;
      // Canonical key: variant spellings of one paper merge into one entry.
      const key = normalizePaperCode(row.paper_code);
      if (!key) continue;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(row);
    }

    // Build question-paper year map from the cached approved papers (24h)
    // instead of scanning the papers collection. Sorted by id so the first
    // paper kept per year matches the old $id-ordered scan.
    const questionYearsByCode = [...(await getAllApprovedPapers())]
      .sort((a, b) => a.id.localeCompare(b.id))
      .reduce<Map<string, Map<string, { paperId: string; year: number; examType?: string }>>>((acc, paper) => {
        // Canonical key: the papers collection stores hyphenated codes
        // ("COMGE-601T") that must match the normalised syllabus code.
        const code = normalizePaperCode(String(paper.course_code ?? ""));
        const yearRaw = Number(paper.year ?? 0);
        if (!code || !Number.isInteger(yearRaw) || yearRaw < 1900 || yearRaw > 2100) return acc;
        const paperId = String(paper.id ?? "");
        const examType = String(paper.exam_type ?? "").trim();
        const byYear = acc.get(code) ?? new Map<string, { paperId: string; year: number; examType?: string }>();
        const yearKey = `${yearRaw}:${examType.toLowerCase()}`;
        if (!byYear.has(yearKey) && paperId) {
          byYear.set(yearKey, { paperId, year: yearRaw, examType: examType || undefined });
        }
        acc.set(code, byYear);
        return acc;
      }, new Map());

    const papers: SyllabusTablePaperSummary[] = Array.from(grouped.entries())
      .map(([code, rawPaperRows]) => {
        // One row per unit: variant spellings of one paper must not
        // double-count lectures or units in the summary.
        const paperRows = dedupeSyllabusRowsByUnit(rawPaperRows);
        // Name, type, subject and header metadata come from the RAW rows,
        // before deduping: practical courses are stored as a single
        // unit_number = 0 row, which dedupeSyllabusRowsByUnit drops, so
        // deriving from the deduped rows would leave a unit-0-only
        // practical with a code-only name and no type. Units and lectures
        // still come from the deduped rows (unit-0 must not count).
        const derivedSubjectCode = extractSubjectCode(code);
        const storedSubject = rawPaperRows.find((r) => r.subject)?.subject ?? "";
        const firstRaw = rawPaperRows[0];
        // The registry matches exact spellings, so try the canonical code
        // first, then each raw variant stored in the table.
        const rawCodes = [...new Set(rawPaperRows.map((r) => r.paper_code.trim().toUpperCase()))];
        const registry =
          findByPaperCode(code) ?? rawCodes.map((c) => findByPaperCode(c)).find(Boolean);
        const questionPapers = Array.from(questionYearsByCode.get(code)?.values() ?? []).sort((a, b) =>
          a.year === b.year
            ? (a.examType ?? "").localeCompare(b.examType ?? "")
            : a.year - b.year,
        );
        return {
          paperCode: code,
          paperName: derivePaperNameFromRows(code, rawPaperRows),
          subject: storedSubject,
          subjectCode: derivedSubjectCode,
          credits: registry?.credits,
          university: firstRaw?.university ?? "",
          course: firstRaw?.course ?? "",
          stream: firstRaw?.stream ?? "",
          type: derivePaperTypeFromRows(rawPaperRows),
          units: new Set(paperRows.map((row) => row.unit_number)).size,
          lectures: paperRows.reduce(
            (sum, row) => sum + (typeof row.lectures === "number" ? row.lectures : 0),
            0,
          ),
          questionPapers,
        };
      })
      .sort((a, b) => a.paperCode.localeCompare(b.paperCode));

    // Keep subject groups keyed by subjectCode to ensure Dept PDF prefix filter stays correct.
    // Slot-based subject counts (40 FYUG slots/dept; EES as-is), units
    // once per held slot — same rules as the syllabus pages.
    const subjectGroups = new Map<string, { subjectName: string; codes: string[]; slotUnits: Map<string, number> }>();
    for (const paper of papers) {
      const key = paper.subjectCode;
      const group = subjectGroups.get(key) ?? {
        subjectName: paper.subject || paper.subjectCode,
        codes: [],
        slotUnits: new Map<string, number>(),
      };
      group.codes.push(paper.paperCode);
      const unitKey = key === "EES" ? paper.paperCode : syllabusSlotKey(paper.paperCode);
      if (unitKey) group.slotUnits.set(unitKey, Math.max(group.slotUnits.get(unitKey) ?? 0, paper.units));
      subjectGroups.set(key, group);
    }
    const subjectStats = Array.from(subjectGroups.entries())
      .map(([subjectCode, group]) => ({
        subjectCode,
        subjectName: group.subjectName,
        papers: subjectCode === "EES" ? new Set(group.codes).size : countSyllabusSlots(group.codes),
        units: [...group.slotUnits.values()].reduce((sum, u) => sum + u, 0),
      }))
      .sort((a, b) => a.subjectName.localeCompare(b.subjectName));

    return NextResponse.json({ papers, subjects: subjectStats });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
