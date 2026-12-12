/**
 * GET /api/ai/papers — the syllabus papers (every variant code, for grounding) for the AI Notes paper
 * picker. Distinct published paper codes from the KV-cached syllabus
 * table (see @/lib/syllabus-cache — one cached read, no per-request D1
 * scan of the 2,525 rows). Login required, like the rest of /api/ai.
 */
import { NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getAllSyllabusRows } from "@/lib/syllabus-cache";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export interface AiPaperListEntry {
  paperCode: string;
  paperName: string;
  subject: string;
  course: string;
  units: number;
}

export async function GET() {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ error: "Login required." }, { status: 401 });
  }
  const rows = await getAllSyllabusRows();
  const byCode = new Map<string, AiPaperListEntry>();
  for (const row of rows) {
    const existing = byCode.get(row.paper_code);
    if (existing) {
      existing.units += 1;
      continue;
    }
    byCode.set(row.paper_code, {
      paperCode: row.paper_code,
      paperName: row.paper_name,
      subject: row.subject,
      course: row.course,
      units: 1,
    });
  }
  const papers = [...byCode.values()].sort((a, b) =>
    a.paperCode.localeCompare(b.paperCode),
  );
  return NextResponse.json({ papers, count: papers.length });
}
