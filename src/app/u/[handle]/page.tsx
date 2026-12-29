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
  // Shared by link, not meant to be found through search engines.
  robots: { index: false, follow: true },
};

export default function PublicProfilePage({ params }: PageProps<"/u/[handle]">) {
  return (
    <PageShell>
      <Suspense fallback={<PublicMapSkeleton />}>
        <PublicProfile params={params} />
      </Suspense>
    </PageShell>
  );
}

async function PublicProfile({ params }: { params: PageProps<"/u/[handle]">["params"] }) {
  const view = await sharingService.getPublicViewByHandle(decodeURIComponent((await params).handle));
  if (!view) notFound();
  return <PublicMapView view={view} />;
}
