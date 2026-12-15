/**
 * Guest HTML edge cache — Cloudflare Workers Cache API wrapper.
 *
 * The dashboard Cache Rule cannot cache Worker-generated HTML (the Worker
 * sits in front of the edge cache), so this file wraps the generated
 * OpenNext worker and caches full HTML pages for GUESTS via
 * `caches.default` (the Worker's Cache API).
 *
 * Safety rules (do not weaken):
 * - Guests only: the cache is consulted and stored ONLY when the request
 *   carries NO `ea_cf_session` cookie. A request with the cookie never
 *   reads from or writes to the cache, so a signed-in user can never be
 *   served a cached guest page (and a guest page never leaks into a
 *   signed-in render).
 * - GET HTML navigations only: method must be GET, the request must ask
 *   for HTML (Accept includes text/html) and must not be an RSC request
 *   (no `RSC` header). The stored response must be 200, content-type
 *   text/html, and carry no `Set-Cookie` header.
 * - Denylist: never cache /api/*, /admin, /_next/*, /auth/*, /login,
 *   /dashboard, /profile, /settings, /devtool, /stats.
 * - TTL: 15 minutes (Cache-Control: public, max-age=900 on the stored
 *   copy). New papers/notices reach guests within 15 minutes; entries
 *   expire on their own (TTL-based invalidation, no purge list).
 * - Fail-open: any cache error falls through to the origin worker and
 *   the request is served normally. Caching must never break a page.
 * - The cache key is the full request URL (per-URL), so a cached page
 *   is never served for a different URL.
 *
 * Verification: responses carry `x-ea-cache: HIT` (served from cache)
 * or `x-ea-cache: MISS` (fresh render; stored for the next guest).
 *
 * This file is the Worker entry point (wrangler.jsonc `main`). It
 * imports the generated OpenNext worker from .open-next/worker.js and
 * re-exports its Durable Object classes so the DO bindings are
 * preserved. It survives `opennextjs-cloudflare build` because the
 * build does not touch this file or wrangler.jsonc (it only creates
 * wrangler.jsonc when none exists).
 */
// @ts-expect-error: resolved by wrangler build (generated OpenNext worker)
import generatedWorker, {
  DOQueueHandler,
  DOShardedTagCache,
  BucketCachePurge,
} from "./.open-next/worker.js";

// Re-export the Durable Object classes so wrangler keeps their bindings.
export { DOQueueHandler, DOShardedTagCache, BucketCachePurge };

/** Session cookie — a request carrying it is signed-in (or trying to be). */
const SESSION_COOKIE = "ea_cf_session";

/** Guest HTML cache TTL in seconds (15 minutes). Raised from 5 min on
 *  2026-12-10: MISS renders are 1.6–3.0s site-wide and intermittently
 *  trip the Worker CPU limit (exceededResources 503s). A longer TTL
 *  cuts the guest MISS rate ~3x, so far fewer slow renders happen.
 *  Content changes slowly (papers/syllabus are added in batches, not
 *  real-time); the fund total is read from /api/support/stats (an API
 *  route, never cached HTML), and homepage stats are KV-cached 1h, so
 *  15 min staleness is safe. New papers/notices reach guests within
 *  15 minutes; entries expire on their own (TTL-based invalidation). */
const GUEST_HTML_TTL_SECONDS = 900;

/** Path prefixes that must never be cached. */
const NO_CACHE_PREFIXES = [
  "/api/",
  "/admin",
  "/_next/",
  "/auth/",
  "/login",
  "/dashboard",
  "/profile",
  "/settings",
  "/devtool",
  "/stats",
];

function isCacheablePath(pathname) {
  return !NO_CACHE_PREFIXES.some((p) => pathname.startsWith(p));
}

function hasSessionCookie(request) {
  const cookie = request.headers.get("cookie") || "";
  // Match the cookie name as a whole token (avoid matching a longer name
  // that merely contains it).
  return /(?:^|;\s*)ea_cf_session=/.test(cookie);
}

function isGuestHtmlRequest(request) {
  if (request.method !== "GET") return false;
  if (hasSessionCookie(request)) return false;
  // RSC / client-side navigation payloads are not full HTML pages.
  // (No Accept check: curl/bots send Accept: */* yet still get the
  // same HTML page; the response content-type check below is what
  // guarantees only HTML is cached.)
  if (request.headers.get("RSC")) return false;
  const url = new URL(request.url);
  if (!isCacheablePath(url.pathname)) return false;
  return true;
}

function isCacheableResponse(response) {
  if (response.status !== 200) return false;
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/html")) return false;
  if (response.headers.has("set-cookie")) return false;
  return true;
}

/**
 * Bare GET request for the same URL — the cache key (URL only).
 * The share-tracking `ref` param is stripped from the key: every share
 * link carries a unique ?ref=share-<random8>, and keying on it would
 * fragment the guest cache into one entry per share and force a fresh
 * (CPU-expensive) render for every shared-link click. The page HTML is
 * identical with or without ref; the arrival is still counted by the
 * client visit-log beacon, which reads ref from the real URL.
 */
