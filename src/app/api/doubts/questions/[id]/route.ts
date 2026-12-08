import { NextRequest, NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import {
  getDoubtsQuestion,
  getDoubtsUserVote,
  isDoubtsModerator,
  listDoubtsAnswers,
  softDeleteDoubtsQuestion,
  updateDoubtsQuestion,
} from "@/lib/doubts";

export const dynamic = "force-dynamic";

const TITLE_MAX = 200;
const BODY_MAX = 5000;
const PAPER_CODE_MAX = 20;

function jsonError(message: string, status: number, code?: string) {
  return NextResponse.json(
    code ? { error: message, code } : { error: message },
    { status },
  );
}

/**
 * GET /api/doubts/questions/[id] — one question + its answers.
 * SIGNED-IN ONLY (guests get 401): the list page handles the guest
 * peek client-side from the list endpoint; the thread is never public.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getServerUser();
  if (!user) return jsonError("Login required.", 401);
  const { id } = await params;
  try {
    const db = await getD1();
    const question = await getDoubtsQuestion(db, id);
    if (!question) return jsonError("Question not found.", 404);
    const answers = await listDoubtsAnswers(db, id);
    const questionVote = await getDoubtsUserVote(
      db,
      user.id,
      "question",
      id,
    );
    const answersWithVotes = await Promise.all(
      answers.map(async (a) => ({
        ...a,
        userVote: await getDoubtsUserVote(db, user.id, "answer", a.id),
      })),
    );
    return NextResponse.json({
      question: { ...question, userVote: questionVote },
      answers: answersWithVotes,
    });
  } catch (err) {
    console.error("[api/doubts/questions/[id]] GET failed:", err);
    return jsonError("Could not load the question. Please try again.", 500);
  }
}

/**
 * PATCH /api/doubts/questions/[id] — edit your own question (owner only).
 * Body: any of { title, body, paper_code } (paper_code null clears it).
 * Sets updated_at via the lib.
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
  const raw = body as Record<string, unknown>;

  const updates: { title?: string; body?: string; paperCode?: string | null } =
    {};
  if ("title" in raw) {
    if (typeof raw.title !== "string") {
      return jsonError("title must be a string.", 400);
    }
    const title = raw.title.trim();
    if (!title) return jsonError("Title cannot be empty.", 400);
    if (title.length > TITLE_MAX) {
      return jsonError(
        `Title must be ${TITLE_MAX} characters or fewer.`,
        400,
      );
    }
    updates.title = title;
  }
  if ("body" in raw) {
    if (typeof raw.body !== "string") {
      return jsonError("body must be a string.", 400);
    }
    const text = raw.body.trim();
    if (!text) return jsonError("Question body cannot be empty.", 400);
    if (text.length > BODY_MAX) {
      return jsonError(
        `Question must be ${BODY_MAX} characters or fewer.`,
        400,
      );
    }
    updates.body = text;
  }
  if ("paper_code" in raw) {
    if (raw.paper_code !== null && typeof raw.paper_code !== "string") {
      return jsonError("paper_code must be a string or null.", 400);
    }
    const paperCode =
      raw.paper_code === null
        ? null
        : (raw.paper_code as string).trim().toUpperCase();
    if (paperCode !== null && paperCode.length > PAPER_CODE_MAX) {
      return jsonError(
        `paper_code must be ${PAPER_CODE_MAX} characters or fewer.`,
        400,
      );
    }
    updates.paperCode = paperCode || null;
  }
  if (Object.keys(updates).length === 0) {
    return jsonError("Nothing to update.", 400);
  }

  try {
    const db = await getD1();
    const question = await getDoubtsQuestion(db, id);
    if (!question) return jsonError("Question not found.", 404);
    if (question.userId !== user.id) {
      return jsonError("Only the question author can edit this question.", 403);
    }
    await updateDoubtsQuestion(db, { id, userId: user.id, ...updates });
    const updated = await getDoubtsQuestion(db, id);
    return NextResponse.json({ question: updated });
  } catch (err) {
    console.error("[api/doubts/questions/[id]] PATCH failed:", err);
    return jsonError("Could not update the question. Please try again.", 500);
  }
}

/**
 * DELETE /api/doubts/questions/[id] — soft delete your own question,
 * or any question when moderator/founder.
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
    const question = await getDoubtsQuestion(db, id);
    if (!question) return jsonError("Question not found.", 404);
    if (question.userId !== user.id && !isDoubtsModerator(user)) {
      return jsonError(
        "Only the question author or a moderator can delete this question.",
        403,
      );
    }
    await softDeleteDoubtsQuestion(db, {
      id,
      userId: user.id,
      isModerator: isDoubtsModerator(user),
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/doubts/questions/[id]] DELETE failed:", err);
    return jsonError("Could not delete the question. Please try again.", 500);
  }
}
