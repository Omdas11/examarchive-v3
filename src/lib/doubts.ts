/**
 * Doubts/Q&A — Phase 1 (2026-12-08). D1 helpers + pure logic.
 *
 * Schema: migrations/0025_doubts.sql (doubts_questions, doubts_answers,
 * doubts_votes, doubts_reports). No foreign keys: user_id is plain TEXT
 * so the Muse-AI sentinel 'muse-ai' works as an answer author.
 *
 * Muse-AI convention: AI answers are doubts_answers rows with is_ai = 1
 * and user_id = 'muse-ai'. There is NO users row for that id, so every
 * read LEFT JOINs users and falls back to the display name "Muse AI"
 * (see getDoubtsUserDisplay / deriveAuthor). Never look a users row up
 * for the sentinel.
 *
 * Moderation: doubts moderators are the site moderators — role
 * 'moderator' or 'founder' (roles.ts isModerator, level >= 5). The
 * 'verification_admin' role is MD-verification ONLY (level 3, below
 * every moderator gate) and does NOT count; neither does
 * 'subject_admin' (level 4). There is no 'admin' role in the UserRole
 * union — 'admin' in the task spec means the moderator gate above.
 *
 * D1 access follows src/lib/ai-ticket-generation.ts:
 * db.prepare(...).bind(...).first/.all/.run(). D1Database is a global
 * from cloudflare-env.d.ts (wrangler types) — no import, same as that
 * file. R2 uploads go through getPapersBucket() from src/lib/d1.ts.
 */
import { getPapersBucket } from "@/lib/d1";
import { isModerator, normalizeRole } from "@/lib/roles";
import type { UserProfile } from "@/types";

// ── Constants ────────────────────────────────────────────────────────────

/** Sentinel user_id for Muse-AI answers (is_ai = 1). No users row exists. */
export const MUSE_AI_USER_ID = "muse-ai";

/** Cooldown between question posts, per user (separate from the AI
 * Notes 30-minute generation cooldown — do not reuse that function). */
export const DOUBTS_QUESTION_COOLDOWN_MS = 10 * 60 * 1000;

/** Max attachment size for images. */
export const DOUBTS_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** Max attachment size for PDFs. */
export const DOUBTS_MAX_PDF_BYTES = 10 * 1024 * 1024;

/** Allowed report reasons (exact strings stored in doubts_reports). */
export const DOUBTS_REPORT_REASONS = [
  "spam",
  "not useful",
  "wrong",
  "offensive",
] as const;
export type DoubtReportReason = (typeof DOUBTS_REPORT_REASONS)[number];

/** Allowed attachment types: any image, plus PDF. */
export const DOUBTS_ALLOWED_ATTACHMENT_TYPES = [
  "image/*",
  "application/pdf",
] as const;

export type DoubtTargetType = "question" | "answer";
export type DoubtVoteValue = 1 | -1;
export type DoubtQuestionStatus = "open" | "answered" | "closed";
export type DoubtReportStatus = "open" | "reviewed" | "dismissed";

// ── Types ────────────────────────────────────────────────────────────────

export interface DoubtAttachment {
  /** R2 key, e.g. doubts/<questionId>/<uuid>-<sanitized name>. */
  key: string;
  name: string;
  type: string;
  size: number;
}

export interface DoubtAuthorDisplay {
  name: string;
  avatarUrl: string | null;
  isModerator: boolean;
  isAi: boolean;
}

export interface DoubtQuestion {
  id: string;
  userId: string;
  title: string;
  body: string;
  paperCode: string | null;
  attachments: DoubtAttachment[] | null;
  upvotes: number;
  downvotes: number;
  status: DoubtQuestionStatus;
  /** Pinned by the author — pinned questions sort first in the list. */
  isPinned: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  /** Number of non-deleted answers (list queries only). */
  answerCount?: number;
  authorName: string;
  authorAvatarUrl: string | null;
  authorRole: string | null;
  isModerator: boolean;
  isAi: boolean;
}

export interface DoubtAnswer {
  id: string;
  questionId: string;
  userId: string;
  body: string;
  isAi: boolean;
  upvotes: number;
  downvotes: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  authorName: string;
  authorAvatarUrl: string | null;
  authorRole: string | null;
  isModerator: boolean;
}

export interface DoubtReport {
  id: string;
  userId: string;
  targetType: DoubtTargetType;
  targetId: string;
  reason: string;
  status: DoubtReportStatus;
  reviewedBy: string | null;
  createdAt: number;
  /** Question title (question targets) or null. */
  targetTitle: string | null;
  /** First ~120 chars of the answer body (answer targets) or null. */
  targetExcerpt: string | null;
}

/** Minimal user shape accepted by the moderator/display helpers — a
 * UserProfile, a D1 users row fragment, or null (guest / no row). */
