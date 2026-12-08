"use client";

import { useEffect, useRef, useState } from "react";
import { markdownToHtmlWithKatex } from "@/lib/client-markdown";
import {
  applyBlockPrefix,
  applyCodeBlock,
  applyInlineWrap,
  applyLink,
  applyNumberedList,
  type TextEdit,
} from "@/lib/markdown-editor";

// Spacing for the block elements the Markdown renderer emits, same shape
// as the thread page's RenderedBody so preview matches the posted thread.
const PREVIEW_SPACING =
  "[&_p]:my-2 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 " +
  "[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-0.5 " +
  "[&_pre]:my-2 [&_pre]:overflow-x-auto [&_code]:break-words " +
  "[&_blockquote]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 " +
  "[&_a]:underline " +
  "[&_.equation-block]:my-2 [&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden";

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  maxLength?: number;
  ariaLabel?: string;
  className?: string;
}

/**
 * Shared GitHub-comments-style Markdown editor for the doubts compose
 * boxes (ask, question edit, answer edit, answer composer).
 *
 * Controlled: the parent owns `value` and the submit handlers; this
 * component only edits the text. Preview renders through the same
 * `markdownToHtmlWithKatex` renderer as the thread page, so preview is
 * exactly what gets posted — including `$...$` / `$$...$$` math.
 * That renderer needs `window` (DOMPurify), so the preview HTML is
 * computed in an effect after mount, exactly like the thread page's
 * RenderedBody; SSR / first paint show the raw text instead, with no
 * hydration mismatch.
 */
export default function MarkdownEditor({
  value,
  onChange,
  placeholder,
  rows = 5,
  maxLength,
  ariaLabel,
  className,
}: MarkdownEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [mode, setMode] = useState<"write" | "preview">("write");
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);

  useEffect(() => {
    if (mode === "preview") {
      setPreviewHtml(markdownToHtmlWithKatex(value));
    }
  }, [mode, value]);

  function applyEdit(edit: TextEdit) {
    onChange(edit.value);
    // Restore focus + selection after the parent re-renders with the
    // new value (requestAnimationFrame runs after the render commit).
    const ta = textareaRef.current;
    if (ta) {
      requestAnimationFrame(() => {
        ta.focus();
        ta.setSelectionRange(edit.selectionStart, edit.selectionEnd);
      });
    }
  }

  function editSelection(
    fn: (value: string, start: number, end: number) => TextEdit,
  ) {
    const ta = textareaRef.current;
    if (!ta) return;
    applyEdit(fn(value, ta.selectionStart, ta.selectionEnd));
  }

  const tools: Array<{
    label: string;
    title: string;
    onClick: () => void;
  }> = [
    {
      label: "B",
      title: "Bold",
      onClick: () => editSelection((v, s, e) => applyInlineWrap(v, s, e, "**", "**")),
    },
    {
      label: "I",
      title: "Italic",
      onClick: () => editSelection((v, s, e) => applyInlineWrap(v, s, e, "*", "*")),
    },
    {
      label: "</>",
      title: "Inline code",
      onClick: () => editSelection((v, s, e) => applyInlineWrap(v, s, e, "`", "`")),
    },
    {
      label: "```",
      title: "Code block",
      onClick: () => editSelection((v, s, e) => applyCodeBlock(v, s, e)),
    },
    {
      label: "Link",
      title: "Link",
      onClick: () => editSelection((v, s, e) => applyLink(v, s, e)),
    },
    {
      label: "• List",
      title: "Bulleted list",
      onClick: () => editSelection((v, s, e) => applyBlockPrefix(v, s, e, "- ")),
    },
    {
      label: "1. List",
      title: "Numbered list",
      onClick: () => editSelection((v, s, e) => applyNumberedList(v, s, e)),
    },
    {
      label: "> Quote",
      title: "Quote",
      onClick: () => editSelection((v, s, e) => applyBlockPrefix(v, s, e, "> ")),
    },
  ];

  const tabClass = (active: boolean) =>
    `rounded-[var(--radius-sm)] px-3 py-1 text-xs font-semibold ${
      active ? "btn-primary" : ""
    }`;

  return (
    <div
      className="rounded-[var(--radius-sm)] border"
      style={{ borderColor: "var(--color-border)", background: "var(--color-surface)" }}
    >
      <div
        className="flex flex-wrap items-center gap-1 border-b px-2 py-1.5"
        style={{ borderColor: "var(--color-border)" }}
      >
        <div role="tablist" aria-label="Editor mode" className="flex gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "write"}
            onClick={() => setMode("write")}
            className={tabClass(mode === "write")}
          >
            Write
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "preview"}
            onClick={() => setMode("preview")}
            className={tabClass(mode === "preview")}
          >
            Preview
          </button>
        </div>
        <span className="mx-1 hidden h-5 w-px sm:block" style={{ background: "var(--color-border)" }} aria-hidden="true" />
        <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Formatting">
          {tools.map((t) => (
            <button
              key={t.title}
              type="button"
              title={t.title}
              aria-label={t.title}
              onClick={t.onClick}
              className="rounded-[var(--radius-sm)] border px-2 py-1 text-xs font-semibold"
              style={{
                borderColor: "var(--color-border)",
                color: "var(--color-text)",
                background: "transparent",
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
        <span
          className="ml-auto hidden text-[11px] sm:block"
          style={{ color: "var(--color-text-muted)" }}
        >
          Markdown + $math$ supported
        </span>
      </div>

      {mode === "write" ? (
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          rows={rows}
          maxLength={maxLength}
          aria-label={ariaLabel}
          className={`w-full resize-y border-0 bg-transparent px-3 py-2 text-sm focus:outline-none ${className ?? ""}`}
          style={{ color: "var(--color-text)" }}
        />
      ) : previewHtml === null ? (
        <div className="min-h-24 whitespace-pre-wrap break-words px-3 py-2 text-sm leading-relaxed" style={{ color: "var(--color-text)" }}>
          {value}
        </div>
      ) : (
        <div
          className={`min-h-24 break-words px-3 py-2 text-sm leading-relaxed ${PREVIEW_SPACING}`}
          style={{ color: "var(--color-text)" }}
          dangerouslySetInnerHTML={{ __html: previewHtml }}
        />
      )}
    </div>
  );
}
