"use client";
import { useEffect, useState } from "react";

interface KeyRow { id: string; label: string; created_at: number; expires_at: number }

export default function ProfileMcpKeys() {
  const [keys, setKeys] = useState<KeyRow[]>([]);
  const [fresh, setFresh] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () =>
    fetch("/api/profile/mcp-keys")
      .then((r) => r.json() as Promise<{ keys?: KeyRow[] }>)
      .then((d) => setKeys(d.keys ?? []))
      .catch(() => {});
  useEffect(() => { load(); }, []);
  async function create() {
    setError(null);
    const r = await fetch("/api/profile/mcp-keys", { method: "POST" });
    const d = (await r.json().catch(() => ({}))) as { key?: string; error?: string };
    if (!r.ok) { setError(d.error ?? "Could not create key."); return; }
    setFresh(d.key ?? null);
    load();
  }
  async function revoke(id: string) {
    await fetch("/api/profile/mcp-keys", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    load();
  }
  return (
    <section className="mt-8">
      <h2 className="text-lg font-bold">AI connector (MCP)</h2>
      <p className="text-sm opacity-80 mt-1">
        Connect ChatGPT or another AI assistant to fetch a requested paper&apos;s
        syllabus, questions, related questions, and a one-time PDF link.
        Limit: 1 request/minute, 10/day.{" "}
        <a className="underline" href="/developers">Setup guide</a>
      </p>
      {fresh && (
        <p className="mt-3 break-all rounded bg-black/5 p-3 text-sm">
          Copy this key now, it will not be shown again:<br />
          <code>{fresh}</code>
        </p>
      )}
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      <ul className="mt-3 space-y-2">
        {keys.map((k) => (
          <li key={k.id} className="flex items-center justify-between text-sm">
            <span>{k.label} · expires {new Date(k.expires_at).toLocaleDateString()}</span>
            <button className="underline" onClick={() => revoke(k.id)}>Revoke</button>
          </li>
        ))}
      </ul>
      <button className="mt-3 rounded border px-4 py-2 text-sm" onClick={create}>
        Create API key
      </button>
    </section>
  );
}
