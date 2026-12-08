import { NextRequest, NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import {
  getDoubtsQuestion,
  getDoubtsUserVote,
  insertDoubtsAnswer,
  listDoubtsAnswers,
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
 * GET /api/doubts/questions/[id]/answers — answers for a question
 * (signed-in only).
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
    const withVotes = await Promise.all(
      answers.map(async (a) => ({
        ...a,
        userVote: await getDoubtsUserVote(db, user.id, "answer", a.id),
      })),
    );
    return NextResponse.json({ answers: withVotes });
  } catch (err) {
    console.error("[api/doubts/questions/[id]/answers] GET failed:", err);
    return jsonError("Could not load answers. Please try again.", 500);
  }
}

/**
 * POST /api/doubts/questions/[id]/answers — add an answer (signed-in
 * only). Body: { body } (≤ 5000 chars). insertDoubtsAnswer flips the
 * parent question's status from 'open' to 'answered'.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getServerUser();
  if (!user) return jsonError("Login required.", 401);
  const { id: questionId } = await params;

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
  if (!text) return jsonError("An answer body is required.", 400);
  if (text.length > BODY_MAX) {
    return jsonError(`Answer must be ${BODY_MAX} characters or fewer.`, 400);
  }

  try {
    const db = await getD1();
    const question = await getDoubtsQuestion(db, questionId);
    if (!question) return jsonError("Question not found.", 404);
    const answerId = await insertDoubtsAnswer(db, {
      questionId,
      userId: user.id,
      body: text,
    });
    const answers = await listDoubtsAnswers(db, questionId);
    const answer = answers.find((a) => a.id === answerId);
    if (!answer) {
      return jsonError("Could not load the new answer. Please try again.", 500);
    }
    return NextResponse.json(
      { answer: { ...answer, userVote: null } },
      { status: 201 },
    );
  } catch (err) {
    console.error("[api/doubts/questions/[id]/answers] POST failed:", err);
    return jsonError("Could not post the answer. Please try again.", 500);
  }
}
