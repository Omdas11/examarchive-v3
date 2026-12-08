import {
  applyBlockPrefix,
  applyCodeBlock,
  applyHeading,
  applyInlineWrap,
  applyLink,
  applyNumberedList,
  extractFilesFromTransfer,
} from "./markdown-editor";
import { markdownToHtmlWithKatex } from "./client-markdown";

describe("applyInlineWrap", () => {
  it("wraps the selection in bold markers, keeping the selection inside", () => {
    const edit = applyInlineWrap("hello world", 6, 11, "**", "**");
    expect(edit.value).toBe("hello **world**");
    expect(edit.selectionStart).toBe(8);
    expect(edit.selectionEnd).toBe(13);
  });

  it("inserts **** with the cursor between the middle pair on an empty selection", () => {
    const edit = applyInlineWrap("hello", 5, 5, "**", "**");
    expect(edit.value).toBe("hello****");
    expect(edit.selectionStart).toBe(7);
    expect(edit.selectionEnd).toBe(7);
  });

  it("wraps the selection in italic markers", () => {
    const edit = applyInlineWrap("hello world", 0, 5, "*", "*");
    expect(edit.value).toBe("*hello* world");
    expect(edit.selectionStart).toBe(1);
    expect(edit.selectionEnd).toBe(6);
  });

  it("wraps the selection in inline code backticks", () => {
    const edit = applyInlineWrap("use x here", 4, 5, "`", "`");
    expect(edit.value).toBe("use `x` here");
    expect(edit.selectionStart).toBe(5);
    expect(edit.selectionEnd).toBe(6);
  });

  it("inserts empty backticks with the cursor between them on an empty selection", () => {
    const edit = applyInlineWrap("use ", 4, 4, "`", "`");
    expect(edit.value).toBe("use ``");
    expect(edit.selectionStart).toBe(5);
    expect(edit.selectionEnd).toBe(5);
  });
});

describe("applyLink", () => {
  it("turns a selection into [selection](url) with url selected", () => {
    const edit = applyLink("see this", 4, 8);
    expect(edit.value).toBe("see [this](url)");
    expect(edit.selectionStart).toBe(11);
    expect(edit.selectionEnd).toBe(14);
    expect(edit.value.slice(edit.selectionStart, edit.selectionEnd)).toBe("url");
  });

  it("inserts [text](url) with text selected on an empty cursor", () => {
    const edit = applyLink("see ", 4, 4);
    expect(edit.value).toBe("see [text](url)");
    expect(edit.selectionStart).toBe(5);
    expect(edit.selectionEnd).toBe(9);
    expect(edit.value.slice(edit.selectionStart, edit.selectionEnd)).toBe("text");
  });
});

describe("applyCodeBlock", () => {
  it("wraps a selection in a fenced block, keeping the selection inside", () => {
    const edit = applyCodeBlock("code here", 0, 9);
    expect(edit.value).toBe("```\ncode here\n```");
    expect(edit.selectionStart).toBe(4);
    expect(edit.selectionEnd).toBe(13);
  });

  it("inserts an empty fence pair with the cursor on the blank middle line", () => {
    const edit = applyCodeBlock("", 0, 0);
    expect(edit.value).toBe("```\n\n```");
    expect(edit.selectionStart).toBe(4);
    expect(edit.selectionEnd).toBe(4);
  });
});

describe("applyBlockPrefix", () => {
  it("prefixes every line of a multi-line selection (bulleted list)", () => {
    const edit = applyBlockPrefix("one\ntwo\nthree", 0, 13, "- ");
    expect(edit.value).toBe("- one\n- two\n- three");
    expect(edit.selectionStart).toBe(0);
    expect(edit.selectionEnd).toBe(19);
  });

  it("prefixes only the touched lines of a partial selection", () => {
    const edit = applyBlockPrefix("one\ntwo\nthree", 4, 7, "- ");
    expect(edit.value).toBe("one\n- two\nthree");
  });

  it("does not double-prefix lines that already have the prefix", () => {
    const edit = applyBlockPrefix("- one\ntwo", 0, 9, "- ");
    expect(edit.value).toBe("- one\n- two");
  });

  it("prefixes the current line as a quote on an empty cursor", () => {
    const edit = applyBlockPrefix("hello", 5, 5, "> ");
    expect(edit.value).toBe("> hello");
  });

  it("inserts the prefix on an empty line with the cursor after it", () => {
    const edit = applyBlockPrefix("", 0, 0, "- ");
    expect(edit.value).toBe("- ");
    expect(edit.selectionStart).toBe(2);
    expect(edit.selectionEnd).toBe(2);
  });
});

