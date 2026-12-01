import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

// Enables Cloudflare bindings (D1/R2/KV) during `next dev`.
initOpenNextCloudflareForDev();

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true, // Required for static export
  },
  experimental: {
    // Next 16/Turbopack's file trace omits puppeteer-core's dynamically
    // imported files (bidi.js is loaded via `import('./bidi.js')` with
    // webpackIgnore, and it in turn imports 12 more files from its own
    // directory), so OpenNext's esbuild step fails with "Could not resolve".
    // Force the whole package into the trace for the one route that bundles
    // puppeteer-core. (A single-file include only moved the error to bidi.js's
    // own imports.)
    outputFileTracingIncludes: {
      "/api/syllabus/table": ["./node_modules/puppeteer-core/**/*"],
    },
  },
  async headers() {
    return [
      {
        // /about is server-rendered per user (header shows login state), so
        // the browser cache must be private and short-lived — never shared.
        // 1 day: repeat visits load from the browser (0 server hits, 0 reads);
        // the header refreshes at most daily (hard-refresh to update sooner).
        source: "/about",
        headers: [
          { key: "Cache-Control", value: "private, max-age=86400" },
        ],
      },
    ];
  },
};

export default nextConfig;
