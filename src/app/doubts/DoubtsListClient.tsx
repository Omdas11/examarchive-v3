"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { DoubtQuestion } from "@/lib/doubts";
import { relativeTime, netScore } from "./relativeTime";
import DoubtsSignInPrompt from "./SignInPrompt";
import MarkdownEditor from "./MarkdownEditor";

// Max sizes mirror src/lib/doubts.ts (DOUBTS_MAX_IMAGE_BYTES /
// DOUBTS_MAX_PDF_BYTES). The lib is server-only code, so the values are
// repeated here instead of imported into the client bundle.
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_PDF_BYTES = 10 * 1024 * 1024;

function ModeratorBadge() {
  return (
    <span
      className="inline-flex items-center rounded-[var(--radius-sm)] px-2 py-0.5 text-[11px] font-bold"
      style={{ color: "#047857", background: "#dcfce7" }}
    >
      Moderator
    </span>
  );
}

function PaperCodeTag({ code }: { code: string }) {
  return (
    <span
      className="inline-flex items-center rounded-[var(--radius-sm)] px-2 py-0.5 text-[11px] font-bold"
      style={{
        color: "var(--color-text-muted)",
        background: "var(--color-surface-container, #f1f5f9)",
      }}
    >
      {code}
    </span>
  );
}

function PinnedBadge() {
  return (
    <span
      className="inline-flex items-center gap-0.5 rounded-[var(--radius-sm)] px-2 py-0.5 text-[11px] font-bold"
      style={{ color: "#92400e", background: "#fef3c7" }}
    >
      <span className="material-symbols-outlined text-[13px] leading-none" aria-hidden="true">
        push_pin
      </span>
      Pinned
    </span>
  );
}

/** Accept either { questions: [...] } or a bare array from the list API. */
function normalizeListResponse(data: unknown): DoubtQuestion[] {
  if (Array.isArray(data)) return data as DoubtQuestion[];
  if (data && typeof data === "object" && Array.isArray((data as { questions?: unknown }).questions)) {
    return (data as { questions: DoubtQuestion[] }).questions;
  }
  return [];
}