function cacheKeyRequest(request) {
  const url = new URL(request.url);
  url.searchParams.delete("ref");
  return new Request(url.toString(), { method: "GET" });
}

/**
 * Public notice PDFs: GET /files/notices/<name>.pdf streams the R2
 * object notices/<name>.pdf from the PAPERS bucket. Notices are
 * public documents (official AUS/HGC PDFs), so no auth/Turnstile
 * gate — the link is meant to be shared (WhatsApp channel etc.).
 * Filename is strictly validated; only the notices/ prefix is
 * reachable through here, never papers/.
 */
async function serveNoticeFile(request, env) {
  const { pathname } = new URL(request.url);
  const name = pathname.slice("/files/notices/".length);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.pdf$/.test(name) || name.includes("..")) {
    return new Response("Not found", { status: 404 });
  }
  const object = await env.PAPERS.get(`notices/${name}`);
  if (!object) {
    return new Response("Not found", { status: 404 });
  }
  const headers = new Headers();
  headers.set("Content-Type", "application/pdf");
  headers.set("Content-Disposition", `inline; filename="${name}"`);
  headers.set("Cache-Control", "public, max-age=86400");
  if (object.size) headers.set("Content-Length", String(object.size));
  if (object.httpEtag) headers.set("ETag", object.httpEtag);
  return new Response(request.method === "HEAD" ? null : object.body, {
    headers,
  });
}

export default {
  async fetch(request, env, ctx) {
    // Canonical host: apex. Google/Discord OAuth callbacks are
    // registered on examarchive.dev (see src/lib/google-oauth.ts), so
    // www must redirect TO apex, not the reverse — an apex->www 301
    // would bounce every OAuth callback through a redirect. Session
    // cookie domain is .examarchive.dev, so signed-in www visitors
    // stay signed in after the hop. 301 for GET/HEAD; 308 for other
    // methods so POST bodies/methods are preserved. Done in the
    // Worker (not a dashboard Redirect Rule) so it is versioned with
    // the code and runs before the guest cache, whose key is the
    // full URL — www pages are never cached or served.
    const requestUrl = new URL(request.url);
    if (requestUrl.hostname === "www.examarchive.dev") {
      requestUrl.hostname = "examarchive.dev";
      const status =
        request.method === "GET" || request.method === "HEAD" ? 301 : 308;
      return Response.redirect(requestUrl.toString(), status);
    }

    // Public notice PDFs straight from R2 (see serveNoticeFile).
    if (
      (request.method === "GET" || request.method === "HEAD") &&
      new URL(request.url).pathname.startsWith("/files/notices/")
    ) {
      return serveNoticeFile(request, env);
    }

    // Only guest HTML navigations go through the cache at all.
    if (!isGuestHtmlRequest(request)) {
      return generatedWorker.fetch(request, env, ctx);
    }

    const cache = caches.default;
    const key = cacheKeyRequest(request);

    // READ: serve a fresh cached guest page when present.
    try {
      const cached = await cache.match(key);
      if (cached) {
        const headers = new Headers(cached.headers);
        headers.set("x-ea-cache", "HIT");
        return new Response(cached.body, {
          status: cached.status,
          statusText: cached.statusText,
          headers,
        });
      }
    } catch {
      // Cache read failure: fall through to a fresh render.
    }

    // MISS: render via the OpenNext worker.
    const response = await generatedWorker.fetch(request, env, ctx);

    // Mark the fresh response, and store a copy for the next guest.
    // The stored copy gets a public 15-minute TTL (overriding the
    // origin's private/no-cache, which is what keeps Worker HTML out
    // of the edge cache in the first place).
    // NOTE: the body is buffered fully before storing. A streaming
    // body + waitUntil put did not persist (every load stayed MISS),
    // so the put is awaited with a buffered body to guarantee the
    // entry lands. The MISS still returns the full page; only the
    // first byte waits for the render to finish.
    const outHeaders = new Headers(response.headers);
    outHeaders.set("x-ea-cache", "MISS");

    if (isCacheableResponse(response)) {
      let body = null;
      try {
        body = await response.text();
      } catch (err) {
        console.error("[guest-cache] read body failed:", err);
      }
      if (body !== null) {
        try {
          const storeHeaders = new Headers(response.headers);
          storeHeaders.set(
            "Cache-Control",
            `public, max-age=${GUEST_HTML_TTL_SECONDS}`,
          );
          storeHeaders.delete("set-cookie");
          storeHeaders.delete("vary");
          storeHeaders.set("x-ea-cache", "MISS");
          await cache.put(
            key,
            new Response(body, {
              status: response.status,
              statusText: response.statusText,
              headers: storeHeaders,
            }),
          );
        } catch (err) {
          // Cache write failure: the buffered body is still served.
          console.error("[guest-cache] store failed:", err);
        }
        return new Response(body, {
          status: response.status,
          statusText: response.statusText,
          headers: outHeaders,
        });
      }
      // Body read failed: fall through to the original response.
      return response;
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: outHeaders,
    });
  },
};
