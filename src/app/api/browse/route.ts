import { NextResponse, type NextRequest } from "next/server";
import { getAllApprovedPapers } from "@/lib/papers-cache";
import { paginateBrowsePapers, parseBrowseFilters } from "@/lib/browse-papers";

/**
 * Server-side Browse pagination (2026-12-11).
 *
 * /browse renders only the first 24-paper slice server-side;
 * BrowseClient fetches further slices (filter/search/sort/page changes)
 * from here instead of receiving all ~661 papers in the initial HTML
 * (~541 KB). The full list comes from the shared KV-cached
 * getAllApprovedPapers(), so a slice request is a cache read + an
 * in-memory filter, not a D1 scan. Public data only (approved papers,
 * same fields the page already shipped); no auth needed.
 */
export async function GET(request: NextRequest) {
  try {
    const filters = parseBrowseFilters(request.nextUrl.searchParams);
    const all = await getAllApprovedPapers();
    const result = paginateBrowsePapers(all, filters);
    return NextResponse.json(result, {
      headers: {
        // Short shared cache: slices are identical for every visitor
        // with the same query string; new papers land within a day via
        // the papers-list cache anyway.
        "Cache-Control": "public, max-age=60, s-maxage=300",
      },
    });
  } catch (err) {
    console.error("[api/browse] Failed:", err);
    return NextResponse.json(
      { error: "Could not load papers. Please try again." },
      { status: 500 },
    );
  }
}
