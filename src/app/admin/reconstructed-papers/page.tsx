import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth-cf";
import { isModerator } from "@/lib/roles";
import { getAllReconstructedPapers } from "@/lib/reconstructed-papers";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import ReconstructedPapersClient from "./ReconstructedPapersClient";

export const metadata: Metadata = {
  title: "Reconstructed Papers",
  description:
    "Clean, verified question papers rebuilt as markdown from the questions database. Admin only.",
  robots: { index: false, follow: false },
};

export default async function AdminReconstructedPapersPage() {
  const user = await getServerUser();
  if (!user || !isModerator(user.role)) {
    redirect("/");
  }

  const papers = await getAllReconstructedPapers();

  // Filter options, computed from the seeded papers (same shape as Browse).
  const yearSet = new Set<number>();
  const deptSet = new Set<string>();
  const typeSet = new Set<string>();
  const semesterSet = new Set<string>();
  for (const p of papers) {
    yearSet.add(p.year);
    if (p.subject) deptSet.add(p.subject);
    if (p.paper_type) typeSet.add(p.paper_type);
    if (p.semester) semesterSet.add(p.semester);
  }
  const availableYears = [...yearSet].sort((a, b) => b - a);
  const availableDepartments = [...deptSet].sort();
  const availablePaperTypes = [...typeSet].sort();
  const availableSemesters = [...semesterSet].sort((a, b) => {
    const na = parseInt(a, 10);
    const nb = parseInt(b, 10);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    return a.localeCompare(b);
  });
  const withOriginalPdf = papers.filter((p) => p.original_pdf_url).length;

  const userName = user.name || user.username || "Admin";
  const userInitials = userName.slice(0, 2).toUpperCase();

  return (
    <MainLayout
      title="Reconstructed Papers"
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Admin", href: "/admin" },
        { label: "Reconstructed Papers" },
      ]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user.role}
      isLoggedIn={true}
      userName={userName}
      userInitials={userInitials}
    >
      <section className="mx-auto px-6 py-6" style={{ maxWidth: "var(--max-w)" }}>
        <div className="rounded-[var(--radius-sm)] bg-surface px-6 py-5 shadow-lift border border-outline-variant/10 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-primary opacity-5 rounded-full -mr-10 -mt-10 blur-2xl" />
          <h1 className="text-2xl font-black text-on-surface tracking-tight">
            Reconstructed Papers
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm font-medium text-on-surface-variant/80">
            {papers.length} clean papers rebuilt as markdown from the verified
            questions database. {withOriginalPdf} have their original PDF
            linked. Admin only — no human check on the original PDF links.
          </p>
        </div>

        <div className="mt-6 rounded-[var(--radius-sm)] bg-surface p-6 shadow-ambient border border-outline-variant/5">
          <ReconstructedPapersClient
            initialPapers={papers}
            availableYears={availableYears}
            availableDepartments={availableDepartments}
            availablePaperTypes={availablePaperTypes}
            availableSemesters={availableSemesters}
          />
        </div>
      </section>
    </MainLayout>
  );
}
