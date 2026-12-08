/**
 * Doubts/Q&A Phase 1 (2026-12-08) — unit tests for src/lib/doubts.ts.
 *
 * Pure logic + D1 helpers run against a small in-memory fake D1 (a
 * minimal object implementing prepare/bind/first/all/run/batch over
 * plain arrays) — no real D1 is touched. The fake dispatches on the SQL
 * shape the implementation actually issues, so a query change that the
 * fake cannot handle fails loudly here instead of silently passing.
 */
jest.mock("@/lib/d1", () => ({ getPapersBucket: jest.fn() }));

import {
  DOUBTS_ALLOWED_ATTACHMENT_TYPES,
  DOUBTS_MAX_IMAGE_BYTES,
  DOUBTS_MAX_PDF_BYTES,
  DOUBTS_QUESTION_COOLDOWN_MS,
  DOUBTS_REPORT_REASONS,
  MUSE_AI_USER_ID,
  getDoubtsCooldownRemainingMs,
  getDoubtsUserDisplay,
  getDoubtsUserVote,
  insertDoubtsAnswer,
  insertDoubtsQuestion,
  insertDoubtsReport,
  isDoubtsModerator,
  listDoubtsAnswers,
  listDoubtsQuestions,
  listDoubtsReports,
  listUnansweredDoubtsQuestions,
  getDoubtsQuestion,
  reviewDoubtsReport,
  sanitizeDoubtsFileName,
  setDoubtsQuestionPinned,
  softDeleteDoubtsAnswer,
  softDeleteDoubtsQuestion,
  updateDoubtsAnswer,
  updateDoubtsQuestion,
  uploadDoubtsAttachment,
  voteDoubtsTarget,
} from "./doubts";

// ── In-memory fake D1 ────────────────────────────────────────────────────

type Row = Record<string, unknown>;

interface FakeTables {
  users: Row[];
  questions: Row[];
  answers: Row[];
  votes: Row[];
  reports: Row[];
}

const NOW = 1_800_000_000_000;
const MIN = 60_000;

function seedUsers(): Row[] {
  return [
    { id: "u1", display_name: "Asha", name: "Asha Das", avatar_url: "https://x/a.png", role: "student" },
    { id: "u2", display_name: "Bikash", name: "Bikash Roy", avatar_url: null, role: "student" },
    { id: "mod1", display_name: "Mod", name: "Mod", avatar_url: null, role: "moderator" },
    { id: "founder1", display_name: "Founder", name: "Founder", avatar_url: null, role: "founder" },
    { id: "va1", display_name: "Verifier", name: "Verifier", avatar_url: null, role: "verification_admin" },
    { id: "sa1", display_name: "SubAdmin", name: "SubAdmin", avatar_url: null, role: "subject_admin" },
  ];
}

function addQuestionRow(
  tables: FakeTables,
  over: Partial<Row> & { id: string },
): Row {
  const row: Row = {
    user_id: "u1",
    title: "Q",
    body: "Body",
    paper_code: null,
    attachments: null,
    upvotes: 0,
    downvotes: 0,
    status: "open",
    created_at: NOW,
    updated_at: NOW,
    deleted_at: null,
    ...over,
  };
  tables.questions.push(row);
  return row;
}

function addAnswerRow(
  tables: FakeTables,
  over: Partial<Row> & { id: string; question_id: string },
): Row {
  const row: Row = {
    user_id: "u2",
    body: "Answer",
    is_ai: 0,
    upvotes: 0,
    downvotes: 0,
    created_at: NOW,
    updated_at: NOW,
    deleted_at: null,
    ...over,
  };
  tables.answers.push(row);
  return row;
}

interface FakeDbHandle {
  db: D1Database;
  tables: FakeTables;
  seenSql: string[];
  batchCalls: number;
}

