import type { Metadata } from "next";
import { Suspense } from "react";

import { GoogleSignInButton } from "@/features/auth/components/google-sign-in-button";
import { TravelPlanList } from "@/features/plan/components/travel-plan-list";
import { getTripById } from "@/features/trips/services/catalog";
import { toTripSummary } from "@/features/trips/types";
import { PageHeader, PageShell } from "@/shared/components/layout/page-shell";
import { Card } from "@/shared/components/ui/card";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { getCurrentUser } from "@/server/auth/session";
import { planService } from "@/server/services/plan-service";
import { progressService } from "@/server/services/progress-service";
import { UnknownUserError } from "@/server/services/sharing-service";

export const metadata: Metadata = {
  title: "Travel plan",
  robots: { index: false },
};

export default function PlanPage() {
  return (
    <PageShell>
      <PageHeader
        title="Your travel plan"
        description="The trips you want to do, in the order you want to do them. Add trips from any trip page, then move them up or down; the one at the top is next."
      />
      <Suspense fallback={<PlanSkeleton />}>
        <Plan />
      </Suspense>
    </PageShell>
  );
}

async function Plan() {
  const user = await getCurrentUser();
  // A session whose account no longer exists counts as signed out.
  const tripIds = user
    ? await planService.getPlan(user.id).catch((error) => {
        if (error instanceof UnknownUserError) return null;
        throw error;
      })
    : null;
  if (!user || !tripIds) {
    return (
      <Card className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <p className="text-muted-foreground">Sign in to make a travel plan.</p>
        <GoogleSignInButton returnTo="/plan" />
      </Card>
    );
  }
  const progress = await progressService.getSnapshot(user.id);
  const trips = tripIds.flatMap((id) => {
    const trip = getTripById(id);
    return trip ? [toTripSummary(trip)] : [];
  });
  return <TravelPlanList userId={user.id} initialPlan={{ tripIds }} initialProgress={progress} trips={trips} />;
}

function PlanSkeleton() {
  return (
    <div role="status" aria-label="Loading your travel plan" className="flex flex-col gap-3">
      <Skeleton className="h-5 w-40" />
      {Array.from({ length: 3 }, (_, i) => (
        <Skeleton key={i} className="h-24 rounded-card" />
      ))}
    </div>
  );
}
