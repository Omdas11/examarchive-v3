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
export const AI_NOTES_MAINTENANCE = true;
