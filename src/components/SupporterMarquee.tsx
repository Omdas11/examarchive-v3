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
    <div className="flex w-full items-center gap-3 bg-emerald-700 px-3 py-2 text-white">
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
