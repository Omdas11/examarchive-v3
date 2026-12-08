/**
 * "Request a paper" (2026-12-08) — unit tests for src/lib/paper-requests.ts.
 *
 * Pure logic + D1 helpers run against a small in-memory fake D1 (a
 * minimal object implementing prepare/bind/first/all/run over plain
 * arrays) — no real D1 is touched. The fake dispatches on the SQL
 * shape the implementation actually issues, so a query change that the
 * fake cannot handle fails loudly here instead of silently passing.
 *
 * The fake also holds a doubts_questions table: the cooldown test uses
 * it to prove the paper-request cooldown bucket is separate from the
 * doubts one (a doubts row must NOT hold the paper-request cooldown).
 */
import {
  EMAIL_MAX,
  INSTITUTION_MAX,
  PAPER_CODE_MAX,
  PAPER_NAME_MAX,
  PAPER_REQUEST_COOLDOWN_MS,
  PAPER_REQUEST_STATUSES,
  SEMESTER_MAX,
  SUBJECT_MAX,
  getPaperRequest,
  getPaperRequestCooldownRemainingMs,
  insertPaperRequest,
  isPaperRequestStatus,
  isValidPaperRequestEmail,
  listPaperRequests,
  setPaperRequestStatus,
  validatePaperRequestFields,
} from "./paper-requests";

// ── In-memory fake D1 ────────────────────────────────────────────────────

type Row = Record<string, unknown>;

interface FakeTables {
  users: Row[];
  requests: Row[];
  doubtsQuestions: Row[];
}

const NOW = 1_800_000_000_000;
const MIN = 60_000;

function seedUsers(): Row[] {
  return [
    { id: "u1", display_name: "Asha", name: "Asha Das", role: "student" },
    { id: "u2", display_name: null, name: "Bikash Roy", role: "student" },
    { id: "mod1", display_name: "Mod", name: "Mod", role: "moderator" },
    { id: "founder1", display_name: "Founder", name: "Founder", role: "founder" },
    { id: "va1", display_name: "Verifier", name: "Verifier", role: "verification_admin" },
  ];
}

function addRequestRow(
  tables: FakeTables,
  over: Partial<Row> & { id: string },
): Row {
  const row: Row = {
    user_id: "u1",
    paper_code: "PHYDSC401T",
    course_code: null,
    paper_name: "Mathematical Physics III",
    subject: null,
    semester: null,
    institution: null,
    email: "asha@example.com",
    status: "pending",
    created_at: NOW,
    updated_at: NOW,
    ...over,
  };
  tables.requests.push(row);
  return row;
}

interface FakeDbHandle {
  db: D1Database;
  tables: FakeTables;
  seenSql: string[];
}

