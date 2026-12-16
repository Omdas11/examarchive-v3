import { NextResponse } from "next/server";
import { getD1 } from "@/lib/d1";
import { getServerUser, hashToken, randomToken } from "@/lib/auth-cf";
export const dynamic = "force-dynamic";

/** MCP API keys for non-ChatGPT clients. Hash-only storage, shown once. */
export async function GET() {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = await getD1();
  const res = await db
    .prepare(
      "SELECT id, label, created_at, expires_at FROM mcp_api_keys WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 10",
    )
    .bind(user.id)
    .all();
  return NextResponse.json({ keys: res.results ?? [] });
}

export async function POST() {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = await getD1();
  const count = await db
    .prepare(
      "SELECT COUNT(*) AS n FROM mcp_api_keys WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?",
    )
    .bind(user.id, Date.now())
    .first<{ n: number }>();
  if ((count?.n ?? 0) >= 3)
    return NextResponse.json(
      { error: "Maximum 3 active keys. Revoke one first." },
      { status: 400 },
    );
  const key = `ea_mcp_${randomToken()}`;
  const now = Date.now();
  await db
    .prepare(
      "INSERT INTO mcp_api_keys (id, user_id, token_hash, label, created_at, expires_at) VALUES (?, ?, ?, 'MCP key', ?, ?)",
    )
    .bind(crypto.randomUUID(), user.id, await hashToken(key), now, now + 90 * 86400000)
    .run();
  return NextResponse.json({ key, expires_at: now + 90 * 86400000 });
}

export async function DELETE(request: Request) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { id?: string };
  if (!body.id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
  const db = await getD1();
  await db
    .prepare(
      "UPDATE mcp_api_keys SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL",
    )
    .bind(Date.now(), body.id, user.id)
    .run();
  return NextResponse.json({ ok: true });
}
