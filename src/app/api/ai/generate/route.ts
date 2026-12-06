/**
 * POST /api/ai/generate — AI Notes, Ticket era (2026-12-05).
 *
 * Replaces the old credit / 1-free-per-day flow. Settled rules:
 * - Notes PDF (whole paper) = 5 Tickets; with past-year questions = 8.
 * - Solved question paper = 5 Tickets.
 * - Approval-gated: only 'approved' users and the founder (founder also
 *   generates free — tickets_spent 0, no ledger row, like the old
 *   adminPlus free generation).
 * - 30-minute cooldown between NEW generations per user (429 with the
 *   minutes remaining). Remakes never count (see /api/ai/remake).
 * - Tickets are deducted FIRST via recordTicketTx, in the same flow as
 *   inserting the ai_generations row; any failure afterwards refunds the
 *   tickets (reason 'refund') and marks the generation 'failed'.
 * - The PDF is rendered by the provider chain (picked model first —
 *   default Gemini 3.6 Flash — then the remaining Gemini models, Groq,
 *   OpenRouter, GitHub Models) + the HF Gotenberg Space, stored in R2
 *   at ai-notes/<userId>/<generationId>.pdf, and returned as an
 *   immediate download AND a re-download link
 *   (GET /api/ai/download/[id]). The PDF header and the ai_generations
 *   row record the model that ACTUALLY generated it, plus the model the
 *   user picked (requested_model) when they differ.
 *
 * Questions source: D1 `reconstructed_papers` (373 verified MD papers).
 * D1 `paper_questions` and `questions_table` both exist but hold 0 rows
 * (verified 2026-12-05) and are NOT used. See @/lib/ai-ticket-generation.
 *
 * GET: ticket-era status for the client — balance, costs, access,
 * provider configuration, cooldown remaining, recent generations.
 */
import { NextResponse, type NextRequest } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import { getAiAccessStatus } from "@/lib/ai-access";
import { getTicketBalance, recordTicketTx } from "@/lib/tickets";
import {
  FREE_REMAKE_COUNT,
  NEW_GENERATION_COOLDOWN_MS,
  NOTES_TICKETS,
  QUESTIONS_EXTRA_TICKETS,
  REMAKE_TICKETS,
  SOLVED_TICKETS,
  TicketGenerationError,
  aiNotesDownloadPath,
  buildSolvedPaperPrompt,
  buildTicketNotesPrompt,
  executeTicketGeneration,
  getCooldownRemainingMs,
  getPastYearQuestionsForNotes,
  getPastYearQuestionsForSolved,
  getRecentGenerations,
  getSyllabusGrounding,
  insertGenerationRow,
  refundGeneration,
  ticketPdfFileName,
  type AiGenerationKind,
} from "@/lib/ai-ticket-generation";
import {
  AI_NOTES_MODEL_OPTIONS,
  DEFAULT_AI_NOTES_MODEL_ID,
  getAiNotesEnv,
  resolveAiNotesModelId,
} from "@/lib/ai-notes";
import { AI_NOTES_MAINTENANCE } from "@/lib/site-flags";

export const maxDuration = 300;
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

function isMissingTableError(err: unknown): boolean {
  return (
    err instanceof Error && /no such table/i.test(err.message)
  );
}

function minutesRemaining(ms: number): number {
  return Math.max(1, Math.ceil(ms / 60_000));
}

