import { connection } from "next/server";

import { requireUser } from "@/server/auth/require-user";
import { handleApiRequest, jsonOk } from "@/server/lib/api";
import { progressService } from "@/server/services/progress-service";

/** GET /api/progress: the signed-in user's completed trip IDs. */
export async function GET(request: Request) {
  // Live, per-user data: never prerender this at build time.
  await connection();
  return handleApiRequest(request, "api.progress.list", async (requestId) => {
    const user = await requireUser(request);
    return jsonOk(await progressService.getSnapshot(user.id), requestId);
  });
}
