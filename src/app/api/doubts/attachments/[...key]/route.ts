import { NextRequest, NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getPapersBucket } from "@/lib/d1";

export const dynamic = "force-dynamic";

function sanitizeFileName(name: string): string {
  const safe = name.replace(/[\r\n"]/g, "").replace(/[/\\:*?<>|]/g, "_");
  return safe.length > 0 ? safe : "attachment";
}

/**
 * GET /api/doubts/attachments/[...key] — stream an attachment from the
 * PAPERS R2 bucket (signed-in only). The key must start with 'doubts/'.
 * Content-Type comes from the stored object metadata; images are served
 * inline, PDFs as an attachment. 404 when the object is missing.
 * Pages link here — never to a raw R2 URL.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ key: string[] }> },
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ error: "Login required." }, { status: 401 });
  }
  const { key: segments } = await params;
  const key = (segments ?? []).join("/");

  if (
    !key.startsWith("doubts/") ||
    segments.some((s) => s === "" || s === "." || s === "..")
  ) {
    return NextResponse.json(
      { error: "Invalid attachment key." },
      { status: 400 },
    );
  }

  try {
    const bucket = await getPapersBucket();
    const object = await bucket.get(key);
    if (!object) {
      return NextResponse.json(
        { error: "Attachment not found." },
        { status: 404 },
      );
    }

    const contentType =
      object.httpMetadata?.contentType ?? "application/octet-stream";
    const fileName = sanitizeFileName(
      segments[segments.length - 1] ?? "attachment",
    );
    const encodedFileName = encodeURIComponent(fileName);
    const disposition =
      contentType === "application/pdf"
        ? `attachment; filename="${fileName}"; filename*=UTF-8''${encodedFileName}`
        : "inline";

    return new NextResponse(object.body, {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": disposition,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    console.error("[api/doubts/attachments] GET failed:", err);
    return NextResponse.json(
      { error: "Could not load the attachment. Please try again." },
      { status: 500 },
    );
  }
}
