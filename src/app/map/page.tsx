import type { Metadata } from "next";

import { IndiaMapSvg } from "@/features/trip-map/components/india-map-svg";
import { TripMapExperience } from "@/features/trip-map/components/trip-map-experience";
import { getAllTrips } from "@/features/trips/services/catalog";
import { toTripSummary } from "@/features/trips/types";
import { PageHeader, PageShell } from "@/shared/components/layout/page-shell";

export const metadata: Metadata = {
  title: "Trip map",
  description: "Tick off trips and watch the map of India fill in, zone by zone.",
};

const tripSummaries = getAllTrips().map(toTripSummary);

export default function MapPage() {
  return (
    <PageShell>
      <PageHeader
        title="Your India trip map"
        description="Every zone is one 2–3 day trip. Tick a trip in the checklist or click its zone, and the map fills in with that trip's colour."
      />
      <TripMapExperience
        trips={tripSummaries}
        map={<IndiaMapSvg label="Map of India divided into 407 trip zones" className="block h-auto w-full" />}
      />
    </PageShell>
  );
}
