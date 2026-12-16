import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
export async function GET() {
  return NextResponse.json({
    resource: "https://examarchive.dev/mcp",
    authorization_servers: ["https://examarchive.dev"],
    bearer_methods_supported: ["header"],
    scopes_supported: ["mcp"],
  });
}
