"use client";

import { useEffect, useRef, useState } from "react";
import {
  defaultExamDate,
  type HgcExamDate,
  type HgcExamItem,
} from "@/lib/hgc-exam-timetable";

export interface RelatedPaperLink {
  id: string;
  paperName: string;
  year: number;
}

export interface TimetableLookupEntry {
  papersByYear: Record<string, RelatedPaperLink[]>;
  syllabusUnits: number;
  syllabusHref: string | null;
}

export interface ExamTimetableSummary {
  total: number;
  have: number;
  missing: number;
  missingByCode: number;
  labelOnly: number;
}

type Filter = "all" | "have" | "missing";

interface Props {
  dates: HgcExamDate[];
  countsByDate: Record<string, { have: number; total: number }>;
  /** Date slice rendered by the server (?date=, default next exam). */
  selectedDate: string;
  /** Only the rendered slice: selected date, or search results. */
  items: HgcExamItem[];
  lookup: Record<string, TimetableLookupEntry>;
  summary: ExamTimetableSummary;
  todayIso: string;
  query: string;
  filter: Filter;
  syllabusLinksEnabled: boolean;
}

const YEARS = [2023, 2024, 2025, 2026];
const SUBMIT_FORM_URL = "https://forms.gle/kDnGMqF7L4ic9oho8";

function localTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function dateLabel(dates: HgcExamDate[], iso: string): string {
  const found = dates.find((d) => d.iso === iso);
  return found ? `${found.weekday}, ${found.label} 2026` : iso;
}

