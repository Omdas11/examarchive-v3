"use client";

/**
 * DeferredLayoutExtras — non-critical root-layout client components,
 * code-split out of every page's first load.
 *
 * None of these render anything on first paint:
 * - CookieConsent: banner appears only after a localStorage check.
 * - GoogleAnalytics: loads only after cookie consent is accepted
 *   (gating unchanged — the component itself still checks consent).
 * - SimpleAnalytics: env-gated script tag.
 * - VisitLogger: fire-and-forget sendBeacon.
 * - CourseSetupWrapper / LeaderboardConsentWrapper: prompts that only
 *   appear for signed-in users after client-side checks.
 *
 * They used to be static imports in the root layout, so their JS was
 * part of the shared first-load bundle parsed before the page became
 * interactive. As dynamic imports they load in parallel after hydration
 * instead. Behaviour is unchanged; the cookie banner / prompts may
 * appear a beat later on very slow connections.
 */

import dynamic from "next/dynamic";

const CookieConsent = dynamic(() => import("@/components/CookieConsent"), {
  ssr: false,
});
const GoogleAnalytics = dynamic(
  () => import("@/components/GoogleAnalytics"),
  { ssr: false },
);
const SimpleAnalytics = dynamic(
  () => import("@/components/SimpleAnalytics"),
  { ssr: false },
);
const VisitLogger = dynamic(() => import("@/components/VisitLogger"), {
  ssr: false,
});
const CourseSetupWrapper = dynamic(
  () => import("@/components/CourseSetupWrapper"),
  { ssr: false },
);
const LeaderboardConsentWrapper = dynamic(
  () => import("@/components/LeaderboardConsentWrapper"),
  { ssr: false },
);

export default function DeferredLayoutExtras({
  isLoggedIn,
}: {
  isLoggedIn: boolean;
}) {
  return (
    <>
      <CourseSetupWrapper isLoggedIn={isLoggedIn} />
      <LeaderboardConsentWrapper />
      <SimpleAnalytics />
      <GoogleAnalytics />
      <CookieConsent />
      <VisitLogger />
    </>
  );
}