export interface DoubtUserInput {
  id?: string | null;
  name?: string | null;
  display_name?: string | null;
  avatar_url?: string | null;
  role?: string | null;
  isAi?: boolean;
}

// ── Moderation / display ─────────────────────────────────────────────────

/**
 * True for site moderators: role 'moderator' or 'founder'
 * (roles.ts isModerator — level >= 5). 'verification_admin' is
 * MD-verification ONLY (level 3) and does NOT count; 'subject_admin'
 * (level 4) does not either. There is no 'admin' role — the moderator
 * gate is the site's admin gate (every src/app/admin/* page checks
 * isModerator the same way).
 */
export function isDoubtsModerator(
  user: { role?: string | null } | UserProfile | null | undefined,
): boolean {
  if (!user) return false;
  return isModerator(normalizeRole(user.role ?? null));
}

/**
 * Display info for rendering an author. For AI answers (isAi, or the
 * 'muse-ai' sentinel id) returns name 'Muse AI', no avatar, isAi true.
 * For a missing user (null — deleted account, or a LEFT JOIN miss)
 * returns 'Anonymous'. Moderator badge comes from isDoubtsModerator.
 */
export function getDoubtsUserDisplay(
  user: DoubtUserInput | null | undefined,
): DoubtAuthorDisplay {
  if (!user) {
    return { name: "Anonymous", avatarUrl: null, isModerator: false, isAi: false };
  }
  if (user.isAi || user.id === MUSE_AI_USER_ID) {
    return { name: "Muse AI", avatarUrl: null, isModerator: false, isAi: true };
  }
  return {
    name: user.display_name || user.name || "Anonymous",
    avatarUrl: user.avatar_url ?? null,
    isModerator: isDoubtsModerator(user),
    isAi: false,
  };
}

// ── Row mapping ──────────────────────────────────────────────────────────

type QuestionRow = Record<string, unknown>;
type AnswerRow = Record<string, unknown>;

function parseAttachments(value: unknown): DoubtAttachment[] | null {
  if (value == null || value === "") return null;
  if (Array.isArray(value)) return value as DoubtAttachment[];
  try {
    const parsed: unknown = JSON.parse(String(value));
    return Array.isArray(parsed) ? (parsed as DoubtAttachment[]) : [];
  } catch {
    return [];
  }
}

function num(value: unknown, fallback = 0): number {
  const n = Number(value ?? fallback);
  return Number.isFinite(n) ? n : fallback;
}

/** Author display fields from a LEFT JOINed users row (aliased
 * author_display_name / author_name / author_avatar_url / author_role).
 * NULL author (no users row — e.g. the 'muse-ai' sentinel) is handled
 * gracefully: AI answers render as "Muse AI", anything else as
 * "Anonymous". */
function deriveAuthor(row: QuestionRow | AnswerRow, isAi: boolean): DoubtAuthorDisplay & { authorRole: string | null } {
  const display = getDoubtsUserDisplay({
    id: (row.user_id as string | null) ?? null,
    name: (row.author_name as string | null) ?? null,
    display_name: (row.author_display_name as string | null) ?? null,
    avatar_url: (row.author_avatar_url as string | null) ?? null,
    role: (row.author_role as string | null) ?? null,
    isAi,
  });
  return { ...display, authorRole: (row.author_role as string | null) ?? null };
}

function toDoubtQuestion(row: QuestionRow): DoubtQuestion {
  const isAi = row.user_id === MUSE_AI_USER_ID;
  const author = deriveAuthor(row, isAi);
  return {
    id: String(row.id),
    userId: String(row.user_id),
    title: String(row.title ?? ""),
    body: String(row.body ?? ""),
    paperCode: (row.paper_code as string | null) ?? null,
    attachments: parseAttachments(row.attachments),
    upvotes: num(row.upvotes),
    downvotes: num(row.downvotes),
    status: (row.status as DoubtQuestionStatus) ?? "open",
    isPinned: num(row.is_pinned) === 1,
    createdAt: num(row.created_at),
    updatedAt: num(row.updated_at),
    deletedAt: row.deleted_at == null ? null : num(row.deleted_at),
    answerCount:
      row.answer_count == null ? undefined : num(row.answer_count),
    authorName: author.name,
    authorAvatarUrl: author.avatarUrl,
    authorRole: author.authorRole,
    isModerator: author.isModerator,
    isAi: author.isAi,
  };
}

function toDoubtAnswer(row: AnswerRow): DoubtAnswer {
  const isAi = num(row.is_ai) === 1 || row.user_id === MUSE_AI_USER_ID;
  const author = deriveAuthor(row, isAi);
  return {
    id: String(row.id),
    questionId: String(row.question_id),
    userId: String(row.user_id),
    body: String(row.body ?? ""),
    isAi,
    upvotes: num(row.upvotes),
    downvotes: num(row.downvotes),
    createdAt: num(row.created_at),
    updatedAt: num(row.updated_at),
    deletedAt: row.deleted_at == null ? null : num(row.deleted_at),
    authorName: author.name,
    authorAvatarUrl: author.avatarUrl,
    authorRole: author.authorRole,
    isModerator: author.isModerator,
  };
}

