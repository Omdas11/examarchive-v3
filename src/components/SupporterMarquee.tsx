"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

/** ExamArchive WhatsApp channel — the one place exam papers and updates go first. */
export const WHATSAPP_CHANNEL_URL =
  "https://whatsapp.com/channel/0029Vb7pK5JEKyZ9443MJR2m";

// Keep 40px reserved to match the fixed sidebars, including before hydration.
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

  return (
    <div className="sticky top-0 z-50 flex h-10 w-full items-center justify-center gap-2 bg-emerald-700 px-2 text-white sm:gap-3">
      <span className="hidden text-sm font-semibold sm:block">Get new paper alerts</span>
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
          Support ExamArchive
        </Link>
      )}
    </div>
  );
}