function createFakeDb(): FakeDbHandle {
  const tables: FakeTables = {
    users: seedUsers(),
    requests: [],
    doubtsQuestions: [],
  };
  const seenSql: string[] = [];

  const joinAuthor = (row: Row): Row => {
    const user = tables.users.find((u) => u.id === row.user_id);
    return {
      ...row,
      author_display_name: user?.display_name ?? null,
      author_name: user?.name ?? null,
    };
  };

  function execFirst(sql: string, params: unknown[]): Row | null {
    if (sql.includes("SELECT created_at FROM paper_requests WHERE user_id")) {
      const rows = tables.requests
        .filter((r) => r.user_id === params[0])
        .sort((a, b) => Number(b.created_at) - Number(a.created_at));
      return rows[0] ? { created_at: rows[0].created_at } : null;
    }
    if (sql.includes("FROM paper_requests r LEFT JOIN users")) {
      // getPaperRequest: WHERE r.id = ?
      const row = tables.requests.find((r) => r.id === params[0]);
      return row ? joinAuthor(row) : null;
    }
    if (sql.includes("SELECT id FROM paper_requests WHERE id")) {
      const row = tables.requests.find((r) => r.id === params[0]);
      return row ? { id: row.id } : null;
    }
    throw new Error(`fakeDb first: unhandled SQL: ${sql}`);
  }

  function execAll(sql: string, params: unknown[]): Row[] {
    if (sql.includes("FROM paper_requests r LEFT JOIN users")) {
      // listPaperRequests: params [limit]
      return [...tables.requests]
        .sort((a, b) => Number(b.created_at) - Number(a.created_at))
        .slice(0, Number(params[0]))
        .map(joinAuthor);
    }
    throw new Error(`fakeDb all: unhandled SQL: ${sql}`);
  }

  function execRun(sql: string, params: unknown[]): number {
    if (sql.startsWith("INSERT INTO paper_requests")) {
      const [
        id, userId, paperCode, paperName, subject, semester, institution,
        email, now,
      ] = params as [
        string, string, string, string, string | null, string | null,
        string | null, string, number,
      ];
      tables.requests.push({
        id, user_id: userId, paper_code: paperCode, course_code: null,
        paper_name: paperName, subject, semester, institution, email,
        status: "pending", created_at: now, updated_at: now,
      });
      return 1;
    }
    if (sql.startsWith("UPDATE paper_requests SET status")) {
      const [status, now, id] = params as [string, number, string];
      const row = tables.requests.find((r) => r.id === id);
      if (!row) return 0;
      row.status = status;
      row.updated_at = now;
      return 1;
    }
    throw new Error(`fakeDb run: unhandled SQL: ${sql}`);
  }

  function makeStmt(sql: string, params: unknown[] = []) {
    const stmt = {
      bind: (...p: unknown[]) => makeStmt(sql, p),
      first: async () => execFirst(sql, params),
      all: async () => ({ results: execAll(sql, params) }),
      run: async () => ({
        success: true,
        meta: { changes: execRun(sql, params) },
        results: [],
      }),
    };
    return stmt;
  }

  const db = {
    prepare: (sql: string) => {
      seenSql.push(sql);
      return makeStmt(sql);
    },
  } as unknown as D1Database;

  return { db, tables, seenSql };
}

// ── Email validation ─────────────────────────────────────────────────────

describe("isValidPaperRequestEmail", () => {
  it("accepts ordinary addresses and rejects malformed ones", () => {
    expect(isValidPaperRequestEmail("asha@example.com")).toBe(true);
    expect(isValidPaperRequestEmail("a.b+tag@sub.example.co.in")).toBe(true);
    expect(isValidPaperRequestEmail("no-at-sign")).toBe(false);
    expect(isValidPaperRequestEmail("missing-tld@example")).toBe(false);
    expect(isValidPaperRequestEmail("has space@example.com")).toBe(false);
    expect(isValidPaperRequestEmail("space @example.com")).toBe(false);
    expect(isValidPaperRequestEmail("@example.com")).toBe(false);
    expect(isValidPaperRequestEmail("asha@")).toBe(false);
    expect(isValidPaperRequestEmail("")).toBe(false);
  });
});

// ── Field validation (pure) ──────────────────────────────────────────────

