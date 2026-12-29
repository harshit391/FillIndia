import type { CSSProperties } from "react";

import { cachedPathBounds, getMapGeometry, intersects, type Bounds } from "@/features/trip-map/services/map-geometry";
import { getTripById } from "@/features/trips/services/catalog";

type IndiaMapSvgProps = {
  /** Crop the map to this area (defaults to the whole map). */
  bounds?: Bounds;
  /** Zones drawn filled and outlined regardless of progress (used by the trip detail page). */
  highlightIds?: readonly string[];
  /** Zones drawn filled with their colour, e.g. a shared map's completed trips. */
  filledIds?: readonly string[];
  /** Accessible description of what the map shows. */
  label: string;
  className?: string;
};

/**
 * The India trip map as a static SVG. One `<path>` per trip zone, each tagged
 * with `data-trip-id` and its colour in `--zone-color`. It is a Server
 * Component: the geometry is sent as HTML once and never as JavaScript.
 * Interactivity (filling completed zones, clicks, zoom) is layered on by
 * `TripMapCanvas` without re-rendering these paths.
 */
export function IndiaMapSvg({ bounds, highlightIds = [], filledIds = [], label, className }: IndiaMapSvgProps) {
  const map = getMapGeometry();
  const highlighted = new Set(highlightIds);
  const filled = new Set(filledIds);
  const viewBox = bounds ? `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}` : map.viewBox;
  // When cropped, skip shapes outside the visible area to keep the HTML small.
  const isVisible = (d: string) => !bounds || intersects(cachedPathBounds(d), bounds);
  const zones = map.trips.filter((zone) => isVisible(zone.d));

  return (
    <svg viewBox={viewBox} role="img" aria-label={label} className={className} preserveAspectRatio="xMidYMid meet">
      <rect x="-5000" y="-5000" width="15000" height="15000" fill="var(--color-map-sea)" />

      {map.insets.map((box) => (
        <g key={box.title} aria-hidden>
          <rect
            x={box.x}
            y={box.y}
            width={box.w}
            height={box.h}
            fill="none"
            stroke="var(--color-map-inset)"
            strokeWidth={0.8}
          />
          <text x={box.x + 5} y={box.y + 9} fontSize={6.5} fontWeight={700} fill="var(--color-map-label)">
            {box.title}
          </text>
        </g>
      ))}
      {map.groupLabels.map((groupLabel) => (
        <text
          key={groupLabel.text}
          x={groupLabel.x}
          y={groupLabel.y}
          fontSize={7}
          fontWeight={700}
          fill="var(--color-map-group-label)"
          aria-hidden
        >
          {groupLabel.text}
        </text>
      ))}

      {map.noTripAreas.filter(isVisible).map((d, i) => (
        <path key={i} d={d} fill="var(--color-map-no-trip)" aria-hidden />
      ))}

      {zones.map((zone) => {
        const trip = getTripById(zone.id);
        const isHighlighted = highlighted.has(zone.id);
        return (
          <path
            key={zone.id}
            d={zone.d}
            className="trip-zone"
            data-trip-id={zone.id}
            data-highlight={isHighlighted || undefined}
            data-filled={filled.has(zone.id) || undefined}
            style={{ "--zone-color": trip?.color ?? zone.color } as CSSProperties}
          >
            <title>{trip ? `${zone.id} · ${trip.name}` : zone.id}</title>
          </path>
        );
      })}

      {/* Thick state borders on top; they must not swallow clicks. */}
      {map.stateOutlines.filter(isVisible).map((d, i) => (
        <path
          key={i}
          d={d}
          fill="none"
          stroke="var(--color-map-state-border)"
          strokeWidth={1.1}
          pointerEvents="none"
          aria-hidden
        />
      ))}

      {zones.map((zone) => (
        <text key={zone.id} x={zone.lx} y={zone.ly} fontSize={zone.fs} className="trip-label" aria-hidden>
          {zone.id}
        </text>
      ))}
    </svg>
  );
}
