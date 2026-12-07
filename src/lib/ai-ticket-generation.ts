/**
 * AI Notes — Ticket-era generation pipeline (Agent 3, 2026-12-05).
 *
 * Shared server logic for POST /api/ai/generate and POST /api/ai/remake:
 * syllabus + past-year-question grounding, the 30-minute cooldown, the
 * ticket deduction order + refund path, the existing provider chain +
 * HF Gotenberg PDF step, R2 storage, and the (Resend-guarded) email hook.
 *
 * Settled prices (2026-12-05):
 * - 1 notes PDF (whole paper) = 5 Tickets; with past-year questions = 8.
 * - 1 solved question paper = 5 Tickets.
 * - Remakes: first 2 free, 3rd+ = 2 Tickets each.
 * - 30-minute cooldown between NEW generations per user (remakes exempt).
 * - Only 'approved' users (and the founder) can generate.
 *
 * QUESTIONS SOURCE (verified 2026-12-05 against remote D1):
 * - D1 `paper_questions` exists but has 0 rows — NOT populated.
 * - D1 `questions_table` exists but has 0 rows — NOT populated.
 * - D1 `reconstructed_papers` has 373 rows: the verified MD transcript
 *   of each clean paper (frontmatter + full question text). That is the
 *   source wired here — a capped slice of the transcript itself is
 *   passed to the model as grounding. NOTE: 0 of the 373 MDs contain a
 *   `## Question index` table, so `parseIndexTable` returns nothing on
 *   this data; and `parseTranscriptToRows` returns 0 rows too, because
 *   the reconstructed transcript writes sub-parts as `1(a). ...` while
 *   its NUMBERED_LINE regex only matches `1. (a) ...`. Grounding on the
 *   transcript text sidesteps both parser gaps. The FYUG questions DB
 *   JSON/SQLite under ~/workspace/kaggle-ocr-exp/all-papers-run/
 *   fyug-questions-db/ is the offline origin of the same data, not read
 *   at request time.
 *
 * DEDUCTION ORDER (never deduct without a generation record, never
 * generate without deducting):
 *   1. Balance pre-check (402 when short).
 *   2. recordTicketTx(-cost, reason, ref=generationId) — deduct FIRST.
 *   3. INSERT the ai_generations row (status 'pending'). If this fails,
 *      refund immediately (recordTicketTx +cost, reason 'refund').
 *   4. Post-deduct balance re-check: recordTicketTx does not guard the
 *      balance, so two concurrent spends could overdraw. If the balance
 *      went negative, refund + mark the generation failed + 402.
 *   5. Run the AI chain + PDF render + R2 store; on ANY failure, refund
 *      the tickets (reason 'refund', ref=generationId) and mark the
 *      generation 'failed'. A failed generation costs the user nothing.
 *
 * R2: bucket `PAPERS` (examarchive-papers), key
 * `ai-notes/<userId>/<generationId>.pdf`. Re-download is
 * GET /api/ai/download/[id] (owner or founder only).
 *
 * EMAIL (blocked on RESEND_API_KEY, which is NOT set on the Worker):
 * sendGenerationReadyEmail reads the key from the Worker env via
 * getCloudflareContext (process.env does NOT see Worker secrets under
 * OpenNext). When the key is absent it is a silent no-op — the download
 * and R2 paths never wait on email. Once the key is set, the hook sends
 * the ready-mail with the re-download link. It never throws.
 */
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { parseFrontmatter } from "@/lib/md-question-index";
import {
  MAX_COMPLETION_TOKENS,
  aiNotesModelLabel,
  generateAiNotesText,
  getAiNotesEnv,
  resolveAiNotesModelId,
  type AiNotesEnv,
} from "@/lib/ai-notes";
import { AiNotesPdfError, buildSafePdfFileName, renderAiNotesPdf } from "@/lib/ai-notes-pdf";
import { getPapersBucket } from "@/lib/d1";
import { recordTicketTx } from "@/lib/tickets";

// ── Settled prices / limits ──────────────────────────────────────────────

export const NOTES_TICKETS = 5;
export const QUESTIONS_EXTRA_TICKETS = 3;
export const SOLVED_TICKETS = 5;
export const REMAKE_TICKETS = 2;
/** First N remakes of a generation are free. */
export const FREE_REMAKE_COUNT = 2;
/** Cooldown between NEW generations per user (remakes exempt). */
export const NEW_GENERATION_COOLDOWN_MS = 30 * 60 * 1000;
/**
 * A 'pending' ai_generations row older than this is dead, not running:
 * a healthy run finishes in ~2-4 min and the route's maxDuration is
 * 5 min, so anything still 'pending' after 10 min was killed mid-flight
 * (e.g. the Worker hitting maxDuration) and must not hold the cooldown.
 */
export const STALE_PENDING_GENERATION_MS = 10 * 60 * 1000;
/**
 * Global deadline for the whole text-generation phase (all completeness
 * attempts, all provider models). Leaves ~90s headroom for the PDF
 * render (45s max, already bounded in ai-notes-pdf.ts) + R2 upload +
 * response, keeping the total under the route's maxDuration of 300s.
 * Without this, one call can take 3 x 120s = 360s across the Gemini
 * chain — past maxDuration — and the Worker is killed mid-chain,
 * leaving the ai_generations row 'pending' forever.
 */