describe("validatePaperRequestFields", () => {
  const base = {
    paper_code: "phydsc401t",
    paper_name: "Mathematical Physics III",
    email: "asha@example.com",
  };

  it("accepts a full payload, uppercases paper_code, nulls empty optionals", () => {
    expect(validatePaperRequestFields(base)).toEqual({
      value: {
        paperCode: "PHYDSC401T",
        paperName: "Mathematical Physics III",
        subject: null,
        semester: null,
        institution: null,
        email: "asha@example.com",
      },
    });
    expect(
      validatePaperRequestFields({
        ...base,
        subject: "  Physics  ",
        semester: "7th Sem",
        institution: "Assam University",
      }),
    ).toEqual({
      value: {
        paperCode: "PHYDSC401T",
        paperName: "Mathematical Physics III",
        subject: "Physics",
        semester: "7th Sem",
        institution: "Assam University",
        email: "asha@example.com",
      },
    });
    // Whitespace-only optionals become null, not "".
    expect(
      validatePaperRequestFields({ ...base, subject: "   ", semester: "" }),
    ).toEqual({
      value: expect.objectContaining({ subject: null, semester: null }),
    });
  });

  it("rejects missing paper_code / paper_name / email", () => {
    expect(validatePaperRequestFields({ ...base, paper_code: undefined })).toEqual({
      error: expect.stringMatching(/paper_code/),
    });
    expect(validatePaperRequestFields({ ...base, paper_code: "   " })).toEqual({
      error: expect.stringMatching(/paper_code/),
    });
    expect(validatePaperRequestFields({ ...base, paper_name: "" })).toEqual({
      error: expect.stringMatching(/paper_name/),
    });
    expect(validatePaperRequestFields({ ...base, email: undefined })).toEqual({
      error: expect.stringMatching(/email/),
    });
    expect(validatePaperRequestFields({})).toEqual({
      error: expect.stringMatching(/paper_code/),
    });
  });

  it("rejects non-string fields", () => {
    expect(
      validatePaperRequestFields({ ...base, paper_code: 401 as unknown as string }),
    ).toEqual({ error: expect.stringMatching(/paper_code/) });
    expect(
      validatePaperRequestFields({ ...base, subject: 7 as unknown as string }),
    ).toEqual({ error: expect.stringMatching(/subject/) });
  });

  it("rejects a malformed email", () => {
    expect(validatePaperRequestFields({ ...base, email: "not-an-email" })).toEqual({
      error: expect.stringMatching(/valid email/),
    });
    expect(validatePaperRequestFields({ ...base, email: "a@b" })).toEqual({
      error: expect.stringMatching(/valid email/),
    });
  });

  it("rejects over-long fields at the documented maxima", () => {
    expect(PAPER_CODE_MAX).toBe(50);
    expect(PAPER_NAME_MAX).toBe(200);
    expect(EMAIL_MAX).toBe(254);
    expect(SUBJECT_MAX).toBe(100);
    expect(SEMESTER_MAX).toBe(50);
    expect(INSTITUTION_MAX).toBe(100);
    expect(
      validatePaperRequestFields({ ...base, paper_code: "x".repeat(51) }),
    ).toEqual({ error: expect.stringMatching(/50 characters/) });
    expect(
      validatePaperRequestFields({ ...base, paper_name: "x".repeat(201) }),
    ).toEqual({ error: expect.stringMatching(/200 characters/) });
    expect(
      validatePaperRequestFields({
        ...base,
        email: `${"x".repeat(250)}@e.com`,
      }),
    ).toEqual({ error: expect.stringMatching(/254 characters/) });
    expect(
      validatePaperRequestFields({ ...base, subject: "x".repeat(101) }),
    ).toEqual({ error: expect.stringMatching(/100 characters/) });
    expect(
      validatePaperRequestFields({ ...base, semester: "x".repeat(51) }),
    ).toEqual({ error: expect.stringMatching(/50 characters/) });
    expect(
      validatePaperRequestFields({ ...base, institution: "x".repeat(101) }),
    ).toEqual({ error: expect.stringMatching(/100 characters/) });
    // Exactly at the limit passes.
    expect(
      validatePaperRequestFields({ ...base, paper_code: "x".repeat(50) }),
    ).toEqual({ value: expect.objectContaining({ paperCode: "X".repeat(50) }) });
  });
});

// ── Cooldown ─────────────────────────────────────────────────────────────