export async function POST(request: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ error: "Login required." }, { status: 401 });
  }

  // Maintenance gate (independent of the approval gate below): everyone
  // except the founder is turned away while the flag is on. The deploy
  // agent flips AI_NOTES_MAINTENANCE off later; the approval gate then
  // still applies on its own.
  if (AI_NOTES_MAINTENANCE && user.role !== "founder") {
    return NextResponse.json(
      {
        error:
          "AI Notes is under maintenance while we upgrade it with real question papers and syllabus content. Please check back soon — nothing was charged.",
        code: "AI_NOTES_MAINTENANCE",
      },
      { status: 503 },
    );
  }

  let body: {
    kind?: string;
    paperCode?: string;
    prompt?: string;
    includeQuestions?: boolean;
    /** Model id from the picker — resolved server-side; unknown or
     * not-yet-connected ids fall back to the default. */
    model?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  // ── Approval gate (founder bypasses: getAiAccessStatus returns
  // 'approved' for the founder) ─────────────────────────────────────────
  const access = await getAiAccessStatus(user);
  if (access !== "approved") {
    return NextResponse.json(
      {
        error:
          "AI Notes needs approval first. Request access from the AI Notes page and wait for an admin to approve it.",
        code: "ACCESS_NOT_APPROVED",
        access,
      },
      { status: 403 },
    );
  }
  const isFounder = user.role === "founder";

  const kind: AiGenerationKind = body.kind === "solved" ? "solved" : "notes";
  const paperCode = (body.paperCode ?? "").trim().toUpperCase();
  if (!paperCode || paperCode.length > 40) {
    return NextResponse.json(
      { error: "Pick a paper first." },
      { status: 400 },
    );
  }
  const userPrompt =
    typeof body.prompt === "string" ? body.prompt.trim().slice(0, 500) : "";
  const includeQuestions = kind === "notes" && body.includeQuestions === true;
  // Model picker: resolved server-side so a crafted request can never
  // select a model the Worker cannot call (unknown / unavailable ids
  // become the default, Gemini 3.6 Flash).
  const requestedModel = resolveAiNotesModelId(body.model);

  const db = await getD1();

  // ── 30-minute cooldown for NEW generations ────────────────────────────
  const cooldownMs = await getCooldownRemainingMs(db, user.id);
  if (cooldownMs > 0) {
    return NextResponse.json(
      {
        error: `Please wait ${minutesRemaining(cooldownMs)} more minute(s) before starting a new generation. (Remakes of an existing generation are not affected.)`,
        code: "COOLDOWN",
        retryAfterMinutes: minutesRemaining(cooldownMs),
        retryAfterMs: cooldownMs,
      },
      { status: 429 },
    );
  }

  // ── Grounding: syllabus (validates the paper code) + questions ───────
  let syllabus;
  try {
    syllabus = await getSyllabusGrounding(db, paperCode);
  } catch (err) {
    if (isMissingTableError(err)) {
      return NextResponse.json(
        {
          error: "AI Notes is being set up — please try again shortly.",
          code: "AI_NOTES_NOT_READY",
        },
        { status: 503 },
      );
    }
    throw err;
  }
  if (!syllabus) {
    return NextResponse.json(
      { error: `No syllabus found for paper code ${paperCode}.`, code: "UNKNOWN_PAPER" },
      { status: 400 },
    );
  }

  let questionsText = "";
  let sourcePaperCode = "";
  let sourceYear = 0;
  if (kind === "solved" || includeQuestions) {
    const past = kind === "solved"
      ? await getPastYearQuestionsForSolved(db, paperCode)
      : await getPastYearQuestionsForNotes(db, paperCode);
    if (!past.questionsText) {
      return NextResponse.json(
        {
          error:
            kind === "solved"
              ? `No past-year question paper is available for ${paperCode} yet, so it cannot be solved. Try the notes instead.`
              : `No past-year questions are available for ${paperCode} yet — generate the notes without them, or pick another paper.`,
          code: "NO_QUESTIONS_AVAILABLE",
        },
        { status: 400 },
      );
    }
    questionsText = past.questionsText;
    sourcePaperCode = past.papers[0]?.paperCode ?? paperCode;
    sourceYear = past.papers[0]?.year ?? 0;
  }

  // ── Pricing + balance check ───────────────────────────────────────────
  const cost = isFounder
    ? 0
    : kind === "solved"
      ? SOLVED_TICKETS
      : NOTES_TICKETS + (includeQuestions ? QUESTIONS_EXTRA_TICKETS : 0);
  const reason =
    kind === "solved"
      ? "solved_paper"
      : includeQuestions
        ? "notes_pdf_questions"
        : "notes_pdf";
  let balance = 0;
  if (!isFounder && cost > 0) {
    balance = await getTicketBalance(user.id);
    if (balance < cost) {
      return NextResponse.json(
        {
          error: `Not enough Tickets. This PDF costs ${cost} Tickets and you have ${balance}.`,
          code: "INSUFFICIENT_TICKETS",
          balance,
          cost,
        },
        { status: 402 },
      );
    }
  }

  // ── Deduct FIRST, then insert the generation row ──────────────────────
  // If the insert fails after a successful deduct, refund immediately so
  // tickets are never spent without a generation record.
  const generationId = crypto.randomUUID();
  try {
    if (cost > 0) {
      await recordTicketTx(db, {
        userId: user.id,
        delta: -cost,
        reason,
        ref: generationId,
      });
    }
    await insertGenerationRow(db, {
      id: generationId,
      userId: user.id,
      kind,
      paperCode,
      prompt: userPrompt || null,
      includeQuestions,
      ticketsSpent: cost,
      remakeOf: null,
      requestedModel,
    });
  } catch (err) {
    if (isMissingTableError(err)) {
      if (cost > 0) {
        // Best effort — the table is missing, so this likely fails too.
        await refundGeneration(db, {
          generationId,
          userId: user.id,
          ticketsSpent: cost,
        });
      }
      return NextResponse.json(
        {
          error: "AI Notes is being set up — please try again shortly.",
          code: "AI_NOTES_NOT_READY",
        },
        { status: 503 },
      );
    }
    if (cost > 0) {
      await refundGeneration(db, {
        generationId,
        userId: user.id,
        ticketsSpent: cost,
      });
    }
    console.error("[AI Notes] Deduct/insert failed:", err);
    return NextResponse.json(
      { error: "Could not start the generation. Nothing was charged." },
      { status: 500 },
    );
  }

  // recordTicketTx does not guard the balance: two concurrent spends
  // could overdraw. Re-check now; if we went negative, refund + fail so
  // a generation never leaves a user overdrawn.
  if (!isFounder && cost > 0) {
    const afterBalance = await getTicketBalance(user.id);
    if (afterBalance < 0) {
      await refundGeneration(db, {
        generationId,
        userId: user.id,
        ticketsSpent: cost,
      });
      return NextResponse.json(
        {
          error:
            "Not enough Tickets — another generation used them first. Nothing was charged; please try again.",
          code: "INSUFFICIENT_TICKETS",
          balance: afterBalance + cost,
          cost,
        },
        { status: 402 },
      );
    }
    balance = afterBalance;
  }

  // ── Build the grounded prompt + run the pipeline ──────────────────────
  const prompt =
    kind === "solved"
      ? buildSolvedPaperPrompt({
          paperCode,
          paperName: syllabus.paperName,
          sourcePaperCode,
          sourceYear,
          syllabus,
          questionsText,
          userPrompt: userPrompt || null,
        })
      : buildTicketNotesPrompt({
          paperCode,
          paperName: syllabus.paperName,
          syllabus,
          questionsText,
          userPrompt: userPrompt || null,
        });
  const topic =
    kind === "solved"
      ? `Solved paper ${sourcePaperCode || paperCode}`
      : `AI Notes ${paperCode} — ${syllabus.paperName}`;

  let result: {
    pdfBuffer: Buffer;
    provider: string;
    model: string;
    requestedModel: string;
  };
  try {
    result = await executeTicketGeneration({
      db,
      generationId,
      userId: user.id,
      userEmail: user.email,
      kind,
      paperCode,
      paperName: syllabus.paperName,
      ticketsSpent: cost,
      prompt,
      topic,
      unitHeadings: syllabus.unitHeadings,
      requestedModel,
    });
  } catch (err) {
    if (err instanceof TicketGenerationError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: 503 },
      );
    }
    console.error("[AI Notes] Unexpected generation error:", err);
    await refundGeneration(db, {
      generationId,
      userId: user.id,
      ticketsSpent: cost,
    });
    return NextResponse.json(
      { error: "Generation failed. Nothing was charged — please try again." },
      { status: 500 },
    );
  }

  const fileName = ticketPdfFileName({ kind, paperCode });
  return new Response(result.pdfBuffer as unknown as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "X-AI-Notes-Generation-Id": generationId,
      "X-AI-Notes-Provider": result.provider,
      "X-AI-Notes-Model": result.model,
      "X-AI-Notes-Requested-Model": result.requestedModel,
      "X-AI-Notes-Tickets-Charged": String(cost),
      "X-AI-Notes-Tickets-Balance": String(balance),
      "X-AI-Notes-Download-Url": aiNotesDownloadPath(generationId),
      "Cache-Control": "no-store",
    },
  });
}

