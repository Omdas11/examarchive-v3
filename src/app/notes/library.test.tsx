import { render, screen } from "@testing-library/react";
import { SEM2_PAPERS } from "@/lib/notes-sem2";
import { NOTES_PAPERS } from "@/lib/notes";
import sitemap from "../sitemap";
import NotesPage from "./page";
import PaperPage, { generateMetadata } from "./sem2/[code]/page";

jest.mock("@/lib/auth-cf", () => ({ getServerUser: async () => null }));
jest.mock("@/lib/papers-cache", () => ({ getAllApprovedPapers: async () => [] }));
jest.mock("@/lib/syllabus-cache", () => ({ getAllSyllabusRows: async () => [] }));
jest.mock("@/components/layout/MainLayout", () => ({ children }: { children: React.ReactNode }) => children);

it("gives both semesters working jump links", async () => {
  render(await NotesPage());
  for (const semester of [2, 7]) {
    const id = `semester-${semester}`;
    expect(document.querySelector(`a[href="#${id}"]`)).toBeInTheDocument();
    expect(document.getElementById(id)).toBeInTheDocument();
  }
});

it("keeps source attribution and links without publishing review notes", async () => {
  const paper = SEM2_PAPERS.find(p => p.resources.some(r => /U\d/.test(r.matchNote)))!;
  const { container } = render(await PaperPage({ params: Promise.resolve({ code: paper.code }) }));
  for (const source of paper.resources) {
    expect(screen.getAllByText(source.title).some(title =>
      title.closest("a")?.getAttribute("href") === source.url)).toBe(true);
    if (source.matchNote) expect(container.textContent).not.toContain(source.matchNote);
  }
  expect(container.textContent).not.toMatch(/Match \d\/5/);
});

it("includes populated notes in the sitemap and leaves empty pages accessible but noindexed", async () => {
  const paths = new Set((await sitemap()).map(item => new URL(item.url).pathname));
  for (const { slug } of NOTES_PAPERS) expect(paths.has(`/notes/${slug}`)).toBe(true);
  for (const { code, resources } of SEM2_PAPERS) {
    expect(paths.has(`/notes/sem2/${code}`)).toBe(resources.length > 0);
    const meta = await generateMetadata({ params: Promise.resolve({ code }) });
    if (!resources.length) expect(meta.robots).toMatchObject({ index: false, follow: true });
  }
});

it("has no stray backslash escapes in paper or unit titles", () => {
  for (const paper of SEM2_PAPERS) {
    expect(paper.title).not.toContain("\\");
    for (const unit of paper.units) expect(unit.title).not.toContain("\\");
  }
});
