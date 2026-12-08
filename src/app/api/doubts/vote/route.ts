import { NextRequest, NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import { voteDoubtsTarget } from "@/lib/doubts";

export const dynamic = "force-dynamic";

function jsonError(message: string, status: number, code?: string) {
  return NextResponse.json(
    code ? { error: message, code } : { error: message },
    { status },
  );
}

/**
 * POST /api/doubts/vote — vote on a question or answer (signed-in only).
 * Body: { targetType: 'question' | 'answer', targetId, vote: 1 | -1 }.
 * Same vote again toggles it off; the opposite vote flips it (lib).
 * Returns { upvotes, downvotes, userVote }.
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
  const vote = raw.vote;
  if (vote !== 1 && vote !== -1) {
    return jsonError("vote must be 1 or -1.", 400);
  }

  try {
    const db = await getD1();
    const result = await voteDoubtsTarget(db, {
      userId: user.id,
      targetType,
      targetId,
      vote,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (
      err instanceof Error &&
      /not found or deleted/i.test(err.message)
    ) {
      return jsonError("Vote target not found.", 404);
    }
    console.error("[api/doubts/vote] POST failed:", err);
    return jsonError("Could not record the vote. Please try again.", 500);
  }
}
