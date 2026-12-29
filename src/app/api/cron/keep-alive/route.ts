import { timingSafeEqual } from "node:crypto";

import { connection } from "next/server";

import { env } from "@/env";
import { logger } from "@/server/lib/logger";
import { defaultRepositories } from "@/server/services/progress-service";

function isAuthorized(request: Request): boolean {
  // Without CRON_SECRET the endpoint stays open; it only does a cheap read,
  // like the public /api/health. Set CRON_SECRET to restrict it to Vercel Cron.
  if (!env.CRON_SECRET) return true;
  const expected = Buffer.from(`Bearer ${env.CRON_SECRET}`);
  const received = Buffer.from(request.headers.get("authorization") ?? "");
  return expected.length === received.length && timingSafeEqual(expected, received);
}

/**
 * GET /api/cron/keep-alive
 *
 * Called daily by Vercel Cron (see vercel.json). Supabase pauses free projects
 * after 7 days without activity; this makes one real database query so the
 * project always counts as active. Returns 503 on failure so the failed run
 * shows up in Vercel's cron logs.
 */
export async function GET(request: Request) {
  await connection();
  const headers = { "Cache-Control": "no-store" };

  if (!isAuthorized(request)) {
    logger.warn("cron.keep_alive_unauthorized");
    return Response.json({ error: { code: "unauthorized", message: "Unauthorized" } }, { status: 401, headers });
  }

  if (env.PROGRESS_STORE !== "supabase") {
    return Response.json({ status: "skipped", reason: "PROGRESS_STORE is not supabase" }, { headers });
  }

  const started = performance.now();
  try {
    const users = await defaultRepositories().users.count();
    const durationMs = Math.round(performance.now() - started);
    logger.info("cron.keep_alive_ok", { users, durationMs });
    return Response.json({ status: "ok", store: "supabase", durationMs }, { headers });
  } catch (error) {
    logger.error("cron.keep_alive_failed", { error });
    return Response.json({ status: "error", store: "supabase" }, { status: 503, headers });
  }
}
