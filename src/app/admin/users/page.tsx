import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth-cf";
import { isModerator } from "@/lib/roles";
import { getD1 } from "@/lib/d1";
import Link from "next/link";
import { directoryQuery, directoryUser, pageSize, type Params } from "./directory";
import UsersTable from "./UsersTable";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";

export const metadata: Metadata = {
  title: "User Management",
  description: "Manage users and roles.",
  robots: { index: false, follow: false },
};

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await getServerUser();

  if (!user || !isModerator(user.role)) {
    redirect("/");
  }

  const query = directoryQuery(await searchParams, user.role === "founder");
  const { page, q, view, sort, role, semester } = query;
  const pageLink = (n: number) => "/admin/users?" + new URLSearchParams({ q, view, sort, role, semester, page: String(n) });
  let rows: Record<string, unknown>[] = [];
  try {
    const db = await getD1();
    rows = (await db.prepare(query.sql).bind(...query.binds).all<Record<string, unknown>>()).results;
  } catch {
    return <main className="mx-auto max-w-lg p-8" role="alert">
      <h1>User management</h1>
      <p>Account data is temporarily unavailable. <a href={pageLink(page)} className="underline">Try again</a></p>
    </main>;
  }
  const summary = rows[0];
  const total = Number(summary.matched);
  const users = rows.filter(row => row.id).map(directoryUser);
  const pages = Math.max(1, Math.ceil(total/pageSize));
  if (page > pages) redirect(pageLink(pages));
  const cards = [
    ["Registered", "registered", "all"], ["Joined · 7d", "joined7", "recent"],
    ["Active · 7d", "active7", "active"], ["Active · 30d", "active30", "month"],
    ["Pending flags", "waiting", "pending"],
  ];
  const userName = user.name || user.username || "Scholar";
  const userInitials = userName.slice(0, 2).toUpperCase();

  return (
    <MainLayout
      title="User Management"
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Admin", href: "/admin" },
        { label: "Users" },
      ]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user.role}
      isLoggedIn={true}
      userName={userName}
      userInitials={userInitials}
    >
    <section className="mx-auto w-full min-w-0 px-4 py-6" style={{ maxWidth: "var(--max-w)" }}>
      <div className="mb-6">
        <h1 className="text-2xl font-bold">User Management</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--color-text-muted)" }}>
          Activity counts signed-in study pages and paper PDF responses by calendar day in India.
          Visits to the sign-in page alone do not count. Flags refer to D1 content checks only.
        </p>
      </div>
      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {cards.map(([label, key, value]) => (
          <Link key={key} prefetch={false} href={`/admin/users?view=${value}`} className="rounded-xl border p-3 text-sm hover:underline">
            {label}<strong className="block text-xl">{Number(summary[key] ?? 0)}</strong>
          </Link>
        ))}
      </div>
      <form key={pageLink(page)} action="/admin/users" className="flex flex-wrap items-center gap-2">
        <input className="input-field min-w-0 sm:max-w-xs" type="search" name="q" maxLength={100}
          aria-label="Search users" defaultValue={q} placeholder="Name, username, ID or course" />
        <select className="input-field sm:max-w-48" name="view" aria-label="Activity filter" defaultValue={view}>
          <option value="all">All accounts</option>
          <option value="recent">Joined in 7 days</option><option value="active">Active in 7 days</option>
          <option value="month">Active in 30 days</option><option value="inactive">Inactive for 30 days</option>
          <option value="unknown">No activity recorded</option><option value="missing">Missing setup</option>
          <option value="pending">Pending flags</option>
        </select>
        <select className="input-field sm:max-w-48" name="role" aria-label="Role" defaultValue={role}>
          <option value="">All roles</option>
          {["student","contributor","specialist","verification_admin","subject_admin","moderator","founder"].map(r =>
            <option key={r} value={r}>{r.replaceAll("_"," ")}</option>)}
        </select>
        <select className="input-field sm:max-w-48" name="semester" aria-label="Semester" defaultValue={semester}>
          <option value="">All semesters</option>
          {[1,2,3,4,5,6,7,8].map(n => <option key={n} value={n}>Semester {n}</option>)}
        </select>
        <select className="input-field sm:max-w-48" name="sort" aria-label="Sort accounts" defaultValue={sort}>
          <option value="joined">Newest accounts</option><option value="oldest">Oldest accounts</option>
          <option value="name">Name</option><option value="seen">Last active</option>
          <option value="days">Most active days</option><option value="pending">Most pending flags</option>
          <option value="xp">Highest XP</option>
        </select>
        <button type="submit" className="btn-primary px-4 py-2">Apply</button>
        <Link className="p-2 underline" href="/admin/users">Reset</Link>
      </form>
      <nav aria-label="User pages" className="my-4 flex flex-wrap items-center gap-4">
        <span>{total ? `${(page-1)*pageSize+1}–${(page-1)*pageSize+users.length} of ${total}` : "No matching accounts"}</span>
        {page > 1 && <Link prefetch={false} className="underline" href={pageLink(page-1)}>Previous</Link>}
        {page < pages && <Link prefetch={false} className="underline" href={pageLink(page+1)}>Next</Link>}
      </nav>
      <UsersTable key={pageLink(page)}
        users={users}
        currentAdminId={user.id}
        currentAdminRole={user.role}
      />
    </section>
    </MainLayout>
  );
}
