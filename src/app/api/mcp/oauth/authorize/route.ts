import { NextResponse } from "next/server";
import { getD1 } from "@/lib/d1";
import { getServerUser, hashToken, randomToken } from "@/lib/auth-cf";
export const dynamic = "force-dynamic";

interface AuthParams {
  clientId: string;
  redirectUri: string;
  challenge: string;
  state: string;
}
async function validate(p: URLSearchParams): Promise<AuthParams | null> {
  const clientId = p.get("client_id") ?? "";
  const redirectUri = p.get("redirect_uri") ?? "";
  const challenge = p.get("code_challenge") ?? "";
  if (
    p.get("response_type") !== "code" ||
    p.get("code_challenge_method") !== "S256" ||
    !/^[A-Za-z0-9_\-]{10,80}$/.test(clientId) ||
    !/^[A-Za-z0-9_\-]{43,128}$/.test(challenge) ||
    redirectUri.length > 300
  )
    return null;
  const db = await getD1();
  const client = await db
    .prepare("SELECT redirect_uris FROM mcp_oauth_clients WHERE client_id = ? LIMIT 1")
    .bind(clientId)
    .first<{ redirect_uris: string }>();
  if (!client) return null;
  let uris: string[] = [];
  try {
    uris = JSON.parse(client.redirect_uris);
  } catch {
    return null;
  }
  if (!uris.includes(redirectUri)) return null;
  return { clientId, redirectUri, challenge, state: p.get("state") ?? "" };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const params = await validate(url.searchParams).catch(() => null);
  if (!params)
    return new Response("Invalid authorization request.", { status: 400 });
  const user = await getServerUser();
  if (!user) {
    const back = `${url.pathname}?${url.searchParams.toString()}`;
    return NextResponse.redirect(
      new URL(`/api/auth/google?redirect=${encodeURIComponent(back)}`, url.origin),
    );
  }
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const hidden = [...url.searchParams.entries()]
    .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`)
    .join("");
  return new Response(
    `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect ExamArchive</title></head>
<body style="font-family:system-ui;max-width:480px;margin:40px auto;padding:24px">
<h1 style="font-size:22px">Connect ExamArchive to your AI assistant?</h1>
<p>It can fetch only a requested paper's syllabus, questions, related questions, and a one-time PDF link.</p>
<p><strong>Limit: 1 request/minute, 10 requests/day.</strong> No personal data is shared.</p>
<form method="POST">${hidden}<button type="submit" style="padding:12px 24px;font-size:16px;cursor:pointer">Allow</button></form>
</body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const form = await request.formData();
  const p = new URLSearchParams();
  for (const [k, v] of form.entries()) if (typeof v === "string") p.set(k, v);
  const params = await validate(p).catch(() => null);
  const user = await getServerUser();
  if (!params || !user)
    return new Response("Invalid authorization request.", { status: 400 });
  const code = randomToken();
  const db = await getD1();
  await db
    .prepare(
      "INSERT INTO mcp_oauth_codes (code_hash, user_id, client_id, redirect_uri, code_challenge, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(
      await hashToken(code),
      user.id,
      params.clientId,
      params.redirectUri,
      params.challenge,
      Date.now() + 5 * 60000,
    )
    .run();
  const dest = new URL(params.redirectUri);
  dest.searchParams.set("code", code);
  if (params.state) dest.searchParams.set("state", params.state);
  return NextResponse.redirect(dest);
}
