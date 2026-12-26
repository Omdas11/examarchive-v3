"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, BookOpen, FileText, Globe, LayoutGrid, PlayCircle, Search, X } from "lucide-react";
import { formats, type Format } from "@/lib/notes-formats";

type Summary = {
  code: string; department: string; title: string; type: string;
  covered: number; units: number; count: number; kinds: Format[];
};

const filters = [
  { label: "All types", value: "", icon: LayoutGrid },
  { label: "Notes PDFs", value: formats[0], icon: FileText },
  { label: "Courses & videos", value: formats[1], icon: PlayCircle },
  { label: "Web references", value: formats[2], icon: Globe },
  { label: "Textbooks", value: formats[3], icon: BookOpen },
];

export default function Library({ papers, departments }: { papers: Summary[]; departments: string[] }) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [department, setDepartment] = useState("");
  const term = query.trim().toLowerCase();
  const visible = papers.filter(p =>
    (!department || p.department === department) &&
    (!kind || p.kinds.some(k => k === kind)) &&
    [p.title, p.code, p.department].some(value => value.toLowerCase().includes(term))
  );

  return (
    <>
      <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto]">
        <label className="notes-field">
          <Search size={19} aria-hidden="true" />
          <input type="search" aria-label="Find a paper" placeholder="Search by paper code or title"
            className="min-w-0 flex-1 bg-transparent py-3 text-base"
            value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        <select aria-label="Department" className="notes-field cursor-pointer font-semibold"
          value={department} onChange={e => setDepartment(e.target.value)}>
          <option value="">All departments</option>
          {departments.map(d => <option key={d}>{d}</option>)}
        </select>
      </div>
      <div role="group" aria-label="External resource type" className="mt-3 flex flex-wrap gap-2">
        {filters.map(({ label, value, icon: Icon }) => (
          <button key={value} type="button" className="notes-button" aria-pressed={kind === value}
            onClick={() => setKind(value)}>
            <Icon size={17} aria-hidden="true" />{label}
          </button>
        ))}
      </div>
      <div className="mt-2 flex min-h-11 items-center justify-between gap-2 text-sm">
        <span role="status">{visible.length} of {papers.length} papers</span>
        {(query || kind || department) && (
          <button type="button" className="inline-flex min-h-11 cursor-pointer items-center gap-1 font-bold text-primary hover:underline"
            onClick={() => { setKind(""); setQuery(""); setDepartment(""); }}>
            <X size={16} aria-hidden="true" /> Clear filters
          </button>
        )}
      </div>
      {!visible.length && <p className="py-6 text-center">No papers match. Try another code or clear the filters.</p>}
      {departments.map(dept => {
        const matches = visible.filter(p => p.department === dept);
        if (!matches.length) return null;
        return (
          <div key={dept} className="mt-6">
            <h3 className="text-lg font-bold">{dept}</h3>
            <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {matches.map(paper => (
                <Link prefetch={false} key={paper.code} href={`/notes/sem2/${paper.code}`} className="notes-card">
                  <div className="flex items-center justify-between gap-2 text-xs font-bold">
                    <span className="tracking-wider text-primary">{paper.code}</span>
                    <span className="text-on-surface-variant">{paper.type}</span>
                  </div>
                  <p className="mt-2 font-bold leading-snug">{paper.title}</p>
                  <p className="mt-2 text-sm text-on-surface-variant">
                    {paper.count && !paper.covered ? "Paper-wide" : `${paper.covered}/${paper.units} units`} · {paper.count} {paper.count === 1 ? "source" : "sources"}
                  </p>
                  <p className="mt-1 mb-4 text-xs leading-relaxed text-on-surface-variant">
                    {paper.kinds.join(" · ") || "No external sources yet"}
                  </p>
                  <span className="notes-action">View paper <ArrowRight size={18} aria-hidden="true" /></span>
                </Link>
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
}
