import { NextResponse, type NextRequest } from "next/server";
import { searchPapers, searchSyllabus } from "@/lib/d1";
import { findNotes } from "@/lib/study-search";
import { syllabusDeptSlugForPaperCode, syllabusDeptForSubjectValue } from "@/lib/syllabus-departments";
import { SYLLABUS_DISABLED } from "@/lib/site-flags";

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim().slice(0, 120);
  if (!q) return NextResponse.json({ error: "Missing query" }, { status: 400 });
  const related = request.nextUrl.searchParams.get("related") === "1";
  // Fail independently so static notes remain available during a D1 outage.
  const [papers, syllabi] = await Promise.all([
    related ? [] : searchPapers(q, 5).catch(() => []),
    SYLLABUS_DISABLED ? [] : searchSyllabus(q, 4).catch(() => []),
  ]);

  const suggestions = [
    ...syllabi.map(doc => {
      const code = doc.course_code;
      const slug = syllabusDeptSlugForPaperCode(code) ?? syllabusDeptForSubjectValue(doc.subject)?.slug;
      return {
        type: "syllabus",
        label: doc.paper_name || doc.subject || code,
        sublabel: `Syllabus · ${code}`,
        href: `/syllabus/paper/${slug ? slug + "/" : ""}${encodeURIComponent(code)}`,
      };
    }),
    ...findNotes(q),
    ...papers.map(p => ({
      type: "paper", label: p.course_name || p.title || "Paper",
      sublabel: [p.course_code, p.year].filter(Boolean).join(" · "),
      href: `/paper/${p.id}`,
    })),
  ];
  if (!related) suggestions.push({
    type: "browse", label: `Search papers for “${q}”`, sublabel: "Browse all papers",
    href: `/browse?${new URLSearchParams({q})}`,
  });
  return NextResponse.json({ suggestions });
}
