import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth-cf";
import { isAdmin } from "@/lib/roles";
import { listAiAccessRequests } from "@/lib/ai-access";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import AiAccessClient from "./AiAccessClient";

export const metadata: Metadata = {
  title: "AI Notes Access Requests",
  description: "Approve or deny AI Notes access requests.",
  robots: { index: false, follow: false },
};

/**
 * /admin/ai-access — founder/admin only (isAdmin = moderator role and
 * above, same gate as /admin/verifications). Lists every row of
 * `ai_notes_access_requests` with the pending count at a glance; Approve
 * / Deny per row go through the `decideAiAccessRequest` server action.
 */
export default async function AdminAiAccessPage() {
  const user = await getServerUser();

  if (!user || !isAdmin(user.role)) {
    redirect("/");
  }

  const requests = await listAiAccessRequests();
  const pendingCount = requests.filter((r) => r.status === "pending").length;
  const userName = user.name || user.username || "Scholar";
  const userInitials = userName.slice(0, 2).toUpperCase();

  return (
    <MainLayout
      title="AI Notes Access Requests"
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Admin", href: "/admin" },
        { label: "AI Notes Access" },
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
          <h1 className="text-2xl font-bold">AI Notes access requests</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--color-text-muted)" }}>
            Historical record only. Since 12 Dec 2026 AI Notes generation
            is supporter-exclusive (early access, launching 1 Jan 2027);
            approving a request here no longer grants generation.
            {pendingCount > 0
              ? ` ${pendingCount} request${pendingCount !== 1 ? "s are" : " is"} waiting for a decision.`
              : " No requests are waiting for a decision."}
          </p>
        </div>

        <AiAccessClient initialRequests={requests} />
      </section>
    </MainLayout>
  );
}
