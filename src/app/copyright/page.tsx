import type { Metadata } from "next";
import Link from "next/link";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import { getServerUser } from "@/lib/auth-cf";

export const metadata: Metadata = {
  title: "Sources, corrections and copyright",
  description: "How ExamArchive checks papers, prepares study aids and handles corrections and removal requests.",
  alternates: { canonical: "/copyright" },
};

export default async function CopyrightPage() {
  const user = await getServerUser();
  const userName = user ? user.name || user.username || "Scholar" : "";
  return (
    <MainLayout
      title="Sources and copyright"
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "Sources and copyright" }]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "student"}
      isLoggedIn={!!user}
      userName={userName}
      userInitials={userName.slice(0, 2).toUpperCase()}
    >
      <article className="mx-auto max-w-3xl [overflow-wrap:anywhere] space-y-8 px-5 py-10 text-sm leading-7">
        <h1 className="text-3xl font-bold leading-tight">Sources, corrections and copyright</h1>
        <section className="space-y-3">
          <h2 className="text-xl font-bold">What the verification badge covers</h2>
          <p>
            ExamArchive is a student project. We collect past papers from students and other
            archives. The badge means an administrator approved the paper for the archive.
            The source line identifies where we obtained a copy when that information is
            available. Neither implies university endorsement or permission to republish.
          </p>
          <p>
            Only submit material you have permission to share. Include its source and remove
            names, roll numbers and other personal information from scans.
          </p>
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-bold">How we prepare study materials</h2>
          <p>
            Our <Link prefetch={false} href="/guides" className="font-bold text-primary underline">study guides</Link>
            {" "}offer practice methods and examples. They are independent of the university.
            We use automated tools to transcribe scans, group questions and summarise marks.
            These steps can miss symbols, misread names or count optional parts separately.
            Check the scan for exact wording and use the current university syllabus for course requirements.
          </p>
          <p>
            For a correction, send the page link, the section or PDF page number and the
            corrected text, with a source if possible. This also helps us credit missing sources.
          </p>
          <a className="inline-block font-bold text-primary underline" href="mailto:contact@examarchive.dev?subject=Archive%20correction">
            Suggest a correction
          </a>
        </section>
        <section id="removal" className="space-y-3 rounded-2xl border border-outline-variant/20 bg-surface p-6">
          <h2 className="text-xl font-bold">Request removal</h2>
          <p>If you own the rights or represent the owner, email contact@examarchive.dev and include the following.</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>The ExamArchive link and the title, course code and year where applicable.</li>
            <li>The work you own and a public source or other evidence of your authority.</li>
            <li>What you want removed, why, and how we can contact you.</li>
          </ul>
          <p>
            Please omit identity documents and private student records. We review requests and
            remove material on a valid request from the rights holder.
          </p>
          <a className="inline-block font-bold text-primary underline" href="mailto:contact@examarchive.dev?subject=Copyright%20removal%20request">
            Email a removal request
          </a>
        </section>
        <Link href="/terms" prefetch={false} className="inline-block font-bold text-primary underline">Terms of use</Link>
      </article>
    </MainLayout>
  );
}
