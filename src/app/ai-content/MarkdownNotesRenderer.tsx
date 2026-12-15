"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
// KaTeX styles ship with this renderer only, not in the root layout —
// see the note in src/app/layout.tsx.
import "katex/dist/katex.min.css";

interface MarkdownNotesRendererProps {
  markdown: string;
  emptyFallback?: React.ReactNode;
}

export default function MarkdownNotesRenderer({
  markdown,
  emptyFallback,
}: MarkdownNotesRendererProps) {
  if (!markdown) {
    return <>{emptyFallback ?? null}</>;
  }

  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[rehypeKatex]}
      skipHtml
    >
      {markdown}
    </ReactMarkdown>
  );
}
