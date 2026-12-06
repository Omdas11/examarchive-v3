import type { Metadata } from "next";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { getServerUser } from "@/lib/auth-cf";
import { isModerator } from "@/lib/roles";
import { getReconstructedPaper } from "@/lib/reconstructed-papers";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import ReconstructedPaperView from "../ReconstructedPaperView";
import { PAPER_TYPE_COLORS } from "@/components/PaperCard";

export const metadata: Metadata = {
  title: "Reconstructed Paper",
  description: "Clean, verified question paper rebuilt as markdown. Admin only.",
  robots: { index: false, follow: false },
};

/** Strip the YAML frontmatter block so the renderer shows the paper, not the metadata.
 * NOTE: `.` cannot cross newlines without the `s` flag (rejected by this
 * tsconfig, TS1501), so the character class `[\s\S]` is used instead —
 * the old `/^---\n.*?\n---\n/` only matched a one-line frontmatter block
 * and left multi-line frontmatter in place. */
function stripFrontmatter(md: string): string {
  return md.replace(/^---\n[\s\S]*?\n---\n/, "");
}

export default async function AdminReconstructedPaperDetailPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const user = await getServerUser();
  if (!user || !isModerator(user.role)) {
    redirect("/");
  }

  const { code } = await params;
  const paper = await getReconstructedPaper(decodeURIComponent(code));
  if (!paper) {
    notFound();
  }

  const userName = user.name || user.username || "Admin";
  const userInitials = userName.slice(0, 2).toUpperCase();
  const typeColor = paper.paper_type ? PAPER_TYPE_COLORS[paper.paper_type] : null;
  const body = stripFrontmatter(paper.md_content);

  return (
    <MainLayout
      title={paper.title}
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Admin", href: "/admin" },
        { label: "Reconstructed Papers", href: "/admin/reconstructed-papers" },
        { label: paper.paper_code },
      ]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user.role}
      isLoggedIn={true}
      userName={userName}
      userInitials={userInitials}
    >
      <section className="mx-auto px-6 py-6" style={{ maxWidth: "var(--max-w)" }}>
        <div className="rounded-[var(--radius-sm)] bg-surface px-6 py-5 shadow-lift border border-outline-variant/10">
          <div className="flex flex-wrap items-center gap-2">
            {paper.paper_type && typeColor && (
              <span
                className="rounded-full px-2.5 py-0.5 text-xs font-bold"
                style={{ background: typeColor.bg, color: typeColor.text }}
              >
                {paper.paper_type}
              </span>
            )}
            <span className="text-sm font-semibold text-on-surface-variant">
              {paper.subject} · {paper.year} · Sem {paper.semester}
              {paper.full_marks != null && ` · ${paper.full_marks} marks`}
              {` · ${paper.question_count} questions`}
            </span>
          </div>
          <h1 className="mt-2 text-2xl font-black text-on-surface tracking-tight">
            {paper.title}
          </h1>
          <p className="mt-0.5 font-mono text-base font-semibold text-primary">
            {paper.paper_code}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {paper.original_pdf_url ? (
              <a
                href={paper.original_pdf_url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-on-primary hover:opacity-90"
              >
                Open original PDF
              </a>
            ) : (
              <span className="rounded-full border border-outline-variant/20 px-5 py-2.5 text-sm font-semibold text-on-surface-variant/60">
                No original PDF linked
              </span>
            )}
            <Link
              href="/admin/reconstructed-papers"
              className="rounded-full border border-outline-variant/30 px-5 py-2.5 text-sm font-bold text-on-surface hover:bg-surface-container"
            >
              Back to list
            </Link>
          </div>
          <p className="mt-3 text-xs text-on-surface-variant">
            Rebuilt from the verified questions database. The original PDF
            opens directly — no human check on admin pages.
          </p>
        </div>

        <div className="mt-6">
          <ReconstructedPaperView markdown={body} />
        </div>
      </section>
    </MainLayout>
  );
}
