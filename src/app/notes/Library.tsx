"use client";

import Link from "next/link";
import { useState } from "react";
import { formats, type Format } from "@/lib/notes-formats";

type Summary = {
  code: string; department: string; title: string; type: string;
  covered: number; units: number; count: number; kinds: Format[];
};

export default function Library({ papers, departments }: { papers: Summary[]; departments: string[] }) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const visible = papers.filter(p =>
    (!kind || p.kinds.some(k => k === kind)) &&
    [p.title, p.code, p.department].some(value => value.toLowerCase().includes(query.trim().toLowerCase()))
  );
  return (
    <>
      <div className="mt-5 flex flex-wrap gap-3">
        <input type="search" aria-label="Find a paper" placeholder="Search by paper code, title or department"
          className="w-full min-w-0 flex-auto rounded-xl border border-outline-variant bg-surface px-4 py-3 text-sm sm:w-64"
          value={query} onChange={e => setQuery(e.target.value)} />
        <select aria-label="Filter papers by external resource type" className="rounded-xl border border-outline-variant bg-surface px-4 py-3 text-sm"
          value={kind} onChange={e => setKind(e.target.value)}>
          <option value="">All resource types</option>
          {formats.map(k => <option key={k}>{k}</option>)}
        </select>
      </div>
      <p role="status" className="mt-3 text-sm">{visible.length} of {papers.length} papers
        {(query || kind) && <button className="ml-3 font-bold text-primary underline" onClick={() => { setKind(""); setQuery(""); }}>Clear filters</button>}
      </p>
        {departments.filter((dept) => visible.some((p) => p.department === dept)).map((dept) => (
          <div key={dept} className="mt-8">
            <h3 className="text-base font-bold">{dept}</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visible.filter((p) => p.department === dept).map((paper) => (
                <Link
                  prefetch={false}
                  key={paper.code}
                  href={`/notes/sem2/${paper.code}`}
                  className="block min-w-0 rounded-xl border border-outline-variant/10 bg-surface p-4 hover:shadow-lg transition-shadow"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p
                      className="text-[11px] font-black uppercase tracking-widest"
                      style={{ color: "var(--color-primary)" }}
                    >
                      {paper.code}
                    </p>
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold"
                      style={{
                        background: "var(--brand-emerald-soft)",
                        color: "var(--brand-emerald-dark)",
                      }}
                    >
                      {paper.type}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-bold leading-snug break-words">{paper.title}</p>
                  <p className="mt-2 text-xs" style={{ color: "var(--color-text-muted)" }}>
                    {paper.covered}/{paper.units} units · {paper.count} {paper.count === 1 ? "source" : "sources"}
                  </p>
                  <p className="mt-2 text-xs font-semibold text-primary">{paper.kinds.join(" · ") || "No external sources yet"}</p>
                </Link>
              ))}
            </div>
          </div>
        ))}
    </>
  );
}
