"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { StudyDialog } from "./StudyDialog";

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, params: Record<string, unknown>) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

function loadTurnstileScript(): Promise<void> {
  if (typeof window === "undefined")
    return Promise.reject(new Error("no window"));
  if (window.turnstile) return Promise.resolve();
  const existing = document.querySelector(
    `script[src="${TURNSTILE_SCRIPT_SRC}"]`,
  );
  if (existing) {
    return new Promise((resolve, reject) => {
      const iv = window.setInterval(() => {
        if (window.turnstile) {
          window.clearInterval(iv);
          resolve();
        }
      }, 100);
      window.setTimeout(() => {
        window.clearInterval(iv);
        reject(new Error("Turnstile script timed out"));
      }, 15000);
    });
  }
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = TURNSTILE_SCRIPT_SRC;
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => { s.remove(); reject(new Error("Turnstile script failed to load")); };
    document.head.appendChild(s);
  });
}

interface CaptchaSyllabusDownloadButtonProps {
  onRead?: () => void;
  paperCode?: string;
  subjectCode?: string;
  className?: string;
  // Server-known login state (the page renders with getServerUser()).
  // The old check sniffed document.cookie for the legacy "ea_session"
  // cookie, but login now uses the httpOnly "ea_cf_session" cookie,
  // which JS cannot read — so the check always failed and logged-in
  // users got a login popup. When false, prompt for login up front;
  // otherwise let Turnstile run and the PDF fetch 401 handle guests.
  isLoggedIn?: boolean;
  children: React.ReactNode;
}

/**
 * Download button for a generated syllabus PDF (single-paper or
 * departmental) with a Cloudflare Turnstile gate for EVERYONE
 * (logged-in or not). Every download runs one Turnstile check, after
 * which a short-lived signed PDF URL is issued server-side. The gate
 * applies to logged-in users too, so a bot with an account cannot
 * bulk-download and burn the Appwrite read budget. There is no
 * direct-link path. Turnstile is usually invisible — it runs in the
 * background and only shows a challenge when it looks suspicious.
 */