export const GENERATION_DEADLINE_MS = 210_000;

/** Grounding text is capped so prompts stay inside provider limits. */
const MAX_SYLLABUS_CHARS = 10_000;
const MAX_QUESTIONS_CHARS_NOTES = 12_000;
const MAX_QUESTIONS_CHARS_SOLVED = 14_000;
const MAX_PAST_PAPERS_NOTES = 3;
const MAX_PAST_PAPERS_SOLVED = 1;

export type AiGenerationKind = "notes" | "solved";

export interface AiGenerationRow {
  id: string;
  user_id: string;
  kind: string;
  paper_code: string;
  prompt: string | null;
  include_questions: number;
  tickets_spent: number;
  remake_of: string | null;
  remake_count: number;
  r2_key: string | null;
  status: string;
  /** Model the user picked (resolved id), recorded at insert time. */
  requested_model: string | null;
  /** Model that ACTUALLY generated the PDF — set when marked done.
   * May differ from requested_model when the picked model failed and
   * the chain fell back to another provider. */
  model: string | null;
  created_at: number;
}

export function aiNotesR2Key(userId: string, generationId: string): string {
  return `ai-notes/${userId}/${generationId}.pdf`;
}

export function aiNotesDownloadPath(generationId: string): string {
  return `/api/ai/download/${generationId}`;
}

function normalizeCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Does a reconstructed_papers paper_code (e.g. COMDSM-351T-2026) belong
 * to the base syllabus code (e.g. COMDSM351T)? The stored code is the
 * base code plus a 4-digit year suffix, with hyphens in varying places. */
function reconstructedCodeMatchesBase(
  storedCode: string,
  baseNormalized: string,
): boolean {
  const normalized = normalizeCode(storedCode);
  if (!normalized.startsWith(baseNormalized)) return false;
  return /^\d{4}$/.test(normalized.slice(baseNormalized.length));
}

// ── Grounding: syllabus ──────────────────────────────────────────────────

export interface SyllabusGrounding {
  paperCode: string;
  paperName: string;
  subject: string;
  /** "Unit 1 — Title\n<topics>\n\nUnit 2 — ..." (capped). */
  unitsText: string;
  unitCount: number;
  /** First line of each unit's syllabus_content (the unit title), in
   * unit order. Used by the completeness check — the model output must
   * cover every one of these. */
  unitHeadings: string[];
}

/**
 * The unit title is the first non-empty line of a unit's syllabus
 * content (the stored content is "title + topics" concatenated).
 * Capped at ~80 chars so it stays usable as a label in prompts/logs.
 */
export function extractUnitHeading(content: string): string {
  const firstLine =
    (content ?? "")
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? "";
  if (firstLine.length <= 80) return firstLine;
  const cut = firstLine.slice(0, 80);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim();
}

/**
 * The published syllabus rows for one paper code, from D1 syllabus_table.
 * Returns null when the code has no published syllabus rows (unknown code).
 */
export async function getSyllabusGrounding(
  db: D1Database,
  paperCode: string,
): Promise<SyllabusGrounding | null> {
  const { results } = await db
    .prepare(
      "SELECT paper_name, subject, unit_number, syllabus_content " +
        "FROM syllabus_table WHERE paper_code = ? AND status = 'published' " +
        "ORDER BY unit_number ASC",
    )
    .bind(paperCode.toUpperCase())
    .all<{
      paper_name: string;
      subject: string;
      unit_number: number;
      syllabus_content: string;
    }>();
  const rows = results ?? [];
  if (rows.length === 0) return null;
  const unitsText = rows
    .map(
      (row) =>
        `Unit ${row.unit_number}: ${(row.syllabus_content ?? "").trim()}`,
    )
    .join("\n\n")
    .slice(0, MAX_SYLLABUS_CHARS);
  return {
    paperCode: paperCode.toUpperCase(),
    paperName: rows[0]?.paper_name ?? paperCode.toUpperCase(),
    subject: rows[0]?.subject ?? "",
    unitsText,
    unitCount: rows.length,
    unitHeadings: rows.map((row) =>
      extractUnitHeading(row.syllabus_content ?? ""),
    ),
  };
}

// ── Grounding: past-year questions (reconstructed_papers) ───────────────

export interface PastYearQuestions {
  /** Most recent reconstructed papers for this code, newest first. */
  papers: Array<{ paperCode: string; year: number; questionCount: number }>;
  /** Capped slices of the verified transcripts (frontmatter stripped). */
  questionsText: string;
  totalQuestions: number;
}

/**
 * Past-year questions for a base paper code, from the verified MD
 * transcripts in D1 `reconstructed_papers` (373 papers). The light list
 * query runs first; md_content is fetched only for the matching (most
 * recent) papers, so a request never pulls all 373 MD blobs. The
 * transcript slice (frontmatter stripped, capped) is the grounding —
 * see the header note for why the index-table / transcript parsers are
 * not used on this data. Returns empty questionsText when no past-year
 * paper exists for the code.
 */
