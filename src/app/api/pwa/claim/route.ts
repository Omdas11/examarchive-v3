import { NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";

/** One-time XP gift for installing ExamArchive as a PWA (2026-12-17). */
const PWA_INSTALL_XP = 50;
/** Only the first this-many claimants get a numbered App Pioneer badge. */
const PWA_PIONEER_NUMBER_LIMIT = 100;

/**
 * POST /api/pwa/claim
 *
 * Called by the client only when the site is running as an installed PWA
 * (standalone display mode). Awards the one-time install gift:
 * +50 XP and the App Pioneer badge, numbered #1-#100 for the first
 * hundred claimants, unnumbered after that.
 *
 * Guests get a clean { guest: true } response with no writes, so the
 * client can retry after login. The award itself is ONE conditional
 * UPDATE (WHERE pwa_reward_claimed_at IS NULL), so retries and races
 * can never double-award: only the call that flips the row sees
 * changes === 1. The pioneer number is assigned inside the same
 * statement (next sequential number while fewer than 100 exist), with
 * a UNIQUE index as backstop; D1 serializes writes, and on the
 * theoretical unique-constraint collision we retry once, which then
 * recomputes the next number.
 */
export async function POST() {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json(
      { claimed: false, guest: true, xpAwarded: 0, pioneerNumber: null },
      { status: 401 },
    );
  }

  const now = Date.now();
  const db = await getD1();

  let claimedNow = false;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await db
        .prepare(
          `UPDATE users
             SET xp = xp + ?,
                 pwa_reward_claimed_at = ?,
                 pwa_installed_at = COALESCE(pwa_installed_at, ?),
                 pwa_pioneer_number = CASE
                   WHEN (SELECT COUNT(*) FROM users WHERE pwa_pioneer_number IS NOT NULL) < ?
                   THEN (SELECT COALESCE(MAX(pwa_pioneer_number), 0) + 1 FROM users)
                   ELSE NULL
                 END
           WHERE id = ? AND pwa_reward_claimed_at IS NULL`,
        )
        .bind(PWA_INSTALL_XP, now, now, PWA_PIONEER_NUMBER_LIMIT, user.id)
        .run();
      claimedNow = result.meta.changes === 1;
      break;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // Duplicate pioneer number from a simultaneous claim: the whole
      // UPDATE rolled back, so one retry recomputes the next number.
      if (attempt === 0 && /unique/i.test(message)) continue;
      console.error("[api/pwa/claim] Failed to award install gift:", message, err);
      return NextResponse.json(
        { error: "Failed to claim install gift" },
        { status: 500 },
      );
    }
  }

  // Read back the authoritative state (covers already-claimed users too).
  let pioneerNumber: number | null = null;
  try {
    const row = await db
      .prepare(
        "SELECT pwa_pioneer_number FROM users WHERE id = ? LIMIT 1",
      )
      .bind(user.id)
      .first<{ pwa_pioneer_number: number | null }>();
    pioneerNumber =
      row?.pwa_pioneer_number != null ? Number(row.pwa_pioneer_number) : null;
  } catch {
    // The award already landed; a failed read-back only loses the number
    // in this response (the profile page reads it from the DB anyway).
  }

  return NextResponse.json({
    claimed: claimedNow,
    guest: false,
    xpAwarded: claimedNow ? PWA_INSTALL_XP : 0,
    pioneerNumber,
  });
}
