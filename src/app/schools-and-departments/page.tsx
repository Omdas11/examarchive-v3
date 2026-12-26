import type { Metadata } from "next";
import { getServerUser } from "@/lib/auth-cf";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import {
  SCHOOLS_AND_DEPARTMENTS,
  CAMPUS_DEPARTMENT_COUNT,
  CAMPUS_FYUG_COUNT,
  type CampusDepartment,
} from "@/lib/schools-departments";

export const metadata: Metadata = {
  title: "Schools and Departments, Assam University (Silchar Campus)",
  description:
    "All 16 schools and 41 departments of Assam University, Silchar Campus — from Languages and Physical Sciences to Triguna Sen School of Technology. FYUG syllabi live, campus departments covering soon.",
  alternates: { canonical: "/schools-and-departments" },
};

function DepartmentCard({ dept }: { dept: CampusDepartment }) {
  return (
    <article
      className="flex flex-col gap-2 rounded-lg border p-4"
      style={{ borderColor: "var(--color-border)", background: "var(--color-surface)" }}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="m-0 text-base font-bold leading-snug">{dept.name}</h3>
        {dept.fyug ? (
          dept.syllabusSlug ? (
            <a
              href={`/syllabus/${dept.syllabusSlug}`}
              className="shrink-0 rounded-full px-2.5 py-1 text-xs font-black text-white"
              style={{ background: "#047857" }}
            >
              FYUG syllabus available
            </a>
          ) : (
            <span
              className="shrink-0 rounded-full px-2.5 py-1 text-xs font-black text-white"
              style={{ background: "#047857" }}
            >
              FYUG syllabus available
            </span>
          )
        ) : (
          <span
            className="shrink-0 rounded-full px-2.5 py-1 text-xs font-black"
            style={{ color: "var(--notice-amber)", background: "color-mix(in srgb, #f59e0b 16%, var(--color-surface))" }}
          >
            Covering soon
          </span>
        )}
      </div>
      {dept.campusNote ? (
        <p className="m-0 flex items-center gap-1.5 text-xs" style={{ color: "var(--color-text-muted)" }}>
          <span className="material-symbols-outlined text-base" aria-hidden="true">
            location_on
          </span>
          {dept.campusNote}
        </p>
      ) : null}
      {dept.note ? (
        <p className="m-0 text-xs leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
          {dept.note}
        </p>
      ) : null}
      {dept.resources?.map((resource) => (
        <a
          key={resource.href}
          href={resource.href}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 text-xs font-semibold"
          style={{ color: "var(--color-primary)" }}
        >
          <span className="material-symbols-outlined text-base" aria-hidden="true">
            description
          </span>
          {resource.label}
          <span className="material-symbols-outlined text-sm" aria-hidden="true">
            open_in_new
          </span>
        </a>
      ))}
    </article>
  );
}

export default async function SchoolsAndDepartmentsPage() {
  const user = await getServerUser();
  const userName = user ? user.name || user.username || "Scholar" : "";
  const userInitials = userName ? userName.slice(0, 2).toUpperCase() : "";

  return (
    <MainLayout
      title="Schools and Departments"
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "Schools and Departments" }]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "student"}
      isLoggedIn={!!user}
      userName={userName}
      userInitials={userInitials}
    >
      <section className="mx-auto px-4 py-10" style={{ maxWidth: "var(--max-w)" }}>
        <h1 style={{ margin: "0 0 0.5rem" }}>
          Schools and Departments, Assam University (Silchar Campus)
        </h1>
        <p className="mt-0 max-w-2xl text-sm leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
          The university&apos;s own campus schools and departments — mostly
          postgraduate, plus professional courses like B.Tech, B.Pharm and
          BA LLB. ExamArchive covers the college FYUG departments first;
          these campus departments come next. Looking for the affiliated
          colleges instead? See{" "}
          <a href="/colleges" className="font-semibold underline">
            Colleges under Assam University
          </a>
          .
        </p>

        <div className="mt-5 flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold" style={{ color: "var(--color-primary)", background: "color-mix(in srgb, #059669 12%, var(--color-surface))" }}>
            <span className="material-symbols-outlined text-base" aria-hidden="true">account_balance</span>
            {SCHOOLS_AND_DEPARTMENTS.length} schools
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold" style={{ color: "var(--notice-blue)", background: "color-mix(in srgb, #0284c7 12%, var(--color-surface))" }}>
            <span className="material-symbols-outlined text-base" aria-hidden="true">domain</span>
            {CAMPUS_DEPARTMENT_COUNT} departments
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold" style={{ color: "var(--notice-purple)", background: "color-mix(in srgb, #7c3aed 12%, var(--color-surface))" }}>
            <span className="material-symbols-outlined text-base" aria-hidden="true">menu_book</span>
            {CAMPUS_FYUG_COUNT} already in college FYUG
          </span>
        </div>

        <div
          className="mt-6 flex items-start gap-3 rounded-lg border p-4"
          style={{ borderColor: "var(--color-border)", background: "var(--color-surface)" }}
        >
          <span className="material-symbols-outlined shrink-0" style={{ color: "var(--notice-amber)" }} aria-hidden="true">
            schedule
          </span>
          <p className="m-0 text-sm leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
            <span className="font-bold" style={{ color: "var(--color-text)" }}>Covering soon.</span>{" "}
            {CAMPUS_FYUG_COUNT} of these departments teach subjects already
            covered in the college FYUG syllabus. The other{" "}
            {CAMPUS_DEPARTMENT_COUNT - CAMPUS_FYUG_COUNT} — B.Tech, B.Pharm,
            Law, Social Work and the rest — will be covered after the college
            FYUG departments. If your department&apos;s papers are missing,{" "}
            <a href="/browse" className="font-semibold underline">request them from the Browse page</a>{" "}
            or <a href="/submit-paper" className="font-semibold underline">submit a paper</a>.
          </p>
        </div>

        {SCHOOLS_AND_DEPARTMENTS.map((school) => (
          <div key={school.name} className="mt-10">
            <h2 className="m-0 text-lg font-bold leading-snug">{school.name}</h2>
            <p className="mb-0 mt-1 text-xs" style={{ color: "var(--color-text-muted)" }}>
              {school.departments.length}{" "}
              {school.departments.length === 1 ? "department" : "departments"}
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {school.departments.map((dept) => (
                <DepartmentCard key={dept.name} dept={dept} />
              ))}
            </div>
          </div>
        ))}

        <p className="mt-8 text-xs leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
          School and department list: official Assam University Schools and
          Departments page (aus.ac.in), checked December 2026. Assamese and
          Anthropology sit at the Diphu Campus. Spotted a mistake? Tell us on
          the{" "}
          <a href="/contact" className="font-semibold underline">contact page</a>.
        </p>
      </section>
    </MainLayout>
  );
}