describe("getPaperRequestCooldownRemainingMs", () => {
  it("returns 0 with no requests", async () => {
    const { db } = createFakeDb();
    await expect(getPaperRequestCooldownRemainingMs(db, "u1", NOW)).resolves.toBe(0);
  });

  it("blocks for the remainder after a fresh request", async () => {
    const { db, tables } = createFakeDb();
    addRequestRow(tables, { id: "r1", created_at: NOW - 2 * MIN });
    await expect(getPaperRequestCooldownRemainingMs(db, "u1", NOW)).resolves.toBe(
      PAPER_REQUEST_COOLDOWN_MS - 2 * MIN,
    );
  });

  it("allows requesting once 10 minutes have passed", async () => {
    const { db, tables } = createFakeDb();
    addRequestRow(tables, { id: "r1", created_at: NOW - 11 * MIN });
    await expect(getPaperRequestCooldownRemainingMs(db, "u1", NOW)).resolves.toBe(0);
  });

  it("only the user's own latest request counts", async () => {
    const { db, tables } = createFakeDb();
    addRequestRow(tables, { id: "r1", user_id: "u2", created_at: NOW - 1 * MIN });
    await expect(getPaperRequestCooldownRemainingMs(db, "u1", NOW)).resolves.toBe(0);
  });

  it("a doubts_questions row does NOT affect the paper-request cooldown", async () => {
    const handle = createFakeDb();
    // A fresh doubts question by the same user — the doubts bucket.
    handle.tables.doubtsQuestions.push({
      id: "q1",
      user_id: "u1",
      created_at: NOW - 1 * MIN,
    });
    await expect(
      getPaperRequestCooldownRemainingMs(handle.db, "u1", NOW),
    ).resolves.toBe(0);
    // The cooldown query only ever touches paper_requests.
    expect(handle.seenSql.join(" ")).toMatch(/FROM paper_requests/);
    expect(handle.seenSql.join(" ")).not.toMatch(/doubts_questions/);
  });

  it("measures from the latest paper_requests row, not an older one", async () => {
    const { db, tables } = createFakeDb();
    addRequestRow(tables, { id: "r-old", created_at: NOW - 30 * MIN });
    addRequestRow(tables, { id: "r-new", created_at: NOW - 9 * MIN });
    await expect(getPaperRequestCooldownRemainingMs(db, "u1", NOW)).resolves.toBe(
      PAPER_REQUEST_COOLDOWN_MS - 9 * MIN,
    );
  });
});

// ── Insert / list / get ──────────────────────────────────────────────────

describe("insertPaperRequest / listPaperRequests / getPaperRequest", () => {
  it("inserts with status pending and lists newest first with requesterName", async () => {
    const { db, tables } = createFakeDb();
    // Seed the old row relative to the REAL clock: insertPaperRequest
    // stamps created_at with Date.now(), and the fixed NOW constant
    // (Jan 2027) is ahead of the real clock, so a NOW-based seed would
    // sort newer than the just-inserted row.
    addRequestRow(tables, {
      id: "r-old",
      created_at: Date.now() - 60 * MIN,
      paper_code: "OLD101",
      paper_name: "Old paper",
    });
    const id = await insertPaperRequest(db, {
      userId: "u1",
      paperCode: " phydsc401t ",
      paperName: "  Mathematical Physics III ",
      subject: "Physics",
      email: "asha@example.com",
    });
    const stored = tables.requests.find((r) => r.id === id);
    expect(stored).toMatchObject({
      user_id: "u1",
      paper_code: "PHYDSC401T",
      paper_name: "Mathematical Physics III",
      subject: "Physics",
      semester: null,
      institution: null,
      email: "asha@example.com",
      status: "pending",
    });
    expect(Number(stored?.created_at)).toBeGreaterThan(0);
    expect(stored?.created_at).toBe(stored?.updated_at);

    const list = await listPaperRequests(db, { limit: 10 });
    expect(list).toHaveLength(2);
    expect(list[0].id).toBe(id);
    expect(list[0].status).toBe("pending");
    expect(list[0].requesterName).toBe("Asha");
    expect(list[0].paperCode).toBe("PHYDSC401T");
    expect(list[1].id).toBe("r-old");

    const one = await getPaperRequest(db, id);
    expect(one).toMatchObject({ id, requesterName: "Asha" });
    await expect(getPaperRequest(db, "missing")).resolves.toBeNull();
  });

  it("falls back to display name -> name -> Anonymous for the requester", async () => {
    const { db, tables } = createFakeDb();
    addRequestRow(tables, { id: "r1", user_id: "u2" });
    addRequestRow(tables, { id: "r2", user_id: "ghost" });
    const list = await listPaperRequests(db, { limit: 10 });
    const byId = Object.fromEntries(list.map((r) => [r.id, r]));
    expect(byId.r1.requesterName).toBe("Bikash Roy");
    expect(byId.r2.requesterName).toBe("Anonymous");
  });

  it("falls back to course_code for legacy guest rows without paper_code", async () => {
    const { db, tables } = createFakeDb();
    addRequestRow(tables, {
      id: "r-legacy",
      user_id: null,
      paper_code: null,
      course_code: "CHM302",
    });
    const one = await getPaperRequest(db, "r-legacy");
    expect(one?.paperCode).toBe("CHM302");
    expect(one?.userId).toBe("");
    expect(one?.requesterName).toBe("Anonymous");
  });

  it("throws on missing/invalid fields", async () => {
    const { db } = createFakeDb();
    await expect(
      insertPaperRequest(db, {
        userId: "u1",
        paperCode: " ",
        paperName: "x",
        email: "a@b.com",
      }),
    ).rejects.toThrow(/paper_code/);
    await expect(
      insertPaperRequest(db, {
        userId: "u1",
        paperCode: "PH101",
        paperName: "x",
        email: "not-an-email",
      }),
    ).rejects.toThrow(/valid email/);
    await expect(
      insertPaperRequest(db, {
        userId: " ",
        paperCode: "PH101",
        paperName: "x",
        email: "a@b.com",
      }),
    ).rejects.toThrow(/userId/);
  });

  it("clamps the list limit (default 20, max 100)", async () => {
    const handle = createFakeDb();
    for (let i = 0; i < 5; i++) {
      addRequestRow(handle.tables, { id: `r${i}`, created_at: NOW - i * MIN });
    }
    expect(await listPaperRequests(handle.db, {})).toHaveLength(5);
    expect(await listPaperRequests(handle.db, { limit: 2 })).toHaveLength(2);
    expect(await listPaperRequests(handle.db, { limit: 0 })).toHaveLength(5);
    expect(await listPaperRequests(handle.db, { limit: 500 })).toHaveLength(5);
  });
});

