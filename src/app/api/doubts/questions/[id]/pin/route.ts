import { NextRequest, NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import { setDoubtsQuestionPinned } from "@/lib/doubts";

export const dynamic = "force-dynamic";

function jsonError(message: string, status: number, code?: string) {
  return NextResponse.json(
    code ? { error: message, code } : { error: message },
    { status },
  );
}

/**
 * POST /api/doubts/questions/[id]/pin — pin or unpin your own question.
 * SIGNED-IN ONLY (guests get 401). Body: { pinned: boolean }.
 * Author-only: a moderator pinning someone else's question gets 403.
 * Missing or soft-deleted question gets 404.
 */
export async function POST(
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
  if (typeof raw.pinned !== "boolean") {
    return jsonError("pinned must be a boolean.", 400);
  }
  const pinned = raw.pinned;

  try {
    const db = await getD1();
    await setDoubtsQuestionPinned(db, { id, userId: user.id, pinned });
    return NextResponse.json({ is_pinned: pinned });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (/Only the question author/.test(message)) {
      return jsonError(
        "Only the question author can pin this question.",
        403,
      );
    }
    if (/not found/.test(message) || /deleted/.test(message)) {
      return jsonError("Question not found.", 404);
    }
    console.error("[api/doubts/questions/[id]/pin] POST failed:", err);
    return jsonError("Could not pin the question. Please try again.", 500);
  }
}
