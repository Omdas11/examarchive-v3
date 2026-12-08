/**
 * "Request a paper" — Phase 1 (2026-12-08). D1 helpers + pure logic.
 *
 * Schema: migrations/0027_paper_requests.sql. The paper_requests table
 * predates this feature (migration 0007, public guest form) and was
 * evolved by 0027: the new signed-in flow adds user_id / paper_code /
 * subject / institution and uses status 'pending' | 'found' | 'delivered'
 * (old guest rows were backfilled from 'requested' to 'pending').
 * No foreign keys: user_id is plain TEXT so legacy guest rows (NULL
 * user_id) keep working. Reads LEFT JOIN users and fall back to
 * "Anonymous" when there is no users row.
 *
 * Moderation: the status workflow is moderator-only — role 'moderator'
 * or 'founder' (roles.ts isModerator, level >= 5), the same gate as
 * isDoubtsModerator in src/lib/doubts.ts. 'verification_admin' (level 3)
 * does NOT count.
 *
 * D1 access follows src/lib/doubts.ts:
 * db.prepare(...).bind(...).first/.all/.run(). D1Database is a global
 * from cloudflare-env.d.ts (wrangler types) — no import, same as that
 * file. Timestamps are epoch ms.
 */

/** Cooldown between paper requests, per user (separate bucket from the
 * doubts 10-minute question cooldown — this function only ever queries
 * paper_requests). */
export const PAPER_REQUEST_COOLDOWN_MS = 10 * 60 * 1000;

/** Max lengths for the request fields (enforced by validation). */
export const PAPER_CODE_MAX = 50;
export const PAPER_NAME_MAX = 200;
export const EMAIL_MAX = 254;
export const SUBJECT_MAX = 100;
export const SEMESTER_MAX = 50;
export const INSTITUTION_MAX = 100;

/** Allowed statuses (exact strings stored in paper_requests.status). */
export const PAPER_REQUEST_STATUSES = [
  "pending",
  "found",
  "delivered",
] as const;
export type PaperRequestStatus = (typeof PAPER_REQUEST_STATUSES)[number];

// ── Types ────────────────────────────────────────────────────────────────

export interface PaperRequest {
  id: string;
  /** "" for legacy guest rows (migration 0007), which have NULL user_id. */
  userId: string;
  /** Legacy guest rows have NULL paper_code; course_code is used as a
   * fallback so old requests still display a code. */
  paperCode: string;
  paperName: string;
  subject: string | null;
  semester: string | null;
  institution: string | null;
  email: string;
  status: PaperRequestStatus;
  createdAt: number;
  updatedAt: number;
  /** display_name || name from the LEFT JOINed users row, else "Anonymous". */
  requesterName: string;
}

// ── Validation (pure — no D1) ────────────────────────────────────────────

/**
 * Simple email check: one @, a dot in the domain part, no spaces.
 * Same shape as the guest form's check in src/app/api/request-paper/route.ts.
 */
export function isValidPaperRequestEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export interface PaperRequestFieldsInput {
  paper_code?: unknown;
  paper_name?: unknown;
  subject?: unknown;
  semester?: unknown;
  institution?: unknown;
  email?: unknown;
}

export interface PaperRequestFields {
  paperCode: string;
  paperName: string;
  subject: string | null;
  semester: string | null;
  institution: string | null;
  email: string;
}

type PaperRequestFieldsResult =
  | { value: PaperRequestFields }
  | { error: string };

function requiredString(
  value: unknown,
  label: string,
  max: number,
): { value: string } | { error: string } {
  if (typeof value !== "string") return { error: `${label} must be a string.` };
  const trimmed = value.trim();
  if (!trimmed) return { error: `${label} is required.` };
  if (trimmed.length > max) {
    return { error: `${label} must be ${max} characters or fewer.` };
  }
  return { value: trimmed };
}

function optionalString(
  value: unknown,
  label: string,
  max: number,
): { value: string | null } | { error: string } {
  if (value === undefined || value === null) return { value: null };
  if (typeof value !== "string") return { error: `${label} must be a string.` };
  const trimmed = value.trim();
  if (!trimmed) return { value: null };
  if (trimmed.length > max) {
    return { error: `${label} must be ${max} characters or fewer.` };
  }
  return { value: trimmed };
}

