"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import CustomSelect from "@/components/CustomSelect";
import type { ReconstructedPaper } from "@/lib/reconstructed-papers";
import { PAPER_TYPE_COLORS } from "@/components/PaperCard";

interface ReconstructedPapersClientProps {
  initialPapers: ReconstructedPaper[];
  availableYears: number[];
  availableDepartments: string[];
  availablePaperTypes: string[];
  availableSemesters: string[];
}

type SortKey = "newest" | "oldest" | "title_asc" | "title_desc";

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "title_asc", label: "Title A → Z" },
  { value: "title_desc", label: "Title Z → A" },
];

const PAGE_SIZE = 24;

/** Debounce hook (same as Browse). */
function useDebounce(value: string, delay: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/** Search that ignores hyphens, spaces, dots and case, so "COMDSC" also
    finds "COM-DSC" and "com dsc 152" finds "COMDSC-152T". */
function normalizeSearch(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export default function ReconstructedPapersClient({
  initialPapers,
  availableYears,
  availableDepartments,
  availablePaperTypes,
  availableSemesters,
}: ReconstructedPapersClientProps) {
  const [search, setSearch] = useState("");
  const [activeDepartment, setActiveDepartment] = useState<string | null>(null);
  const [activeYear, setActiveYear] = useState<number | null>(null);
  const [activePaperType, setActivePaperType] = useState<string | null>(null);
  const [activeSemester, setActiveSemester] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("newest");
  const [page, setPage] = useState(1);

  const debouncedSearch = useDebounce(search, 250);
  const normalizedSearch = normalizeSearch(debouncedSearch);

  const filtered = useMemo(() => {
    let list = initialPapers;
    if (normalizedSearch) {
      list = list.filter((p) => {
        const hay = normalizeSearch(
          `${p.title} ${p.paper_code} ${p.subject} ${p.paper_type ?? ""}`,
        );
        return hay.includes(normalizedSearch);
      });
    }
    if (activeDepartment) list = list.filter((p) => p.subject === activeDepartment);
    if (activeYear !== null) list = list.filter((p) => p.year === activeYear);
    if (activePaperType) list = list.filter((p) => p.paper_type === activePaperType);
    if (activeSemester) list = list.filter((p) => p.semester === activeSemester);
    switch (sortKey) {
      case "newest":
        list = [...list].sort((a, b) => b.year - a.year || a.paper_code.localeCompare(b.paper_code));
        break;
      case "oldest":
        list = [...list].sort((a, b) => a.year - b.year || a.paper_code.localeCompare(b.paper_code));
        break;
      case "title_asc":
        list = [...list].sort((a, b) => a.title.localeCompare(b.title));
        break;
      case "title_desc":
        list = [...list].sort((a, b) => b.title.localeCompare(a.title));
        break;
    }
    return list;
  }, [initialPapers, normalizedSearch, activeDepartment, activeYear, activePaperType, activeSemester, sortKey]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const pageStart = filtered.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const pageEnd = Math.min(safePage * PAGE_SIZE, filtered.length);

  const hasActiveFilters =
    debouncedSearch.trim() !== "" ||
    activeDepartment !== null ||
    activeYear !== null ||
    activePaperType !== null ||
    activeSemester !== null;

  function clearFilters() {
    setSearch("");
    setActiveDepartment(null);
    setActiveYear(null);
    setActivePaperType(null);
    setActiveSemester(null);
    setPage(1);
  }

  return (
    <>
      {/* Search */}
      <div className="relative flex-1 group">
        <label htmlFor="recon-search" className="sr-only">
          Search reconstructed papers
        </label>
        <span
          className="absolute left-4 top-1/2 -translate-y-1/2 text-primary group-focus-within:scale-110 transition-transform"
          aria-hidden="true"
        >
          <span className="material-symbols-outlined font-bold text-lg">search</span>
        </span>
        <input
          id="recon-search"
          type="search"
          placeholder="Search by title, code, or department"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="w-full bg-surface-container-low border border-outline-variant/10 rounded-full py-3.5 pl-12 pr-12 text-base font-medium outline-none placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary/20 focus:bg-surface transition-all shadow-sm"
        />
        {search.length > 0 && (
          <button
            type="button"
            onClick={() => setSearch("")}
            aria-label="Clear search"
            className="absolute right-4 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface"
          >
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <CustomSelect
          name="department"
          placeholder="Department"
          options={availableDepartments.map((d) => ({ value: d, label: d }))}
          value={activeDepartment ?? ""}
          onChange={(v) => {
            setActiveDepartment(v || null);
            setPage(1);
          }}
        />
        <CustomSelect
          name="year"
          placeholder="Year"
          options={availableYears.map((y) => ({ value: String(y), label: String(y) }))}
          value={activeYear !== null ? String(activeYear) : ""}
          onChange={(v) => {
            setActiveYear(v ? parseInt(v, 10) : null);
            setPage(1);
          }}
        />
        <CustomSelect
          name="type"
          placeholder="Type"
          options={availablePaperTypes.map((t) => ({ value: t, label: t }))}
          value={activePaperType ?? ""}
          onChange={(v) => {
            setActivePaperType(v || null);
            setPage(1);
          }}
        />
        <CustomSelect
          name="semester"
          placeholder="Semester"
          options={availableSemesters.map((s) => ({ value: s, label: `Sem ${s}` }))}
          value={activeSemester ?? ""}
          onChange={(v) => {
            setActiveSemester(v || null);
            setPage(1);
          }}
        />
        <CustomSelect
          name="sort"
          placeholder="Sort"
          options={SORT_OPTIONS}
          value={sortKey}
          onChange={(v) => setSortKey(v as SortKey)}
        />
        {hasActiveFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="rounded-full border border-outline-variant/20 px-4 py-2 text-sm font-semibold text-on-surface-variant hover:bg-surface-container-low"
          >
            Clear filters
          </button>
        )}
        <span className="ml-auto text-sm font-medium text-on-surface-variant">
          {filtered.length} of {initialPapers.length} papers
          {filtered.length > 0 && ` · showing ${pageStart}–${pageEnd}`}
        </span>
      </div>

      {/* Cards */}
      {paged.length === 0 ? (
        <p className="mt-8 text-center text-sm text-on-surface-variant">
          No reconstructed papers match these filters.
        </p>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {paged.map((p) => {
            const typeColor = p.paper_type
              ? PAPER_TYPE_COLORS[p.paper_type]
              : null;
            return (
              <article
                key={p.paper_code}
                className="flex flex-col rounded-3xl border border-outline-variant/10 bg-surface-container-low p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-center gap-2">
                  {p.paper_type && typeColor && (
                    <span
                      className="rounded-full px-2.5 py-0.5 text-xs font-bold"
                      style={{ background: typeColor.bg, color: typeColor.text }}
                    >
                      {p.paper_type}
                    </span>
                  )}
                  <span className="text-xs font-semibold text-on-surface-variant">
                    {p.year} · Sem {p.semester}
                  </span>
                </div>
                <h2 className="mt-2 text-base font-bold leading-snug text-on-surface">
                  <Link
                    href={`/admin/reconstructed-papers/${encodeURIComponent(p.paper_code)}`}
                    className="hover:underline"
                  >
                    {p.title}
                  </Link>
                </h2>
                <p className="mt-0.5 font-mono text-sm font-semibold text-primary">
                  {p.paper_code}
                </p>
                <p className="mt-1 text-sm text-on-surface-variant">
                  {p.subject}
                  {p.full_marks != null && ` · ${p.full_marks} marks`}
                  {` · ${p.question_count} questions`}
                </p>
                <div className="mt-4 flex flex-wrap gap-2 pt-1">
                  <Link
                    href={`/admin/reconstructed-papers/${encodeURIComponent(p.paper_code)}`}
                    className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-on-primary hover:opacity-90"
                  >
                    View paper
                  </Link>
                  {p.original_pdf_url ? (
                    <a
                      href={p.original_pdf_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-full border border-outline-variant/30 px-4 py-2 text-sm font-bold text-on-surface hover:bg-surface-container"
                    >
                      Original PDF
                    </a>
                  ) : (
                    <span
                      title="No original PDF linked for this paper"
                      className="rounded-full border border-outline-variant/20 px-4 py-2 text-sm font-semibold text-on-surface-variant/60"
                    >
                      No original PDF
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="mt-8 flex items-center justify-center gap-2">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage(safePage - 1)}
            className="rounded-full border border-outline-variant/20 px-4 py-2 text-sm font-semibold disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-sm font-medium text-on-surface-variant">
            Page {safePage} of {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage(safePage + 1)}
            className="rounded-full border border-outline-variant/20 px-4 py-2 text-sm font-semibold disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </>
  );
}
