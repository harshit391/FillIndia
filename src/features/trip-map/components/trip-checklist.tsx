"use client";

import { Crosshair, Search } from "lucide-react";
import { useDeferredValue, useId, useMemo, useState } from "react";

import { filterChecklist, type StateGroup, type StatusFilter } from "@/features/trip-map/utils/checklist-filter";
import type { TripSummary } from "@/features/trips/types";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/lib/cn";

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "remaining", label: "To do" },
  { value: "completed", label: "Done" },
];

type TripChecklistProps = {
  trips: readonly TripSummary[];
  completedIds: ReadonlySet<string>;
  selectedId: string | null;
  /** True while progress is loading; checkboxes cannot be changed yet. */
  disabled: boolean;
  onToggle: (tripId: string, completed: boolean) => void;
  onLocate: (tripId: string) => void;
};

/** Checklist of every trip, grouped by state, with search and a status filter. */
export function TripChecklist({ trips, completedIds, selectedId, disabled, onToggle, onLocate }: TripChecklistProps) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const searchId = useId();
  // Typing stays responsive; the 407-item filter runs at lower priority.
  const deferredQuery = useDeferredValue(query);

  const groups = useMemo(
    () => filterChecklist(trips, completedIds, deferredQuery, status),
    [trips, completedIds, deferredQuery, status],
  );
  const matchCount = groups.reduce((n, group) => n + group.trips.length, 0);
  const isFiltering = deferredQuery.trim() !== "" || status !== "all";

  return (
    <section aria-labelledby={`${searchId}-heading`} className="flex min-h-0 flex-col gap-3">
      <h2 id={`${searchId}-heading`} className="text-lg font-semibold">
        Trip checklist
      </h2>

      <div className="relative">
        <label htmlFor={searchId} className="sr-only">
          Search trips, places or states
        </label>
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <input
          id={searchId}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search trips, places or states…"
          className="h-11 w-full rounded-control border border-border bg-surface pr-3 pl-9 text-base md:text-sm"
        />
      </div>

      <fieldset className="flex gap-1 rounded-control bg-muted p-1">
        <legend className="sr-only">Show</legend>
        {STATUS_OPTIONS.map((option) => (
          <label
            key={option.value}
            className={cn(
              "flex h-9 flex-1 cursor-pointer items-center justify-center rounded-control text-sm font-medium has-focus-visible:outline-2 has-focus-visible:outline-ring",
              status === option.value ? "bg-surface shadow-card" : "text-muted-foreground",
            )}
          >
            <input
              type="radio"
              name={`${searchId}-status`}
              value={option.value}
              checked={status === option.value}
              onChange={() => setStatus(option.value)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </fieldset>

      <p className="text-sm text-muted-foreground" aria-live="polite">
        {isFiltering
          ? `${matchCount} matching trip${matchCount === 1 ? "" : "s"}`
          : `${trips.length} trips in ${groups.length} states and UTs`}
      </p>

      {groups.length === 0 ? (
        <div className="rounded-card border border-dashed border-border p-6 text-center text-sm">
          <p className="font-medium">No trips match your filters.</p>
          <p className="mt-1 text-muted-foreground">
            {status === "completed" && !deferredQuery
              ? "Tick a trip, or click its zone on the map, to mark it done."
              : "Try a different place name or state."}
          </p>
          <Button
            variant="secondary"
            className="mt-4"
            onClick={() => {
              setQuery("");
              setStatus("all");
            }}
          >
            Clear filters
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {groups.map((group) => (
            <StateGroup
              // Remount when filtering starts/stops so groups open while searching and collapse after.
              key={`${group.state}-${isFiltering}`}
              group={group}
              defaultOpen={isFiltering}
              completedIds={completedIds}
              selectedId={selectedId}
              disabled={disabled}
              onToggle={onToggle}
              onLocate={onLocate}
            />
          ))}
        </div>
      )}
    </section>
  );
}

type StateGroupProps = {
  group: StateGroup;
  defaultOpen: boolean;
  completedIds: ReadonlySet<string>;
  selectedId: string | null;
  disabled: boolean;
  onToggle: (tripId: string, completed: boolean) => void;
  onLocate: (tripId: string) => void;
};

/**
 * One collapsible state. Its trips are only rendered while it is open: closed
 * groups would otherwise send ~240 KB of hidden HTML for all 407 rows and make
 * the page slow to hydrate.
 */
function StateGroup({ group, defaultOpen, completedIds, selectedId, disabled, onToggle, onLocate }: StateGroupProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="rounded-control border border-border bg-surface"
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 font-medium">
        <span className="min-w-0">{group.state}</span>
        <span className="shrink-0 text-sm font-normal text-muted-foreground">
          {group.completed}/{group.total}
        </span>
      </summary>
      {open ? (
        <ul className="border-t border-border">
          {group.trips.map((trip) => (
            <ChecklistItem
              key={trip.id}
              trip={trip}
              completed={completedIds.has(trip.id)}
              selected={selectedId === trip.id}
              disabled={disabled}
              onToggle={onToggle}
              onLocate={onLocate}
            />
          ))}
        </ul>
      ) : null}
    </details>
  );
}

type ChecklistItemProps = {
  trip: TripSummary;
  completed: boolean;
  selected: boolean;
  disabled: boolean;
  onToggle: (tripId: string, completed: boolean) => void;
  onLocate: (tripId: string) => void;
};

function ChecklistItem({ trip, completed, selected, disabled, onToggle, onLocate }: ChecklistItemProps) {
  return (
    <li className={cn("flex items-start gap-1 px-1", selected && "bg-primary-soft")}>
      <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-control px-2 py-2.5 text-sm">
        <input
          type="checkbox"
          checked={completed}
          disabled={disabled}
          onChange={(event) => onToggle(trip.id, event.target.checked)}
          className="mt-0.5 size-4 shrink-0 accent-primary"
        />
        <span
          aria-hidden
          className="mt-0.5 size-4 shrink-0 rounded-sm border border-foreground/20"
          style={{ backgroundColor: trip.color }}
        />
        <span className="min-w-0">
          <span className="font-semibold">{trip.id}</span> {trip.name}
        </span>
      </label>
      <Button variant="ghost" size="icon" aria-label={`Show ${trip.id} on the map`} onClick={() => onLocate(trip.id)}>
        <Crosshair className="size-4" aria-hidden />
      </Button>
    </li>
  );
}
