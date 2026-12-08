import { NextRequest, NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import {
  getPaperRequest,
  getPaperRequestCooldownRemainingMs,
  insertPaperRequest,
  validatePaperRequestFields,
} from "@/lib/paper-requests";

export const dynamic = "force-dynamic";

function jsonError(message: string, status: number, code?: string) {
  return NextResponse.json(
    code ? { error: message, code } : { error: message },
    { status },
  );
}

/**
 * POST /api/paper-requests — request a paper (signed-in only).
 * Body: { paper_code*, paper_name*, email*, subject?, semester?,
 * institution? }. 10-minute per-user cooldown → 429 + COOLDOWN.
 * Returns 201 { request }.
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

  const validated = validatePaperRequestFields(
    body as Record<string, unknown>,
  );
  if ("error" in validated) return jsonError(validated.error, 400);

  try {
    const db = await getD1();
    const remainingMs = await getPaperRequestCooldownRemainingMs(db, user.id);
    if (remainingMs > 0) {
      return NextResponse.json(
        {
          error:
            "Please wait a few minutes before requesting another paper.",
          code: "COOLDOWN",
          retryAfterMs: remainingMs,
        },
        { status: 429 },
      );
    }
    const fields = validated.value;
    const id = await insertPaperRequest(db, {
      userId: user.id,
      paperCode: fields.paperCode,
      paperName: fields.paperName,
      subject: fields.subject,
      semester: fields.semester,
      institution: fields.institution,
      email: fields.email,
    });
    const request = await getPaperRequest(db, id);
    return NextResponse.json({ request }, { status: 201 });
  } catch (err) {
    console.error("[api/paper-requests] POST failed:", err);
    return jsonError("Could not send the request. Please try again.", 500);
  }
}
