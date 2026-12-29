import { requireUser } from "@/server/auth/require-user";
import { ApiError, assertSameOrigin, handleApiRequest, jsonOk } from "@/server/lib/api";
import { sharingService, UnknownUserError } from "@/server/services/sharing-service";

const orSignInAgain = (error: unknown): never => {
  throw error instanceof UnknownUserError ? new ApiError("unauthorized", "Please sign in again.") : error;
};

/** POST /api/me/sharing/link: create the private link, or replace it (the old one stops working). */
export async function POST(request: Request) {
  return handleApiRequest(request, "api.sharing.link_rotate", async (requestId) => {
    assertSameOrigin(request);
    const user = await requireUser(request);
    return jsonOk(await sharingService.rotateLink(user.id).catch(orSignInAgain), requestId);
  });
}

/** DELETE /api/me/sharing/link: turn the private link off. */
export async function DELETE(request: Request) {
  return handleApiRequest(request, "api.sharing.link_disable", async (requestId) => {
    assertSameOrigin(request);
    const user = await requireUser(request);
    return jsonOk(await sharingService.disableLink(user.id).catch(orSignInAgain), requestId);
  });
}
