/**
 * AI Notes — Cloudflare-native core (2026-11-20).
 *
 * Everything the AI Notes generator needs, with no Appwrite imports:
 * - Provider chain (keys from the Worker env via getCloudflareContext —
 *   `process.env` does NOT see Worker secrets under OpenNext).
 * - D1 ledger helpers for the daily-free rule and credit deduction.
 * - The notes prompt builder.
 *
 * Free tier: exactly 1 free PDF per day per registered account (UTC day).
 * Paid: 10 credits per set, deducted ONLY after a PDF is delivered.
 * Rerun: 1 free manual rerun per PAID generation (different provider);
 * a rerun of a free daily generation costs 10 credits.
 *
 * Kaggle Model Proxy overflow is NOT wired in: minting its token needs the
 * Kaggle API credential plus a 2h refresh loop, neither of which exists in
 * the Worker. Documented gap — the chain below is complete without it.
 */
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { runGeminiCompletion, GeminiServiceError } from "./gemini";
import {
  getNoteLengthTargets,
  type NoteLength,
} from "./note-length";
import { GENERATION_COST_CREDITS } from "./economy";

export const AI_NOTES_DAILY_FREE_LIMIT = 1;
export const GEMINI_FLASH_LITE_MODEL = "gemini-3.5-flash-lite";
export const GEMINI_3_6_FLASH_MODEL = "gemini-3.6-flash";
export const GEMMA_4_MODEL = "gemma-4-31b-it";
export const MAX_COMPLETION_TOKENS = 7000;

// ── Model picker (2026-12-06) ────────────────────────────────────────────
//
// The user named three models: Gemini 3.6 Flash, GPT-4.1, GPT-5 (default:
// Gemini 3.6 Flash, the first he named). Reachability, verified
// 2026-12-06 against the live Worker — do NOT "fix" this from memory:
// - The Worker has exactly ONE provider key: GEMINI_API_KEY. No GROQ,
//   OPENROUTER, GITHUB or AZURE secret is set (wrangler secret list), so
//   the Groq / OpenRouter / GitHub Models fallbacks in the chain below
//   are skipped in production and the live chain is Gemini-only.
// - Gemini 3.6 Flash IS callable: model id `gemini-3.6-flash`, GA on the
//   Gemini API, same endpoint + key the Worker already uses (and the
//   local OCR runs already used it via AI Studio in Oct 2026).
// - Full GPT-4.1 / GPT-5 are NOT reachable from the Worker anywhere
//   configured: GitHub Models lists openai/gpt-4.1 and openai/gpt-5, but
//   the Worker has no GITHUB_KEYS secret and the gh OAuth token lacks
//   the models:read scope; OpenRouter would be paid; Azure has no
//   endpoint/deployment recorded (the doc's example endpoint 404s), no
//   Worker credential, and the vault key cannot be copied into a Worker
//   secret from here. So they are listed as available: false — shown in
//   the picker as "not connected yet", never offered as selectable, and
//   resolveAiNotesModelId() maps any request for them to the default.
// - The Kaggle Model Proxy cannot help either: its token is a local file
//   with a 2h TTL (~/.mp_token.json), not a Worker secret.
// To wire GPT-4.1 / GPT-5 later, set the provider key as a Worker secret
// (GITHUB_KEYS for GitHub Models, or AZURE_OPENAI_* for Azure) and flip
// the matching entry to available: true — nothing else needs to change.

/** One picker option. `available: false` means "shown, not selectable". */
export interface AiNotesModelOption {
  id: string;
  label: string;
  provider: string;
  available: boolean;
  unavailableReason?: string;
}

export const AI_NOTES_MODEL_OPTIONS: AiNotesModelOption[] = [
  {
    id: GEMINI_3_6_FLASH_MODEL,
    label: "Gemini 3.6 Flash",
    provider: "gemini",
    available: true,
  },
  {
    id: "gpt-4.1",
    label: "GPT-4.1",
    provider: "github-models",
    available: false,
    unavailableReason:
      "Not connected yet — no GitHub Models key is configured on the Worker.",
  },
  {
    id: "gpt-5",
    label: "GPT-5",
    provider: "github-models",
    available: false,
    unavailableReason:
      "Not connected yet — no GitHub Models key is configured on the Worker.",
  },
];

