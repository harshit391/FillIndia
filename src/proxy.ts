import { NextResponse, type NextRequest } from "next/server";

import catalog from "@/features/trips/data/catalog.json";

// The catalogue is static, so the set of valid trip pages is known up front.
const TRIP_IDS = new Set(catalog.trips.map((trip) => trip.id));
/** Fixed routes under /trips/ that are not trip IDs. */
const OTHER_ROUTES = new Set(["random"]);

/**
 * With Cache Components a page streams its shell (status 200) before
 * `notFound()` can run, so unknown trip IDs would be soft 404s. Checking here,
 * before rendering, returns a real 404 status.
 */
export function proxy(request: NextRequest) {
  let tripId: string;
  try {
    tripId = decodeURIComponent(request.nextUrl.pathname.slice("/trips/".length));
  } catch {
    tripId = ""; // Malformed percent-encoding is never a valid ID.
  }
  if (!TRIP_IDS.has(tripId) && !OTHER_ROUTES.has(tripId)) {
    return NextResponse.rewrite(new URL("/trip-not-found", request.url));
  }
}

export const config = {
  matcher: "/trips/:tripId",
};
