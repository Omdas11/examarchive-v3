import { NextResponse } from "next/server";

/**
 * Removed 2026-12-15: public AI Notes generation is gone for everyone,
 * including supporters and admins. Previously generated files and DB
 * rows are archived untouched; no user data was deleted.
 */
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

function gone() {
  return NextResponse.json(
    { error: "This feature has been removed. Papers, syllabi and notes are free in the archive.", code: "FEATURE_REMOVED" },
    { status: 410 },
  );
}

export async function POST() { return gone(); }
export async function GET() { return gone(); }
