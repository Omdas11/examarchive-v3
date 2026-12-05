"use client";

import { useState } from "react";
import type { AiAccessStatus } from "@/lib/ai-access";

const ACCESS_COPY =
  "AI Notes cost Tickets — 5 per paper's notes. This is in early development, so generations can have mistakes. Use them carefully and check against your syllabus.";

/**
 * Request-access card for AI Notes. Agent 3 renders this on /ai-content
 * (this component is NOT rendered anywhere by itself).
 *
 * Props:
 * - `initialStatus`: the server-side access status for the viewer, so the
 *   page renders the correct state without a client fetch.
 * - `isLoggedIn` (optional): true when the viewer is signed in. When
 *   omitted, a 401 from the API is treated as signed out.
 *
 * Behaviour: clicking "Request Access" while signed out shows a sign-in
 * prompt linking to /login (back to /ai-content after sign-in). While
 * signed in it POSTs to /api/ai/request-access and flips to the disabled
 * "Access requested" state on success.
 */
export default function AiNotesRequestAccess({
  initialStatus,
  isLoggedIn,
}: {
  initialStatus: AiAccessStatus;
  isLoggedIn?: boolean;
}) {
  const [status, setStatus] = useState<AiAccessStatus>(initialStatus);
  const [requesting, setRequesting] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function requestAccess() {
    if (isLoggedIn === false) {
      setNeedsSignIn(true);
      return;
    }
    setRequesting(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/request-access", {
        method: "POST",
        credentials: "include",
      });
      const data = (await res.json()) as {
        requested?: boolean;
        status?: AiAccessStatus;
        error?: string;
      };
      if (res.status === 401) {
        setNeedsSignIn(true);
        return;
      }
      if (!res.ok) {
        throw new Error(
          data.error ?? "Could not send the request. Please try again.",
        );
      }
      if (data.status) setStatus(data.status);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not send the request. Please try again.",
      );
    } finally {
      setRequesting(false);
    }
  }

  const buttonLabel =
    status === "pending"
      ? "Access requested"
      : status === "approved"
        ? "Access approved"
        : status === "denied"
          ? "Access denied"
          : requesting
            ? "Requesting…"
            : "Request Access";

  return (
    <div className="card p-5">
      <h2 className="text-lg font-semibold">AI Notes Access</h2>
      <p className="mt-1 text-sm" style={{ color: "var(--color-text-muted)" }}>
        {ACCESS_COPY}
      </p>

      {status === "pending" && (
        <p className="mt-3 text-sm" style={{ color: "var(--color-text-muted)" }}>
          Your request is pending review. You will be able to generate AI
          Notes once an admin approves it.
        </p>
      )}
      {status === "denied" && (
        <p className="mt-3 text-sm" style={{ color: "var(--color-text-muted)" }}>
          Your request was not approved. If you think this is a mistake,
          contact support.
        </p>
      )}

      {needsSignIn ? (
        <div className="mt-4">
          <p className="text-sm font-medium">Sign in to request access.</p>
          <a
            href="/login?redirect=/ai-content"
            className="btn-primary mt-3 inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            Sign in with Google
          </a>
        </div>
      ) : (
        <button
          type="button"
          onClick={requestAccess}
          disabled={status !== "none" || requesting}
          className="btn-primary mt-4 inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
        >
          {buttonLabel}
        </button>
      )}

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    </div>
  );
}
