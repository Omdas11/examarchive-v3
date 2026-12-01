import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Page not found | ExamArchive",
  description:
    "The page you are looking for does not exist on ExamArchive. Browse question papers instead.",
  robots: { index: false, follow: true },
};

/**
 * App Router 404 boundary. Without this file Next.js falls back to the
 * legacy Pages Router `/_error` page while prerendering `/404`, which
 * fails the production build. This is a plain Server Component: no
 * `next/document`, no `next/head`, no data fetching, so it prerenders
 * statically. It renders inside the root layout.
 */
export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-2xl flex-col items-center justify-center px-4 py-16 text-center">
      <p className="text-6xl font-extrabold text-emerald-700">404</p>
      <h1 className="mt-4 text-2xl font-bold">Page not found</h1>
      <p className="mt-2 text-base opacity-70">
        The page you are looking for does not exist or was moved. The paper
        you need is probably in the archive.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/"
          className="rounded-lg bg-emerald-700 px-5 py-2.5 font-semibold text-white hover:bg-emerald-800"
        >
          Go to homepage
        </Link>
        <Link
          href="/browse"
          className="rounded-lg border border-emerald-700 px-5 py-2.5 font-semibold text-emerald-700 hover:bg-emerald-50"
        >
          Browse papers
        </Link>
      </div>
    </main>
  );
}
