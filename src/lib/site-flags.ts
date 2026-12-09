/**
 * Site-wide feature flags. This file must stay free of Node.js-only
 * imports (no node-appwrite, no next/cache) so it can be imported from
 * src/middleware.ts, which runs in the Edge runtime.
 */

// Maintenance mode — was true while the site was down for the Cloudflare
// migration (Appwrite reads exhausted 2026-11-18). The site is live on
// Cloudflare since 2026-11-18, so this is false. While true, middleware
// rewrites every page to /maintenance (HTTP 503).
export const MAINTENANCE_MODE = false;

// Temporary — set to false to re-enable the syllabus once all 517 papers are verified.
export const SYLLABUS_DISABLED = false;

// AI Notes maintenance — set to true to hide the generator for everyone
// except the founder while AI Notes is being upgraded (real papers +
// syllabus grounding). Founder bypasses it in the page and the API route.
// Set to false to open AI Notes to everyone again.
// 2026-12-05: flipped to false for the Ticket launch — generation stays
// approval-gated (only the founder + approved users see the form;
// unapproved users get Request Access), so with zero approved users
// only the founder can generate at launch.
export const AI_NOTES_MAINTENANCE = false;

// Adsterra REMOVED 2026-12-08 (user decision): clean-only ran 2026-12-07
// to 2026-12-08 — 630 impressions, 28 clicks, $0 revenue (CPM $0.002–
// $0.006). It pays ~nothing for this traffic, so the placements were
// taken off the site and replaced by the Supporter marquee (Rs 29/month)
// to cover the domain renewal. The code stays in
// src/components/ads/AdsterraAds.tsx, dormant behind this flag, and the
// three render spots were removed; set this true AND re-add the imports
// to bring it back.
export const ADSTERRA_ENABLED = false;