function clampLimit(limit: number | undefined, fallback = 20, max = 100): number {
  if (!Number.isFinite(limit) || (limit ?? 0) < 1) return fallback;
  return Math.min(Math.floor(limit as number), max);
}

/**
 * Batched answer counts for a set of question ids: ONE grouped COUNT
 * instead of a correlated subquery per row (2026-12-10 /doubts 503 fix).
 * The old per-row `(SELECT COUNT(*) FROM doubts_answers ...)` ran a scan
 * for every listed question; with the grouped query the whole list costs
 * one indexed scan. Returns a map id -> non-deleted answer count.
 */
async function getAnswerCounts(
  db: D1Database,
  questionIds: string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (questionIds.length === 0) return counts;
  const placeholders = questionIds.map(() => "?").join(", ");
  const { results } = await db
    .prepare(
      "SELECT question_id, COUNT(*) AS n FROM doubts_answers " +
        `WHERE question_id IN (${placeholders}) AND deleted_at IS NULL ` +
        "GROUP BY question_id",
    )
    .bind(...questionIds)
    .all<{ question_id: string; n: number }>();
  for (const row of results ?? []) {
    counts.set(String(row.question_id), num(row.n));
  }
  return counts;
}

// Shared author-join select fragments (LEFT JOIN users — the 'muse-ai'
// sentinel has no users row, so author columns may be NULL).
const QUESTION_AUTHOR_COLS =
  "u.display_name AS author_display_name, u.name AS author_name, " +
  "u.avatar_url AS author_avatar_url, u.role AS author_role";
const ANSWER_AUTHOR_COLS = QUESTION_AUTHOR_COLS;

// ── Cooldown ─────────────────────────────────────────────────────────────

/**
 * Milliseconds remaining on the 10-minute question-post cooldown, or 0
 * when the user may post. Measured from the user's latest NON-deleted
 * doubts_questions row (deleted_at IS NULL) — a deleted question does
 * not hold the cooldown. Separate from the AI Notes 30-minute
 * generation cooldown.
 */
export async function getDoubtsCooldownRemainingMs(
  db: D1Database,
  userId: string,
  nowMs = Date.now(),
): Promise<number> {
  const row = await db
    .prepare(
      "SELECT created_at FROM doubts_questions WHERE user_id = ? " +
        "AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
    )
    .bind(userId)
    .first<{ created_at: number }>();
  if (!row) return 0;
  return Math.max(0, DOUBTS_QUESTION_COOLDOWN_MS - (nowMs - num(row.created_at)));
}

// ── Questions: list / get / insert ───────────────────────────────────────

/**
 * Pinned first, then newest, excluding soft-deleted rows, with
 * answerCount + author display info (LEFT JOIN users; NULL author
 * handled gracefully). `before` is a created_at cursor (ms) for
 * pagination — only rows older than it are returned.
 *
 * Cursor caveat: the `before` cursor is created_at-based, so if pinned
 * questions ever exceeded the page size (20 by default), older pinned
 * rows past the cursor would be skipped on later pages. Phase 1 pins
 * are expected to stay tiny (far below a page), so the cursor is kept
 * as-is — revisit if pinning becomes common.
 */
export async function listDoubtsQuestions(
  db: D1Database,
  opts: { limit?: number; before?: number } = {},
): Promise<DoubtQuestion[]> {
  const limit = clampLimit(opts.limit);
  const hasBefore = opts.before != null && Number.isFinite(opts.before);
  const { results } = await db
    .prepare(
      "SELECT q.id, q.user_id, q.title, q.body, q.paper_code, " +
        "q.attachments, q.upvotes, q.downvotes, q.status, q.is_pinned, " +
        "q.created_at, " +
        "q.updated_at, q.deleted_at, " +
        `${QUESTION_AUTHOR_COLS} ` +
        "FROM doubts_questions q LEFT JOIN users u ON u.id = q.user_id " +
        "WHERE q.deleted_at IS NULL " +
        (hasBefore ? "AND q.created_at < ? " : "") +
        "ORDER BY q.is_pinned DESC, q.created_at DESC LIMIT ?",
    )
    .bind(...(hasBefore ? [opts.before as number] : []), limit)
    .all<QuestionRow>();
  const questions = (results ?? []).map(toDoubtQuestion);
  const counts = await getAnswerCounts(
    db,
    questions.map((q) => q.id),
  );
  for (const q of questions) q.answerCount = counts.get(q.id) ?? 0;
  return questions;
}

/**
 * One question + its author info, or null when missing or soft-deleted.
 * Pass includeDeleted: true only for moderation flows that need to see
 * a deleted row (the question then renders as "[deleted]").
 */
