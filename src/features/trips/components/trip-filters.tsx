import { Search } from "lucide-react";

import type { TripSearch } from "@/features/trips/utils/trip-search";
import { Button, ButtonLink } from "@/shared/components/ui/button";

const fieldClasses = "h-11 w-full rounded-control border border-border bg-surface px-3 text-base md:text-sm";

type TripFiltersProps = {
  search: TripSearch;
  regions: readonly string[];
  /** The Done / Not done filter needs a signed-in user. */
  showStatus: boolean;
};

/**
 * Plain GET form: filters live in the URL, so results are shareable and
 * bookmarkable, and it works before (or without) JavaScript.
 */
export function TripFilters({ search, regions, showStatus }: TripFiltersProps) {
  return (
    <form
      action="/trips"
      method="get"
      role="search"
      className="grid grid-cols-1 gap-3 rounded-card border border-border bg-surface p-4 md:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end"
    >
      <div className="flex flex-col gap-1.5 md:col-span-2 lg:col-span-1">
        <label htmlFor="trip-q" className="text-sm font-medium">
          Search
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            id="trip-q"
            name="q"
            type="search"
            defaultValue={search.q}
            maxLength={100}
            placeholder="Place, state, or interest (e.g. tea, forts)"
            className={`${fieldClasses} pl-9`}
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="trip-region" className="text-sm font-medium">
          Region
        </label>
        <select id="trip-region" name="region" defaultValue={search.region} className={fieldClasses}>
          <option value="">All regions</option>
          {regions.map((region) => (
            <option key={region} value={region}>
              {region}
            </option>
          ))}
        </select>
      </div>

      {showStatus ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="trip-status" className="text-sm font-medium">
            Status
          </label>
          <select id="trip-status" name="status" defaultValue={search.status} className={fieldClasses}>
            <option value="all">All trips</option>
            <option value="remaining">Not done yet</option>
            <option value="completed">Done</option>
          </select>
        </div>
      ) : null}

      <div className="flex gap-2 md:col-span-2 lg:col-span-1">
        <Button type="submit" className="flex-1 lg:flex-none">
          Apply
        </Button>
        <ButtonLink href="/trips" variant="secondary" className="flex-1 lg:flex-none">
          Reset
        </ButtonLink>
      </div>
    </form>
  );
}