export const DEFAULT_AI_NOTES_MODEL_ID = GEMINI_3_6_FLASH_MODEL;

/**
 * Resolve a client-supplied model id to a model the Worker can actually
 * call. Unknown ids and unavailable (not-yet-connected) models fall back
 * to the default — a crafted request can never select a dead provider.
 */
export function resolveAiNotesModelId(raw?: string | null): string {
  const wanted = (raw ?? "").trim();
  const option = AI_NOTES_MODEL_OPTIONS.find((o) => o.id === wanted);
  return option && option.available ? option.id : DEFAULT_AI_NOTES_MODEL_ID;
}

/** Friendly label for a model id, for the PDF header / UI. Unknown ids
 * print as-is so the header never hides which model actually ran. */
export function aiNotesModelLabel(modelId: string): string {
  const option = AI_NOTES_MODEL_OPTIONS.find((o) => o.id === modelId);
  if (option) return option.label;
  if (modelId === GEMINI_FLASH_LITE_MODEL) return "Gemini 3.5 Flash Lite";
  if (modelId === GEMMA_4_MODEL) return "Gemma 4";
  if (modelId === "llama-3.3-70b-versatile") return "Llama 3.3 70B (Groq)";
  if (modelId === "meta-llama/llama-3.3-70b-instruct:free")
    return "Llama 3.3 70B (OpenRouter)";
  if (modelId === "openai/gpt-4o-mini") return "GPT-4o mini (GitHub Models)";
  return modelId;
}

/** Worker env values the AI Notes flow reads. All optional — a provider
 * whose key is missing is skipped, never retried with an empty key. */
export interface AiNotesEnv {
  geminiApiKey?: string;
  groqKeys: string[];
  openrouterKeys: string[];
  githubKeys: string[];
  gotenbergUrl?: string;
  gotenbergAuthToken?: string;
}

function parseKeys(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((k) => k.trim())
    .filter((k) => k.length > 0);
}

/** Read AI Notes env from the Worker bindings. */
export async function getAiNotesEnv(): Promise<AiNotesEnv> {
  const { env } = await getCloudflareContext({ async: true });
  const e = env as unknown as Record<string, string | undefined>;
  return {
    geminiApiKey:
      (e.GEMINI_API_KEY ?? e.GOOGLE_API_KEY ?? "").trim() || undefined,
    groqKeys: parseKeys(e.GROQ_KEYS ?? e.GROQ_API_KEY),
    openrouterKeys: parseKeys(e.OPENROUTER_KEYS ?? e.OPENROUTER_API_KEY),
    githubKeys: parseKeys(e.GITHUB_KEYS ?? e.GITHUB_TOKEN),
    gotenbergUrl: (e.GOTENBERG_URL ?? "").trim() || undefined,
    gotenbergAuthToken: (e.GOTENBERG_AUTH_TOKEN ?? "").trim() || undefined,
  };
}

