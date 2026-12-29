import "server-only";

import { z } from "zod";

import rawMap from "@/features/trip-map/data/india-map.json";
import { TripIdSchema } from "@/features/trips/schemas/trip";

const MapSchema = z.object({
  viewBox: z.string().regex(/^0 0 \d+(\.\d+)? \d+(\.\d+)?$/),
  trips: z.array(
    z.object({
      id: TripIdSchema,
      d: z.string().min(1),
      color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
      lx: z.number(),
      ly: z.number(),
      fs: z.number().positive(),
    }),
  ),
  stateOutlines: z.array(z.string()),
  noTripAreas: z.array(z.string()),
  insets: z.array(z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number(), title: z.string() })),
  groupLabels: z.array(z.object({ x: z.number(), y: z.number(), text: z.string() })),
});

export type MapGeometry = z.infer<typeof MapSchema>;
export type TripZone = MapGeometry["trips"][number];
export type Bounds = { x: number; y: number; width: number; height: number };

/** Static geometry, validated once at module load (fails the build if malformed). */
const geometry: MapGeometry = MapSchema.parse(rawMap);
const zonesById = new Map(geometry.trips.map((zone) => [zone.id, zone]));

export function getMapGeometry(): MapGeometry {
  return geometry;
}

export function getTripZone(id: string): TripZone | undefined {
  return zonesById.get(id);
}

export function intersects(a: Bounds, b: Bounds): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

const boundsCache = new Map<string, Bounds>();

/** Bounding box of a path, memoised (the map data is static). */
export function cachedPathBounds(d: string): Bounds {
  let bounds = boundsCache.get(d);
  if (!bounds) {
    bounds = pathBounds(d);
    boundsCache.set(d, bounds);
  }
  return bounds;
}

/** Bounding box of an SVG path made only of absolute M/L/Z commands (as in our map data). */
export function pathBounds(d: string): Bounds {
  const numbers = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < numbers.length; i += 2) {
    const x = numbers[i]!;
    const y = numbers[i + 1]!;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, width: 0, height: 0 };
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function unionBounds(boxes: readonly Bounds[]): Bounds {
  const minX = Math.min(...boxes.map((b) => b.x));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxX = Math.max(...boxes.map((b) => b.x + b.width));
  const maxY = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Grows a box by `ratio` of its larger side on every edge, so a zoomed view keeps some context. */
export function padBounds(box: Bounds, ratio: number, minSize = 0): Bounds {
  const size = Math.max(box.width, box.height, minSize);
  const pad = size * ratio;
  const width = Math.max(box.width, minSize) + pad * 2;
  const height = Math.max(box.height, minSize) + pad * 2;
  return {
    x: box.x + box.width / 2 - width / 2,
    y: box.y + box.height / 2 - height / 2,
    width,
    height,
  };
}
