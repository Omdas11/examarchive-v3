/**
 * ExamArchive Service Worker (v2, 2026-12-12)
 *
 * v1 cached every HTML page forever in "examarchive-v1" with no
 * invalidation, and its fetch handler could resolve to undefined —
 * one stale worker left Om's Brave on a blank page while the site
 * was fine. v2 fixes that:
 * - Dynamic HTML is NEVER cached. Navigations are network-only, so
 *   a page can never be served stale from the service worker.
 * - Only static assets are cached (/_next/static, branding, logos,
 *   images, manifest), cache-first, in a versioned cache.
 * - Activate deletes every older cache (including examarchive-v1),
 *   so existing users self-heal on their next visit: the browser
 *   fetches this new sw.js, installs it, and the old HTML cache is
 *   wiped.
 * - Every respondWith path resolves to a real Response — never
 *   undefined. Offline navigations get a plain offline page.
 * - API/auth routes are untouched (network only).
 */

const CACHE_NAME = "examarchive-static-v2";

// Static assets only — no HTML pages.
const PRECACHE_ASSETS = [
  "/branding/logo.png",
  "/og-image.png",
  "/manifest.json",
];

// Install: pre-cache static assets, take over immediately.
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .catch(() => {})
  );
  self.skipWaiting();
});

// Activate: delete every cache that is not the current static cache
// (this is what wipes the stale v1 HTML cache), then claim clients.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isStaticAsset(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/branding/") ||
    url.pathname.startsWith("/logos/") ||
    url.pathname === "/manifest.json" ||
    url.pathname === "/favicon.ico" ||
    /\.(png|jpg|jpeg|svg|gif|webp|ico|woff2?)$/.test(url.pathname)
  );
}

function offlineResponse() {
  return new Response(
    "<!doctype html><html><head><meta charset=utf-8>" +
      "<meta name=viewport content='width=device-width,initial-scale=1'>" +
      "<title>Offline — ExamArchive</title></head><body " +
      "style='font-family:sans-serif;text-align:center;padding:3rem 1rem'>" +
      "<h1>You are offline</h1><p>ExamArchive needs a connection to " +
      "load this page. Reconnect and try again.</p></body></html>",
    {
      status: 503,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    }
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Non-GET and cross-origin: browser default.
  if (request.method !== "GET" || url.origin !== self.location.origin) {
    return;
  }

  // API/auth: network only, never intercepted.
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) {
    return;
  }

  // Static assets: cache-first, fill cache on miss. Always a Response.
  if (isStaticAsset(url)) {
    event.respondWith(
      caches
        .match(request)
        .then((cached) => {
          if (cached) return cached;
          return fetch(request).then((response) => {
            if (response.ok) {
              const clone = response.clone();
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(request, clone))
                .catch(() => {});
            }
            return response;
          });
        })
        .catch(
          () =>
            new Response("Offline", {
              status: 504,
              headers: { "Content-Type": "text/plain" },
            })
        )
    );
    return;
  }

  // Everything else (HTML pages, RSC, downloads): network-only.
  // No HTML is ever written to a cache, so nothing can go stale.
  // On network failure, navigations get a real offline page.
  event.respondWith(
    fetch(request).catch(() => {
      if (request.mode === "navigate") return offlineResponse();
      return new Response("Offline", {
        status: 504,
        headers: { "Content-Type": "text/plain" },
      });
    })
  );
});