// ── Status workflow ──────────────────────────────────────────────────────

describe("setPaperRequestStatus", () => {
  it("moves pending -> found -> delivered and bumps updated_at", async () => {
    const { db, tables } = createFakeDb();
    addRequestRow(tables, { id: "r1", updated_at: NOW - 60 * MIN });
    expect(PAPER_REQUEST_STATUSES).toEqual(["pending", "found", "delivered"]);
    const before = Date.now();
    await setPaperRequestStatus(db, {
      id: "r1",
      userId: "mod1",
      isModerator: true,
      status: "found",
    });
    expect(tables.requests[0].status).toBe("found");
    expect(Number(tables.requests[0].updated_at)).toBeGreaterThanOrEqual(before);
    expect(Number(tables.requests[0].updated_at)).toBeLessThanOrEqual(Date.now());
    await setPaperRequestStatus(db, {
      id: "r1",
      userId: "mod1",
      isModerator: true,
      status: "delivered",
    });
    expect(tables.requests[0].status).toBe("delivered");
    await expect(getPaperRequest(db, "r1")).resolves.toMatchObject({
      status: "delivered",
    });
  });

  it("rejects an invalid status", async () => {
    const { db, tables } = createFakeDb();
    addRequestRow(tables, { id: "r1" });
    await expect(
      setPaperRequestStatus(db, {
        id: "r1",
        userId: "mod1",
        isModerator: true,
        status: "requested",
      }),
    ).rejects.toThrow(/Invalid paper request status/);
    await expect(
      setPaperRequestStatus(db, {
        id: "r1",
        userId: "mod1",
        isModerator: true,
        status: "done",
      }),
    ).rejects.toThrow(/Invalid paper request status/);
    expect(isPaperRequestStatus("pending")).toBe(true);
    expect(isPaperRequestStatus("requested")).toBe(false);
    expect(tables.requests[0].status).toBe("pending");
  });

  it("rejects non-moderators", async () => {
    const { db, tables } = createFakeDb();
    addRequestRow(tables, { id: "r1" });
    await expect(
      setPaperRequestStatus(db, {
        id: "r1",
        userId: "u1",
        isModerator: false,
        status: "found",
      }),
    ).rejects.toThrow(/Only a moderator/);
    await expect(
      setPaperRequestStatus(db, {
        id: "r1",
        userId: "va1",
        isModerator: false,
        status: "found",
      }),
    ).rejects.toThrow(/Only a moderator/);
    expect(tables.requests[0].status).toBe("pending");
  });

  it("throws for a missing id", async () => {
    const { db } = createFakeDb();
    await expect(
      setPaperRequestStatus(db, {
        id: "missing",
        userId: "mod1",
        isModerator: true,
        status: "found",
      }),
    ).rejects.toThrow(/not found/);
  });
});
