"use server";

import { revalidatePath } from "next/cache";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import { isAdmin } from "@/lib/roles";

/**
 * Server Action — approve or deny one AI Notes access request.
 *
 * Founder/admin only (isAdmin = moderator role and above). Only a
 * 'pending' row can be decided, so a double-click or a stale row cannot
 * flip an already-decided request; `decided_at` records when it happened.
 * Revalidates /admin/ai-access so the list refreshes.
 */
export async function decideAiAccessRequest(
  userId: string,
  decision: "approved" | "denied",
): Promise<{ ok: boolean; error?: string }> {
  const user = await getServerUser();
  if (!user || !isAdmin(user.role)) {
    return { ok: false, error: "Admin access required." };
  }
  if (decision !== "approved" && decision !== "denied") {
    return { ok: false, error: "Invalid decision." };
  }
  try {
    const db = await getD1();
    const now = Math.floor(Date.now() / 1000);
    const result = await db
      .prepare(
        "UPDATE ai_notes_access_requests SET status = ?, decided_at = ? " +
          "WHERE user_id = ? AND status = 'pending'",
      )
      .bind(decision, now, userId)
      .run();
    if (result.meta.changes === 0) {
      return { ok: false, error: "Request not found or already decided." };
    }
    revalidatePath("/admin/ai-access");
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "Could not update the request. Please try again.",
    };
  }
}
