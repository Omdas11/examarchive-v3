import { DEVELOPERS_MD } from "@/lib/developers-md";

/** Raw Markdown MCP docs for AI assistants: /developers.md */
export const dynamic = "force-static";

export function GET() {
  return new Response(DEVELOPERS_MD, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