function createFakeDb(opts: { withBatch?: boolean } = {}): FakeDbHandle {
  const tables: FakeTables = {
    users: seedUsers(),
    questions: [],
    answers: [],
    votes: [],
    reports: [],
  };
  const seenSql: string[] = [];
  let batchCalls = 0;

  const joinAuthor = (row: Row): Row => {
    const user = tables.users.find((u) => u.id === row.user_id);
    return {
      ...row,
      author_display_name: user?.display_name ?? null,
      author_name: user?.name ?? null,
      author_avatar_url: user?.avatar_url ?? null,
      author_role: user?.role ?? null,
    };
  };
  const withAnswerCount = (row: Row): Row => ({
    ...joinAuthor(row),
    answer_count: tables.answers.filter(
      (a) => a.question_id === row.id && a.deleted_at == null,
    ).length,
  });

  function execFirst(sql: string, params: unknown[]): Row | null {
    if (sql.includes("SELECT created_at FROM doubts_questions WHERE user_id")) {
      const rows = tables.questions
        .filter((q) => q.user_id === params[0] && q.deleted_at == null)
        .sort((a, b) => Number(b.created_at) - Number(a.created_at));
      return rows[0] ? { created_at: rows[0].created_at } : null;
    }
    if (sql.includes("FROM doubts_questions q LEFT JOIN users")) {
      // getDoubtsQuestion: WHERE q.id = ?
      const row = tables.questions.find((q) => q.id === params[0]);
      if (!row) return null;
      if (sql.includes("AND q.deleted_at IS NULL") && row.deleted_at != null) {
        return null;
      }
      return withAnswerCount(row);
    }
    if (sql.includes("SELECT id FROM doubts_questions WHERE id = ? AND deleted_at IS NULL")) {
      const row = tables.questions.find(
        (q) => q.id === params[0] && q.deleted_at == null,
      );
      return row ? { id: row.id } : null;
    }
    if (sql.includes("SELECT upvotes, downvotes FROM doubts_questions")) {
      const row = tables.questions.find(
        (q) => q.id === params[0] && q.deleted_at == null,
      );
      return row ? { upvotes: row.upvotes, downvotes: row.downvotes } : null;
    }
    if (sql.includes("SELECT upvotes, downvotes FROM doubts_answers")) {
      const row = tables.answers.find(
        (a) => a.id === params[0] && a.deleted_at == null,
      );
      return row ? { upvotes: row.upvotes, downvotes: row.downvotes } : null;
    }
    if (sql.includes("SELECT vote FROM doubts_votes WHERE user_id")) {
      const row = tables.votes.find(
        (v) =>
          v.user_id === params[0] &&
          v.target_type === params[1] &&
          v.target_id === params[2],
      );
      return row ? { vote: row.vote } : null;
    }
    if (sql.includes("SELECT user_id, deleted_at FROM doubts_questions")) {
      const row = tables.questions.find((q) => q.id === params[0]);
      return row ? { user_id: row.user_id, deleted_at: row.deleted_at } : null;
    }
    if (sql.includes("SELECT user_id, deleted_at FROM doubts_answers")) {
      const row = tables.answers.find((a) => a.id === params[0]);
      return row ? { user_id: row.user_id, deleted_at: row.deleted_at } : null;
    }
    if (sql.includes("SELECT id FROM doubts_reports WHERE id")) {
      const row = tables.reports.find((r) => r.id === params[0]);
      return row ? { id: row.id } : null;
    }
    throw new Error(`fakeDb first: unhandled SQL: ${sql}`);
  }

  function execAll(sql: string, params: unknown[]): Row[] {
    if (sql.includes("FROM doubts_questions q LEFT JOIN users")) {
      let rows = tables.questions.filter((q) => q.deleted_at == null);
      if (sql.includes("ORDER BY q.is_pinned DESC, q.created_at DESC")) {
        // listDoubtsQuestions: pinned first, then newest.
        // params [before?, limit]
        const limit = Number(params[params.length - 1]);
        if (params.length === 2) {
          rows = rows.filter((q) => Number(q.created_at) < Number(params[0]));
        }
        return rows
          .sort(
            (a, b) =>
              Number(b.is_pinned ?? 0) - Number(a.is_pinned ?? 0) ||
              Number(b.created_at) - Number(a.created_at),
          )
          .slice(0, limit)
          .map(withAnswerCount);
      }
      // listUnansweredDoubtsQuestions: params [limit]
      rows = rows.filter((q) => q.status === "open");
      return rows
        .sort((a, b) => Number(a.created_at) - Number(b.created_at))
        .slice(0, Number(params[0]))
        .map(withAnswerCount);
    }
    if (sql.includes("FROM doubts_answers a LEFT JOIN users")) {
      return tables.answers
        .filter((a) => a.question_id === params[0] && a.deleted_at == null)
        .sort((a, b) => Number(a.created_at) - Number(b.created_at))
        .map(joinAuthor);
    }
    if (sql.includes("SELECT vote FROM doubts_votes WHERE target_type")) {
      return tables.votes
        .filter((v) => v.target_type === params[0] && v.target_id === params[1])
        .map((v) => ({ vote: v.vote }));
    }
    if (sql.includes("FROM doubts_reports r")) {
      let rows = [...tables.reports];
      let limit: number;
      if (sql.includes("WHERE r.status = ?")) {
        rows = rows.filter((r) => r.status === params[0]);
        limit = Number(params[1]);
      } else {
        limit = Number(params[0]);
      }
      return rows
        .sort((a, b) => Number(b.created_at) - Number(a.created_at))
        .slice(0, limit)
        .map((r) => {
          const q =
            r.target_type === "question"
              ? tables.questions.find((x) => x.id === r.target_id)
              : undefined;
          const a =
            r.target_type === "answer"
              ? tables.answers.find((x) => x.id === r.target_id)
              : undefined;
          return {
            ...r,
            target_title: q ? q.title : null,
            target_body: a ? a.body : null,
          };
        });
    }
    throw new Error(`fakeDb all: unhandled SQL: ${sql}`);
  }

  function execRun(sql: string, params: unknown[]): number {
    if (sql.startsWith("INSERT INTO doubts_questions")) {
      const [id, userId, title, body, paperCode, attachments, now] = params as [
        string, string, string, string, string | null, string | null, number,
      ];
      tables.questions.push({
        id, user_id: userId, title, body, paper_code: paperCode,
        attachments, upvotes: 0, downvotes: 0, status: "open",
        created_at: now, updated_at: now, deleted_at: null,
      });
      return 1;
    }
    if (sql.startsWith("INSERT INTO doubts_answers")) {
      const [id, questionId, userId, body, isAi, now] = params as [
        string, string, string, string, number, number,
      ];
      tables.answers.push({
        id, question_id: questionId, user_id: userId, body, is_ai: isAi,
        upvotes: 0, downvotes: 0, created_at: now, updated_at: now,
        deleted_at: null,
      });
      return 1;
    }
    if (sql.startsWith("INSERT INTO doubts_votes")) {
      const [id, userId, targetType, targetId, vote, createdAt] = params as [
        string, string, string, string, number, number,
      ];
      tables.votes.push({
        id, user_id: userId, target_type: targetType, target_id: targetId,
        vote, created_at: createdAt,
      });
      return 1;
    }
    if (sql.startsWith("INSERT INTO doubts_reports")) {
      const [id, userId, targetType, targetId, reason, createdAt] = params as [
        string, string, string, string, string, number,
      ];
      tables.reports.push({
        id, user_id: userId, target_type: targetType, target_id: targetId,
        reason, status: "open", reviewed_by: null, created_at: createdAt,
      });
      return 1;
    }
    if (sql.includes("UPDATE doubts_questions SET status = 'answered'")) {
      const [now, questionId] = params as [number, string];
      const row = tables.questions.find(
        (q) => q.id === questionId && q.status === "open",
      );
      if (!row) return 0;
      row.status = "answered";
      row.updated_at = now;
      return 1;
    }
    if (sql.includes("UPDATE doubts_votes SET vote")) {
      const [vote, userId, targetType, targetId] = params as [
        number, string, string, string,
      ];
      const row = tables.votes.find(
        (v) =>
          v.user_id === userId &&
          v.target_type === targetType &&
          v.target_id === targetId,
      );
      if (!row) return 0;
      row.vote = vote;
      return 1;
    }
    if (sql.startsWith("DELETE FROM doubts_votes")) {
      const [userId, targetType, targetId] = params as [string, string, string];
      const before = tables.votes.length;
      tables.votes = tables.votes.filter(
        (v) =>
          !(
            v.user_id === userId &&
            v.target_type === targetType &&
            v.target_id === targetId
          ),
      );
      return before - tables.votes.length;
    }
    // Generic single-row UPDATE ... SET <fields> WHERE id = ?
    const generic = sql.match(/^UPDATE (doubts_\w+) SET (.+?) WHERE id = \?$/);
    if (generic) {
      const [, table, setClause] = generic;
      const fields = [...setClause.matchAll(/(\w+) = \?/g)].map((m) => m[1]);
      const id = params[params.length - 1] as string;
      const store =
        table === "doubts_questions"
          ? tables.questions
          : table === "doubts_answers"
            ? tables.answers
            : tables.reports;
      const row = store.find((r) => r.id === id);
      if (!row) return 0;
      fields.forEach((field, i) => {
        row[field] = params[i];
      });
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
    batch: async (stmts: Array<{ run: () => Promise<unknown> }>) => {
      batchCalls += 1;
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  } as unknown as D1Database;
  if (opts.withBatch === false) {
    delete (db as unknown as Record<string, unknown>).batch;
  }

  return {
    db,
    tables,
    seenSql,
    get batchCalls() {
      return batchCalls;
    },
  };
}

// ── Moderator role ───────────────────────────────────────────────────────

describe("isDoubtsModerator", () => {
  it("counts founder and moderator", () => {
    expect(isDoubtsModerator({ role: "founder" })).toBe(true);
    expect(isDoubtsModerator({ role: "moderator" })).toBe(true);
  });

  it("does NOT count verification_admin (MD-verification only, level 3)", () => {
    expect(isDoubtsModerator({ role: "verification_admin" })).toBe(false);
  });

  it("does NOT count subject_admin (level 4, below the moderator gate)", () => {
    expect(isDoubtsModerator({ role: "subject_admin" })).toBe(false);
  });

  it("does NOT count student / null / guest, and there is no 'admin' role", () => {
    expect(isDoubtsModerator({ role: "student" })).toBe(false);
    expect(isDoubtsModerator({ role: "admin" })).toBe(false);
    expect(isDoubtsModerator(null)).toBe(false);
    expect(isDoubtsModerator(undefined)).toBe(false);
  });
});

describe("getDoubtsUserDisplay", () => {
  it("renders the Muse-AI sentinel as 'Muse AI' with no avatar", () => {
    expect(getDoubtsUserDisplay({ id: MUSE_AI_USER_ID, isAi: true })).toEqual({
      name: "Muse AI",
      avatarUrl: null,
      isModerator: false,
      isAi: true,
    });
    expect(getDoubtsUserDisplay({ id: MUSE_AI_USER_ID })).toEqual({
      name: "Muse AI",
      avatarUrl: null,
      isModerator: false,
      isAi: true,
    });
  });

  it("renders a normal user with display name, avatar and moderator flag", () => {
    expect(
      getDoubtsUserDisplay({
        id: "mod1",
        display_name: "Mod",
        avatar_url: null,
        role: "moderator",
      }),
    ).toEqual({
      name: "Mod",
      avatarUrl: null,
      isModerator: true,
      isAi: false,
    });
  });

  it("renders a missing user as Anonymous", () => {
    expect(getDoubtsUserDisplay(null)).toEqual({
      name: "Anonymous",
      avatarUrl: null,
      isModerator: false,
      isAi: false,
    });
  });
});

// ── Cooldown ─────────────────────────────────────────────────────────────

describe("getDoubtsCooldownRemainingMs", () => {
  it("returns 0 with no questions", async () => {
    const { db } = createFakeDb();
    await expect(getDoubtsCooldownRemainingMs(db, "u1", NOW)).resolves.toBe(0);
  });

  it("blocks for the remainder after a fresh post", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1", created_at: NOW - 2 * MIN });
    await expect(getDoubtsCooldownRemainingMs(db, "u1", NOW)).resolves.toBe(
      DOUBTS_QUESTION_COOLDOWN_MS - 2 * MIN,
    );
  });

  it("allows posting once 10 minutes have passed", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1", created_at: NOW - 11 * MIN });
    await expect(getDoubtsCooldownRemainingMs(db, "u1", NOW)).resolves.toBe(0);
  });

  it("a soft-deleted post does not hold the cooldown", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, {
      id: "q1",
      created_at: NOW - 1 * MIN,
      deleted_at: NOW - 1 * MIN,
    });
    await expect(getDoubtsCooldownRemainingMs(db, "u1", NOW)).resolves.toBe(0);
  });

  it("only the user's own latest post counts", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1", user_id: "u2", created_at: NOW - 1 * MIN });
    await expect(getDoubtsCooldownRemainingMs(db, "u1", NOW)).resolves.toBe(0);
  });
});

