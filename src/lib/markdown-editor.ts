/**
 * Pure Markdown insertion helpers for the doubts Markdown editor.
 *
 * These functions are deliberately DOM-free: given a textarea value and a
 * selection (or cursor position) they return the new value plus the
 * selection/cursor to restore afterwards. The MarkdownEditor component
 * calls them; the unit tests cover them without a DOM.
 */

export interface TextEdit {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

/**
 * Wrap the selection in `before`/`after` (bold, italic, inline code, ...).
 * With a non-empty selection the selection is kept, now inside the markers.
 * With an empty selection `before + placeholder + after` is inserted and
 * the cursor lands after `before` (selecting the placeholder, if any) —
 * e.g. bold at an empty cursor inserts `****` with the cursor between
 * the middle pair.
 */
export function applyInlineWrap(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  before: string,
  after: string,
  placeholder = "",
): TextEdit {
  const selected = value.slice(selectionStart, selectionEnd);
  if (selected.length > 0) {
    return {
      value:
        value.slice(0, selectionStart) +
        before +
        selected +
        after +
        value.slice(selectionEnd),
      selectionStart: selectionStart + before.length,
      selectionEnd: selectionEnd + before.length,
    };
  }
  const cursor = selectionStart + before.length + placeholder.length;
  return {
    value:
      value.slice(0, selectionStart) +
      before +
      placeholder +
      after +
      value.slice(selectionEnd),
    selectionStart: cursor,
    selectionEnd: cursor,
  };
}

/**
 * Turn the selection into a link. With a selection it becomes
 * `[selection](url)` with `url` selected so it can be typed over.
 * With an empty cursor it inserts `[text](url)` with `text` selected.
 */
export function applyLink(
  value: string,
  selectionStart: number,
  selectionEnd: number,
): TextEdit {
  const selected = value.slice(selectionStart, selectionEnd);
  if (selected.length > 0) {
    const urlStart = selectionStart + 1 + selected.length + 2; // after "]("
    return {
      value:
        value.slice(0, selectionStart) +
        `[${selected}](url)` +
        value.slice(selectionEnd),
      selectionStart: urlStart,
      selectionEnd: urlStart + 3,
    };
  }
  return {
    value:
      value.slice(0, selectionStart) + "[text](url)" + value.slice(selectionEnd),
    selectionStart: selectionStart + 1,
    selectionEnd: selectionStart + 5,
  };
}

/**
 * Wrap the selection in a fenced code block. With an empty cursor it
 * inserts an empty fence pair with the cursor on the blank line between
 * the fences.
 */
export function applyCodeBlock(
  value: string,
  selectionStart: number,
  selectionEnd: number,
): TextEdit {
  const selected = value.slice(selectionStart, selectionEnd);
  if (selected.length > 0) {
    return {
      value:
        value.slice(0, selectionStart) +
        "```\n" +
        selected +
        "\n```" +
        value.slice(selectionEnd),
      selectionStart: selectionStart + 4,
      selectionEnd: selectionStart + 4 + selected.length,
    };
  }
  const cursor = selectionStart + 4; // blank line between the fences
  return {
    value:
      value.slice(0, selectionStart) + "```\n\n```" + value.slice(selectionEnd),
    selectionStart: cursor,
    selectionEnd: cursor,
  };
}

interface LineRange {
  lineStart: number;
  lineEnd: number;
  lines: string[];
}

/** Expand a selection (or cursor) to the full lines it touches. */
function lineRange(value: string, selectionStart: number, selectionEnd: number): LineRange {
  // A selection ending exactly on a newline does not include the next line.
  let end = selectionEnd;
  if (end > selectionStart && value[end - 1] === "\n") end -= 1;
  const lineStart = value.lastIndexOf("\n", selectionStart - 1) + 1;
  let lineEnd = value.indexOf("\n", end);
  if (lineEnd === -1) lineEnd = value.length;
  return { lineStart, lineEnd, lines: value.slice(lineStart, lineEnd).split("\n") };
}

/**
 * Prefix every touched line with `prefix` (bulleted list `- `, quote
 * `> `, ...). Lines already starting with the prefix are left alone.
 * With an empty cursor on an empty line the cursor lands after the
 * inserted prefix; otherwise the modified lines end up selected.
 */
export function applyBlockPrefix(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  prefix: string,
): TextEdit {
  const { lineStart, lineEnd, lines } = lineRange(value, selectionStart, selectionEnd);
  const prefixed = lines
    .map((line) => (line.startsWith(prefix) ? line : prefix + line))
    .join("\n");
  const newValue = value.slice(0, lineStart) + prefixed + value.slice(lineEnd);
  if (selectionStart === selectionEnd && lines.length === 1 && lines[0] === "") {
    const cursor = lineStart + prefix.length;
    return { value: newValue, selectionStart: cursor, selectionEnd: cursor };
  }
  return {
    value: newValue,
    selectionStart: lineStart,
    selectionEnd: lineStart + prefixed.length,
  };
}

/**
 * Number every touched line `1. `, `2. `, ... — existing numbering is
 * stripped first so re-applying renumbers instead of nesting.
 * Cursor behaviour matches applyBlockPrefix.
 */
export function applyNumberedList(
  value: string,
  selectionStart: number,
  selectionEnd: number,
): TextEdit {
  const { lineStart, lineEnd, lines } = lineRange(value, selectionStart, selectionEnd);
  let n = 1;
  const numbered = lines
    .map((line) => `${n++}. ${line.replace(/^\d+\.\s/, "")}`)
    .join("\n");
  const newValue = value.slice(0, lineStart) + numbered + value.slice(lineEnd);
  if (selectionStart === selectionEnd && lines.length === 1 && lines[0] === "") {
    const cursor = lineStart + 3; // after "1. "
    return { value: newValue, selectionStart: cursor, selectionEnd: cursor };
  }
  return {
    value: newValue,
    selectionStart: lineStart,
    selectionEnd: lineStart + numbered.length,
  };
}

const HEADING_PATTERN = /^#{1,6}\s/;

/**
 * Prefix every touched line with `## ` (a Markdown heading). A line
 * that already starts with a heading (`# ` … `###### `) is left alone,
 * so re-applying never double-prefixes — if every touched line is
 * already a heading the edit is a no-op returning the original value
 * and selection. Cursor behaviour matches applyBlockPrefix: an empty
 * cursor on an empty line lands after the inserted `## `, otherwise
 * the modified lines end up selected.
 */
export function applyHeading(
  value: string,
  selectionStart: number,
  selectionEnd: number,
): TextEdit {
  const { lineStart, lineEnd, lines } = lineRange(value, selectionStart, selectionEnd);
  const headed = lines.map((line) => (HEADING_PATTERN.test(line) ? line : `## ${line}`));
  const prefixed = headed.join("\n");
  const newValue = value.slice(0, lineStart) + prefixed + value.slice(lineEnd);
  if (prefixed === value.slice(lineStart, lineEnd)) {
    return { value, selectionStart, selectionEnd };
  }
  if (selectionStart === selectionEnd && lines.length === 1 && lines[0] === "") {
    const cursor = lineStart + 3; // after "## "
    return { value: newValue, selectionStart: cursor, selectionEnd: cursor };
  }
  return {
    value: newValue,
    selectionStart: lineStart,
    selectionEnd: lineStart + prefixed.length,
  };
}

/**
 * Pull the files out of a paste / drop source (`ClipboardEvent` /
 * `DragEvent` `.clipboardData` / `.dataTransfer`, or any object with a
 * `files` list). Returns `[]` when there are no files, so the caller
 * can tell a file paste/drop (route to the attachment flow, never into
 * the Markdown text) from a plain text paste (leave alone).
 */
export function extractFilesFromTransfer(
  source: { files?: ArrayLike<File> | null } | null | undefined,
): File[] {
  if (!source || !source.files) return [];
  return Array.from(source.files);
}
