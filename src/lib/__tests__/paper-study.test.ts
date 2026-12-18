import { strict as assert } from "node:assert";
import { matchesEdition, practiceTiming, readingList, sourceLink } from "@/lib/paper-study";
import { findByPaperCode } from "@/data/syllabus-registry";

test("edition matching rejects a different subject, year or course suffix", () => {
  const row = { paper_code: "CHMDSC-102T-2025", year: 2025, original_pdf_url: null };
  assert.ok(matchesEdition(row, "chmdsc102t", 2025));
  assert.ok(!matchesEdition(row, "CHMIDC101T", 2025));
  assert.ok(!matchesEdition(row, "CHMDSC102", 2025));
  assert.ok(!matchesEdition(row, "CHMDSC102T", 2024));
});

test("split editions must point to the same file", () => {
  const row = { paper_code: "VAC101T-2023-A", year: 2023, original_pdf_url: "/files/arts" };
  assert.ok(matchesEdition(row, "VAC101T", 2023, "arts"));
  assert.ok(!matchesEdition(row, "VAC101T", 2023, "science"));
  assert.ok(!matchesEdition(row, "VAC101T", 2023));
});

test("reading lists remove scheme text and duplicate citations without changing the registry", () => {
  const title = "Gupta, S.C. & Gupta, I. Business Statistics";
  const input = [". " + title, title, "STA: To answer 2 questions", "Scheme of Examination: 70 marks", "________________"];
  const before = [...input];
  assert.deepEqual(readingList(input), [title]);
  assert.deepEqual(input, before);
  assert.deepEqual(readingList(["অসমীয়া ভাষাৰ ইতিহাস : ৰমেশ পাঠক"]), ["অসমীয়া ভাষাৰ ইতিহাস : ৰমেশ পাঠক"]);
});

test("regression cases from English and Commerce paper pages", () => {
  const english = readingList(findByPaperCode("ENGDSM302T")?.reference_books);
  assert.doesNotMatch(english.join(" "), /examination|marks|to answer|_{3}/i);
  const commerce = readingList(findByPaperCode("COMDSC253T")?.reference_books);
  assert.match(commerce.join(" "), /Business Statistics/);
  assert.doesNotMatch(commerce.join(" "), /ArchanaAgarwal|ofStatistics|Statisticsforlearners|SiegeAndrew/);
});

test("timing uses paper metadata and omits invalid estimates", () => {
  assert.deepEqual(practiceTiming(180, 70), { reserve: 18, minutesPerMark: 162 / 70 });
  assert.equal(practiceTiming(180, 0), null);
  assert.equal(practiceTiming(undefined, 100), null);
  assert.equal(practiceTiming(NaN, 100), null);
});

test("only valid public web links are used for source credits", () => {
  assert.equal(sourceLink("https://example.org/one two"), "https://example.org/one%20two");
  for (const url of [undefined, "bad", "javascript:alert(1)", "https://name:pass@example.org/"]) {
    assert.equal(sourceLink(url), undefined);
  }
});
