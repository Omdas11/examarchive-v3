"use client";

import dynamic from "next/dynamic";

/**
 * Question cards, rendered client-side only.
 *
 * ReconstructedPaperView pulls in react-markdown + remark-math +
 * rehype-katex (~256 KB KaTeX) and runs the full markdown pipeline.
 * When it was statically imported into the paper page, that whole stack
 * was evaluated on every paper-page server render (HTML navigations AND
 * RSC client-side navigations, which bypass the guest HTML cache), and
 * paper pages became the top "Worker exceeded CPU time limit" hotspot
 * (Observability, 19:43 IST 10 Dec 2026). Loading it with ssr: false
 * keeps KaTeX out of the paper route's server bundle entirely; the
 * cards render in the browser after hydration.
 *
 * The Questions header, marks/duration chips, overview, and unit-wise
 * breakdown stay server-rendered in the paper page (cheap, and they
 * keep the page's SEO content). Googlebot renders JavaScript, so the
 * question text is still indexed; a 503 (which is what the server
 * render kept producing) is far worse for indexing than client-rendered
 * content.
 */
const ReconstructedPaperView = dynamic(
  () => import("@/app/admin/reconstructed-papers/ReconstructedPaperView"),
  {
    ssr: false,
    loading: () => (
      <p
        className="text-sm"
        style={{ color: "var(--color-text-muted)" }}
      >
        Loading questions…
      </p>
    ),
  },
);

export default function QuestionCards({ markdown }: { markdown: string }) {
  return <ReconstructedPaperView markdown={markdown} variant="cards" />;
}