export async function getPastYearQuestions(
  db: D1Database,
  paperCode: string,
  opts: { maxPapers: number; maxChars: number },
): Promise<PastYearQuestions> {
  const baseNormalized = normalizeCode(paperCode);
  const { results } = await db
    .prepare(
      "SELECT paper_code, year, question_count FROM reconstructed_papers " +
        "ORDER BY year DESC",
    )
    .all<{ paper_code: string; year: number; question_count: number }>();
  const matches = (results ?? [])
    .filter((row) => reconstructedCodeMatchesBase(row.paper_code, baseNormalized))
    .slice(0, opts.maxPapers);
  if (matches.length === 0) {
    return { papers: [], questionsText: "", totalQuestions: 0 };
  }

  const sections: string[] = [];
  let totalQuestions = 0;
  let usedChars = 0;
  for (const match of matches) {
    const remaining = opts.maxChars - usedChars;
    if (remaining <= 0) break;
    const row = await db
      .prepare(
        "SELECT md_content FROM reconstructed_papers WHERE paper_code = ? LIMIT 1",
      )
      .bind(match.paper_code)
      .first<{ md_content: string }>();
    const md = row?.md_content ?? "";
    if (!md) continue;
    const transcript = parseFrontmatter(md).rest.trim();
    if (!transcript) continue;
    const slice = transcript.slice(0, remaining);
    sections.push(
      `### ${match.paper_code} (${match.year}, ${Number(match.question_count)} questions)\n` +
        slice,
    );
    usedChars += slice.length;
    totalQuestions += Number(match.question_count);
  }
  return {
    papers: matches.map((m) => ({
      paperCode: m.paper_code,
      year: Number(m.year),
      questionCount: Number(m.question_count),
    })),
    questionsText: sections.join("\n\n"),
    totalQuestions,
  };
}

export async function getPastYearQuestionsForNotes(
  db: D1Database,
  paperCode: string,
): Promise<PastYearQuestions> {
  return getPastYearQuestions(db, paperCode, {
    maxPapers: MAX_PAST_PAPERS_NOTES,
    maxChars: MAX_QUESTIONS_CHARS_NOTES,
  });
}

export async function getPastYearQuestionsForSolved(
  db: D1Database,
  paperCode: string,
): Promise<PastYearQuestions> {
  return getPastYearQuestions(db, paperCode, {
    maxPapers: MAX_PAST_PAPERS_SOLVED,
    maxChars: MAX_QUESTIONS_CHARS_SOLVED,
  });
}

// ── Cooldown ─────────────────────────────────────────────────────────────

/**
 * Milliseconds remaining on the 30-minute cooldown for NEW generations,
 * or 0 when the user may generate. Checks the user's latest
 * ai_generations row with kind in ('notes','solved') and remake_of IS
 * NULL — a remake never counts as a new generation. Returns 0 when the
 * table has no rows for the user (or does not exist yet — the caller
 * surfaces that separately).
 *
 * Status matters: a 'failed' row never starts a cooldown, and a
 * 'pending' row older than STALE_PENDING_GENERATION_MS is dead (the
 * Worker was killed mid-generation) and also frees the user. Only a
 * 'done' row, or a fresh 'pending' row that may still be running,
 * holds the cooldown — the fresh-pending case stops a second
 * concurrent generation from starting.
 */
export async function getCooldownRemainingMs(
  db: D1Database,
  userId: string,
  nowMs = Date.now(),
): Promise<number> {
  try {
    const row = await db
      .prepare(
        "SELECT created_at, status FROM ai_generations WHERE user_id = ? " +
          "AND remake_of IS NULL AND kind IN ('notes', 'solved') " +
          "ORDER BY created_at DESC LIMIT 1",
      )
      .bind(userId)
      .first<{ created_at: number; status: string }>();
    if (!row) return 0;
    const elapsed = nowMs - Number(row.created_at);
    if (row.status === "failed") return 0;
    if (
      row.status === "pending" &&
      elapsed > STALE_PENDING_GENERATION_MS
    ) {
      return 0;
    }
    return Math.max(0, NEW_GENERATION_COOLDOWN_MS - elapsed);
  } catch {
    return 0;
  }
}

// ── ai_generations rows ──────────────────────────────────────────────────

export interface InsertGenerationArgs {
  id: string;
  userId: string;
  kind: AiGenerationKind;
  paperCode: string;
  prompt: string | null;
  includeQuestions: boolean;
  ticketsSpent: number;
  remakeOf: string | null;
  /** Resolved model id the user picked (DEFAULT_AI_NOTES_MODEL_ID when
   * they picked nothing / an unavailable model). */
  requestedModel?: string | null;
}

export async function insertGenerationRow(
  db: D1Database,
  args: InsertGenerationArgs,
): Promise<void> {
  await db
    .prepare(
      "INSERT INTO ai_generations (id, user_id, kind, paper_code, prompt, " +
        "include_questions, tickets_spent, remake_of, remake_count, r2_key, " +
        "status, requested_model, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, 'pending', ?, NULL, ?)",
    )
    .bind(
      args.id,
      args.userId,
      args.kind,
      args.paperCode.toUpperCase(),
      args.prompt,
      args.includeQuestions ? 1 : 0,
      args.ticketsSpent,
      args.remakeOf,
      args.requestedModel ?? null,
      Date.now(),
    )
    .run();
}

export async function getGenerationById(
  db: D1Database,
  id: string,
): Promise<AiGenerationRow | null> {
  const row = await db
    .prepare(
      "SELECT id, user_id, kind, paper_code, prompt, include_questions, " +
        "tickets_spent, remake_of, remake_count, r2_key, status, " +
        "requested_model, model, created_at " +
        "FROM ai_generations WHERE id = ? LIMIT 1",
    )
    .bind(id)
    .first<AiGenerationRow>();
  return row ?? null;
}

