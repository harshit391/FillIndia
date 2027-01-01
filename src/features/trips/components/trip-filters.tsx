import { Dices, Search, X } from "lucide-react";
import Link from "next/link";

import { LENGTHS, MONTH_NAMES, THEMES } from "@/features/trips/utils/trip-facets";
import type { ActiveFilter, TripSearch } from "@/features/trips/utils/trip-search";
import { Button, ButtonLink } from "@/shared/components/ui/button";
import { cn } from "@/shared/lib/cn";

const fieldClasses = "h-11 w-full rounded-control border border-border bg-surface px-3 text-base md:text-sm";
const labelClasses = "text-sm font-medium";

type TripFiltersProps = {
  search: TripSearch;
  regions: readonly string[];
  /** States to offer (those in the selected region, or all). */
  states: readonly string[];
  currentMonth: number;
  /** The done / not-done filter needs a signed-in user. */
  showStatus: boolean;
};

/**
 * Plain GET form: filters live in the URL, so results are shareable and
 * bookmarkable, and it works before (or without) JavaScript.
 */
export function TripFilters({ search, regions, states, currentMonth, showStatus }: TripFiltersProps) {
  return (
    <form
      action="/trips"
      method="get"
      role="search"
      className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4 md:p-5"
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="trip-q" className={labelClasses}>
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
            placeholder="A place, state or stop (e.g. Hampi, tea gardens, Jakhu Temple)"
            className={cn(fieldClasses, "pl-9")}
          />
        </div>
      </div>

      {/* Phones: month and length full width, region and state side by side. */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="col-span-2 flex flex-col gap-1.5 md:col-span-1">
          <label htmlFor="trip-month" className={labelClasses}>
            When are you going?
          </label>
          <select id="trip-month" name="month" defaultValue={search.month} className={fieldClasses}>
            <option value="">Any time</option>
            <option value="now">This month ({MONTH_NAMES[currentMonth - 1]})</option>
            {MONTH_NAMES.map((name, i) => (
              <option key={name} value={String(i + 1)}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div className="col-span-2 flex flex-col gap-1.5 md:col-span-1">
          <label htmlFor="trip-length" className={labelClasses}>
            Trip length
          </label>
          <select
            id="trip-length"
            name="length"
            defaultValue={search.length}
            aria-describedby="trip-length-hint"
            className={fieldClasses}
          >
            <option value="">Any length</option>
            {LENGTHS.map((length) => (
              <option key={length.id} value={length.id}>
                {length.label}
              </option>
            ))}
          </select>
          <p id="trip-length-hint" className="text-sm text-muted-foreground">
            Flexible 2–3 day trips show under both 2–3 days and 3 days or more.
          </p>
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor="trip-region" className={labelClasses}>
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

        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor="trip-state" className={labelClasses}>
            State or UT
          </label>
          <select id="trip-state" name="state" defaultValue={search.state} className={fieldClasses}>
            <option value="">{search.region ? `All of ${search.region}` : "All states and UTs"}</option>
            {states.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* min-w-0: a fieldset otherwise grows to fit the one-line chip row instead of letting it scroll. */}
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className={cn(labelClasses, "mb-2")}>Interests</legend>
        {/* One swipeable row on phones; wraps from md up. */}
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0">
          {THEMES.map((theme) => (
            <label
              key={theme.id}
              // relative: keeps the visually hidden (absolutely positioned) checkbox inside the scrolling row.
              className="relative flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border border-border px-4 text-sm has-checked:border-primary has-checked:bg-primary-soft has-checked:text-primary has-focus-visible:outline-2 has-focus-visible:outline-ring"
            >
              <input
                type="checkbox"
                name="theme"
                value={theme.id}
                defaultChecked={search.theme.includes(theme.id)}
                className="sr-only"
              />
              {theme.label}
            </label>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          Pick any number; trips matching any of them are shown.
          <span className="md:hidden"> Swipe for more.</span>
        </p>
      </fieldset>

      {showStatus ? (
        <div className="flex flex-col gap-1.5 md:max-w-xs">
          <label htmlFor="trip-status" className={labelClasses}>
            Status
          </label>
          <select id="trip-status" name="status" defaultValue={search.status} className={fieldClasses}>
            <option value="all">All trips</option>
            <option value="remaining">Not done yet</option>
            <option value="completed">Done</option>
          </select>
        </div>
      ) : null}

      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <Button type="submit">Show trips</Button>
        {/* Submits the same form to the random picker, so it uses what is selected right now,
            even if "Show trips" hasn't been pressed yet. */}
        <Button type="submit" variant="accent" formAction="/trips/random">
          <Dices className="size-4" aria-hidden /> Surprise me
        </Button>
        <ButtonLink href="/trips" variant="ghost">
          Reset
        </ButtonLink>
        <p className="text-sm text-muted-foreground md:ml-auto">
          {showStatus
            ? "Surprise me picks one random trip you haven't done yet that fits your choices."
            : "Surprise me picks one random trip that fits your choices."}
        </p>
      </div>
    </form>
  );
}

/** The filters in effect as removable chips. */
export function ActiveFilterBar({ filters, matchCount }: { filters: readonly ActiveFilter[]; matchCount: number }) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground" role="status">
          {matchCount === 0 ? "No trips found" : `${matchCount} trip${matchCount === 1 ? "" : "s"}`}
        </p>
        {filters.map((filter) => (
          <Link
            key={filter.key}
            href={filter.removeHref}
            aria-label={`Remove filter: ${filter.label}`}
            className="inline-flex min-h-9 items-center gap-1 rounded-full bg-primary-soft py-1 pr-2 pl-3 text-sm font-medium text-primary hover:bg-primary hover:text-primary-foreground"
          >
            {filter.label} <X className="size-4" aria-hidden />
          </Link>
        ))}
        {filters.length > 1 ? (
          <Link href="/trips" className="text-sm font-medium text-muted-foreground underline-offset-4 hover:underline">
            Clear all
          </Link>
        ) : null}
      </div>
    </div>
  );
}