/** GET: ticket-era AI Notes status for the current user. */
export async function GET() {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ error: "Login required." }, { status: 401 });
  }

  const db = await getD1();
  const [access, balance, cooldownMs, recent] = await Promise.all([
    getAiAccessStatus(user),
    getTicketBalance(user.id).catch(() => 0),
    getCooldownRemainingMs(db, user.id),
    getRecentGenerations(db, user.id, 10),
  ]);

  let configured = false;
  try {
    const env = await getAiNotesEnv();
    configured =
      Boolean(env.geminiApiKey) ||
      env.groqKeys.length > 0 ||
      env.openrouterKeys.length > 0 ||
      env.githubKeys.length > 0;
  } catch {
    configured = false;
  }

  return NextResponse.json({
    access,
    isFounder: user.role === "founder",
    tickets: balance,
    costs: {
      notes: NOTES_TICKETS,
      questionsExtra: QUESTIONS_EXTRA_TICKETS,
      notesWithQuestions: NOTES_TICKETS + QUESTIONS_EXTRA_TICKETS,
      solved: SOLVED_TICKETS,
      remake: REMAKE_TICKETS,
      freeRemakes: FREE_REMAKE_COUNT,
    },
    cooldown: {
      remainingMs: cooldownMs,
      remainingMinutes: minutesRemaining(cooldownMs),
      cooldownMinutes: NEW_GENERATION_COOLDOWN_MS / 60_000,
    },
    maintenance: AI_NOTES_MAINTENANCE,
    configured,
    // Model picker options (single source of truth: AI_NOTES_MODEL_OPTIONS).
    models: AI_NOTES_MODEL_OPTIONS,
    defaultModel: DEFAULT_AI_NOTES_MODEL_ID,
    generations: recent.map((g) => ({
      id: g.id,
      kind: g.kind,
      paperCode: g.paper_code,
      ticketsSpent: g.tickets_spent,
      remakeOf: g.remake_of,
      remakeCount: g.remake_count,
      status: g.status,
      requestedModel: g.requested_model,
      model: g.model,
      createdAt: g.created_at,
      downloadUrl: g.status === "done" ? aiNotesDownloadPath(g.id) : null,
    })),
  });
}