export async function getRecentGenerations(
  db: D1Database,
  userId: string,
  limit = 10,
): Promise<AiGenerationRow[]> {
  try {
    const { results } = await db
      .prepare(
        "SELECT id, user_id, kind, paper_code, prompt, include_questions, " +
          "tickets_spent, remake_of, remake_count, r2_key, status, " +
          "requested_model, model, created_at " +
          "FROM ai_generations WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
      )
      .bind(userId, limit)
      .all<AiGenerationRow>();
    return results ?? [];
  } catch {
    return [];
  }
}

async function markGenerationDone(
  db: D1Database,
  id: string,
  r2Key: string,
  model: string,
): Promise<void> {
  await db
    .prepare(
      "UPDATE ai_generations SET status = 'done', r2_key = ?, model = ? WHERE id = ?",
    )
    .bind(r2Key, model, id)
    .run();
}

async function markGenerationFailed(db: D1Database, id: string): Promise<void> {
  try {
    await db
      .prepare("UPDATE ai_generations SET status = 'failed' WHERE id = ?")
      .bind(id)
      .run();
  } catch {
    // Best effort — the caller reports the failure either way.
  }
}

/**
 * Refund path: credit the tickets back (reason 'refund', ref = the
 * generation id) and mark the generation 'failed'. Never throws — a
 * refund failure must not mask the original error. Only refunds when
 * ticketsSpent > 0 (free/founder generations have nothing to refund).
 */
export async function refundGeneration(
  db: D1Database,
  args: { generationId: string; userId: string; ticketsSpent: number },
): Promise<void> {
  try {
    if (args.ticketsSpent > 0) {
      await recordTicketTx(db, {
        userId: args.userId,
        delta: args.ticketsSpent,
        reason: "refund",
        ref: args.generationId,
      });
    }
  } catch {
    // Best effort — the generation is still marked failed below.
  }
  await markGenerationFailed(db, args.generationId);
}

// ── Prompts (grounded on syllabus + past-year questions) ─────────────────

export function buildTicketNotesPrompt(args: {
  paperCode: string;
  paperName: string;
  syllabus: SyllabusGrounding;
  questionsText: string;
  userPrompt: string | null;
}): string {
  const questionsSection = args.questionsText
    ? `\n\nPAST-YEAR QUESTIONS (verified, from the actual question papers — weave the most important ones into the notes as a dedicated section with short answer pointers; do NOT invent questions):\n${args.questionsText}`
    : "";
  const userSection = args.userPrompt
    ? `\n\nSTUDENT'S OWN GUIDANCE (follow it for the whole paper's notes): ${args.userPrompt}`
    : "";
  const pyqSectionLine = args.questionsText
    ? `6) ## Past-Year Questions to Practise — list the most exam-relevant ones grouped by unit with a one-line answer pointer each.`
    : "";
  const referencesNumber = args.questionsText ? 7 : 6;
  return `You are an expert university professor generating rigorous, exam-ready study notes for one whole paper.
Cover ALL ${args.syllabus.unitCount} syllabus units below — do not skip a unit.

Paper: ${args.paperCode} — ${args.paperName}${args.syllabus.subject ? ` (${args.syllabus.subject})` : ""}

SYLLABUS (ground truth — notes must stay inside it, do not add off-syllabus topics):
${args.syllabus.unitsText}${questionsSection}${userSection}

Strict formatting:
- Return plain Markdown text only; do not include any HTML/XML tags or blocks.
- Use Markdown headings only.
- Use only $...$ for inline math and $$...$$ on their own lines for display math.
- Never use \\(...\\) or \\[...\\] delimiters.
- Do NOT mix plain text with math symbols; wrap every symbol/variable in LaTeX.

Required structure, in order:
1) ## Paper Overview — one paragraph: what the paper covers, how the units connect.
2) One section per syllabus unit, in order: "## Unit N: <title>" — precise definitions first, then core theories/methodologies with assumptions, then a worked example where the unit calls for one.
3) ## Two Worked Examples — fully solved with step-by-step reasoning and final answers, drawn from the syllabus (prefer the past-year questions above when present).
4) ## Common Pitfalls & Exam Strategies — high-yield warnings and timing tips.
5) ## Quick Revision Table — Markdown table of key terms, meanings, and must-know facts across all units.
${pyqSectionLine ? `${pyqSectionLine}\n` : ""}${referencesNumber}) ## References & Further Study — 2 to 3 realistic academic references (standard textbooks, reputable academic sites).

Additional requirements:
- Target length: about 2500–3500 words.
- Prioritize correctness over length; avoid speculation or hallucinations. If the syllabus is silent on a point, say so instead of inventing it.`;
}

