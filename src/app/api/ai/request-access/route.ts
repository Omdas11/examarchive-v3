import { NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import { getAiAccessStatus, type AiAccessStatus } from "@/lib/ai-access";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

/**
 * POST /api/ai/request-access
 *
 * Signed-in only (401 when signed out — middleware also 401s guests on
 * /api/ai before this runs). No request body is needed beyond auth.
 *
 * Idempotent: when the user already has a request row, the existing
 * request is returned without inserting a duplicate. Otherwise one row
 * is inserted with status 'pending'.
 *
 * Success: 200 { requested: true, status: 'pending' | 'approved' | 'denied' }
 *   ('approved' is returned for the founder, who never needs a row.)
 * Errors:  401 { error } when signed out.
 *          503 { error } when the ai_notes_access_requests table is not
 *          set up yet or D1 is unreachable.
 */
export async function POST() {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to request AI Notes access." },
      { status: 401 },
    );
  }

  // Founder is always approved; an existing request is returned as-is.
  const existing = await getAiAccessStatus(user);
  if (existing !== "none") {
    return NextResponse.json({ requested: true, status: existing });
  }

  try {
    const db = await getD1();
    const now = Math.floor(Date.now() / 1000);
    // INSERT OR IGNORE keeps this idempotent under double-clicks/races:
    // user_id is the PRIMARY KEY, so a concurrent insert is a no-op and
    // the SELECT below returns the row that won.
    await db
      .prepare(
        "INSERT OR IGNORE INTO ai_notes_access_requests " +
          "(user_id, name, email, requested_at, status) VALUES (?, ?, ?, ?, 'pending')",
      )
      .bind(user.id, user.name || "", user.email || "", now)
      .run();
    const row = await db
      .prepare(
        "SELECT status FROM ai_notes_access_requests WHERE user_id = ? LIMIT 1",
      )
      .bind(user.id)
      .first<{ status: string }>();
    const status: AiAccessStatus =
      row?.status === "approved" || row?.status === "denied"
        ? row.status
        : "pending";
    return NextResponse.json({ requested: true, status });
  } catch {
    return NextResponse.json(
      {
        error:
          "Access requests are not set up yet. Please try again later.",
      },
      { status: 503 },
    );
  }
}