// ── Questions: insert / list / get ───────────────────────────────────────

describe("insertDoubtsQuestion / listDoubtsQuestions / getDoubtsQuestion", () => {
  it("inserts with status open, votes 0, and lists newest first with author + answerCount", async () => {
    const { db, tables } = createFakeDb();
    // Seed the old row relative to the REAL clock: insertDoubtsQuestion
    // stamps created_at with Date.now(), and the fixed NOW constant
    // (Jan 2027) is ahead of the real clock, so a NOW-based seed would
    // sort newer than the just-inserted row.
    addQuestionRow(tables, { id: "q-old", created_at: Date.now() - 60 * MIN, title: "Old" });
    const id = await insertDoubtsQuestion(db, {
      userId: "u1",
      title: "  New question? ",
      body: "Help please",
      paperCode: "PHYDSC401T",
    });
    const list = await listDoubtsQuestions(db, { limit: 10 });
    expect(list).toHaveLength(2);
    expect(list[0].id).toBe(id);
    expect(list[0].status).toBe("open");
    expect(list[0].upvotes).toBe(0);
    expect(list[0].downvotes).toBe(0);
    expect(list[0].title).toBe("New question?");
    expect(list[0].paperCode).toBe("PHYDSC401T");
    expect(list[0].authorName).toBe("Asha");
    expect(list[0].authorAvatarUrl).toBe("https://x/a.png");
    expect(list[0].isModerator).toBe(false);
    expect(list[0].answerCount).toBe(0);
    expect(list[1].id).toBe("q-old");
  });

  it("rejects a blank title or body", async () => {
    const { db } = createFakeDb();
    await expect(
      insertDoubtsQuestion(db, { userId: "u1", title: " ", body: "x" }),
    ).rejects.toThrow(/title and body/);
  });

  it("excludes soft-deleted questions from lists and get (unless includeDeleted)", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1", deleted_at: NOW });
    addQuestionRow(tables, { id: "q2" });
    expect(await listDoubtsQuestions(db, {})).toHaveLength(1);
    await expect(getDoubtsQuestion(db, "q1")).resolves.toBeNull();
    const deleted = await getDoubtsQuestion(db, "q1", { includeDeleted: true });
    expect(deleted?.id).toBe("q1");
    expect(deleted?.deletedAt).toBe(NOW);
    await expect(getDoubtsQuestion(db, "missing")).resolves.toBeNull();
  });

  it("paginates with the before cursor", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1", created_at: NOW });
    addQuestionRow(tables, { id: "q2", created_at: NOW - 5 * MIN });
    addQuestionRow(tables, { id: "q3", created_at: NOW - 10 * MIN });
    const page1 = await listDoubtsQuestions(db, { limit: 2 });
    expect(page1.map((q) => q.id)).toEqual(["q1", "q2"]);
    const page2 = await listDoubtsQuestions(db, {
      limit: 2,
      before: page1[1].createdAt,
    });
    expect(page2.map((q) => q.id)).toEqual(["q3"]);
  });
});