export function buildSolvedPaperPrompt(args: {
  paperCode: string;
  paperName: string;
  sourcePaperCode: string;
  sourceYear: number;
  syllabus: SyllabusGrounding;
  questionsText: string;
  userPrompt: string | null;
}): string {
  const userSection = args.userPrompt
    ? `\n\nSTUDENT'S OWN GUIDANCE: ${args.userPrompt}`
    : "";
  return `You are an expert university professor writing a fully solved question paper.
Solve EVERY question below, in order, with complete step-by-step solutions. Do not skip any question.

Paper: ${args.paperCode} — ${args.paperName}
Source paper solved: ${args.sourcePaperCode} (${args.sourceYear})

SYLLABUS (ground truth for the solutions — stay inside it):
${args.syllabus.unitsText}

QUESTIONS TO SOLVE (verified transcript of the actual paper):
${args.questionsText}${userSection}

Strict formatting:
- Return plain Markdown text only; do not include any HTML/XML tags or blocks.
- Use Markdown headings only: one "## Q<label>" heading per question, in paper order.
- Use only $...$ for inline math and $$...$$ on their own lines for display math.
- Never use \\(...\\) or \\[...\\] delimiters.
- Do NOT mix plain text with math symbols; wrap every symbol/variable in LaTeX.

For each question:
- Restate the question briefly, then give the full solution step by step.
- Show every working step (derivations, substitutions, diagrams described in words where a figure is needed).
- End each solution with a boxed final answer: **Answer:** ...
- Match the depth to the marks: short questions get concise solutions, long questions get full working.

Additional requirements:
- Target length: as long as the paper needs — every question solved completely.
- Prioritize correctness over length; if a question as transcribed is ambiguous, solve the most plausible reading and say so in one line.`;
}

// ── Email hook (Resend-guarded; never blocks delivery) ───────────────────

export interface GenerationEmailResult {
  attempted: boolean;
  sent: boolean;
  reason?: string;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, (ch) => {
    switch (ch) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return ch;
    }
  });
}

/**
 * "Your PDF is ready" mail. Activates once RESEND_API_KEY is set on the
 * Worker; until then it is a silent no-op (the download + R2 paths never
 * wait on email). Reads the key from the Worker env via
 * getCloudflareContext — process.env does NOT see Worker secrets under
 * OpenNext. Never throws.
 */
export async function sendGenerationReadyEmail(args: {
  to: string;
  paperCode: string;
  kind: AiGenerationKind;
  generationId: string;
}): Promise<GenerationEmailResult> {
  const to = args.to.trim();
  if (!to) return { attempted: false, sent: false, reason: "no-recipient" };
  let apiKey = "";
  try {
    const { env } = await getCloudflareContext({ async: true });
    apiKey = ((env as unknown as Record<string, string | undefined>).RESEND_API_KEY ?? "").trim();
  } catch {
    apiKey = "";
  }
  if (!apiKey) {
    return { attempted: false, sent: false, reason: "RESEND_API_KEY not set" };
  }
  const downloadUrl = `https://www.examarchive.dev${aiNotesDownloadPath(args.generationId)}`;
  const title =
    args.kind === "solved"
      ? `Solved Paper ${args.paperCode}`
      : `AI Notes ${args.paperCode}`;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "ExamArchive <noreply@examarchive.dev>",
        to: [to],
        subject: `Your ${title} PDF is ready`,
        text:
          `Your ${title} PDF is ready to download:\n${downloadUrl}\n\n` +
          `The link works while you are signed in to ExamArchive. You can also re-download it anytime from the AI Notes page.\n`,
        html:
          `<p>Your <strong>${escapeHtml(title)}</strong> PDF is ready.</p>` +
          `<p><a href="${escapeHtml(downloadUrl)}">Download your PDF</a></p>` +
          `<p>The link works while you are signed in to ExamArchive. You can also re-download it anytime from the AI Notes page.</p>`,
      }),
    });
    if (!res.ok) {
      console.error(
        "[AI Notes] Resend rejected the ready-mail:",
        res.status,
        (await res.text().catch(() => "")).slice(0, 200),
      );
      return { attempted: true, sent: false, reason: `resend-${res.status}` };
    }
    return { attempted: true, sent: true };
  } catch (err) {
    console.error("[AI Notes] Ready-mail send failed:", err);
    return { attempted: true, sent: false, reason: "send-failed" };
  }
}

// ── Completeness check (truncation guard, 2026-12-06) ─────────────────

/** Lowercase, de-accented, punctuation-free form for tolerant matching. */
export function normalizeForMatch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Match key for a unit heading: its first 4 words, normalized. */
function unitHeadingKey(heading: string): string {
  return normalizeForMatch(heading).split(" ").slice(0, 4).join(" ");
}

export interface CompletenessCheck {
  complete: boolean;
  reasons: string[];
  /** 1-based unit numbers whose heading was not found in the output. */
  missingUnits: number[];
  /** True when the $$ display-math delimiters are unbalanced. */
  unbalancedMath: boolean;
}

/**
 * Deterministic, cheap completeness check on model output — no model call.
 * A unit counts as covered when the output has EITHER a "Unit N" heading
 * (the structure the prompt requires) OR the unit title's first 4 words
 * (so a paraphrased heading still passes). Display math must have an even
 * count of $$ delimiters, and a MAX_TOKENS / length stop is incomplete by
 * definition. Unit headings only apply to notes; solved papers pass
 * unitHeadings: [] and are checked on math + finish reason only.
 */
