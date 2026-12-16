import { getD1 } from "@/lib/d1";
import { hashToken } from "@/lib/auth-cf";

/**
 * One-time MCP linking codes (Om, 2026-12-16).
 * - Profile generates a 10-minute, single-use code; hash-only storage.
 * - A client that can store a token redeems it device-style at
 *   POST /api/mcp/link/redeem and receives a bearer token directly
 *   (never via a chat/tool result). ChatGPT cannot persist such a
 *   token and has no key/code field, so ChatGPT stays OAuth-only.
 * - Wrong attempts capped per hashed IP; audit log holds no codes,
 *   tokens or personal data.
 */

export const LINK_CODE_TTL_MS = 10 * 60000;
export const LINK_TOKEN_TTL_MS = 90 * 86400000;
export const MAX_ACTIVE_KEYS = 3;

/** 64-bit code, shown as EA-XXXX-XXXX-XXXX-XXXX (hex). */
export function generateLinkCode(): { display: string; normalized: string } {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const normalized = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  const groups = normalized.match(/.{4}/g) ?? [];
  return { display: `EA-${groups.join("-")}`, normalized };
}

/** Accept EA-XXXX-..., bare hex, spaces; anything else is invalid. */
export function normalizeLinkCode(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const bare = value
    .toUpperCase()
    .replace(/^EA-?/, "")
    .replace(/[-\s]/g, "");
  return /^[0-9A-F]{16}$/.test(bare) ? bare : null;
}

export async function linkCodeHash(normalized: string): Promise<string> {
  return hashToken(`mcp-link:${normalized}`);
}

/** Real client IP behind Cloudflare; never trust x-forwarded-for here. */
export function linkClientIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-real-ip") ??
    "unknown"
  );
}

export async function linkIpHash(request: Request): Promise<string> {
  return hashToken(`ip:${linkClientIp(request)}`);
}

export async function auditLink(
  userId: string | null,
  event: "created" | "redeemed" | "rejected" | "rate_limited" | "revoked",
  ipHash: string,
): Promise<void> {
  const db = await getD1();
  await db
    .prepare(
      "INSERT INTO mcp_link_audit (id, user_id, event, ip_hash, created_at) VALUES (?, ?, ?, ?, ?)",
    )
    .bind(crypto.randomUUID(), userId, event, ipHash, Date.now())
    .run()
    .catch(() => {});
}

async function consumeRateRow(key: string, limit: number): Promise<boolean> {
  const db = await getD1();
  const now = Date.now();
  const windowStart = now - 10 * 60000;
  const res = await db
    .prepare(
      `INSERT INTO mcp_link_rate (ip_hash, window_start, count, last_at)
       VALUES (?, ?, 1, ?)
       ON CONFLICT(ip_hash) DO UPDATE SET
         count = CASE WHEN window_start <= ? THEN 1 ELSE count + 1 END,
         window_start = CASE WHEN window_start <= ? THEN excluded.window_start ELSE window_start END,
         last_at = excluded.last_at
       WHERE window_start <= ? OR count < ?`,
    )
    .bind(key, now, now, windowStart, windowStart, windowStart, limit)
    .run();
  return Boolean(res.meta.changes);
}

/**
 * Atomic caps: 5 redeem attempts per hashed IP per 10 minutes, plus
 * a global 10/10min backstop so rotating IPs cannot brute-force
 * codes (linking is low-volume; OAuth/API keys are unaffected).
 */
export async function consumeLinkAttempt(ipHash: string): Promise<boolean> {
  const globalKey = await hashToken("mcp-link-global");
  if (!(await consumeRateRow(globalKey, 10))) return false;
  return consumeRateRow(ipHash, 5);
}

export async function activeKeyCount(userId: string): Promise<number> {
  const db = await getD1();
  const row = await db
    .prepare(
      "SELECT COUNT(*) AS n FROM mcp_api_keys WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?",
    )
    .bind(userId, Date.now())
    .first<{ n: number }>();
  return row?.n ?? 0;
}
