import { NextRequest, NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import { isDoubtsModerator, reviewDoubtsReport } from "@/lib/doubts";

export const dynamic = "force-dynamic";

function jsonError(message: string, status: number, code?: string) {
  return NextResponse.json(
    code ? { error: message, code } : { error: message },
    { status },
  );
}

/**
 * PATCH /api/doubts/reports/[id] — triage a report (moderator/founder
 * only). Body: { status: 'reviewed' | 'dismissed' }.
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getServerUser();
  if (!user) return jsonError("Login required.", 401);
  if (!isDoubtsModerator(user)) {
    return jsonError("Moderator access required.", 403);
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
  const status = (body as Record<string, unknown>).status;
  if (status !== "reviewed" && status !== "dismissed") {
    return jsonError("status must be 'reviewed' or 'dismissed'.", 400);
  }

  try {
    const db = await getD1();
    await reviewDoubtsReport(db, {
      id,
      reviewerId: user.id,
      status,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof Error && /not found/i.test(err.message)) {
      return jsonError("Report not found.", 404);
    }
    console.error("[api/doubts/reports/[id]] PATCH failed:", err);
    return jsonError("Could not update the report. Please try again.", 500);
  }
}
