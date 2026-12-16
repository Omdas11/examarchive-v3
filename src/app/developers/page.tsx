import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "AI Connector (MCP) — ExamArchive",
  description:
    "Connect ChatGPT or another AI assistant to ExamArchive: fetch a requested paper's syllabus, questions, related questions, and a one-time PDF link. Restricted, 1 request/minute, 10/day.",
};

export default function DevelopersPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-black">AI Connector (MCP)</h1>
      <p className="mt-3">
        Connect ChatGPT or another AI assistant to ExamArchive. Ask for an
        exact paper, for example: &ldquo;Get the syllabus and questions for
        PHYDSC301T 2025 from ExamArchive.&rdquo;
      </p>

      <h2 className="mt-8 text-xl font-bold">Connect in ChatGPT</h2>
      <ol className="mt-2 list-decimal space-y-1 pl-6">
        <li>Open ChatGPT Settings, then Connectors / Plugins.</li>
        <li>Choose Add custom MCP server.</li>
        <li>
          Enter the server URL: <code>https://examarchive.dev/mcp</code>
        </li>
        <li>Choose OAuth and sign in with your ExamArchive Google account.</li>
        <li>Approve the connection. Done.</li>
      </ol>

      <h2 className="mt-8 text-xl font-bold">Other AI clients</h2>
      <p className="mt-2">
        Create an API key in your <Link className="underline" href="/profile">profile</Link>{" "}
        and send it as <code>Authorization: Bearer YOUR_KEY</code> to{" "}
        <code>https://examarchive.dev/mcp</code> (Streamable HTTP, JSON-RPC).
        Keys expire in 90 days and can be revoked anytime.
      </p>

      <h2 className="mt-8 text-xl font-bold">Tools</h2>
      <ul className="mt-2 list-disc space-y-1 pl-6">
        <li><code>get_syllabus(paper_code)</code> — syllabus units for one paper.</li>
        <li><code>get_questions(paper_code, year)</code> — question text for one paper.</li>
        <li><code>get_related_questions(paper_code, year)</code> — up to 10 related questions.</li>
        <li><code>download_paper(paper_code, year)</code> — one-time PDF link.</li>
      </ul>

      <h2 className="mt-8 text-xl font-bold">Limits and fair use</h2>
      <ul className="mt-2 list-disc space-y-1 pl-6">
        <li><strong>1 request per minute, 10 requests per day</strong> per account, all tools combined. Resets midnight IST.</li>
        <li>Restricted access: only the requested paper&apos;s syllabus, questions, and related questions. No bulk download, no database browsing.</li>
        <li>Download links work <strong>once only</strong> and expire in 10 minutes.</li>
        <li>No personal data is shared with the AI assistant.</li>
        <li>Please credit ExamArchive when sharing material fetched this way.</li>
      </ul>
    </main>
  );
}
