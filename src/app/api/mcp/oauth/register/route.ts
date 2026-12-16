import { NextResponse } from "next/server";
import { getD1 } from "@/lib/d1";
import { randomToken } from "@/lib/auth-cf";
export const dynamic = "force-dynamic";

/** OAuth dynamic client registration (public clients, PKCE only). */
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_client_metadata" }, { status: 400 });
  }
  const uris = body.redirect_uris;
  if (
    !Array.isArray(uris) ||
    uris.length < 1 ||
    uris.length > 5 ||
    !uris.every(
      (u) =>
        typeof u === "string" &&
        u.length <= 300 &&
        /^https:\/\/[a-z0-9.-]+(?::\d+)?\//i.test(u),
    )
  )
    return NextResponse.json({ error: "invalid_redirect_uri" }, { status: 400 });
  const clientId = `ea_${randomToken().slice(0, 24)}`;
  const name =
    typeof body.client_name === "string" ? body.client_name.slice(0, 80) : null;
  const db = await getD1();
  await db
    .prepare(
      "INSERT INTO mcp_oauth_clients (client_id, redirect_uris, client_name, created_at) VALUES (?, ?, ?, ?)",
    )
    .bind(clientId, JSON.stringify(uris), name, Date.now())
    .run();
  return NextResponse.json(
    {
      client_id: clientId,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      ...(name ? { client_name: name } : {}),
      redirect_uris: uris,
      scope: "mcp",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    { status: 201 },
  );
}
