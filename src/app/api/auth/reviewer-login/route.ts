import { NextResponse } from "next/server";
import {
  CF_SESSION_COOKIE,
  checkAuthRateLimit,
  clientIp,
  createSession,
  sessionCookieOptions,
} from "@/lib/auth-cf";
import { isHttpsRequest, safeRedirect } from "@/lib/google-oauth";
import {
  ensureReviewerUser,
  verifyReviewerCredentials,
} from "@/lib/reviewer-login";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/reviewer-login — reviewer demo account sign-in
 * (OpenAI plugin review). Same session cookie as Google login, so the
 * MCP OAuth consent flow works unchanged. Generic errors only.
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const form = await request.formData().catch(() => null);
  const email = String(form?.get("email") ?? "");
  const password = String(form?.get("password") ?? "");
  const redirect = safeRedirect(
    typeof form?.get("redirect") === "string"
      ? (form.get("redirect") as string)
      : null,
  );
  const back = (error: string) =>
    NextResponse.redirect(
      new URL(
        `/reviewer-login?error=${error}${
          redirect !== "/"
            ? `&redirect=${encodeURIComponent(redirect)}`
            : ""
        }`,
        url.origin,
      ),
      303,
    );

  if (!(await checkAuthRateLimit(clientIp(request), "reviewer-login"))) {
    return back("rate_limit");
  }
  const ok = await verifyReviewerCredentials(email, password).catch(
    () => false,
  );
  if (!ok) return back("invalid");

  const userId = await ensureReviewerUser();
  const token = await createSession(userId);
  const response = NextResponse.redirect(
    new URL(redirect === "/" ? "/profile" : redirect, url.origin),
    303,
  );
  response.cookies.set(
    CF_SESSION_COOKIE,
    token,
    sessionCookieOptions(isHttpsRequest(request), url.hostname),
  );
  return response;
}
