import { NextRequest, NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import { isDoubtsModerator, listDoubtsReports } from "@/lib/doubts";

export const dynamic = "force-dynamic";

function jsonError(message: string, status: number, code?: string) {
  return NextResponse.json(
    code ? { error: message, code } : { error: message },
    { status },
  );
}

const REPORT_STATUSES = ["open", "reviewed", "dismissed"] as const;

/**
 * GET /api/doubts/reports — list reports, MODERATOR/FOUNDER ONLY
 * (guests 401, signed-in non-moderators 403).
 * ?status=open|reviewed|dismissed (omit for all) &limit=.
 */
export async function GET(req: NextRequest) {
  const user = await getServerUser();
  if (!user) return jsonError("Login required.", 401);
  if (!isDoubtsModerator(user)) {
    return jsonError("Moderator access required.", 403);
  }

  const params = req.nextUrl.searchParams;
  const statusRaw = params.get("status");
  if (
    statusRaw !== null &&
    !(REPORT_STATUSES as readonly string[]).includes(statusRaw)
  ) {
    return jsonError(
      "status must be 'open', 'reviewed' or 'dismissed'.",
      400,
    );
  }
  const limitRaw = params.get("limit");
  const limit = limitRaw === null ? undefined : Number(limitRaw);

  try {
    const db = await getD1();
    const reports = await listDoubtsReports(db, {
      ...(statusRaw !== null
        ? { status: statusRaw as (typeof REPORT_STATUSES)[number] }
        : {}),
      ...(limit !== undefined ? { limit } : {}),
    });
    return NextResponse.json({ reports });
  } catch (err) {
    console.error("[api/doubts/reports] GET failed:", err);
    return jsonError("Could not load reports. Please try again.", 500);
  }
}