/** UTC calendar day, YYYY-MM-DD — the free-tier day boundary. */
export function todayUtcDate(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

// ── Provider chain ───────────────────────────────────────────────────────

export interface GenerateTextResult {
  content: string;
  provider: string;
  model: string;
  /** Provider stop reason: "MAX_TOKENS" (Gemini) / "length" (OpenAI-
   * compatible) means the output was cut by the token cap. */
  finishReason?: string;
}

export class AiNotesProviderError extends Error {
  constructor(
    public readonly provider: string,
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function isRetryable(status: number): boolean {
  return status === 429 || status === 503 || (status >= 500 && status <= 599);
}

function isAuthError(status: number): boolean {
  return status === 400 || status === 401 || status === 403;
}

async function callOpenAiCompatible(args: {
  baseUrl: string;
  model: string;
  apiKey: string;
  prompt: string;
  maxTokens: number;
  temperature: number;
  headers?: Record<string, string>;
  /**
   * Caller deadline (e.g. the generation-wide deadline from
   * executeTicketGeneration). Combined with the per-call 120s timeout
   * so a deadline abort also kills this call.
   */
  signal?: AbortSignal;
}): Promise<{ content: string; finishReason?: string }> {
  let response: Response;
  const timeoutSignal = AbortSignal.timeout(120_000);
  const requestSignal = args.signal
    ? AbortSignal.any([timeoutSignal, args.signal])
    : timeoutSignal;
  try {
    response = await fetch(`${args.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(args.headers ?? {}),
        Authorization: `Bearer ${args.apiKey}`,
      },
      body: JSON.stringify({
        model: args.model,
        messages: [{ role: "user", content: args.prompt }],
        max_tokens: args.maxTokens,
        temperature: args.temperature,
      }),
      signal: requestSignal,
    });
  } catch (error) {
    throw new AiNotesProviderError(
      args.baseUrl,
      503,
      error instanceof Error ? error.message : "Network error",
    );
  }
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new AiNotesProviderError(
      args.baseUrl,
      response.status,
      `HTTP ${response.status}: ${body.slice(0, 200)}`,
    );
  }
  const payload = (await response.json()) as {
    choices?: Array<{
      message?: { content?: string };
      finish_reason?: string;
    }>;
  };
  const text = payload.choices?.[0]?.message?.content?.trim();
  if (!text) throw new AiNotesProviderError(args.baseUrl, 503, "Empty response");
  return { content: text, finishReason: payload.choices?.[0]?.finish_reason };
}

/**
 * Generate notes markdown via the provider chain. The picked model (see
 * AI_NOTES_MODEL_OPTIONS — default Gemini 3.6 Flash) is tried FIRST; on
 * failure the chain falls back in order: the remaining Gemini models
 * (Flash-Lite, Gemma 4, same key) → Groq → OpenRouter :free → GitHub
 * Models. Providers without a key are skipped. Throws only when all fail.
 * The returned `model` is the model that ACTUALLY produced the text —
 * callers must record that, not the requested one.
 */
export async function generateAiNotesText(
  env: AiNotesEnv,
  args: { prompt: string; maxTokens: number; temperature?: number },
  opts?: {
    preferredModel?: string;
    /**
     * Caller deadline covering the whole text-generation phase. Passed
     * through to runGeminiCompletion (which combines it with its own
     * 120s per-call timeout) and to callOpenAiCompatible, so a deadline
     * abort kills the in-flight call instead of letting the chain run
     * past the route's maxDuration.
     */
    signal?: AbortSignal;
  },
): Promise<GenerateTextResult> {
  const errors: string[] = [];
  const temperature = args.temperature ?? 0.6;
  // Picked model first, then the rest of the Gemini set (deduped).
  const preferred = resolveAiNotesModelId(opts?.preferredModel);
  const geminiModels = [preferred, GEMINI_FLASH_LITE_MODEL, GEMMA_4_MODEL].filter(
    (m, i, a) => a.indexOf(m) === i,
  );

  // ── 1 + 2. Gemini native: picked model, then Flash-Lite / Gemma 4 ─────
  if (env.geminiApiKey) {
    for (const model of geminiModels) {
      try {
        const result = await runGeminiCompletion({
          apiKey: env.geminiApiKey,
          prompt: args.prompt,
          maxTokens: args.maxTokens,
          temperature,
          model,
          signal: opts?.signal,
        });
        return {
          content: result.content,
          provider: "gemini",
          model: result.model,
          finishReason: result.finishReason,
        };
      } catch (error) {
        const status = error instanceof GeminiServiceError ? error.status : 503;
        errors.push(`${model}: ${error instanceof Error ? error.message : "failed"}`);
        if (isAuthError(status)) break; // bad key config — Gemma would fail the same way
        if (!isRetryable(status)) break;
      }
    }
  } else {
    errors.push("gemini: no key configured");
  }

  // ── 3–5. OpenAI-compatible fallbacks ───────────────────────────────────
  const fallbacks: Array<{
    id: string;
    baseUrl: string;
    model: string;
    keys: string[];
    headers?: Record<string, string>;
  }> = [
    {
      id: "groq",
      baseUrl: "https://api.groq.com/openai/v1",
      model: "llama-3.3-70b-versatile",
      keys: env.groqKeys,
    },
    {
      id: "openrouter",
      baseUrl: "https://openrouter.ai/api/v1",
      model: "meta-llama/llama-3.3-70b-instruct:free",
      keys: env.openrouterKeys,
      headers: {
        "HTTP-Referer": "https://www.examarchive.dev",
        "X-Title": "ExamArchive",
      },
    },
    {
      id: "github-models",
      baseUrl: "https://models.github.ai/inference",
      model: "openai/gpt-4o-mini",
      keys: env.githubKeys,
    },
  ];
  for (const provider of fallbacks) {
    if (provider.keys.length === 0) {
      errors.push(`${provider.id}: no key configured`);
      continue;
    }
    for (const key of provider.keys) {
      try {
        const result = await callOpenAiCompatible({
          baseUrl: provider.baseUrl,
          model: provider.model,
          apiKey: key,
          prompt: args.prompt,
          maxTokens: args.maxTokens,
          temperature,
          headers: provider.headers,
          signal: opts?.signal,
        });
        return {
          content: result.content,
          provider: provider.id,
          model: provider.model,
          finishReason: result.finishReason,
        };
      } catch (error) {
        const status = error instanceof AiNotesProviderError ? error.status : 503;
        errors.push(`${provider.id}: ${error instanceof Error ? error.message : "failed"}`);
        if (isAuthError(status)) break;
        if (!isRetryable(status)) break;
      }
    }
  }

  throw new AiNotesProviderError(
    "all",
    503,
    `All providers exhausted. ${errors.join(" | ")}`,
  );
}

// ── Prompt ───────────────────────────────────────────────────────────────

export function buildAiNotesPrompt(args: {
  topic: string;
  paperCode?: string;
  paperName?: string;
  noteLength: NoteLength;
}): string {
  const targets = getNoteLengthTargets(args.noteLength);
  const paperLine =
    args.paperCode || args.paperName
      ? `\nPaper: ${[args.paperCode, args.paperName].filter(Boolean).join(" — ")}`
      : "";
  return `You are an expert university professor generating rigorous, exam-ready study notes.
Analyze the topic to pick the correct academic domain, then produce one complete response without requesting follow-up.

Topic: "${args.topic}"${paperLine}

Strict formatting:
- Return plain Markdown text only; do not include any HTML/XML tags or blocks.
- Use Markdown headings only.
- Use only $...$ for inline math and $$...$$ on their own lines for display math.
- Never use \\(...\\) or \\[...\\] delimiters.
- Do NOT mix plain text with math symbols; wrap every symbol/variable in LaTeX.

Before generating the notes, silently analyze the topic's academic domain. Dynamically alter section headings and formatting to fit the subject matter:
- For STEM (Math, Physics, Engineering): use "Derivations & Step-by-Step Methodologies" and include rigorous mathematical proofs and formulas.
- For Humanities & Arts (History, Literature, Sociology): replace derivations with "Historical Context", "Critical Analysis", or "Major Themes". Do not invent or force mathematical equations.
- For Business & Commerce: use "Core Frameworks", "Real-World Applications", and "Economic Impact".
- For Computer Science: use "Algorithmic Logic", "Code Implementation Concepts", and "Time/Space Complexity".

Required sections in order:
1) ## Precise Definition — concise, domain-accurate definition.
2) ## Core Theories & Methodologies — key laws/principles; cite assumptions.
3) ## Domain-Specific Deep Dive — use the domain-appropriate heading/rules above.
4) ## Two Worked Examples — fully solved with step-by-step reasoning; include final answers.
5) ## Common Pitfalls & Exam Strategies — high-yield warnings and timing tips.
6) ## Quick Revision Table — Markdown table of symbols, meanings, and must-know facts.
7) ## References & Further Study — 2 to 3 realistic academic references (e.g., standard textbooks, reputable academic sites).