export default function ExamTimetableClient({
  dates,
  countsByDate,
  selectedDate,
  items,
  lookup,
  summary,
  todayIso,
  query,
  filter,
  syllabusLinksEnabled,
}: Props) {
  const searching = query.trim().length > 0;

  const [localToday, setLocalToday] = useState(todayIso);
  useEffect(() => {
    setLocalToday(localTodayIso());
  }, []);
  const nextDateIso = defaultExamDate(localToday);
  const programmeOver = localToday > dates[dates.length - 1].iso;
  const nextCounts = countsByDate[nextDateIso];
  const nextIsToday = nextDateIso === localToday;

  const selectedPillRef = useRef<HTMLAnchorElement | null>(null);
  useEffect(() => {
    selectedPillRef.current?.scrollIntoView({
      inline: "center",
      block: "nearest",
    });
  }, [selectedDate]);

  const entryFor = (item: HgcExamItem) =>
    item.canonicalCode ? lookup[item.canonicalCode] : undefined;

  const statusFor = (item: HgcExamItem): "have" | "missing" | "label" => {
    if (!item.canonicalCode) return "label";
    const entry = lookup[item.canonicalCode];
    const count = entry
      ? Object.values(entry.papersByYear).reduce(
          (n, list) => n + list.length,
          0,
        )
      : 0;
    return count > 0 ? "have" : "missing";
  };

  const latestPaperFor = (item: HgcExamItem): RelatedPaperLink | null => {
    const entry = entryFor(item);
    if (!entry) return null;
    for (const year of [...YEARS].sort((a, b) => b - a)) {
      const papers = entry.papersByYear[String(year)] ?? [];
      if (papers.length > 0) return papers[0];
    }
    return null;
  };

  const dateHref = (iso: string) =>
    `/exam-timetable?date=${iso}${filter !== "all" ? `&filter=${filter}` : ""}`;
  const filterHref = (f: Filter) =>
    searching
      ? `/exam-timetable?q=${encodeURIComponent(query)}${f !== "all" ? `&filter=${f}` : ""}`
      : `/exam-timetable?date=${selectedDate}${f !== "all" ? `&filter=${f}` : ""}`;

  const renderPaperCard = (item: HgcExamItem, key: string) => {
    const status = statusFor(item);
    const entry = entryFor(item);
    const latest = latestPaperFor(item);
    const aliasNote =
      item.canonicalCode &&
      item.canonicalCode !== item.code &&
      item.canonicalCode.slice(0, 3) !== item.code.slice(0, 3)
        ? ` — filed as ${item.canonicalCode}`
        : "";
    return (
      <article
        key={key}
        className="rounded-lg border p-4 sm:p-5"
        style={{ borderColor: "var(--color-border)", background: "#fff" }}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-bold">{item.code}</h3>
            <p
              className="mt-0.5 text-xs"
              style={{ color: "var(--color-text-muted)" }}
            >
              {item.subject} —{" "}
              {item.session === "AM" ? "AM (9:30-12:30)" : "PM (1:30-4:30)"}
              {aliasNote}
            </p>
          </div>
          {status === "have" ? (
            <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
              Past paper available
            </span>
          ) : status === "missing" ? (
            <span className="inline-flex items-center rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-800">
              Missing
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
              Label only
            </span>
          )}
        </div>

        {status === "label" ? (
          <p
            className="mt-3 text-sm"
            style={{ color: "var(--color-text-muted)" }}
          >
            No paper code in the programme for this slot, so there is nothing
            to look up. Check the admit card if a paper turns up under a
            different name.
          </p>
        ) : (
          <div className="mt-3">
            {status === "have" && latest ? (
              <a
                href={`/paper/${latest.id}`}
                target="_blank"
                rel="noreferrer"
                className="mb-3 inline-flex max-w-full items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-bold text-white"
                style={{ background: "#047857" }}
              >
                <span
                  className="material-symbols-outlined text-base"
                  aria-hidden="true"
                >
                  picture_as_pdf
                </span>
                <span className="min-w-0 truncate">
                  Latest paper ({latest.year}): {latest.paperName}
                </span>
              </a>
            ) : (
              <p className="mb-3 text-sm">
                <span style={{ color: "var(--color-text-muted)" }}>
                  No past paper for this code yet.{" "}
                </span>
                <a
                  href={SUBMIT_FORM_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-emerald-700 underline"
                >
                  Submit this paper
                </a>
              </p>
            )}
            <p className="text-xs font-semibold">Related question papers</p>
            <ul className="mt-1 space-y-1 text-sm">
              {YEARS.map((year) => {
                const papers = entry?.papersByYear[String(year)] ?? [];
                return (
                  <li key={year} className="flex flex-wrap gap-x-2">
                    <span className="w-10 shrink-0 font-semibold">{year}</span>
                    {papers.length > 0 ? (
                      <span className="flex flex-wrap gap-x-3 gap-y-1">
                        {papers.map((p) => (
                          <a
                            key={p.id}
                            href={`/paper/${p.id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-emerald-700 underline"
                          >
                            {p.paperName}
                          </a>
                        ))}
                      </span>
                    ) : year === 2026 ? (
                      <span style={{ color: "var(--color-text-muted)" }}>
                        pending
                      </span>
                    ) : (
                      <span style={{ color: "var(--color-text-muted)" }}>
                        —
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-sm">
              <span className="font-semibold">Syllabus: </span>
              {entry && entry.syllabusUnits > 0 ? (
                syllabusLinksEnabled && entry.syllabusHref ? (
                  <>
                    {entry.syllabusUnits} units —{" "}
                    <a
                      href={entry.syllabusHref}
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-700 underline"
                    >
                      Open syllabus
                    </a>
                  </>
                ) : (
                  <span>{entry.syllabusUnits} units</span>
                )
              ) : (
                <span style={{ color: "var(--color-text-muted)" }}>
                  not on site
                </span>
              )}
            </p>
          </div>
        )}
      </article>
    );
  };

  const havePct =
    summary.total > 0 ? Math.round((summary.have / summary.total) * 100) : 0;
  const selectedTotal = countsByDate[selectedDate]?.total ?? items.length;

  return (
    <div>
      {/* Next exam hero */}
      {!programmeOver && nextCounts && (
        <div
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"
          style={{
            borderColor: "var(--color-border)",
            background: "linear-gradient(120deg, #ecfdf5, #eff6ff)",
          }}
        >
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">
              {nextIsToday ? "Today's exam" : "Next exam"}
            </p>
            <p className="mt-0.5 text-lg font-bold">
              {dateLabel(dates, nextDateIso)} — {nextCounts.total} papers,{" "}
              {nextCounts.have} on site
            </p>
            <p
              className="mt-0.5 text-sm"
              style={{ color: "var(--color-text-muted)" }}
            >
              {nextCounts.total - nextCounts.have > 0
                ? `${nextCounts.total - nextCounts.have} paper${nextCounts.total - nextCounts.have !== 1 ? "s" : ""} still missing for that day.`
                : "Every paper for that day is on the site."}
            </p>
          </div>
          <a
            href={dateHref(nextDateIso)}
            className="rounded-lg px-4 py-2 text-sm font-bold text-white no-underline"
            style={{ background: "#047857" }}
          >
            View that day
          </a>
        </div>
      )}

      {/* Summary with progress */}
      <div
        className="mb-4 rounded-lg border p-4"
        style={{ borderColor: "var(--color-border)" }}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <span>
            <strong>
              {summary.have} of {summary.total}
            </strong>{" "}
            exam slots have a paper on the site
          </span>
          <span style={{ color: "var(--color-text-muted)" }}>
            {summary.missingByCode} missing by code · {summary.labelOnly}{" "}
            without confirmed codes
          </span>
        </div>
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"
          role="progressbar"
          aria-valuenow={havePct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${summary.have} of ${summary.total} exam slots have a paper`}
        >
          <div
            className="h-full rounded-full"
            style={{
              width: `${havePct}%`,
              background: "linear-gradient(90deg, #047857, #2563eb)",
            }}
          />
        </div>
      </div>
      {!syllabusLinksEnabled && (
        <p
          className="mb-6 text-xs"
          style={{ color: "var(--color-text-muted)" }}
        >
          Note: syllabus pages are being checked and will return soon, so
          syllabus links are hidden for now — the unit counts below come from
          the syllabus data.
        </p>
      )}

      {/* Date chips: crawlable links, one server slice per date */}
      <div className="mb-4">
        <span className="mb-1 block text-xs font-semibold">Exam date</span>
        <div
          className="flex gap-2 overflow-x-auto no-scrollbar pb-1 pr-4"
          role="group"
          aria-label="Exam date"
        >
          {dates.map((d) => {
            const c = countsByDate[d.iso] ?? { have: 0, total: 0 };
            const selected = d.iso === selectedDate && !searching;
            const past = d.iso < localToday;
            return (
              <a
                key={d.iso}
                href={dateHref(d.iso)}
                ref={selected ? selectedPillRef : undefined}
                aria-current={selected ? "page" : undefined}
                className="shrink-0 rounded-lg border px-3 py-2 text-left text-xs no-underline"
                style={{
                  borderColor: selected ? "#047857" : "var(--color-border)",
                  background: selected ? "#047857" : "#fff",
                  color: selected ? "#fff" : "inherit",
                  fontStyle: past && !selected ? "italic" : "normal",
                }}
              >
                <span className="block font-bold">
                  {d.weekday} {d.label}
                </span>
                <span
                  className="block"
                  style={
                    selected
                      ? { color: "rgba(255,255,255,0.85)" }
                      : { color: "var(--color-text-muted)" }
                  }
                >
                  {c.have}/{c.total} papers
                </span>
              </a>
            );
          })}
        </div>
      </div>

      {/* Filter links + search (server-side via query params) */}
      <div className="mb-6 flex flex-wrap items-end gap-4">
        <div>
          <span className="mb-1 block text-xs font-semibold">Show</span>
          <div
            className="inline-flex overflow-hidden rounded-lg border"
            style={{ borderColor: "var(--color-border)" }}
            role="group"
            aria-label="Filter by availability"
          >
            {(["all", "have", "missing"] as Filter[]).map((f) => (
              <a
                key={f}
                href={filterHref(f)}
                aria-current={filter === f ? "page" : undefined}
                className="px-3 py-2 text-sm capitalize no-underline"
                style={{
                  background: filter === f ? "#047857" : "#fff",
                  color: filter === f ? "#fff" : "inherit",
                }}
              >
                {f === "all" ? "All" : f === "have" ? "Past paper available" : "Missing"}
              </a>
            ))}
          </div>
        </div>
        <form method="get" action="/exam-timetable" className="min-w-52 flex-1">
          <label
            htmlFor="code-search"
            className="mb-1 block text-xs font-semibold"
          >
            Search paper code
          </label>
          <div className="flex gap-2">
            <input
              id="code-search"
              type="search"
              name="q"
              defaultValue={query}
              placeholder="e.g. PHYDSC301T"
              className="w-full rounded-lg border bg-white px-3 py-2 text-sm"
              style={{ borderColor: "var(--color-border)" }}
            />
            <button
              type="submit"
              className="shrink-0 rounded-lg px-4 py-2 text-sm font-bold text-white"
              style={{ background: "#047857" }}
            >
              Search
            </button>
          </div>
        </form>
      </div>

      {/* Rendered slice */}
      {searching ? (
        <section>
          <h2 className="mb-3 text-lg font-bold">
            Search: {items.length} matching paper
            {items.length !== 1 ? "s" : ""} for “{query.trim()}”
          </h2>
          {items.length === 0 ? (
            <p
              className="text-sm"
              style={{ color: "var(--color-text-muted)" }}
            >
              No timetable slot matches that code.{" "}
              <a href="/exam-timetable" className="text-emerald-700 underline">
                Back to the timetable
              </a>
            </p>
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <div key={`${item.date}|${item.subject}|${item.code}`}>
                  <p
                    className="mb-1 text-xs font-semibold"
                    style={{ color: "var(--color-text-muted)" }}
                  >
                    {dateLabel(dates, item.date)}
                  </p>
                  {renderPaperCard(
                    item,
                    `${item.date}|${item.subject}|${item.code}`,
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section>
          <h2 className="mb-3 text-lg font-bold">
            {dateLabel(dates, selectedDate)} — {items.length} of{" "}
            {selectedTotal} papers
          </h2>
          {items.length === 0 ? (
            <p
              className="text-sm"
              style={{ color: "var(--color-text-muted)" }}
            >
              No papers match this filter for that day.
            </p>
          ) : (
            <div className="space-y-3">
              {items.map((item) =>
                renderPaperCard(
                  item,
                  `${item.date}|${item.subject}|${item.code}`,
                ),
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