/**
 * Validate + normalise a paper-request payload (snake_case keys, as sent
 * by the client): paper_code and paper_name are required, email is
 * required and must look like an email address; subject / semester /
 * institution are optional and become null when empty. paper_code is
 * uppercased. Returns { value } on success or { error } with a
 * human-readable message on the first problem found.
 */
export function validatePaperRequestFields(
  input: PaperRequestFieldsInput,
): PaperRequestFieldsResult {
  const paperCode = requiredString(input.paper_code, "paper_code", PAPER_CODE_MAX);
  if ("error" in paperCode) return paperCode;
  const paperName = requiredString(input.paper_name, "paper_name", PAPER_NAME_MAX);
  if ("error" in paperName) return paperName;
  const email = requiredString(input.email, "email", EMAIL_MAX);
  if ("error" in email) return email;
  if (!isValidPaperRequestEmail(email.value)) {
    return { error: "Please enter a valid email address." };
  }
  const subject = optionalString(input.subject, "subject", SUBJECT_MAX);
  if ("error" in subject) return subject;
  const semester = optionalString(input.semester, "semester", SEMESTER_MAX);
  if ("error" in semester) return semester;
  const institution = optionalString(
    input.institution,
    "institution",
    INSTITUTION_MAX,
  );
  if ("error" in institution) return institution;
  return {
    value: {
      paperCode: paperCode.value.toUpperCase(),
      paperName: paperName.value,
      subject: subject.value,
      semester: semester.value,
      institution: institution.value,
      email: email.value,
    },
  };
}

// ── Row mapping ──────────────────────────────────────────────────────────

type PaperRequestRow = Record<string, unknown>;

function num(value: unknown, fallback = 0): number {
  const n = Number(value ?? fallback);
  return Number.isFinite(n) ? n : fallback;
}

export function isPaperRequestStatus(
  value: unknown,
): value is PaperRequestStatus {
  return (PAPER_REQUEST_STATUSES as readonly string[]).includes(
    value as string,
  );
}

function toPaperRequest(row: PaperRequestRow): PaperRequest {
  return {
    id: String(row.id),
    userId: row.user_id == null ? "" : String(row.user_id),
    paperCode:
      row.paper_code != null
        ? String(row.paper_code)
        : row.course_code != null
          ? String(row.course_code)
          : "",
    paperName: String(row.paper_name ?? ""),
    subject: (row.subject as string | null) ?? null,
    semester: (row.semester as string | null) ?? null,
    institution: (row.institution as string | null) ?? null,
    email: String(row.email ?? ""),
    status: isPaperRequestStatus(row.status)
      ? row.status
      : "pending",
    createdAt: num(row.created_at),
    updatedAt: num(row.updated_at),
    requesterName:
      (row.author_display_name as string | null) ||
      (row.author_name as string | null) ||
      "Anonymous",
  };
}

function clampLimit(limit: number | undefined, fallback = 20, max = 100): number {
  if (!Number.isFinite(limit) || (limit ?? 0) < 1) return fallback;
  return Math.min(Math.floor(limit as number), max);
}

// Shared author-join select fragments (LEFT JOIN users — legacy guest
// rows have no users row, so author columns may be NULL).
const REQUEST_AUTHOR_COLS =
  "u.display_name AS author_display_name, u.name AS author_name";

const REQUEST_SELECT =
  "SELECT r.id, r.user_id, r.paper_code, r.course_code, r.paper_name, " +
  "r.subject, r.semester, r.institution, r.email, r.status, r.created_at, " +
  "r.updated_at, " +
  `${REQUEST_AUTHOR_COLS} ` +
  "FROM paper_requests r LEFT JOIN users u ON u.id = r.user_id ";

// ── Cooldown ─────────────────────────────────────────────────────────────

/**
 * Milliseconds remaining on the 10-minute paper-request cooldown, or 0
 * when the user may request. Measured from the user's latest
 * paper_requests row. This is a SEPARATE bucket from the doubts
 * question cooldown — a doubts_questions row never affects it.
 */
