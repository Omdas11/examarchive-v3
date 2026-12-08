import { NextRequest, NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import { isDoubtsModerator } from "@/lib/doubts";
import {
  getPaperRequest,
  isPaperRequestStatus,
  setPaperRequestStatus,
} from "@/lib/paper-requests";

export const dynamic = "force-dynamic";

function jsonError(message: string, status: number, code?: string) {
  return NextResponse.json(
    code ? { error: message, code } : { error: message },
    { status },
  );
}

/**
 * PATCH /api/paper-requests/[id] — move a request through the workflow
 * (moderator only). Body: { status } where status is one of
 * 'pending' | 'found' | 'delivered'. Returns { request } (the updated row).
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getServerUser();
  if (!user) return jsonError("Login required.", 401);
  if (!isDoubtsModerator(user)) {
    return jsonError("Only a moderator can change a paper request status.", 403);
  }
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
  const { status } = body as Record<string, unknown>;
  if (!isPaperRequestStatus(status)) {
    return jsonError(
      "status must be one of 'pending', 'found', 'delivered'.",
      400,
    );
  }

  try {
    const db = await getD1();
    const existing = await getPaperRequest(db, id);
    if (!existing) return jsonError("Paper request not found.", 404);
    await setPaperRequestStatus(db, {
      id,
      userId: user.id,
      isModerator: true,
      status,
    });
    const request = await getPaperRequest(db, id);
    return NextResponse.json({ request });
  } catch (err) {
    console.error("[api/paper-requests/[id]] PATCH failed:", err);
    return jsonError(
      "Could not update the request. Please try again.",
      500,
    );
  }
}
