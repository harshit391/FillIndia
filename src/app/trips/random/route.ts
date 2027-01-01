import { randomInt } from "node:crypto";

import { connection } from "next/server";

import { env } from "@/env";
import { tripSearchQuery } from "@/features/trips/utils/trip-search";
import { getRequestUser } from "@/server/auth/session";
import { logger } from "@/server/lib/logger";
import { resolveTripSearch } from "@/server/services/trip-search-service";

/**
 * GET /trips/random?<same filters as /trips>
 * "Surprise me": redirects to a random trip among those matching the filters
 * (e.g. good this month, a weekend, wildlife). Trips the signed-in user has
 * already done are skipped unless they chose "Done". With no match it goes
 * back to the list, which explains that nothing matched.
 */
export async function GET(request: Request) {
  await connection();
  const searchParams = new URL(request.url).searchParams;
  const params = Object.fromEntries([...new Set(searchParams.keys())].map((key) => [key, searchParams.getAll(key)]));
  const user = await getRequestUser(request).catch(() => null);
  const { search, matches } = await resolveTripSearch(params, user, new Date(), { skipCompleted: true });

  const headers = { "Cache-Control": "no-store" };
  if (matches.length === 0) {
    // Keep the filters so the list shows them, and say why nothing was picked.
    const query = [tripSearchQuery({ ...search, page: 1 }), "surprise=none"].filter(Boolean).join("&");
    return new Response(null, {
      status: 303,
      headers: { ...headers, Location: `${env.APP_URL}/trips?${query}` },
    });
  }
  const trip = matches[randomInt(matches.length)]!;
  logger.info("trips.random_pick", { tripId: trip.id, from: matches.length });
  return new Response(null, { status: 303, headers: { ...headers, Location: `${env.APP_URL}/trips/${trip.id}` } });
}
