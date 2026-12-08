import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import { isAdmin } from "@/lib/roles";
import { listDoubtsReports } from "@/lib/doubts";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import DoubtsReportsClient from "./DoubtsReportsClient";

export const metadata: Metadata = {
  title: "Doubts Reports",
  description: "Moderate reported doubts questions and answers.",
  robots: { index: false, follow: false },
};

/**
 * /admin/doubts-reports — moderator/founder only, same gate as
 * /admin/ai-access (isAdmin + redirect("/")). Reports newest first,
 * read from D1 via listDoubtsReports; triage goes through
 * PATCH /api/doubts/reports/[id] in the client below.
 *
 * The lib's DoubtReport carries no reporter name and no question id
 * for answer targets, so both are resolved here with two small D1
 * lookups and passed to the client as maps.
 */
export default async function AdminDoubtsReportsPage() {
  const user = await getServerUser();

  if (!user || !isAdmin(user.role)) {
    redirect("/");
  }

  const userName = user.name || user.username || "Scholar";
  const userInitials = userName.slice(0, 2).toUpperCase();

  let reports: Awaited<ReturnType<typeof listDoubtsReports>> = [];
  let reporterNames: Record<string, string> = {};
  let answerQuestionIds: Record<string, string> = {};
  try {
    const db = await getD1();
    reports = await listDoubtsReports(db, { limit: 100 });

    const personIds = Array.from(
      new Set([
        ...reports.map((r) => r.userId),
        ...reports.map((r) => r.reviewedBy).filter((v): v is string => v != null),
      ]),
    );
    if (personIds.length > 0) {
      const placeholders = personIds.map(() => "?").join(",");
      const { results } = await db
        .prepare(
          `SELECT id, display_name, name FROM users WHERE id IN (${placeholders})`,
        )
        .bind(...personIds)
        .all<{ id: string; display_name: string | null; name: string | null }>();
      for (const row of results ?? []) {
        reporterNames[row.id] = row.display_name || row.name || "Anonymous";
      }
    }

    const answerIds = reports
      .filter((r) => r.targetType === "answer")
      .map((r) => r.targetId);
    if (answerIds.length > 0) {
      const placeholders = answerIds.map(() => "?").join(",");
      const { results } = await db
        .prepare(
          `SELECT id, question_id FROM doubts_answers WHERE id IN (${placeholders})`,
        )
        .bind(...answerIds)
        .all<{ id: string; question_id: string }>();
      for (const row of results ?? []) {
        answerQuestionIds[row.id] = row.question_id;
      }
    }
  } catch {
    reports = [];
  }

  return (
    <MainLayout
      title="Doubts Reports"
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Admin", href: "/admin" },
        { label: "Doubts Reports" },
      ]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user.role}
      isLoggedIn={true}
      userName={userName}
      userInitials={userInitials}
    >
      <section className="mx-auto px-4 py-10" style={{ maxWidth: "var(--max-w)" }}>
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Doubts reports</h1>
            <p className="mt-1 text-sm" style={{ color: "var(--color-text-muted)" }}>
              Reports on doubt questions and answers, newest first. Mark a
              report reviewed once you have dealt with it, or dismiss it if
              there is nothing to act on.
            </p>
          </div>
          <a
            href="/admin/paper-requests"
            className="btn rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-semibold"
          >
            Paper requests →
          </a>
        </div>

        <DoubtsReportsClient
          initialReports={reports}
          reporterNames={reporterNames}
          answerQuestionIds={answerQuestionIds}
        />
      </section>
    </MainLayout>
  );
}
