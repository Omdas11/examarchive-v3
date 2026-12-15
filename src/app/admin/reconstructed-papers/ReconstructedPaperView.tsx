"use client";

import { useMemo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
// KaTeX styles ship with this (lazy-loaded) renderer only, not in the
// root layout — see the note in src/app/layout.tsx.
import "katex/dist/katex.min.css";
import {
  parseReconstructedMarkdown,
  groupQuestionCards,
  isTopLevelQuestionNum,
  type Block,
  type QuestionCard,
} from "@/lib/reconstructed-markdown";

/**
 * Renders a reconstructed paper two ways:
 *
 *  - `variant="sheet"` (default, admin verification view): the paper as
 *    a proper question-paper sheet (the way the A5 PDF looks) — centred
 *    paper header, centred section headings, italic instruction lines,
 *    questions with a hanging number and the marks in the right margin,
 *    Times New Roman / Liberation Serif, justified question text.
 *  - `variant="cards"` (public paper pages): one card per top-level
 *    numbered question, in the site's normal sans font — the paper
 *    header block is dropped (the paper page already has its own header
 *    card and overview), section/unit headings become full-width
 *    dividers and are also repeated as a small muted label in each
 *    card's header.
 *
 * Both variants share the same line parser (`parseReconstructedMarkdown`)
 * and the same inline renderer (`Inline`, below) — that is what keeps
 * KaTeX working in both. The input is the rebuilt markdown (frontmatter
 * already stripped). Anything the parser does not recognise falls back
 * to a plain paragraph, so a paper never renders blank.
 */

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

/** Full-width divider: hairline — small `OR` label — hairline. */
function OrDivider() {
  return (
    <div className="flex items-center gap-3 py-1" aria-label="or">
      <span className="h-px flex-1 bg-outline-variant/40" />
      <span
        className="text-[10px] font-bold uppercase tracking-widest"
        style={{ color: "var(--color-text-muted)" }}
      >
        OR
      </span>
      <span className="h-px flex-1 bg-outline-variant/40" />
    </div>
  );
}

function QuestionCardView({ card }: { card: QuestionCard }) {
  const label = [card.section, card.unit].filter(Boolean).join(" · ");
  // Only a card opened by a top-level question hides its number in the
  // first row (the header already says Qn and carries its marks chip).
  // A card opened by a sub-part group (1(a)–1(d), no `1.` line) must
  // show each sub-part's own number on its row, or the parts lose
  // their identity.
  const first = card.items[0];
  const firstIsTopLevel =
    first.kind === "question" && isTopLevelQuestionNum(first.num);
  return (
    <article className="bg-surface rounded-[var(--radius-sm)] shadow-lift border border-outline-variant/10 p-4 sm:p-5">
      <header className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-sm font-extrabold">Q{card.topNum}</span>
        {label && (
          <span
            className="text-[10px] font-bold uppercase tracking-widest"
            style={{ color: "var(--color-text-muted)" }}
          >
            {label}
          </span>
        )}
        {card.topMarks != null && (
          <span
            className="ml-auto rounded-full px-3 py-1 text-[11px] font-bold"
            style={{
              background: "var(--brand-emerald-soft)",
              color: "var(--brand-emerald-dark)",
            }}
          >
            {card.topMarks} mark{card.topMarks === "1" ? "" : "s"}
          </span>
        )}
      </header>
      {/* Long KaTeX display math scrolls inside the card instead of
          breaking page width on a phone. */}
      <div className="overflow-x-auto text-[15px] leading-7">
        <div className="min-w-0 break-words">
          {card.items.map((it, j) => {
            if (it.kind === "or") return <OrDivider key={j} />;
            if (it.kind === "question") {
              // First row of a top-level-opened card: its number is in
              // the header (Qn) and its marks in the header chip, so the
              // row shows text only — no repeated number or marks.
              if (j === 0 && firstIsTopLevel) {
                return (
                  <div key={j} className="min-w-0 break-words">
                    <Inline text={it.text} />
                  </div>
                );
              }
              // Sub-part (or a merged same-number alternative): its own
              // row with number column, text, and its own marks inline.
              return (
                <div key={j} className="flex gap-2 py-0.5">
                  <span className="w-10 shrink-0 text-right font-semibold">
                    {it.num}.
                  </span>
                  <span className="min-w-0 flex-1 break-words">
                    <Inline text={it.text} />
                  </span>
                  <span className="w-8 shrink-0 text-right font-semibold">
                    {it.marks ?? ""}
                  </span>
                </div>
              );
            }
            if (it.kind === "instruction") {
              return (
                <p
                  key={j}
                  className="text-center text-sm italic"
                  style={{ color: "var(--color-text-muted)" }}
                >
                  <Inline text={it.text} />
                </p>
              );
            }
            // Only `para` blocks can reach here: `section` / `unit` /
            // `endmark` never occur inside a card (grouping closes the
            // card on those), but the type allows them, so anything else
            // renders nothing rather than reading `.text` off an endmark.
            if (it.kind === "para") {
              return (
                <p key={j} className="min-w-0 break-words">
                  <Inline text={it.text} />
                </p>
              );
            }
            return null;
          })}
        </div>
      </div>
    </article>
  );
}

function QuestionCards({ blocks }: { blocks: Block[] }) {
  const items = useMemo(() => groupQuestionCards(blocks), [blocks]);

  return (
    <div className="space-y-3 sm:space-y-4">
      {items.map((item, i) => {
        switch (item.kind) {
          case "section":
            return (
              <h2
                key={i}
                className="pt-3 text-center text-base font-bold tracking-wide first:pt-0"
              >
                {item.text}
              </h2>
            );
          case "unit":
            return (
              <h3 key={i} className="pt-3 text-base font-bold first:pt-0">
                {item.text}
              </h3>
            );
          case "instruction":
            return (
              <p
                key={i}
                className="text-center text-sm italic"
                style={{ color: "var(--color-text-muted)" }}
              >
                <Inline text={item.text} />
              </p>
            );
          case "para":
            return (
              <p key={i} className="text-[15px] leading-7 break-words">
                <Inline text={item.text} />
              </p>
            );
          case "or":
            return <OrDivider key={i} />;
          case "endmark":
            return (
              <p key={i} className="pt-3 text-center text-base tracking-[0.3em]">
                ★★★
              </p>
            );
          default:
            return <QuestionCardView key={i} card={item.card} />;
        }
      })}
    </div>
  );
}

export default function ReconstructedPaperView({
  markdown,
  variant = "sheet",
}: {
  markdown: string;
  variant?: "cards" | "sheet";
}) {
  const { header, blocks } = useMemo(
    () => parseReconstructedMarkdown(markdown),
    [markdown],
  );

  if (variant === "cards") {
    return <QuestionCards blocks={blocks} />;
  }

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
