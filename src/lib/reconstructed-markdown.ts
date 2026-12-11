/**
 * Pure (no-JSX) parsing + card grouping for reconstructed-paper markdown.
 *
 * The line parser below is the ReconstructedPaperView parser, moved here
 * verbatim so the public card view and the admin sheet view share exactly
 * one parser (previously the patterns were copy-pasted between this file
 * and `src/lib/reconstructed-papers.ts`). `parseQuestionStats` in that
 * file is intentionally untouched — its counts must stay identical — so
 * this module must NOT change what `parseReconstructedMarkdown` returns.
 *
 * The input is the rebuilt markdown (frontmatter already stripped by the
 * caller). The format is fixed by the rebuild script, so a small line
 * parser is enough. Anything the parser does not recognise falls back to
 * a plain paragraph, so a paper never renders blank.
 */

export type Block =
  | { kind: "section"; text: string }
  | { kind: "unit"; text: string }
  | { kind: "instruction"; text: string }
  | { kind: "question"; num: string; text: string; marks: string | null }
  | { kind: "endmark" }
  | { kind: "para"; text: string };

export interface PaperHeader {
  exam: string;
  subject: string;
  semester: string;
  code: string;
  title: string;
  fullMarks: string;
  passMarks: string;
  time: string;
  note: string;
}

const QUESTION_RE = /^(\d+(?:\([a-zA-Z]\d*\))?[a-zA-Z]?)\.\s+(.*)$/;
const MARKS_RE = /\[(\d+(?:\.\d+)?)\]\s*$/;

export function parseReconstructedMarkdown(markdown: string): {
  header: PaperHeader;
  blocks: Block[];
} {
  const header: PaperHeader = {
    exam: "",
    subject: "",
    semester: "",
    code: "",
    title: "",
    fullMarks: "",
    passMarks: "",
    time: "",
    note: "",
  };
  const blocks: Block[] = [];
  let inHeader = true;
  let sawCode = false;
  let afterSection = false;

  for (const raw of markdown.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    // A bare "." is a junk empty row from the questions database (a blank
    // row in the source question index) — the rebuild script wrote it as
    // ". " and it carries no question. Skip it, don't show it.
    if (line === ".") continue;

    if (line.startsWith("# ")) {
      header.exam = line.slice(2).trim();
      inHeader = true;
      continue;
    }
    if (line.startsWith("## ")) {
      blocks.push({ kind: "section", text: line.slice(3).trim() });
      inHeader = false;
      afterSection = true;
      continue;
    }
    if (line.startsWith("### ")) {
      blocks.push({ kind: "unit", text: line.slice(4).trim() });
      inHeader = false;
      afterSection = false;
      continue;
    }
    if (line === "★★★") {
      blocks.push({ kind: "endmark" });
      inHeader = false;
      afterSection = false;
      continue;
    }

    if (inHeader) {
      if (line.startsWith("Paper Code:")) {
        header.code = line.slice("Paper Code:".length).trim();
        sawCode = true;
      } else if (line.startsWith("Full Marks:")) {
        header.fullMarks = line.slice("Full Marks:".length).trim();
      } else if (line.startsWith("Pass Marks:")) {
        header.passMarks = line.slice("Pass Marks:".length).trim();
      } else if (line.startsWith("Time:")) {
        header.time = line.slice("Time:".length).trim();
      } else if (line.startsWith("The figures in the margin")) {
        header.note = line;
      } else if (line.startsWith("(") && line.endsWith(")")) {
        if (!sawCode) header.semester = line;
        else header.title = line;
      } else if (!header.subject) {
        header.subject = line;
      }
      continue;
    }

    const q = line.match(QUESTION_RE);
    if (q) {
      let text = q[2].trim();
      const m = text.match(MARKS_RE);
      const marks = m ? m[1] : null;
      if (m) text = text.slice(0, m.index).trim();
      blocks.push({ kind: "question", num: q[1], text, marks });
      afterSection = false;
      continue;
    }

    // Instruction line: English "Answer ..." or anything sitting directly
    // under a section heading before the first question (Bengali ones too).
    if (line.startsWith("Answer") || afterSection) {
      blocks.push({ kind: "instruction", text: line });
      afterSection = false;
      continue;
    }

    blocks.push({ kind: "para", text: line });
    afterSection = false;
  }

  return { header, blocks };
}

// ── Card grouping (public paper pages only) ──────────────────────────────

/** A top-level question number: plain digits, e.g. `1`, `12`. */
const TOP_LEVEL_RE = /^\d+$/;
/** A sub-part number: digits + `(a)` / `a` suffix, e.g. `1(a)`, `1a`, `2(b)`. */
const SUB_PART_RE = /^(\d+)(?:\([a-zA-Z]\d*\)|[a-zA-Z])$/;

/** True for a top-level question number (`1`, `12`), false for sub-parts. */
export function isTopLevelQuestionNum(num: string): boolean {
  return TOP_LEVEL_RE.test(num);
}

