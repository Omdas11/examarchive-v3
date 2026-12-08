"use client";

import { useEffect, useState } from "react";

/**
 * Supporter marquee — slim bar at the very top of every page (user
 * decision 2026-12-08, replacing Adsterra, which earned $0 in 2 days).
 *
 * Scrolling message + a fixed "Support ₹29/mo" button. The button does
 * not navigate anywhere: it dispatches `ea:open-supporter`, and MainLayout
 * opens the Supporter subscription popup on demand (user-initiated, so it
 * bypasses the paused auto-show gate POPUPS_PAUSED_FOR_ADSENSE).
 *
 * Hidden for existing supporters (localStorage ea_supporter=1, same flag
 * the subscribe flow sets) so people already paying never see the ask.
 * The scroll pauses under prefers-reduced-motion (see globals.css).
 *
 * Positioning: `sticky top-0 z-50` — the bar is the only top chrome that
 * was in normal flow, so on any window scroll (wheel over the header,
 * keyboard, scroll restore) it slid up out of view while the fixed
 * sidebars stayed pinned, and the top-right corner lost its green strip.
 * Sticky keeps it in flow (no layout shift, the page keeps its current
 * top offset) while pinning it to the viewport top. z-50 sits above the
 * sticky header (z-40) and the right sidebar (z-20) so the green spans
 * the main content AND the right-sidebar strip at every scroll position.
 *
 * Fixed height `h-10` (40px) so the bar is full-width at the very top:
 * the left sidebar (Sidebar.tsx) starts at `top-10 bottom-0`, directly
 * below the bar, so the green spans the full viewport width including
 * the left-rail strip — no sidebar overlap, no logo sliced in half.
 * If this height ever changes, Sidebar's `top-10` must change with it.
 */

const MESSAGE =
  "Support ExamArchive to keep it free for students — just ₹29/month";

export default function SupporterMarquee() {
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    try {
      if (localStorage.getItem("ea_supporter") !== "1") setHidden(false);
    } catch {
      setHidden(false);
    }
  }, []);

  if (hidden) return null;

  const openSupporter = () => {
    window.dispatchEvent(new CustomEvent("ea:open-supporter"));
  };

  return (
    <div className="sticky top-0 z-50 flex h-10 w-full items-center gap-3 bg-emerald-700 px-3 text-white">
      {/* Scrolling message — duplicated for a seamless loop. */}
      <div
        className="min-w-0 flex-1 overflow-hidden"
        aria-label={MESSAGE}
      >
        <div className="animate-ea-marquee flex w-max whitespace-nowrap text-sm font-semibold">
          <span className="pr-8">{MESSAGE} &nbsp;•&nbsp; </span>
          <span className="pr-8" aria-hidden="true">
            {MESSAGE} &nbsp;•&nbsp;{" "}
          </span>
        </div>
      </div>
      {/* Fixed CTA — stays put while the message scrolls, so it is always tappable. */}
      <button
        type="button"
        onClick={openSupporter}
        className="shrink-0 rounded-lg bg-white px-3 py-1 text-xs font-bold text-emerald-800 transition-opacity hover:opacity-90 sm:text-sm"
      >
        Support ₹29/mo
      </button>
    </div>
  );
}
