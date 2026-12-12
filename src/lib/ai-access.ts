/**
 * AI Notes access (Ticket pipeline, request-access step).
 *
 * Access is gated behind a manual request: a signed-in user asks for
 * access, an admin approves or denies it, and only then can the user
 * generate AI Notes (Agent 3 wires the gate into /ai-content).
 *
 * Storage: D1 table `ai_notes_access_requests` (created by Agent 1's
 * migration — this module never creates it):
 *   user_id TEXT PRIMARY KEY, name TEXT, email TEXT,
 *   requested_at INTEGER (epoch seconds), status TEXT
 *   ('pending' | 'approved' | 'denied'), decided_at INTEGER (nullable).
 */
import { getD1 } from "./d1";
import { isAdmin, isFounder } from "./roles";
import type { UserProfile } from "@/types";

/**
 * The founder's user id — always treated as approved. The codebase's
 * canonical founder check is role-based (`isFounder` in ./roles); the id
 * check covers callers that only have a user id, and `getAiAccessStatus`
 * applies both when it receives a full profile.
 */
export const FOUNDER_USER_ID = "4f964c6e-175b-48ac-bfe7-86284c4f9d08";

/** Access state for one user. 'none' means no request row exists. */
export type AiAccessStatus = "none" | "pending" | "approved" | "denied";

/** Statuses a request row can hold (no 'none' — that is "no row"). */
export type AiAccessRequestStatus = "pending" | "approved" | "denied";

/** One row of `ai_notes_access_requests`. */
export interface AiAccessRequest {
  user_id: string;
  name: string | null;
  email: string | null;
  /** Epoch seconds. */
  requested_at: number;
  status: AiAccessRequestStatus;
  /** Epoch seconds, null until an admin decides. */
  decided_at: number | null;
}

interface AiAccessRow {
  user_id: string;
  name: string | null;
  email: string | null;
  requested_at: number;
  status: string;
  decided_at: number | null;
}

function isValidRequestStatus(
  value: string,
): value is AiAccessRequestStatus {
  return value === "pending" || value === "approved" || value === "denied";
}

function toAiAccessRequest(row: AiAccessRow): AiAccessRequest {
  const status = row.status ?? "";
  return {
    user_id: row.user_id,
    name: row.name ?? null,
    email: row.email ?? null,
    requested_at: Number(row.requested_at ?? 0),
    status: isValidRequestStatus(status) ? status : "pending",
    decided_at: row.decided_at == null ? null : Number(row.decided_at),
  };
}

/**
 * The AI Notes access status for a user. Accepts a user id or a full
 * profile (the profile form also applies the role-based founder check).
 *
 * Returns 'none' when the user has never requested access, and also when
 * the table does not exist yet or D1 is unreachable — the page then
 * renders the request button instead of breaking.
 */
export async function getAiAccessStatus(
  user: string | UserProfile,
): Promise<AiAccessStatus> {
  const userId = typeof user === "string" ? user : user.id;
  if (
    userId === FOUNDER_USER_ID ||
    (typeof user !== "string" && isFounder(user.role))
  ) {
    return "approved";
  }
  try {
    const db = await getD1();
    const row = await db
      .prepare(
        "SELECT status FROM ai_notes_access_requests WHERE user_id = ? LIMIT 1",
      )
      .bind(userId)
      .first<{ status: string }>();
    if (!row) return "none";
    return isValidRequestStatus(row.status) ? row.status : "none";
  } catch {
    // Table not created yet or D1 down: treat as no request.
    return "none";
  }
}

/**
 * AI Notes supporter gate (2026-12-12): generation is exclusive to
 * Supporters (active Rs 29/month pass), plus founder/admin. This
 * replaces the manual Request Access approval as the generation gate;
 * the request table/admin page remain as history only. Early access
 * framing, public launch 1 Jan 2027 — supporters generate now.
 */
export async function hasAiNotesAccess(user: UserProfile): Promise<boolean> {
  if (user.id === FOUNDER_USER_ID || isFounder(user.role) || isAdmin(user.role)) {
    return true;
  }
  try {
    const db = await getD1();
    const row = await db
      .prepare(
        "SELECT id FROM user_passes WHERE user_id = ? AND pass_id = 'supporter' AND status = 'active' AND expires_at > ? LIMIT 1",
      )
      .bind(user.id, Date.now())
      .first<{ id: string }>();
    return !!row;
  } catch {
    return false;
  }
}

/**
 * All access requests, newest first. Admin only — callers must gate with
 * `isAdmin` before calling. Returns [] when the table does not exist yet
 * or D1 is unreachable, so the admin page still renders.
 */
export async function listAiAccessRequests(): Promise<AiAccessRequest[]> {
  try {
    const db = await getD1();
    const { results } = await db
      .prepare(
        "SELECT user_id, name, email, requested_at, status, decided_at " +
          "FROM ai_notes_access_requests ORDER BY requested_at DESC LIMIT 500",
      )
      .all<AiAccessRow>();
    return (results ?? []).map(toAiAccessRequest);
  } catch {
    return [];
  }
}
