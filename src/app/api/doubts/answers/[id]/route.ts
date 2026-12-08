import { NextRequest, NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import {
  isDoubtsModerator,
  listDoubtsAnswers,
  softDeleteDoubtsAnswer,
  updateDoubtsAnswer,
} from "@/lib/doubts";

export const dynamic = "force-dynamic";

const BODY_MAX = 5000;

function jsonError(message: string, status: number, code?: string) {
  return NextResponse.json(
    code ? { error: message, code } : { error: message },
    { status },
  );
}

/**
 * The lib has no getDoubtsAnswer, so this route reads the answer's
 * owner/question directly (needed for the owner/moderator gates).
 * Soft-deleted rows read as missing (404).
 */
async function getAnswerRow(
  db: D1Database,
  id: string,
): Promise<{ id: string; userId: string; questionId: string } | null> {
  const row = await db
    .prepare(
      "SELECT id, user_id, question_id, deleted_at FROM doubts_answers " +
        "WHERE id = ? LIMIT 1",
    )
    .bind(id)
    .first<{
      id: string;
      user_id: string;
      question_id: string;
      deleted_at: number | null;
    }>();
  if (!row || row.deleted_at != null) return null;
  return { id: row.id, userId: row.user_id, questionId: row.question_id };
}

/**
 * PATCH /api/doubts/answers/[id] — edit your own answer (owner only).
 * Body: { body } (≤ 5000 chars). Sets updated_at via the lib.
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getServerUser();
  if (!user) return jsonError("Login required.", 401);
  const { id } = await params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON body.", 400);
  }
  if (!body || typeof body !== "object") {
    return jsonError("Invalid request body.", 400);
  }
  const text =
    typeof (body as Record<string, unknown>).body === "string"
      ? ((body as Record<string, unknown>).body as string).trim()
      : "";
  if (!text) return jsonError("Answer body cannot be empty.", 400);
  if (text.length > BODY_MAX) {
    return jsonError(`Answer must be ${BODY_MAX} characters or fewer.`, 400);
  }

  try {
    const db = await getD1();
    const row = await getAnswerRow(db, id);
    if (!row) return jsonError("Answer not found.", 404);
    if (row.userId !== user.id) {
      return jsonError("Only the answer author can edit this answer.", 403);
    }
    await updateDoubtsAnswer(db, { id, userId: user.id, body: text });
    const answers = await listDoubtsAnswers(db, row.questionId);
    const answer = answers.find((a) => a.id === id);
    return NextResponse.json({ answer });
  } catch (err) {
    console.error("[api/doubts/answers/[id]] PATCH failed:", err);
    return jsonError("Could not update the answer. Please try again.", 500);
  }
}

/**
 * DELETE /api/doubts/answers/[id] — soft delete your own answer,
 * or any answer when moderator/founder.
 */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getServerUser();
  if (!user) return jsonError("Login required.", 401);
  const { id } = await params;
  try {
    const db = await getD1();
    const row = await getAnswerRow(db, id);
    if (!row) return jsonError("Answer not found.", 404);
    if (row.userId !== user.id && !isDoubtsModerator(user)) {
      return jsonError(
        "Only the answer author or a moderator can delete this answer.",
        403,
      );
    }
    await softDeleteDoubtsAnswer(db, {
      id,
      userId: user.id,
      isModerator: isDoubtsModerator(user),
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/doubts/answers/[id]] DELETE failed:", err);
    return jsonError("Could not delete the answer. Please try again.", 500);
  }
}
