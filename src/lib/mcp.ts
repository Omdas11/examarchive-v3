import { getD1 } from "@/lib/d1";
import { hashToken, randomToken } from "@/lib/auth-cf";
import { getRelatedQuestionsForPaper } from "@/lib/related-questions";
import { isBlockedReconstructed, stripFrontmatter } from "@/lib/reconstructed-papers";

/**
 * Restricted MCP connector (Om, 2026-12-16). Hard rules:
 * - Only the requested paper's syllabus / questions / related MD.
 *   No search, no browse, no bulk listing, no other tables.
 * - 5 requests/minute and 100 requests/day per account (IST day),
 *   all tools combined, server-enforced in D1.
 * - Auth required for every tool. OAuth 2.1 access tokens (ChatGPT)
 *   or profile API keys (other clients); both stored hashed only.
 * - Downloads are one-time links: first successful download burns
 *   the token, 10-minute maximum expiry.
 * - No personal data in any output. Generic errors only.
 */

export const MCP_ORIGIN = "https://examarchive.dev";
const MAX_OUTPUT = 20000;

export function istDay(now = Date.now()): string {
  return new Date(now + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

export async function authenticateMcp(request: Request): Promise<string | null> {
  const auth = request.headers.get("authorization") ?? "";
  const m = /^Bearer\s+([A-Za-z0-9_\-.]{20,200})$/.exec(auth.trim());
  if (!m) return null;
  const hash = await hashToken(m[1]);
  const db = await getD1();
  const now = Date.now();
  const key = await db
    .prepare(
      "SELECT user_id FROM mcp_api_keys WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ? LIMIT 1",
    )
    .bind(hash, now)
    .first<{ user_id: string }>();
  if (key) return key.user_id;
  const tok = await db
    .prepare(
      "SELECT user_id FROM mcp_oauth_tokens WHERE token_hash = ? AND kind = 'access' AND revoked_at IS NULL AND expires_at > ? LIMIT 1",
    )
    .bind(hash, now)
    .first<{ user_id: string }>();
  return tok?.user_id ?? null;
}

export const MCP_RPM_LIMIT = 5;
export const MCP_RPD_LIMIT = 100;
/** Per-IP abuse cap: shared-NAT friendly, ~5 full accounts per network. */
export const MCP_IP_RPM_LIMIT = 25;
export const MCP_IP_RPD_LIMIT = 500;

/** Atomic 5 RPM + 100 RPD check-and-increment. Returns error or null. */
export async function consumeMcpQuota(
  userId: string,
  ip: string,
): Promise<string | null> {
  const db = await getD1();
  const now = Date.now();
  const day = istDay(now);
  const cutoff = now - 60000;
  // Per-IP abuse cap first (shared NAT friendly): 25/min, 500/day.
  const ipHash = await hashToken(`ip:${ip}`);
  const ipRes = await db
    .prepare(
      `INSERT INTO mcp_ip_usage (ip_hash, day_ist, count, last_at, minute_start, minute_count)
       VALUES (?, ?, 1, ?, ?, 1)
       ON CONFLICT(ip_hash, day_ist) DO UPDATE SET
         count = count + 1, last_at = excluded.last_at,
         minute_start = CASE WHEN minute_start <= ? THEN excluded.minute_start ELSE minute_start END,
         minute_count = CASE WHEN minute_start <= ? THEN 1 ELSE minute_count + 1 END
       WHERE count < ${MCP_IP_RPD_LIMIT} AND (minute_start <= ? OR minute_count < ${MCP_IP_RPM_LIMIT})`,
    )
    .bind(ipHash, day, now, now, cutoff, cutoff, cutoff)
    .run();
  if (!ipRes.meta.changes) return "Rate limit exceeded. Try again later.";
  const res = await db
    .prepare(
      `INSERT INTO mcp_usage (user_id, day_ist, count, last_at, minute_start, minute_count)
       VALUES (?, ?, 1, ?, ?, 1)
       ON CONFLICT(user_id, day_ist) DO UPDATE SET
         count = count + 1, last_at = excluded.last_at,
         minute_start = CASE WHEN minute_start <= ? THEN excluded.minute_start ELSE minute_start END,
         minute_count = CASE WHEN minute_start <= ? THEN 1 ELSE minute_count + 1 END
       WHERE count < ${MCP_RPD_LIMIT} AND (minute_start <= ? OR minute_count < ${MCP_RPM_LIMIT})`,
    )
    .bind(userId, day, now, now, cutoff, cutoff, cutoff)
    .run();
  if (!res.meta.changes) {
    const row = await db
      .prepare("SELECT count FROM mcp_usage WHERE user_id = ? AND day_ist = ?")
      .bind(userId, day)
      .first<{ count: number }>();
    return row && row.count >= MCP_RPD_LIMIT
      ? `Daily limit reached (${MCP_RPD_LIMIT} requests/day). Resets at midnight IST.`
      : `Rate limit: ${MCP_RPM_LIMIT} requests per minute. Please wait and retry.`;
  }
  return null;
}

/** Strict paper-code validation. Anything else never reaches SQL. */
export function cleanPaperCode(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 20) return null;
  const bare = value.toUpperCase().replace(/[-\s]/g, "");
  return /^[A-Z]{3}(DSC|DSM|IDC|SEC|AEC|VAC)\d{3}[A-Z]?$/.test(bare)
    ? bare
    : null;
}
export function cleanYear(value: unknown): number | null {
  const y = typeof value === "number" ? value : Number(value);
  return Number.isInteger(y) && y >= 2015 && y <= 2035 ? y : null;
}
const trunc = (s: string, n = MAX_OUTPUT) =>
  s.length > n ? `${s.slice(0, n)}\n[truncated]` : s;

export async function toolGetSyllabus(code: string): Promise<string> {
  const db = await getD1();
  const res = await db
    .prepare(
      `SELECT paper_name, subject, semester_no, unit_number, syllabus_content
       FROM syllabus_table
       WHERE REPLACE(REPLACE(UPPER(paper_code), '-', ''), ' ', '') = ?
       ORDER BY unit_number ASC LIMIT 12`,
    )
    .bind(code)
    .all<Record<string, unknown>>();
  const rows = res.results ?? [];
  if (!rows.length) return `No syllabus found for ${code}.`;
  const head = `# ${code} — ${rows[0].paper_name ?? ""} (${rows[0].subject ?? ""}, Semester ${rows[0].semester_no ?? ""})`;
  const units = rows.map(
    (r) =>
      `## Unit ${r.unit_number}\n${String(r.syllabus_content ?? "").slice(0, 4000)}`,
  );
  return trunc([head, ...units].join("\n\n"));
}

interface PaperRow {
  id: string;
  course_code: string;
  paper_name: string;
  year: number;
  semester: string;
  department: string;
  file_id: string;
  file_key: string | null;
}
async function findPaper(code: string, year: number): Promise<PaperRow | null> {
  const db = await getD1();
  return db
    .prepare(
      `SELECT id, course_code, paper_name, year, semester, department, file_id, file_key
       FROM papers
       WHERE REPLACE(REPLACE(UPPER(course_code), '-', ''), ' ', '') = ?
         AND year = ? AND approved = 1
       LIMIT 1`,
    )
    .bind(code, year)
    .first<PaperRow>();
}

export async function toolGetQuestions(
  code: string,
  year: number,
): Promise<string> {
  if (isBlockedReconstructed(code, year))
    return `Question text is not available for ${code} ${year}.`;
  const db = await getD1();
  const res = await db
    .prepare(
      `SELECT paper_code, title, question_count, md_content
       FROM reconstructed_papers
       WHERE year = ? AND REPLACE(UPPER(paper_code), '-', '') LIKE ? || '%'
       LIMIT 5`,
    )
    .bind(year, code)
    .all<Record<string, unknown>>();
  const row = (res.results ?? []).find((r) => {
    const bare = String(r.paper_code)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .replace(/\d{4}.*$/, "");
    return bare === code;
  });
  if (!row) return `No question text found for ${code} ${year}.`;
  return trunc(
    `# ${code} ${year} — ${row.title ?? ""} (${row.question_count} questions)\n\n${stripFrontmatter(String(row.md_content ?? ""))}`,
  );
}

export async function toolGetRelated(
  code: string,
  year: number,
): Promise<string> {
  const paper = await findPaper(code, year);
  if (!paper) return `Paper not found: ${code} ${year}.`;
  const related = await getRelatedQuestionsForPaper(
    paper.id,
    paper.course_code,
    Number(paper.year),
    paper.department ?? "",
    String(paper.semester ?? ""),
    paper.file_id ?? "",
    paper.paper_name ?? "",
  );
  if (!related.length) return `No related questions for ${code} ${year}.`;
  return trunc(
    [
      `# Related questions for ${code} ${year}`,
      ...related.map(
        (q, i) =>
          `${i + 1}. [${q.sourceCode} ${q.year}${q.unit ? `, ${q.unit}` : ""}${q.marks ? `, ${q.marks} marks` : ""}] ${q.text}`,
      ),
    ].join("\n"),
  );
}

export async function toolDownloadPaper(
  userId: string,
  code: string,
  year: number,
): Promise<string> {
  const paper = await findPaper(code, year);
  if (!paper || !paper.file_key)
    return `Paper PDF not available for ${code} ${year}.`;
  const token = randomToken();
  const db = await getD1();
  const now = Date.now();
  await db
    .prepare(
      "INSERT INTO mcp_download_tokens (token_hash, user_id, paper_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
    )
    .bind(await hashToken(token), userId, paper.id, now, now + 10 * 60000)
    .run();
  return [
    `${code} ${year} — ${paper.paper_name}`,
    `One-time download link (expires in 10 minutes, works once only):`,
    `${MCP_ORIGIN}/api/mcp/download/${token}`,
    `Paper page: ${MCP_ORIGIN}/paper/${paper.id}`,
  ].join("\n");
}

export const MCP_TOOLS = [
  {
    name: "get_syllabus",
    description:
      "Get the syllabus units for one exact paper code (e.g. PHYDSC301T). Restricted: only that paper's syllabus.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: { paper_code: { type: "string" } },
      required: ["paper_code"],
      additionalProperties: false,
    },
  },
  {
    name: "get_questions",
    description:
      "Get the question text (markdown) for one exact paper code and year. Restricted: only that paper.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        paper_code: { type: "string" },
        year: { type: "number" },
      },
      required: ["paper_code", "year"],
      additionalProperties: false,
    },
  },
  {
    name: "get_related_questions",
    description:
      "Get up to 10 related questions for one exact paper code and year.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        paper_code: { type: "string" },
        year: { type: "number" },
      },
      required: ["paper_code", "year"],
      additionalProperties: false,
    },
  },
  {
    name: "download_paper",
    description:
      "Get a one-time PDF download link for one exact paper code and year. Link expires in 10 minutes and works once only.",
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        paper_code: { type: "string" },
        year: { type: "number" },
      },
      required: ["paper_code", "year"],
      additionalProperties: false,
    },
  },
] as const;
