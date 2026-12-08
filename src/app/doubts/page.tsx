import type { Metadata } from "next";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import { listDoubtsQuestions } from "@/lib/doubts";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import DoubtsListClient from "./DoubtsListClient";

export const metadata: Metadata = {
  title: "Doubts — Ask & Answer",
  description:
    "Ask a doubt about a question paper or concept and get answers from fellow students and Muse AI. Sign in to read threads and answer.",
  alternates: { canonical: "/doubts" },
};

/**
 * /doubts — public list, newest first, read straight from D1 via
 * listDoubtsQuestions (no self-fetch). Guest peek rule: the newest
 * question is shown in full as a teaser; every card navigates to the
 * thread only for signed-in users — guests get the sign-in prompt
 * (DoubtsListClient, same /login?redirect= pattern as AI Notes).
 */
export default async function DoubtsPage() {
  const user = await getServerUser();
  const userName = user ? user.name || user.username || "Scholar" : "";
  const userInitials = userName ? userName.slice(0, 2).toUpperCase() : "";

  let questions: Awaited<ReturnType<typeof listDoubtsQuestions>> = [];
  try {
    const db = await getD1();
    questions = await listDoubtsQuestions(db, { limit: 21 });
  } catch {
    questions = [];
  }

  return (
    <MainLayout
      title="Doubts"
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "Doubts" }]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "student"}
      isLoggedIn={!!user}
      userName={userName}
      userInitials={userInitials}
    >
      <section className="mx-auto px-4 py-10" style={{ maxWidth: "var(--max-w)" }}>
        <h1 style={{ margin: "0 0 0.5rem" }}>Doubts</h1>
        <p className="mt-0 max-w-2xl text-sm leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
          Stuck on a question or a concept? Ask here — fellow students
          answer, and Muse AI answers open questions too. One question per
          10 minutes.
        </p>

        <div className="mt-6">
          <DoubtsListClient initialQuestions={questions} isLoggedIn={!!user} userEmail={user?.email ?? ""} />
        </div>
      </section>
    </MainLayout>
  );
}
