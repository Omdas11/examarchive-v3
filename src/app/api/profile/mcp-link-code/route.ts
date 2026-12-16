import { NextResponse } from "next/server";
import { getD1 } from "@/lib/d1";
import { getServerUser } from "@/lib/auth-cf";
import {
  LINK_CODE_TTL_MS,
  MAX_ACTIVE_KEYS,
  activeKeyCount,
  auditLink,
  generateLinkCode,
  linkCodeHash,
  linkIpHash,
} from "@/lib/mcp-link";
export const dynamic = "force-dynamic";

/**
 * Generate a one-time MCP linking code (10 min, single use, hashed).
 * Only the newest code is valid. Max 5 codes/hour/account.
 * For clients that can store a token; ChatGPT uses OAuth instead.
 */
export async function POST(request: Request) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((await activeKeyCount(user.id)) >= MAX_ACTIVE_KEYS)
    return NextResponse.json(
      { error: "Maximum 3 active keys. Revoke one first." },
      { status: 400 },
    );
  const db = await getD1();
  const now = Date.now();
  const recent = await db
    .prepare(
      "SELECT COUNT(*) AS n FROM mcp_link_codes WHERE user_id = ? AND created_at > ?",
    )
    .bind(user.id, now - 3600000)
    .first<{ n: number }>();
  if ((recent?.n ?? 0) >= 5)
    return NextResponse.json(
      { error: "Too many linking codes. Try again in an hour." },
      { status: 429 },
    );
  const { display, normalized } = generateLinkCode();
  const expiresAt = now + LINK_CODE_TTL_MS;
  await db.batch([
    db
      .prepare(
        "UPDATE mcp_link_codes SET revoked_at = ? WHERE user_id = ? AND used_at IS NULL AND revoked_at IS NULL",
      )
      .bind(now, user.id),
    db
      .prepare(
        "INSERT INTO mcp_link_codes (id, user_id, code_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(crypto.randomUUID(), user.id, await linkCodeHash(normalized), now, expiresAt),
  ]);
  await auditLink(user.id, "created", await linkIpHash(request));
  return NextResponse.json({ code: display, expires_at: expiresAt });
}

/** Cancel any outstanding linking code. */
export async function DELETE(request: Request) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = await getD1();
  await db
    .prepare(
      "UPDATE mcp_link_codes SET revoked_at = ? WHERE user_id = ? AND used_at IS NULL AND revoked_at IS NULL",
    )
    .bind(Date.now(), user.id)
    .run();
  await auditLink(user.id, "revoked", await linkIpHash(request));
  return NextResponse.json({ ok: true });
}
