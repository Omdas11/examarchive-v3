"use client";

import { useEffect, useRef, useState } from "react";

interface PaperShareButtonsProps {
  paperId: string;
  title: string;
  courseCode?: string | null;
  year?: number | string | null;
}

const SITE_URL = "https://examarchive.dev";
const ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** Short non-personal token for one share action (aggregate counts only). */
function randomShareId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ID_ALPHABET[b % ID_ALPHABET.length]).join("");
}

/**
 * Share + WhatsApp buttons for a paper page.
 *
 * Every share action mints a fresh `?ref=share-<random8>` URL. The token
 * identifies the share link, never a person: arrivals are counted in
 * aggregate through the existing visit-log beacon (VisitLogger keeps a
 * validated share ref in the logged path). The canonical URL stays the
 * clean UUID page, so shared links create no duplicate SEO pages.
 */
export default function PaperShareButtons({
  paperId,
  title,
  courseCode,
  year,
}: PaperShareButtonsProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    },
    [],
  );

  const shareTitle = `${title}${courseCode ? ` (${courseCode})` : ""}${year ? ` ${year}` : ""} - ExamArchive`;
  const shareText = `${title}${courseCode ? ` (${courseCode})` : ""}${year ? ` ${year}` : ""} question paper - free PDF on ExamArchive`;

  function trackedUrl(): string {
    return `${SITE_URL}/paper/${paperId}?ref=share-${randomShareId()}`;
  }

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Clipboard API unavailable (old browser / permissions): fall back
      // to a temporary textarea + execCommand.
      const ta = document.createElement("textarea");
      ta.value = url;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch {
        /* nothing more we can do */
      }
      ta.remove();
    }
    setCopied(true);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 2500);
  }

  async function onShare() {
    const url = trackedUrl();
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({ title: shareTitle, text: shareText, url });
        return;
      } catch (err) {
        // User dismissed the share sheet: do nothing. Any other failure
        // falls through to copying the link.
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    await copyLink(url);
  }

  function onWhatsApp() {
    const url = trackedUrl();
    const text = encodeURIComponent(`${shareText}\n${url}`);
    window.open(`https://wa.me/?text=${text}`, "_blank", "noopener,noreferrer");
  }

  const buttonClass =
    "flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-[var(--radius-sm)] border-2 px-5 py-3 text-sm font-black transition-all active:scale-95 sm:flex-none";

  return (
    <div className="flex gap-3">
      <button
        type="button"
        onClick={onShare}
        aria-live="polite"
        className={buttonClass}
        style={{
          borderColor: "var(--color-primary)",
          color: "var(--color-primary)",
          background: "transparent",
        }}
      >
        {copied ? (
          <>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="20 6 9 17 4 12" />
            </svg>
            Link copied
          </>
        ) : (
          <>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="18" cy="5" r="3" />
              <circle cx="6" cy="12" r="3" />
              <circle cx="18" cy="19" r="3" />
              <path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98" />
            </svg>
            Share
          </>
        )}
      </button>
      <button
        type="button"
        onClick={onWhatsApp}
        aria-label="Share on WhatsApp"
        className={buttonClass}
        style={{
          borderColor: "#25d366",
          color: "#128c4a",
          background: "transparent",
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413" />
        </svg>
        WhatsApp
      </button>
    </div>
  );
}
