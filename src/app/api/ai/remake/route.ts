/**
 * POST /api/ai/remake — regenerate an existing generation.
 *
 * Body: { generationId: string }.
 *
 * - The generation must belong to the caller (or the caller is founder)
 *   and be 'done' (only a completed generation can be remade).
 * - First 2 remakes of a generation are FREE (parent remake_count < 2);
 *   3rd+ remakes cost 2 Tickets (reason 'remake', balance-checked).
 * - The new generation row links via remake_of = parent id and stores
 *   its PDF in R2 under the NEW generation id. The parent's remake_count
 *   is incremented with a guarded UPDATE (remake_count = expected) so two
 *   concurrent remakes cannot both claim the same free slot; on a failed
 *   regeneration the increment is rolled back and the tickets refunded.
 * - Remakes do NOT trigger the 30-minute new-generation cooldown, and do
 *   not count as a new generation for it (remake_of IS NOT NULL).
 * - Model: a remake regenerates with the SAME model that actually
 *   generated the original (the parent row's recorded `model`) when one
 *   is stored; pre-picker generations have none, so those fall back to
 *   the model currently picked on the form. A remake is a fresh attempt
 *   at the same generation, not a chance to switch models silently.
 * - Same approval + maintenance gates as POST /api/ai/generate; founder
 *   remakes free.
 */
import { NextResponse, type NextRequest } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import { hasAiNotesAccess } from "@/lib/ai-access";
import { getTicketBalance, recordTicketTx } from "@/lib/tickets";
import {
  FREE_REMAKE_COUNT,
  REMAKE_TICKETS,
  TicketGenerationError,
  aiNotesDownloadPath,
  buildSolvedPaperPrompt,
  buildTicketNotesPrompt,
  executeTicketGeneration,
  getGenerationById,
  getPastYearQuestionsForNotes,
  getPastYearQuestionsForSolved,
  getSyllabusGrounding,
  insertGenerationRow,
  refundGeneration,
  ticketPdfFileName,
} from "@/lib/ai-ticket-generation";
import { AI_NOTES_MAINTENANCE } from "@/lib/site-flags";
import { resolveAiNotesModelId } from "@/lib/ai-notes";

