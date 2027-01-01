import { Dices } from "lucide-react";
import { Suspense } from "react";

import { GoogleSignInButton } from "@/features/auth/components/google-sign-in-button";
import { RegionProgressGrid, RegionProgressGridSkeleton } from "@/features/progress/components/region-progress-grid";
import { computeProgressStats } from "@/features/progress/utils/progress-stats";
import { getAllTrips, getStates } from "@/features/trips/services/catalog";
import { PageShell } from "@/shared/components/layout/page-shell";
import { Button, ButtonLink } from "@/shared/components/ui/button";
import { Card } from "@/shared/components/ui/card";
import { getCurrentUser } from "@/server/auth/session";
import { progressService } from "@/server/services/progress-service";

const STEPS = [
  { title: "Pick a trip", body: "Each zone on the map is a 2–3 day circuit of nearby places, with its best season." },
  {
    title: "Go and explore",
    body: "Trips cover heritage, nature, wildlife, food and lesser-known corners of every state.",
  },
  {
    title: "Fill in the map",
    body: "Sign in with Google, tick it off, and the zone fills with its colour. Your map is private to you.",
  },
];

export default function HomePage() {
  const tripCount = getAllTrips().length;
  const stateCount = getStates().length;

  return (
    <PageShell className="flex flex-col gap-10 md:gap-14">
      <section className="flex flex-col gap-5 pt-2 md:pt-8">
        <p className="text-sm font-semibold tracking-wide text-accent uppercase">India, one weekend at a time</p>
        <h1 className="max-w-3xl text-3xl leading-tight font-bold md:text-5xl">
          Explore all of India and watch your map fill in.
        </h1>
        <p className="max-w-2xl text-lg text-muted-foreground">
          {tripCount} short trips across {stateCount} states and union territories. Mark each one done and its zone on
          the map takes on its colour.
        </p>
        <div className="flex flex-col gap-3 md:flex-row">
          <ButtonLink href="/map">Open the trip map</ButtonLink>
          <ButtonLink href="/trips" variant="secondary">
            Browse all trips
          </ButtonLink>
          {/* A plain GET form so every click picks again. Status is ignored when signed out. */}
          <form action="/trips/random" method="get" className="contents">
            <input type="hidden" name="month" value="now" />
            <input type="hidden" name="status" value="remaining" />
            <Button type="submit" variant="accent">
              <Dices className="size-4" aria-hidden /> Surprise me
            </Button>
          </form>
        </div>
      </section>

      <section aria-labelledby="progress-heading" className="flex flex-col gap-4">
        <h2 id="progress-heading" className="text-xl font-semibold md:text-2xl">
          Your progress
        </h2>
        <Suspense fallback={<RegionProgressGridSkeleton />}>
          <ProgressSection />
        </Suspense>
      </section>

      <section aria-labelledby="how-heading" className="flex flex-col gap-4">
        <h2 id="how-heading" className="text-xl font-semibold md:text-2xl">
          How it works
        </h2>
        <ol className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title}>
              <Card className="h-full">
                <p className="text-sm font-semibold text-primary">Step {i + 1}</p>
                <h3 className="mt-1 font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{step.body}</p>
              </Card>
            </li>
          ))}
        </ol>
      </section>
    </PageShell>
  );
}

/** Reads the signed-in user's progress at request time; everything else on the page is prerendered. */
async function ProgressSection() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <Card className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="font-semibold">Track your own India map</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Sign in with Google to tick off trips. Your progress is private to your account.
          </p>
        </div>
        <GoogleSignInButton returnTo="/" />
      </Card>
    );
  }
  const { completedTripIds } = await progressService.getSnapshot(user.id);
  return <RegionProgressGrid stats={computeProgressStats(getAllTrips(), new Set(completedTripIds))} />;
}