export async function getDoubtsQuestion(
  db: D1Database,
  id: string,
  opts: { includeDeleted?: boolean } = {},
): Promise<DoubtQuestion | null> {
  const [row, counts] = await Promise.all([
    db
      .prepare(
        "SELECT q.id, q.user_id, q.title, q.body, q.paper_code, " +
          "q.attachments, q.upvotes, q.downvotes, q.status, q.is_pinned, " +
          "q.created_at, " +
          "q.updated_at, q.deleted_at, " +
          `${QUESTION_AUTHOR_COLS} ` +
          "FROM doubts_questions q LEFT JOIN users u ON u.id = q.user_id " +
          "WHERE q.id = ? " +
          (opts.includeDeleted ? "" : "AND q.deleted_at IS NULL ") +
          "LIMIT 1",
      )
      .bind(id)
      .first<QuestionRow>(),
    getAnswerCounts(db, [id]),
  ]);
  if (!row) return null;
  const question = toDoubtQuestion(row);
  question.answerCount = counts.get(id) ?? 0;
  return question;
}

export interface InsertDoubtsQuestionArgs {
  id?: string;
  userId: string;
  title: string;
  body: string;
  paperCode?: string | null;
  attachments?: DoubtAttachment[] | null;
}

/**
 * Insert a question with status 'open', votes 0, created_at/updated_at
 * = now, id = crypto.randomUUID() when not supplied. Returns the id.
 */
export async function insertDoubtsQuestion(
  db: D1Database,
  args: InsertDoubtsQuestionArgs,
): Promise<string> {
  const title = args.title.trim();
  const body = args.body.trim();
  if (!title || !body) {
    throw new Error("Doubts question title and body are required.");
  }
  const id = args.id ?? crypto.randomUUID();
  const now = Date.now();
  await db
    .prepare(
      "INSERT INTO doubts_questions (id, user_id, title, body, paper_code, " +
        "attachments, upvotes, downvotes, status, created_at, updated_at, " +
        "deleted_at) VALUES (?, ?, ?, ?, ?, ?, 0, 0, 'open', ?, ?, NULL)",
    )
    .bind(
      id,
      args.userId,
      title,
      body,
      args.paperCode ?? null,
      args.attachments ? JSON.stringify(args.attachments) : null,
      now,
      now,
    )
    .run();
  return id;
}

// ── Answers ──────────────────────────────────────────────────────────────

export interface InsertDoubtsAnswerArgs {
  id?: string;
  questionId: string;
  /** Omit for AI answers (defaults to the 'muse-ai' sentinel). */
  userId?: string;
  body: string;
  isAi?: boolean;
}

/**
 * Insert an answer (votes 0, created_at/updated_at = now, id =
 * crypto.randomUUID() when not supplied) and flip the parent question
 * from 'open' to 'answered'. The insert + status flip run as one
 * D1 batch (db.batch) when the binding supports it — a single round
 * trip, sequential statements — and fall back to two sequential runs
 * otherwise. Returns the answer id.
 */
export async function insertDoubtsAnswer(
  db: D1Database,
  args: InsertDoubtsAnswerArgs,
): Promise<string> {
  const body = args.body.trim();
  if (!body) throw new Error("Doubts answer body is required.");
  const isAi = args.isAi ?? false;
  const userId = args.userId ?? (isAi ? MUSE_AI_USER_ID : null);
  if (!userId) {
    throw new Error("Doubts answer userId is required (unless isAi).");
  }
  const parent = await db
    .prepare(
      "SELECT id FROM doubts_questions WHERE id = ? AND deleted_at IS NULL LIMIT 1",
    )
    .bind(args.questionId)
    .first<{ id: string }>();
  if (!parent) throw new Error("Question not found.");
  const id = args.id ?? crypto.randomUUID();
  const now = Date.now();
  const insertStmt = db
    .prepare(
      "INSERT INTO doubts_answers (id, question_id, user_id, body, is_ai, " +
        "upvotes, downvotes, created_at, updated_at, deleted_at) " +
        "VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?, NULL)",
    )
    .bind(id, args.questionId, userId, body, isAi ? 1 : 0, now, now);
  const flipStmt = db
    .prepare(
      "UPDATE doubts_questions SET status = 'answered', updated_at = ? " +
        "WHERE id = ? AND status = 'open'",
    )
    .bind(now, args.questionId);
  if (typeof db.batch === "function") {
    await db.batch([insertStmt, flipStmt]);
  } else {
    await insertStmt.run();
    await flipStmt.run();
  }
  return id;
}

/**
 * Oldest first, excluding soft-deleted rows, with author info.
 * is_ai rows render as author "Muse AI" (derived from is_ai = 1 — no
 * users lookup for the sentinel).
 */
