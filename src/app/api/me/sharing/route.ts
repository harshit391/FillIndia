import { connection } from "next/server";

import { UpdateSharingSchema } from "@/features/sharing/schemas/sharing";
import { requireUser } from "@/server/auth/require-user";
import { ApiError, handleApiRequest, jsonOk, readJsonBody } from "@/server/lib/api";
import { HandleTakenError } from "@/server/repositories/progress-repository";
import { SharingNotReadyError, sharingService, UnknownUserError } from "@/server/services/sharing-service";

const signInAgain = () => new ApiError("unauthorized", "Please sign in again.");

/** GET /api/me/sharing: the signed-in user's sharing settings. */
export async function GET(request: Request) {
  await connection();
  return handleApiRequest(request, "api.sharing.get", async (requestId) => {
    const user = await requireUser(request);
    const settings = await sharingService.getSettings(user.id).catch((error) => {
      throw error instanceof UnknownUserError ? signInAgain() : error;
    });
    return jsonOk(settings, requestId);
  });
}

/**
 * PUT /api/me/sharing  { handle?, profilePublic?, publicName?, showPhoto?, showTrips? }
 * Changes only the signed-in user's settings.
 */
export async function PUT(request: Request) {
  return handleApiRequest(request, "api.sharing.update", async (requestId) => {
    const user = await requireUser(request);
    const patch = await readJsonBody(request, UpdateSharingSchema);
    try {
      return jsonOk(await sharingService.updateSettings(user.id, patch), requestId);
    } catch (error) {
      if (error instanceof HandleTakenError) throw new ApiError("conflict", "That username is already taken.");
      if (error instanceof SharingNotReadyError) throw new ApiError("bad_request", error.message);
      if (error instanceof UnknownUserError) throw signInAgain();
      throw error;
    }
  });
}
