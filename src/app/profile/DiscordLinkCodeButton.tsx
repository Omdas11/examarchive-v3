"use client";

import { useState } from "react";

/** "Get a link code" button for the profile's Connected Accounts section.
 * Generates a one-time 6-digit Discord link code (valid 10 minutes, works
 * once) and shows it with a copy button. The member pastes it in Discord
 * #introductions instead of linking via OAuth. */
export default function DiscordLinkCodeButton() {
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/discord/link-code", {
        method: "POST",
      });
      const data = (await res.json()) as { code?: string; error?: string };
      if (!res.ok) throw new Error(data?.error ?? "Could not generate a code");
      if (!data.code) throw new Error("Could not generate a code");
      setCode(data.code);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not generate a code");
    } finally {
      setLoading(false);
    }
  }

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable — the code is still visible to copy manually.
    }
  }

  if (!code) {
    return (
      <div className="mt-3">
        <button
          type="button"
          onClick={generate}
          disabled={loading}
          className="btn text-sm px-3 py-1.5"
        >
          {loading ? "Generating..." : "Get a link code"}
        </button>
        <p
          className="text-xs mt-2"
          style={{ color: "var(--color-text-muted)" }}
        >
          No Discord app handy? Get a one-time code and paste it in
          #introductions on the server instead.
        </p>
        {error && <p className="text-xs mt-1 text-red-600">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mt-3">
      <p
        className="text-xs mb-1"
        style={{ color: "var(--color-text-muted)" }}
      >
        Your Discord link code — paste it in #introductions. Works once,
        valid for 10 minutes.
      </p>
      <div className="flex items-center gap-2">
        <code className="text-lg font-bold tracking-[0.3em]">{code}</code>
        <button
          type="button"
          onClick={copy}
          className="btn text-xs px-2 py-1 shrink-0"
          aria-label="Copy link code"
        >
          {copied ? "Copied" : "Copy"}
        </button>
        <button
          type="button"
          onClick={generate}
          disabled={loading}
          className="btn text-xs px-2 py-1 shrink-0"
        >
          New code
        </button>
      </div>
      {error && <p className="text-xs mt-1 text-red-600">{error}</p>}
    </div>
  );
}
