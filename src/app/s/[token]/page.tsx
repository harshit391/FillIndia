import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PublicMapSkeleton } from "@/features/sharing/components/public-map-skeleton";
import { PublicMapView } from "@/features/sharing/components/public-map-view";
import { PageShell } from "@/shared/components/layout/page-shell";
import { sharingService } from "@/server/services/sharing-service";

export const metadata: Metadata = {
  title: "Shared India trip map",
  description: "A FillIndia map of India, coloured in trip by trip.",
  // Private links must never be indexed.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function PrivateLinkPage({ params }: PageProps<"/s/[token]">) {
  return (
    <PageShell>
      <Suspense fallback={<PublicMapSkeleton />}>
        <PrivateLinkMap params={params} />
      </Suspense>
    </PageShell>
  );
}

async function PrivateLinkMap({ params }: { params: PageProps<"/s/[token]">["params"] }) {
  const view = await sharingService.getPublicViewByToken((await params).token);
  if (!view) notFound();
  return <PublicMapView view={view} />;
}
