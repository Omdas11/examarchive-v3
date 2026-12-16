/**
 * Reviewer demo login (2026-12-16): a single dedicated demo account so
 * OpenAI's plugin review team can sign in without Google and test the
 * MCP connector. Normal `student` role, same MCP limits (5 RPM / 100 RPD)
 * as every account. No admin, no supporter perks.
 *
 * - Password is never in the repo: only a PBKDF2-SHA256 hash lives in KV
 *   under `reviewer-login-password-hash` (format
 *   `pbkdf2-sha256$<iterations>$<salt-b64url>$<hash-b64url>`).
 * - Kill switch: set KV `reviewer-login-disabled` to "1" to turn the
 *   login off instantly, no redeploy.
 * - Verification is constant-time; failures are generic.
 */
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getD1 } from "./d1";
import { DEFAULT_CREDITS } from "./economy";

export const REVIEWER_EMAIL = "reviewer@examarchive.dev";
const HASH_KV_KEY = "reviewer-login-password-hash";
const DISABLED_KV_KEY = "reviewer-login-disabled";

function b64urlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function pbkdf2(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    key,
    256,
  );
  return new Uint8Array(bits);
}

/**
 * Verify reviewer credentials. Returns true only for the exact reviewer
 * email + password while the login is enabled. Always runs the PBKDF2
 * derivation (against a dummy salt when unconfigured) so timing does not
 * reveal whether the account/hash exists.
 */
export async function verifyReviewerCredentials(
  email: string,
  password: string,
): Promise<boolean> {
  let stored = "";
  let disabled = false;
  try {
    const { env } = await getCloudflareContext({ async: true });
    const kv = (env as { CACHE?: KVNamespace }).CACHE;
    if (kv) {
      stored = (await kv.get(HASH_KV_KEY)) ?? "";
      disabled = (await kv.get(DISABLED_KV_KEY)) === "1";
    }
  } catch {
    stored = "";
  }
  const parts = stored.split("$");
  const validFormat =
    parts.length === 4 && parts[0] === "pbkdf2-sha256" && Number(parts[1]) > 0;
  // Workers caps PBKDF2 at 100k iterations; stored hash uses 100k.
  const iterations = validFormat ? Math.min(Number(parts[1]), 100_000) : 100_000;
  const salt = validFormat
    ? b64urlToBytes(parts[2])
    : new TextEncoder().encode("examarchive-reviewer-dummy");
  const expected = validFormat ? b64urlToBytes(parts[3]) : new Uint8Array(32);
  const derived = await pbkdf2(password.slice(0, 256), salt, iterations);
  const passwordOk = timingSafeEqual(derived, expected);
  return (
    !disabled &&
    validFormat &&
    email.trim().toLowerCase() === REVIEWER_EMAIL &&
    passwordOk
  );
}

/** Find-or-create the reviewer D1 user (student role). Returns user id. */
export async function ensureReviewerUser(): Promise<string> {
  const db = await getD1();
  const existing = await db
    .prepare("SELECT id FROM users WHERE email = ? LIMIT 1")
    .bind(REVIEWER_EMAIL)
    .first<{ id: string }>();
  if (existing) return existing.id;
  const id = crypto.randomUUID();
  const now = Date.now();
  await db
    .prepare(
      `INSERT INTO users (id, email, name, display_name, username, avatar_url, google_sub, role, xp, streak_days, ai_credits, created_at, updated_at) ` +
        `VALUES (?, ?, ?, ?, ?, ?, NULL, 'student', 0, 0, ?, ?, ?)`,
    )
    .bind(
      id,
      REVIEWER_EMAIL,
      "ExamArchive Reviewer",
      "ExamArchive Reviewer",
      "reviewer",
      "",
      DEFAULT_CREDITS,
      now,
      now,
    )
    .run();
  return id;
}
