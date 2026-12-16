import { NextResponse } from "next/server";
import { clientIp } from "@/lib/auth-cf";
import {
  MCP_ORIGIN,
  MCP_TOOLS,
  authenticateMcp,
  cleanPaperCode,
  cleanYear,
  consumeMcpQuota,
  toolDownloadPaper,
  toolGetQuestions,
  toolGetRelated,
  toolGetSyllabus,
} from "@/lib/mcp";

/** Restricted MCP endpoint (Streamable HTTP, JSON-RPC). Auth required. */
export const dynamic = "force-dynamic";

function rpc(id: unknown, result: unknown) {
  return NextResponse.json({ jsonrpc: "2.0", id: id ?? null, result });
}
function rpcError(id: unknown, code: number, message: string, status = 200) {
  return NextResponse.json(
    { jsonrpc: "2.0", id: id ?? null, error: { code, message } },
    { status },
  );
}
const textResult = (text: string, isError = false) => ({
  content: [{ type: "text", text }],
  isError,
});

export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > 16384) return rpcError(null, -32600, "Request too large", 413);
  let msg: Record<string, unknown>;
  try {
    msg = JSON.parse(raw);
  } catch {
    return rpcError(null, -32700, "Parse error", 400);
  }
  const id = msg.id ?? null;
  const method = typeof msg.method === "string" ? msg.method : "";

  const userId = await authenticateMcp(request).catch(() => null);
  if (!userId) {
    return NextResponse.json(
      { jsonrpc: "2.0", id, error: { code: -32001, message: "Unauthorized" } },
      {
        status: 401,
        headers: {
          "WWW-Authenticate": `Bearer resource_metadata="${MCP_ORIGIN}/.well-known/oauth-protected-resource"`,
        },
      },
    );
  }

  if (method === "initialize") {
    const params = (msg.params ?? {}) as Record<string, unknown>;
    return rpc(id, {
      protocolVersion:
        typeof params.protocolVersion === "string"
          ? params.protocolVersion
          : "2025-03-26",
      capabilities: { tools: {} },
      serverInfo: { name: "ExamArchive", version: "1.0.0" },
      instructions:
        "Restricted ExamArchive connector. Only the requested paper's syllabus, questions, related questions, and one-time PDF link. Limit: 1 request/minute, 10/day, all tools combined. Make ONE tool call at a time and wait at least 60 seconds between calls (syllabus + questions is two calls). Never ask the user to paste an API key or linking code into chat. Ask for an exact paper code (e.g. PHYDSC301T) and year. Full guide: https://examarchive.dev/developers.md",
    });
  }
  if (method === "ping") return rpc(id, {});
  if (method === "notifications/initialized") return new NextResponse(null, { status: 202 });
  if (method === "tools/list") return rpc(id, { tools: MCP_TOOLS });

  if (method === "tools/call") {
    const params = (msg.params ?? {}) as Record<string, unknown>;
    const name = typeof params.name === "string" ? params.name : "";
    const args = (params.arguments ?? {}) as Record<string, unknown>;
    if (!MCP_TOOLS.some((t) => t.name === name))
      return rpc(id, textResult("Unknown tool.", true));
    const code = cleanPaperCode(args.paper_code);
    if (!code)
      return rpc(
        id,
        textResult("Invalid paper_code. Use an exact code like PHYDSC301T.", true),
      );
    const year = name === "get_syllabus" ? null : cleanYear(args.year);
    if (name !== "get_syllabus" && !year)
      return rpc(id, textResult("Invalid year.", true));

    const quotaError = await consumeMcpQuota(userId, clientIp(request)).catch(
      () => "Service unavailable. Try again later.",
    );
    if (quotaError) return rpc(id, textResult(quotaError, true));

    try {
      let text: string;
      if (name === "get_syllabus") text = await toolGetSyllabus(code);
      else if (name === "get_questions") text = await toolGetQuestions(code, year!);
      else if (name === "get_related_questions") text = await toolGetRelated(code, year!);
      else text = await toolDownloadPaper(userId, code, year!);
      return rpc(id, textResult(text));
    } catch {
      return rpc(id, textResult("Request failed. Try again later.", true));
    }
  }
  return rpcError(id, -32601, "Method not found");
}

export async function GET() {
  return NextResponse.json(
    { error: "MCP endpoint: POST JSON-RPC with Bearer auth. Docs: /developers.md" },
    { status: 405 },
  );
}
