/** @jest-environment node */
import { NextRequest } from "next/server";
import { PATCH } from "./route";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";

jest.mock("@/lib/auth-cf", () => ({ getServerUser: jest.fn() }));
jest.mock("@/lib/d1", () => ({ getD1: jest.fn() }));
const base = {
  userId: "other", role: "contributor", expectedRole: "student", reason: "Approved",
  secondary_role: null, tertiary_role: null, expectedSecondary: null, expectedTertiary: null,
};
function request(overrides = {}, origin = "https://examarchive.dev") {
  return new NextRequest("https://examarchive.dev/api/admin/users", {
    method: "PATCH", headers: { origin }, body: JSON.stringify({ ...base, ...overrides }),
  });
}
const batch = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  (getServerUser as jest.Mock).mockResolvedValue({ id:"self", role:"founder" });
  (getD1 as jest.Mock).mockResolvedValue({ prepare: (sql: string) => ({ bind: (...values: unknown[]) => ({sql,values}) }), batch });
});

test("moderators and cross-origin requests cannot change accounts", async () => {
  (getServerUser as jest.Mock).mockResolvedValueOnce({ id:"mod", role:"moderator" });
  expect((await PATCH(request())).status).toBe(403);
  expect((await PATCH(request({}, "https://example.org"))).status).toBe(403);
  expect(batch).not.toHaveBeenCalled();
});

test.each([{userId:"self"}, {role:"founder"}, {expectedRole:"founder"}, {reason:" "},
  {role:"specialist"}, {secondary_role:"invalid"}, {secondary_role:"mentor",tertiary_role:"mentor"}])(
  "rejects invalid or protected edits %j", async change => {
    expect((await PATCH(request(change))).status).toBe(400);
    expect(batch).not.toHaveBeenCalled();
  });

test("checks the affected row and returns the persisted role", async () => {
  batch.mockResolvedValueOnce([{}, {meta:{changes:0}}, {}])
    .mockResolvedValueOnce([{}, {meta:{changes:1}}, {results:[{role:"contributor"}]}]);
  expect((await PATCH(request())).status).toBe(409);
  expect(await (await PATCH(request())).json()).toEqual({user:{role:"contributor"}});
  expect(batch.mock.calls[1][0][0].sql).toContain("INSERT INTO activity_logs");
});
