/** @jest-environment node */
import { NextRequest } from "next/server";
import { GET } from "./route";
import { getServerUser } from "@/lib/auth-cf";
import { verifyTurnstileDownloadToken } from "@/lib/turnstile";
import { getD1 } from "@/lib/d1";
import { splitIntoBullets } from "@/lib/syllabus-bullets";
import { PDFDocument } from "pdf-lib";

jest.mock("@/lib/auth-cf", () => ({ getServerUser: jest.fn() }));
jest.mock("@/lib/turnstile", () => ({ verifyTurnstileDownloadToken: jest.fn() }));
jest.mock("@/lib/d1", () => ({ getD1: jest.fn() }));
jest.mock("@/lib/papers-cache", () => ({ getAllApprovedPapers: async () => [] }));
jest.mock("@/lib/syllabus-cache", () => ({
  getAllSyllabusRows: async () => [{
    paper_code: "UNIVAC101T", paper_name: "Understanding India", type: "VAC",
    university: "Assam University", course: "FYUG", stream: "Arts", subject: "Value Added Courses",
    unit_number: 1, syllabus_content: "1.1 Culture 1.2 Values", tags: [],
  }],
}));

const run = jest.fn();
const request = (accept = "application/pdf") => new NextRequest(
  "https://examarchive.dev/api/syllabus/table?mode=pdf&paperCode=UNIVAC101T&ctoken=test",
  { headers: { accept } },
);
beforeEach(() => {
  jest.clearAllMocks();
  (getServerUser as jest.Mock).mockResolvedValue({ id: "student", role: "student" });
  (verifyTurnstileDownloadToken as jest.Mock).mockReturnValue(true);
  run.mockResolvedValue({ meta: { changes: 1 } });
  (getD1 as jest.Mock).mockResolvedValue({ prepare: () => ({ bind: () => ({ run }) }) });
});

test("distinguishes a missing session from an expired human check", async () => {
  (getServerUser as jest.Mock).mockResolvedValueOnce(null);
  expect((await GET(request())).status).toBe(401);
  (verifyTurnstileDownloadToken as jest.Mock).mockReturnValueOnce(false);
  expect((await GET(request())).status).toBe(403);
  expect(run).not.toHaveBeenCalled();
});

test("a signed-in student can export a syllabus without an Appwrite session", async () => {
  const res = await GET(request("application/vnd.examarchive.syllabus+json"));
  expect(res.status).toBe(200);
  expect(((await res.json()) as { markdown: string }).markdown).toContain("1.1 Culture");
  expect(res.headers.get("cache-control")).toContain("no-store");
  expect(run).toHaveBeenCalledTimes(2);
});

test("direct downloads produce a readable PDF", async () => {
  const res = await GET(request());
  expect(res.status).toBe(200);
  expect((await PDFDocument.load(await res.arrayBuffer())).getPageCount()).toBe(1);
});

test("a declined quota reservation returns 429 and does not increment totals", async () => {
  run.mockResolvedValueOnce({ meta: { changes: 0 } });
  expect((await GET(request("application/vnd.examarchive.syllabus+json"))).status).toBe(429);
  expect(run).toHaveBeenCalledTimes(1);
});

test("keeps syllabus list markers with the words that follow them", () => {
  expect(splitIntoBullets("2.1 Culture 2.2 Towns: a. Planning, b. Social Life 2.3 Vedic Period"))
    .toEqual(["2.1 Culture", "2.2 Towns: a. Planning, b. Social Life", "2.3 Vedic Period"]);
});
