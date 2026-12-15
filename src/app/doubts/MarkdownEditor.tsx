"use client";

import { useEffect, useRef, useState } from "react";
import { markdownToHtmlWithKatex } from "@/lib/client-markdown";
// KaTeX styles ship with the maths renderers only, not in the root
// layout — see the note in src/app/layout.tsx.
import "katex/dist/katex.min.css";
import {
  applyBlockPrefix,
  applyCodeBlock,
  applyHeading,
  applyInlineWrap,
  applyLink,
  applyNumberedList,
  extractFilesFromTransfer,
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
  /**
   * Attachment flow — only present on surfaces that have one (the Ask
   * form, whose parent validates count/type/size and uploads to R2).
   * When given, the editor shows the attach toolbar button and the
   * footer "Paste, drop, or click to add files" control, and pasted /
   * dropped files are handed to this callback instead of ever landing
   * in the Markdown text. Surfaces without an attachment flow (answer
   * composer, question/answer edits — the answers API takes no
   * attachments) omit it and get no attach UI at all.
   */
  onAttachFiles?: (files: File[]) => void;
  /** Files already attached, rendered with a Remove button each. */
  attachments?: File[];
  onRemoveAttachment?: (index: number) => void;
}

/**
 * Shared GitHub-comments-style Markdown editor for the doubts compose
 * boxes (ask, question edit, answer edit, answer composer).
 *
 * Layout follows GitHub's "Add a comment" box — one header row with the
 * Write / Preview tabs on the left and the formatting toolbar on the
 * right, a single rounded border around the whole box (header +
 * textarea/preview + footer), and a footer row with "Markdown is
 * supported" on the left. Colours stay the site's own theme variables
 * (light default, dark mode when toggled); only the structure is
 * GitHub's.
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
  onAttachFiles,
  attachments,
  onRemoveAttachment,
}: MarkdownEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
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

  function openFilePicker() {
    fileInputRef.current?.click();
  }

  /** Route pasted/dropped files to the attachment flow, never into text. */
  function handleFilesFromTransfer(source: { files?: ArrayLike<File> | null } | null | undefined) {
    const files = extractFilesFromTransfer(source);
    if (files.length === 0) return false;
    if (onAttachFiles) onAttachFiles(files);
    // Always swallow the event when files are present, even without an
    // attachment flow, so a dropped file never replaces the page or
    // lands as binary/text in the Markdown.
    return true;
  }

  const tools: Array<{
    label: React.ReactNode;
    title: string;
    onClick: () => void;
  }> = [
    {
      label: "H",
      title: "Heading",
      onClick: () => editSelection((v, s, e) => applyHeading(v, s, e)),
    },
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
      label: "•",
      title: "Bulleted list",
      onClick: () => editSelection((v, s, e) => applyBlockPrefix(v, s, e, "- ")),
    },
    {
      label: "1.",
      title: "Numbered list",
      onClick: () => editSelection((v, s, e) => applyNumberedList(v, s, e)),
    },
    {
      label: ">",
      title: "Quote",
      onClick: () => editSelection((v, s, e) => applyBlockPrefix(v, s, e, "> ")),
    },
    {
      label: "</>",
      title: "Code",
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
  ];

  const tabClass = (active: boolean) =>
    `rounded-[var(--radius-sm)] px-3 py-1 text-xs font-semibold ${
      active ? "btn-primary" : ""
    }`;

  return (
    <div
      className="rounded-[var(--radius-sm)] border"
      style={{ borderColor: "var(--color-border)", background: "var(--color-surface)" }}
      onDragOver={(e) => {
        // Allow dropping files anywhere in the box.
        if (Array.from(e.dataTransfer.types).includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        if (handleFilesFromTransfer(e.dataTransfer)) e.preventDefault();
      }}
    >
      {/* Header row: Write / Preview tabs left, formatting toolbar right. */}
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
        <div className="ml-auto flex flex-wrap items-center gap-0.5" role="toolbar" aria-label="Formatting">
          {tools.map((t) => (
            <button
              key={t.title}
              type="button"
              title={t.title}
              aria-label={t.title}
              onClick={t.onClick}
              className="rounded-[var(--radius-sm)] px-2 py-1 text-xs font-semibold"
              style={{ color: "var(--color-text)", background: "transparent" }}
            >
              {t.label}
            </button>
          ))}
          {onAttachFiles && (
            <button
              type="button"
              title="Attach files"
              aria-label="Attach files"
              onClick={openFilePicker}
              className="rounded-[var(--radius-sm)] px-2 py-1"
              style={{ color: "var(--color-text)", background: "transparent" }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {mode === "write" ? (
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onPaste={(e) => {
            if (handleFilesFromTransfer(e.clipboardData)) e.preventDefault();
          }}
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

      {attachments && attachments.length > 0 && (
        <ul
          className="space-y-1 border-t px-3 py-2 text-xs"
          style={{ borderColor: "var(--color-border)", color: "var(--color-text-muted)" }}
        >
          {attachments.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 break-words">{f.name}</span>
              {onRemoveAttachment && (
                <button
                  type="button"
                  onClick={() => onRemoveAttachment(i)}
                  className="shrink-0 font-semibold underline"
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* Footer row, inside the bordered unit. */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-1.5 text-[11px]"
        style={{ borderColor: "var(--color-border)", color: "var(--color-text-muted)" }}
      >
        <span>Markdown is supported</span>
        {onAttachFiles && (
          <button
            type="button"
            onClick={openFilePicker}
            className="font-semibold underline"
          >
            Paste, drop, or click to add files
          </button>
        )}
      </div>

      {onAttachFiles && (
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,application/pdf"
          multiple
          className="hidden"
          aria-label="Attach photos or PDF"
          onChange={(e) => {
            onAttachFiles(extractFilesFromTransfer(e.target));
            // Reset so picking the same file again still fires onChange.
            e.target.value = "";
          }}
        />
      )}
    </div>
  );
}
