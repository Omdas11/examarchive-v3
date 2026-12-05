import { getServerUser } from "@/lib/auth-cf";
import { getAiAccessStatus } from "@/lib/ai-access";
import { AI_NOTES_MAINTENANCE } from "@/lib/site-flags";
import type { Metadata } from "next";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import AiNotesRequestAccess from "@/components/AiNotesRequestAccess";
import AIContentClient from "./AIContentClient";

export const metadata: Metadata = {
  title: "AI Notes",
  description:
    "Generate AI-powered study notes or a solved question paper as a PDF — 5 Tickets per paper, grounded on your syllabus and past-year questions.",
  keywords: [
    "AI study notes",
    "exam revision generator",
    "paper code notes",
    "ExamArchive AI",
  ],
  alternates: { canonical: "/ai-content" },
  openGraph: {
    title: "AI Notes | ExamArchive",
    description:
      "Create detailed revision notes with syllabus-aware context and structured exam preparation output.",
    url: "https://www.examarchive.dev/ai-content",
    type: "website",
  },
  robots: { index: false, follow: false },
};

export default async function AIContentPage() {
  const user = await getServerUser();
  const userName = user ? user.name || user.username || "Scholar" : "";
  const userInitials = userName ? userName.slice(0, 2).toUpperCase() : "";
  const isFounder = user?.role === "founder";
  // Maintenance gate — independent of the approval gate below. While the
  // flag is on, everyone except the founder sees the notice. When the
  // deploy agent flips the flag off, approved users get the form and
  // unapproved users still get Request Access.
  const underMaintenance = AI_NOTES_MAINTENANCE && !isFounder;
  // Approval gate — independent of maintenance. getAiAccessStatus returns
  // 'approved' for the founder, so the founder always reaches the form.
  const access = !underMaintenance && user ? await getAiAccessStatus(user) : "none";
  const canGenerate = !!user && access === "approved";

  return (
    <MainLayout
      title={
        <>
          AI Notes{" "}
          <span className="ml-1 inline-flex -translate-y-0.5 items-center rounded-full bg-amber-500/15 px-2 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
            Experimental
          </span>
        </>
      }
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "AI Notes" }]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "student"}
      isLoggedIn={!!user}
      userName={userName}
      userInitials={userInitials}
    >
      {underMaintenance ? (
        <div className="mx-auto max-w-2xl rounded-lg border border-amber-200 bg-amber-50 p-6 text-center dark:border-amber-900/60 dark:bg-amber-950/40">
          <h2 className="text-xl font-bold text-amber-900 dark:text-amber-200">
            AI Notes is under maintenance
          </h2>
          <p className="mt-2 text-sm text-amber-800 dark:text-amber-300">
            We are upgrading AI Notes with real question papers and syllabus
            content, so the notes match your actual exams. Check back soon.
          </p>
        </div>
      ) : !user ? (
        <div className="mx-auto max-w-2xl rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5">
          <p className="text-sm font-semibold text-amber-800 dark:text-amber-200">
            Sign in to use AI Notes
          </p>
          <p className="mt-1 text-sm text-on-surface-variant">
            You need a free ExamArchive account to generate notes — 5 Tickets
            per paper, grounded on your syllabus and past-year questions.
          </p>
          <a
            href="/login?redirect=/ai-content"
            className="btn-primary mt-3 inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            Sign in with Google
          </a>
        </div>
      ) : !canGenerate ? (
        <div className="mx-auto max-w-2xl">
          <AiNotesRequestAccess initialStatus={access} isLoggedIn />
        </div>
      ) : (
        <AIContentClient isLoggedIn />
      )}
    </MainLayout>
  );
}