export const maxDuration = 300;
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export async function POST(request: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ error: "Login required." }, { status: 401 });
  }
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

  let body: { generationId?: string; model?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const parentId = (body.generationId ?? "").trim();
  if (!parentId) {
    return NextResponse.json({ error: "generationId is required." }, { status: 400 });
  }

  if (!(await hasAiNotesAccess(user))) {
    return NextResponse.json(
      {
        error:
          "AI Notes is a supporter-exclusive feature in early access, launching 1 Jan 2027.",
        code: "SUPPORTER_ONLY",
      },
      { status: 403 },
    );
  }
  const isFounder = user.role === "founder";
  const db = await getD1();

  const parent = await getGenerationById(db, parentId);
  if (!parent || (parent.user_id !== user.id && !isFounder)) {
    return NextResponse.json(
      { error: "Original generation not found." },
      { status: 404 },
    );
  }
  if (parent.status !== "done") {
    return NextResponse.json(
      {
        error: "Only a completed generation can be remade.",
        code: "NOT_REMAKEABLE",
      },
      { status: 400 },
    );
  }

  const freeRemakesLeft = Math.max(0, FREE_REMAKE_COUNT - parent.remake_count);
  // Tickets stopped 2026-12-12: remakes included for Supporters.
  const cost = 0;
  if (cost > 0) {
    const balance = await getTicketBalance(user.id);
    if (balance < cost) {
      return NextResponse.json(
        {
          error: `Not enough Tickets. This remake costs ${cost} Tickets and you have ${balance}.`,
          code: "INSUFFICIENT_TICKETS",
          balance,
          cost,
        },
        { status: 402 },
      );
    }
  }

  // Re-ground from the parent's stored paper/prompt (fresh syllabus +
  // questions, in case either improved since the original generation).
  const kind = parent.kind === "solved" ? "solved" : "notes";
  const paperCode = parent.paper_code;
  const includeQuestions = parent.include_questions === 1;
  const syllabus = await getSyllabusGrounding(db, paperCode);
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
    const past =
      kind === "solved"
        ? await getPastYearQuestionsForSolved(db, paperCode)
        : await getPastYearQuestionsForNotes(db, paperCode);
    if (!past.questionsText) {
      return NextResponse.json(
        {
          error: `No past-year questions are available for ${paperCode} anymore, so this generation cannot be remade.`,
          code: "NO_QUESTIONS_AVAILABLE",
        },
        { status: 400 },
      );
    }
    questionsText = past.questionsText;
    sourcePaperCode = past.papers[0]?.paperCode ?? paperCode;
    sourceYear = past.papers[0]?.year ?? 0;
  }

  // Model for the remake: the model that actually generated the original
  // when it was recorded (a remake is a fresh attempt at the same
  // generation); pre-picker originals have no recorded model, so those
  // use the model currently picked on the form instead.
  const requestedModel =
    parent.model ?? resolveAiNotesModelId(body.model);

  // Deduct FIRST, insert the new row, then claim one remake slot on the
  // parent with a guarded UPDATE (remake_count must still be the value
  // we priced). If the claim fails, a concurrent remake took the slot:
  // refund + 409. If the insert fails, refund immediately.
  const generationId = crypto.randomUUID();
  try {
    if (cost > 0) {
      await recordTicketTx(db, {
        userId: user.id,
        delta: -cost,
        reason: "remake",
        ref: generationId,
      });
    }
    await insertGenerationRow(db, {
      id: generationId,
      userId: user.id,
      kind,
      paperCode,
      prompt: parent.prompt,
      includeQuestions,
      ticketsSpent: cost,
      remakeOf: parent.id,
      requestedModel,
    });
  } catch (err) {
    if (cost > 0) {
      await refundGeneration(db, {
        generationId,
        userId: user.id,
        ticketsSpent: cost,
      });
    }
    console.error("[AI Notes] Remake deduct/insert failed:", err);
    return NextResponse.json(
      { error: "Could not start the remake. Nothing was charged." },
      { status: 500 },
    );
  }

  // Same overdraft guard as /api/ai/generate: recordTicketTx does not
  // guard the balance, so re-check after the deduct; if a concurrent
  // spend overdrew the account, refund + fail instead of going negative.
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
  }

  const claimed = await db
    .prepare(
      "UPDATE ai_generations SET remake_count = remake_count + 1 " +
        "WHERE id = ? AND remake_count = ?",
    )
    .bind(parent.id, parent.remake_count)
    .run();
  if ((claimed.meta as { changes?: number } | undefined)?.changes !== 1) {
    await refundGeneration(db, {
      generationId,
      userId: user.id,
      ticketsSpent: cost,
    });
    return NextResponse.json(
      {
        error:
          "Another remake of this generation just started. Please wait for it, then remake again if needed.",
        code: "REMAKE_RACE",
      },
      { status: 409 },
    );
  }

  const prompt =
    kind === "solved"
      ? buildSolvedPaperPrompt({
          paperCode,
          paperName: syllabus.paperName,
          sourcePaperCode,
          sourceYear,
          syllabus,
          questionsText,
          userPrompt: parent.prompt,
        })
      : buildTicketNotesPrompt({
          paperCode,
          paperName: syllabus.paperName,
          syllabus,
          questionsText,
          userPrompt: parent.prompt,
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
    // executeTicketGeneration already refunded + marked the new row
    // failed. Roll the parent's claimed remake slot back so a failed
    // remake does not consume one of the 2 free remakes.
    try {
      await db
        .prepare(
          "UPDATE ai_generations SET remake_count = remake_count - 1 " +
            "WHERE id = ? AND remake_count > 0",
        )
        .bind(parent.id)
        .run();
    } catch {
      // Best effort — the refund already happened; the slot count may
      // be off by one until an admin corrects it.
    }
    if (err instanceof TicketGenerationError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: 503 },
      );
    }
    console.error("[AI Notes] Unexpected remake error:", err);
    return NextResponse.json(
      { error: "Remake failed. Nothing was charged — please try again." },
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
      "X-AI-Notes-Remake-Of": parent.id,
      "X-AI-Notes-Provider": result.provider,
      "X-AI-Notes-Model": result.model,
      "X-AI-Notes-Requested-Model": result.requestedModel,
      "X-AI-Notes-Tickets-Charged": String(cost),
      "X-AI-Notes-Free-Remakes-Left": String(Math.max(0, freeRemakesLeft - 1)),
      "X-AI-Notes-Download-Url": aiNotesDownloadPath(generationId),
      "Cache-Control": "no-store",
    },
  });
}
