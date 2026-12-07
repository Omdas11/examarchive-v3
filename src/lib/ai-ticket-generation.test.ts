/**
 * AI Notes hang + cooldown fix (2026-12-07).
 *
 * - getCooldownRemainingMs: a 'failed' row never starts the cooldown,
 *   and a 'pending' row older than STALE_PENDING_GENERATION_MS is dead
 *   (Worker killed mid-generation) and frees the user. Only 'done' or a
 *   fresh 'pending' row holds the 30-minute cooldown.
 * - generateAiNotesText: an already-aborted deadline signal makes the
 *   chain throw promptly with no real provider call, so the error can
 *   reach executeTicketGeneration's catch (refund + mark 'failed').
 *
 * The cooldown cases run against a minimal fake D1 object
 * (prepare/bind/first stub) — no database involved.
 */
jest.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: jest.fn(),
}));
jest.mock("@/lib/d1", () => ({ getPapersBucket: jest.fn() }));
jest.mock("@/lib/tickets", () => ({ recordTicketTx: jest.fn() }));
jest.mock("@/lib/ai-notes-pdf", () => ({
  AiNotesPdfError: class AiNotesPdfError extends Error {
    constructor(
      public readonly code: string,
      message: string,
    ) {
      super(message);
    }
  },
  buildSafePdfFileName: jest.fn(),
  renderAiNotesPdf: jest.fn(),
}));
jest.mock("@/lib/md-question-index", () => ({
  parseFrontmatter: jest.fn((md: string) => ({ rest: md })),
}));

import {
  NEW_GENERATION_COOLDOWN_MS,
  STALE_PENDING_GENERATION_MS,
  getCooldownRemainingMs,
} from "./ai-ticket-generation";
import { AiNotesProviderError, generateAiNotesText } from "./ai-notes";

function fakeDb(row: { created_at: number; status: string } | null) {
  return {
    prepare: jest.fn(() => ({
      bind: jest.fn(() => ({
        first: jest.fn(async () => row),
      })),
    })),
  } as unknown as D1Database;
}

describe("getCooldownRemainingMs", () => {
  const NOW = 1_800_000_000_000;
  const MIN = 60_000;

  it("returns 0 for a failed row", async () => {
    const db = fakeDb({ created_at: NOW - 1 * MIN, status: "failed" });
    await expect(getCooldownRemainingMs(db, "u1", NOW)).resolves.toBe(0);
  });

  it("returns 0 for a stale pending row (>10 min)", async () => {
    const db = fakeDb({
      created_at: NOW - STALE_PENDING_GENERATION_MS - MIN,
      status: "pending",
    });
    await expect(getCooldownRemainingMs(db, "u1", NOW)).resolves.toBe(0);
  });

  it("still blocks on a fresh pending row (<10 min)", async () => {
    const db = fakeDb({ created_at: NOW - 1 * MIN, status: "pending" });
    const remaining = await getCooldownRemainingMs(db, "u1", NOW);
    expect(remaining).toBeGreaterThan(0);
    expect(remaining).toBe(NEW_GENERATION_COOLDOWN_MS - 1 * MIN);
  });

  it("still blocks at exactly the 10-minute staleness boundary", async () => {
    const db = fakeDb({
      created_at: NOW - STALE_PENDING_GENERATION_MS,
      status: "pending",
    });
    const remaining = await getCooldownRemainingMs(db, "u1", NOW);
    expect(remaining).toBeGreaterThan(0);
  });

  it("returns 30 min from created_at for a done row", async () => {
    const db = fakeDb({ created_at: NOW - 5 * MIN, status: "done" });
    await expect(getCooldownRemainingMs(db, "u1", NOW)).resolves.toBe(
      NEW_GENERATION_COOLDOWN_MS - 5 * MIN,
    );
  });

  it("returns 0 when there are no rows", async () => {
    const db = fakeDb(null);
    await expect(getCooldownRemainingMs(db, "u1", NOW)).resolves.toBe(0);
  });
});

describe("generateAiNotesText deadline signal", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("throws promptly on an already-aborted signal without a real API call", async () => {
    const fetchMock = jest.fn(async (_url: string, init?: RequestInit) => {
      if (init?.signal?.aborted) {
        throw new DOMException("This operation was aborted", "AbortError");
      }
      return {
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: "notes" }] } }],
        }),
      };
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const controller = new AbortController();
    controller.abort();
    const started = Date.now();
    await expect(
      generateAiNotesText(
        {
          geminiApiKey: "test-key",
          groqKeys: [],
          openrouterKeys: [],
          githubKeys: [],
        },
        { prompt: "test", maxTokens: 100 },
        { signal: controller.signal },
      ),
    ).rejects.toBeInstanceOf(AiNotesProviderError);
    expect(Date.now() - started).toBeLessThan(5_000);
    // Every attempt saw the aborted signal — no request ever left.
    for (const call of fetchMock.mock.calls) {
      expect(
        (call[1] as RequestInit | undefined)?.signal?.aborted,
      ).toBe(true);
    }
    expect(fetchMock).toHaveBeenCalled();
  });
});
