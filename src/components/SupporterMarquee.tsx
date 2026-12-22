"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

/** ExamArchive WhatsApp channel — the one place exam papers and updates go first. */
export const WHATSAPP_CHANNEL_URL =
  "https://whatsapp.com/channel/0029Vb7pK5JEKyZ9443MJR2m";

/**
 * Supporter marquee — slim bar at the very top of every page (user
 * decision 2026-12-08, replacing Adsterra, which earned $0 in 2 days).
 *
 * Carries BOTH asks since the popups were removed (2026-12-09): the
 * Supporter ask and the WhatsApp channel invite scroll together in one
 * strip, with a fixed button for each on the right so both are always
 * tappable. The Support button links to /maintenance-cost (the support
 * page); the Join button opens the WhatsApp channel in a new tab.
 *
 * Hidden for existing supporters is gone as a whole-bar rule: supporters
 * (localStorage ea_supporter=1, same flag the subscribe flow sets) no
 * longer see the Support message or its button, but they still see the
 * WhatsApp message and the Join button. The scroll pauses under
 * prefers-reduced-motion (see globals.css).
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

const SUPPORT_MESSAGE =
  "Support ExamArchive to keep it free for students — just ₹29/month";
const WHATSAPP_MESSAGE =
  "Join our WhatsApp channel for new papers and updates";

export default function SupporterMarquee() {
  const [isSupporter, setIsSupporter] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      setIsSupporter(localStorage.getItem("ea_supporter") === "1");
    } catch {
      // storage unavailable; show both messages
    }
    setReady(true);
  }, []);

  // Reserve the 40px bar from first paint: render the (empty) bar shell
  // before the supporter check runs, so the page never jumps down 40px
  // when the marquee hydrates in (that jump was the biggest desktop CLS
  // contributor). Supporters still never flash the Support message — the
  // text/buttons only appear after `ready`.
  if (!ready) {
    return (
      <div
        className="sticky top-0 z-50 flex h-10 w-full items-center justify-center gap-2 bg-emerald-700 px-3 text-white sm:gap-3"
        aria-hidden="true"
      />
    );
  }

  // Supporters see only the WhatsApp invite; everyone else sees both
  // messages scrolling together, separated by bullets.
  const messages = isSupporter
    ? [WHATSAPP_MESSAGE]
    : [SUPPORT_MESSAGE, WHATSAPP_MESSAGE];
  const scrollText = messages.join("  •  ") + "  •  ";

  return (
    <div className="sticky top-0 z-50 flex h-10 w-full items-center justify-center gap-2 bg-emerald-700 px-3 text-white sm:gap-3">
      {/* Scrolling messages — duplicated for a seamless loop. */}
      <div
        className="hidden min-w-0 flex-1 overflow-hidden sm:block"
        aria-label={scrollText}
      >
        <div className="animate-ea-marquee flex w-max whitespace-nowrap text-sm font-semibold">
          <span className="pr-8">{scrollText}</span>
          <span className="pr-8" aria-hidden="true">
            {scrollText}
          </span>
        </div>
      </div>
      {/* Fixed CTAs — stay put while the messages scroll, so they are always tappable. */}
      <a
        href={WHATSAPP_CHANNEL_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-9 shrink-0 items-center rounded-lg border border-white/70 px-2.5 py-1 text-xs font-bold text-white transition-opacity hover:opacity-90 sm:px-3 sm:text-sm"
      >
        Join WhatsApp
      </a>
      {!isSupporter && (
        <Link prefetch={false}
          href="/maintenance-cost"
          className="inline-flex min-h-9 shrink-0 items-center rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-emerald-800 transition-opacity hover:opacity-90 sm:px-3 sm:text-sm"
        >
          Support ₹29/mo
        </Link>
      )}
    </div>
  );
}
