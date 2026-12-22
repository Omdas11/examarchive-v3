import { type NextRequest, NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { CF_SESSION_COOKIE, getServerUser } from "@/lib/auth-cf";
import { isModerator } from "@/lib/roles";
import { isValidSignedPdfDownloadToken } from "@/lib/pdf-download-link";
import { verifyTurnstileDownloadToken } from "@/lib/turnstile";
import { getD1, type PaperFileRef, getPaperByFileId, getPapersBucket } from "@/lib/d1";
import { isAllowedChatbot, isBot } from "@/lib/bot-check";

export const dynamic = "force-dynamic";

// Only a validated session identifies the reader. Do not attribute a PDF to
// the issuer of a shared URL, record access tokens, or delay the response.
async function recordResponse(paper: PaperFileRef, download: boolean) {
  const user = await getServerUser();
  if (!user) return;
  const db = await getD1();
  const now = Date.now();
  const action = download ? "download" : "view";
  const id = JSON.stringify([user.id, action, paper.paperId, Math.floor(now / 60000)]);
  await db.prepare(`INSERT OR IGNORE INTO user_activity
    (id,user_id,action,scope,title,href,paper_ref,created_at)
    VALUES (?,?,?,'paper',?,?,?,?)`).bind(id, user.id, action, paper.paperName || paper.courseCode,
      "/paper/" + encodeURIComponent(paper.paperId), paper.paperId, now).run();
}

/**
 * Friendly page for the allowed chatbots (Google, Gemini, Claude, ChatGPT)
 * when they try to download a PDF. Bots are blocked from downloading; the
 * message tells the person to visit the link on examarchive.dev instead.
 */
function botDownloadBlockedPage(): NextResponse {
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Bots cannot download PDFs — ExamArchive</title><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="font-family: system-ui, sans-serif; max-width: 560px; margin: 48px auto; padding: 0 16px; line-height: 1.6;"><h1>Please visit the link instead</h1><p>Bots are blocked from downloading PDFs on ExamArchive. If you are a person, please visit <a href="https://examarchive.dev">examarchive.dev</a> to view and download this paper.</p><p><a href="https://examarchive.dev">Go to examarchive.dev</a></p></body></html>`;
  return new NextResponse(html, {
    status: 403,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

function sanitizeDownloadFilename(name: string): string {
  const trimmed = name.trim();
  const safe = trimmed.replace(/[\r\n"]/g, "").replace(/[/\\:*?<>|]/g, "_");
  return safe.length > 0 ? safe : "examarchive.pdf";
}

/** File name for the download: the base name of the R2 object key. */
function fileNameFromKey(fileKey: string): string {
  const base = fileKey.split("/").pop() || "";
  return sanitizeDownloadFilename(base || "examarchive.pdf");
}

/**
 * GET /api/files/papers/[fileId]
 *
 * Serves a paper PDF from Cloudflare R2 (no Appwrite on this path).
 *
 * Flow: D1 `papers` lookup by `file_id` -> R2 object by `file_key`
 * (`papers/<filename>`) -> PDF bytes, inline for View, attachment for
 * `download=1`.
 *
 * Requires either:
 * - a valid Turnstile download token (`ctoken`, issued after passing the
 *   Cloudflare Turnstile check), or
 * - a valid HMAC-signed download token generated for email delivery links, or
 * - a logged-in moderator/founder session (admin pages open the original
 *   PDF with no human check).
 *
 * NOTE: a bare logged-in session is NOT enough — the Turnstile gate
 * applies to logged-in users too, so a bot with an account cannot
 * bulk-download. The download buttons always supply a `ctoken`. Guests
 * with a valid `ctoken` get the PDF with no login required (auth is
 * deferred). `getServerUser` is only consulted on the failure path, to
 * decide between redirect-to-login (guest) and 403 (logged-in) — it is
 * never called on the serving path, so a guest download costs no
 * Appwrite calls at all. (Admins are the exception: their role is checked
 * up front so the admin pages can link the original PDF directly.)
 *
 * Deliberately NOT ported (Cloudflare phase): the download watermark
 * (lib/pdf-watermark reads a font file from disk with node:fs — not
 * available on Workers), download counters (read-only for now), and the
 * AI markdown / Gotenberg render path (those fileIds are not in the
 * papers table, so they 404 here).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ fileId: string }> },
) {
  const { fileId } = await params;

  if (!fileId) {
    return new NextResponse("Missing file ID", { status: 400 });
  }

  // Bots are blocked from downloading PDFs. The allowed chatbots (Google,
  // Gemini, Claude, ChatGPT) get a friendly message telling the person to
  // visit the link instead; every other bot gets a plain 403. This runs
  // before any auth/database work so bot hits cost no database reads.
  const userAgent = request.headers.get("user-agent") || "";
  if (isBot(userAgent)) {
    if (isAllowedChatbot(userAgent)) {
      return botDownloadBlockedPage();
    }
    return new NextResponse("Forbidden: bots cannot download PDFs.", {
      status: 403,
    });
  }

  const signedUserId = request.nextUrl.searchParams.get("uid") || "";
  const signedExpires = request.nextUrl.searchParams.get("exp") || "";
  const signedToken = request.nextUrl.searchParams.get("token") || "";
  // Both token checks are pure HMAC (no I/O) — run them FIRST. The
  // session check below costs a SHA-256 plus two D1 reads for a signed-in
  // user, so it must not run on the common path: a download carrying a
  // valid Turnstile token (the normal gate flow) should not pay for
  // session validation before a single byte is served.
  const hasValidSignedToken = isValidSignedPdfDownloadToken({
    fileId,
    userId: signedUserId,
    expires: signedExpires,
    token: signedToken,
  });

  // A download needs a Turnstile token (`ctoken`, issued after passing
  // the Turnstile check) or a signed token (AI-generated PDF links). A
  // bare session is NOT enough — the Turnstile gate applies to logged-in
  // users too. The download buttons always supply a `ctoken`.
  const turnstileToken = request.nextUrl.searchParams.get("ctoken") || "";
  const hasValidTurnstileToken = verifyTurnstileDownloadToken({
    fileId,
    token: turnstileToken,
  });

  // Admins open the original PDF straight from the admin pages — no human
  // check there. Moderators and the founder are trusted; the Turnstile gate
  // still applies to every other logged-in user and to guests. The session
  // is only consulted when neither token grants access (admin bypass, and
  // to decide between redirect-to-login and 403 on the failure path).
  let adminUser: Awaited<ReturnType<typeof getServerUser>> = null;
  let isAdminBypass = false;
  if (!hasValidSignedToken && !hasValidTurnstileToken) {
    adminUser = await getServerUser();
    isAdminBypass = !!adminUser && isModerator(adminUser.role);
  }
  if (!hasValidSignedToken && !hasValidTurnstileToken && !isAdminBypass) {
    if (!adminUser) {
      // Redirect unauthenticated visitors to the login page instead of
      // returning a raw 401 so the browser navigates to sign-in when the
      // PDF is opened in a new tab.
      return NextResponse.redirect(new URL("/login", request.url));
    }
    return new NextResponse(
      "Please complete the human check to download. Use the Download button on the paper page.",
      { status: 403 },
    );
  }

  const requestedDownload = request.nextUrl.searchParams.get("download") === "1";
  // A download is: an HMAC-signed link (always a download), an explicit
  // download=1 request backed by a valid Turnstile token, or an admin
  // requesting download=1. Without download=1 the file is served inline
  // so the browser shows it in its PDF viewer (the "View" action).
  const shouldDownload =
    hasValidSignedToken ||
    (hasValidTurnstileToken && requestedDownload) ||
    (isAdminBypass && requestedDownload);

  try {
    // Direct (uncached) D1 lookup: the file_id -> file_key mapping is
    // being populated right now, so a cached read could serve a stale miss.
    const paper = await getPaperByFileId(fileId);
    if (!paper || !paper.fileKey) {
      return new NextResponse("Paper not found", { status: 404 });
    }

    const bucket = await getPapersBucket();
    const object = await bucket.get(paper.fileKey);
    if (!object) {
      return new NextResponse("Paper not found", { status: 404 });
    }

    // Stream the R2 object straight to the client. The old code did
    // `await object.arrayBuffer()` first, buffering the whole PDF in
    // memory — no byte was sent until the entire file was read, so a
    // 1.7 MB paper stalled PDF viewers on "Loading PDF..." (and burned
    // Worker CPU/memory) before anything rendered. `object.body` is a
    // ReadableStream, so the first byte goes out immediately and the
    // rest follows. Content-Length from `object.size` lets viewers show
    // progress and a total size instead of loading forever.
    const fileName = fileNameFromKey(paper.fileKey);
    const encodedFileName = encodeURIComponent(fileName);
    const headers: Record<string, string> = {
      "Content-Type": "application/pdf",
      "Cache-Control": "private, max-age=3600",
      "Content-Length": String(object.size),
      "Content-Disposition": shouldDownload
        ? `attachment; filename="${fileName}"; filename*=UTF-8''${encodedFileName}`
        : "inline",
    };
    const response = new NextResponse(object.body ?? await object.arrayBuffer(), { headers });
    if (request.cookies.has(CF_SESSION_COOKIE) && !request.headers.has("range")) {
      try {
        const { ctx } = await getCloudflareContext({ async: true });
        ctx.waitUntil(recordResponse(paper, shouldDownload).catch(() => undefined));
      } catch { /* Activity history is optional. */ }
    }
    return response;
  } catch (err: unknown) {
    console.error("[api/files/papers] Error fetching paper from R2:", err);
    return new NextResponse("Failed to fetch paper", { status: 500 });
  }
}