describe("applyNumberedList", () => {
  it("numbers every line of a multi-line selection", () => {
    const edit = applyNumberedList("one\ntwo\nthree", 0, 13);
    expect(edit.value).toBe("1. one\n2. two\n3. three");
    expect(edit.selectionStart).toBe(0);
    expect(edit.selectionEnd).toBe(22);
  });

  it("renumbers instead of nesting when lines are already numbered", () => {
    const edit = applyNumberedList("1. one\n9. two", 0, 13);
    expect(edit.value).toBe("1. one\n2. two");
  });

  it("inserts 1. on an empty line with the cursor after it", () => {
    const edit = applyNumberedList("", 0, 0);
    expect(edit.value).toBe("1. ");
    expect(edit.selectionStart).toBe(3);
    expect(edit.selectionEnd).toBe(3);
  });
});

describe("applyHeading", () => {
  it("inserts ## at the start of the current line on an empty cursor", () => {
    const edit = applyHeading("hello", 5, 5);
    expect(edit.value).toBe("## hello");
    expect(edit.selectionStart).toBe(0);
    expect(edit.selectionEnd).toBe(8);
  });

  it("inserts ## with the cursor after it on an empty line", () => {
    const edit = applyHeading("", 0, 0);
    expect(edit.value).toBe("## ");
    expect(edit.selectionStart).toBe(3);
    expect(edit.selectionEnd).toBe(3);
  });

  it("wraps a whole-line selection as ## <selection>", () => {
    const edit = applyHeading("hello world", 0, 11);
    expect(edit.value).toBe("## hello world");
    expect(edit.selectionStart).toBe(0);
    expect(edit.selectionEnd).toBe(14);
  });

  it("prefixes the touched line with ## when only part of it is selected", () => {
    const edit = applyHeading("hello world", 6, 11);
    expect(edit.value).toBe("## hello world");
  });

  it("prefixes every touched line of a multi-line selection", () => {
    const edit = applyHeading("one\ntwo", 0, 7);
    expect(edit.value).toBe("## one\n## two");
  });

  it("does not double-prefix a line that already has a ## heading (no-op, selection kept)", () => {
    const edit = applyHeading("## hello", 3, 8);
    expect(edit.value).toBe("## hello");
    expect(edit.selectionStart).toBe(3);
    expect(edit.selectionEnd).toBe(8);
  });

  it("does not double-prefix a line that already has a # or ### heading", () => {
    expect(applyHeading("# hello", 0, 7).value).toBe("# hello");
    expect(applyHeading("### hello", 0, 9).value).toBe("### hello");
  });

  it("prefixes only the un-headed lines when some already have a heading", () => {
    const edit = applyHeading("## one\ntwo", 0, 10);
    expect(edit.value).toBe("## one\n## two");
  });
});

describe("extractFilesFromTransfer", () => {
  const png = new File(["x"], "pic.png", { type: "image/png" });
  const pdf = new File(["y"], "doc.pdf", { type: "application/pdf" });

  it("returns the files from a paste/drop source", () => {
    expect(extractFilesFromTransfer({ files: [png, pdf] })).toEqual([png, pdf]);
  });

  it("returns [] when the source has no files (plain text paste)", () => {
    expect(extractFilesFromTransfer({ files: [] })).toEqual([]);
    expect(extractFilesFromTransfer({})).toEqual([]);
  });

  it("returns [] for a null or undefined source", () => {
    expect(extractFilesFromTransfer(null)).toEqual([]);
    expect(extractFilesFromTransfer(undefined)).toEqual([]);
  });
});

describe("preview path uses the same renderer as the thread page", () => {
  it("renders $H$ math with KaTeX and **bold** as <strong>", () => {
    const html = markdownToHtmlWithKatex("The Hamiltonian is $H$ and **bold** text.");
    expect(html).toContain('class="katex"');
    expect(html).toContain("<strong>bold</strong>");
  });

  it("renders $$...$$ display math", () => {
    const html = markdownToHtmlWithKatex("$$\nE=mc^2\n$$");
    expect(html).toContain('class="katex-display"');
    expect(html).toContain("equation-block");
  });
});
