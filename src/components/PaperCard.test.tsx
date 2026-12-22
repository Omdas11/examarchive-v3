import { render, screen } from "@testing-library/react";
import PaperCard from "./PaperCard";
import type { Paper } from "@/types";

describe("PaperCard", () => {
  // course_name intentionally equals the title: PaperCard only shows the
  // course name in the subtitle when it differs from the title, so this
  // keeps the subtitle "CS101 · 2024" that the tests assert.
  // file_url intentionally empty: the "missing url" test renders basePaper
  // as-is and expects the disabled "PDF unavailable" state.
  const basePaper: Paper = {
    id: "paper_123",
    title: "Test Paper",
    course_code: "CS101",
    course_name: "Test Paper",
    department: "Computer Science",
    year: 2024,
    semester: "3rd",
    exam_type: "End Semester",
    file_url: "",
    uploaded_by: "user_123",
    approved: true,
    created_at: new Date().toISOString(),
  };

  it("renders basic paper information", () => {
    render(<PaperCard paper={basePaper} />);
    expect(screen.getByText("Test Paper")).toBeInTheDocument();
    // Subtitle combines code and year so same-code papers from different
    // years don't read as duplicates; the year pill shows it as well.
    expect(screen.getByText("CS101 · 2024")).toBeInTheDocument();
    expect(screen.getByText("2024")).toBeInTheDocument();
  });

  describe("download button (Turnstile gate)", () => {
    // Downloads run a Cloudflare Turnstile check — a paper with a bucket
    // file renders a button that opens the Turnstile modal (not a direct
    // link), so a bot cannot bulk-download and burn the Appwrite read
    // budget. A file_url-only paper links straight to the external file.
    it("renders a Turnstile-gated button for a paper with a file", () => {
      // The button only renders as a <button> when the Turnstile site key
      // is configured; without it the component falls back to a /login link.
      process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "test-turnstile-site-key";
      render(<PaperCard paper={{ ...basePaper, file_id: "file_456", file_url: "https://example.com/test.pdf" }} />);
      const downloadButton = screen.getByTitle("Download PDF");
      expect(downloadButton.tagName).toBe("BUTTON");
      expect(downloadButton).not.toHaveAttribute("href");
      delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    });

    it("links directly for a file_url-only paper (external file, no bucket id)", () => {
      render(<PaperCard paper={{ ...basePaper, file_url: "https://example.com/test.pdf" }} />);
      const downloadLink = screen.getByTitle("Download PDF");
      expect(downloadLink.tagName).toBe("A");
      expect(downloadLink).toHaveAttribute("href", "https://example.com/test.pdf?download=1");
    });

    it("handles missing url gracefully", () => {
      render(<PaperCard paper={basePaper} />);
      // No file: the Download action renders disabled ("PDF unavailable")
      // instead of a dead href="#" link.
      expect(screen.getByText("PDF unavailable")).toBeInTheDocument();
      expect(screen.queryByTitle("Download PDF")).not.toBeInTheDocument();
    });
  });

  describe("category and semester rendering", () => {
    it("renders paper_type, exam_type, and code-derived programme badges", () => {
      render(
        <PaperCard
          paper={{
            ...basePaper,
            paper_type: "DSC",
            exam_type: "EndSem",
            programme: "B.Tech",
          }}
        />
      );
      expect(screen.getByText("DSC")).toBeInTheDocument();
      expect(screen.getByText("EndSem")).toBeInTheDocument();
      expect(screen.getByText("CBCS")).toBeInTheDocument();
    });

    it("renders roman numeral for semester correctly", () => {
      render(<PaperCard paper={{ ...basePaper, semester: "4" }} />);
      expect(screen.getByText("Semester 4")).toBeInTheDocument();
    });

    it("renders fallback text for non-integer semesters", () => {
      render(<PaperCard paper={{ ...basePaper, semester: "Elective" }} />);
      expect(screen.getByText("Elective")).toBeInTheDocument();
    });
  });

  describe("stats and metadata", () => {
    it("renders uploader, view count, and download count if present", () => {
      render(
        <PaperCard
          paper={{
            ...basePaper,
            uploaded_by_username: "john_doe",
            view_count: 150,
            download_count: 42,
            marks: 100,
            duration: 180,
            institute: "Test Institute",
          }}
        />
      );
      expect(screen.getByText("@john_doe")).toBeInTheDocument();
      expect(screen.getByText("150")).toBeInTheDocument();
      expect(screen.getByText("42")).toBeInTheDocument();
      expect(screen.getByText("100 marks")).toBeInTheDocument();
      expect(screen.getByText("180 mins")).toBeInTheDocument();
      expect(screen.getByText("Test Institute")).toBeInTheDocument();
    });
  });

  describe("Verified badge", () => {
    it("shows a Verified badge for admin-approved papers", () => {
      render(<PaperCard paper={{ ...basePaper, approved: true }} />);
      const badge = screen.getByText("Verified");
      expect(badge).toBeInTheDocument();
      expect(badge).toHaveAttribute(
        "title",
        "Reviewed and approved by the ExamArchive admin team",
      );
    });

    it("hides the Verified badge for unapproved papers", () => {
      render(<PaperCard paper={{ ...basePaper, approved: false }} />);
      expect(screen.queryByText("Verified")).not.toBeInTheDocument();
    });
  });
});
