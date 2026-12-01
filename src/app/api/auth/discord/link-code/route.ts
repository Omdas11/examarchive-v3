import { NextResponse } from "next/server";
import { randomInt } from "crypto";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";

/**
 * POST /api/auth/discord/link-code
 * Generate a one-time 6-digit Discord link code for the logged-in user.
 * The member pastes it in Discord #introductions; the bot binds the
 * code's account to the poster's Discord id, then burns the code. Only
 * the account owner can generate a code for their account (this route
 * requires their login), so nobody can link someone else's account to
 * their Discord. Single-use, valid 10 minutes.
 */
export async function POST() {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const db = await getD1();
    const row = await db
      .prepare("SELECT discord_id FROM users WHERE id = ? LIMIT 1")
      .bind(user.id)
      .first<{ discord_id: string | null }>();
    if (row?.discord_id) {
      return NextResponse.json(
        { error: "Discord already linked" },
        { status: 409 },
      );
    }
    const code = String(randomInt(100000, 1000000));
    const expiresAt = Date.now() + 10 * 60 * 1000;
    await db
      .prepare(
        "UPDATE users SET discord_link_code = ?, discord_link_code_expires_at = ? WHERE id = ?",
      )
      .bind(code, expiresAt, user.id)
      .run();
    return NextResponse.json({ code, expiresInSeconds: 600 });
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error(
      "[api/auth/discord/link-code] Failed to generate:",
      errorMessage,
      err,
    );
    return NextResponse.json(
      { error: "Failed to generate code", details: errorMessage },
      { status: 500 },
    );
  }
}
