import { NextResponse } from "next/server";
import { getD1 } from "@/lib/d1";
import { hashToken, randomToken } from "@/lib/auth-cf";
export const dynamic = "force-dynamic";

const err = (e: string, description?: string) =>
  NextResponse.json(
    { error: e, ...(description ? { error_description: description } : {}) },
    { status: 400, headers: { "Cache-Control": "no-store" } },
  );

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
  return NextResponse.json(
    {
      access_token: access,
      token_type: "Bearer",
      expires_in: 3600,
      refresh_token: refresh,
      scope: "mcp",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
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
  // OAuth token requests are form-encoded; accept JSON too so a
  // client that sends it does not fail the whole connector setup.
  const fields = new Map<string, string>();
  const ctype = request.headers.get("content-type") ?? "";
  if (ctype.includes("application/json")) {
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body) return err("invalid_request");
    for (const [k, v] of Object.entries(body))
      if (typeof v === "string") fields.set(k, v);
  } else {
    const form = await request.formData().catch(() => null);
    if (!form) return err("invalid_request");
    for (const [k, v] of form.entries())
      if (typeof v === "string") fields.set(k, v);
  }
  const form = { get: (k: string) => fields.get(k) ?? null };
  const grant = String(form.get("grant_type") ?? "");
  let clientId = String(form.get("client_id") ?? "");
  if (!clientId) {
    // Public clients may still send HTTP Basic with client_id as user.
    const basic = /^Basic\s+(.+)$/i.exec(
      request.headers.get("authorization") ?? "",
    );
    if (basic) {
      try {
        clientId = decodeURIComponent(atob(basic[1]).split(":")[0] ?? "");
      } catch {
        /* ignore malformed Basic auth */
      }
    }
  }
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
