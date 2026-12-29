import { logger } from "@/server/lib/logger";
import { progressService } from "@/server/services/progress-service";

/** GET /api/health: liveness plus a read check of the progress store. */
export async function GET() {
  try {
    await progressService.getSnapshot();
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