export async function getPaperRequestCooldownRemainingMs(
  db: D1Database,
  userId: string,
  nowMs = Date.now(),
): Promise<number> {
  const row = await db
    .prepare(
      "SELECT created_at FROM paper_requests WHERE user_id = ? " +
        "ORDER BY created_at DESC LIMIT 1",
    )
    .bind(userId)
    .first<{ created_at: number }>();
  if (!row) return 0;
  return Math.max(
    0,
    PAPER_REQUEST_COOLDOWN_MS - (nowMs - num(row.created_at)),
  );
}

// ── Requests: list / get / insert ────────────────────────────────────────

/**
 * Newest first, with the requester's display name (LEFT JOIN users;
 * NULL author renders as "Anonymous"). limit defaults to 20, max 100.
 */
export async function listPaperRequests(
  db: D1Database,
  opts: { limit?: number } = {},
): Promise<PaperRequest[]> {
  const limit = clampLimit(opts.limit);
  const { results } = await db
    .prepare(`${REQUEST_SELECT}ORDER BY r.created_at DESC LIMIT ?`)
    .bind(limit)
    .all<PaperRequestRow>();
  return (results ?? []).map(toPaperRequest);
}

/** One request + its requester name, or null when missing. */
export async function getPaperRequest(
  db: D1Database,
  id: string,
): Promise<PaperRequest | null> {
  const row = await db
    .prepare(`${REQUEST_SELECT}WHERE r.id = ? LIMIT 1`)
    .bind(id)
    .first<PaperRequestRow>();
  return row ? toPaperRequest(row) : null;
}

export interface InsertPaperRequestArgs {
  id?: string;
  userId: string;
  paperCode: string;
  paperName: string;
  subject?: string | null;
  semester?: string | null;
  institution?: string | null;
  email: string;
}

/**
 * Insert a request with status 'pending', created_at/updated_at = now,
 * id = crypto.randomUUID() when not supplied. Returns the id. Throws on
 * missing/invalid fields (validated via validatePaperRequestFields).
 */
export async function insertPaperRequest(
  db: D1Database,
  args: InsertPaperRequestArgs,
): Promise<string> {
  const userId = typeof args.userId === "string" ? args.userId.trim() : "";
  if (!userId) {
    throw new Error("Paper request userId is required.");
  }
  const validated = validatePaperRequestFields({
    paper_code: args.paperCode,
    paper_name: args.paperName,
    subject: args.subject ?? null,
    semester: args.semester ?? null,
    institution: args.institution ?? null,
    email: args.email,
  });
  if ("error" in validated) throw new Error(validated.error);
  const fields = validated.value;
  const id = args.id ?? crypto.randomUUID();
  const now = Date.now();
  await db
    .prepare(
      "INSERT INTO paper_requests (id, user_id, paper_code, paper_name, " +
        "subject, semester, institution, email, status, created_at, " +
        "updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)",
    )
    .bind(
      id,
      userId,
      fields.paperCode,
      fields.paperName,
      fields.subject,
      fields.semester,
      fields.institution,
      fields.email,
      now,
      now,
    )
    .run();
  return id;
}

// ── Status workflow (moderator only) ─────────────────────────────────────

export interface SetPaperRequestStatusArgs {
  id: string;
  userId: string;
  isModerator: boolean;
  status: PaperRequestStatus | string;
}

/**
 * Move a request to 'pending' | 'found' | 'delivered'. Moderator-only:
 * throws unless isModerator is true (the route derives it from the
 * caller's role via isDoubtsModerator). Sets status + updated_at.
 * Throws on an invalid status and when the row is missing.
 */
export async function setPaperRequestStatus(
  db: D1Database,
  args: SetPaperRequestStatusArgs,
): Promise<void> {
  if (!args.isModerator) {
    throw new Error("Only a moderator can change a paper request status.");
  }
  if (!isPaperRequestStatus(args.status)) {
    throw new Error(
      `Invalid paper request status: ${args.status} (expected one of ${PAPER_REQUEST_STATUSES.join(", ")}).`,
    );
  }
  const row = await db
    .prepare("SELECT id FROM paper_requests WHERE id = ? LIMIT 1")
    .bind(args.id)
    .first<{ id: string }>();
  if (!row) throw new Error("Paper request not found.");
  await db
    .prepare(
      "UPDATE paper_requests SET status = ?, updated_at = ? WHERE id = ?",
    )
    .bind(args.status, Date.now(), args.id)
    .run();
}
