import type { Metadata } from "next";
import Link from "next/link";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import { getServerUser } from "@/lib/auth-cf";

export const metadata: Metadata = {
  title: "AI Notes for Supporters",
  description:
    "Ticket packs have stopped. AI Notes is a supporter-exclusive feature in early access, launching 1 Jan 2027.",
  robots: { index: false, follow: false },
};

export default async function ShopPage() {
  const user = await getServerUser().catch(() => null);
  const displayName = user?.name || user?.username || "Guest";
  return (
    <MainLayout
      title="AI Notes for Supporters"
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Supporters" }]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "student"}
      isLoggedIn={!!user}
      userName={displayName}
      userInitials={displayName.substring(0, 2).toUpperCase()}
    >
      <section className="mx-auto px-4 py-5 sm:py-8 space-y-4" style={{ maxWidth: "var(--max-w)" }}>
        <h1 className="text-2xl font-bold">Tickets have stopped</h1>
        <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>
          AI Notes is now an experimental, supporter-exclusive feature in
          early access, launching 1 Jan 2027. Question papers and the
          syllabus stay free for everyone.
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href="/store" className="btn-primary px-5 py-2.5 text-sm font-semibold">
            Become a Supporter — Rs 29/month
          </Link>
          <Link href="/maintenance-cost" className="px-5 py-2.5 text-sm font-semibold underline">
            Support ExamArchive
          </Link>
          <Link href="/ai-content" className="px-5 py-2.5 text-sm font-semibold underline">
            About AI Notes
          </Link>
        </div>
      </section>
    </MainLayout>
  );
}
