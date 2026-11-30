/**
 * Site-wide feature flags. This file must stay free of Node.js-only
 * imports (no node-appwrite, no next/cache) so it can be imported from
 * src/middleware.ts, which runs in the Edge runtime.
 */

// Temporary — set to false to re-enable the syllabus once all 517 papers are verified.
export const SYLLABUS_DISABLED = true;

// AI Notes maintenance — set to true to hide the generator for everyone
// except the founder while AI Notes is being upgraded (real papers +
// syllabus grounding). Founder bypasses it in the page and the API route.
// Set to false to open AI Notes to everyone again.
export const AI_NOTES_MAINTENANCE = true;
