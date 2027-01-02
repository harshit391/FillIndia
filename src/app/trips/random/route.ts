import { randomInt } from "node:crypto";

import { connection } from "next/server";

import { env } from "@/env";
import { MAX_SEEN, parseSeen, tripSearchQuery } from "@/features/trips/utils/trip-search";
import { getRequestUser } from "@/server/auth/session";
import { logger } from "@/server/lib/logger";
import { resolveTripSearch } from "@/server/services/trip-search-service";

/**
 * GET /trips/random?<same filters as /trips>[&seen=KA-01,GA-02]
 * "Surprise me": redirects to a random trip among those matching the filters
 * (e.g. good this month, a weekend, wildlife). Trips the signed-in user has
 * already done are skipped unless they chose "Done". With no match it goes
 * back to the list, which explains that nothing matched.
 *
 * The trip page keeps the filters and the trips suggested so far (`seen`), so
 * its "Suggest another" button never repeats a trip until every match has
 * been shown; then it starts over.
 */
export async function GET(request: Request) {
  await connection();
  const searchParams = new URL(request.url).searchParams;
  const params = Object.fromEntries([...new Set(searchParams.keys())].map((key) => [key, searchParams.getAll(key)]));
  const user = await getRequestUser(request).catch(() => null);
  const { search, matches } = await resolveTripSearch(params, user, new Date(), { skipCompleted: true });
  const filters = tripSearchQuery({ ...search, page: 1 });

  const headers = { "Cache-Control": "no-store" };
  if (matches.length === 0) {
    // Keep the filters so the list shows them, and say why nothing was picked.
    const query = [filters, "surprise=none"].filter(Boolean).join("&");
    return new Response(null, {
      status: 303,
      headers: { ...headers, Location: `${env.APP_URL}/trips?${query}` },
    });
  }

  let seen = parseSeen(params.seen);
  let candidates = matches.filter((trip) => !seen.includes(trip.id));
  if (candidates.length === 0) {
    // Every match has been suggested: start a new round, but not with the trip on screen.
    const last = seen.at(-1);
    seen = [];
    candidates = matches.length > 1 ? matches.filter((trip) => trip.id !== last) : matches;
  }
  const trip = candidates[randomInt(candidates.length)]!;
  seen = [...seen, trip.id].slice(-MAX_SEEN);
  logger.info("trips.random_pick", { tripId: trip.id, from: candidates.length });

  const query = [filters, "surprise=1", `seen=${seen.join(",")}`].filter(Boolean).join("&");
  return new Response(null, {
    status: 303,
    headers: { ...headers, Location: `${env.APP_URL}/trips/${trip.id}?${query}` },
  });
}
