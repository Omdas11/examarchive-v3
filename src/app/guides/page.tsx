import type { Metadata } from "next";
import { getServerUser } from "@/lib/auth-cf";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import Link from "next/link";
import { ALL_GUIDES } from "@/lib/guides";

export const metadata: Metadata = {
  title: "Study Guides",
  description:
    "Practise Assam University past papers with worked examples, revision methods and subject guides for all 13 HGC departments and environmental studies.",
  alternates: { canonical: "/guides" },
};

export default async function GuidesPage() {
  const user = await getServerUser();
  const userName = user ? (user.name || user.username || "Scholar") : "";
  const userInitials = userName ? userName.slice(0, 2).toUpperCase() : "";
  return (
    <MainLayout
      title="Study Guides"
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "Study Guides" }]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "student"}
      isLoggedIn={!!user}
      userName={userName}
      userInitials={userInitials}
    >
    <section className="mx-auto px-4 py-10" style={{ maxWidth: "var(--max-w)" }}>
      <h1 className="text-2xl font-bold">Study Guides</h1>
      <p className="mt-2 text-sm leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
        Choose a subject, work through an example, then try the same method on a past paper.
        Check your current syllabus before planning revision.
      </p>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {ALL_GUIDES.map((g) => (
          <Link prefetch={false}
            key={g.slug}
            href={`/guides/${g.slug}`}
            className="ea-link-card rounded-3xl border border-outline-variant/10 bg-surface p-6 hover:shadow-lg transition-shadow"
          >
            <p className="text-[11px] font-black uppercase tracking-widest" style={{ color: "var(--color-primary)" }}>
              {g.department}
            </p>
            <h2 className="mt-2 text-base font-bold leading-snug">{g.title}</h2>
            <p className="mt-2 text-sm leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
              {g.excerpt}
            </p>
            <span className="mt-4 inline-block text-sm font-bold text-primary">Read guide →</span>
          </Link>
        ))}
      </div>
    </section>
    </MainLayout>
  );
}
