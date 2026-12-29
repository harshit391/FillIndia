import { connection } from "next/server";

import { env } from "@/env";
import { ShareImageFormatSchema } from "@/features/sharing/schemas/sharing";
import { renderShareImage } from "@/features/sharing/server/share-image";
import { requireUser } from "@/server/auth/require-user";
import { ApiError, handleApiRequest } from "@/server/lib/api";
import { sharingService, UnknownUserError } from "@/server/services/sharing-service";

/**
 * GET /api/me/share-image?format=story|post|square[&download=1]
 * A PNG of the signed-in user's own map for Instagram. The footer shows their
 * public profile URL if it is public, otherwise just the site.
 */
export async function GET(request: Request) {
  await connection();
  return handleApiRequest(request, "api.sharing.image", async () => {
    const user = await requireUser(request);
    const params = new URL(request.url).searchParams;
    const format = ShareImageFormatSchema.safeParse(params.get("format") ?? "story");
    if (!format.success) throw new ApiError("bad_request", "format must be story, post or square");

    const [view, settings] = await Promise.all([
      sharingService.getOwnView(user.id),
      sharingService.getSettings(user.id),
    ]).catch((error) => {
      throw error instanceof UnknownUserError ? new ApiError("unauthorized", "Please sign in again.") : error;
    });
    // Never print the private link: an Instagram image is public, which would defeat it.
    const shareUrl = settings.profilePublic && settings.handle ? `${env.APP_URL}/u/${settings.handle}` : env.APP_URL;

    const filename = `fillindia-${format.data}.png`;
    return renderShareImage(view, format.data, shareUrl, {
      "Cache-Control": "private, no-store",
      "Content-Disposition": `${params.get("download") ? "attachment" : "inline"}; filename="${filename}"`,
    });
  });
}