export async function listDoubtsAnswers(
  db: D1Database,
  questionId: string,
): Promise<DoubtAnswer[]> {
  const { results } = await db
    .prepare(
      "SELECT a.id, a.question_id, a.user_id, a.body, a.is_ai, " +
        "a.upvotes, a.downvotes, a.created_at, a.updated_at, a.deleted_at, " +
        `${ANSWER_AUTHOR_COLS} ` +
        "FROM doubts_answers a LEFT JOIN users u ON u.id = a.user_id " +
        "WHERE a.question_id = ? AND a.deleted_at IS NULL " +
        "ORDER BY a.created_at ASC",
    )
    .bind(questionId)
    .all<AnswerRow>();
  return (results ?? []).map(toDoubtAnswer);
}

/**
 * The Muse-AI loop query: open, non-deleted questions, OLDEST first, so
 * the loop answers the longest-waiting question next. Columns are
 * qualified (q.status / q.deleted_at / q.created_at) because the joined
 * users table also has created_at — unqualified ORDER BY created_at
 * would be ambiguous in SQLite/D1.
 */
export async function listUnansweredDoubtsQuestions(
  db: D1Database,
  opts: { limit?: number } = {},
): Promise<DoubtQuestion[]> {
  const limit = clampLimit(opts.limit);
  const { results } = await db
    .prepare(
      "SELECT q.id, q.user_id, q.title, q.body, q.paper_code, " +
        "q.attachments, q.upvotes, q.downvotes, q.status, q.created_at, " +
        "q.updated_at, q.deleted_at, " +
        `${QUESTION_AUTHOR_COLS} ` +
        "FROM doubts_questions q LEFT JOIN users u ON u.id = q.user_id " +
        "WHERE q.status = 'open' AND q.deleted_at IS NULL " +
        "ORDER BY q.created_at ASC LIMIT ?",
    )
    .bind(limit)
    .all<QuestionRow>();
  const questions = (results ?? []).map(toDoubtQuestion);
  const counts = await getAnswerCounts(
    db,
    questions.map((q) => q.id),
  );
  for (const q of questions) q.answerCount = counts.get(q.id) ?? 0;
  return questions;
}

// ── Votes ────────────────────────────────────────────────────────────────

function assertValidTargetType(targetType: string): asserts targetType is DoubtTargetType {
  if (targetType !== "question" && targetType !== "answer") {
    throw new Error(
      `Invalid doubts vote target_type: ${targetType} (expected 'question' or 'answer').`,
    );
  }
}

function assertValidVote(vote: number): asserts vote is DoubtVoteValue {
  if (vote !== 1 && vote !== -1) {
    throw new Error(`Invalid doubts vote: ${vote} (expected 1 or -1).`);
  }
}

function voteTargetTable(targetType: DoubtTargetType): string {
  return targetType === "question" ? "doubts_questions" : "doubts_answers";
}

