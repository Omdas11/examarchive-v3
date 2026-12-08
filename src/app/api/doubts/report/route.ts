import { NextRequest, NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import { DOUBTS_REPORT_REASONS, insertDoubtsReport } from "@/lib/doubts";

export const dynamic = "force-dynamic";

function jsonError(message: string, status: number, code?: string) {
  return NextResponse.json(
    code ? { error: message, code } : { error: message },
    { status },
  );
}

/**
 * POST /api/doubts/report — report a question or answer (signed-in only).
 * Body: { targetType: 'question' | 'answer', targetId, reason }.
 * reason must be one of DOUBTS_REPORT_REASONS. One open report per user
 * per target: an identical open report already from this user returns
 * { ok: true, duplicate: true } without inserting a second row.
 */
export async function POST(req: NextRequest) {
  const user = await getServerUser();
  if (!user) return jsonError("Login required.", 401);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON body.", 400);
  }
  if (!body || typeof body !== "object") {
    return jsonError("Invalid request body.", 400);
  }
  const raw = body as Record<string, unknown>;
  const targetType = raw.targetType;
  if (targetType !== "question" && targetType !== "answer") {
    return jsonError("targetType must be 'question' or 'answer'.", 400);
  }
  const targetId =
    typeof raw.targetId === "string" ? raw.targetId.trim() : "";
  if (!targetId) return jsonError("targetId is required.", 400);
  const reason = raw.reason;
  if (
    typeof reason !== "string" ||
    !(DOUBTS_REPORT_REASONS as readonly string[]).includes(reason)
  ) {
    return jsonError(
      `reason must be one of: ${DOUBTS_REPORT_REASONS.join(", ")}.`,
      400,
    );
  }

  try {
    const db = await getD1();
    const existing = await db
      .prepare(
        "SELECT id FROM doubts_reports WHERE user_id = ? AND target_type = ? " +
          "AND target_id = ? AND status = 'open' LIMIT 1",
      )
      .bind(user.id, targetType, targetId)
      .first<{ id: string }>();
    if (existing) {
      return NextResponse.json({ ok: true, duplicate: true });
    }
    await insertDoubtsReport(db, {
      userId: user.id,
      targetType,
      targetId,
      reason,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (
      err instanceof Error &&
      /not found or deleted/i.test(err.message)
    ) {
      return jsonError("Report target not found.", 404);
    }
    console.error("[api/doubts/report] POST failed:", err);
    return jsonError("Could not submit the report. Please try again.", 500);
  }
}
