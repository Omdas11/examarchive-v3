"use client";

import { useMemo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

/**
 * Renders a reconstructed paper as a proper question-paper sheet (the way
 * the A5 PDF looks), instead of a generic markdown dump:
 *  - centred paper header: exam, subject, semester, code + title below it,
 *    Full / Pass marks + Time in one row
 *  - centred section headings, italic instruction lines
 *  - questions with a hanging number and the marks in the right margin
 *  - Times New Roman / Liberation Serif, justified question text
 *  - inline maths via KaTeX, bold / blanks via the normal markdown pipe
 *
 * The input is the rebuilt markdown (frontmatter already stripped). The
 * format is fixed by the rebuild script, so a small line parser is enough.
 * Anything the parser does not recognise falls back to a plain paragraph,
 * so a paper never renders blank.
 */

type Block =
  | { kind: "section"; text: string }
  | { kind: "unit"; text: string }
  | { kind: "instruction"; text: string }
  | { kind: "question"; num: string; text: string; marks: string | null }
  | { kind: "endmark" }
  | { kind: "para"; text: string };

interface PaperHeader {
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

function parse(markdown: string): { header: PaperHeader; blocks: Block[] } {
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

/** Inline markdown (bold, blanks, $...$ maths) rendered without a <p> wrapper. */
function Inline({ text }: { text: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[rehypeKatex]}
      skipHtml
      components={{ p: ({ children }) => <>{children}</> }}
    >
      {text}
    </ReactMarkdown>
  );
}

const PAPER_FONT = "'Times New Roman', 'Liberation Serif', Georgia, serif";

export default function ReconstructedPaperView({ markdown }: { markdown: string }) {
  const { header, blocks } = useMemo(() => parse(markdown), [markdown]);

  return (
    <div
      className="mx-auto max-w-3xl rounded-lg bg-white px-5 py-8 text-neutral-900 shadow-xl sm:px-10 sm:py-10"
      style={{ fontFamily: PAPER_FONT }}
    >
      {/* ---- paper header ---- */}
      {header.exam && (
        <h1 className="text-center text-lg font-bold leading-snug sm:text-xl">
          {header.exam}
        </h1>
      )}
      {header.subject && (
        <p className="mt-1 text-center text-base font-semibold">{header.subject}</p>
      )}
      {header.semester && (
        <p className="text-center text-sm">{header.semester}</p>
      )}
      {header.code && (
        <p className="mt-2 text-center text-base font-bold">
          Paper Code: {header.code}
        </p>
      )}
      {header.title && (
        <p className="text-center text-base">( {header.title.replace(/^\(|\)$/g, "").trim()} )</p>
      )}
      {(header.fullMarks || header.passMarks || header.time) && (
        <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-y border-neutral-300 py-1.5 text-sm font-semibold">
          <span>{header.fullMarks && `Full Marks: ${header.fullMarks}`}</span>
          <span>{header.passMarks && `Pass Marks: ${header.passMarks}`}</span>
          <span>{header.time && `Time: ${header.time}`}</span>
        </div>
      )}
      {header.note && (
        <p className="mt-2 text-center text-xs italic text-neutral-600">{header.note}</p>
      )}

      {/* ---- body ---- */}
      <div className="mt-6 text-[15px] leading-7">
        {blocks.map((b, i) => {
          switch (b.kind) {
            case "section":
              return (
                <h2
                  key={i}
                  className="mb-1 mt-8 text-center text-base font-bold tracking-wide"
                >
                  {b.text}
                </h2>
              );
            case "unit":
              return (
                <h3 key={i} className="mb-1 mt-5 text-base font-bold">
                  {b.text}
                </h3>
              );
            case "instruction":
              return (
                <p key={i} className="mb-2 text-center text-sm italic text-neutral-700">
                  <Inline text={b.text} />
                </p>
              );
            case "question":
              return (
                <div key={i} className="flex gap-2 py-0.5">
                  <span className="w-10 shrink-0 text-right font-semibold">
                    {b.num}.
                  </span>
                  <span className="min-w-0 flex-1 text-justify">
                    <Inline text={b.text} />
                  </span>
                  <span className="w-8 shrink-0 text-right font-semibold">
                    {b.marks ?? ""}
                  </span>
                </div>
              );
            case "endmark":
              return (
                <p key={i} className="mt-8 text-center text-base tracking-[0.3em]">
                  ★★★
                </p>
              );
            default:
              return (
                <p key={i} className="text-justify">
                  <Inline text={b.text} />
                </p>
              );
          }
        })}
      </div>
    </div>
  );
}
