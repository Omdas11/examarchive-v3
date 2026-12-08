import { NextRequest, NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import {
  getDoubtsQuestion,
  uploadDoubtsAttachmentViaPapersBucket,
} from "@/lib/doubts";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function jsonError(message: string, status: number, code?: string) {
  return NextResponse.json(
    code ? { error: message, code } : { error: message },
    { status },
  );
}

/**
 * POST /api/doubts/upload — upload one attachment (signed-in only).
 * Multipart form-data: single `file` field + `questionId`.
 * questionId must be either a question the user owns, or a fresh
 * client-generated UUID for a not-yet-created question (accepted as the
 * R2 key prefix). Type (image/* or PDF) and size (5 MB image / 10 MB
 * PDF) are validated by uploadDoubtsAttachmentViaPapersBucket.
 * Returns { key, name, type, size } — one file per request; the client
 * uploads each attachment separately.
 */
export async function POST(req: NextRequest) {
  const user = await getServerUser();
  if (!user) return jsonError("Login required.", 401);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonError("Invalid multipart form-data.", 400);
  }

  const files = form.getAll("file");
  if (files.length !== 1) {
    return jsonError("Upload exactly one file per request.", 400);
  }
  const file = files[0];
  if (
    typeof file !== "object" ||
    file === null ||
    typeof (file as File).arrayBuffer !== "function" ||
    typeof (file as File).name !== "string"
  ) {
    return jsonError("A file is required.", 400);
  }
  const upload = file as File;
  if (upload.size === 0) {
    return jsonError("The uploaded file is empty.", 400);
  }

  const questionIdRaw = form.get("questionId");
  const questionId =
    typeof questionIdRaw === "string" ? questionIdRaw.trim() : "";
  if (!questionId || !UUID_RE.test(questionId)) {
    return jsonError("questionId must be a valid UUID.", 400);
  }

  try {
    const db = await getD1();
    const existing = await getDoubtsQuestion(db, questionId);
    if (existing && existing.userId !== user.id) {
      return jsonError(
        "You can only upload attachments to your own questions.",
        403,
      );
    }

    const attachment = await uploadDoubtsAttachmentViaPapersBucket({
      questionId,
      fileName: upload.name,
      contentType: upload.type,
      bytes: await upload.arrayBuffer(),
    });
    return NextResponse.json(attachment, { status: 201 });
  } catch (err) {
    if (
      err instanceof Error &&
      (/unsupported doubts attachment type/i.test(err.message) ||
        /too large/i.test(err.message) ||
        /requires a questionId/i.test(err.message))
    ) {
      return jsonError(err.message, 400);
    }
    console.error("[api/doubts/upload] POST failed:", err);
    return jsonError("Could not upload the file. Please try again.", 500);
  }
}