/** The target row (id + current counts), or null when missing / deleted. */
async function getVoteTarget(
  db: D1Database,
  targetType: DoubtTargetType,
  targetId: string,
): Promise<{ upvotes: number; downvotes: number } | null> {
  const table = voteTargetTable(targetType);
  const row = await db
    .prepare(
      `SELECT upvotes, downvotes FROM ${table} WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
    )
    .bind(targetId)
    .first<{ upvotes: number; downvotes: number }>();
  return row ? { upvotes: num(row.upvotes), downvotes: num(row.downvotes) } : null;
}

export interface VoteDoubtsTargetArgs {
  userId: string;
  targetType: DoubtTargetType;
  targetId: string;
  vote: DoubtVoteValue;
}

export interface VoteDoubtsTargetResult {
  upvotes: number;
  downvotes: number;
  userVote: DoubtVoteValue | null;
}

/**
 * Upsert on UNIQUE(user_id, target_type, target_id): the same vote
 * again removes it (toggle off), the opposite vote flips it, no row
 * inserts it. Counts are then recounted from doubts_votes and written
 * back to the target row. Throws on invalid vote/targetType, and when
 * the target is missing or soft-deleted.
 */
export async function voteDoubtsTarget(
  db: D1Database,
  args: VoteDoubtsTargetArgs,
): Promise<VoteDoubtsTargetResult> {
  assertValidTargetType(args.targetType);
  assertValidVote(args.vote);
  const target = await getVoteTarget(db, args.targetType, args.targetId);
  if (!target) {
    throw new Error(
      `Cannot vote: ${args.targetType} ${args.targetId} not found or deleted.`,
    );
  }
  const existing = await db
    .prepare(
      "SELECT vote FROM doubts_votes WHERE user_id = ? AND target_type = ? " +
        "AND target_id = ? LIMIT 1",
    )
    .bind(args.userId, args.targetType, args.targetId)
    .first<{ vote: number }>();
  let userVote: DoubtVoteValue | null;
  if (!existing) {
    await db
      .prepare(
        "INSERT INTO doubts_votes (id, user_id, target_type, target_id, " +
          "vote, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind(
        crypto.randomUUID(),
        args.userId,
        args.targetType,
        args.targetId,
        args.vote,
        Date.now(),
      )
      .run();
    userVote = args.vote;
  } else if (num(existing.vote) === args.vote) {
    await db
      .prepare(
        "DELETE FROM doubts_votes WHERE user_id = ? AND target_type = ? " +
          "AND target_id = ?",
      )
      .bind(args.userId, args.targetType, args.targetId)
      .run();
    userVote = null;
  } else {
    await db
      .prepare(
        "UPDATE doubts_votes SET vote = ? WHERE user_id = ? " +
          "AND target_type = ? AND target_id = ?",
      )
      .bind(args.vote, args.userId, args.targetType, args.targetId)
      .run();
    userVote = args.vote;
  }
  // Recount from the votes table (single source of truth) and write back.
  const { results } = await db
    .prepare(
      "SELECT vote FROM doubts_votes WHERE target_type = ? AND target_id = ?",
    )
    .bind(args.targetType, args.targetId)
    .all<{ vote: number }>();
  let upvotes = 0;
  let downvotes = 0;
  for (const row of results ?? []) {
    if (num(row.vote) === 1) upvotes += 1;
    else if (num(row.vote) === -1) downvotes += 1;
  }
  await db
    .prepare(
      `UPDATE ${voteTargetTable(args.targetType)} SET upvotes = ?, downvotes = ? WHERE id = ?`,
    )
    .bind(upvotes, downvotes, args.targetId)
    .run();
  return { upvotes, downvotes, userVote };
}

/** The user's current vote on a target (1 | -1 | null). */
export async function getDoubtsUserVote(
  db: D1Database,
  userId: string,
  targetType: DoubtTargetType,
  targetId: string,
): Promise<DoubtVoteValue | null> {
  assertValidTargetType(targetType);
  const row = await db
    .prepare(
      "SELECT vote FROM doubts_votes WHERE user_id = ? AND target_type = ? " +
        "AND target_id = ? LIMIT 1",
    )
    .bind(userId, targetType, targetId)
    .first<{ vote: number }>();
  if (!row) return null;
  return num(row.vote) === -1 ? -1 : 1;
}

// ── Edits (owner only) ───────────────────────────────────────────────────

async function getEditableRow(
  db: D1Database,
  table: "doubts_questions" | "doubts_answers",
  label: string,
  id: string,
): Promise<{ user_id: string; deleted_at: number | null }> {
  const row = await db
    .prepare(`SELECT user_id, deleted_at FROM ${table} WHERE id = ? LIMIT 1`)
    .bind(id)
    .first<{ user_id: string; deleted_at: number | null }>();
  if (!row) throw new Error(`${label} not found.`);
  if (row.deleted_at != null) {
    throw new Error(`Cannot edit a deleted ${label.toLowerCase()}.`);
  }
  return row;
}

/**
 * Edit a question — only the owner may edit (user_id must match).
 * Sets updated_at. Throws when the row is missing, soft-deleted, or
 * the caller is not the owner.
 */
export async function updateDoubtsQuestion(
  db: D1Database,
  args: {
    id: string;
    userId: string;
    title?: string;
    body?: string;
    paperCode?: string | null;
  },
): Promise<void> {
  const row = await getEditableRow(db, "doubts_questions", "Question", args.id);
  if (row.user_id !== args.userId) {
    throw new Error("Only the question author can edit this question.");
  }
  const sets: string[] = [];
  const params: unknown[] = [];
  if (args.title !== undefined) {
    const title = args.title.trim();
    if (!title) throw new Error("Doubts question title cannot be empty.");
    sets.push("title = ?");
    params.push(title);
  }
  if (args.body !== undefined) {
    const body = args.body.trim();
    if (!body) throw new Error("Doubts question body cannot be empty.");
    sets.push("body = ?");
    params.push(body);
  }
  if (args.paperCode !== undefined) {
    sets.push("paper_code = ?");
    params.push(args.paperCode);
  }
  sets.push("updated_at = ?");
  params.push(Date.now());
  await db
    .prepare(
      `UPDATE doubts_questions SET ${sets.join(", ")} WHERE id = ?`,
    )
    .bind(...params, args.id)
    .run();
}

/**
 * Pin or unpin a question — only the OWNER may pin (user_id must
 * match). Moderators get NO exception here: pinning is author-only
 * per spec, unlike soft-delete. Sets is_pinned and updated_at.
 * Throws when the row is missing, soft-deleted, or the caller is not
 * the owner. Requires the is_pinned column (migration 0026).
 */
export async function setDoubtsQuestionPinned(
  db: D1Database,
  args: { id: string; userId: string; pinned: boolean },
): Promise<void> {
  const row = await getEditableRow(db, "doubts_questions", "Question", args.id);
  if (row.user_id !== args.userId) {
    throw new Error("Only the question author can pin this question.");
  }
  await db
    .prepare(
      "UPDATE doubts_questions SET is_pinned = ?, updated_at = ? WHERE id = ?",
    )
    .bind(args.pinned ? 1 : 0, Date.now(), args.id)
    .run();
}

/**
 * Edit an answer — only the owner may edit. Sets updated_at. Throws
 * when the row is missing, soft-deleted, or the caller is not the owner.
 */
export async function updateDoubtsAnswer(
  db: D1Database,
  args: { id: string; userId: string; body: string },
): Promise<void> {
  const row = await getEditableRow(db, "doubts_answers", "Answer", args.id);
  if (row.user_id !== args.userId) {
    throw new Error("Only the answer author can edit this answer.");
  }
  const body = args.body.trim();
  if (!body) throw new Error("Doubts answer body cannot be empty.");
  await db
    .prepare("UPDATE doubts_answers SET body = ?, updated_at = ? WHERE id = ?")
    .bind(body, Date.now(), args.id)
    .run();
}

// ── Soft deletes (owner or moderator) ────────────────────────────────────

async function softDeleteRow(
  db: D1Database,
  table: "doubts_questions" | "doubts_answers",
  label: string,
  args: { id: string; userId: string; isModerator: boolean },
): Promise<void> {
  const row = await db
    .prepare(`SELECT user_id, deleted_at FROM ${table} WHERE id = ? LIMIT 1`)
    .bind(args.id)
    .first<{ user_id: string; deleted_at: number | null }>();
  if (!row) throw new Error(`${label} not found.`);
  if (row.user_id !== args.userId && !args.isModerator) {
    throw new Error(
      `Only the ${label.toLowerCase()} author or a moderator can delete this ${label.toLowerCase()}.`,
    );
  }
  await db
    .prepare(`UPDATE ${table} SET deleted_at = ? WHERE id = ?`)
    .bind(Date.now(), args.id)
    .run();
}

/**
 * Soft-delete a question (owner OR moderator). Sets deleted_at; the
 * question's answers stay, and the question renders as "[deleted]".
 */
export async function softDeleteDoubtsQuestion(
  db: D1Database,
  args: { id: string; userId: string; isModerator: boolean },
): Promise<void> {
  await softDeleteRow(db, "doubts_questions", "Question", args);
}

/** Soft-delete an answer (owner OR moderator). Sets deleted_at. */
export async function softDeleteDoubtsAnswer(
  db: D1Database,
  args: { id: string; userId: string; isModerator: boolean },
): Promise<void> {
  await softDeleteRow(db, "doubts_answers", "Answer", args);
}

// ── Reports ──────────────────────────────────────────────────────────────

function isValidReportReason(reason: string): reason is DoubtReportReason {
  return (DOUBTS_REPORT_REASONS as readonly string[]).includes(reason);
}

/**
 * Report a question or answer. The reason must be one of
 * DOUBTS_REPORT_REASONS (stored verbatim); the target must exist and
 * not be soft-deleted. Returns the report id.
 */
export async function insertDoubtsReport(
  db: D1Database,
  args: {
    userId: string;
    targetType: DoubtTargetType;
    targetId: string;
    reason: string;
  },
): Promise<string> {
  assertValidTargetType(args.targetType);
  if (!isValidReportReason(args.reason)) {
    throw new Error(
      `Invalid doubts report reason: ${args.reason} (expected one of ${DOUBTS_REPORT_REASONS.join(", ")}).`,
    );
  }
  const target = await getVoteTarget(db, args.targetType, args.targetId);
  if (!target) {
    throw new Error(
      `Cannot report: ${args.targetType} ${args.targetId} not found or deleted.`,
    );
  }
  const id = crypto.randomUUID();
  await db
    .prepare(
      "INSERT INTO doubts_reports (id, user_id, target_type, target_id, " +
        "reason, status, reviewed_by, created_at) " +
        "VALUES (?, ?, ?, ?, ?, 'open', NULL, ?)",
    )
    .bind(id, args.userId, args.targetType, args.targetId, args.reason, Date.now())
    .run();
  return id;
}

/**
 * Reports newest first, with target info for triage: the question
 * title for question targets, the first ~120 chars of the answer body
 * for answer targets. `status` filters when given; omit for all.
 */
export async function listDoubtsReports(
  db: D1Database,
  opts: { status?: DoubtReportStatus; limit?: number } = {},
): Promise<DoubtReport[]> {
  const limit = clampLimit(opts.limit);
  const hasStatus = opts.status !== undefined;
  const { results } = await db
    .prepare(
      "SELECT r.id, r.user_id, r.target_type, r.target_id, r.reason, " +
        "r.status, r.reviewed_by, r.created_at, " +
        "q.title AS target_title, a.body AS target_body " +
        "FROM doubts_reports r " +
        "LEFT JOIN doubts_questions q ON q.id = r.target_id AND r.target_type = 'question' " +
        "LEFT JOIN doubts_answers a ON a.id = r.target_id AND r.target_type = 'answer' " +
        (hasStatus ? "WHERE r.status = ? " : "") +
        "ORDER BY r.created_at DESC LIMIT ?",
    )
    .bind(...(hasStatus ? [opts.status as string] : []), limit)
    .all<{
      id: string;
      user_id: string;
      target_type: string;
      target_id: string;
      reason: string;
      status: string;
      reviewed_by: string | null;
      created_at: number;
      target_title: string | null;
      target_body: string | null;
    }>();
  return (results ?? []).map((row) => ({
    id: String(row.id),
    userId: String(row.user_id),
    targetType: row.target_type as DoubtTargetType,
    targetId: String(row.target_id),
    reason: String(row.reason),
    status: (row.status as DoubtReportStatus) ?? "open",
    reviewedBy: (row.reviewed_by as string | null) ?? null,
    createdAt: num(row.created_at),
    targetTitle: (row.target_title as string | null) ?? null,
    targetExcerpt:
      row.target_body != null ? String(row.target_body).slice(0, 120) : null,
  }));
}

/**
 * Triage a report: status must be 'reviewed' or 'dismissed'; records
 * who reviewed it. Throws when the report does not exist.
 */
export async function reviewDoubtsReport(
  db: D1Database,
  args: { id: string; reviewerId: string; status: "reviewed" | "dismissed" },
): Promise<void> {
  if (args.status !== "reviewed" && args.status !== "dismissed") {
    throw new Error(
      `Invalid doubts report status: ${args.status} (expected 'reviewed' or 'dismissed').`,
    );
  }
  const row = await db
    .prepare("SELECT id FROM doubts_reports WHERE id = ? LIMIT 1")
    .bind(args.id)
    .first<{ id: string }>();
  if (!row) throw new Error("Report not found.");
  await db
    .prepare(
      "UPDATE doubts_reports SET status = ?, reviewed_by = ? WHERE id = ?",
    )
    .bind(args.status, args.reviewerId, args.id)
    .run();
}

// ── Attachments (R2) ─────────────────────────────────────────────────────

/** True for image/* and application/pdf (the only allowed types). */
export function isAllowedDoubtsAttachmentType(contentType: string): boolean {
  return (
    contentType === "application/pdf" || contentType.startsWith("image/")
  );
}

/**
 * Strip path separators and any character outside [A-Za-z0-9._-]
 * (replaced with "_"). Never returns an empty name.
 */
export function sanitizeDoubtsFileName(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^\.+/, "");
  return cleaned || "file";
}

export interface UploadDoubtsAttachmentArgs {
  questionId: string;
  fileName: string;
  contentType: string;
  bytes: Uint8Array | ArrayBuffer;
}

/**
 * Validate + store one attachment in the PAPERS R2 bucket at
 * doubts/<questionId>/<uuid>-<sanitized filename>. Images cap at 5 MB,
 * PDFs at 10 MB. Returns the {key, name, type, size} record stored in
 * doubts_questions.attachments. Throws on invalid type/size.
 */
export async function uploadDoubtsAttachment(
  bucket: R2Bucket,
  args: UploadDoubtsAttachmentArgs,
): Promise<DoubtAttachment> {
  if (!args.questionId) {
    throw new Error("Doubts attachment requires a questionId.");
  }
  const name = sanitizeDoubtsFileName(args.fileName);
  if (!isAllowedDoubtsAttachmentType(args.contentType)) {
    throw new Error(
      `Unsupported doubts attachment type: ${args.contentType} (allowed: images and PDF).`,
    );
  }
  const size = args.bytes.byteLength;
  const maxBytes =
    args.contentType === "application/pdf"
      ? DOUBTS_MAX_PDF_BYTES
      : DOUBTS_MAX_IMAGE_BYTES;
  if (size > maxBytes) {
    throw new Error(
      `Doubts attachment too large: ${size} bytes (max ${maxBytes} bytes for ${args.contentType}).`,
    );
  }
  const key = `doubts/${args.questionId}/${crypto.randomUUID()}-${name}`;
  await bucket.put(key, args.bytes, {
    httpMetadata: { contentType: args.contentType },
  });
  return { key, name, type: args.contentType, size };
}

/**
 * Convenience wrapper: resolve the PAPERS bucket via getPapersBucket()
 * (src/lib/d1.ts) and upload. Route handlers call this; tests call
 * uploadDoubtsAttachment directly with a fake bucket.
 */
export async function uploadDoubtsAttachmentViaPapersBucket(
  args: UploadDoubtsAttachmentArgs,
): Promise<DoubtAttachment> {
  const bucket = await getPapersBucket();
  return uploadDoubtsAttachment(bucket, args);
}
