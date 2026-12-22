"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface PaperShareButtonsProps {
  isLoggedIn?: boolean;
  paperId: string;
  title: string;
  courseCode?: string | null;
  year?: number | string | null;
}
interface Collection {
  id: string;
  name: string;
  count: number;
  saved: boolean;
}

const SITE_URL = "https://examarchive.dev";
const ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

function randomShareId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ID_ALPHABET[b % ID_ALPHABET.length]).join("");
}

/**
 * Round WhatsApp / Share / Save actions for a paper page.
 * Share mints a fresh ?ref=share-<random8> URL (aggregate counts only,
 * canonical stays clean). Save opens an Instagram-style collection picker;
 * save state is fetched client-side so guest HTML stays cacheable.
 */
export default function PaperShareButtons({
  isLoggedIn = false,
  paperId,
  title,
  courseCode,
  year,
}: PaperShareButtonsProps) {
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);
  const [guest, setGuest] = useState<boolean | null>(null);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const timerRef = useRef<number | null>(null);

  const shareTitle = `${title}${courseCode ? ` (${courseCode})` : ""}${year ? ` ${year}` : ""} - ExamArchive`;
  const shareText = `${title}${courseCode ? ` (${courseCode})` : ""}${year ? ` ${year}` : ""} question paper - free PDF on ExamArchive`;
  const savedAnywhere = collections.some((c) => c.saved);

  const loadCollections = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(
        `/api/profile/collections?paperId=${encodeURIComponent(paperId)}`,
        { credentials: "same-origin" },
      );
      if (res.status === 401) {
        setGuest(true);
        setCollections([]);
        return;
      }
      if (!res.ok) throw new Error("load failed");
      const data = (await res.json()) as { collections?: Collection[] };
      setGuest(false);
      setCollections(Array.isArray(data.collections) ? data.collections : []);
    } catch {
      // A load failure is not the same as being a guest: keep the two
      // states separate so signed-in users see a retry, not a sign-in ask.
      setLoadError("Could not load your collections. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [paperId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (isLoggedIn) void loadCollections();
    else { setGuest(true); setLoading(false); setCollections([]); }
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [isLoggedIn, loadCollections]);

  function trackedUrl(): string {
    return `${SITE_URL}/paper/${paperId}?ref=share-${randomShareId()}`;
  }

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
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

  async function toggle(collection: Collection) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/profile/collections", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ collectionId: collection.id, paperId }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        saved?: boolean;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Could not update collection");
      setCollections((list) =>
        list.map((c) =>
          c.id === collection.id
            ? {
                ...c,
                saved: Boolean(data.saved),
                count: Math.max(0, c.count + (data.saved ? 1 : -1)),
              }
            : c,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update collection");
    } finally {
      setBusy(false);
    }
  }

  async function createCollection() {
    const name = newName.trim();
    if (!name) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/profile/collections", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, paperId }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        collection?: Collection;
        error?: string;
      };
      if (!res.ok || !data.collection) {
        throw new Error(data.error || "Could not create collection");
      }
      setCollections((list) => [...list, data.collection as Collection]);
      setNewName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create collection");
    } finally {
      setBusy(false);
    }
  }

  const circle =
    "flex h-14 w-14 shrink-0 items-center justify-center rounded-full shadow-md transition-all hover:shadow-lg active:scale-95";
  const label = "text-[11px] font-black uppercase tracking-wider";

  return (
    <div className="w-full sm:w-auto">
      <div className="flex w-full items-start justify-between sm:w-auto sm:justify-start sm:gap-4">
        <div className="flex w-16 flex-col items-center gap-1.5 text-center sm:w-auto">
          <button
            type="button"
            onClick={onWhatsApp}
            aria-label="Share on WhatsApp"
            title="Share on WhatsApp"
            className={circle}
            style={{ background: "#25d366", color: "#fff" }}
          >
            <svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413" />
            </svg>
          </button>
          <span className={label} style={{ color: "var(--color-primary)" }}>WhatsApp</span>
        </div>

        <div className="flex w-16 flex-col items-center gap-1.5 text-center sm:w-auto">
          <button
            type="button"
            onClick={onShare}
            aria-label={copied ? "Link copied" : "Share this paper"}
            title="Share this paper"
            aria-live="polite"
            className={circle}
            style={{
              background: "var(--color-primary)",
              color: "#fff",
            }}
          >
            {copied ? (
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            ) : (
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="18" cy="5" r="3" />
                <circle cx="6" cy="12" r="3" />
                <circle cx="18" cy="19" r="3" />
                <path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98" />
              </svg>
            )}
          </button>
          <span className={label} style={{ color: "var(--color-primary)" }}>
            {copied ? "Copied" : "Share"}
          </span>
        </div>

        <div className="flex w-16 flex-col items-center gap-1.5 text-center sm:w-auto">
          <button
            type="button"
            onClick={() => {
              setOpen((v) => !v);
              if (isLoggedIn && !open) void loadCollections();
            }}
            aria-label={guest ? "Sign in to save" : savedAnywhere ? "Saved to a collection" : "Save to a collection"}
            aria-expanded={open}
            title="Save to a collection"
            className={circle}
            style={{
              background: savedAnywhere ? "var(--color-primary)" : "var(--color-surface, #fff)",
              color: savedAnywhere ? "#fff" : "var(--color-primary)",
              border: "2px solid var(--color-primary)",
            }}
          >
            <svg width="26" height="26" viewBox="0 0 24 24" fill={savedAnywhere ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
            </svg>
          </button>
          <span className={label} style={{ color: "var(--color-primary)" }}>
            {guest ? "Sign in to save" : savedAnywhere ? "Saved" : "Save"}
          </span>
        </div>
      </div>

      {open &&
        createPortal(
          <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-4">
            <button
              type="button"
              aria-label="Close save picker"
              onClick={() => setOpen(false)}
              className="absolute inset-0 h-full w-full cursor-default bg-black/50"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Save to collection"
              className="relative max-h-[85dvh] w-full max-w-[420px] overflow-y-auto rounded-t-2xl bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-lift sm:rounded-[var(--radius-sm)] sm:pb-5"
            >
              <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-black/15 sm:hidden" aria-hidden="true" />
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-base font-black">Save to collection</h3>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close save picker"
                  className="flex h-10 w-10 items-center justify-center rounded-full text-xl font-black"
                >
                  ×
                </button>
              </div>
              {loading && guest === null ? (
                <p className="py-6 text-center text-sm" style={{ color: "var(--color-text-muted)" }}>
                  Loading your collections...
                </p>
              ) : loadError && guest !== true ? (
                <div>
                  <p className="mb-3 text-sm text-red-600">{loadError}</p>
                  <button
                    type="button"
                    onClick={() => void loadCollections()}
                    className="btn-primary flex min-h-[48px] w-full items-center justify-center rounded-[var(--radius-sm)] px-4 text-sm font-black"
                  >
                    Try again
                  </button>
                </div>
              ) : guest ? (
                <div>
                  <p className="mb-3 text-sm" style={{ color: "var(--color-text-muted)" }}>
                    Sign in with Google to save papers into your private collections.
                  </p>
                  <a
                    href={`/login?redirect=${encodeURIComponent(`/paper/${paperId}`)}`}
                    className="btn-primary flex min-h-[48px] items-center justify-center rounded-[var(--radius-sm)] px-4 text-sm font-black"
                  >
                    Sign in to save
                  </a>
                </div>
              ) : (
                <div>
                  {collections.length === 0 ? (
                    <p className="mb-3 text-sm" style={{ color: "var(--color-text-muted)" }}>
                      No collections yet. Create your first one below.
                    </p>
                  ) : (
                    <ul className="mb-3 max-h-64 space-y-2 overflow-y-auto">
                      {collections.map((collection) => (
                        <li key={collection.id}>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void toggle(collection)}
                            aria-pressed={collection.saved}
                            className="flex min-h-[52px] w-full items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-outline-variant/20 px-3 text-left text-sm font-bold disabled:opacity-50"
                          >
                            <span className="min-w-0">
                              <span className="block truncate">{collection.name}</span>
                              <span className="block text-xs font-medium" style={{ color: "var(--color-text-muted)" }}>
                                {collection.count} paper{collection.count === 1 ? "" : "s"}
                              </span>
                            </span>
                            <span
                              aria-hidden="true"
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2"
                              style={{
                                borderColor: "var(--color-primary)",
                                background: collection.saved ? "var(--color-primary)" : "transparent",
                                color: "#fff",
                              }}
                            >
                              {collection.saved ? "✓" : ""}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="flex gap-2">
                    <input
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void createCollection();
                      }}
                      maxLength={60}
                      placeholder="New collection"
                      aria-label="New collection name"
                      className="min-h-[48px] min-w-0 flex-1 rounded-[var(--radius-sm)] border border-outline-variant/30 bg-transparent px-3 text-sm"
                    />
                    <button
                      type="button"
                      disabled={busy || !newName.trim()}
                      onClick={() => void createCollection()}
                      className="btn-primary min-h-[48px] shrink-0 rounded-[var(--radius-sm)] px-4 text-sm font-black disabled:opacity-50"
                    >
                      Create
                    </button>
                  </div>
                  {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
