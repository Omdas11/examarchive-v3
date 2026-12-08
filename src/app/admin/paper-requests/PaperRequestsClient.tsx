"use client";

import { useState } from "react";
import type { PaperRequest, PaperRequestStatus } from "@/lib/paper-requests";
import { relativeTime } from "../../doubts/relativeTime";

type Filter = "all" | PaperRequestStatus;

const STATUSES: PaperRequestStatus[] = ["pending", "found", "delivered"];

function statusBadge(status: PaperRequestStatus) {
  const style =
    status === "delivered"
      ? { background: "#dcfce7", color: "#166534" }
      : status === "found"
        ? { background: "#dbeafe", color: "#1e40af" }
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

function formatCreatedAt(ms: number): string {
  if (!ms) return "";
  return new Date(ms).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function PaperRequestsClient({
  initialRequests,
}: {
  initialRequests: PaperRequest[];
}) {
  const [requests, setRequests] = useState<PaperRequest[]>(initialRequests);
  const [filter, setFilter] = useState<Filter>("all");
  const [acting, setActing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pendingCount = requests.filter((r) => r.status === "pending").length;
  const shown =
    filter === "all" ? requests : requests.filter((r) => r.status === filter);

  async function setStatus(requestId: string, status: PaperRequestStatus) {
    setActing(requestId);
    setError(null);
    try {
      const res = await fetch(`/api/paper-requests/${requestId}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "Could not update the request.");
      }
      const data = (await res.json().catch(() => null)) as {
        request?: PaperRequest;
      } | null;
      setRequests((prev) =>
        prev.map((r) =>
          r.id === requestId
            ? (data?.request ?? { ...r, status })
            : r,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the request.");
    } finally {
      setActing(null);
    }
  }

  return (
    <div>
      <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>
        {pendingCount} pending · {requests.length} total
      </p>

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter requests by status">
        {(["all", ...STATUSES] as Filter[]).map((f) => (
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
          No paper requests yet.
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
                <span className="text-base font-bold" style={{ color: "var(--color-text)" }}>
                  {r.paperCode}
                  {r.paperName ? ` — ${r.paperName}` : ""}
                </span>
                {statusBadge(r.status)}
                <span className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                  {relativeTime(r.createdAt)}
                </span>
              </div>
              <p className="mt-2 text-sm" style={{ color: "var(--color-text-muted)" }}>
                {[r.subject, r.semester, r.institution]
                  .filter((v): v is string => v != null && v !== "")
                  .join(" · ") || "No subject / semester / institution given."}
              </p>
              <p className="mt-2 text-sm">
                <a
                  href={`mailto:${r.email}`}
                  className="font-semibold underline"
                  style={{ color: "var(--color-text)" }}
                >
                  {r.email}
                </a>
                <span className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                  {" "}· Requested by {r.requesterName} · {formatCreatedAt(r.createdAt)}
                </span>
              </p>
              <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={`Change status for ${r.paperCode}`}>
                {STATUSES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void setStatus(r.id, s)}
                    disabled={acting === r.id || r.status === s}
                    aria-pressed={r.status === s}
                    className={
                      r.status === s
                        ? "btn-primary rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                        : "btn rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-semibold capitalize disabled:cursor-not-allowed disabled:opacity-60"
                    }
                  >
                    {s}
                  </button>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
