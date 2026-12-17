"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icons";
import { dispatchProfileRefreshEvent } from "@/lib/profile-events";

/**
 * PWA install gift claim (2026-12-17).
 *
 * Mounted in MainLayout. Does nothing unless the site is running as an
 * installed PWA (standalone display mode / iOS home-screen app). Then it
 * POSTs /api/pwa/claim once per session: the server awards the one-time
 * +50 XP and App Pioneer badge atomically, so this component never has
 * to decide eligibility itself.
 *
 * The localStorage guard is written ONLY after a definitive logged-in
 * response (claimed or already-claimed). A guest response leaves no
 * guard, so installing first and logging in afterwards still claims on
 * the next load. On a fresh claim, shows a DailyRewardToast-style toast.
 */

const STORAGE_KEY = "ea_pwa_reward_claimed";

function isRunningStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // iOS Safari home-screen apps set this property
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

interface ClaimResponse {
  claimed?: boolean;
  guest?: boolean;
  xpAwarded?: number;
  pioneerNumber?: number | null;
}

export default function PwaRewardClaim() {
  const [gift, setGift] = useState<{ xp: number; pioneerNumber: number | null } | null>(null);
  const [visible, setVisible] = useState(false);
  const attemptedRef = useRef(false);

  useEffect(() => {
    if (attemptedRef.current) return;
    if (!isRunningStandalone()) return;
    try {
      if (localStorage.getItem(STORAGE_KEY) === "1") return;
    } catch {
      // localStorage unavailable: still attempt; the server is idempotent.
    }
    attemptedRef.current = true;

    let cancelled = false;
    async function claim() {
      try {
        const res = await fetch("/api/pwa/claim", {
          method: "POST",
          credentials: "include",
        });
        const data = (await res.json().catch(() => null)) as ClaimResponse | null;
        if (cancelled || !data) return;
        // Guest (401): no guard, so a later login + reload can still claim.
        if (data.guest) return;
        if (!res.ok) return;
        // Definitive logged-in answer: never ask again on this device.
        try {
          localStorage.setItem(STORAGE_KEY, "1");
        } catch {
          // ignore
        }
        if (data.claimed) {
          setGift({
            xp: data.xpAwarded ?? 50,
            pioneerNumber: data.pioneerNumber ?? null,
          });
          setVisible(true);
          // Refresh header/sidebar XP so the +50 shows immediately.
          dispatchProfileRefreshEvent();
        }
      } catch {
        // Offline / transient failure: no guard written, next load retries.
      }
    }
    void claim();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => setVisible(false), 8000);
    return () => clearTimeout(timer);
  }, [visible]);

  if (!gift || !visible) return null;

  const badgeLabel =
    gift.pioneerNumber != null
      ? `App Pioneer #${gift.pioneerNumber}`
      : "App Pioneer";

  return (
    <div
      className="fixed bottom-5 left-1/2 z-[95] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2"
      role="status"
      aria-live="polite"
    >
      <div
        className="animate-toast-in reward-gradient flex items-center gap-3 rounded-lg px-4 py-3 shadow-floating"
        style={{ border: "1px solid rgba(255,255,255,0.4)" }}
      >
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
          style={{ background: "rgba(255,255,255,0.25)" }}
        >
          <Icon name="party" size={20} style={{ color: "#ffffff" }} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-bold" style={{ color: "#ffffff" }}>
            Install gift claimed: +{gift.xp} XP
          </p>
          <p className="text-xs" style={{ color: "rgba(255,255,255,0.85)" }}>
            You earned the {badgeLabel} badge. See it on your profile.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setVisible(false)}
          aria-label="Dismiss install gift"
          className="ml-1 shrink-0 rounded-lg p-1.5 transition-colors hover:bg-white/20"
          style={{ color: "#ffffff" }}
        >
          <span className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">
            close
          </span>
        </button>
      </div>
    </div>
  );
}
