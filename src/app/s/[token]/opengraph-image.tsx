import { env } from "@/env";
import { OG_SIZE, renderShareImage } from "@/features/sharing/server/share-image";
import { sharingService } from "@/server/services/sharing-service";

export const alt = "A FillIndia map of India, coloured in trip by trip";
export const size = OG_SIZE;
export const contentType = "image/png";

/** Link preview for a private link. Only people who have the link can request it; the image never shows the link. */
export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  const view = (await sharingService.getPublicViewByToken((await params).token)) ?? {
    displayName: "FillIndia",
    picture: null,
    handle: null,
    completedTripIds: [],
    trips: null,
  };
  return renderShareImage(view, "og", env.APP_URL, { "Cache-Control": "private, no-store" });
}
