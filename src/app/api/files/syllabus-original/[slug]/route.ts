import { type NextRequest, NextResponse } from "next/server";
import { getPapersBucket } from "@/lib/d1";
import { isAllowedChatbot, isBot } from "@/lib/bot-check";
import { ORIGINAL_SYLLABUS_PDFS } from "@/lib/original-syllabus-pdfs";

export const dynamic = "force-dynamic";

/**
 * GET /api/files/syllabus-original/[slug]?part=N
 *
 * Serves the original departmental FYUG syllabus PDF (recollected from
 * Assam University / affiliated-college sources) from R2. These are
 * public official documents, so no login/Turnstile gate; bots are
 * still blocked like every other PDF route. `part` selects among a
 * department's files (English is published in parts); default 0.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const files = ORIGINAL_SYLLABUS_PDFS[slug];
  if (!files?.length) {
    return NextResponse.json({ error: "No original syllabus PDF for this department." }, { status: 404 });
  }
  const part = Number(request.nextUrl.searchParams.get("part") ?? 0);
  const entry = Number.isInteger(part) ? files[part] : undefined;
  if (!entry) {
    return NextResponse.json({ error: "No such part." }, { status: 404 });
  }

  const userAgent = request.headers.get("user-agent") || "";
  if (isBot(userAgent)) {
    if (isAllowedChatbot(userAgent)) {
      return new NextResponse(
        `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Visit ExamArchive</title></head><body style="font-family:system-ui,sans-serif;max-width:560px;margin:48px auto;padding:0 16px;line-height:1.6;"><h1>Please visit the link instead</h1><p>Bots are blocked from downloading PDFs on ExamArchive. If you are a person, open <a href="https://examarchive.dev/syllabus/${slug}">the ${slug} syllabus page</a>.</p></body></html>`,
        { status: 403, headers: { "Content-Type": "text/html; charset=utf-8" } },
      );
    }
    return new NextResponse("Forbidden: bots cannot download PDFs.", { status: 403 });
  }

  try {
    const bucket = await getPapersBucket();
    const object = await bucket.get(`syllabus-original/${entry.file}`);
    if (!object) {
      return NextResponse.json({ error: "Original syllabus PDF not found." }, { status: 404 });
    }
    const download = request.nextUrl.searchParams.get("download") === "1";
    return new NextResponse(object.body ?? (await object.arrayBuffer()), {
      headers: {
        "Content-Type": "application/pdf",
        "Cache-Control": "public, max-age=86400",
        "Content-Length": String(object.size),
        "Content-Disposition": download
          ? `attachment; filename="examarchive-${entry.file}"`
          : "inline",
      },
    });
  } catch (err) {
    console.error("[api/files/syllabus-original] Error fetching PDF:", err);
    return NextResponse.json({ error: "Failed to fetch PDF." }, { status: 500 });
  }
}
