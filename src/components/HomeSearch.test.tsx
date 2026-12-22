import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import HomeSearch from "./HomeSearch";
import React from "react";

// Mock useRouter
const mockPush = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

describe("HomeSearch", () => {
  it("renders the search input", () => {
    render(<HomeSearch />);
    expect(screen.getByRole("searchbox", { name: /Search papers, syllabi and notes/i })).toBeInTheDocument();
  });

  it("updates search query and performs search", async () => {
    render(<HomeSearch />);
    const input = screen.getByRole("searchbox", { name: /Search papers, syllabi and notes/i });
    
    fireEvent.change(input, { target: { value: "maths" } });
    expect(input).toHaveValue("maths");

    fireEvent.submit(screen.getByRole("button", { name: /Search/i }));
    
    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/browse?q=maths");
    });
  });

  it("offers syllabus and notes links and closes on Escape", async () => {
    const original = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true, json: async () => ({ suggestions: [
        {type: "syllabus", label: "Physics syllabus", href: "/syllabus/physics"},
        {type: "notes", label: "Physics notes", href: "/notes/physics"},
      ] }),
    });
    try {
      render(<HomeSearch />);
      const input = screen.getByRole("searchbox");
      fireEvent.change(input, {target: { value: "PHYDSC401T" }});
      expect(await screen.findByRole("link", { name: "Physics notes" })).toHaveAttribute("href", "/notes/physics");
      expect(screen.getByRole("link", { name: "Physics syllabus" })).toBeInTheDocument();
      fireEvent.keyDown(input, {key: "Escape"});
      expect(screen.queryByRole("link")).not.toBeInTheDocument();
    } finally {
      global.fetch = original;
    }
  });
});
