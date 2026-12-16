import { NextResponse } from "next/server";
import { getD1 } from "@/lib/d1";
import { hashToken, randomToken } from "@/lib/auth-cf";
export const dynamic = "force-dynamic";

const err = (e: string) => NextResponse.json({ error: e }, { status: 400 });

async function issue(userId: string, clientId: string) {
  const db = await getD1();
  const now = Date.now();
  const access = randomToken();
  const refresh = randomToken();
  await db.batch([
    db
      .prepare(
        "INSERT INTO mcp_oauth_tokens (token_hash, user_id, client_id, kind, created_at, expires_at) VALUES (?, ?, ?, 'access', ?, ?)",
      )
      .bind(await hashToken(access), userId, clientId, now, now + 3600000),
    db
      .prepare(
        "INSERT INTO mcp_oauth_tokens (token_hash, user_id, client_id, kind, created_at, expires_at) VALUES (?, ?, ?, 'refresh', ?, ?)",
      )
      .bind(await hashToken(refresh), userId, clientId, now, now + 30 * 86400000),
  ]);
  return NextResponse.json({
    access_token: access,
    token_type: "Bearer",
    expires_in: 3600,
    refresh_token: refresh,
    scope: "mcp",
  });
}

async function pkceOk(verifier: string, challenge: string): Promise<boolean> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  let s = "";
  for (const b of new Uint8Array(digest)) s += String.fromCharCode(b);
  const computed = btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return computed === challenge;
}

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  if (!form) return err("invalid_request");
  const grant = String(form.get("grant_type") ?? "");
  const clientId = String(form.get("client_id") ?? "");
  const db = await getD1();
  const now = Date.now();

  if (grant === "authorization_code") {
    const code = String(form.get("code") ?? "");
    const verifier = String(form.get("code_verifier") ?? "");
    const redirectUri = String(form.get("redirect_uri") ?? "");
    if (!code || !verifier || verifier.length > 200) return err("invalid_grant");
    const hash = await hashToken(code);
    const row = await db
      .prepare(
        "SELECT user_id, client_id, redirect_uri, code_challenge FROM mcp_oauth_codes WHERE code_hash = ? AND used_at IS NULL AND expires_at > ? LIMIT 1",
      )
      .bind(hash, now)
      .first<Record<string, string>>();
    if (
      !row ||
      row.client_id !== clientId ||
      row.redirect_uri !== redirectUri ||
      !(await pkceOk(verifier, row.code_challenge))
    )
      return err("invalid_grant");
    const burn = await db
      .prepare(
        "UPDATE mcp_oauth_codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL",
      )
      .bind(now, hash)
      .run();
    if (!burn.meta.changes) return err("invalid_grant");
    return issue(row.user_id, clientId);
  }

  if (grant === "refresh_token") {
    const refresh = String(form.get("refresh_token") ?? "");
    if (!refresh) return err("invalid_grant");
    const hash = await hashToken(refresh);
    const row = await db
      .prepare(
        "SELECT user_id, client_id FROM mcp_oauth_tokens WHERE token_hash = ? AND kind = 'refresh' AND revoked_at IS NULL AND expires_at > ? LIMIT 1",
      )
      .bind(hash, now)
      .first<Record<string, string>>();
    if (!row || row.client_id !== clientId) return err("invalid_grant");
    const revoke = await db
      .prepare(
        "UPDATE mcp_oauth_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL",
      )
      .bind(now, hash)
      .run();
    if (!revoke.meta.changes) return err("invalid_grant");
    return issue(row.user_id, clientId);
  }
  return err("unsupported_grant_type");
}
