"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { DoubtAnswer, DoubtQuestion } from "@/lib/doubts";
import { markdownToHtmlWithKatex } from "@/lib/client-markdown";
import MarkdownEditor from "../MarkdownEditor";
import { relativeTime, netScore } from "../relativeTime";

// Same strings as DOUBTS_REPORT_REASONS in src/lib/doubts.ts (that lib
// is server-only, so the values are repeated here, not imported).
const REPORT_REASONS = ["spam", "not useful", "wrong", "offensive"] as const;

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

function AiBadge() {
  return (
    <span
      className="inline-flex items-center rounded-[var(--radius-sm)] px-2 py-0.5 text-[11px] font-bold"
      style={{ color: "#6d28d9", background: "#ede9fe" }}
    >
      Muse AI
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

function attachmentUrl(key: string): string {
  return `/api/doubts/attachments/${key.split("/").map(encodeURIComponent).join("/")}`;
}

async function apiJson(res: Response): Promise<{ error?: string } | null> {
  return (await res.json().catch(() => null)) as { error?: string } | null;
}

// Spacing for the block elements the Markdown renderer emits (paragraphs,
// lists, display-math blocks), scoped to this wrapper so the output keeps
// the thread's own typography (text-sm, leading-relaxed, --color-text)
// instead of bringing in another stylesheet's styles.
const RENDERED_BODY_SPACING =
  "[&_p]:my-2 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 " +
  "[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-0.5 " +
  "[&_.equation-block]:my-2 [&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden";

// Renders a stored Markdown body through the existing client-markdown
// renderer (marked + KaTeX, DOMPurify-sanitized), so $...$ / $$...$$ math
// and **bold** / lists render instead of showing as raw text. The renderer
// needs `window` (DOMPurify has no sanitize function in Node — verified),
// and this is a server-rendered client component, so the HTML is computed
// in an effect after mount; SSR / first paint show the same plain text as
// before, then swap to the rendered output with no hydration mismatch
// (server and first client render are identical).
function RenderedBody({ body, className }: { body: string; className: string }) {
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => {
    setHtml(markdownToHtmlWithKatex(body));
  }, [body]);
  if (html === null) {
    return (
      <p className={`${className} whitespace-pre-wrap`} style={{ color: "var(--color-text)" }}>
        {body}
      </p>
    );
  }
  return (
    <div
      className={`${className} ${RENDERED_BODY_SPACING}`}
      style={{ color: "var(--color-text)" }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export default function DoubtsThreadClient({
  question: initialQuestion,
  initialAnswers,
  currentUserId,
  isModerator,
}: {
  question: DoubtQuestion;
  initialAnswers: DoubtAnswer[];
  currentUserId: string;
  isModerator: boolean;
}) {
  const router = useRouter();
  const [question, setQuestion] = useState<DoubtQuestion>(initialQuestion);
  const [answers, setAnswers] = useState<DoubtAnswer[]>(initialAnswers);
  const [userVotes, setUserVotes] = useState<Record<string, 1 | -1 | null>>({});
  const [error, setError] = useState<string | null>(null);

  // Question editing (inline).
  const [editingQ, setEditingQ] = useState(false);
  const [qTitle, setQTitle] = useState(initialQuestion.title);
  const [qBody, setQBody] = useState(initialQuestion.body);
  const [qPaperCode, setQPaperCode] = useState(initialQuestion.paperCode ?? "");

  // Answer editing (inline, one at a time).
  const [editingAnswerId, setEditingAnswerId] = useState<string | null>(null);
  const [editAnswerBody, setEditAnswerBody] = useState("");

  // Reporting (one target at a time).
  const [reportingKey, setReportingKey] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState<string>(REPORT_REASONS[0]);
  const [reported, setReported] = useState<Record<string, boolean>>({});

  // Answer composer.
  const [answerBody, setAnswerBody] = useState("");
  const [postingAnswer, setPostingAnswer] = useState(false);

  const [busy, setBusy] = useState<string | null>(null);

  // Edit is OWNER ONLY in the real API (PATCH 403s for moderators —
  // the lib's updateDoubtsQuestion/Answer enforce owner-only too);
  // delete is owner OR moderator.
  const canEditQuestion = question.userId === currentUserId;
  const canManageQuestion =
    question.userId === currentUserId || isModerator;

  async function vote(
    targetType: "question" | "answer",
    targetId: string,
    vote: 1 | -1,
  ) {
    setError(null);
    try {
      const res = await fetch("/api/doubts/vote", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetType, targetId, vote }),
      });
      if (!res.ok) {
        const data = await apiJson(res);
        throw new Error(data?.error ?? "Could not record your vote.");
      }
      const data = (await res.json()) as {
        upvotes: number;
        downvotes: number;
        userVote: 1 | -1 | null;
      };
      setUserVotes((prev) => ({
        ...prev,
        [`${targetType}:${targetId}`]: data.userVote,
      }));
      if (targetType === "question") {
        setQuestion((q) => ({ ...q, upvotes: data.upvotes, downvotes: data.downvotes }));
      } else {
        setAnswers((prev) =>
          prev.map((a) =>
            a.id === targetId
              ? { ...a, upvotes: data.upvotes, downvotes: data.downvotes }
              : a,
          ),
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record your vote.");
    }
  }

  function voteButtons(
    targetType: "question" | "answer",
    targetId: string,
    upvotes: number,
    downvotes: number,
  ) {
    const mine = userVotes[`${targetType}:${targetId}`] ?? null;
    const btn = (v: 1 | -1, label: string, icon: string) => (
      <button
        key={v}
        type="button"
        onClick={() => void vote(targetType, targetId, v)}
        aria-label={`${label} (${v === 1 ? upvotes : downvotes})`}
        aria-pressed={mine === v}
        className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border px-2 py-1 text-xs font-semibold"
        style={{
          borderColor: "var(--color-border)",
          background:
            mine === v ? "var(--color-surface-container, #e2e8f0)" : "transparent",
          color: "var(--color-text)",
        }}
      >
        <span className="material-symbols-outlined text-base" aria-hidden="true">
          {icon}
        </span>
        {v === 1 ? upvotes : downvotes}
      </button>
    );
    return (
      <span className="flex items-center gap-1.5">
        {btn(1, "Upvote", "thumb_up")}
        {btn(-1, "Downvote", "thumb_down")}
        <span className="text-xs" style={{ color: "var(--color-text-muted)" }}>
          {netScore(upvotes, downvotes)} score
        </span>
      </span>
    );
  }

  function reportControls(targetType: "question" | "answer", targetId: string) {
    const key = `${targetType}:${targetId}`;
    if (reported[key]) {
      return (
        <span className="text-xs" style={{ color: "var(--color-text-muted)" }}>
          Reported
        </span>
      );
    }
    if (reportingKey === key) {
      return (
        <span className="flex flex-wrap items-center gap-2">
          <select
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            className="input-field w-auto px-2 py-1 text-xs"
            aria-label="Report reason"
          >
            {REPORT_REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void submitReport(targetType, targetId)}
            className="btn rounded-[var(--radius-sm)] px-3 py-1 text-xs font-semibold"
          >
            Send report
          </button>
          <button
            type="button"
            onClick={() => setReportingKey(null)}
            className="text-xs font-semibold underline"
          >
            Cancel
          </button>
        </span>
      );
    }
    return (
      <button
        type="button"
        onClick={() => {
          setReportReason(REPORT_REASONS[0]);
          setReportingKey(key);
        }}
        className="text-xs font-semibold underline"
        style={{ color: "var(--color-text-muted)" }}
      >
        Report
      </button>
    );
  }

  async function submitReport(targetType: "question" | "answer", targetId: string) {
    setError(null);
    try {
      const res = await fetch("/api/doubts/report", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetType, targetId, reason: reportReason }),
      });
      if (!res.ok) {
        const data = await apiJson(res);
        throw new Error(data?.error ?? "Could not send the report.");
      }
      setReported((prev) => ({ ...prev, [`${targetType}:${targetId}`]: true }));
      setReportingKey(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the report.");
    }
  }

  async function saveQuestionEdit() {
    if (!qTitle.trim() || !qBody.trim()) {
      setError("Title and details are both required.");
      return;
    }
    setBusy("edit-q");
    setError(null);
    try {
      const res = await fetch(`/api/doubts/questions/${question.id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        // Real API field names (snake_case): { title, body, paper_code }.
        body: JSON.stringify({
          title: qTitle.trim(),
          body: qBody.trim(),
          paper_code: qPaperCode.trim() || null,
        }),
      });
      if (!res.ok) {
        const data = await apiJson(res);
        throw new Error(data?.error ?? "Could not save the edit.");
      }
      setQuestion((q) => ({
        ...q,
        title: qTitle.trim(),
        body: qBody.trim(),
        paperCode: qPaperCode.trim() || null,
      }));
      setEditingQ(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the edit.");
    } finally {
      setBusy(null);
    }
  }

  async function deleteQuestion() {
    if (!window.confirm("Delete this doubt? It will be hidden from everyone.")) return;
    setBusy("del-q");
    setError(null);
    try {
      const res = await fetch(`/api/doubts/questions/${question.id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        const data = await apiJson(res);
        throw new Error(data?.error ?? "Could not delete the doubt.");
      }
      router.push("/doubts");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the doubt.");
    } finally {
      setBusy(null);
    }
  }

  async function togglePin() {
    // Pinning is OWNER ONLY in the real API (POST .../pin 403s for
    // anyone else, including moderators) — the UI mirrors that by
    // showing the button only to the question author (canEditQuestion).
    const next = !question.isPinned;
    setBusy("pin-q");
    setError(null);
    try {
      const res = await fetch(`/api/doubts/questions/${question.id}/pin`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pinned: next }),
      });
      if (!res.ok) {
        const data = await apiJson(res);
        throw new Error(data?.error ?? "Could not change the pin.");
      }
      const data = (await res.json()) as { is_pinned: boolean };
      setQuestion((q) => ({ ...q, isPinned: data.is_pinned }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change the pin.");
    } finally {
      setBusy(null);
    }
  }

  async function saveAnswerEdit(answerId: string) {
    if (!editAnswerBody.trim()) {
      setError("An answer cannot be empty.");
      return;
    }
    setBusy(`edit-a-${answerId}`);
    setError(null);
    try {
      const res = await fetch(`/api/doubts/answers/${answerId}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: editAnswerBody.trim() }),
      });
      if (!res.ok) {
        const data = await apiJson(res);
        throw new Error(data?.error ?? "Could not save the edit.");
      }
      setAnswers((prev) =>
        prev.map((a) => (a.id === answerId ? { ...a, body: editAnswerBody.trim() } : a)),
      );
      setEditingAnswerId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the edit.");
    } finally {
      setBusy(null);
    }
  }

  async function deleteAnswer(answerId: string) {
    if (!window.confirm("Delete this answer? It will be hidden from everyone.")) return;
    setBusy(`del-a-${answerId}`);
    setError(null);
    try {
      const res = await fetch(`/api/doubts/answers/${answerId}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        const data = await apiJson(res);
        throw new Error(data?.error ?? "Could not delete the answer.");
      }
      setAnswers((prev) =>
        prev.map((a) => (a.id === answerId ? { ...a, deletedAt: Date.now() } : a)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the answer.");
    } finally {
      setBusy(null);
    }
  }

  async function postAnswer(e: React.FormEvent) {
    e.preventDefault();
    if (!answerBody.trim()) return;
    setPostingAnswer(true);
    setError(null);
    try {
      const res = await fetch(`/api/doubts/questions/${question.id}/answers`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: answerBody.trim() }),
      });
      if (!res.ok) {
        const data = await apiJson(res);
        throw new Error(data?.error ?? "Could not post your answer.");
      }
      setAnswerBody("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post your answer.");
    } finally {
      setPostingAnswer(false);
    }
  }

  return (
    <div>
      {error && (
        <p className="mb-4 rounded-[var(--radius-sm)] border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {/* ── Question card ── */}
      <article
        className="rounded-[var(--radius-sm)] border p-4"
        style={{ borderColor: "var(--color-border)", background: "var(--color-surface)" }}
      >
        {editingQ ? (
          <div className="space-y-3">
            <input
              value={qTitle}
              onChange={(e) => setQTitle(e.target.value)}
              maxLength={200}
              className="input-field"
              aria-label="Question title"
            />
            <MarkdownEditor
              value={qBody}
              onChange={setQBody}
              placeholder="Describe your doubt in detail — what you tried, where you got stuck…"
              rows={5}
              maxLength={5000}
              ariaLabel="Question details"
            />
            <input
              value={qPaperCode}
              onChange={(e) => setQPaperCode(e.target.value)}
              placeholder="Paper code (optional)"
              maxLength={20}
              className="input-field"
              aria-label="Paper code"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void saveQuestionEdit()}
                disabled={busy === "edit-q"}
                className="btn-primary rounded-[var(--radius-sm)] px-4 py-2 text-sm font-semibold disabled:opacity-60"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingQ(false);
                  setQTitle(question.title);
                  setQBody(question.body);
                  setQPaperCode(question.paperCode ?? "");
                }}
                className="btn rounded-[var(--radius-sm)] px-4 py-2 text-sm font-semibold"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            <span className="flex flex-wrap items-center gap-2">
              <h1 className="min-w-0 flex-1 text-lg font-bold leading-snug" style={{ color: "var(--color-text)" }}>
                {question.title}
              </h1>
              {question.isPinned && <PinnedBadge />}
              {question.paperCode && (
                <span
                  className="inline-flex items-center rounded-[var(--radius-sm)] px-2 py-0.5 text-[11px] font-bold"
                  style={{
                    color: "var(--color-text-muted)",
                    background: "var(--color-surface-container, #f1f5f9)",
                  }}
                >
                  {question.paperCode}
                </span>
              )}
            </span>
            <RenderedBody body={question.body} className="mt-3 break-words text-sm leading-relaxed" />
            {question.attachments && question.attachments.length > 0 && (
              <div className="mt-4 space-y-3">
                {question.attachments.map((a) =>
                  a.type.startsWith("image/") ? (
                    <img
                      key={a.key}
                      src={attachmentUrl(a.key)}
                      alt={a.name}
                      className="max-w-full rounded-[var(--radius-sm)]"
                    />
                  ) : (
                    <a
                      key={a.key}
                      href={attachmentUrl(a.key)}
                      download={a.name}
                      className="flex items-center gap-2 text-sm font-semibold underline break-words"
                    >
                      <span className="material-symbols-outlined text-base" aria-hidden="true">
                        picture_as_pdf
                      </span>
                      {a.name}
                    </a>
                  ),
                )}
              </div>
            )}
            <span className="mt-3 flex flex-wrap items-center gap-2 text-xs" style={{ color: "var(--color-text-muted)" }}>
              <span>{question.authorName}</span>
              {question.isModerator && <ModeratorBadge />}
              <span aria-hidden="true">·</span>
              <span>{relativeTime(question.createdAt)}</span>
              {question.status !== "open" && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{question.status}</span>
                </>
              )}
            </span>
          </>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-3 border-t pt-3" style={{ borderColor: "var(--color-border)" }}>
          {voteButtons("question", question.id, question.upvotes, question.downvotes)}
          {reportControls("question", question.id)}
          {canEditQuestion && !editingQ && (
            <button
              type="button"
              onClick={() => setEditingQ(true)}
              className="text-xs font-semibold underline"
              style={{ color: "var(--color-text-muted)" }}
            >
              Edit
            </button>
          )}
          {canEditQuestion && !editingQ && (
            <button
              type="button"
              onClick={() => void togglePin()}
              disabled={busy === "pin-q"}
              className="text-xs font-semibold underline disabled:opacity-60"
              style={{ color: "var(--color-text-muted)" }}
            >
              {question.isPinned ? "Unpin" : "Pin"}
            </button>
          )}
          {canManageQuestion && (
            <button
              type="button"
              onClick={() => void deleteQuestion()}
              disabled={busy === "del-q"}
              className="text-xs font-semibold underline text-red-600 disabled:opacity-60"
            >
              Delete
            </button>
          )}
        </div>
      </article>

      {/* ── Answers, oldest first ── */}
      <h2 className="mt-8 text-base font-bold">
        {answers.length} answer{answers.length === 1 ? "" : "s"}
      </h2>
      <div className="mt-3 flex flex-col gap-3">
        {answers.length === 0 && (
          <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>
            No answers yet. Be the first to help.
          </p>
        )}
        {answers.map((a) => {
          const canManage = a.userId === currentUserId || isModerator;
          const canEdit = a.userId === currentUserId;
          if (a.deletedAt != null) {
            return (
              <article
                key={a.id}
                className="rounded-[var(--radius-sm)] border p-4"
                style={{ borderColor: "var(--color-border)", background: "var(--color-surface)" }}
              >
                <p className="text-sm italic" style={{ color: "var(--color-text-muted)" }}>
                  [deleted]
                </p>
              </article>
            );
          }
          return (
            <article
              key={a.id}
              className="rounded-[var(--radius-sm)] border p-4"
              style={{ borderColor: "var(--color-border)", background: "var(--color-surface)" }}
            >
              <span className="flex flex-wrap items-center gap-2 text-xs" style={{ color: "var(--color-text-muted)" }}>
                {/* AI rows render via the lib's getDoubtsUserDisplay
                    derivation (server-mapped authorName "Muse AI",
                    isAi flag) — never a real user's name. */}
                <span className="font-semibold" style={{ color: "var(--color-text)" }}>
                  {a.authorName}
                </span>
                {a.isAi && <AiBadge />}
                {a.isModerator && !a.isAi && <ModeratorBadge />}
                <span aria-hidden="true">·</span>
                <span>{relativeTime(a.createdAt)}</span>
              </span>
              {editingAnswerId === a.id ? (
                <div className="mt-3 space-y-3">
                  <MarkdownEditor
                    value={editAnswerBody}
                    onChange={setEditAnswerBody}
                    placeholder="Write your answer — show working where it helps."
                    rows={4}
                    ariaLabel="Edit answer"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void saveAnswerEdit(a.id)}
                      disabled={busy === `edit-a-${a.id}`}
                      className="btn-primary rounded-[var(--radius-sm)] px-4 py-2 text-sm font-semibold disabled:opacity-60"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingAnswerId(null)}
                      className="btn rounded-[var(--radius-sm)] px-4 py-2 text-sm font-semibold"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <RenderedBody body={a.body} className="mt-2 break-words text-sm leading-relaxed" />
              )}
              <div className="mt-3 flex flex-wrap items-center gap-3 border-t pt-3" style={{ borderColor: "var(--color-border)" }}>
                {voteButtons("answer", a.id, a.upvotes, a.downvotes)}
                {reportControls("answer", a.id)}
                {canEdit && editingAnswerId !== a.id && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditAnswerBody(a.body);
                      setEditingAnswerId(a.id);
                    }}
                    className="text-xs font-semibold underline"
                    style={{ color: "var(--color-text-muted)" }}
                  >
                    Edit
                  </button>
                )}
                {canManage && (
                  <button
                    type="button"
                    onClick={() => void deleteAnswer(a.id)}
                    disabled={busy === `del-a-${a.id}`}
                    className="text-xs font-semibold underline text-red-600 disabled:opacity-60"
                  >
                    Delete
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* ── Answer composer ── */}
      <form
        onSubmit={postAnswer}
        className="mt-8 space-y-3 rounded-[var(--radius-sm)] border p-4"
        style={{ borderColor: "var(--color-border)", background: "var(--color-surface)" }}
      >
        <h2 className="text-base font-bold">Your answer</h2>
        <MarkdownEditor
          value={answerBody}
          onChange={setAnswerBody}
          placeholder="Write your answer — show working where it helps."
          rows={4}
          maxLength={5000}
          ariaLabel="Your answer"
        />
        <button
          type="submit"
          disabled={postingAnswer || !answerBody.trim()}
          className="btn-primary rounded-[var(--radius-sm)] px-5 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
        >
          {postingAnswer ? "Posting…" : "Post answer"}
        </button>
      </form>
    </div>
  );
}