export default function CaptchaSyllabusDownloadButton({
  paperCode,
  onRead,
  subjectCode,
  className,
  isLoggedIn,
  children,
}: CaptchaSyllabusDownloadButtonProps) {
  const [showChallenge, setShowChallenge] = useState(false);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // True when the download needs a login (no session, or the session
  // expired): the modal shows a login link instead of the Turnstile widget.
  const [loginRequired, setLoginRequired] = useState(false);
  const widgetHostRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);

  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";

  const active = useRef<AbortController | null>(null);
  useEffect(() => () => {
    active.current?.abort();
    active.current = null;
  }, []);
  const closeChallenge = useCallback(() => {
    active.current?.abort();
    active.current = null;
    setBusy(false);
    setShowChallenge(false);
    setError(null);
    setLoginRequired(false);
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.remove(widgetIdRef.current);
      } catch {
        /* ignore */
      }
    }
    widgetIdRef.current = null;
  }, []);

  const handleVerified = useCallback(
    async (turnstileToken: string) => {
      if (!paperCode && !subjectCode) {
        setError("This download has no paper attached.");
        return;
      }
      setBusy(true);
      setError(null);
      // Same fix as the paper download button (10 Dec): the
      // verification POST must never hang forever — under CPU
      // pressure a stuck request left the modal on "Preparing your PDF…"
      // with no error and no retry. Abort after 20s; the abort
      // covers the PDF fetch too.
      active.current?.abort();
      const controller = new AbortController();
      active.current = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), 20000);
      try {
        const res = await fetch("/api/turnstile-syllabus", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paperCode, subjectCode, turnstileToken }),
          signal: controller.signal,
        });
        // Defensive parse: a 503 from the Worker is an HTML error
        // page, not JSON — res.json() would throw a SyntaxError.
        const text = await res.text();
        let data: { url?: string; error?: string } = {};
        try {
          data = JSON.parse(text) as { url?: string; error?: string };
        } catch {
          data = {};
        }
        if (active.current !== controller) return;
        if (!res.ok || !data.url) {
          throw new Error(data.error || "Verification failed. Please try again.");
        }
        // The table route now requires a login, so fetch the signed URL
        // first: a guest (or an expired session) gets a 401, which shows
        // a login prompt here. A blind anchor click would instead land
        // the browser on a raw 401 JSON page. On success, download the
        // bytes we already fetched instead of requesting the PDF twice.
        const pdfRes = await fetch(data.url, {
          signal: controller.signal,
          headers: { Accept: "application/vnd.examarchive.syllabus+json" },
        });
        if (active.current !== controller) return;
        if (pdfRes.status === 401) {
          setLoginRequired(true);
          setError(null);
          setShowChallenge(true);
          return;
        }
        if (pdfRes.status === 429) throw new Error("Daily PDF limit reached. Try again tomorrow.");
        if (pdfRes.status === 403) throw new Error("Verification expired. Please try again.");
        if (!pdfRes.ok) {
          throw new Error("Download failed. Please try again.");
        }
        const type = pdfRes.headers.get("content-type") || "";
        if (!type.includes("application/pdf") && !type.includes("application/json")) {
          throw new Error("The syllabus could not be loaded. Please try again.");
        }
        const blob = type.includes("application/pdf")
          ? await pdfRes.blob()
          : await (await import("@/lib/syllabus-pdf")).syllabusBlob(await pdfRes.json());
        if (active.current !== controller) return;
        const disposition = pdfRes.headers.get("content-disposition") || "";
        const nameMatch = disposition.match(/filename="([^"]+)"/);
        const filename =
          nameMatch?.[1] || `${paperCode || subjectCode || "syllabus"}_syllabus.pdf`;
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        closeChallenge();
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      } catch (e) {
        if (active.current !== controller) return;
        // Keep the message visible until the user retries or closes.
        setShowChallenge(true);
        setError(
          e instanceof DOMException && e.name === "AbortError"
            ? "Verification timed out. Please try again."
            : e instanceof Error
              ? e.message
              : "Something went wrong. Please try again.",
        );

      } finally {
        window.clearTimeout(timeoutId);
        if (active.current === controller) {
          active.current = null;
          setBusy(false);
        }
      }
    },
    [paperCode, subjectCode, closeChallenge],
  );

  useEffect(() => {
    if (!showChallenge || loginRequired || !widgetHostRef.current) return;
    if (!siteKey || (!paperCode && !subjectCode)) {
      setError("PDF downloads are unavailable right now. You can still open the syllabus.");
      return;
    }
    let cancelled = false;
    loadTurnstileScript()
      .then(() => {
        if (
          cancelled ||
          !widgetHostRef.current ||
          !window.turnstile ||
          widgetIdRef.current
        )
          return;
        widgetIdRef.current = window.turnstile.render(widgetHostRef.current, {
          sitekey: siteKey,
          theme: document.documentElement.dataset.theme === "dark" ? "dark" : "light",
          size: window.innerWidth < 360 ? "compact" : "normal",
          callback: (token: string) => { if (!cancelled) void handleVerified(token); },
          "expired-callback": () => {
            setError("Check expired — please try again.");
          },
          "error-callback": () =>
            setError("Could not load the check. Please try again."),
        });
      })
      .catch(() => {
        if (!cancelled)
          setError(
            "Could not load the check. Check your connection and try again.",
          );
      });
    return () => {
      cancelled = true;
      if (widgetIdRef.current) window.turnstile?.remove(widgetIdRef.current);
      widgetIdRef.current = null;
    };
  }, [showChallenge, siteKey, handleVerified, loginRequired, paperCode, subjectCode, retry]);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          // Syllabus downloads need a login: prompt for it before the
          // Turnstile check, so guests don't do a pointless check.
          // Use the server-provided login state — do NOT sniff
          // document.cookie: the session cookie is httpOnly and
          // invisible to JS, so a cookie check always fails.
          if (isLoggedIn === false) {
            setLoginRequired(true);
            setError(null);
            setShowChallenge(true);
            return;
          }
          setShowChallenge(true);
        }}
        className={className}
        disabled={busy}
      >
        {children}
      </button>
      {showChallenge && (
        <StudyDialog title={loginRequired ? "Sign in to download" : "Download syllabus"} onClose={closeChallenge}>
            <p role="status" className="text-sm leading-6">
              {loginRequired
                ? "You can read the syllabus for free. Sign in to save a PDF."
                : busy
                  ? "Preparing your PDF…"
                  : "Complete the check to save your PDF."}
            </p>
            {loginRequired ? (
              <a
                href={`/login?redirect=${encodeURIComponent(window.location.pathname)}`}
                className="mt-4 block w-full rounded-full bg-primary py-3 text-center text-sm font-bold text-on-primary"
              >
                Sign in
              </a>
            ) : (
              <div className="mt-4 flex justify-center">
                <div ref={widgetHostRef} />
              </div>
            )}
            {error && <p role="alert" className="mt-3 text-sm font-semibold">{error}</p>}
            {(loginRequired || error) && onRead && (
              <button type="button" className="mt-3 min-h-11 w-full rounded-full border border-current/30 font-bold"
                onClick={() => { closeChallenge(); onRead(); }}>Open syllabus</button>
            )}
            {error && siteKey && (
              <button type="button" className="mt-3 min-h-11 w-full rounded-full bg-primary text-on-primary"
                onClick={() => {
                  setError(null);
                  setRetry(value => value + 1);
                }}>Try again</button>
            )}
            <button
              type="button"
              onClick={closeChallenge}
              className="mt-4 min-h-11 w-full rounded-full border border-current/30 py-2 text-sm font-bold hover:bg-surface-container"
            >
              Cancel
            </button>
        </StudyDialog>
      )}
    </>
  );
}

export function SyllabusReader({ title, children, code, isLoggedIn }: { title: string; children: React.ReactNode; code: string; isLoggedIn: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary sm:w-auto">
        <span className="material-symbols-outlined text-lg" aria-hidden="true">menu_book</span>
        Open syllabus
      </button>
      <CaptchaSyllabusDownloadButton
        paperCode={code}
        onRead={() => setOpen(true)}
        isLoggedIn={isLoggedIn}
        className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-current/30 min-h-11 px-4 py-2.5 text-sm font-semibold text-on-surface sm:w-auto"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
        Download PDF
      </CaptchaSyllabusDownloadButton>
      {open && <StudyDialog wide title={title} onClose={() => setOpen(false)}>{children}</StudyDialog>}
    </>
  );
}