/** Leading top-level number of a sub-part (`1(a)` -> `1`), else null. */
export function topLevelOf(num: string): string | null {
  const m = num.match(SUB_PART_RE);
  return m ? m[1] : null;
}

/** A standalone `OR` line (case-insensitive). In `parse()` output this
 *  arrives as a `para` block — the parser has no OR handling — EXCEPT
 *  when it sits directly under a `## ` heading, where the parser's
 *  "first line after a section" rule makes it an `instruction` block
 *  instead (the real D1 md puts OR exactly there: `## SECTION—C`,
 *  `OR`, `### UNIT—I`). Both kinds are OR dividers. */
export function isOrBlock(block: Block): boolean {
  return (
    (block.kind === "para" || block.kind === "instruction") &&
    block.text.trim().toLowerCase() === "or"
  );
}

/**
 * The rebuilt md carries its frontmatter as a `## paper\_code: ...`
 * heading (the `---` block has no closing fence, so `stripFrontmatter`
 * leaves it in place — 363 of 393 verified files). It is metadata, not
 * a paper section: the card view drops it entirely instead of rendering
 * it as a divider and repeating it as every card's section label. The
 * admin sheet view is untouched and still renders it as today.
 */
function isMetadataSection(text: string): boolean {
  return /^paper\\?_code:/.test(text.trim());
}

/** One item inside a question card: a parsed block, or an OR divider. */
export type CardItem = Block | { kind: "or" };

export interface QuestionCard {
  /** The question's number: the top-level digits (`1`). A card opened
   *  by a sub-part group (`1(a)`–`1(d)` with no `1.` line — the norm in
   *  the real D1 md) is headed with the same leading digits, so the
   *  whole group stays one complete question in one card. */
  topNum: string;
  /** The card's marks chip: the top-level question's trailing `[n]`.
   *  Null for a card opened by a sub-part group (no top-level question
   *  exists, so no chip — each sub-part keeps its own `[n]` inline).
   *  Sub-part marks are NOT summed into the chip. */
  topMarks: string | null;
  section: string | null;
  unit: string | null;
  /** First item is the opening question block; the rest are its sub-part
   *  question blocks, `para` continuations, `instruction` lines and
   *  in-card OR dividers, in source order. */
  items: CardItem[];
}

/** Top-level render items for the card view, in source order. */
export type CardViewItem =
  | { kind: "card"; card: QuestionCard }
  | { kind: "section"; text: string }
  | { kind: "unit"; text: string }
  | { kind: "instruction"; text: string }
  | { kind: "para"; text: string }
  | { kind: "or" }
  | { kind: "endmark" };

/**
 * Group `parse()` blocks into one card per top-level numbered question.
 *
 *  - A card is one complete question in full: one top-level question
 *    block + everything up to the next top-level question, section or
 *    unit heading — its sub-part question blocks, `para` continuations
 *    (including `(a)`-style sub-parts, which the parser leaves as
 *    paras, and plain `UNIT—II` lines) and `instruction` lines inside
 *    it. A long question grows its card; it is never split across two
 *    cards and its text is never truncated or shortened.
 *  - Sub-parts group by leading digits: `1(a)`–`1(d)` are one question
 *    headed Q1. When no `1.` line exists — the norm in the real D1 md
 *    — the first sub-part opens the card (headed with the leading
 *    digits) and its siblings join it. A sub-part whose leading number
 *    differs from the open card opens its own card (never dropped,
 *    never merged into the previous card).
 *  - A `para` before the first question stays outside any card.
 *  - OR: an OR line directly before a sub-part, a `para`, or a
 *    same-number repeat of the current question renders as a divider
 *    INSIDE the current card (the alternative belongs to it). An OR
 *    directly before a DIFFERENT top-level question renders as a
 *    divider BETWEEN the two cards. Same-number repeats merge into the
 *    first card instead of opening a duplicate-numbered card.
 *  - Section/unit headings close the current card and render as
 *    full-width dividers; the card keeps their text as its header label
 *    so it never loses context when scrolled to alone.
 */
