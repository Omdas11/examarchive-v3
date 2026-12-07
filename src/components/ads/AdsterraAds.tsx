"use client";

/**
 * Adsterra, clean-only (user decision 2026-12-07).
 *
 * ONLY these three formats, ever:
 *   1. Social Bar — site-wide script, corner notification/widget only.
 *      In the Adsterra dashboard, keep it to the notification/widget style;
 *      do NOT enable its Interstitial mode.
 *   2. Native Banner — on paper pages, below the paper details / above
 *      the Download button area (below the header card, before Questions).
 *   3. Display Banner — homepage below the hero. 320x50 on mobile,
 *      728x90 on desktop (Adsterra banners are not responsive, so each
 *      size is its own unit — only ONE size ever mounts, picked by
 *      viewport width, so the two units never fight over window.atOptions).
 *
 * NEVER: Popunder, Interstitial, In-Page Push interstitial mode, Smartlink.
 *
 * Implementation (v2, 2026-12-07): each unit loads its Adsterra script by
 * creating a real <script> element and appending it to the page — the
 * same thing as pasting the snippet into plain HTML. The v1 injector
 * (innerHTML + re-created script tags) rendered only the "Advertisement"
 * label live with zero iframes and no Social Bar after 90s, so it was
 * replaced. If ads still do not render with this version, the cause is
 * on Adsterra's side (no fill for a brand-new placement), not the code.
 *
 * Codes below are the Adsterra GET CODE values, exactly as given
 * (2026-12-07, approved). Placements: Native Banner 32710616,
 * Social Bar 32710617, Banner 320x50 32710618, Banner 728x90 32710619.
 * Gated by ADSTERRA_ENABLED in src/lib/site-flags.ts.
 */

import { useEffect, useRef, useState } from "react";
import { ADSTERRA_ENABLED } from "@/lib/site-flags";

const SOCIAL_BAR_SRC =
  "https://bauval.org/14/72ca8de9aaa47662907d6fd70b0be10f";
const NATIVE_BANNER_SRC =
  "https://bauval.org/21/7fe71c1c108e340983565276fd871e2f";
const NATIVE_CONTAINER_ID = "container-7fe71c1c108e340983565276fd871e2f";

const BANNER_MOBILE = {
  key: "9c3f9af12dd8524acf9cb6ff205f1d69",
  src: "https://bauval.org/22/9c3f9af12dd8524acf9cb6ff205f1d69",
  width: 320,
  height: 50,
};
const BANNER_DESKTOP = {
  key: "e9206c408ab715ef5b56d9bab91c7a95",
  src: "https://bauval.org/22/e9206c408ab715ef5b56d9bab91c7a95",
  width: 728,
  height: 90,
};

declare global {
  interface Window {
    atOptions?: {
      key: string;
      format: string;
      height: number;
      width: number;
      params: Record<string, never>;
    };
  }
}

/** Append a real <script> element once; remove it on unmount. */
function useAdScript(
  target: HTMLElement | null,
  src: string,
  attrs: Record<string, string>,
) {
  useEffect(() => {
    if (!ADSTERRA_ENABLED || !target || !src) return;
    if (target.querySelector(`script[src="${src}"]`)) return;
    const script = document.createElement("script");
    Object.entries(attrs).forEach(([k, v]) => script.setAttribute(k, v));
    script.src = src;
    target.appendChild(script);
    return () => {
      script.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, src]);
}

function AdLabel() {
  return (
    <p className="mb-2 text-center text-[10px] font-bold uppercase tracking-widest opacity-40">
      Advertisement
    </p>
  );
}

/** Site-wide Social Bar script. Rendered once in the root layout. */
export function AdsterraSocialBar() {
  useAdScript(
    typeof document !== "undefined" ? document.body : null,
    SOCIAL_BAR_SRC,
    { "data-cfasync": "false" },
  );
  return null;
}

/** Native Banner: paper pages, below the header card, before Questions. */
export function AdsterraNativeBanner() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    setContainer(containerRef.current);
  }, []);

  useAdScript(container?.parentElement ?? null, NATIVE_BANNER_SRC, {
    async: "true",
    fetchpriority: "high",
    "data-cfasync": "false",
  });

  if (!ADSTERRA_ENABLED) return null;
  return (
    <div className="mx-auto w-full" style={{ maxWidth: "var(--max-w)" }}>
      <AdLabel />
      <div ref={containerRef} id={NATIVE_CONTAINER_ID} />
    </div>
  );
}

/** Display Banner: homepage below the hero. One size only, by viewport. */
export function AdsterraDisplayBanner() {
  const slotRef = useRef<HTMLDivElement>(null);
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)");
    setIsDesktop(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const unit = isDesktop ? BANNER_DESKTOP : BANNER_MOBILE;

  // Set atOptions synchronously, then load that unit's script — never
  // both sizes at once, so atOptions can never be overwritten mid-load.
  useEffect(() => {
    if (!ADSTERRA_ENABLED || !slotRef.current) return;
    window.atOptions = {
      key: unit.key,
      format: "iframe",
      height: unit.height,
      width: unit.width,
      params: {},
    };
    const script = document.createElement("script");
    script.setAttribute("data-cfasync", "false");
    script.src = unit.src;
    slotRef.current.appendChild(script);
    return () => {
      script.remove();
      // Drop the old size's iframe too, so switching viewport sizes
      // never stacks two banners in the slot.
      if (slotRef.current) slotRef.current.innerHTML = "";
    };
  }, [unit]);

  if (!ADSTERRA_ENABLED) return null;
  return (
    <div className="mx-auto w-full overflow-hidden px-6">
      <AdLabel />
      <div className="flex justify-center">
        <div ref={slotRef} />
      </div>
    </div>
  );
}
