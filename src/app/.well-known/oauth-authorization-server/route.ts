import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
export async function GET() {
  return NextResponse.json({
    issuer: "https://examarchive.dev",
    authorization_endpoint: "https://examarchive.dev/api/mcp/oauth/authorize",
    token_endpoint: "https://examarchive.dev/api/mcp/oauth/token",
    registration_endpoint: "https://examarchive.dev/api/mcp/oauth/register",
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["mcp"],
    authorization_response_iss_parameter_supported: true,
  });
}
