import { NextResponse, type NextRequest } from "next/server";
import { syllabusDeptSlugForPaperCode } from "@/lib/syllabus-departments";
import { SYLLABUS_DISABLED, MAINTENANCE_MODE } from "@/lib/site-flags";
import paperIdRedirects from "@/data/paper-id-redirects.json";

/** Name of the cookie that stores the Cloudflare session token (auth-cf). */
const SESSION_COOKIE = "ea_cf_session";

/** Routes that require an authenticated session. */
const PROTECTED_PATHS = [
  // App routes
  "/dashboard",
  "/admin",
  "/profile",
  "/settings",
  "/devtool",
  "/stats",
  // NOTE: /paper/[id] detail pages are intentionally public (SEO + sharing).
  // The PDF itself stays gated: /api/files/papers requires a session or a
  // signed token. (The hCaptcha gate was removed 2026-11-14.)
  // NOTE: /ai-content redirects to /notes below (AI Notes removed
  // 2026-12-15); the remaining /api/ai routes (chat, archived download)
  // stay gated.
  // NOTE: /store is intentionally NOT protected here — while the store is
  // closed anyone can see it. When the store reopens, the page
  // itself redirects logged-out users to /login.
  // API routes
  // NOTE: /api/admin and /api/devtool routes were deleted 2026-11-19
  // (dead Appwrite code — the admin actions need a D1 rebuild if wanted).
  "/api/upload",
  "/api/ai",
];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Maintenance mode (MAINTENANCE_MODE in src/lib/site-flags.ts): the site
  // is down while we move to Cloudflare (Appwrite reads exhausted
  // 2026-11-18). Rewrite every page to /maintenance so visitors see the
  // notice and the email signup instead of errors. HTTP 503 + Retry-After
  // so search engines retry later instead of deindexing. /maintenance
  // itself is excluded (it must render), and static assets are already
  // excluded by the matcher. TEMPORARY: set the flag to false to bring
  // the site back.
  if (MAINTENANCE_MODE && pathname !== "/maintenance") {
    const url = request.nextUrl.clone();
    url.pathname = "/maintenance";
    return NextResponse.rewrite(url, {
      status: 503,
      headers: { "Retry-After": "86400" },
    });
  }

  // Syllabus temporarily disabled (SYLLABUS_DISABLED in
  // src/lib/site-flags.ts): not all 517 syllabus papers are verified
  // yet. Let the /syllabus* page render (it shows the "temporarily
  // unavailable" message inside the normal site layout) but answer with
  // HTTP 503 so search engines retry later instead of deindexing the
  // pages. TEMPORARY: set the flag to false to re-enable the syllabus.
  // Checked first, before the legacy syllabus redirects below, so even
  // old /syllabus/paper/<CODE> URLs get a 503 instead of a 308.
  // The syllabus subdomain's root ("/") is also a syllabus page (see the
  // rewrite below), so it gets the same 503 treatment while disabled.
  const isSyllabusSubdomain =
    request.nextUrl.hostname === "syllabus.examarchive.dev";
  if (
    SYLLABUS_DISABLED &&
    (pathname === "/syllabus" ||
      pathname.startsWith("/syllabus/") ||
      (isSyllabusSubdomain && pathname === "/"))
  ) {
    // next() lets the page render (it shows the "temporarily
    // unavailable" message inside the normal site layout); the status
    // init carries through to the final response.
    return NextResponse.next({
      status: 503,
      headers: { "Retry-After": "86400" },
    });
  }

  // Syllabus subdomain (syllabus.examarchive.dev): serve the syllabus
  // section as the site root. A REWRITE, not a redirect, so the URL
  // stays syllabus.examarchive.dev/ while rendering /syllabus.
  // /syllabus/* paths on this hostname need no rewrite — they already
  // render. examarchive.dev and www.examarchive.dev are untouched
  // (exact hostname match only).
  // Placed after the maintenance and SYLLABUS_DISABLED checks above so
  // those still apply first, and before the legacy redirects and the
  // protected-path check below, which then run against the rewritten
  // /syllabus path exactly as they would on examarchive.dev.
  if (isSyllabusSubdomain && pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/syllabus";
    return NextResponse.rewrite(url);
  }

  // /api/generate-notes was deleted (2026-11-17) to stop its uncached
  // full-collection scans burning the Appwrite read budget. Block the
  // path explicitly with 410 Gone so callers fail fast with a clear
  // error instead of a bare 404. TEMPORARY: restore the route from git
  // to re-enable it.
  if (pathname === "/api/generate-notes" || pathname.startsWith("/api/generate-notes/")) {
    return NextResponse.json(
      { error: "Note generation is temporarily unavailable." },
      { status: 410 },
    );
  }

  // AI Notes removed 2026-12-15: old page links land on the free notes
  // library (true HTTP 308 from middleware, before any rendering).
  if (pathname === "/ai-content" || pathname.startsWith("/ai-content/")) {
    const url = request.nextUrl.clone();
    url.pathname = "/notes";
    url.search = "";
    return NextResponse.redirect(url, 308);
  }

  // AI Notes generation APIs are gone for everyone (supporters and
  // admins included): 410 before the auth gate below, so guests and
  // signed-in users alike get 410, never a generation. The route files
  // are matching 410 stubs. Archived PDFs stay downloadable by their
  // owner via /api/ai/download; DB rows and files are untouched.
  const REMOVED_AI_PATHS = [
    "/api/ai/generate",
    "/api/ai/remake",
    "/api/ai/generate-pdf",
    "/api/ai/papers",
    "/api/ai/request-access",
    "/api/ai/status",
    "/api/ai/notify-completion",
    "/api/ai/webhook-completion",
  ];
  if (REMOVED_AI_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    return NextResponse.json(
      {
        error:
          "This feature has been removed. Papers, syllabi and notes are free in the archive.",
        code: "FEATURE_REMOVED",
      },
      { status: 410 },
    );
  }

  // Legacy syllabus paper URLs moved to /syllabus/paper/<department>/<CODE>.
  // Redirected HERE, not in the page: a redirect thrown from the page
  // renders after the shell streams, so Next.js downgrades it to a
  // client-side redirect (HTTP 200 + RSC payload) instead of a real 308.
  // Middleware runs before any rendering, so this is a true HTTP 308.
  const legacyPaper = pathname.match(/^\/syllabus\/paper\/([^/]+)$/);
  if (legacyPaper) {
    const code = decodeURIComponent(legacyPaper[1]).toUpperCase();
    const slug = syllabusDeptSlugForPaperCode(code);
    if (slug) {
      const url = request.nextUrl.clone();
      url.pathname = `/syllabus/paper/${slug}/${code}`;
      return NextResponse.redirect(url, 308);
    }
    // Unknown code prefix: fall through; the page renders a 404.
  }

  // Paper visited under the wrong department: same treatment.
  const nestedPaper = pathname.match(/^\/syllabus\/paper\/([^/]+)\/([^/]+)$/);
  if (nestedPaper) {
    const dept = nestedPaper[1];
    const code = decodeURIComponent(nestedPaper[2]).toUpperCase();
    const slug = syllabusDeptSlugForPaperCode(code);
    if (slug && slug !== dept) {
      const url = request.nextUrl.clone();
      url.pathname = `/syllabus/paper/${slug}/${code}`;
      return NextResponse.redirect(url, 308);
    }
  }

  // Old-project paper IDs (pre-migration, 2026-11-13) redirect permanently
  // to the new IDs. The migration gave every paper a new document ID, so
  // old /paper/<id> links (bookmarks, Google index, shared links) would
  // 404 without this map. Same reason as above: done here, not in the
  // page, so it is a true HTTP 308 instead of a client-side redirect.
  const paperPage = pathname.match(/^\/paper\/([^/]+)$/);
  if (paperPage) {
    const newId = (paperIdRedirects as Record<string, string>)[paperPage[1]];
    if (newId) {
      const url = request.nextUrl.clone();
      url.pathname = `/paper/${newId}`;
      return NextResponse.redirect(url, 308);
    }
    // Unknown ID: fall through; the page renders a 404.
  }

  // Check if the user has an active session cookie.
  const session = request.cookies.get(SESSION_COOKIE)?.value;

  // Redirect unauthenticated users away from protected routes.
  const isProtected = PROTECTED_PATHS.some((p) => pathname.startsWith(p));
  if (isProtected && !session) {
    // API routes must return JSON — never redirect them to an HTML login page,
    // because clients calling these endpoints expect JSON responses and cannot
    // parse an HTML redirect body.
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("redirect", pathname);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Run middleware on everything except static files and Next internals.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
