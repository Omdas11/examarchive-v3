import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import { isAdmin } from "@/lib/roles";
import { listPaperRequests } from "@/lib/paper-requests";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import PaperRequestsClient from "./PaperRequestsClient";

export const metadata: Metadata = {
  title: "Paper Requests",
  description: "Paper requests from students — find the paper and email it to the address on file.",
  robots: { index: false, follow: false },
};

/**
 * /admin/paper-requests — moderator/founder only, same gate as
 * /admin/doubts-reports (isAdmin + redirect("/")). Requests newest
 * first, read from D1 via listPaperRequests; the status workflow goes
 * through PATCH /api/paper-requests/[id] in the client below.
 */
export default async function AdminPaperRequestsPage() {
  const user = await getServerUser();

  if (!user || !isAdmin(user.role)) {
    redirect("/");
  }

  const userName = user.name || user.username || "Scholar";
  const userInitials = userName.slice(0, 2).toUpperCase();

  let requests: Awaited<ReturnType<typeof listPaperRequests>> = [];
  try {
    const db = await getD1();
    requests = await listPaperRequests(db, { limit: 100 });
  } catch {
    requests = [];
  }

  return (
    <MainLayout
      title="Paper Requests"
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Admin", href: "/admin" },
        { label: "Paper Requests" },
      ]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user.role}
      isLoggedIn={true}
      userName={userName}
      userInitials={userInitials}
    >
      <section className="mx-auto px-4 py-10" style={{ maxWidth: "var(--max-w)" }}>
        <div className="mb-6">
          <h1 className="text-2xl font-bold">Paper requests</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--color-text-muted)" }}>
            Paper requests from students, newest first. Find the paper and
            email it to the address on file, then mark the request found or
            delivered.
          </p>
        </div>

        <PaperRequestsClient initialRequests={requests} />
      </section>
    </MainLayout>
  );
}