// ── Pinning ──────────────────────────────────────────────────────────────

describe("setDoubtsQuestionPinned / pinned list ordering", () => {
  it("lets the owner pin and unpin, and getDoubtsQuestion reports isPinned", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1", updated_at: NOW - 60 * MIN });
    const before = Date.now();
    await setDoubtsQuestionPinned(db, { id: "q1", userId: "u1", pinned: true });
    expect(tables.questions[0].is_pinned).toBe(1);
    // updated_at is stamped with the real clock (Date.now()), not the
    // fixed NOW constant used for seeded rows.
    expect(Number(tables.questions[0].updated_at)).toBeGreaterThanOrEqual(before);
    expect(Number(tables.questions[0].updated_at)).toBeLessThanOrEqual(Date.now());
    await expect(getDoubtsQuestion(db, "q1")).resolves.toMatchObject({
      isPinned: true,
    });
    await setDoubtsQuestionPinned(db, { id: "q1", userId: "u1", pinned: false });
    expect(tables.questions[0].is_pinned).toBe(0);
    await expect(getDoubtsQuestion(db, "q1")).resolves.toMatchObject({
      isPinned: false,
    });
  });

  it("rejects pinning by a non-owner, and by a moderator pinning someone else's question", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1" });
    await expect(
      setDoubtsQuestionPinned(db, { id: "q1", userId: "u2", pinned: true }),
    ).rejects.toThrow(/Only the question author/);
    // Moderators get NO exception: pinning is author-only per spec,
    // unlike soft-delete.
    await expect(
      setDoubtsQuestionPinned(db, { id: "q1", userId: "mod1", pinned: true }),
    ).rejects.toThrow(/Only the question author/);
    await expect(
      setDoubtsQuestionPinned(db, { id: "q1", userId: "founder1", pinned: true }),
    ).rejects.toThrow(/Only the question author/);
    expect(tables.questions[0].is_pinned).toBeUndefined();
  });

  it("throws for a missing or soft-deleted question", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1", deleted_at: NOW });
    await expect(
      setDoubtsQuestionPinned(db, { id: "missing", userId: "u1", pinned: true }),
    ).rejects.toThrow(/not found/);
    await expect(
      setDoubtsQuestionPinned(db, { id: "q1", userId: "u1", pinned: true }),
    ).rejects.toThrow(/deleted/);
  });

  it("lists pinned first, then newest, and issues the pinned-first ORDER BY", async () => {
    const handle = createFakeDb();
    addQuestionRow(handle.tables, { id: "q-new", created_at: NOW });
    addQuestionRow(handle.tables, { id: "q-mid", created_at: NOW - 5 * MIN });
    addQuestionRow(handle.tables, {
      id: "q-old-pinned",
      created_at: NOW - 60 * MIN,
      is_pinned: 1,
    });
    addQuestionRow(handle.tables, {
      id: "q-newer-pinned",
      created_at: NOW - 1 * MIN,
      is_pinned: 1,
    });
    const list = await listDoubtsQuestions(handle.db, { limit: 10 });
    expect(list.map((q) => q.id)).toEqual([
      "q-newer-pinned",
      "q-old-pinned",
      "q-new",
      "q-mid",
    ]);
    expect(list[0].isPinned).toBe(true);
    expect(list[1].isPinned).toBe(true);
    expect(list[2].isPinned).toBe(false);
    expect(handle.seenSql.join(" ")).toMatch(
      /ORDER BY q\.is_pinned DESC, q\.created_at DESC/,
    );
  });

  it("unpinning restores plain newest-first order", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q-new", created_at: NOW });
    addQuestionRow(tables, { id: "q-mid", created_at: NOW - 5 * MIN });
    addQuestionRow(tables, { id: "q-old", created_at: NOW - 60 * MIN });
    await setDoubtsQuestionPinned(db, { id: "q-old", userId: "u1", pinned: true });
    expect(
      (await listDoubtsQuestions(db, { limit: 10 })).map((q) => q.id),
    ).toEqual(["q-old", "q-new", "q-mid"]);
    await setDoubtsQuestionPinned(db, { id: "q-old", userId: "u1", pinned: false });
    expect(
      (await listDoubtsQuestions(db, { limit: 10 })).map((q) => q.id),
    ).toEqual(["q-new", "q-mid", "q-old"]);
  });

  it("defaults isPinned to false for rows without the column value", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1" });
    await expect(getDoubtsQuestion(db, "q1")).resolves.toMatchObject({
      isPinned: false,
    });
    expect((await listDoubtsQuestions(db, {}))[0].isPinned).toBe(false);
  });
});

