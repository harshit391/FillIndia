import { Dices, List } from "lucide-react";

import type { ActiveFilter, TripSearch } from "@/features/trips/utils/trip-search";
import { tripSearchHref, tripSearchQuery } from "@/features/trips/utils/trip-search";
import { Button, ButtonLink } from "@/shared/components/ui/button";

type SurpriseBarProps = {
  search: TripSearch;
  filters: readonly ActiveFilter[];
  matchCount: number;
  /** Trips suggested so far in this chain, this one included. */
  seen: readonly string[];
  /** How many of the matching trips have been suggested (done ones drop out of the matches). */
  seenCount: number;
};

/**
 * Shown on a trip page reached through Surprise me: which filters it picked
 * from, and a button that picks again from the same filters without
 * repeating a trip already suggested.
 */
export function SurpriseBar({ search, filters, matchCount, seen, seenCount }: SurpriseBarProps) {
  const hidden = [...new URLSearchParams(tripSearchQuery({ ...search, page: 1 }))];
  const only = matchCount <= 1;

  return (
    <section
      aria-label="Surprise me"
      className="mb-6 flex flex-col gap-3 rounded-card border border-accent bg-surface p-4 md:flex-row md:items-center md:justify-between"
    >
      <div className="min-w-0 text-sm">
        <p className="flex items-center gap-2 font-semibold">
          <Dices className="size-4 text-accent" aria-hidden /> Picked at random
          {only ? " (the only matching trip)" : ` from ${matchCount} matching trips`}
        </p>
        {filters.length > 0 ? (
          <p className="mt-1 text-muted-foreground">{filters.map((filter) => filter.label).join(" · ")}</p>
        ) : null}
        {!only ? (
          <p className="mt-1 text-muted-foreground">
            {seenCount >= matchCount
              ? "You've seen them all; the next picks start a new round."
              : `${seenCount} of ${matchCount} suggested so far. Suggest another never repeats one.`}
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-2 md:flex-row">
        {/* A plain GET form so it works before JavaScript loads, like the other Surprise me buttons. */}
        <form action="/trips/random" method="get" className="contents">
          {hidden.map(([name, value], i) => (
            <input key={`${name}-${i}`} type="hidden" name={name} value={value} />
          ))}
          <input type="hidden" name="seen" value={seen.join(",")} />
          <Button type="submit" variant="accent" disabled={only}>
            <Dices className="size-4" aria-hidden /> Suggest another
          </Button>
        </form>
        <ButtonLink href={tripSearchHref({ ...search, page: 1 })} variant="secondary">
          <List className="size-4" aria-hidden /> Back to results
        </ButtonLink>
      </div>
    </section>
  );
}
