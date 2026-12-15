"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/**
 * VisitLogger — fire-and-forget page-view beacon for the site's own
 * visit log (see /api/log-visit). Mounted once in the root layout.
 *
 * Uses navigator.sendBeacon so logging never blocks navigation or
 * rendering. Fires on every client-side route change (pathname), plus
 * the initial page load. A ref guard prevents duplicate beacons for the
 * same path (e.g. React StrictMode double-effects in development).
 *
 * Note: only JavaScript-capable visitors are logged here — simple bots
 * that never run JS won't appear. GA4 remains the source for total
 * traffic; this log is for IP / session-level inspection.
 */
export default function VisitLogger() {
  const pathname = usePathname();
  const lastLogged = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname || lastLogged.current === pathname) return;
    lastLogged.current = pathname;
    // Share-link arrivals: keep a validated ?ref=share-<random8> token in
    // the logged path so shared-paper clicks can be counted in aggregate
    // from visit_logs (path LIKE '%?ref=share-%'). The token identifies
    // the share link, never a person; every other query param is dropped,
    // exactly as before.
    let loggedPath = pathname;
    try {
      const ref = new URLSearchParams(window.location.search).get("ref");
      if (ref && /^share-[a-z0-9]{8}$/.test(ref)) {
        loggedPath = `${pathname}?ref=${ref}`;
      }
    } catch {
      // Malformed URL: log the plain pathname.
    }
    try {
      const payload = new Blob([JSON.stringify({ path: loggedPath })], {
        type: "application/json",
      });
      navigator.sendBeacon("/api/log-visit", payload);
    } catch {
      // Analytics must never break the page.
    }
  }, [pathname]);

  return null;
}