export function checkGenerationCompleteness(
  content: string,
  opts: { unitHeadings?: string[]; finishReason?: string | null },
): CompletenessCheck {
  const reasons: string[] = [];
  const missingUnits: number[] = [];
  const headings = opts.unitHeadings ?? [];
  const normalized = normalizeForMatch(content);
  headings.forEach((heading, idx) => {
    const unitNo = idx + 1;
    const key = unitHeadingKey(heading);
    const hasUnitHeading = new RegExp(`\\bunit\\s*${unitNo}\\b`, "i").test(
      content,
    );
    const hasTitlePhrase = key.length > 0 && normalized.includes(key);
    if (!hasUnitHeading && !hasTitlePhrase) missingUnits.push(unitNo);
  });
  if (missingUnits.length > 0) {
    reasons.push(
      `missing unit sections: ${missingUnits.map((n) => `Unit ${n}`).join(", ")}`,
    );
  }
  const delimiterCount = content.split("$$").length - 1;
  const unbalancedMath = delimiterCount % 2 !== 0;
  if (unbalancedMath) {
    reasons.push("unclosed $$ display-math delimiter");
  }
  const finishReason = (opts.finishReason ?? "").toUpperCase();
  if (finishReason === "MAX_TOKENS" || finishReason === "LENGTH") {
    reasons.push(`stopped early (finishReason ${opts.finishReason})`);
  }
  return {
    complete: reasons.length === 0,
    reasons,
    missingUnits,
    unbalancedMath,
  };
}

/** Thrown when the output is still incomplete after all retries. */
export class IncompleteGenerationError extends Error {
  constructor(public readonly reasons: string[]) {
    super(`Incomplete generation: ${reasons.join("; ")}`);
  }
}

/** Initial attempt + 2 additional attempts, all inside one generation. */
const MAX_COMPLETION_ATTEMPTS = 3;
/** A partial shorter than this is barely started — retry fresh instead
 * of continuing from it. */
const MIN_PARTIAL_CHARS_FOR_CONTINUATION = 800;

function buildContinuationPrompt(args: {
  paperCode: string;
  paperName: string;
  kind: AiGenerationKind;
  partialContent: string;
  missingUnits: number[];
  unitHeadings: string[];
  unbalancedMath: boolean;
}): string {
  const missingList =
    args.missingUnits.length > 0
      ? `The following sections are still missing — write them in order: ${args.missingUnits
          .map(
            (n) =>
              `Unit ${n}${args.unitHeadings[n - 1] ? `: ${args.unitHeadings[n - 1]}` : ""}`,
          )
          .join("; ")}.`
      : "Finish the section you were in the middle of, then write the remaining required sections.";
  const mathLine = args.unbalancedMath
    ? "The text above ends inside an unfinished math expression — finish that expression first, closing its $$ delimiters, before continuing.\n"
    : "";
  const task =
    args.kind === "solved"
      ? "solving the question paper"
      : "writing exam-ready study notes";
  return (
    `You were ${task} for paper ${args.paperCode} — ${args.paperName}. ` +
    `Your previous response was cut off before it was complete.\n\n` +
    `What you wrote so far:\n---\n${args.partialContent}\n---\n\n` +
    `Continue from exactly where the text above stopped. Do NOT repeat anything already written and do NOT start over.\n` +
    `${missingList}\n${mathLine}` +
    `Use the same format as before: Markdown headings only` +
    `${args.kind === "solved" ? ' ("## Q<label>" per question)' : ' ("## Unit N: <title>")'}, ` +
    `$...$ for inline math and $$...$$ on their own lines for display math.`
  );
}

/**
 * Run the provider chain, then verify the output with
 * checkGenerationCompleteness. On an incomplete result, retry up to 2
 * more times inside this call: a usable partial is CONTINUED (the model
 * is handed its own partial text and asked to pick up where it stopped),
 * a barely-started partial is regenerated fresh from the original
 * prompt. No extra ticket charge — deduction already happened upstream —
 * and nothing is written to R2 or marked done until the check passes.
 * Throws IncompleteGenerationError when still incomplete after all
 * attempts; provider exhaustion propagates as AiNotesProviderError.
 */
