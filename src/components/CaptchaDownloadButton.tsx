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
    s.onerror = () => reject(new Error("Turnstile script failed to load"));
    document.head.appendChild(s);
  });
}

interface CaptchaDownloadButtonProps {
  fileId: string | undefined;
  fileUrl: string;
  className?: string;
  /** Accessible title / tooltip for the button (e.g. "Download PDF"). */
  title?: string;
  /**
   * "download" (default): save the PDF to the device. The file route
   * answers with Content-Disposition: attachment and the anchor sets the
   * download attribute.
   * "view": open the PDF inline in the browser's PDF viewer (new tab).
   * The file route serves Content-Disposition: inline and the anchor has
   * no download attribute, so the browser displays instead of saving.
   */
  mode?: "download" | "view";
  children: React.ReactNode;
}

/**
 * Button with a Cloudflare Turnstile gate for EVERYONE (logged-in or
 * not). Every action runs one Turnstile check, after which a short-lived
 * file URL is issued server-side. The gate applies to logged-in users
 * too, so a bot with an account cannot bulk-download and burn the
 * Appwrite read budget. There is no direct-link path. Turnstile is
 * usually invisible — it runs in the background and only shows a
 * challenge when it looks suspicious.
 *
 * mode="download" (default) saves the PDF; mode="view" opens it inline
 * in the browser's PDF viewer. Both go through the same Turnstile gate.
 */
export default function CaptchaDownloadButton({
  fileId,
  fileUrl,
  className,
  title,
  mode = "download",
  children,
}: CaptchaDownloadButtonProps) {
  const [showChallenge, setShowChallenge] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const widgetHostRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  // The Turnstile widget keeps the `callback` it was rendered with. If the
  // handler identity ever changed, the widget would keep calling a stale
  // closure and the success callback could silently never run. Keep the
  // latest handler in a ref and have the widget call the ref, so the
  // success callback always invokes the current handler.
  const handleVerifiedRef = useRef<(token: string) => Promise<void>>(
    async () => {},
  );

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
      if (!fileId) {
        setError("This paper has no file attached.");
        return;
      }
      setBusy(true);
      setError(null);
      // The verification POST must never hang forever: under CPU pressure
      // a slow or stuck request left the modal sitting on "Success!" with
      // no error and no way to retry. Abort after 20s so a hung request
      // surfaces a clear error and the widget resets for another try.
      active.current?.abort();
      const controller = new AbortController();
      active.current = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), 20000);
      try {
        const res = await fetch("/api/turnstile-download", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileId,
            turnstileToken,
            download: mode === "download",
          }),
          signal: controller.signal,
        });
        // Defensive parse: a 503 from the Worker is an HTML error page,
        // not JSON — `res.json()` would throw a confusing SyntaxError.
        // Read text first and parse leniently so any failure shows a
        // clean, actionable message instead of a JSON error.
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
        closeChallenge();
        // Anchor click, not window.open: window.open runs outside the
        // user's tap gesture (after the async Turnstile check), so Chrome
        // blocks it as a pop-up for first-time guests. A same-origin
        // anchor click is not a pop-up.
        const a = document.createElement("a");
        a.href = data.url;
        if (mode === "view") {
          // View: open the PDF inline in a new tab. No download
          // attribute — the API answers with Content-Disposition:
          // inline, so the browser shows its PDF viewer instead of
          // saving the file.
          a.target = "_blank";
          a.rel = "noopener noreferrer";
        } else {
          // Download: the API answers with Content-Disposition:
          // attachment, so the PDF downloads directly.
          a.download = "";
        }
        document.body.appendChild(a);
        a.click();
        a.remove();
      } catch (e) {
        if (active.current !== controller) return;
        const message =
          e instanceof DOMException && e.name === "AbortError"
            ? "Verification timed out. Please try again."
            : e instanceof Error
              ? e.message
              : "Something went wrong. Please try again.";
        setError(message);
        if (widgetIdRef.current && window.turnstile) {
          try {
            window.turnstile.reset(widgetIdRef.current);
          } catch {
            /* ignore */
          }
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (active.current === controller) {
          active.current = null;
          setBusy(false);
        }
      }
    },
    [fileId, mode, closeChallenge],
  );

  // Keep the ref pointing at the latest handler after every render, so
  // the widget's callback (which reads the ref) never goes stale.
  useEffect(() => {
    handleVerifiedRef.current = handleVerified;
  });

  useEffect(() => {
    if (!showChallenge || !widgetHostRef.current) return;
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
          // Call through the ref so the widget always invokes the latest
          // handler, even if it was re-created after the widget rendered.
          callback: (token: string) => {
            void handleVerifiedRef.current(token);
          },
          "expired-callback": () => {
            widgetIdRef.current = null;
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
  }, [showChallenge, siteKey]);

  if (!fileId && !fileUrl) {
    // No file at all: a dead button helps nobody — say so plainly.
    return (
      <span className={className} aria-disabled="true" style={{ opacity: 0.55 }}>
        PDF not yet uploaded
      </span>
    );
  }

  if (!fileId) {
    // External / non-bucket file (plain file_url, no Appwrite file id):
    // it is not served by our server, so the Turnstile gate (which exists
    // to protect the Appwrite read budget) does not apply — link directly.
    return (
      <a href={fileUrl} target="_blank" rel="noopener noreferrer" className={className} title={title}>
        {children}
      </a>
    );
  }

  if (!siteKey) {
    // Misconfigured (no Turnstile site key inlined at build time): do NOT
    // send guests to /login — signing in cannot fix a missing site key,
    // and the button is a dead end for everyone. Render a disabled
    // button instead so the breakage is visible, not a silent redirect.
    return (
      <button
        type="button"
        disabled
        className={className}
        title="Verification is unavailable right now — please try again later."
        aria-disabled="true"
        style={{ opacity: 0.55 }}
      >
        {children}
      </button>
    );
  }

  return (
    <>
      <button type="button" onClick={() => setShowChallenge(true)} className={className} disabled={busy} title={title}>
        {children}
      </button>
      {showChallenge && (
        <StudyDialog title={mode === "view" ? "Open PDF" : "Download PDF"} onClose={closeChallenge}>
            <p role="status" className="text-sm leading-6">
              {busy
                ? "Verifying…"
                : mode === "view"
                  ? "Running a quick human check — your PDF will open right after."
                  : "Running a quick human check — your PDF will download right after."}
            </p>
            <div className="mt-4 flex justify-center">
              <div ref={widgetHostRef} />
            </div>
            {error && <p role="alert" className="mt-3 text-sm font-semibold">{error}</p>}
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