// ── Answers ──────────────────────────────────────────────────────────────

describe("insertDoubtsAnswer / listDoubtsAnswers", () => {
  it("inserts the answer and flips an open question to answered (via db.batch)", async () => {
    const handle = createFakeDb();
    addQuestionRow(handle.tables, { id: "q1", status: "open" });
    const answerId = await insertDoubtsAnswer(handle.db, {
      questionId: "q1",
      userId: "u2",
      body: "Here is the answer.",
    });
    expect(handle.batchCalls).toBe(1);
    expect(handle.tables.questions[0].status).toBe("answered");
    const answers = await listDoubtsAnswers(handle.db, "q1");
    expect(answers).toHaveLength(1);
    expect(answers[0].id).toBe(answerId);
    expect(answers[0].isAi).toBe(false);
    expect(answers[0].authorName).toBe("Bikash");
  });

  it("falls back to sequential runs when db.batch is unavailable", async () => {
    const { db, tables } = createFakeDb({ withBatch: false });
    addQuestionRow(tables, { id: "q1", status: "open" });
    await insertDoubtsAnswer(db, {
      questionId: "q1",
      userId: "u2",
      body: "Answer without batch.",
    });
    expect(tables.questions[0].status).toBe("answered");
    expect(tables.answers).toHaveLength(1);
  });

  it("renders is_ai answers as 'Muse AI' with no users-row lookup", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1" });
    await insertDoubtsAnswer(db, {
      questionId: "q1",
      body: "AI answer.",
      isAi: true,
    });
    const answers = await listDoubtsAnswers(db, "q1");
    expect(answers[0].userId).toBe(MUSE_AI_USER_ID);
    expect(answers[0].isAi).toBe(true);
    expect(answers[0].authorName).toBe("Muse AI");
    expect(answers[0].authorAvatarUrl).toBeNull();
  });

  it("lists oldest first and excludes soft-deleted answers", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1" });
    addAnswerRow(tables, { id: "a1", question_id: "q1", created_at: NOW - 5 * MIN });
    addAnswerRow(tables, { id: "a2", question_id: "q1", created_at: NOW, deleted_at: NOW });
    addAnswerRow(tables, { id: "a3", question_id: "q1", created_at: NOW - 1 * MIN });
    const answers = await listDoubtsAnswers(db, "q1");
    expect(answers.map((a) => a.id)).toEqual(["a1", "a3"]);
  });

  it("throws for a missing or deleted parent question", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1", deleted_at: NOW });
    await expect(
      insertDoubtsAnswer(db, { questionId: "missing", userId: "u2", body: "x" }),
    ).rejects.toThrow(/not found/);
    await expect(
      insertDoubtsAnswer(db, { questionId: "q1", userId: "u2", body: "x" }),
    ).rejects.toThrow(/not found/);
  });
});

