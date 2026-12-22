import { type NextRequest, NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import { isValidCustomRole } from "@/lib/roles";

const roles = new Set(["student", "contributor", "verification_admin", "moderator"]);

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function PATCH(request: NextRequest) {
  const actor = await getServerUser();
  if (!actor || actor.role !== "founder") return fail("Founder access required", 403);
  if (request.headers.get("origin") !== request.nextUrl.origin) return fail("Invalid origin", 403);

  const input = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!input) return fail("Missing changes", 400);
  const { userId, role, secondary_role: secondary, tertiary_role: tertiary,
    expectedRole, expectedSecondary, expectedTertiary, reason } = input;
  if (typeof userId !== "string" || !userId || userId === actor.id ||
      typeof role !== "string" || typeof expectedRole !== "string" || expectedRole === "founder" ||
      (!roles.has(role) && !(role === expectedRole && ["specialist","subject_admin"].includes(role))) ||
      !isValidCustomRole(secondary) || !isValidCustomRole(tertiary) ||
      !isValidCustomRole(expectedSecondary) || !isValidCustomRole(expectedTertiary) ||
      (secondary !== null && secondary === tertiary) ||
      typeof reason !== "string" || !reason.trim() || reason.length > 240) {
    return fail("Check the role, distinct badges and reason.", 400);
  }

  const id = crypto.randomUUID();
  const now = Date.now();
  const details = `${new Date(now).toISOString()} · ${expectedRole} → ${role} · ${reason.trim()}`;
  const meta = JSON.stringify({
    before: [expectedRole, expectedSecondary, expectedTertiary],
    after: [role, secondary, tertiary], reason: reason.trim(),
  });
  try {
    const db = await getD1();
    // D1 batch is transactional. A stale target or revoked actor produces
    // no audit row, so the UPDATE guarded by the new audit ID cannot run.
    const [, changed, saved] = await db.batch([
      db.prepare(`INSERT INTO activity_logs
        (id,action,target_user_id,admin_id,user_id,details,meta,created_at)
        SELECT ?, 'role_change', id, ?, id, ?, ?, ? FROM users
        WHERE id=? AND role=? AND role!='founder' AND secondary_role IS ? AND tertiary_role IS ?
          AND EXISTS (SELECT 1 FROM users WHERE id=? AND role='founder')`)
        .bind(id, actor.id, details, meta, now, userId, expectedRole, expectedSecondary, expectedTertiary, actor.id),
      db.prepare(`UPDATE users SET role=?, primary_role=?, secondary_role=?, tertiary_role=?, updated_at=?
        WHERE id=? AND EXISTS (SELECT 1 FROM activity_logs WHERE id=? AND target_user_id=?)`)
        .bind(role, role, secondary, tertiary, now, userId, id, userId),
      db.prepare("SELECT role, secondary_role, tertiary_role FROM users WHERE id=?").bind(userId),
    ]);
    if (changed.meta.changes !== 1) return fail("Account changed or unavailable. Refresh and retry.", 409);
    return NextResponse.json({ user: saved.results[0] });
  } catch {
    return fail("Could not save this role. Please retry.", 500);
  }
}
