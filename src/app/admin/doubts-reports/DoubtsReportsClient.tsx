"use client";

import { useState } from "react";
import type { DoubtReport, DoubtReportStatus } from "@/lib/doubts";
import { relativeTime } from "../../doubts/relativeTime";

type Filter = "all" | DoubtReportStatus;

function statusBadge(status: DoubtReportStatus) {
  const style =
    status === "reviewed"
      ? { background: "#dcfce7", color: "#166534" }
      : status === "dismissed"
        ? { background: "#fee2e2", color: "#991b1b" }
        : { background: "#fef3c7", color: "#92400e" };
  return (
    <span
      className="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize"
      style={style}
    >
      {status}
    </span>
  );
}

export default function DoubtsReportsClient({
  initialReports,
  reporterNames,
  answerQuestionIds,
}: {
  initialReports: DoubtReport[];
  reporterNames: Record<string, string>;
  answerQuestionIds: Record<string, string>;
}) {
  const [reports, setReports] = useState<DoubtReport[]>(initialReports);
  const [filter, setFilter] = useState<Filter>("all");
  const [acting, setActing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const openCount = reports.filter((r) => r.status === "open").length;
  const shown = filter === "all" ? reports : reports.filter((r) => r.status === filter);

  async function setStatus(reportId: string, status: "reviewed" | "dismissed") {
    setActing(reportId);
    setError(null);
    try {
      const res = await fetch(`/api/doubts/reports/${reportId}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "Could not update the report.");
      }
      setReports((prev) => prev.map((r) => (r.id === reportId ? { ...r, status } : r)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the report.");
    } finally {
      setActing(null);
    }
  }

  function targetHref(r: DoubtReport): string {
    if (r.targetType === "question") return `/doubts/${r.targetId}`;
    const qid = answerQuestionIds[r.targetId];
    return qid ? `/doubts/${qid}` : "/doubts";
  }

  return (
    <div>
      <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>
        {openCount} open report{openCount !== 1 ? "s" : ""} · {reports.length} total
      </p>

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter reports by status">
        {(["all", "open", "reviewed", "dismissed"] as Filter[]).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            aria-pressed={filter === f}
            className="rounded-[var(--radius-sm)] border px-3 py-1.5 text-xs font-semibold capitalize"
            style={{
              borderColor: "var(--color-border)",
              background:
                filter === f ? "var(--color-surface-container, #e2e8f0)" : "var(--color-surface)",
              color: "var(--color-text)",
            }}
          >
            {f}
          </button>
        ))}
      </div>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      {shown.length === 0 ? (
        <p className="mt-6 text-sm" style={{ color: "var(--color-text-muted)" }}>
          No reports{filter === "all" ? " yet." : ` with status "${filter}".`}
        </p>
      ) : (
        <div className="mt-6 flex flex-col gap-3">
          {shown.map((r) => (
            <article
              key={r.id}
              className="rounded-[var(--radius-sm)] border p-4"
              style={{ borderColor: "var(--color-border)", background: "var(--color-surface)" }}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold capitalize" style={{ color: "var(--color-text)" }}>
                  {r.reason}
                </span>
                {statusBadge(r.status)}
                <span
                  className="inline-flex items-center rounded-[var(--radius-sm)] px-2 py-0.5 text-[11px] font-bold"
                  style={{
                    color: "var(--color-text-muted)",
                    background: "var(--color-surface-container, #f1f5f9)",
                  }}
                >
                  {r.targetType}
                </span>
                <span className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                  {relativeTime(r.createdAt)}
                </span>
              </div>
              <p className="mt-2 text-xs" style={{ color: "var(--color-text-muted)" }}>
                Reported by {reporterNames[r.userId] ?? "Anonymous"}
              </p>
              <a
                href={targetHref(r)}
                className="mt-2 block break-words text-sm font-semibold underline"
                style={{ color: "var(--color-text)" }}
              >
                {r.targetType === "question"
                  ? (r.targetTitle ?? "[deleted question]")
                  : (r.targetExcerpt ?? "[deleted answer]")}
              </a>
              {r.status === "open" && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void setStatus(r.id, "reviewed")}
                    disabled={acting === r.id}
                    className="btn-primary rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Mark reviewed
                  </button>
                  <button
                    type="button"
                    onClick={() => void setStatus(r.id, "dismissed")}
                    disabled={acting === r.id}
                    className="btn rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Dismiss
                  </button>
                </div>
              )}
              {r.status !== "open" && r.reviewedBy && (
                <p className="mt-2 text-xs" style={{ color: "var(--color-text-muted)" }}>
                  Reviewed by {reporterNames[r.reviewedBy] ?? r.reviewedBy}
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
