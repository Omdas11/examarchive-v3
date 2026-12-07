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
 *   3. Display Banner — homepage below the hero (728x90 desktop,
 *      320x50 mobile — create one unit per size in Adsterra if needed).
 *
 * NEVER: Popunder, Interstitial, In-Page Push interstitial mode, Smartlink.
 *
 * HOW TO FINISH SETUP: paste each unit's FULL "GET CODE" snippet, exactly
 * as Adsterra gives it, into ADSTERRA_CODES below. Do not edit the code.
 * Then set ADSTERRA_ENABLED = true in src/lib/site-flags.ts, build, and
 * deploy only with the user's go-ahead. The injector below re-creates
 * <script> tags from the pasted HTML so they actually execute — scripts
 * inserted via innerHTML alone do not run in browsers.
 *
 * Until the codes are pasted AND the flag is true, every component here
 * renders nothing. Nothing is live yet.
 */

import { useEffect, useRef } from "react";
import { ADSTERRA_ENABLED } from "@/lib/site-flags";

// Codes pasted exactly as Adsterra gave them (2026-12-07, approved).
// Banner 320x50 (placement 32710618) + Banner 728x90 (placement 32710619)
// All 4 units received: Native Banner 32710616, Social Bar 32710617,
// Banner 320x50 32710618, Banner 728x90 32710619.
// NOTE: `<\/script>` in the strings below is just the escaped form of
// `</script>` so the snippet text stays intact inside this .tsx file;
// the injector rebuilds real script tags from it at runtime.
const ADSTERRA_CODES = {
  socialBar: `<script data-cfasync="false" src="https://bauval.org/14/72ca8de9aaa47662907d6fd70b0be10f"><\/script>`,
  nativeBanner: `<script async fetchpriority="high" data-cfasync="false" src="https://bauval.org/21/7fe71c1c108e340983565276fd871e2f"><\/script>
<div id="container-7fe71c1c108e340983565276fd871e2f"></div>`,
  displayBannerMobile: `<script>
  atOptions = {
    'key' : '9c3f9af12dd8524acf9cb6ff205f1d69',
    'format' : 'iframe',
    'height' : 50,
    'width' : 320,
    'params' : {}
  };
<\/script>
<script data-cfasync="false" src="https://bauval.org/22/9c3f9af12dd8524acf9cb6ff205f1d69"><\/script>`,
  displayBannerDesktop: `<script>
  atOptions = {
    'key' : 'e9206c408ab715ef5b56d9bab91c7a95',
    'format' : 'iframe',
    'height' : 90,
    'width' : 728,
    'params' : {}
  };
<\/script>
<script data-cfasync="false" src="https://bauval.org/22/e9206c408ab715ef5b56d9bab91c7a95"><\/script>`,
};

function CodeInjector({ html }: { html: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !html) return;
    el.innerHTML = html;
    // Re-create each script tag so the browser executes it.
    const scripts = Array.from(el.querySelectorAll("script"));
    scripts.forEach((old) => {
      const next = document.createElement("script");
      Array.from(old.attributes).forEach((attr) =>
        next.setAttribute(attr.name, attr.value),
      );
      if (old.src) next.src = old.src;
      else next.textContent = old.textContent;
      old.replaceWith(next);
    });
  }, [html]);

  if (!html) return null;
  return <div ref={ref} />;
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
  if (!ADSTERRA_ENABLED || !ADSTERRA_CODES.socialBar) return null;
  return <CodeInjector html={ADSTERRA_CODES.socialBar} />;
}

/** Native Banner: paper pages, below the header card, before Questions. */
export function AdsterraNativeBanner() {
  if (!ADSTERRA_ENABLED || !ADSTERRA_CODES.nativeBanner) return null;
  return (
    <div className="mx-auto w-full" style={{ maxWidth: "var(--max-w)" }}>
      <AdLabel />
      <CodeInjector html={ADSTERRA_CODES.nativeBanner} />
    </div>
  );
}

/** Display Banner: homepage below the hero.
 * 320x50 on mobile, 728x90 on desktop (Adsterra banners are not
 * responsive, so each size is its own unit). */
export function AdsterraDisplayBanner() {
  const { displayBannerMobile, displayBannerDesktop } = ADSTERRA_CODES;
  if (!ADSTERRA_ENABLED || (!displayBannerMobile && !displayBannerDesktop))
    return null;
  return (
    <div className="mx-auto w-full overflow-hidden px-6">
      <AdLabel />
      {displayBannerMobile && (
        <div className="flex justify-center sm:hidden">
          <CodeInjector html={displayBannerMobile} />
        </div>
      )}
      {displayBannerDesktop && (
        <div className="hidden justify-center sm:flex">
          <CodeInjector html={displayBannerDesktop} />
        </div>
      )}
    </div>
  );
}
