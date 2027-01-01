import { connection } from "next/server";

import { UpdateTravelPlanSchema } from "@/features/plan/schemas/plan";
import { requireUser } from "@/server/auth/require-user";
import { ApiError, handleApiRequest, jsonOk, readJsonBody } from "@/server/lib/api";
import { planService } from "@/server/services/plan-service";
import { TripNotFoundError } from "@/server/services/progress-service";
import { UnknownUserError } from "@/server/services/sharing-service";

function toApiError(error: unknown): never {
  if (error instanceof UnknownUserError) throw new ApiError("unauthorized", "Please sign in again.");
  if (error instanceof TripNotFoundError) throw new ApiError("not_found", `Trip ${error.tripId} does not exist`);
  throw error;
}

/** GET /api/plan: the signed-in user's travel plan, first trip first. */
export async function GET(request: Request) {
  // Live, per-user data: never prerender this at build time.
  await connection();
  return handleApiRequest(request, "api.plan.get", async (requestId) => {
    const user = await requireUser(request);
    const tripIds = await planService.getPlan(user.id).catch(toApiError);
    return jsonOk({ tripIds }, requestId);
  });
}

/**
 * PUT /api/plan  { "tripIds": string[] }
 * Replaces the signed-in user's plan with this list, in this order. Idempotent.
 */
export async function PUT(request: Request) {
  return handleApiRequest(request, "api.plan.update", async (requestId) => {
    const user = await requireUser(request);
    const { tripIds } = await readJsonBody(request, UpdateTravelPlanSchema);
    const saved = await planService.setPlan(user.id, tripIds).catch(toApiError);
    return jsonOk({ tripIds: saved }, requestId);
  });
}
