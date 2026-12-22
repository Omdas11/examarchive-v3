import { NOTES_PAPERS } from "@/lib/notes";
import { SEM2_PAPERS } from "@/lib/notes-sem2";
import { normalizeBrowseSearch } from "@/lib/browse-papers";

const notes = [
  ...NOTES_PAPERS.map(p => ({ code: p.code, title: p.name, semester: 7, href: `/notes/${p.slug}` })),
  ...SEM2_PAPERS.filter(p => p.resources.length).map(p => ({
    code: p.code, title: p.title, semester: 2, href: `/notes/sem2/${p.code}`,
  })),
].map(p => ({ ...p, key: normalizeBrowseSearch(p.code), name: normalizeBrowseSearch(p.title) }));

export function findNotes(query: string) {
  const key = normalizeBrowseSearch(query);
  if (!key) return [];
  return notes.filter(p => p.key.includes(key) || p.name.includes(key))
    .sort((a,b) => Number(b.key === key) - Number(a.key === key))
    .slice(0, 4)
    .map(p => ({
      type: "notes" as const, label: p.title, href: p.href,
      sublabel: `Notes · ${p.code} · Semester ${p.semester}`,
    }));
}