async function generateCompleteNotesText(
  env: AiNotesEnv,
  args: {
    prompt: string;
    maxTokens: number;
    temperature?: number;
    /** Resolved model id the user picked — tried first on every attempt
     * (initial + continuation/fresh retries), so a retry never silently
     * switches models mid-generation. */
    preferredModel?: string;
  },
  opts: {
    unitHeadings: string[];
    kind: AiGenerationKind;
    paperCode: string;
    paperName: string;
    generationId: string;
    /**
     * Global deadline for the whole text-generation phase (all attempts
     * in this function). Aborts the in-flight provider call when it
     * fires; the error propagates to executeTicketGeneration's catch,
     * which refunds + marks the row 'failed'.
     */
    signal?: AbortSignal;
  },
): Promise<{
  content: string;
  provider: string;
  model: string;
  requestedModel: string;
}> {
  const requestedModel = resolveAiNotesModelId(args.preferredModel);
  let generated = await generateAiNotesText(
    env,
    args,
    { preferredModel: requestedModel, signal: opts.signal },
  );
  let content = generated.content;
  let check = checkGenerationCompleteness(content, {
    unitHeadings: opts.unitHeadings,
    finishReason: generated.finishReason,
  });
  let attempts = 1;
  while (!check.complete && attempts < MAX_COMPLETION_ATTEMPTS) {
    attempts += 1;
    console.warn("[AI Notes] Incomplete generation — retrying", {
      generationId: opts.generationId,
      attempt: attempts,
      provider: generated.provider,
      model: generated.model,
      finishReason: generated.finishReason ?? null,
      reasons: check.reasons,
    });
    const useContinuation =
      content.trim().length >= MIN_PARTIAL_CHARS_FOR_CONTINUATION;
    const retryPrompt = useContinuation
      ? buildContinuationPrompt({
          paperCode: opts.paperCode,
          paperName: opts.paperName,
          kind: opts.kind,
          partialContent: content,
          missingUnits: check.missingUnits,
          unitHeadings: opts.unitHeadings,
          unbalancedMath: check.unbalancedMath,
        })
      : args.prompt;
    const retry = await generateAiNotesText(
      env,
      {
        prompt: retryPrompt,
        maxTokens: args.maxTokens,
        temperature: args.temperature,
      },
      { preferredModel: requestedModel, signal: opts.signal },
    );
    content = useContinuation
      ? `${content.trim()}\n\n${retry.content}`
      : retry.content;
    generated = { ...retry, content };
    check = checkGenerationCompleteness(content, {
      unitHeadings: opts.unitHeadings,
      finishReason: retry.finishReason,
    });
  }
  if (!check.complete) {
    console.error("[AI Notes] Generation still incomplete after retries", {
      generationId: opts.generationId,
      attempts,
      reasons: check.reasons,
    });
    throw new IncompleteGenerationError(check.reasons);
  }
  if (generated.finishReason) {
    console.log("[AI Notes] Generation finished", {
      generationId: opts.generationId,
      requestedModel,
      provider: generated.provider,
      model: generated.model,
      finishReason: generated.finishReason,
      attempts,
    });
  }
  if (requestedModel !== generated.model) {
    // Picked model failed and the chain fell back — the PDF header and
    // the ledger record the ACTUAL model (generated.model), not the pick.
    console.warn("[AI Notes] Picked model fell back", {
      generationId: opts.generationId,
      requestedModel,
      actualModel: generated.model,
      provider: generated.provider,
    });
  }
  return {
    content,
    provider: generated.provider,
    model: generated.model,
    requestedModel,
  };
}

// ── Execution: chain → PDF → R2 → done (refund on any failure) ──────────

export class TicketGenerationError extends Error {
  constructor(
    public readonly code:
      | "PROVIDERS_UNAVAILABLE"
      | "PDF_NOT_CONFIGURED"
      | "PDF_RENDER_FAILED"
      | "INCOMPLETE_GENERATION",
    message: string,
    public readonly detail?: string,
  ) {
    super(message);
  }
}

export interface ExecuteGenerationArgs {
  db: D1Database;
  generationId: string;
  userId: string;
  userEmail: string;
  kind: AiGenerationKind;
  paperCode: string;
  paperName: string;
  ticketsSpent: number;
  prompt: string;
  /** Display topic for the PDF header/filename. */
  topic: string;
  /** Model id the user picked (raw from the client — resolved inside).
   * The picked model is tried first; on failure the chain falls back and
   * the ACTUAL model is recorded instead (see requestedModel in the
   * return value). */
  requestedModel?: string | null;
  /** Unit titles from the grounding syllabus (SyllabusGrounding.
   * unitHeadings). The completeness check requires every one of these
   * to appear in the model output; only used for kind "notes". */
  unitHeadings?: string[];
}

/**
 * Run the existing AI chain + HF Gotenberg PDF step for an already-deducted
 * generation row, store the PDF in R2, mark the row 'done', and fire the
 * ready-mail hook (best effort). The model output first passes the
 * completeness check (every syllabus unit heading present, balanced $$
 * delimiters, no MAX_TOKENS stop) with up to 2 continuation/fresh retries
 * inside this call — the "Your PDF was generated successfully" line in
 * the PDF is only ever rendered after that check passes. On ANY failure:
 * refund the tickets and mark the row 'failed', then throw
 * TicketGenerationError. The caller turns that into the HTTP response —
 * a failed generation costs the user nothing and the PDF is never charged
 * without a delivered file.
 */
