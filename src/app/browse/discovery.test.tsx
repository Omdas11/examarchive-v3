import { StrictMode } from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import BrowseClient from "./BrowseClient";
import { filterBrowsePapers } from "@/lib/browse-papers";
import { findNotes } from "@/lib/study-search";
import type { Paper } from "@/types";

jest.mock("@/components/PaperCard", () => ({ paper }: { paper: Paper }) => <p>{paper.title}</p>);

const chemistry = { id: "a", title: "Chemistry", department: "Chemistry", course_name: "Physics in chemistry" } as Paper;
const physics = { id: "b", title: "Mechanics", department: "Physics" } as Paper;
const papers = [chemistry, physics];

test("department and text lookup have different scopes", () => {
  expect(filterBrowsePapers(papers, { department: "physics" })).toEqual([physics]);
  expect(filterBrowsePapers(papers, { q: "physics" })).toHaveLength(2);
  const assamese = { title: "অসমীয়া সাহিত্য" } as Paper;
  expect(filterBrowsePapers([...papers, assamese], { q: "অসমীয়া" })).toEqual([assamese]);
});

test("notes lookup supports both semesters and compact course codes", () => {
  expect(findNotes("phy-dsc 401T")[0].href).toBe("/notes/phydsc401t");
  expect(findNotes("ASMDSC151T")[0].href).toBe("/notes/sem2/ASMDSC151T");
});

test("clearing a department restores the initial slice without a second request", async () => {
  const original = global.fetch;
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ papers: [physics], total: 1, page: 1 }) });
  try {
    render(<StrictMode><BrowseClient initialPapers={papers} initialTotal={2} isAdmin={false}
      availableYears={[2025]} availableSemesters={["1st"]} availableStreams={["PHYSICS"]}
      availablePaperTypes={[]} availableUniversities={[]} /></StrictMode>);
    fireEvent.click(screen.getByRole("button", {name:"Filters"}));
    fireEvent.click(screen.getByRole("button", {name:/physics/i}));
    await waitFor(() => expect(screen.queryByText("Chemistry")).toBeNull());
    expect(screen.getByRole("status")).toHaveTextContent("of 1 paper");
    fireEvent.click(screen.getByRole("button", {name:/clear filters/i}));
    expect(await screen.findByText("Chemistry")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("of 2 papers");
    expect(location.search).toBe("");
    expect(global.fetch).toHaveBeenCalledTimes(1);
  } finally {
    global.fetch = original;
  }
});
