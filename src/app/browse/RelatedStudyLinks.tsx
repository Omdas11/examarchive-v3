"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Suggestion = { href: string; label: string; sublabel: string };

export default function RelatedStudyLinks({ query }: { query: string }) {
  const [matches, setMatches] = useState<Suggestion[]>([]);
  useEffect(() => {
    setMatches([]);
    if (query.length < 2) return;
    const controller = new AbortController();
    fetch(`/api/search?${new URLSearchParams({ q: query, related: "1" })}`, { signal: controller.signal })
      .then(res => res.ok ? res.json() as Promise<{ suggestions: Suggestion[] }> : null)
      .then(data => {
        if (!controller.signal.aborted && Array.isArray(data?.suggestions)) setMatches(data.suggestions);
      })
      .catch(() => { /* Supplementary results must never block paper search. */ });
    return () => controller.abort();
  }, [query]);
  if (!matches.length) return null;
  return (
    <section className="mt-4 rounded-xl border border-primary/20 p-3">
      <h2 className="text-sm font-bold">Syllabi and notes for “{query}”</h2>
      {matches.map(item => (
        <Link key={item.href} href={item.href} prefetch={false} className="block py-3 text-sm hover:underline">
          <strong className="text-primary">{item.sublabel}</strong> · {item.label}
        </Link>
      ))}
    </section>
  );
}