export function groupQuestionCards(blocks: Block[]): CardViewItem[] {
  const items: CardViewItem[] = [];
  let section: string | null = null;
  let unit: string | null = null;
  let card: QuestionCard | null = null;
  // Set when an in-card OR precedes a same-number repeat: that repeat
  // merges into the current card instead of opening a new one.
  let mergeNextSameNumber = false;

  // NOTE: `card` is assigned ONLY inline in this function body, never
  // inside a nested closure — TS narrows a `let` captured-and-assigned
  // in a closure to `never` after the `if (!card)` checks below, so the
  // push/flush steps are written out at each call site instead of
  // living in `closeCard`/`openCard` helpers.
  const flushCard = () => {
    if (card) items.push({ kind: "card", card });
  };

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];

    if (b.kind === "section") {
      if (isMetadataSection(b.text)) continue;
      flushCard();
      card = null;
      mergeNextSameNumber = false;
      section = b.text;
      unit = null;
      items.push({ kind: "section", text: b.text });
      continue;
    }
    if (b.kind === "unit") {
      flushCard();
      card = null;
      mergeNextSameNumber = false;
      unit = b.text;
      items.push({ kind: "unit", text: b.text });
      continue;
    }
    if (b.kind === "endmark") {
      flushCard();
      card = null;
      mergeNextSameNumber = false;
      items.push({ kind: "endmark" });
      continue;
    }

    if (isOrBlock(b)) {
      if (!card) {
        items.push({ kind: "or" });
        continue;
      }
      const next = blocks[i + 1];
      let inside = true;
      if (next && next.kind === "question") {
        if (TOP_LEVEL_RE.test(next.num)) {
          // Same number: the alternative repeats the number — merge.
          // Different number: the alternative is the next question.
          inside = next.num === card.topNum;
        } else {
          // Sub-part: inside iff it belongs to this card; an orphan
          // sub-part opens its own card, so the OR sits between cards.
          inside = topLevelOf(next.num) === card.topNum;
        }
      }
      // Next is a para / instruction / section / unit / endmark / none:
      // the OR belongs to the current card (e.g. OR before `(a)`-style
      // alternative sub-parts, which arrive as paras).
      if (inside) {
        card.items.push({ kind: "or" });
        if (
          next &&
          next.kind === "question" &&
          TOP_LEVEL_RE.test(next.num) &&
          next.num === card.topNum
        ) {
          mergeNextSameNumber = true;
        }
      } else {
        flushCard();
        card = null;
        mergeNextSameNumber = false;
        items.push({ kind: "or" });
      }
      continue;
    }

    if (b.kind === "question") {
      if (TOP_LEVEL_RE.test(b.num)) {
        if (mergeNextSameNumber && card && b.num === card.topNum) {
          card.items.push(b);
          mergeNextSameNumber = false;
          continue;
        }
        flushCard();
        card = { topNum: b.num, topMarks: b.marks, section, unit, items: [b] };
        mergeNextSameNumber = false;
        continue;
      }
      const top = topLevelOf(b.num);
      if (card && top === card.topNum) {
        card.items.push(b);
        continue;
      }
      // No open card for this leading number: the sub-part opens its own
      // card, headed with the leading digits (Q1 for 1(a)) and with NO
      // marks chip — the sub-part rows keep their own [n] inline. Its
      // same-number siblings join this card via the branch above, so
      // 1(a)–1(d) stay one complete question in one card.
      flushCard();
      card = { topNum: top ?? b.num, topMarks: null, section, unit, items: [b] };
      mergeNextSameNumber = false;
      continue;
    }

    // para / instruction: attach to the current card, or render as-is
    // between dividers when no card is open yet.
    if (card) card.items.push(b);
    else if (b.kind === "instruction") items.push({ kind: "instruction", text: b.text });
    else items.push({ kind: "para", text: b.text });
  }

  flushCard();
  return items;
}

// ── Question chunking (public paper pages, 2026-12-11) ──────────────────

/** Questions per chunk on a public paper page. */
export const QUESTIONS_PER_CHUNK = 10;

/**
 * Split frontmatter-stripped reconstructed markdown into chunks of
 * about `perChunk` question lines each, for crawlable pagination on
 * paper pages (?questions=1, ?questions=2, …). Only the requested
 * chunk ships in the page payload; every chunk is reachable through a
 * real anchor link, so all question text stays indexable — unlike a
 * click-to-fetch design, which would hide later questions from
 * crawlers that never click.
 *
 * Splits happen only BEFORE a question line, never inside one. The
 * paper header block stays with chunk 1 (the card view drops it
 * anyway). Later chunks re-state the current `## SECTION` / `### UNIT`
 * headings so cards keep their section/unit labels. A paper with no
 * recognisable question lines returns a single chunk (unchanged).
 */
export function chunkQuestionMarkdown(
  markdown: string,
  perChunk: number = QUESTIONS_PER_CHUNK,
): string[] {
  const lines = markdown.split("\n");
  const chunks: string[][] = [];
  let current: string[] = [];
  let questionsInChunk = 0;
  let inBody = false;
  let lastSection: string | null = null;
  let lastUnit: string | null = null;

  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith("## ")) {
      inBody = true;
      if (!isMetadataSection(line.slice(3))) lastSection = raw;
      lastUnit = null;
    } else if (line.startsWith("### ")) {
      inBody = true;
      lastUnit = raw;
    }
    const isQuestion = inBody && QUESTION_RE.test(line);
    if (isQuestion && questionsInChunk >= perChunk) {
      chunks.push(current);
      current = [];
      if (lastSection) current.push(lastSection, "");
      if (lastUnit) current.push(lastUnit, "");
      questionsInChunk = 0;
    }
    current.push(raw);
    if (isQuestion) questionsInChunk++;
  }
  if (current.some((l) => l.trim())) chunks.push(current);
  return chunks.length > 0 ? chunks.map((c) => c.join("\n")) : [markdown];
}
