import { NextRequest, NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import {
  DOUBTS_MAX_IMAGE_BYTES,
  DOUBTS_MAX_PDF_BYTES,
  getDoubtsCooldownRemainingMs,
  getDoubtsQuestion,
  getDoubtsUserVote,
  insertDoubtsQuestion,
  listDoubtsQuestions,
  type DoubtAttachment,
} from "@/lib/doubts";

export const dynamic = "force-dynamic";

const TITLE_MAX = 200;
const BODY_MAX = 5000;
const PAPER_CODE_MAX = 20;
const MAX_ATTACHMENTS = 5;

function jsonError(message: string, status: number, code?: string) {
  return NextResponse.json(
    code ? { error: message, code } : { error: message },
    { status },
  );
}

/** Validate one client-supplied attachment record (already uploaded via
 * /api/doubts/upload). Returns the cleaned record, or null when invalid. */
function validateAttachment(value: unknown): DoubtAttachment | null {
  if (!value || typeof value !== "object") return null;
  const { key, name, type, size } = value as Record<string, unknown>;
  if (typeof key !== "string" || !key.startsWith("doubts/")) return null;
  if (typeof name !== "string" || !name.trim()) return null;
  if (typeof type !== "string") return null;
  const isPdf = type === "application/pdf";
  const isImage = type.startsWith("image/");
  if (!isPdf && !isImage) return null;
  if (typeof size !== "number" || !Number.isFinite(size) || size <= 0) {
    return null;
  }
  const maxBytes = isPdf ? DOUBTS_MAX_PDF_BYTES : DOUBTS_MAX_IMAGE_BYTES;
  if (size > maxBytes) return null;
  return { key, name: name.trim(), type, size };
}

/**
 * GET /api/doubts/questions — public list, newest first.
 * ?limit= (default 20, max 100 via the lib) &before= (created_at cursor).
 * Signed-in callers also get their own vote (`userVote`) per question;
 * guests get userVote: null. The page enforces the guest peek rule —
 * the API returns the full list.
 */
export async function GET(req: NextRequest) {
  try {
    const params = req.nextUrl.searchParams;
    const limitRaw = params.get("limit");
    const beforeRaw = params.get("before");
    const limit = limitRaw === null ? undefined : Number(limitRaw);
    const before = beforeRaw === null ? undefined : Number(beforeRaw);

    const db = await getD1();
    const questions = await listDoubtsQuestions(db, {
      ...(limit !== undefined ? { limit } : {}),
      ...(before !== undefined && Number.isFinite(before) ? { before } : {}),
    });

    const user = await getServerUser();
    const withVotes = await Promise.all(
      questions.map(async (q) => ({
        ...q,
        userVote: user
          ? await getDoubtsUserVote(db, user.id, "question", q.id)
          : null,
      })),
    );

    const last = withVotes[withVotes.length - 1];
    return NextResponse.json({
      questions: withVotes,
      nextBefore: last ? last.createdAt : null,
    });
  } catch (err) {
    console.error("[api/doubts/questions] GET failed:", err);
    return jsonError("Could not load questions. Please try again.", 500);
  }
}

/**
 * POST /api/doubts/questions — create a question (signed-in only).
 * Body: { title*, body*, paper_code?, attachments? }.
 * attachments are {key, name, type, size} records already uploaded via
 * /api/doubts/upload. 10-minute per-user cooldown → 429 + COOLDOWN.
 */
export async function POST(req: NextRequest) {
  const user = await getServerUser();
  if (!user) return jsonError("Login required.", 401);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON body.", 400);
  }
  if (!body || typeof body !== "object") {
    return jsonError("Invalid request body.", 400);
  }
  const {
    title: rawTitle,
    body: rawBody,
    paper_code: rawPaperCode,
    attachments: rawAttachments,
  } = body as Record<string, unknown>;

  const title = typeof rawTitle === "string" ? rawTitle.trim() : "";
  const text = typeof rawBody === "string" ? rawBody.trim() : "";
  if (!title) return jsonError("A title is required.", 400);
  if (title.length > TITLE_MAX) {
    return jsonError(`Title must be ${TITLE_MAX} characters or fewer.`, 400);
  }
  if (!text) return jsonError("A question body is required.", 400);
  if (text.length > BODY_MAX) {
    return jsonError(`Question must be ${BODY_MAX} characters or fewer.`, 400);
  }

  let paperCode: string | null = null;
  if (rawPaperCode !== undefined && rawPaperCode !== null) {
    if (typeof rawPaperCode !== "string") {
      return jsonError("paper_code must be a string.", 400);
    }
    paperCode = rawPaperCode.trim().toUpperCase();
    if (paperCode.length > PAPER_CODE_MAX) {
      return jsonError(
        `paper_code must be ${PAPER_CODE_MAX} characters or fewer.`,
        400,
      );
    }
    if (!paperCode) paperCode = null;
  }

  let attachments: DoubtAttachment[] | null = null;
  if (rawAttachments !== undefined && rawAttachments !== null) {
    if (!Array.isArray(rawAttachments)) {
      return jsonError("attachments must be an array.", 400);
    }
    if (rawAttachments.length > MAX_ATTACHMENTS) {
      return jsonError(
        `At most ${MAX_ATTACHMENTS} attachments per question.`,
        400,
      );
    }
    attachments = [];
    for (const item of rawAttachments) {
      const att = validateAttachment(item);
      if (!att) {
        return jsonError(
          "Each attachment needs a valid doubts/ key, an image or PDF type, and a size within limits.",
          400,
        );
      }
      attachments.push(att);
    }
  }

  try {
    const db = await getD1();
    const remainingMs = await getDoubtsCooldownRemainingMs(db, user.id);
    if (remainingMs > 0) {
      return NextResponse.json(
        {
          error:
            "Please wait a few minutes before posting another question.",
          code: "COOLDOWN",
          retryAfterMs: remainingMs,
        },
        { status: 429 },
      );
    }
    const id = await insertDoubtsQuestion(db, {
      userId: user.id,
      title,
      body: text,
      paperCode,
      attachments,
    });
    const question = await getDoubtsQuestion(db, id);
    return NextResponse.json({ question }, { status: 201 });
  } catch (err) {
    console.error("[api/doubts/questions] POST failed:", err);
    return jsonError("Could not post the question. Please try again.", 500);
  }
}
