import { NextResponse } from "next/server";
import { getD1, getPapersBucket } from "@/lib/d1";
import { hashToken } from "@/lib/auth-cf";
export const dynamic = "force-dynamic";

/** One-time MCP download: first successful GET burns the token. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_\-]{20,100}$/.test(token))
    return NextResponse.json({ error: "Link expired or already used." }, { status: 410 });
  const db = await getD1();
  const now = Date.now();
  const hash = await hashToken(token);
  const row = await db
    .prepare(
      `SELECT t.paper_id, p.file_key, p.course_code, p.year
       FROM mcp_download_tokens t JOIN papers p ON p.id = t.paper_id
       WHERE t.token_hash = ? AND t.used_at IS NULL AND t.expires_at > ? AND p.approved = 1
       LIMIT 1`,
    )
    .bind(hash, now)
    .first<Record<string, unknown>>();
  if (!row?.file_key)
    return NextResponse.json({ error: "Link expired or already used." }, { status: 410 });
  // Atomic burn: only one concurrent request wins.
  const burn = await db
    .prepare(
      "UPDATE mcp_download_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?",
    )
    .bind(now, hash, now)
    .run();
  if (!burn.meta.changes)
    return NextResponse.json({ error: "Link expired or already used." }, { status: 410 });
  const bucket = await getPapersBucket();
  const obj = await bucket.get(String(row.file_key));
  if (!obj)
    return NextResponse.json({ error: "File unavailable." }, { status: 404 });
  return new Response(obj.body, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${row.course_code}-${row.year}.pdf"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