export default function DoubtsListClient({
  initialQuestions,
  isLoggedIn,
}: {
  initialQuestions: DoubtQuestion[];
  isLoggedIn: boolean;
}) {
  const router = useRouter();
  const [questions, setQuestions] = useState<DoubtQuestion[]>(initialQuestions);
  const [showSignIn, setShowSignIn] = useState(false);
  const [signInTitle, setSignInTitle] = useState("Sign in to join the discussion");
  const [composerOpen, setComposerOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [paperCode, setPaperCode] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(initialQuestions.length >= 21);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const teaser = questions[0] ?? null;
  const rest = questions.slice(1);

  function promptSignIn(titleText: string) {
    setSignInTitle(titleText);
    setShowSignIn(true);
    setComposerOpen(false);
  }

  function openQuestion(q: DoubtQuestion) {
    if (!isLoggedIn) {
      promptSignIn("Sign in to read this doubt");
      return;
    }
    router.push(`/doubts/${q.id}`);
  }

  function onAskClick() {
    if (!isLoggedIn) {
      promptSignIn("Sign in to ask a doubt");
      return;
    }
    setShowSignIn(false);
    setComposerOpen((v) => !v);
  }

  function onFilesPicked(list: FileList | null) {
    if (!list) return;
    const picked = Array.from(list);
    // Real API caps at 5 attachments per question.
    if (files.length + picked.length > 5) {
      setFormError("At most 5 attachments per question.");
      return;
    }
    for (const f of picked) {
      const isPdf = f.type === "application/pdf";
      const isImage = f.type.startsWith("image/");
      if (!isPdf && !isImage) {
        setFormError(`"${f.name}" is not an image or PDF.`);
        return;
      }
      const max = isPdf ? MAX_PDF_BYTES : MAX_IMAGE_BYTES;
      if (f.size > max) {
        setFormError(
          `"${f.name}" is too large (max ${isPdf ? "10 MB for PDFs" : "5 MB for images"}).`,
        );
        return;
      }
    }
    setFormError(null);
    setFiles((prev) => [...prev, ...picked]);
  }

  async function submitQuestion(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!title.trim() || !body.trim()) {
      setFormError("Title and details are both required.");
      return;
    }
    setSubmitting(true);
    try {
      // Uploads need a questionId before the question exists, so the
      // client mints the id and sends it with the create call. The
      // attachment records carry their full R2 key, so rendering never
      // depends on the key prefix matching the question id.
      const pendingId =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `q-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const attachments: Array<{ key: string; name: string; type: string; size: number }> = [];
      for (const file of files) {
        const form = new FormData();
        form.append("file", file);
        form.append("questionId", pendingId);
        const up = await fetch("/api/doubts/upload", {
          method: "POST",
          credentials: "include",
          body: form,
        });
        if (!up.ok) {
          const data = (await up.json().catch(() => null)) as { error?: string } | null;
          throw new Error(data?.error ?? `Upload failed for "${file.name}".`);
        }
        attachments.push((await up.json()) as { key: string; name: string; type: string; size: number });
      }
      const res = await fetch("/api/doubts/questions", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: pendingId,
          title: title.trim(),
          body: body.trim(),
          paper_code: paperCode.trim() || null,
          attachments: attachments.length > 0 ? attachments : null,
        }),
      });
      if (res.status === 429) {
        const data = (await res.json().catch(() => null)) as {
          error?: string;
          retryAfterMs?: number;
        } | null;
        const mins =
          typeof data?.retryAfterMs === "number"
            ? Math.ceil(data.retryAfterMs / 60000)
            : null;
        setFormError(
          (data?.error ??
            "You asked a doubt recently. Please wait before asking another.") +
            (mins ? ` Try again in about ${mins} minute${mins === 1 ? "" : "s"}.` : ""),
        );
        return;
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "Could not post your doubt. Please try again.");
      }
      setTitle("");
      setBody("");
      setPaperCode("");
      setFiles([]);
      setComposerOpen(false);
      router.refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not post your doubt.");
    } finally {
      setSubmitting(false);
    }
  }

  async function loadMore() {
    const oldest = questions[questions.length - 1];
    if (!oldest || loadingMore) return;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const res = await fetch(
        `/api/doubts/questions?before=${oldest.createdAt}&limit=20`,
        { credentials: "include" },
      );
      if (!res.ok) throw new Error("Could not load more doubts.");
      const page = normalizeListResponse(await res.json());
      if (page.length === 0) {
        setHasMore(false);
      } else {
        setQuestions((prev) => [...prev, ...page]);
        if (page.length < 20) setHasMore(false);
      }
    } catch (err) {
      setLoadMoreError(err instanceof Error ? err.message : "Could not load more doubts.");
    } finally {
      setLoadingMore(false);
    }
  }

  function metaLine(q: DoubtQuestion) {
    return (
      <span className="mt-2 flex flex-wrap items-center gap-2 text-xs" style={{ color: "var(--color-text-muted)" }}>
        <span>{q.authorName}</span>
        {q.isModerator && <ModeratorBadge />}
        <span aria-hidden="true">·</span>
        <span>{netScore(q.upvotes, q.downvotes)} score</span>
        <span aria-hidden="true">·</span>
        <span>
          {q.answerCount ?? 0} answer{(q.answerCount ?? 0) === 1 ? "" : "s"}
        </span>
        <span aria-hidden="true">·</span>
        <span>{relativeTime(q.createdAt)}</span>
      </span>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onAskClick}
          className="btn-primary rounded-[var(--radius-sm)] px-5 py-2.5 text-sm font-semibold"
        >
          Ask a doubt
        </button>
        <p className="text-xs" style={{ color: "var(--color-text-muted)" }}>
          {isLoggedIn
            ? "Signed-in students can ask and answer. One question per 10 minutes."
            : "Sign in to ask a doubt or read a full thread."}
        </p>
      </div>

      {showSignIn && (
        <div className="mt-4">
          <DoubtsSignInPrompt
            redirect="/doubts"
            title={signInTitle}
            body="You need a free ExamArchive account to ask doubts, read threads and post answers."
          />
        </div>
      )}

      {composerOpen && isLoggedIn && (
        <form
          onSubmit={submitQuestion}
          className="mt-4 space-y-3 rounded-[var(--radius-sm)] border p-4"
          style={{ borderColor: "var(--color-border)", background: "var(--color-surface)" }}
        >
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title — e.g. How do I solve Q5 of PHYDSC402T 2024?"
            maxLength={200}
            className="input-field"
          />
          <MarkdownEditor
            value={body}
            onChange={setBody}
            placeholder="Describe your doubt in detail — what you tried, where you got stuck…"
            rows={5}
            maxLength={5000}
            ariaLabel="Doubt details"
          />
          <input
            value={paperCode}
            onChange={(e) => setPaperCode(e.target.value)}
            placeholder="Paper code (optional) — e.g. PHYDSC402T"
            maxLength={20}
            className="input-field"
          />
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf"
              multiple
              className="hidden"
              onChange={(e) => onFilesPicked(e.target.files)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn rounded-[var(--radius-sm)] px-4 py-2 text-sm font-semibold"
            >
              Attach photos / PDF
            </button>
            {files.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs" style={{ color: "var(--color-text-muted)" }}>
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 break-words">{f.name}</span>
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                      className="shrink-0 font-semibold underline"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {formError && <p className="text-sm text-red-600">{formError}</p>}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary rounded-[var(--radius-sm)] px-5 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? "Posting…" : "Post doubt"}
            </button>
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="btn rounded-[var(--radius-sm)] px-4 py-2.5 text-sm font-semibold"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {questions.length === 0 ? (
        <p className="mt-6 text-sm" style={{ color: "var(--color-text-muted)" }}>
          No doubts yet. Be the first to ask one.
        </p>
      ) : (
        <>
          {teaser && (
            <section className="mt-6">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide" style={{ color: "var(--color-text-muted)" }}>
                Latest doubt
              </p>
              <article
                onClick={() => openQuestion(teaser)}
                className="cursor-pointer rounded-[var(--radius-sm)] border p-4"
                style={{ borderColor: "var(--color-border)", background: "var(--color-surface)" }}
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-semibold leading-snug" style={{ color: "var(--color-text)" }}>
                    {teaser.title}
                  </span>
                  {teaser.isPinned && <PinnedBadge />}
                  {teaser.paperCode && <PaperCodeTag code={teaser.paperCode} />}
                </span>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed" style={{ color: "var(--color-text)" }}>
                  {teaser.body}
                </p>
                {teaser.attachments && teaser.attachments.length > 0 && (
                  <p className="mt-2 text-xs" style={{ color: "var(--color-text-muted)" }}>
                    {teaser.attachments.length} attachment{teaser.attachments.length === 1 ? "" : "s"} — sign in to view
                  </p>
                )}
                {metaLine(teaser)}
                <p className="mt-3 text-xs font-semibold" style={{ color: "var(--color-text-muted)" }}>
                  {isLoggedIn ? "Tap to open the thread →" : "Sign in to open the thread →"}
                </p>
              </article>
            </section>
          )}

          <div className="mt-6 flex flex-col gap-3">
            {rest.map((q) => (
              <article
                key={q.id}
                onClick={() => openQuestion(q)}
                className="cursor-pointer rounded-[var(--radius-sm)] border p-4"
                style={{ borderColor: "var(--color-border)", background: "var(--color-surface)" }}
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 text-sm font-semibold leading-snug" style={{ color: "var(--color-text)" }}>
                    {q.title}
                  </span>
                  {q.isPinned && <PinnedBadge />}
                  {q.paperCode && <PaperCodeTag code={q.paperCode} />}
                </span>
                <p className="mt-1 line-clamp-2 break-words text-sm leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
                  {q.body}
                </p>
                {metaLine(q)}
              </article>
            ))}
          </div>

          {hasMore && (
            <div className="mt-6 text-center">
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                className="btn rounded-[var(--radius-sm)] px-5 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loadingMore ? "Loading…" : "Load more"}
              </button>
              {loadMoreError && <p className="mt-2 text-sm text-red-600">{loadMoreError}</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