Additional requirements:
- Target length: about ${targets.targetWords} words (${targets.label}).
- If context is missing, state that and rely on standard academic knowledge only.
- Prioritize correctness over length; avoid speculation or hallucinations.`;
}

// ── D1 ledger ────────────────────────────────────────────────────────────

export interface AiNotesGenerationRow {
  id: string;
  user_id: string;
  date: string;
  topic: string;
  paper_code: string | null;
  note_length: string;
  provider: string | null;
  model: string | null;
  credits_charged: number;
  status: string;
  is_free_daily: number;
  is_rerun: number;
  rerun_of: string | null;
  created_at: number;
}

/** Has this user already used today's free PDF? */
export async function getFreeUsedToday(
  db: D1Database,
  userId: string,
  date: string,
): Promise<boolean> {
  const row = await db
    .prepare(
      "SELECT id FROM ai_notes_generations WHERE user_id = ? AND date = ? AND is_free_daily = 1 AND status = 'completed' LIMIT 1",
    )
    .bind(userId, date)
    .first<{ id: string }>();
  return Boolean(row);
}

/** Current credit balance for a user. */
export async function getUserCreditBalance(
  db: D1Database,
  userId: string,
): Promise<number> {
  const row = await db
    .prepare("SELECT ai_credits FROM users WHERE id = ? LIMIT 1")
    .bind(userId)
    .first<{ ai_credits: number }>();
  return Number(row?.ai_credits ?? 0);
}

/** One generation by id (any user — callers must check ownership). */
export async function getGenerationById(
  db: D1Database,
  id: string,
): Promise<AiNotesGenerationRow | null> {
  const row = await db
    .prepare(
      "SELECT id, user_id, date, topic, paper_code, note_length, provider, model, credits_charged, status, is_free_daily, is_rerun, rerun_of, created_at FROM ai_notes_generations WHERE id = ? LIMIT 1",
    )
    .bind(id)
    .first<AiNotesGenerationRow>();
  return row ?? null;
}

/** Has the one free rerun of this paid generation already been used? */
export async function hasFreeRerunBeenUsed(
  db: D1Database,
  rerunOfId: string,
): Promise<boolean> {
  const row = await db
    .prepare(
      "SELECT id FROM ai_notes_generations WHERE rerun_of = ? AND is_rerun = 1 AND credits_charged = 0 AND status = 'completed' LIMIT 1",
    )
    .bind(rerunOfId)
    .first<{ id: string }>();
  return Boolean(row);
}

export interface RecordGenerationArgs {
  id: string;
  userId: string;
  date: string;
  topic: string;
  paperCode?: string | null;
  noteLength: NoteLength;
  provider?: string | null;
  model?: string | null;
  creditsCharged: number;
  status: "completed" | "failed";
  isFreeDaily: boolean;
  isRerun: boolean;
  rerunOf?: string | null;
}

/**
 * Record a generation AND deduct credits (when charged) in one D1 batch,
 * so the ledger and the balance can never drift apart. The credit update
 * is guarded by `ai_credits >= ?` — if it affects 0 rows the caller must
 * treat the charge as failed (balance moved under us).
 * Returns true when the batch applied (including the guarded update).
 */
export async function recordCompletedGeneration(
  db: D1Database,
  args: RecordGenerationArgs,
): Promise<boolean> {
  const now = Date.now();
  const insert = db
    .prepare(
      "INSERT INTO ai_notes_generations (id, user_id, date, topic, paper_code, note_length, provider, model, credits_charged, status, is_free_daily, is_rerun, rerun_of, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      args.id,
      args.userId,
      args.date,
      args.topic,
      args.paperCode ?? null,
      args.noteLength,
      args.provider ?? null,
      args.model ?? null,
      args.creditsCharged,
      args.status,
      args.isFreeDaily ? 1 : 0,
      args.isRerun ? 1 : 0,
      args.rerunOf ?? null,
      now,
      now,
    );
  if (args.creditsCharged > 0) {
    const deduct = db
      .prepare(
        "UPDATE users SET ai_credits = ai_credits - ? WHERE id = ? AND ai_credits >= ?",
      )
      .bind(args.creditsCharged, args.userId, args.creditsCharged);
    const results = await db.batch([deduct, insert]);
    const deductMeta = results[0]?.meta as { changes?: number } | undefined;
    if ((deductMeta?.changes ?? 0) !== 1) {
      // Balance moved under us (concurrent generation): undo the ledger
      // row so a paid generation is never recorded without its charge.
      try {
        await db
          .prepare("DELETE FROM ai_notes_generations WHERE id = ?")
          .bind(args.id)
          .run();
      } catch {
        // Best effort — the caller reports the charge failure either way.
      }
      return false;
    }
    return true;
  }
  await insert.run();
  return true;
}

/** Best-effort record of a failed attempt. Never consumes the free slot
 * and never charges — a failed generation costs the user nothing. */
export async function recordFailedGeneration(
  db: D1Database,
  args: Omit<RecordGenerationArgs, "status" | "creditsCharged" | "isFreeDaily">,
): Promise<void> {
  try {
    await recordCompletedGeneration(db, {
      ...args,
      status: "failed",
      creditsCharged: 0,
      isFreeDaily: false,
    });
  } catch {
    // Ledger failures must never fail the request itself.
  }
}

export { GENERATION_COST_CREDITS };