// ── Unanswered (Muse-AI loop query) ──────────────────────────────────────

describe("listUnansweredDoubtsQuestions", () => {
  it("returns only open, non-deleted questions, oldest first", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q-new", created_at: NOW, status: "open" });
    addQuestionRow(tables, { id: "q-old", created_at: NOW - 60 * MIN, status: "open" });
    addQuestionRow(tables, { id: "q-answered", created_at: NOW - 120 * MIN, status: "answered" });
    addQuestionRow(tables, { id: "q-deleted", created_at: NOW - 180 * MIN, status: "open", deleted_at: NOW });
    const rows = await listUnansweredDoubtsQuestions(db, { limit: 10 });
    expect(rows.map((q) => q.id)).toEqual(["q-old", "q-new"]);
  });

  it("issues the exact loop query shape", async () => {
    const handle = createFakeDb();
    await listUnansweredDoubtsQuestions(handle.db, { limit: 5 });
    const sql = handle.seenSql.join(" ");
    expect(sql).toMatch(/WHERE q\.status = 'open' AND q\.deleted_at IS NULL/);
    expect(sql).toMatch(/ORDER BY q\.created_at ASC/);
  });
});

// ── Votes ────────────────────────────────────────────────────────────────

describe("voteDoubtsTarget", () => {
  async function seeded() {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1" });
    return { db, tables };
  }

  it("inserts, toggles off on repeat, and flips on the opposite vote", async () => {
    const { db, tables } = await seeded();
    await expect(
      voteDoubtsTarget(db, { userId: "u1", targetType: "question", targetId: "q1", vote: 1 }),
    ).resolves.toEqual({ upvotes: 1, downvotes: 0, userVote: 1 });
    expect(tables.questions[0].upvotes).toBe(1);
    // Same vote again removes it.
    await expect(
      voteDoubtsTarget(db, { userId: "u1", targetType: "question", targetId: "q1", vote: 1 }),
    ).resolves.toEqual({ upvotes: 0, downvotes: 0, userVote: null });
    // Downvote, then flip to upvote.
    await expect(
      voteDoubtsTarget(db, { userId: "u1", targetType: "question", targetId: "q1", vote: -1 }),
    ).resolves.toEqual({ upvotes: 0, downvotes: 1, userVote: -1 });
    await expect(
      voteDoubtsTarget(db, { userId: "u1", targetType: "question", targetId: "q1", vote: 1 }),
    ).resolves.toEqual({ upvotes: 1, downvotes: 0, userVote: 1 });
  });

  it("recounts across users", async () => {
    const { db, tables } = await seeded();
    await voteDoubtsTarget(db, { userId: "u1", targetType: "question", targetId: "q1", vote: 1 });
    await voteDoubtsTarget(db, { userId: "u2", targetType: "question", targetId: "q1", vote: 1 });
    await voteDoubtsTarget(db, { userId: "mod1", targetType: "question", targetId: "q1", vote: -1 });
    expect(tables.questions[0].upvotes).toBe(2);
    expect(tables.questions[0].downvotes).toBe(1);
  });

  it("votes on answers too, and getDoubtsUserVote tracks the current vote", async () => {
    const { db, tables } = await seeded();
    addAnswerRow(tables, { id: "a1", question_id: "q1" });
    await expect(getDoubtsUserVote(db, "u1", "answer", "a1")).resolves.toBeNull();
    await voteDoubtsTarget(db, { userId: "u1", targetType: "answer", targetId: "a1", vote: -1 });
    await expect(getDoubtsUserVote(db, "u1", "answer", "a1")).resolves.toBe(-1);
    await voteDoubtsTarget(db, { userId: "u1", targetType: "answer", targetId: "a1", vote: -1 });
    await expect(getDoubtsUserVote(db, "u1", "answer", "a1")).resolves.toBeNull();
    expect(tables.answers[0].downvotes).toBe(0);
  });

  it("throws on invalid vote, invalid targetType, and missing/deleted targets", async () => {
    const { db, tables } = await seeded();
    await expect(
      voteDoubtsTarget(db, { userId: "u1", targetType: "question", targetId: "q1", vote: 0 as unknown as 1 }),
    ).rejects.toThrow(/Invalid doubts vote/);
    await expect(
      voteDoubtsTarget(db, { userId: "u1", targetType: "comment" as unknown as "question", targetId: "q1", vote: 1 }),
    ).rejects.toThrow(/Invalid doubts vote target_type/);
    await expect(
      voteDoubtsTarget(db, { userId: "u1", targetType: "question", targetId: "nope", vote: 1 }),
    ).rejects.toThrow(/not found or deleted/);
    tables.questions[0].deleted_at = NOW;
    await expect(
      voteDoubtsTarget(db, { userId: "u1", targetType: "question", targetId: "q1", vote: 1 }),
    ).rejects.toThrow(/not found or deleted/);
  });
});

