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
 * Implementation (v3, 2026-12-07): the Display Banner is rendered as
 * LITERAL <script> tags in the server HTML — the Adsterra code pasted
 * verbatim into the page, exactly as their guide says ("copy and paste
 * the generated code to your web page's source code ... ads will
 * immediately display"). The v1/v2 approach loaded the banner script
 * by JavaScript after the page had loaded (innerHTML, then
 * createElement). That is NOT the same as pasting it into the source:
 * an ad loader that writes its iframe with document.write cannot work
 * from a script added after parsing — the browser ignores document.write
 * from dynamically added scripts. That matches the evidence exactly:
 * banners stayed at 0 impressions while Social Bar (8) and Native (1),
 * whose loaders insert into the DOM instead, fired fine. Both banner
 * sizes render as literal tags in CSS-gated wrappers (mobile pair,
 * then desktop pair); classic scripts run in document order while the
 * page is parsing, so each unit's atOptions is set immediately before
 * its own script, with no race.
 * Social Bar and Native Banner stay on the dynamic loader (v2) — they
 * fire, so they are not touched.
 * If banners are still at 0 impressions a day after v3, the cause is
 * Adsterra fill (or their /22/ loader), not the code.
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

/**
 * Display Banner: homepage below the hero. The Adsterra snippets are
 * rendered as LITERAL <script> tags in the page HTML (v3) — verbatim
 * GET CODE output, mobile pair first, then desktop pair. Each pair is
 * wrapped in a CSS-gated div (sm:hidden / hidden sm:flex), so only the
 * right size is visible; classic scripts run in document order while
 * the page parses, so atOptions is always set immediately before its
 * own script loads. Do NOT convert these to createElement/innerHTML —
 * see the file header for why that left banners at 0 impressions.
 */
export function AdsterraDisplayBanner() {
  if (!ADSTERRA_ENABLED) return null;
  return (
    <div className="mx-auto w-full overflow-hidden px-6">
      <AdLabel />
      {/* Mobile 320x50 — placement 32710618 */}
      <div className="flex justify-center sm:hidden">
        <script>
          {`atOptions = { 'key' : '9c3f9af12dd8524acf9cb6ff205f1d69', 'format' : 'iframe', 'height' : 50, 'width' : 320, 'params' : {} };`}
        </script>
        <script
          data-cfasync="false"
          src="https://bauval.org/22/9c3f9af12dd8524acf9cb6ff205f1d69"
        />
      </div>
      {/* Desktop 728x90 — placement 32710619 */}
      <div className="hidden justify-center sm:flex">
        <script>
          {`atOptions = { 'key' : 'e9206c408ab715ef5b56d9bab91c7a95', 'format' : 'iframe', 'height' : 90, 'width' : 728, 'params' : {} };`}
        </script>
        <script
          data-cfasync="false"
          src="https://bauval.org/22/e9206c408ab715ef5b56d9bab91c7a95"
        />
      </div>
    </div>
  );
}
