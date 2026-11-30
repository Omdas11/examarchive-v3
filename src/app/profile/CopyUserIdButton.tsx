"use client";

import { useState } from "react";

/** Copy button for the profile's User ID — shown for reference (e.g. when
 * asking for support). Discord linking uses the OAuth Connect button or
 * the one-time link code, not the User ID. */
export default function CopyUserIdButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable — the ID is still visible to copy manually.
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="btn text-xs px-2 py-1 shrink-0"
      aria-label="Copy User ID"
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}
