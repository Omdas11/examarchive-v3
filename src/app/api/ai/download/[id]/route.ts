/**
 * GET /api/ai/download/[id] — re-download a generated PDF from R2.
 *
 * This closes the old "PDF exists only as the download response" gap:
 * every generation is stored at ai-notes/<userId>/<generationId>.pdf in
 * the `PAPERS` R2 bucket, and its owner (or the founder) can fetch it
 * again here any time. The ai_generations row must be 'done' with an
 * r2_key; anything else is a 404 (no existence oracle for other users'
 * generations).
 */
import { NextResponse, type NextRequest } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1, getPapersBucket } from "@/lib/d1";
import { getGenerationById, ticketPdfFileName } from "@/lib/ai-ticket-generation";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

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
  const generation = await getGenerationById(db, generationId);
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
  const fileName = ticketPdfFileName({
    kind: generation.kind === "solved" ? "solved" : "notes",
    paperCode: generation.paper_code,
  });
  const encodedFileName = encodeURIComponent(fileName);
  return new NextResponse(pdfBytes, {
    headers: {
      "Content-Type": "application/pdf",
      "Cache-Control": "private, max-age=3600",
      "Content-Disposition": `attachment; filename="${fileName}"; filename*=UTF-8''${encodedFileName}`,
    },
  });
}