// ── Edits + soft deletes ─────────────────────────────────────────────────

describe("updateDoubtsQuestion / updateDoubtsAnswer", () => {
  it("lets the owner edit and bumps updated_at", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1", updated_at: NOW - 60 * MIN });
    const before = Date.now();
    await updateDoubtsQuestion(db, { id: "q1", userId: "u1", title: "Edited" });
    expect(tables.questions[0].title).toBe("Edited");
    // updated_at is stamped with the real clock (Date.now()), not the
    // fixed NOW constant used for seeded rows.
    expect(Number(tables.questions[0].updated_at)).toBeGreaterThanOrEqual(before);
    expect(Number(tables.questions[0].updated_at)).toBeLessThanOrEqual(Date.now());
  });

  it("rejects edits by non-owners and on deleted rows", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1" });
    addQuestionRow(tables, { id: "q2", deleted_at: NOW });
    addAnswerRow(tables, { id: "a1", question_id: "q1", user_id: "u2" });
    await expect(
      updateDoubtsQuestion(db, { id: "q1", userId: "u2", title: "Hijack" }),
    ).rejects.toThrow(/Only the question author/);
    await expect(
      updateDoubtsQuestion(db, { id: "q2", userId: "u1", title: "x" }),
    ).rejects.toThrow(/deleted/);
    await expect(
      updateDoubtsAnswer(db, { id: "a1", userId: "u1", body: "Hijack" }),
    ).rejects.toThrow(/Only the answer author/);
    await expect(
      updateDoubtsQuestion(db, { id: "missing", userId: "u1", title: "x" }),
    ).rejects.toThrow(/not found/);
  });
});

describe("softDeleteDoubtsQuestion / softDeleteDoubtsAnswer", () => {
  it("owner delete hides the question from lists but keeps its answers", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1" });
    addAnswerRow(tables, { id: "a1", question_id: "q1" });
    await softDeleteDoubtsQuestion(db, { id: "q1", userId: "u1", isModerator: false });
    expect(tables.questions[0].deleted_at).not.toBeNull();
    expect(await listDoubtsQuestions(db, {})).toHaveLength(0);
    // Answers stay readable (the question renders as "[deleted]").
    expect(await listDoubtsAnswers(db, "q1")).toHaveLength(1);
  });

  it("a moderator may delete another user's content; a stranger may not", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1" });
    addAnswerRow(tables, { id: "a1", question_id: "q1", user_id: "u2" });
    await expect(
      softDeleteDoubtsQuestion(db, { id: "q1", userId: "u2", isModerator: false }),
    ).rejects.toThrow(/author or a moderator/);
    await softDeleteDoubtsAnswer(db, { id: "a1", userId: "mod1", isModerator: true });
    expect(tables.answers[0].deleted_at).not.toBeNull();
    expect(await listDoubtsAnswers(db, "q1")).toHaveLength(0);
  });
});

// ── Reports ──────────────────────────────────────────────────────────────

