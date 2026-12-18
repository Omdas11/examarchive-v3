import { strict as assert } from "node:assert";
import { ALL_GUIDES, guideForDepartment } from "@/lib/guides";
import { SYLLABUS_DEPARTMENTS } from "@/lib/syllabus-departments";
import sitemap from "@/app/sitemap";

jest.mock("@/lib/papers-cache", () => ({
  getAllApprovedPapers: async () => [
    { id: "dated", created_at: "2025-04-11T00:00:00Z" },
    { id: "undated", created_at: "" },
  ],
}));
jest.mock("@/lib/syllabus-cache", () => ({ getAllSyllabusRows: async () => [] }));

test("every syllabus department has a guide, with distinct public URLs", () => {
  assert.equal(new Set(ALL_GUIDES.map(g => g.slug)).size, ALL_GUIDES.length);
  for (const { name } of Object.values(SYLLABUS_DEPARTMENTS)) {
    const guide = guideForDepartment(name);
    assert.ok(guide, name);
    assert.match(guide.slug, /^[a-z0-9-]+$/);
    assert.ok(guide.sections.length >= 2);
  }
  assert.equal(guideForDepartment("Unknown"), undefined);
});

test("sitemap includes all guides once and avoids fabricated dates", async () => {
  const entries = await sitemap();
  const urls = entries.map(entry => entry.url);
  for (const guide of ALL_GUIDES) {
    assert.equal(urls.filter(url => url.endsWith(`/guides/${guide.slug}`)).length, 1);
  }
  assert.ok(urls.includes("https://examarchive.dev/copyright"));
  assert.equal(entries.find(e => e.url.endsWith("/undated"))?.lastModified, undefined);
  assert.deepEqual(entries.find(e => e.url.endsWith("/dated"))?.lastModified, new Date("2025-04-11T00:00:00Z"));
});
