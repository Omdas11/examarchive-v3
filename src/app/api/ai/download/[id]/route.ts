/**
 * GET /api/ai/download/[id] — archived download only.
 *
 * AI Notes generation was removed 2026-12-15, but PDFs generated before
 * that are archived untouched in R2 (ai_generations rows kept as-is).
 * The owner (or the founder) can still re-download their own file; the
 * row must be 'done' with an r2_key, anything else is a 404 (no
 * existence oracle for other users' files). No new generation happens
 * here or anywhere else.
 */
import { NextResponse, type NextRequest } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1, getPapersBucket } from "@/lib/d1";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

interface ArchivedGenerationRow {
  id: string;
  user_id: string;
  kind: string;
  paper_code: string;
  r2_key: string | null;
  status: string;
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ error: "Login required." }, { status: 401 });
  }
  const { id } = await params;
  const generationId = (id ?? "").trim();
  if (!generationId) {
    return NextResponse.json({ error: "Generation not found." }, { status: 404 });
  }

  const db = await getD1();
  const generation = await db
    .prepare(
      "SELECT id, user_id, kind, paper_code, r2_key, status " +
        "FROM ai_generations WHERE id = ? LIMIT 1",
    )
    .bind(generationId)
    .first<ArchivedGenerationRow>();
  if (
    !generation ||
    generation.status !== "done" ||
    !generation.r2_key ||
    (generation.user_id !== user.id && user.role !== "founder")
  ) {
    return NextResponse.json({ error: "Generation not found." }, { status: 404 });
  }

  const bucket = await getPapersBucket();
  const object = await bucket.get(generation.r2_key);
  if (!object) {
    return NextResponse.json({ error: "PDF not found." }, { status: 404 });
  }
  const pdfBytes = await object.arrayBuffer();
  const base =
    generation.kind === "solved"
      ? `solved-${generation.paper_code.toLowerCase()}`
      : `ai-notes-${generation.paper_code.toLowerCase()}`;
  const fileName = `${base.replace(/[^a-zA-Z0-9._-]/g, "_")}.pdf`;
  const encodedFileName = encodeURIComponent(fileName);
  return new NextResponse(pdfBytes, {
    headers: {
      "Content-Type": "application/pdf",
      "Cache-Control": "private, max-age=3600",
      "Content-Disposition": `attachment; filename="${fileName}"; filename*=UTF-8''${encodedFileName}`,
    },
  });
}
