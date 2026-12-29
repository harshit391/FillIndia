import { UpdateTripProgressSchema } from "@/features/progress/schemas/progress";
import { TripIdSchema } from "@/features/trips/schemas/trip";
import { ApiError, handleApiRequest, jsonOk, readJsonBody } from "@/server/lib/api";
import { progressService, TripNotFoundError } from "@/server/services/progress-service";

async function parseTripId(params: Promise<{ tripId: string }>) {
  const result = TripIdSchema.safeParse((await params).tripId);
  if (!result.success) throw new ApiError("bad_request", "Invalid trip id");
  return result.data;
}

function rethrowNotFound(error: unknown): never {
  if (error instanceof TripNotFoundError) throw new ApiError("not_found", `Trip ${error.tripId} does not exist`);
  throw error;
}

/** GET /api/progress/:tripId */
export async function GET(request: Request, ctx: RouteContext<"/api/progress/[tripId]">) {
  return handleApiRequest(request, "api.progress.get", async (requestId) => {
    const tripId = await parseTripId(ctx.params);
    const progress = await progressService.getTripProgress(tripId).catch(rethrowNotFound);
    return jsonOk(progress, requestId);
  });
}

/**
 * PUT /api/progress/:tripId  { "completed": boolean }
 * Idempotent: repeating the same request leaves the same state.
 */
export async function PUT(request: Request, ctx: RouteContext<"/api/progress/[tripId]">) {
  return handleApiRequest(request, "api.progress.update", async (requestId) => {
    const tripId = await parseTripId(ctx.params);
    const { completed } = await readJsonBody(request, UpdateTripProgressSchema);
    const progress = await progressService.setTripCompletion(tripId, completed).catch(rethrowNotFound);
    return jsonOk(progress, requestId);
  });
}