describe("insertDoubtsReport / listDoubtsReports / reviewDoubtsReport", () => {
  it("validates the reason against DOUBTS_REPORT_REASONS", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1" });
    await expect(
      insertDoubtsReport(db, { userId: "u2", targetType: "question", targetId: "q1", reason: "rude" }),
    ).rejects.toThrow(/Invalid doubts report reason/);
    expect(DOUBTS_REPORT_REASONS).toEqual(["spam", "not useful", "wrong", "offensive"]);
    await expect(
      insertDoubtsReport(db, { userId: "u2", targetType: "question", targetId: "missing", reason: "spam" }),
    ).rejects.toThrow(/not found or deleted/);
  });

  it("lists newest first with target title / answer excerpt for triage", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1", title: "Why is the sky blue?", created_at: NOW - 5 * MIN });
    addAnswerRow(tables, { id: "a1", question_id: "q1", body: "Because of Rayleigh scattering of sunlight by air molecules.", created_at: NOW });
    const r1 = await insertDoubtsReport(db, { userId: "u2", targetType: "question", targetId: "q1", reason: "spam" });
    tables.reports[0].created_at = NOW - 5 * MIN;
    const r2 = await insertDoubtsReport(db, { userId: "u2", targetType: "answer", targetId: "a1", reason: "wrong" });
    tables.reports[1].created_at = NOW;
    const all = await listDoubtsReports(db, {});
    expect(all.map((r) => r.id)).toEqual([r2, r1]);
    expect(all[0].targetTitle).toBeNull();
    expect(all[0].targetExcerpt).toContain("Rayleigh scattering");
    expect(all[1].targetTitle).toBe("Why is the sky blue?");
    expect(all[1].targetExcerpt).toBeNull();
    expect(await listDoubtsReports(db, { status: "open" })).toHaveLength(2);
    await reviewDoubtsReport(db, { id: r2, reviewerId: "mod1", status: "dismissed" });
    expect(tables.reports[1].status).toBe("dismissed");
    expect(tables.reports[1].reviewed_by).toBe("mod1");
    expect(await listDoubtsReports(db, { status: "open" })).toHaveLength(1);
  });

  it("rejects invalid review statuses and missing reports", async () => {
    const { db, tables } = createFakeDb();
    addQuestionRow(tables, { id: "q1" });
    const id = await insertDoubtsReport(db, { userId: "u2", targetType: "question", targetId: "q1", reason: "spam" });
    await expect(
      reviewDoubtsReport(db, { id, reviewerId: "mod1", status: "ignored" as unknown as "reviewed" }),
    ).rejects.toThrow(/Invalid doubts report status/);
    await expect(
      reviewDoubtsReport(db, { id: "missing", reviewerId: "mod1", status: "reviewed" }),
    ).rejects.toThrow(/Report not found/);
    expect(tables.reports[0].status).toBe("open");
  });
});

// ── Attachments (R2) ─────────────────────────────────────────────────────

describe("uploadDoubtsAttachment / sanitizeDoubtsFileName", () => {
  function fakeBucket() {
    return { put: jest.fn(async () => undefined) } as unknown as R2Bucket;
  }

  it("accepts images (5 MB) and PDFs (10 MB) at the doubt/<questionId>/ key", async () => {
    const bucket = fakeBucket();
    const rec = await uploadDoubtsAttachment(bucket, {
      questionId: "q1",
      fileName: "diagram.png",
      contentType: "image/png",
      bytes: new Uint8Array(1024),
    });
    expect(rec.key).toMatch(/^doubts\/q1\/[0-9a-f-]{36}-diagram\.png$/);
    expect(rec).toEqual({ key: rec.key, name: "diagram.png", type: "image/png", size: 1024 });
    expect(bucket.put).toHaveBeenCalledWith(
      rec.key,
      expect.any(Uint8Array),
      { httpMetadata: { contentType: "image/png" } },
    );
    const pdf = await uploadDoubtsAttachment(bucket, {
      questionId: "q1",
      fileName: "notes.pdf",
      contentType: "application/pdf",
      bytes: new Uint8Array(DOUBTS_MAX_PDF_BYTES),
    });
    expect(pdf.size).toBe(DOUBTS_MAX_PDF_BYTES);
  });

  it("rejects oversize images and PDFs, and non-image/non-PDF types", async () => {
    const bucket = fakeBucket();
    await expect(
      uploadDoubtsAttachment(bucket, {
        questionId: "q1",
        fileName: "big.png",
        contentType: "image/png",
        bytes: new Uint8Array(DOUBTS_MAX_IMAGE_BYTES + 1),
      }),
    ).rejects.toThrow(/too large/);
    await expect(
      uploadDoubtsAttachment(bucket, {
        questionId: "q1",
        fileName: "big.pdf",
        contentType: "application/pdf",
        bytes: new Uint8Array(DOUBTS_MAX_PDF_BYTES + 1),
      }),
    ).rejects.toThrow(/too large/);
    await expect(
      uploadDoubtsAttachment(bucket, {
        questionId: "q1",
        fileName: "notes.txt",
        contentType: "text/plain",
        bytes: new Uint8Array(10),
      }),
    ).rejects.toThrow(/Unsupported doubts attachment type/);
    expect(bucket.put).not.toHaveBeenCalled();
  });

  it("sanitises filenames: strips paths and unsafe characters", () => {
    expect(sanitizeDoubtsFileName("../../etc/passwd.png")).toBe("passwd.png");
    expect(sanitizeDoubtsFileName("C:\\Users\\x\\my file (1).png")).toBe("my_file_1_.png");
    expect(sanitizeDoubtsFileName("...hidden")).toBe("hidden");
    expect(sanitizeDoubtsFileName("")).toBe("file");
    expect(DOUBTS_ALLOWED_ATTACHMENT_TYPES).toContain("image/*");
    expect(DOUBTS_ALLOWED_ATTACHMENT_TYPES).toContain("application/pdf");
  });
});
