"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icons";

interface KeyRow {
  id: string;
  label: string;
  created_at: number;
  expires_at: number;
}

const fmtDate = (ms: number) =>
  new Date(ms).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: user can still select the text manually.
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={label}
      className="btn min-h-[44px] shrink-0 px-3 text-sm"
    >
      <span className="inline-flex items-center gap-1.5">
        <Icon name={copied ? "check" : "clipboard"} size={14} aria-hidden="true" />
        {copied ? "Copied" : "Copy"}
      </span>
    </button>
  );
}

/**
 * AI connector (MCP) card: ChatGPT OAuth note, API keys (shown once,
 * 90-day expiry, revocable) and one-time linking codes for clients
 * that can store a token. Limits: 5 requests/minute, 100/day.
 */
export default function ProfileMcpKeys() {
  const [keys, setKeys] = useState<KeyRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [freshKey, setFreshKey] = useState<string | null>(null);
  const [freshCode, setFreshCode] = useState<{
    code: string;
    expires_at: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/profile/mcp-keys", {
        credentials: "same-origin",
      });
      const d = (await r.json()) as { keys?: KeyRow[] };
      setKeys(d.keys ?? []);
    } catch {
      // Leave the list as-is; actions below surface their own errors.
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function call<T extends object>(
    url: string,
    method: string,
    body?: object,
  ): Promise<T | null> {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(url, {
        method,
        credentials: "same-origin",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const d = (await r.json().catch(() => ({}))) as T & { error?: string };
      if (!r.ok) {
        setError(d.error ?? "Something went wrong. Please try again.");
        return null;
      }
      return d;
    } catch {
      setError("Network error. Please try again.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function createKey() {
    const d = await call<{ key: string }>("/api/profile/mcp-keys", "POST");
    if (d) {
      setFreshKey(d.key);
      void load();
    }
  }

  async function revokeKey(id: string) {
    if (!window.confirm("Revoke this key? The client using it will stop working."))
      return;
    const d = await call("/api/profile/mcp-keys", "DELETE", { id });
    if (d) void load();
  }

  async function createCode() {
    const d = await call<{ code: string; expires_at: number }>(
      "/api/profile/mcp-link-code",
      "POST",
    );
    if (d) setFreshCode(d);
  }

  async function cancelCode() {
    const d = await call("/api/profile/mcp-link-code", "DELETE");
    if (d) setFreshCode(null);
  }

  const atKeyLimit = keys.length >= 3;

  return (
    <div className="card card-sm p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Icon name="shield" size={18} aria-hidden="true" />
            AI connector (MCP)
          </h2>
          <p
            className="mt-1 text-sm"
            style={{ color: "var(--color-text-muted)" }}
          >
            Let ChatGPT or another AI assistant fetch one requested
            paper&apos;s syllabus, questions, related questions, and a
            one-time PDF link.
          </p>
        </div>
        <span
          className="shrink-0 rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-black"
          style={{
            background: "var(--color-accent-soft)",
            color: "var(--color-primary)",
            border: "1px solid rgba(211,39,62,0.2)",
          }}
        >
          5/min · 100/day
        </span>
      </div>

      <div
        className="mt-4 rounded-[var(--radius-sm)] border border-outline-variant/20 p-3 text-sm"
      >
        <p className="font-semibold">ChatGPT: sign in, no key needed</p>
        <p className="mt-1" style={{ color: "var(--color-text-muted)" }}>
          Add <code>https://examarchive.dev/mcp</code> as a custom MCP
          server in ChatGPT, choose <strong>OAuth</strong>, and sign in
          with this account. ChatGPT cannot store an API key or linking
          code — never paste either into a chat.{" "}
          <Link prefetch={false} className="underline" href="/developers">
            Step-by-step setup guide
          </Link>{" "}
          ·{" "}
          <a className="underline" href="/developers.md">
            Markdown guide for AI assistants
          </a>
        </p>
      </div>

      {error && (
        <p className="mt-3 text-sm font-medium text-red-600" role="alert">
          {error}
        </p>
      )}

      {/* ── API keys ── */}
      <h3 className="mt-5 text-sm font-black uppercase tracking-wide">
        API keys
      </h3>
      <p className="mt-1 text-sm" style={{ color: "var(--color-text-muted)" }}>
        For other MCP clients that accept an{" "}
        <code>Authorization: Bearer</code> header in their settings.
        Keys expire in 90 days; maximum 3 active. Limit: 5
        requests/minute, 100 requests/day across all tools.
      </p>

      {freshKey && (
        <div
          className="mt-3 rounded-[var(--radius-sm)] border p-3"
          style={{ borderColor: "rgba(211,39,62,0.35)" }}
          role="alert"
        >
          <p className="flex items-center gap-1.5 text-sm font-black">
            <Icon name="warning" size={15} aria-hidden="true" />
            Copy this key now — it is shown once only
          </p>
          <p
            className="mt-1 text-xs"
            style={{ color: "var(--color-text-muted)" }}
          >
            It is stored hashed and cannot be shown again. Put it in
            your client&apos;s settings or secret store, never in a chat.
          </p>
          <div className="mt-2 flex items-stretch gap-2">
            <code className="min-w-0 flex-1 break-all rounded-[var(--radius-sm)] bg-black/5 p-2.5 text-xs dark:bg-white/10">
              {freshKey}
            </code>
            <CopyButton value={freshKey} label="Copy API key" />
          </div>
          <button
            type="button"
            className="mt-2 text-xs underline"
            onClick={() => setFreshKey(null)}
          >
            I have saved it — hide
          </button>
        </div>
      )}

      {!loaded ? (
        <p className="mt-3 text-sm" style={{ color: "var(--color-text-muted)" }}>
          Loading…
        </p>
      ) : keys.length === 0 ? (
        <p className="mt-3 text-sm" style={{ color: "var(--color-text-muted)" }}>
          No active keys yet.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {keys.map((k) => (
            <li
              key={k.id}
              className="flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] border border-outline-variant/20 p-3"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-black">{k.label}</p>
                <p
                  className="text-xs"
                  style={{ color: "var(--color-text-muted)" }}
                >
                  Created {fmtDate(k.created_at)} · expires{" "}
                  {fmtDate(k.expires_at)}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void revokeKey(k.id)}
                className="btn min-h-[44px] shrink-0 px-3 text-sm text-red-600 disabled:opacity-50"
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        disabled={busy || atKeyLimit}
        onClick={() => void createKey()}
        className="btn-primary mt-3 min-h-[44px] rounded-[var(--radius-sm)] px-4 text-sm font-black disabled:opacity-50"
      >
        Create API key
      </button>
      {atKeyLimit && (
        <p className="mt-2 text-xs" style={{ color: "var(--color-text-muted)" }}>
          Maximum 3 active keys — revoke one to create another.
        </p>
      )}

      {/* ── One-time linking code ── */}
      <h3 className="mt-6 text-sm font-black uppercase tracking-wide">
        One-time linking code
      </h3>
      <p className="mt-1 text-sm" style={{ color: "var(--color-text-muted)" }}>
        For clients that redeem a code themselves and store the token
        securely. Works once, expires in 10 minutes, and the linked
        client appears above as &ldquo;Linked client&rdquo; so you can
        revoke it. Not for ChatGPT (use OAuth sign-in there), and never
        type a code into a chat.
      </p>

      {freshCode && (
        <div
          className="mt-3 rounded-[var(--radius-sm)] border p-3"
          style={{ borderColor: "rgba(211,39,62,0.35)" }}
          role="alert"
        >
          <p className="flex items-center gap-1.5 text-sm font-black">
            <Icon name="lock" size={15} aria-hidden="true" />
            Linking code — single use, expires{" "}
            {new Date(freshCode.expires_at).toLocaleTimeString("en-IN", {
              hour: "numeric",
              minute: "2-digit",
            })}
          </p>
          <div className="mt-2 flex items-stretch gap-2">
            <code className="min-w-0 flex-1 break-all rounded-[var(--radius-sm)] bg-black/5 p-2.5 text-sm font-bold tracking-wider dark:bg-white/10">
              {freshCode.code}
            </code>
            <CopyButton value={freshCode.code} label="Copy linking code" />
          </div>
          <button
            type="button"
            disabled={busy}
            className="mt-2 text-xs underline disabled:opacity-50"
            onClick={() => void cancelCode()}
          >
            Cancel this code
          </button>
        </div>
      )}

      <button
        type="button"
        disabled={busy || atKeyLimit}
        onClick={() => void createCode()}
        className="btn mt-3 min-h-[44px] rounded-[var(--radius-sm)] px-4 text-sm font-black disabled:opacity-50"
      >
        Generate linking code
      </button>
    </div>
  );
}
