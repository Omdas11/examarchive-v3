import type { Metadata } from "next";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { DEVELOPERS_MD } from "@/lib/developers-md";

export const metadata: Metadata = {
  title: "AI Connector (MCP) — ExamArchive",
  description:
    "Connect ChatGPT or another AI assistant to ExamArchive: fetch a requested paper's syllabus, questions, related questions, and a one-time PDF link. Restricted, 5 requests/minute, 100/day.",
};

/**
 * Human-readable docs. Rendered from the same Markdown served raw at
 * /developers.md, so the page and the AI-facing guide never drift.
 */
export default function DevelopersPage() {
  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl px-4 py-10">
      <p className="mb-4 text-sm" style={{ color: "var(--color-text-muted)" }}>
        Giving this guide to an AI assistant? Send it the raw Markdown:{" "}
        <a className="font-bold underline" href="/developers.md">
          examarchive.dev/developers.md
        </a>
      </p>
      <div className="card card-sm min-w-0 max-w-full p-4 [overflow-wrap:anywhere] sm:p-6">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          skipHtml
          components={{
            h1: ({ children }) => (
              <h1 className="text-2xl font-black sm:text-3xl">{children}</h1>
            ),
            h2: ({ children }) => (
              <h2 className="mt-8 text-xl font-bold">{children}</h2>
            ),
            h3: ({ children }) => (
              <h3 className="mt-6 text-base font-bold">{children}</h3>
            ),
            p: ({ children }) => (
              <p className="mt-3 leading-relaxed [overflow-wrap:anywhere]">{children}</p>
            ),
            ul: ({ children }) => (
              <ul className="mt-2 list-disc space-y-1 pl-6">{children}</ul>
            ),
            ol: ({ children }) => (
              <ol className="mt-2 list-decimal space-y-1 pl-6">{children}</ol>
            ),
            li: ({ children }) => (
              <li className="min-w-0 leading-relaxed [overflow-wrap:anywhere]">{children}</li>
            ),
            a: ({ href, children }) => (
              <a className="underline [overflow-wrap:anywhere]" href={href}>
                {children}
              </a>
            ),
            code: ({ children, className }) =>
              className ? (
                <code className="block max-w-full overflow-x-auto whitespace-pre rounded-[var(--radius-sm)] bg-black/5 p-3 text-xs dark:bg-white/10">
                  {children}
                </code>
              ) : (
                <code className="break-all rounded bg-black/5 px-1 py-0.5 text-[0.85em] dark:bg-white/10">
                  {children}
                </code>
              ),
            pre: ({ children }) => (
              <pre className="mt-3 max-w-full overflow-x-auto">{children}</pre>
            ),
            table: ({ children }) => (
              <div className="mt-3 max-w-full overflow-x-auto">
                <table className="w-full text-left text-sm">{children}</table>
              </div>
            ),
            th: ({ children }) => (
              <th className="border-b border-outline-variant/30 px-2 py-1.5 font-black">
                {children}
              </th>
            ),
            td: ({ children }) => (
              <td className="border-b border-outline-variant/10 px-2 py-1.5 align-top">
                {children}
              </td>
            ),
          }}
        >
          {DEVELOPERS_MD}
        </ReactMarkdown>
      </div>
    </main>
  );
}
