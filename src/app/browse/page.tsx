import type { Metadata } from "next";
import type { Paper } from "@/types";
import { getAllApprovedPapers } from "@/lib/papers-cache";
import { paginateBrowsePapers, parseBrowseFilters } from "@/lib/browse-papers";
import { getServerUser } from "@/lib/auth-cf";
import { isModerator } from "@/lib/roles";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import BrowseClient from "./BrowseClient";

export const metadata: Metadata = {
  title: "Browse by Course, Year, Semester",
  description:
    "Browse and filter past exam question papers by university, course code, semester, paper type, and year on ExamArchive.",
  keywords: [
    "browse question papers",
    "past exam papers",
    "course code papers",
    "FYUGP papers",
    "ExamArchive browse",
  ],
  alternates: { canonical: "/browse" },
  openGraph: {
    title: "Browse | ExamArchive",
    description:
      "Find verified past exam papers using filters for course code, university, semester, and year.",
    url: "https://examarchive.dev/browse",
    type: "website",
  },
};

interface BrowsePageProps {
  searchParams: Promise<{
    q?: string;
    search?: string;
    department?: string;
    year?: string;
    semester?: string;
    programme?: string;
    type?: string;
    sort?: string;
    page?: string;
    university?: string;
  }>;
}

export default async function BrowsePage({ searchParams }: BrowsePageProps) {
  const sp = await searchParams;
  const { department, year, programme } = sp;
  const q = sp.q ?? sp.search;
  const semester = sp.semester;
  const user = await getServerUser();
  const userName = user?.name || "Guest";
  const userInitials = user ? userName.substring(0, 2).toUpperCase() : "";
  const isAdmin = user ? isModerator(user.role) : false;

  let papers: Paper[] = [];
  try {
    // Shared cache: one 615-read fetch per day for all paper-list pages.
    papers = await getAllApprovedPapers();
  } catch (err) {
    console.error("[browse] Failed to fetch approved papers:", err);
    return <main className="mx-auto max-w-lg p-8" role="alert">
      <h1>Browse question papers</h1>
      <p>We couldn’t load the papers. <a href="/browse" className="underline">Try again</a></p>
    </main>;
  }

  // Compute distinct years, streams, paper types, universities, and semesters from the fetched papers
  const yearSet = new Set<number>();
  const streamSet = new Set<string>();
  const paperTypeSet = new Set<string>();
  const universitySet = new Set<string>();
  const semesterSet = new Set<string>();
  for (const p of papers) {
    if (p.year) yearSet.add(p.year);
    if (p.department) {
      // One chip per department. Collapsing by keyword ("SCIENCE",
      // "ARTS", "COMMERCE") hid Political Science and Library Science
      // inside a generic SCIENCE chip with no way to pick them.
      streamSet.add(p.department.toUpperCase());
    }
    if (p.paper_type) paperTypeSet.add(p.paper_type);
    if (p.institute) universitySet.add(p.institute);
    if (p.semester) semesterSet.add(p.semester);
  }
  const availableYears = [...yearSet].sort((a, b) => b - a);
  const availableStreams = [...streamSet].sort();
  const availablePaperTypes = [...paperTypeSet].sort();
  const availableUniversities = [...universitySet].sort();
  const availableSemesters = [...semesterSet].sort((a, b) => {
    const na = parseInt(a, 10);
    const nb = parseInt(b, 10);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    return a.localeCompare(b);
  });

  // HGC/FYUGP focus: when papers from Haflong Government College exist in the
  // archive, default the browse view to them so students land on relevant content.
  const defaultUniversity =
    availableUniversities.find((u) => u.toLowerCase().includes("haflong")) ?? null;

  const university = availableUniversities.find(u => u === sp.university) ?? defaultUniversity;

  // Normalize semester URL param: "4" → "4th" to match stored values
  let normalizedSemester: string | null = null;
  if (semester) {
    const num = parseInt(semester, 10);
    if (!Number.isNaN(num) && String(num) === semester.trim()) {
      const suffix = num === 1 ? "st" : num === 2 ? "nd" : num === 3 ? "rd" : "th";
      const candidate = `${num}${suffix}`;
      normalizedSemester = availableSemesters.includes(candidate) ? candidate : semester;
    } else {
      normalizedSemester = semester;
    }
  }

  // Server-side pagination: only the first 24-paper slice ships in the
  // HTML (was all ~661 papers, ~541 KB). BrowseClient fetches further
  // slices from /api/browse using the same shared filter logic.
  const filters = parseBrowseFilters(sp);
  const initial = paginateBrowsePapers(papers, {
    ...filters,
    q: q ?? "",
    department: department ? department.toUpperCase() : null,
    year: year ? parseInt(year, 10) : null,
    semester: normalizedSemester,
    programme: programme ?? "ALL",
    university,
    coursePrefs: null,
  });

  return (
    <MainLayout
      title="Browse Papers"
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "Browse" }]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "guest"}
      isLoggedIn={!!user}
      userName={userName}
      userInitials={userInitials}
    >
      <section className="mx-auto w-full px-3 py-4 sm:px-6" style={{ maxWidth: "var(--max-w)" }}>
        <div className="rounded-[var(--radius-sm)] bg-surface px-4 py-3 shadow-lift border border-outline-variant/10 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-primary opacity-5 rounded-full -mr-10 -mt-10 blur-2xl" />
          <h1 className="text-2xl font-black text-on-surface tracking-tight">Browse question papers</h1>
          <p className="mt-1.5 max-w-2xl text-sm font-medium text-on-surface-variant">
            Free PDFs, no sign-in required.
          </p>
        </div>

        <div className="mt-3 rounded-[var(--radius-sm)] bg-surface p-3 sm:p-6 shadow-ambient border border-outline-variant/5">
          <BrowseClient
            key={JSON.stringify(sp)}
            isLoggedIn={!!user}
            initialPapers={initial.papers}
            initialTotal={initial.total}
            initialPage={initial.page}
            initialSort={filters.sort ?? "newest"}
            initialPaperType={filters.paperType ?? null}
            availableYears={availableYears}
            availableStreams={availableStreams}
            availablePaperTypes={availablePaperTypes}
            availableUniversities={availableUniversities}
            availableSemesters={availableSemesters}
            defaultUniversity={defaultUniversity}
            initialUniversity={university}
            isAdmin={isAdmin}
            initialSearch={q ?? ""}
            initialDepartment={department ?? null}
            initialYear={year ? parseInt(year, 10) : null}
            initialSemester={normalizedSemester}
            initialProgramme={programme ?? "ALL"}
          />
        </div>
      </section>
    </MainLayout>
  );
}
