import type { Metadata } from "next";
import { getServerUser } from "@/lib/auth-cf";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import Link from "next/link";
import { getAllApprovedPapers } from "@/lib/papers-cache";
import { toPaper } from "@/types";
import PaperCard from "@/components/PaperCard";

const SITE_URL = "https://examarchive.dev";

export const metadata: Metadata = {
  title: "FYUG Question Papers — Assam University Past Papers (Free PDF Download)",
  description:
    "Download Assam University FYUG (Four-Year Undergraduate Programme) previous year question papers as free PDFs. NEP 2020 FYUGP papers — DSC, DSM, SEC, IDC, AEC, VAC — from Haflong Government College.",
  keywords: [
    "fyug past question paper",
    "fyug question papers",
    "assam university fyug question papers",
    "fyug previous year question papers",
    "nep fyug question paper pdf",
    "assam university fyug pyq",
  ],
  openGraph: {
    title: "FYUG Question Papers — Assam University | ExamArchive",
    description:
      "Free PDF downloads of Assam University FYUG previous year question papers (NEP 2020).",
    url: `${SITE_URL}/fyug-question-papers`,
    type: "website",
  },
  alternates: { canonical: `${SITE_URL}/fyug-question-papers` },
};

const FAQS = [
  {
    q: "What is FYUG?",
    a: "FYUG stands for Four-Year Undergraduate Programme, introduced under NEP 2020. Assam University adopted FYUG from the 2022–23 academic session, replacing the CBCS pattern for new admissions.",
  },
  {
    q: "How do I identify a FYUG question paper by its code?",
    a: "FYUG paper codes follow the pattern Subject+Type+Number, e.g. PHYDSC101T (Physics DSC, semester 1), BNGSEC401T (Bengali SEC, semester 4). The middle digits encode the semester: 101–109 = sem 1, 201–209 = sem 2, and so on.",
  },
  {
    q: "Are these FYUG papers free to download?",
    a: "Yes. Every paper on ExamArchive is a free PDF download — no login required to download.",
  },
  {
    q: "Which colleges do these FYUG papers come from?",
    a: "ExamArchive is starting with Haflong Government College (affiliated to Assam University, Silchar). More colleges will be added over time.",
  },
];

export default async function FyugQuestionPapersPage() {
  const user = await getServerUser();
  const userName = user ? (user.name || user.username || "Scholar") : "";
  const userInitials = userName ? userName.slice(0, 2).toUpperCase() : "";
  let papers: ReturnType<typeof toPaper>[] = [];
  try {
    // Shared cache (one 615-read fetch per day for all paper-list pages).
    const allPapers = await getAllApprovedPapers();
    papers = allPapers
      .filter((p) => p.programme === "FYUGP")
      .sort((a, b) => b.year - a.year)
      .slice(0, 48);
  } catch {
    papers = [];
  }

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQS.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };

  const itemListJsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Assam University FYUG Question Papers",
    itemListElement: papers.slice(0, 20).map((p, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${SITE_URL}/paper/${p.id}`,
      name: `${p.course_code} ${p.title} (${p.year})`,
    })),
  };

  return (
    <MainLayout
      title="FYUG Question Papers"
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "FYUG Question Papers" }]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "student"}
      isLoggedIn={!!user}
      userName={userName}
      userInitials={userInitials}
    >
    <div className="mx-auto max-w-6xl px-4 py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListJsonLd) }} />
      <h1 className="mt-4 text-3xl font-bold">
        FYUG Question Papers — Assam University (Free PDF Download)
      </h1>
      <p className="mt-4 text-lg text-on-surface-variant">
        Download <strong>Assam University FYUG previous year question papers</strong> as free PDFs.
        FYUG (Four-Year Undergraduate Programme) is the NEP 2020 pattern adopted by Assam University,
        Silchar from 2022–23. Find FYUGP papers by subject — Physics, Chemistry, Bengali, English,
        Botany, Zoology, Mathematics, Economics, Political Science, Philosophy, History, Commerce
        and Assamese — from Haflong Government College.
      </p>

      <h2 className="mt-8 text-2xl font-semibold">Browse FYUG Papers by Department</h2>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {["physics", "chemistry", "bengali", "english", "botany", "zoology", "mathematics", "economics", "political-science", "philosophy", "history", "commerce", "assamese"].map((dept) => (
          <Link prefetch={false}
            key={dept}
            href={`/papers/${dept}`}
            className="ea-control rounded-lg border p-3 text-center capitalize hover:bg-surface-container-low"
          >
            {dept.replace("-", " ")}
          </Link>
        ))}
      </div>

      {papers.length > 0 && (
        <>
          <h2 className="mt-8 text-2xl font-semibold">Latest FYUG Papers</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {papers.map((p) => (
              <PaperCard key={p.id} paper={p} />
            ))}
          </div>
        </>
      )}

      <h2 className="mt-10 text-2xl font-semibold">FYUG Paper Code Guide</h2>
      <p className="mt-2 text-on-surface-variant">
        FYUG codes look like <code>PHYDSC101T</code>: the first 3 letters are the subject (PHY = Physics),
        the next 3 letters are the course type (DSC = Discipline Specific Core, DSM = Minor, SEC =
        Skill Enhancement, IDC = Interdisciplinary, AEC = Ability Enhancement, VAC = Value Added),
        the digits encode the semester (101 = 1st sem, 201 = 2nd sem…), and the final letter is T
        (Theory) or P (Practical).
      </p>

      <h2 className="mt-10 text-2xl font-semibold">Frequently Asked Questions</h2>
      <div className="mt-4 space-y-4">
        {FAQS.map((f) => (
          <div key={f.q} className="rounded-lg border p-4">
            <h3 className="font-semibold">{f.q}</h3>
            <p className="mt-1 text-on-surface-variant">{f.a}</p>
          </div>
        ))}
      </div>

      <p className="mt-8 text-on-surface-variant">
        Also see:{" "}
        <Link prefetch={false} href="/cbcs-question-papers" className="text-primary underline">
          CBCS question papers
        </Link>{" "}
        ·{" "}
        <Link prefetch={false} href="/assam-university-question-papers" className="text-primary underline">
          All Assam University question papers
        </Link>{" "}
        ·{" "}
        <Link prefetch={false} href="/browse" className="text-primary underline">
          Browse all papers
        </Link>
      </p>
    </div>
    </MainLayout>
  );
}
