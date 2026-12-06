const GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta";
const DEFAULT_GEMINI_MODEL = process.env.GEMINI_MODEL_ID || "gemini-3.5-flash-lite";
const DEFAULT_REQUEST_TIMEOUT_MS = 120_000;
const REQUEST_TIMEOUT_MS = Number.isFinite(Number(process.env.GEMINI_REQUEST_TIMEOUT_MS))
  ? Math.max(1_000, Number(process.env.GEMINI_REQUEST_TIMEOUT_MS))
  : DEFAULT_REQUEST_TIMEOUT_MS;

export class GeminiServiceError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly responseBody?: string,
  ) {
    super(message);
  }
}

interface GeminiResult {
  content: string;
  model: string;
  /** e.g. "STOP", "MAX_TOKENS", "SAFETY" — surfaced so callers can
   * detect a token-cap truncation instead of silently keeping cut text. */
  finishReason?: string;
}

export async function runGeminiCompletion(args: {
  apiKey: string;
  prompt: string;
  maxTokens: number;
  temperature: number;
  model?: string;
  signal?: AbortSignal;
  contents?: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }>;
}): Promise<GeminiResult> {
  const model = (args.model || DEFAULT_GEMINI_MODEL).trim();
  const url = `${GEMINI_ENDPOINT}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(args.apiKey)}`;

  let response: Response;
  const timeoutSignal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const requestSignal = args.signal ? AbortSignal.any([timeoutSignal, args.signal]) : timeoutSignal;

  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: args.contents && args.contents.length > 0
          ? args.contents
          : [{ role: "user", parts: [{ text: args.prompt }] }],
        generationConfig: {
          maxOutputTokens: args.maxTokens,
          temperature: args.temperature,
        },
      }),
      signal: requestSignal,
    });
  } catch (error) {
    throw new GeminiServiceError(503, error instanceof Error ? error.message : "Network error");
  }

  if (!response.ok) {
    const responseBody = await response.text().catch(() => "");
    const message = `Gemini request failed (status ${response.status})`;
    throw new GeminiServiceError(response.status, message, responseBody);
  }

  const payload = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
      finishReason?: string;
    }>;
  };
  const text = payload.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) {
    throw new GeminiServiceError(503, "Gemini returned an empty response");
  }
  return {
    content: text,
    model,
    finishReason: payload.candidates?.[0]?.finishReason,
  };
}
