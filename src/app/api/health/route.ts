import { connection } from "next/server";

import { logger } from "@/server/lib/logger";
import { defaultRepositories } from "@/server/services/progress-service";

/** GET /api/health: liveness plus a read check of the user/progress store. */
export async function GET() {
  // Always check live; never prerender this at build time.
  await connection();
  try {
    await defaultRepositories().users.count();
    return Response.json(
      { status: "ok", checks: { progressStore: "ok" } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    logger.error("health.progress_store_failed", { error });
    return Response.json(
      { status: "error", checks: { progressStore: "error" } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
