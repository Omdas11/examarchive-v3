import { strict as assert } from "node:assert";
import { getPaperStudyData } from "@/lib/related-questions";

jest.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
jest.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: {} }) }));
jest.mock("@/lib/d1", () => ({
  getRelatedPapersD1: async () => [
    { id: "old", approved: true, course_code: "CHMDSC102T", year: 2024 },
    { id: "other", approved: true, course_code: "CHMIDC101T", year: 2023 },
    { id: "same", approved: true, course_code: "CHMDSC102T", year: 2025 },
    { id: "hidden", approved: false, course_code: "CHMDSC102T", year: 2022 },
  ],
}));
jest.mock("@/lib/reconstructed-papers", () => ({
  ...jest.requireActual("@/lib/reconstructed-papers"),
  getReconstructedPaperForPaper: async (code: string, year: number) => ({
    paper_code: code,
    year,
    md_content: [
      "## Section A", "### UNIT—I", "1. State the ideal gas equation. [2]",
      ...(year === 2024
        ? ["2. State the ideal gas equation. [2]", "3. Explain the origin of pressure. [5]",
           "4. Calculate the value of $\\frac{1}{2}$ in the formula. [2]"]
        : ["2. What is the role of temperature? [5]"]),
    ].join("\n"),
  }),
}));

test("only other approved years of this course contribute to comparisons and practice", async () => {
  const data = await getPaperStudyData("today", "CHMDSC102T", 2025, "", "");
  assert.equal(data.stats?.totalQuestions, 2);
  assert.deepEqual(data.stats?.marks, [{ marks: "2", count: 1 }, { marks: "5", count: 1 }]);
  assert.deepEqual(data.comparisons, [{ id: "old", year: 2024, matches: 1 }]);
  assert.deepEqual(data.related.map(q => q.text), ["Explain the origin of pressure."]);
  assert.equal(data.related[0].sourcePaperId, "old");
});

test("no cross-course fallback when there are no other editions", async () => {
  const data = await getPaperStudyData("alone", "PHYDSC401T", 2025, "", "");
  assert.deepEqual(data.related, []);
  assert.deepEqual(data.comparisons, []);
});
