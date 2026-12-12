import { getServerUser } from "@/lib/auth-cf";
import { hasAiNotesAccess } from "@/lib/ai-access";
import { AI_NOTES_MAINTENANCE } from "@/lib/site-flags";
import type { Metadata } from "next";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import AIContentClient from "./AIContentClient";

export const metadata: Metadata = {
  title: "AI Notes",
  description:
    "AI Notes is an experimental, supporter-exclusive feature in early access, launching 1 Jan 2027. Papers and syllabus stay free for everyone.",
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
  // Maintenance gate — independent of the supporter gate below.
  const underMaintenance = AI_NOTES_MAINTENANCE && !isFounder;
  // Supporter gate (2026-12-12): generation is for Supporters plus
  // founder/admin. Early access now, launching 1 Jan 2027.
  const canGenerate = !underMaintenance && !!user && (await hasAiNotesAccess(user));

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
      ) : !canGenerate ? (
        <div className="mx-auto max-w-2xl rounded-2xl border border-amber-500/40 bg-amber-500/10 p-6">
          <p className="text-xs font-bold uppercase tracking-wide text-amber-800 dark:text-amber-200">
            Supporter exclusive · Experimental · Early access
          </p>
          <h2 className="mt-2 text-xl font-bold">
            AI Notes is for Supporters — launching 1 Jan 2027
          </h2>
          <p className="mt-2 text-sm text-on-surface-variant">
            Generate exam-ready notes or a solved past-year paper as a PDF,
            grounded on your syllabus and the real question papers. AI Notes
            is an experimental feature in early access for Supporters, ahead
            of its 1 Jan 2027 launch.
          </p>
          <p className="mt-2 text-sm text-on-surface-variant">
            Question papers and the syllabus stay free for everyone, always.
            Support ExamArchive to unlock AI Notes early and keep the site
            free for students.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href="/store"
              className="btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
            >
              Become a Supporter — Rs 29/month
            </a>
            <a
              href="/maintenance-cost"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-outline-variant/40 px-5 py-2.5 text-sm font-semibold"
            >
              Support ExamArchive
            </a>
            {!user ? (
              <a
                href="/login?redirect=/ai-content"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-outline-variant/40 px-5 py-2.5 text-sm font-semibold"
              >
                Sign in
              </a>
            ) : null}
          </div>
        </div>
      ) : (
        <AIContentClient isLoggedIn />
      )}
    </MainLayout>
  );
}
