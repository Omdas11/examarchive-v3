"use client";

import { useState } from "react";
import type {
  AiAccessRequest,
  AiAccessRequestStatus,
} from "@/lib/ai-access";
import { decideAiAccessRequest } from "./actions";

function formatRequestedAt(epochSeconds: number): string {
  if (!epochSeconds) return "—";
  return new Date(epochSeconds * 1000).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function statusBadge(status: AiAccessRequestStatus) {
  const style =
    status === "approved"
      ? { background: "#dcfce7", color: "#166534" }
      : status === "denied"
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

/**
 * Client table for the admin AI Notes access list. Approve / Deny call
 * the `decideAiAccessRequest` server action (admin-gated server-side)
 * and update the row in place on success.
 */
export default function AiAccessClient({
  initialRequests,
}: {
  initialRequests: AiAccessRequest[];
}) {
  const [requests, setRequests] =
    useState<AiAccessRequest[]>(initialRequests);
  const [acting, setActing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pendingCount = requests.filter((r) => r.status === "pending").length;

  async function act(
    userId: string,
    decision: "approved" | "denied",
  ) {
    setActing(userId);
    setError(null);
    const result = await decideAiAccessRequest(userId, decision);
    if (!result.ok) {
      setError(result.error ?? "Could not update the request.");
    } else {
      setRequests((prev) =>
        prev.map((r) =>
          r.user_id === userId
            ? { ...r, status: decision, decided_at: Math.floor(Date.now() / 1000) }
            : r,
        ),
      );
    }
    setActing(null);
  }

  return (
    <div>
      <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>
        {pendingCount} pending request{pendingCount !== 1 ? "s" : ""} ·{" "}
        {requests.length} total
      </p>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      {requests.length === 0 ? (
        <p className="mt-6 text-sm" style={{ color: "var(--color-text-muted)" }}>
          No access requests yet.
        </p>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b" style={{ borderColor: "var(--color-border)" }}>
                <th className="py-2 pr-3 font-semibold">Name</th>
                <th className="py-2 pr-3 font-semibold">Email</th>
                <th className="py-2 pr-3 font-semibold">Requested</th>
                <th className="py-2 pr-3 font-semibold">Status</th>
                <th className="py-2 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((row) => (
                <tr
                  key={row.user_id}
                  className="border-b align-top"
                  style={{ borderColor: "var(--color-border)" }}
                >
                  <td className="py-3 pr-3 font-medium">
                    {row.name || "—"}
                  </td>
                  <td className="py-3 pr-3">{row.email || "—"}</td>
                  <td className="py-3 pr-3 whitespace-nowrap">
                    {formatRequestedAt(row.requested_at)}
                  </td>
                  <td className="py-3 pr-3">{statusBadge(row.status)}</td>
                  <td className="py-3">
                    {row.status === "pending" ? (
                      <span className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void act(row.user_id, "approved")}
                          disabled={acting === row.user_id}
                          className="btn-primary rounded-lg px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void act(row.user_id, "denied")}
                          disabled={acting === row.user_id}
                          className="btn rounded-lg px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          Deny
                        </button>
                      </span>
                    ) : (
                      <span
                        className="text-xs"
                        style={{ color: "var(--color-text-muted)" }}
                      >
                        Decided
                        {row.decided_at
                          ? ` ${formatRequestedAt(row.decided_at)}`
                          : ""}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
