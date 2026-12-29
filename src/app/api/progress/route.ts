import { handleApiRequest, jsonOk } from "@/server/lib/api";
import { progressService } from "@/server/services/progress-service";

/** GET /api/progress: IDs of all completed trips. */
export async function GET(request: Request) {
  return handleApiRequest(request, "api.progress.list", async (requestId) =>
    jsonOk(await progressService.getSnapshot(), requestId),
  );
}