export async function executeTicketGeneration(
  args: ExecuteGenerationArgs,
): Promise<{
  pdfBuffer: Buffer;
  provider: string;
  model: string;
  /** Resolved model id the user picked. May differ from `model` when the
   * picked model failed and the chain fell back. */
  requestedModel: string;
  r2Key: string;
}> {
  const { db } = args;
  let env: AiNotesEnv;
  try {
    env = await getAiNotesEnv();
  } catch {
    await refundGeneration(db, {
      generationId: args.generationId,
      userId: args.userId,
      ticketsSpent: args.ticketsSpent,
    });
    throw new TicketGenerationError(
      "PROVIDERS_UNAVAILABLE",
      "AI generation is temporarily unavailable. Please try again shortly — nothing was charged.",
    );
  }
  const anyProviderConfigured =
    Boolean(env.geminiApiKey) ||
    env.groqKeys.length > 0 ||
    env.openrouterKeys.length > 0 ||
    env.githubKeys.length > 0;
  if (!anyProviderConfigured) {
    await refundGeneration(db, {
      generationId: args.generationId,
      userId: args.userId,
      ticketsSpent: args.ticketsSpent,
    });
    throw new TicketGenerationError(
      "PROVIDERS_UNAVAILABLE",
      "AI generation is not configured.",
    );
  }

  let generated: {
    content: string;
    provider: string;
    model: string;
    requestedModel: string;
  };
  // Global deadline for the WHOLE text-generation phase (all attempts,
  // all models) — see GENERATION_DEADLINE_MS. Created here so it spans
  // generateCompleteNotesText end to end; the PDF render / R2 store
  // below run outside it, inside the ~90s headroom it leaves.
  const deadlineSignal = AbortSignal.timeout(GENERATION_DEADLINE_MS);
  try {
    // Unit headings apply to notes only — solved papers are checked on
    // math balance + finish reason, not on unit sections.
    // Phase 1 completeness check: it runs here, inside
    // generateCompleteNotesText, on the output of WHICHEVER model
    // actually generated it — picked model or fallback — so it covers
    // every model without any per-model duplication.
    generated = await generateCompleteNotesText(
      env,
      {
        prompt: args.prompt,
        maxTokens: MAX_COMPLETION_TOKENS,
        temperature: 0.6,
        preferredModel: resolveAiNotesModelId(args.requestedModel),
      },
      {
        unitHeadings: args.kind === "notes" ? (args.unitHeadings ?? []) : [],
        kind: args.kind,
        paperCode: args.paperCode,
        paperName: args.paperName,
        generationId: args.generationId,
        signal: deadlineSignal,
      },
    );
  } catch (err) {
    await refundGeneration(db, {
      generationId: args.generationId,
      userId: args.userId,
      ticketsSpent: args.ticketsSpent,
    });
    if (err instanceof IncompleteGenerationError) {
      console.error(
        "[AI Notes] Generation incomplete after retries:",
        err.reasons,
      );
      throw new TicketGenerationError(
        "INCOMPLETE_GENERATION",
        "The notes came out incomplete — please try again. Nothing was charged.",
      );
    }
    if (deadlineSignal.aborted) {
      console.error("[AI Notes] Generation hit the deadline", {
        generationId: args.generationId,
      });
    }
    console.error("[AI Notes] All providers exhausted:", err);
    throw new TicketGenerationError(
      "PROVIDERS_UNAVAILABLE",
      "All AI providers are busy right now. Please try again in a few minutes — nothing was charged.",
    );
  }

  let pdfBuffer: Buffer;
  try {
    pdfBuffer = await renderAiNotesPdf({
      markdown: generated.content,
      gotenbergUrl: env.gotenbergUrl,
      gotenbergAuthToken: env.gotenbergAuthToken,
      // Header records the ACTUAL model (friendly label of the id that
      // really produced the text), never the requested/picked one.
      modelName: aiNotesModelLabel(generated.model),
      generatedAtIso: new Date().toISOString(),
      paperCode: args.paperCode,
      paperName: args.paperName,
      topic: args.topic,
      userEmail: args.userEmail,
    });
  } catch (err) {
    await refundGeneration(db, {
      generationId: args.generationId,
      userId: args.userId,
      ticketsSpent: args.ticketsSpent,
    });
    if (err instanceof AiNotesPdfError && err.code === "PDF_NOT_CONFIGURED") {
      throw new TicketGenerationError(
        "PDF_NOT_CONFIGURED",
        "PDF rendering is not set up yet — the notes were generated but the PDF service is missing. Nothing was charged.",
      );
    }
    console.error("[AI Notes] PDF render failed:", err);
    const detail =
      err instanceof Error ? err.message.replace(/\s+/g, " ").slice(0, 300) : "Unknown error";
    throw new TicketGenerationError(
      "PDF_RENDER_FAILED",
      `The notes were generated but the PDF could not be rendered (${detail}). Please try again — nothing was charged.`,
      detail,
    );
  }

  // Store in R2 first, then mark done — the row only claims 'done' once
  // the file exists at its key.
  const r2Key = aiNotesR2Key(args.userId, args.generationId);
  try {
    const bucket = await getPapersBucket();
    await bucket.put(r2Key, pdfBuffer, {
      httpMetadata: { contentType: "application/pdf" },
    });
  } catch (err) {
    await refundGeneration(db, {
      generationId: args.generationId,
      userId: args.userId,
      ticketsSpent: args.ticketsSpent,
    });
    console.error("[AI Notes] R2 store failed:", err);
    throw new TicketGenerationError(
      "PDF_RENDER_FAILED",
      "The PDF was generated but could not be saved. Please try again — nothing was charged.",
    );
  }
  await markGenerationDone(db, args.generationId, r2Key, generated.model);

  // Ready-mail hook: best effort, never blocks the download.
  await sendGenerationReadyEmail({
    to: args.userEmail,
    paperCode: args.paperCode,
    kind: args.kind,
    generationId: args.generationId,
  });

  return {
    pdfBuffer,
    provider: generated.provider,
    model: generated.model,
    requestedModel: generated.requestedModel,
    r2Key,
  };
}

/** Download filename for the immediate response. */
export function ticketPdfFileName(args: {
  kind: AiGenerationKind;
  paperCode: string;
}): string {
  const base =
    args.kind === "solved"
      ? `solved-${args.paperCode.toLowerCase()}`
      : `ai-notes-${args.paperCode.toLowerCase()}`;
  return buildSafePdfFileName({ fileBaseName: base });
}
