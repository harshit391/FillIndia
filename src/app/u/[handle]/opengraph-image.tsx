import { env } from "@/env";
import { OG_SIZE, renderShareImage } from "@/features/sharing/server/share-image";
import { sharingService } from "@/server/services/sharing-service";

export const alt = "A FillIndia map of India, coloured in trip by trip";
export const size = OG_SIZE;
export const contentType = "image/png";

/** Link preview (WhatsApp, iMessage, X…) for a public profile. Falls back to an empty map if it isn't public. */
export default async function Image({ params }: { params: Promise<{ handle: string }> }) {
  const handle = decodeURIComponent((await params).handle);
  const view = (await sharingService.getPublicViewByHandle(handle)) ?? {
    displayName: "FillIndia",
    picture: null,
    handle: null,
    completedTripIds: [],
    trips: null,
  };
  const url = view.handle ? `${env.APP_URL}/u/${view.handle}` : env.APP_URL;
  return renderShareImage(view, "og", url, { "Cache-Control": "public, max-age=0, s-maxage=300" });
}
