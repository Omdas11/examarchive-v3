import { NextResponse } from "next/server";
import { getD1 } from "@/lib/d1";
import { hashToken, randomToken } from "@/lib/auth-cf";
import {
  LINK_TOKEN_TTL_MS,
  MAX_ACTIVE_KEYS,
  activeKeyCount,
  auditLink,
  consumeLinkAttempt,
  linkCodeHash,
  linkIpHash,
  normalizeLinkCode,
} from "@/lib/mcp-link";
export const dynamic = "force-dynamic";

/**
 * Device-style redemption of a one-time linking code. The client
 * software POSTs the code and stores the returned bearer token in
 * its own credential store -- the token never passes through a chat
 * or tool result. Code burns on use; wrong/expired/reused codes all
 * get the same generic error; attempts capped per hashed IP.
 */
const generic = () =>
  NextResponse.json(
    { error: "Invalid or expired linking code." },
    { status: 400, headers: { "Cache-Control": "no-store" } },
  );

export async function POST(request: Request) {
  const ipHash = await linkIpHash(request);
  if (!(await consumeLinkAttempt(ipHash).catch(() => false))) {
    await auditLink(null, "rate_limited", ipHash);
    return NextResponse.json(
      { error: "Too many attempts. Try again in 10 minutes." },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
  }
  const raw = await request.text();
  if (raw.length > 1024) {
    await auditLink(null, "rejected", ipHash);
    return generic();
  }
  let body: { code?: unknown };
  try {
    body = JSON.parse(raw) as { code?: unknown };
  } catch {
    await auditLink(null, "rejected", ipHash);
    return generic();
  }
  const normalized = normalizeLinkCode(body.code);
  if (!normalized) {
    await auditLink(null, "rejected", ipHash);
    return generic();
  }
  const db = await getD1();
  const now = Date.now();
  const row = await db
    .prepare(
      "SELECT id, user_id FROM mcp_link_codes WHERE code_hash = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ? LIMIT 1",
    )
    .bind(await linkCodeHash(normalized), now)
    .first<{ id: string; user_id: string }>();
  if (!row) {
    await auditLink(null, "rejected", ipHash);
    return generic();
  }
  if ((await activeKeyCount(row.user_id)) >= MAX_ACTIVE_KEYS) {
    await auditLink(row.user_id, "rejected", ipHash);
    return NextResponse.json(
      { error: "Maximum 3 active keys. Revoke one in your profile first." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const token = `ea_mcp_${randomToken()}`;
  const keyId = crypto.randomUUID();
  const expiresAt = now + LINK_TOKEN_TTL_MS;
  // Burn + issue in one batch. The key row is inserted only if this
  // request won the burn (redeemed_key_id match), so a raced second
  // redemption can never mint a second token.
  await db.batch([
    db
      .prepare(
        "UPDATE mcp_link_codes SET used_at = ?, redeemed_key_id = ? WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ?",
      )
      .bind(now, keyId, row.id, now),
    db
      .prepare(
        `INSERT INTO mcp_api_keys (id, user_id, token_hash, label, created_at, expires_at)
         SELECT ?, user_id, ?, 'Linked client', ?, ? FROM mcp_link_codes
         WHERE id = ? AND redeemed_key_id = ?`,
      )
      .bind(keyId, await hashToken(token), now, expiresAt, row.id, keyId),
  ]);
  const issued = await db
    .prepare("SELECT id FROM mcp_api_keys WHERE id = ? LIMIT 1")
    .bind(keyId)
    .first<{ id: string }>();
  if (!issued) {
    await auditLink(row.user_id, "rejected", ipHash);
    return generic();
  }
  await auditLink(row.user_id, "redeemed", ipHash);
  return NextResponse.json(
    {
      access_token: token,
      token_type: "Bearer",
      expires_in: Math.floor(LINK_TOKEN_TTL_MS / 1000),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
