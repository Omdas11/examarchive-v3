import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import MarkdownEditor from "./MarkdownEditor";

function renderEditor(props: Partial<React.ComponentProps<typeof MarkdownEditor>> = {}) {
  const onChange = jest.fn();
  const utils = render(
    <MarkdownEditor value="" onChange={onChange} ariaLabel="Test editor" {...props} />,
  );
  return { ...utils, onChange };
}

describe("MarkdownEditor (GitHub-style restyle)", () => {
  it("shows Write / Preview tabs on the left and the formatting toolbar on the right of one header row", () => {
    const { container } = renderEditor();
    const tablist = screen.getByRole("tablist");
    const toolbar = screen.getByRole("toolbar");
    // Tabs and toolbar share one header row (same parent div).
    expect(tablist.parentElement).toBe(toolbar.parentElement);
    expect(screen.getByRole("tab", { name: "Write" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Preview" })).toBeInTheDocument();
    // GitHub toolbar order: heading first, then bold, italic, lists,
    // quote, code, link — attach last, only when an attach flow exists.
    const labels = Array.from(toolbar.querySelectorAll("button")).map((b) =>
      b.getAttribute("aria-label"),
    );
    expect(labels).toEqual([
      "Heading",
      "Bold",
      "Italic",
      "Bulleted list",
      "Numbered list",
      "Quote",
      "Code",
      "Code block",
      "Link",
    ]);
    expect(container.querySelector("textarea")).toBeInTheDocument();
  });

  it("shows the footer 'Markdown is supported' inside the bordered unit", () => {
    renderEditor();
    expect(screen.getByText("Markdown is supported")).toBeInTheDocument();
  });

  it("shows no attach UI when no attachment handler is given (edit/answer surfaces)", () => {
    const { container } = renderEditor();
    expect(screen.queryByLabelText("Attach files")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Paste, drop, or click to add files"),
    ).not.toBeInTheDocument();
    expect(container.querySelector('input[type="file"]')).toBeNull();
  });

  it("Heading button inserts ## at the start of the current line", () => {
    const { onChange } = renderEditor({ value: "hello" });
    fireEvent.click(screen.getByRole("button", { name: "Heading" }));
    expect(onChange).toHaveBeenCalledWith("## hello");
  });

  describe("attachment flow (Ask form)", () => {
    const png = new File(["x"], "pic.png", { type: "image/png" });

    it("attach button triggers the hidden file input (same picker as before)", () => {
      const onAttachFiles = jest.fn();
      const { container } = renderEditor({ onAttachFiles });
      const input = container.querySelector('input[type="file"]') as HTMLInputElement;
      expect(input).toBeInTheDocument();
      expect(input).toHaveAttribute("accept", "image/*,application/pdf");
      const clickSpy = jest.spyOn(input, "click");
      fireEvent.click(screen.getByRole("button", { name: "Attach files" }));
      expect(clickSpy).toHaveBeenCalled();
      clickSpy.mockRestore();
    });

    it("footer text opens the same file picker", () => {
      const onAttachFiles = jest.fn();
      const { container } = renderEditor({ onAttachFiles });
      const input = container.querySelector('input[type="file"]') as HTMLInputElement;
      const clickSpy = jest.spyOn(input, "click");
      fireEvent.click(screen.getByText("Paste, drop, or click to add files"));
      expect(clickSpy).toHaveBeenCalled();
      clickSpy.mockRestore();
    });

    it("pasting files calls onAttachFiles with them and does not change the text", () => {
      const onAttachFiles = jest.fn();
      const { onChange } = renderEditor({ onAttachFiles });
      const textarea = screen.getByRole("textbox");
      fireEvent.paste(textarea, { clipboardData: { files: [png] } });
      expect(onAttachFiles).toHaveBeenCalledWith([png]);
      expect(onChange).not.toHaveBeenCalled();
    });

    it("pasting plain text does not call onAttachFiles", () => {
      const onAttachFiles = jest.fn();
      renderEditor({ onAttachFiles });
      fireEvent.paste(screen.getByRole("textbox"), { clipboardData: { files: [] } });
      expect(onAttachFiles).not.toHaveBeenCalled();
    });

    it("dropping files calls onAttachFiles with them", () => {
      const onAttachFiles = jest.fn();
      renderEditor({ onAttachFiles });
      fireEvent.drop(screen.getByRole("textbox"), {
        dataTransfer: { files: [png], types: ["Files"] },
      });
      expect(onAttachFiles).toHaveBeenCalledWith([png]);
    });

    it("renders attached files with a Remove button each", () => {
      const onRemoveAttachment = jest.fn();
      renderEditor({
        onAttachFiles: jest.fn(),
        attachments: [png],
        onRemoveAttachment,
      });
      expect(screen.getByText("pic.png")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Remove" }));
      expect(onRemoveAttachment).toHaveBeenCalledWith(0);
    });
  });
});
