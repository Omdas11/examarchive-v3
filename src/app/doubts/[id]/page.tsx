import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";
import { getDoubtsQuestion, isDoubtsModerator, listDoubtsAnswers } from "@/lib/doubts";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import DoubtsSignInPrompt from "../SignInPrompt";
import DoubtsThreadClient from "./DoubtsThreadClient";

export const metadata: Metadata = {
  title: "Doubt — ExamArchive",
  description: "Read a doubt and its answers on ExamArchive. Sign in to answer or vote.",
  robots: { index: false, follow: false },
};

/**
 * /doubts/[id] — signed-in only. Guests opening it directly get the
 * sign-in prompt (same /login?redirect= pattern as AI Notes); the
 * thread is never rendered to them. Signed-in users get the question
 * + answers read straight from D1 via the lib (no self-fetch);
 * voting / reporting / editing / deleting / answering go through the
 * /api/doubts/* routes in the client below.
 */
export default async function DoubtsThreadPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getServerUser();
  const userName = user ? user.name || user.username || "Scholar" : "";
  const userInitials = userName ? userName.slice(0, 2).toUpperCase() : "";

  return (
    <MainLayout
      title="Doubts"
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Doubts", href: "/doubts" },
        { label: "Thread" },
      ]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "student"}
      isLoggedIn={!!user}
      userName={userName}
      userInitials={userInitials}
    >
      <section className="mx-auto px-4 py-10" style={{ maxWidth: "var(--max-w)" }}>
        {!user ? (
          <DoubtsSignInPrompt
            redirect={`/doubts/${id}`}
            title="Sign in to read this doubt"
            body="You need a free ExamArchive account to read doubt threads, vote and post answers."
          />
        ) : (
          <ThreadBody id={id} userId={user.id} isModerator={isDoubtsModerator(user)} />
        )}
      </section>
    </MainLayout>
  );
}

async function ThreadBody({ id, userId, isModerator }: { id: string; userId: string; isModerator: boolean }) {
  let question: Awaited<ReturnType<typeof getDoubtsQuestion>>;
  let answers: Awaited<ReturnType<typeof listDoubtsAnswers>>;
  try {
    const db = await getD1();
    question = await getDoubtsQuestion(db, id);
    answers = question ? await listDoubtsAnswers(db, id) : [];
  } catch {
    question = null;
    answers = [];
  }
  if (!question) notFound();

  return (
    <DoubtsThreadClient
      question={question}
      initialAnswers={answers}
      currentUserId={userId}
      isModerator={isModerator}
    />
  );
}
